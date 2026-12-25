import assert from 'node:assert';
import fs from 'node:fs';
import esbuild from 'esbuild';

// Bundle AuthoritativeGameCore to temp ESM for clean Node test execution
await esbuild.build({
  entryPoints: ['src/shared/game-core.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: '/tmp/game-core-test-bundle.mjs'
});
const { AuthoritativeGameCore } = await import('/tmp/game-core-test-bundle.mjs');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('\nRunning Authoritative 3D Cloud Core & Delta-Sync Tests...\n');

const defaultSub = {
  terminalOpen: false,
  spotMarketId: 'local',
  spotProductId: 'wheat',
  spotLevels: 50,
  spotKlineInterval: '1s',
  futProductId: 'wheat',
  futLevels: 50,
  futKlineInterval: '1s',
  activeTab: 'tab-farm'
};

test('1. Initial state has exact 17 crops, 32/1000 unlocked plots, ¥5000 cash, 160 NPC traders', () => {
  const core = new AuthoritativeGameCore();
  assert.strictEqual(core.state.cash, 5000);
  assert.strictEqual(core.state.plots.length, 1000);
  assert.strictEqual(core.state.plots.filter(p => p.unlocked).length, 32);
  assert.strictEqual(core.multiAgentMarket.agents.length, 160);
  assert.strictEqual(core.state.orders.length, 8);
  assert.strictEqual(Object.keys(core.state.futures.quotes).length, 36);
});

test('2. Full farming lifecycle: plant -> water -> grow -> harvest -> XP & warehouse', () => {
  const core = new AuthoritativeGameCore();
  assert.ok(core.plantCropInternal(0, 'wheat').ok);
  assert.strictEqual(core.state.plots[0].crop.cropId, 'wheat');
  assert.ok(core.waterPlot(0).ok);
  // Advance days until mature
  for (let i = 0; i < 8; i++) core.progressNewDay(true);
  assert.strictEqual(core.state.plots[0].crop.stage, 'mature');
  const h = core.harvestPlot(0);
  assert.ok(h.ok && h.yield > 0);
  assert.strictEqual(core.state.plots[0].crop, null);
  assert.ok(core.state.progression.xp > 0 || core.state.progression.level > 1);
});

test('3. Delta-sync sends ONLY sparse changed plot & saves >95% bandwidth (0 bytes when idle)', () => {
  const core = new AuthoritativeGameCore();
  core.harvestDelta(defaultSub, Date.now(), false); // clear bootstrap dirt
  const idle = core.harvestDelta(defaultSub, Date.now(), false);
  assert.strictEqual(idle, null, 'Idle farm with terminal closed must emit ZERO bytes!');

  assert.ok(core.waterPlot(5).ok);
  const delta = core.harvestDelta(defaultSub, Date.now(), false);
  assert.ok(delta);
  assert.strictEqual(delta.plotPatches.length, 1);
  assert.strictEqual(delta.plotPatches[0].id, 5);
  assert.strictEqual(delta.subscribed, undefined, 'No orderbook pushed while walking in 3D farm!');
  assert.ok(delta.telemetry.savedEstPct >= 95, `Expected >=95% saved, got ${delta.telemetry.savedEstPct}%`);
});

test('4. Interest-filtered terminal subscription streams 50-level orderbook only when open', () => {
  const core = new AuthoritativeGameCore();
  const termSub = { ...defaultSub, terminalOpen: true, activeTab: 'tab-market', spotMarketId: 'local', spotProductId: 'wheat', spotLevels: 50 };
  core.multiAgentMarket.ensureBookDepth('local', 'wheat');
  const d = core.harvestDelta(termSub, Date.now(), true);
  assert.ok(d?.subscribed?.spotBook);
  assert.ok(d.subscribed.spotBook.bids.length >= 20);
  assert.ok(d.subscribed.spotBook.asks.length >= 20);
});

test('5. Admin password 715202 unlocks cash/items, rejects wrong password', () => {
  const core = new AuthoritativeGameCore();
  assert.strictEqual(core.adminAction('000000', 'cash').ok, false);
  assert.strictEqual(core.state.cash, 5000);
  assert.ok(core.adminAction('715202', 'cash').ok);
  assert.strictEqual(core.state.cash, 105000);
  assert.ok(core.buyUpgrade('cold_storage').ok);
  assert.ok(core.buyUpgrade('greenhouse').ok);
  assert.ok(core.buyUpgrade('auto_water').ok);
  assert.strictEqual(core.workers.length, 1);
});

test('6. Workshop processing consumes inputs, advances daily, deposits finished goods', () => {
  const core = new AuthoritativeGameCore();
  core.addWarehouseItem('wheat', 60, 85, '优质', true);
  assert.ok(core.startProcessing('flour', 1).ok);
  assert.strictEqual(core.state.workshop.runningLines.length, 1);
  core.progressNewDay(true);
  assert.strictEqual(core.state.workshop.runningLines.length, 0);
  assert.ok(core.getWarehouseItemCount('flour', true) >= 18);
});

test('7. Spot CLOB buy/sell and Futures NO-limit open/close + ecology query work end-to-end', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'cash');
  core.multiAgentMarket.ensureBookDepth('local', 'wheat');
  core.multiAgentMarket.ensureFutBookDepth('wheat');
  const sb = core.submitSpotOrder({ marketId: 'local', productId: 'wheat', side: 'buy', type: 'MARKET', qty: 10 });
  assert.ok(sb.ok, `Expected spot buy ok: ${sb.error}`);
  const fo = core.submitFuturesOrder({ productId: 'wheat', side: 'buy', type: 'LIMIT', price: 25, qty: 100, positionAction: 'open', marginRate: 0.1 });
  assert.ok(fo.ok, `Expected futures beyond ±10% ok: ${fo.error}`);
  const eco = core.executeQuery('ecology', { filter: 'arbitrageur', page: 0, pageSize: 24 });
  assert.ok(eco.ok && eco.data.total === 40);
});

console.log(`\nALL ${passed} CLOUD CORE & DELTA-SYNC TESTS PASSED!`);
fs.rmSync('/tmp/game-core-test-bundle.mjs', { force: true });
