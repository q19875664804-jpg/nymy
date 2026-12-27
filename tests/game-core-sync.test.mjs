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

test('1. Initial state has exact 17 crops, 32/1000 unlocked plots, ¥5000 cash, 240 NPC traders (12 roles)', () => {
  const core = new AuthoritativeGameCore();
  assert.strictEqual(core.state.cash, 5000);
  assert.strictEqual(core.state.plots.length, 1000);
  assert.strictEqual(core.state.plots.filter(p => p.unlocked).length, 32);
  assert.strictEqual(core.multiAgentMarket.agents.length, 240);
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

test('4. Interest-filtered terminal subscription & book_snapshot support up to 500 levels (spot no limit-down)', () => {
  const core = new AuthoritativeGameCore();
  const termSub = { ...defaultSub, terminalOpen: true, activeTab: 'tab-market', spotMarketId: 'local', spotProductId: 'wheat', spotLevels: 500 };
  const d = core.harvestDelta(termSub, Date.now(), true);
  assert.ok(d?.subscribed?.spotBook);
  assert.strictEqual(d.subscribed.spotBook.maxLevels, 500);
  assert.strictEqual(d.subscribed.spotBook.limitDown, null, 'Spot must have no limit-down');
  assert.ok(d.subscribed.spotBook.limitUp != null, 'Spot must retain +10% limit-up');
  assert.ok(d.subscribed.spotBook.bids.length >= 200, `Expected >=200 spot bids, got ${d.subscribed.spotBook.bids.length}`);
  assert.ok(d.subscribed.spotBook.asks.length >= 20);

  const futSub = { ...defaultSub, terminalOpen: true, activeTab: 'tab-futures', futProductId: 'wheat', futLevels: 500 };
  const df = core.harvestDelta(futSub, Date.now(), true);
  assert.ok(df?.subscribed?.futBook);
  assert.strictEqual(df.subscribed.futBook.maxLevels, 500);
  assert.ok(df.subscribed.futBook.bids.length >= 200, `Expected >=200 fut bids, got ${df.subscribed.futBook.bids.length}`);
  assert.ok(df.subscribed.futBook.asks.length >= 200, `Expected >=200 fut asks, got ${df.subscribed.futBook.asks.length}`);

  const qSpot = core.executeQuery('book_snapshot', { isFutures: false, marketId: 'local', productId: 'wheat', levels: 500 });
  assert.ok(qSpot.ok && qSpot.data.maxLevels === 500 && qSpot.data.bids.length >= 200);
  const qFut = core.executeQuery('book_snapshot', { isFutures: true, productId: 'wheat', levels: 500 });
  assert.ok(qFut.ok && qFut.data.maxLevels === 500 && qFut.data.bids.length >= 200 && qFut.data.asks.length >= 200);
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

test('7. Spot CLOB buy/sell and Futures NO-limit open/close + counterparties + ecology query work end-to-end', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'cash');
  core.multiAgentMarket.ensureBookDepth('local', 'wheat');
  core.multiAgentMarket.ensureFutBookDepth('wheat');
  const sb = core.submitSpotOrder({ marketId: 'local', productId: 'wheat', side: 'buy', type: 'MARKET', qty: 10 });
  assert.ok(sb.ok, `Expected spot buy ok: ${sb.error}`);
  assert.ok(core.state.spotFills[0]?.counterparty, 'Spot fill must record counterparty name');
  assert.ok(core.state.spotFills[0]?.counterpartyId, 'Spot fill must record counterpartyId');
  assert.ok(core.state.spotFills[0]?.counterpartyRole, 'Spot fill must record counterpartyRole');

  core.multiAgentMarket.ensureFutBookDepth('wheat');
  const fo = core.submitFuturesOrder({ productId: 'wheat', side: 'buy', type: 'MARKET', qty: 100, positionAction: 'open', marginRate: 0.1 });
  assert.ok(fo.ok, `Expected futures market open ok: ${fo.error}`);
  assert.ok(core.state.futures.fills[0]?.counterparty, 'Futures fill must record counterparty name');
  assert.ok(core.state.futures.fills[0]?.counterpartyId, 'Futures fill must record counterpartyId');
  assert.ok(core.state.futures.fills[0]?.counterpartyRole, 'Futures fill must record counterpartyRole');

  const foLimit = core.submitFuturesOrder({ productId: 'wheat', side: 'buy', type: 'LIMIT', price: 25, qty: 100, positionAction: 'open', marginRate: 0.1 });
  assert.ok(foLimit.ok, `Expected futures beyond ±10% ok: ${foLimit.error}`);
  const eco = core.executeQuery('ecology', { filter: 'arbitrageur', page: 0, pageSize: 24 });
  assert.ok(eco.ok && eco.data.total === 40 && eco.data.items[0].typeLabel);
  const ecoAll = core.executeQuery('ecology', { filter: 'all', page: 0, pageSize: 24 });
  assert.ok(ecoAll.ok && ecoAll.data.total === 240);
});

test('8. Naked futures shorting works without warehouse stock, never locks stock, and logs counterparties on open/close/default', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'cash');
  core.multiAgentMarket.ensureFutBookDepth('wheat');
  core.multiAgentMarket.ensureBookDepth('local', 'wheat');

  // Opening short with 0 warehouse wheat MUST succeed with margin only
  assert.strictEqual(core.getWarehouseItemCount('wheat', false), 0);
  const naked = core.submitFuturesOrder({ productId: 'wheat', side: 'sell', type: 'MARKET', qty: 100, positionAction: 'open', marginRate: 0.1, deliveryDays: 7 });
  assert.ok(naked.ok, `Naked short without warehouse stock must succeed: ${naked.error}`);
  assert.ok(core.state.futures.fills[0]?.counterparty, 'Naked short fill must record counterparty');
  assert.ok(core.state.futures.fills[0]?.counterpartyRole, 'Naked short fill must record counterpartyRole');

  // Adding 100kg wheat and opening another 100kg short must NOT lock warehouse wheat
  core.addWarehouseItem('wheat', 100, 85, '优质', true);
  core.multiAgentMarket.ensureFutBookDepth('wheat');
  const shortWithStock = core.submitFuturesOrder({ productId: 'wheat', side: 'sell', type: 'MARKET', qty: 100, positionAction: 'open', marginRate: 0.1, deliveryDays: 7 });
  assert.ok(shortWithStock.ok, `Short with stock present should succeed: ${shortWithStock.error}`);
  assert.strictEqual(core.getWarehouseItemCount('wheat', true), 100, 'Futures short must NOT lock warehouse stock');

  // Selling 10kg on Spot must succeed because wheat is unlocked
  const spotSell = core.submitSpotOrder({ marketId: 'local', productId: 'wheat', side: 'sell', type: 'MARKET', qty: 10 });
  assert.ok(spotSell.ok, `Selling unlocked wheat on spot must succeed: ${spotSell.error}`);

  // Close all shorts manually -> records real counterparty
  const closeRes = core.closeAllFuturesPositions();
  for (let step = 0; step < 25 && core.state.futures.positions.length > 0; step++) {
    core.multiAgentMarket.futBooks.wheat.repegOpp1Orders();
  }
  assert.ok(closeRes.ok && closeRes.count >= 1);
  assert.ok(core.state.futures.fills[0]?.counterparty && core.state.futures.fills[0]?.counterpartyRole);

  // Re-open uncovered short with 0 stock (consume remaining 90kg first) and hit delivery day -> forced default close logs real counterparty
  core.consumeWarehouseItem('wheat', core.getWarehouseItemCount('wheat', false), false);
  assert.strictEqual(core.getWarehouseItemCount('wheat', false), 0);
  core.cancelAllFuturesOrders();
  core.multiAgentMarket.ensureFutBookDepth('wheat');
  const short2 = core.submitFuturesOrder({ productId: 'wheat', side: 'sell', type: 'MARKET', qty: 100, positionAction: 'open', marginRate: 0.1, deliveryDays: 7 });
  assert.ok(short2.ok);
  for (let step = 0; step < 15 && core.state.futures.openOrders.length > 0; step++) {
    core.multiAgentMarket.futBooks.wheat.repegOpp1Orders();
  }
  const pos = core.state.futures.positions[0];
  const ins0 = core.state.futures.insuranceFund;
  core.state.time.totalDaysPassed = pos.deliveryDay;
  core.processFuturesDailyCheck();
  for (let step = 0; step < 25 && core.state.futures.positions.length > 0; step++) {
    core.multiAgentMarket.futBooks.wheat.repegOpp1Orders();
  }
  assert.strictEqual(core.state.futures.positions.length, 0);
  assert.ok(core.state.futures.insuranceFund > ins0, 'Delivery default must charge 5% penalty into insuranceFund');
  const liqFill = core.state.futures.fills[0];
  assert.strictEqual(liqFill.action, 'liquidation');
  assert.ok(liqFill.counterparty && liqFill.counterpartyId && liqFill.counterpartyRole, 'Delivery default fill must record real counterparty');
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
  for (let step = 0; step < 25 && core.state.futures.positions.length > 0; step++) {
    core.multiAgentMarket.futBooks.wheat.repegOpp1Orders();
  }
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

test('12. Persistent Spot/Futures MARKET orders and forced liquidations eat arriving quotes until 100% filled', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'cash');
  const mkt = core.multiAgentMarket;
  const sBook = mkt.spotBooks['local|wheat'];
  const fBook = mkt.futBooks.wheat;

  // Empty spot asks except 4kg @ ¥10.00 -> submit 10kg MARKET buy
  sBook.bids = [];
  sBook.asks = [];
  sBook.pendingMarketOrders = [];
  sBook.setPriceLimits(10.00, 0.10, null);
  sBook.lastTradePrice = 10.00;
  const seller1 = mkt.activeFarmers[0];
  seller1.inventory.wheat = 50;
  seller1.frozenInventory.wheat = 0;
  mkt._submitAgentSpotOrder(seller1, 'local', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 4 });

  const sOrd = core.submitSpotOrder({ marketId: 'local', productId: 'wheat', side: 'buy', type: 'MARKET', qty: 10 });
  assert.ok(sOrd.ok && sOrd.data.filled === 4 && sOrd.data.remaining === 6);
  assert.strictEqual(core.state.spotLimitOrders.length, 1);
  assert.strictEqual(core.state.spotLimitOrders[0].type, 'LIMIT');
  assert.strictEqual(core.state.spotLimitOrders[0].originalType, 'MARKET');
  assert.strictEqual(core.state.spotLimitOrders[0].pegMode, 'OPP_1');
  assert.strictEqual(sBook.bids.length, 1);
  assert.strictEqual(sBook.bids[0].pegMode, 'OPP_1');
  assert.strictEqual(core.state.spotLimitOrders[0].remaining, 6);

  // New ask of 10kg arrives -> eats remaining 6kg automatically and removes from openOrders
  const seller2 = mkt.activeFarmers[1];
  seller2.inventory.wheat = 50;
  seller2.frozenInventory.wheat = 0;
  mkt._submitAgentSpotOrder(seller2, 'local', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.10, qty: 10 });
  core._syncSpotOrdersState();
  assert.strictEqual(core.state.spotLimitOrders.length, 0);
  assert.strictEqual(sBook.pendingMarketOrders.length, 0);
  assert.ok(core.getWarehouseItemCount('wheat', false) >= 10);

  // Futures persistent forced liquidation: position 200kg long @ 10.00 with empty bids -> stays open, rejects USER cancel, eats 2 arriving bids
  fBook.bids = [];
  fBook.asks = [];
  fBook.pendingMarketOrders = [];
  mkt.playerFutOrders = [];
  mkt.agents.forEach(a => { a.futPositions = {}; a.frozenCash = 0; a.frozenInventory = {}; });
  core.state.futures.marginMode = 'isolated';
  core.state.futures.positions = [{
    id: 'LIQ_PERSIST_1', contractId: 'FUT_wheat', productId: 'wheat', side: 'long',
    contracts: 200, lockedContracts: 0, reservedStockQty: 0, entryPrice: 10.00,
    margin: 200, marginRate: 0.10, maintenanceMarginRate: 0.065, deliveryDays: 14,
    deliveryDay: 15, status: 'open', liqPrice: 9.65
  }];
  core.state.futures.quotes.wheat.markPrice = 8.50;
  core.checkIntradayFuturesRisk();

  assert.strictEqual(core.state.futures.positions[0].liquidating, true);
  assert.strictEqual(core.state.futures.openOrders.length, 1);
  assert.strictEqual(core.state.futures.openOrders[0].isLiquidation, true);
  const liqOrderId = core.state.futures.openOrders[0].orderId;
  assert.strictEqual(core.cancelFuturesOrder(liqOrderId).ok, false, 'Liquidation order must NOT be manually cancelable');
  assert.strictEqual(core.cancelAllFuturesOrders().count, 0, 'cancelAllFuturesOrders must skip liquidation orders');
  assert.strictEqual(fBook.pendingMarketOrders.length, 0, 'OPP_1 liquidation must rest visibly on book rather than pendingMarketOrders');
  assert.strictEqual(fBook.asks.length, 1, 'Liquidation OPP_1 ask must rest visibly on fBook.asks');
  assert.strictEqual(fBook.asks[0].pegMode, 'OPP_1');
  assert.strictEqual(fBook.asks[0].type, 'LIMIT');
  assert.strictEqual(fBook.asks[0].isLiquidation, true);

  const buyer1 = mkt.activeFunds[0];
  const buyer2 = mkt.activeFunds[1];
  buyer1.cash = 200000;
  buyer2.cash = 200000;
  mkt._submitAgentFutOrder(buyer1, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 9.50, qty: 80, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
  assert.strictEqual(core.state.futures.positions[0].contracts, 120);
  mkt._submitAgentFutOrder(buyer2, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 9.40, qty: 120, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

  assert.strictEqual(core.state.futures.positions.length, 0, 'Persistent liquidation must close 100% of position once depth arrives');
  assert.strictEqual(core.state.futures.openOrders.length, 0);
  assert.strictEqual(fBook.pendingMarketOrders.length, 0);
  assert.strictEqual(fBook.asks.filter(o => o.isLiquidation).length, 0);
  const lastLiqFill = core.state.futures.fills[0];
  assert.strictEqual(lastLiqFill.action, 'liquidation');
  assert.ok(lastLiqFill.counterparty && lastLiqFill.counterpartyRole);
});

console.log(`\nALL ${passed} CLOUD CORE & DELTA-SYNC TESTS PASSED!`);
fs.rmSync('/tmp/game-core-test-bundle.mjs', { force: true });
