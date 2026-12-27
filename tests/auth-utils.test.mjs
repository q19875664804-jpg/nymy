import assert from 'node:assert';
import fs from 'node:fs';
import esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/shared/auth-utils.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: '/tmp/auth-utils-test-bundle.mjs'
});
const auth = await import('/tmp/auth-utils-test-bundle.mjs');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('\nRunning Shared Auth Utilities Tests...\n');

await test('1. Username normalization supports Chinese/English and rejects invalid lengths/chars', () => {
  const ok1 = auth.normalizeUsername('  Farmer_01  ');
  assert.strictEqual(ok1.ok, true);
  assert.strictEqual(ok1.username, 'Farmer_01');
  assert.strictEqual(ok1.usernameLower, 'farmer_01');

  const ok2 = auth.normalizeUsername('金色农夫88');
  assert.strictEqual(ok2.ok, true);
  assert.strictEqual(ok2.username, '金色农夫88');

  assert.strictEqual(auth.normalizeUsername('a').ok, false);
  assert.strictEqual(auth.normalizeUsername('bad name!').ok, false);
  assert.strictEqual(auth.normalizeUsername('x'.repeat(25)).ok, false);
});

await test('2. Password validation enforces 4..64 character bounds', () => {
  assert.strictEqual(auth.validatePassword('123').ok, false);
  assert.strictEqual(auth.validatePassword('pass1234').ok, true);
  assert.strictEqual(auth.validatePassword('p'.repeat(65)).ok, false);
});

await test('3. PBKDF2-SHA256 password hashing and constant-time verification work reliably', async () => {
  const salt = auth.generateRandomHex(16);
  const hash = await auth.hashPassword('Secret!234', salt, auth.PBKDF2_ITERATIONS);
  assert.strictEqual(hash.length, 64);
  assert.strictEqual(await auth.verifyPassword('Secret!234', salt, hash, auth.PBKDF2_ITERATIONS), true);
  assert.strictEqual(await auth.verifyPassword('Wrong!234', salt, hash, auth.PBKDF2_ITERATIONS), false);
});

await test('4. Derived farmId is deterministic, collision-safe prefix, and valid for DO names', async () => {
  const f1 = await auth.deriveUserFarmId('金色农夫88');
  const f2 = await auth.deriveUserFarmId('金色农夫88');
  const f3 = await auth.deriveUserFarmId('farmer_01');
  assert.strictEqual(f1, f2);
  assert.notStrictEqual(f1, f3);
  assert.ok(/^u_[0-9a-f]{14}$/.test(f1));
  assert.ok(auth.FARM_ID_RE.test(f1));
});

await test('5. Cookie parsing, building, and token extraction prefer Bearer > Cookie > query', () => {
  const cookie = auth.buildSessionCookie('abc123def456ghi789', 30 * 86400, true);
  assert.ok(cookie.includes('nymy_session=abc123def456ghi789'));
  assert.ok(cookie.includes('HttpOnly'));
  assert.ok(cookie.includes('SameSite=Lax'));
  assert.ok(cookie.includes('Secure'));
  assert.strictEqual(auth.parseCookie(`foo=1; ${cookie}`, 'nymy_session'), 'abc123def456ghi789');

  assert.strictEqual(
    auth.extractSessionToken('Bearer bearer_token_00001111', 'nymy_session=cookie_token_22223333', 'query_token_44445555'),
    'bearer_token_00001111'
  );
  assert.strictEqual(
    auth.extractSessionToken(null, 'nymy_session=cookie_token_22223333', 'query_token_44445555'),
    'cookie_token_22223333'
  );
  assert.strictEqual(
    auth.extractSessionToken(null, null, 'query_token_44445555'),
    'query_token_44445555'
  );
  assert.strictEqual(auth.resolveSessionTtlMs(true), 30 * 24 * 60 * 60 * 1000);
  assert.strictEqual(auth.resolveSessionTtlMs(false), 24 * 60 * 60 * 1000);
});

console.log(`\nALL ${passed} AUTH UTILITY TESTS PASSED!`);
fs.rmSync('/tmp/auth-utils-test-bundle.mjs', { force: true });
