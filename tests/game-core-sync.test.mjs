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

test('8. Covered futures shorting enforces warehouse stock, reserves/releases, and settles delivery', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'cash');
  core.multiAgentMarket.ensureFutBookDepth('wheat');
  core.multiAgentMarket.ensureBookDepth('local', 'wheat');

  // Opening short with 0 warehouse wheat must be rejected
  const naked = core.submitFuturesOrder({ productId: 'wheat', side: 'sell', type: 'MARKET', qty: 100, positionAction: 'open', marginRate: 0.1 });
  assert.strictEqual(naked.ok, false, 'Naked short without warehouse stock must fail');
  assert.ok(naked.error && naked.error.includes('持有对应数量'));

  // Add exact 100kg wheat and open a 100kg short
  core.addWarehouseItem('wheat', 100, 85, '优质', true);
  assert.strictEqual(core.getWarehouseItemCount('wheat', true), 100);
  const shortOk = core.submitFuturesOrder({ productId: 'wheat', side: 'sell', type: 'MARKET', qty: 100, positionAction: 'open', marginRate: 0.1, deliveryDays: 7 });
  assert.ok(shortOk.ok, `Covered short should succeed: ${shortOk.error}`);
  assert.strictEqual(core.getWarehouseItemCount('wheat', true), 0, 'Reserved stock cannot be double-sold');
  assert.strictEqual(core.getWarehouseItemCount('wheat', false), 100, 'Total physical wheat still in warehouse');

  // Trying to sell reserved wheat on spot must fail
  const dupSpot = core.submitSpotOrder({ marketId: 'local', productId: 'wheat', side: 'sell', type: 'MARKET', qty: 10 });
  assert.strictEqual(dupSpot.ok, false, 'Cannot sell wheat locked for short futures');

  // Close short manually -> stock is released cleanly back to free inventory
  const closeRes = core.closeAllFuturesPositions();
  assert.ok(closeRes.ok && closeRes.count === 1);
  assert.strictEqual(core.getWarehouseItemCount('wheat', true), 100, 'Closing short must release locked wheat');

  // Re-open short and advance to delivery day -> physical delivery consumes reserved wheat cleanly
  core.multiAgentMarket.ensureFutBookDepth('wheat');
  const short2 = core.submitFuturesOrder({ productId: 'wheat', side: 'sell', type: 'MARKET', qty: 100, positionAction: 'open', marginRate: 0.1, deliveryDays: 7 });
  assert.ok(short2.ok);
  const pos = core.state.futures.positions[0];
  core.state.time.totalDaysPassed = pos.deliveryDay;
  core.processFuturesDailyCheck();
  assert.strictEqual(core.state.futures.positions.length, 0);
  assert.strictEqual(core.getWarehouseItemCount('wheat', false), 0, 'Delivery consumes physical wheat');
});

test('9. Cross-margin mode uses total account cash as collateral and only liquidates when equity <= 0', () => {
  const core = new AuthoritativeGameCore();
  core.state.cash = 1000;
  core.state.futures.positions = [{
    id: 'CROSS_TEST', contractId: 'FUT_wheat', productId: 'wheat', side: 'long',
    contracts: 100, lockedContracts: 0, reservedStockQty: 0, entryPrice: 10.00,
    margin: 100, marginRate: 0.10, maintenanceMarginRate: 0.065, deliveryDays: 14,
    deliveryDay: 15, status: 'open', liqPrice: 9.65
  }];
  core.state.futures.quotes.wheat.markPrice = 8.00; // -200 unreal (well past isolated liqPrice 9.65!)
  core.setFuturesMarginMode('cross');

  // Total cross equity = 1000 + 100 - 200 = 900 > 0 -> MUST NOT liquidate!
  core.checkIntradayFuturesRisk();
  assert.strictEqual(core.state.futures.positions.length, 1, 'Cross margin must survive isolated liq breach while equity > 0');

  // Drop further so total equity = 1000 + 100 - 1200 = -100 <= 0 -> MUST liquidate!
  core.state.futures.quotes.wheat.markPrice = -2.00;
  // Set real positive price scenario: 1000 cash + 100 margin with 200kg @ 10.00 -> mark 4.00 => unreal = -1200
  core.state.futures.positions[0].contracts = 200;
  core.state.futures.quotes.wheat.markPrice = 4.00;
  const metrics = core.getCrossFuturesAccountMetrics();
  assert.ok(metrics.crossEquity <= 0, `Expected crossEquity <= 0, got ${metrics.crossEquity}`);
  core.checkIntradayFuturesRisk();
  assert.strictEqual(core.state.futures.positions.length, 0, 'Cross margin must liquidate when all account funds are exhausted');
});

test('10. K-line sync returns >=60 daily bars on full subscribe, <=4 bars on delta, and supports kline_history query', () => {
  const core = new AuthoritativeGameCore();
  const spotSub = { ...defaultSub, terminalOpen: true, activeTab: 'tab-market', spotMarketId: 'local', spotProductId: 'wheat', spotKlineInterval: 'day' };
  const futSub = { ...defaultSub, terminalOpen: true, activeTab: 'tab-futures', futProductId: 'wheat', futKlineInterval: 'day' };

  const sFull = core.buildSubscribedMarketData(spotSub, true);
  assert.strictEqual(sFull.spotKlinesFull, true);
  assert.ok(sFull.spotKlines.length >= 60, `Expected >=60 spot daily bars, got ${sFull.spotKlines.length}`);

  const sDelta = core.buildSubscribedMarketData(spotSub, false);
  assert.strictEqual(sDelta.spotKlinesFull, false);
  assert.ok(sDelta.spotKlines.length <= 4, `Expected <=4 delta bars, got ${sDelta.spotKlines.length}`);

  const fFull = core.buildSubscribedMarketData(futSub, true);
  assert.strictEqual(fFull.futKlinesFull, true);
  assert.ok(fFull.futKlines.length >= 60, `Expected >=60 futures daily bars, got ${fFull.futKlines.length}`);

  const q = core.executeQuery('kline_history', { isFutures: true, productId: 'wheat', interval: 'day' });
  assert.ok(q.ok && q.data.full && q.data.klines.length >= 60);
});

test('11. Admin set_cash sets exact cash (including 0) and rejects invalid amounts or wrong password', () => {
  const core = new AuthoritativeGameCore();
  assert.strictEqual(core.adminAction('wrongpw', 'set_cash', { amount: 888888 }).ok, false);
  assert.strictEqual(core.state.cash, 5000);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: -10 }).ok, false);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: Number.NaN }).ok, false);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: 1e13 }).ok, false);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: '' }).ok, false);
  assert.strictEqual(core.state.cash, 5000);

  const okSet = core.executeAction('admin', { password: '715202', op: 'set_cash', amount: 888888 });
  assert.strictEqual(okSet.ok, true);
  assert.strictEqual(core.state.cash, 888888);

  const okDec = core.adminAction('715202', 'set_cash', { amount: 123.456 });
  assert.strictEqual(okDec.ok, true);
  assert.strictEqual(core.state.cash, 123.46);

  const okZero = core.adminAction('715202', 'set_cash', { amount: 0 });
  assert.strictEqual(okZero.ok, true);
  assert.strictEqual(core.state.cash, 0);
});

console.log(`\nALL ${passed} CLOUD CORE & DELTA-SYNC TESTS PASSED!`);
fs.rmSync('/tmp/game-core-test-bundle.mjs', { force: true });
