import assert from 'node:assert';
import esbuild from 'esbuild';

// Regression tests for the Durable Objects free-tier quota fix.
// Before the fix there was no throttling policy at all: farm-do.ts
// checkpointed all 6 farm_kv rows every 12s and again on every action,
// and ran the expired-session DELETE scan on every auth request.

await esbuild.build({
  entryPoints: ['src/worker/persist-policy.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: '/tmp/persist-policy-test-bundle.mjs'
});
const policy = await import('/tmp/persist-policy-test-bundle.mjs');
const {
  PERSIST_INTERVAL_MS,
  AUTH_CLEANUP_INTERVAL_MS,
  SESSION_TOUCH_INTERVAL_MS,
  shouldCheckpoint,
  diffEntries,
  shouldRunAuthCleanup
} = policy;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('\nRunning Persist Policy (DO free-tier quota) Tests...\n');

test('1. Periodic checkpoint interval is at least 60s (was 12s)', () => {
  assert.ok(PERSIST_INTERVAL_MS >= 60_000, `interval=${PERSIST_INTERVAL_MS}`);
});

test('2. Checkpoint is throttled: dirty state inside the interval does not write', () => {
  const last = 1_000_000;
  assert.strictEqual(shouldCheckpoint(last + 12_000, last, true), false);
  assert.strictEqual(shouldCheckpoint(last + PERSIST_INTERVAL_MS - 1, last, true), false);
  assert.strictEqual(shouldCheckpoint(last + PERSIST_INTERVAL_MS, last, true), true);
});

test('3. Clean state never checkpoints; forced checkpoint always runs', () => {
  const last = 1_000_000;
  assert.strictEqual(shouldCheckpoint(last + 10 * PERSIST_INTERVAL_MS, last, false), false);
  assert.strictEqual(shouldCheckpoint(last, last, false, true), true);
  assert.strictEqual(shouldCheckpoint(last, last, true, true), true);
});

test('4. diffEntries skips unchanged keys and keeps changed/new keys', () => {
  const lastWritten = new Map([
    ['meta', '{"cash":500}'],
    ['plots', '[]'],
    ['logs', '{"logs":[]}']
  ]);
  const entries = [
    ['meta', '{"cash":501}'], // changed
    ['plots', '[]'], // unchanged -> skipped
    ['logs', '{"logs":[]}'], // unchanged -> skipped
    ['agents', '[1]'] // new key -> written
  ];
  assert.deepStrictEqual(diffEntries(entries, lastWritten), [
    ['meta', '{"cash":501}'],
    ['agents', '[1]']
  ]);
  // Nothing changed -> zero rows written (e.g. alarm after disconnect).
  assert.deepStrictEqual(diffEntries([...lastWritten.entries()], lastWritten), []);
});

test('5. Auth cleanup scan is throttled to hourly, not per-request', () => {
  assert.ok(AUTH_CLEANUP_INTERVAL_MS >= 3_600_000);
  assert.ok(SESSION_TOUCH_INTERVAL_MS >= 3_600_000);
  const last = 1_000_000;
  assert.strictEqual(shouldRunAuthCleanup(last + 1_000, last), false);
  assert.strictEqual(shouldRunAuthCleanup(last + AUTH_CLEANUP_INTERVAL_MS, last), true);
  // First request after DO wake (last=0) still cleans up once.
  assert.strictEqual(shouldRunAuthCleanup(Date.now(), 0), true);
});

test('6. Simulated rows written: 1 farm online 24h drops by >=5x on periodic writes alone', () => {
  const KEYS_PER_CHECKPOINT = 6;
  const dayMs = 24 * 3600_000;
  // Before: checkpoint every 12s, all 6 rows, assuming always dirty.
  const beforeRows = (dayMs / 12_000) * KEYS_PER_CHECKPOINT;
  // After: policy-gated checkpoints, worst case all 6 keys changed each time.
  let afterRows = 0;
  let lastPersistAt = 0;
  for (let now = 1000; now <= dayMs; now += 1000) {
    if (shouldCheckpoint(now, lastPersistAt, true)) {
      afterRows += KEYS_PER_CHECKPOINT;
      lastPersistAt = now;
    }
  }
  assert.strictEqual(beforeRows, 43_200);
  assert.ok(afterRows <= 8_640, `afterRows=${afterRows}`);
  assert.ok(beforeRows / afterRows >= 5, `ratio=${beforeRows / afterRows}`);
});

test('7. Simulated action burst coalesces: 720 actions/hour add 0 immediate rows', () => {
  // Before: every action forced _persistState(true) = 6 rows -> 4320 rows/hour.
  // After: actions only mark dirty; writes happen solely via the periodic
  // checkpoint already counted in test 6. Simulate action timestamps
  // hitting shouldCheckpoint with the periodic cadence running.
  let lastPersistAt = 0;
  let writes = 0;
  for (let sec = 1; sec <= 3600; sec++) {
    const now = sec * 1000;
    const isActionSecond = sec % 5 === 0; // one action every 5s
    // Both the 1s tick and the action handler ask the same policy question.
    if (shouldCheckpoint(now, lastPersistAt, true)) {
      writes++;
      lastPersistAt = now;
    }
    if (isActionSecond && shouldCheckpoint(now, lastPersistAt, true)) {
      writes++;
      lastPersistAt = now;
    }
  }
  // At most one checkpoint per minute -> <=60 checkpoints/hour, vs
  // 300 periodic + 720 action-forced = 1020 checkpoints/hour before.
  assert.ok(writes <= 60, `checkpoints/hour=${writes}`);
});

console.log(`\nPersist policy tests: ${passed} passed.\n`);
