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

test('1. Initial state has exact 17 crops, 32/1000 unlocked plots, ¥500 cash, 240 NPC traders (12 roles, all ¥500)', () => {
  const core = new AuthoritativeGameCore();
  assert.strictEqual(core.state.cash, 500);
  assert.strictEqual(core.state.playerCanPlant, true);
  assert.strictEqual(core.state.simConfig.futuresDeliveryCycleDays, 30);
  assert.strictEqual(core.state.simConfig.closedProducts.length, 17);
  assert.ok(core.state.simConfig.closedProducts.includes('seed_wheat'));
  assert.strictEqual(core.state.plots.length, 1000);
  assert.strictEqual(core.state.plots.filter(p => p.unlocked).length, 32);
  assert.strictEqual(core.multiAgentMarket.agents.length, 240);
  assert.ok(core.multiAgentMarket.agents.every(a => a.initialCapital === 500), 'All 240 agents must start at ¥500');
  assert.strictEqual(core.state.orders.length, 8);
  assert.strictEqual(Object.keys(core.state.futures.quotes).length, 36);
});

test('2. Full farming lifecycle: plant -> water -> grow -> harvest -> XP & warehouse', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'update_sim_config', { config: { cropDeathBaseProb: 0, cropDeathStressBonus: 0, seedDropProb0: 0, seedDropProb1: 0, seedDropProb2: 1 } });
  assert.ok(core.plantCropInternal(0, 'wheat').ok);
  assert.strictEqual(core.state.plots[0].crop.cropId, 'wheat');
  assert.ok(core.waterPlot(0).ok);
  // Advance days until mature
  for (let i = 0; i < 8; i++) core.progressNewDay(true);
  assert.strictEqual(core.state.plots[0].crop.stage, 'mature');
  const h = core.harvestPlot(0);
  assert.ok(h.ok && h.yield > 0);
  assert.strictEqual(h.seedDropped, 2, 'Seed drop must honor configured 0-2 probability');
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

test('4. Interest-filtered terminal subscription & book_snapshot support up to 500 levels (spot unlimited)', () => {
  const core = new AuthoritativeGameCore();
  const termSub = { ...defaultSub, terminalOpen: true, activeTab: 'tab-market', spotMarketId: 'local', spotProductId: 'wheat', spotLevels: 500 };
  const d = core.harvestDelta(termSub, Date.now(), true);
  assert.ok(d?.subscribed?.spotBook);
  assert.strictEqual(d.subscribed.spotBook.maxLevels, 500);
  assert.strictEqual(d.subscribed.spotBook.limitDown, null, 'Spot must have no limit-down');
  assert.strictEqual(d.subscribed.spotBook.limitUp, null, 'Spot must have no limit-up');
  assert.ok(d.subscribed.spotBook.bids.length >= 200, `Expected >=200 spot bids, got ${d.subscribed.spotBook.bids.length}`);
  assert.ok(d.subscribed.spotBook.asks.length >= 200, `Expected >=200 spot asks, got ${d.subscribed.spotBook.asks.length}`);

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
  assert.strictEqual(core.state.cash, 500);
  assert.ok(core.adminAction('715202', 'cash').ok);
  assert.strictEqual(core.state.cash, 100500);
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
  assert.strictEqual(core.state.cash, 500);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: -10 }).ok, false);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: Number.NaN }).ok, false);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: 1e13 }).ok, false);
  assert.strictEqual(core.adminAction('715202', 'set_cash', { amount: '' }).ok, false);
  assert.strictEqual(core.state.cash, 500);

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
  assert.strictEqual(core.state.spotLimitOrders[0].pegMode, 'OPP_FAR');
  assert.strictEqual(sBook.bids.length, 1);
  assert.strictEqual(sBook.bids[0].pegMode, 'OPP_FAR');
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
  assert.strictEqual(fBook.pendingMarketOrders.length, 0, 'OPP_FAR liquidation must rest visibly on book rather than pendingMarketOrders');
  assert.strictEqual(fBook.asks.length, 1, 'Liquidation OPP_FAR ask must rest visibly on fBook.asks');
  assert.strictEqual(fBook.asks[0].pegMode, 'OPP_FAR');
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

test('13. Admin backend manages simConfig, real player, single/batch simulated agents & market makers, and rejects wrong password', () => {
  const core = new AuthoritativeGameCore();
  assert.strictEqual(core.executeQuery('admin_get_config', { password: 'wrong' }).ok, false);
  assert.strictEqual(core.executeQuery('admin_list_agents', { password: 'wrong' }).ok, false);
  assert.strictEqual(core.executeQuery('admin_get_agent', { password: 'wrong', agentId: 'x' }).ok, false);

  const listAll = core.executeQuery('admin_list_agents', { password: '715202', page: 0, pageSize: 100 });
  assert.strictEqual(listAll.ok, true);
  assert.strictEqual(listAll.data.total, 240);

  const mmList = core.executeQuery('admin_list_agents', { password: '715202', role: 'market_maker', pageSize: 50 });
  assert.ok(mmList.ok && mmList.data.total >= 8);
  const mmId = mmList.data.items[0].agentId;

  const updMm = core.adminAction('715202', 'update_agent', {
    agentId: mmId,
    patch: {
      cash: 8888,
      loanBalance: 123,
      canPlant: true,
      farmPlots: 15,
      riskAppetite: 0.77,
      inventorySet: { wheat: 66, seed_wheat: 12 },
      status: 'ACTIVE'
    }
  });
  assert.strictEqual(updMm.ok, true);

  const gotMm = core.executeQuery('admin_get_agent', { password: '715202', agentId: mmId });
  assert.strictEqual(gotMm.ok, true);
  assert.strictEqual(gotMm.data.cash, 8888);
  assert.strictEqual(gotMm.data.loanBalance, 123);
  assert.strictEqual(gotMm.data.canPlant, true);
  assert.strictEqual(gotMm.data.farmPlots, 15);
  assert.strictEqual(gotMm.data.riskAppetite, 0.77);
  assert.strictEqual(gotMm.data.inventory.wheat, 66);
  assert.strictEqual(gotMm.data.inventory.seed_wheat, 12);

  // Batch update market makers
  const batchRes = core.adminAction('715202', 'batch_update_agents', {
    role: 'market_maker',
    patch: { cash: 1234, canPlant: false }
  });
  assert.strictEqual(batchRes.ok, true);
  assert.strictEqual(batchRes.data.updated, mmList.data.total);
  const gotMm2 = core.executeQuery('admin_get_agent', { password: '715202', agentId: mmId });
  assert.strictEqual(gotMm2.data.cash, 1234);
  assert.strictEqual(gotMm2.data.canPlant, false);

  // Real player update: disable planting blocks plantCropInternal
  const updP = core.adminAction('715202', 'update_player', {
    patch: { cash: 777, playerCanPlant: false, unlockedPlots: 40, inventorySet: { seed_wheat: 5, wheat: 20 } }
  });
  assert.strictEqual(updP.ok, true);
  assert.strictEqual(core.state.cash, 777);
  assert.strictEqual(core.state.playerCanPlant, false);
  assert.strictEqual(core.state.plots.filter(p => p.unlocked).length, 40);
  const blockedPlant = core.plantCropInternal(0, 'wheat');
  assert.strictEqual(blockedPlant.ok, false);
  core.adminAction('715202', 'update_player', { patch: { playerCanPlant: true } });

  // update_sim_config enforces fixed futuresDeliveryCycleDays === 30 even if payload tries custom days
  const cfgRes = core.adminAction('715202', 'update_sim_config', {
    config: { seedDropProb0: 0.1, seedDropProb1: 0.2, seedDropProb2: 0.7, cropDeathBaseProb: 0.15, cropDeathStressBonus: 0.2, cropDeathMaxProb: 0.6, futuresDeliveryCycleDays: 7 }
  });
  assert.strictEqual(cfgRes.ok, true);
  assert.strictEqual(cfgRes.data.simConfig.futuresDeliveryCycleDays, 30);
  assert.strictEqual(core.executeQuery('admin_get_config', { password: '715202' }).data.simConfig.cropDeathBaseProb, 0.15);

  // reset_all_funds_500 resets player & all 240 agents to ¥500
  const rst = core.adminAction('715202', 'reset_all_funds_500');
  assert.strictEqual(rst.ok, true);
  assert.strictEqual(core.state.cash, 500);
  assert.strictEqual(rst.data.agentsReset, 240);
  assert.ok(core.multiAgentMarket.agents.every(a => a.cash === 500 && a.initialCapital === 500));
});

test('14. Player harvest drops 0-2 seeds per simConfig and crop death kills crops when probability is 1.0', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'update_player', { patch: { inventorySet: { seed_wheat: 3 } } });
  // Zero death, guaranteed 2 seed drops
  core.adminAction('715202', 'update_sim_config', {
    config: { seedDropProb0: 0, seedDropProb1: 0, seedDropProb2: 1, cropDeathBaseProb: 0, cropDeathStressBonus: 0, cropDeathMaxProb: 0 }
  });
  assert.strictEqual(core.plantCropInternal(0, 'wheat').ok, true);
  core.adminAction('715202', 'mature');
  const h2 = core.harvestPlot(0);
  assert.strictEqual(h2.ok, true);
  assert.strictEqual(h2.seedDropped, 2);

  // Guaranteed 0 seed drops
  core.adminAction('715202', 'update_sim_config', {
    config: { seedDropProb0: 1, seedDropProb1: 0, seedDropProb2: 0, cropDeathBaseProb: 0, cropDeathStressBonus: 0, cropDeathMaxProb: 0 }
  });
  assert.strictEqual(core.plantCropInternal(1, 'wheat').ok, true);
  core.adminAction('715202', 'mature');
  const h0 = core.harvestPlot(1);
  assert.strictEqual(h0.ok, true);
  assert.strictEqual(h0.seedDropped, 0);

  // Guaranteed 100% crop death on daily reset
  core.adminAction('715202', 'update_sim_config', {
    config: { cropDeathBaseProb: 1, cropDeathStressBonus: 0, cropDeathMaxProb: 1 }
  });
  assert.strictEqual(core.plantCropInternal(2, 'wheat').ok, true);
  assert.ok(core.state.plots[2].crop);
  core.progressNewDay(true);
  assert.strictEqual(core.state.plots[2].crop, null, '100% death probability must kill planted crop on new day');
});

test('15. Fixed 30-day delivery cycle ignores custom days; T-3/T-2/T-1 reduces excess; T-0 partial physical delivery & force-close', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'cash');
  const mkt = core.multiAgentMarket;
  const fBook = mkt.futBooks.wheat;

  // Prepare deep real opposing book so opens and forced reductions fill immediately
  fBook.bids = [];
  fBook.asks = [];
  fBook.pendingMarketOrders = [];
  fBook.lastTradePrice = 10.00;
  mkt.agents.forEach(a => { a.futPositions = {}; a.frozenCash = 0; a.frozenInventory = {}; });
  const buyer = mkt.activeFunds[0];
  const seller = mkt.activeFunds[1];
  buyer.cash = 500000;
  seller.cash = 500000;
  mkt._submitAgentFutOrder(seller, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 500, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
  mkt._submitAgentFutOrder(buyer, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 9.90, qty: 500, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

  // Attempt custom deliveryDays: 7 -> MUST lock to D30!
  const openRes = core.submitFuturesOrder({ productId: 'wheat', side: 'buy', type: 'LIMIT', price: 10.00, qty: 100, marginRate: 0.20, deliveryDays: 7 });
  assert.strictEqual(openRes.ok, true);
  assert.strictEqual(core.state.futures.positions.length, 1);
  const pos = core.state.futures.positions[0];
  assert.strictEqual(pos.deliveryDay, 30, 'Player futures delivery must ignore custom deliveryDays and lock to 30-day cycle');

  // Set player cash to ¥160 (tail per unit = ¥8 -> max deliverable = 20kg out of 100kg, excess = 80kg)
  core.state.cash = 160;
  core.state.time.totalDaysPassed = 27; // T-3 -> reduce ceil(80 * 0.35) = 28kg -> 72kg left
  core.processFuturesDailyCheck();
  assert.strictEqual(pos.contracts, 72, `Expected T-3 forced reduction to 72kg, got ${pos.contracts}`);

  // Set player cash to ¥160 (max deliverable = 20kg, excess = 52kg) at T-2 -> reduce ceil(52 * 0.50) = 26kg -> 46kg left
  core.state.cash = 160;
  core.state.time.totalDaysPassed = 28;
  core.processFuturesDailyCheck();
  assert.strictEqual(pos.contracts, 46, `Expected T-2 forced reduction to 46kg, got ${pos.contracts}`);

  // T-1 with ¥160 (max deliverable = 20kg, excess = 26kg) -> reduce ceil(26 * 0.75) = 20kg -> 26kg left
  core.state.cash = 160;
  core.state.time.totalDaysPassed = 29;
  core.processFuturesDailyCheck();
  assert.strictEqual(pos.contracts, 26, `Expected T-1 forced reduction to 26kg, got ${pos.contracts}`);

  // T-0 with ¥80 (tail = ¥8/kg -> max deliverable = 10kg), so 10kg physically delivered to warehouse & 16kg force-closed!
  const whWheat = () => core.state.warehouse.items.filter(x => x.cropId === 'wheat').reduce((s, x) => s + x.quantity, 0);
  core.state.cash = 80;
  const whBefore = whWheat();
  core.state.time.totalDaysPassed = 30;
  core.processFuturesDailyCheck();
  assert.strictEqual(whWheat(), whBefore + 10, 'T-0 must physically deliver deliverable portion (10kg)');
  assert.strictEqual(core.state.futures.positions.length, 0, 'T-0 must force-liquidate remaining non-deliverable excess (16kg)');
});

test('16. Seed markets default closed; admin update_closed_products cancels orders, refunds assets, blocks trading, reopens, and migrateState defaults seeds closed', () => {
  const core = new AuthoritativeGameCore();
  core.adminAction('715202', 'cash');
  const cash0 = core.state.cash;

  // Fresh seed market is closed by default
  assert.strictEqual(core.isProductMarketClosed('seed_wheat'), true);
  const seedTry = core.submitSpotOrder({ marketId: 'local', productId: 'seed_wheat', side: 'buy', type: 'MARKET', qty: 5 });
  assert.strictEqual(seedTry.ok, false);
  assert.strictEqual(core.state.cash, cash0, 'Closed seed order must not deduct cash');
  const seedBook = core.executeQuery('book_snapshot', { isFutures: false, marketId: 'local', productId: 'seed_wheat', levels: 50 });
  assert.strictEqual(seedBook.data.marketClosed, true);
  assert.strictEqual(seedBook.data.bids.length, 0);
  assert.strictEqual(seedBook.data.asks.length, 0);

  // Place resting Spot buy & Futures buy orders on open wheat market
  const sRest = core.submitSpotOrder({ marketId: 'local', productId: 'wheat', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 1.00, qty: 10 });
  const fRest = core.submitFuturesOrder({ productId: 'wheat', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 1.00, qty: 100, marginRate: 0.20 });
  assert.strictEqual(sRest.ok, true);
  assert.strictEqual(fRest.ok, true);
  assert.ok(core.state.spotLimitOrders.length >= 1);
  assert.ok(core.state.futures.openOrders.length >= 1);
  const cashBeforeClose = core.state.cash;

  // Admin closes wheat market -> cancels resting orders, refunds frozen cash, clears books, blocks player & agents
  const closeRes = core.adminAction('715202', 'update_closed_products', { productId: 'wheat', closed: true });
  assert.strictEqual(closeRes.ok, true);
  assert.strictEqual(core.isProductMarketClosed('wheat'), true);
  assert.strictEqual(core.state.spotLimitOrders.filter(o => o.productId === 'wheat').length, 0);
  assert.strictEqual(core.state.futures.openOrders.filter(o => o.productId === 'wheat').length, 0);
  assert.ok(core.state.cash > cashBeforeClose, 'Closing market must refund frozen cash from canceled resting orders');

  const wSpotBlock = core.submitSpotOrder({ marketId: 'local', productId: 'wheat', side: 'buy', type: 'MARKET', qty: 1 });
  const wFutBlock = core.submitFuturesOrder({ productId: 'wheat', side: 'buy', type: 'MARKET', qty: 100, marginRate: 0.20 });
  assert.strictEqual(wSpotBlock.ok, false);
  assert.strictEqual(wFutBlock.ok, false);
  const agentTry = core.multiAgentMarket._submitAgentSpotOrder(core.multiAgentMarket.activeFunds[0], 'local', 'wheat', { side: 'buy', type: 'MARKET', qty: 1 });
  assert.strictEqual(agentTry, null);

  // Admin reopens wheat & opens all seeds -> restores book depth & allows trading
  assert.strictEqual(core.adminAction('715202', 'update_closed_products', { productId: 'wheat', closed: false }).ok, true);
  assert.strictEqual(core.isProductMarketClosed('wheat'), false);
  const wBookReopen = core.executeQuery('book_snapshot', { isFutures: false, marketId: 'local', productId: 'wheat', levels: 50 });
  assert.strictEqual(wBookReopen.data.marketClosed, false);
  assert.ok(wBookReopen.data.bids.length > 0 || wBookReopen.data.asks.length > 0);

  assert.strictEqual(core.adminAction('715202', 'update_closed_products', { preset: 'open_all_seeds' }).ok, true);
  assert.strictEqual(core.isProductMarketClosed('seed_wheat'), false);
  assert.strictEqual(core.state.simConfig.closedProducts.length, 0);

  // migrateState on legacy save without simConfig.closedProducts defaults all 17 seeds closed
  const migrated = core.migrateState({ cash: 500, simConfig: { cropDeathBaseProb: 0.05 } });
  assert.strictEqual(migrated.simConfig.closedProducts.length, 17);
  assert.ok(migrated.simConfig.closedProducts.includes('seed_wheat'));
});

console.log(`\nALL ${passed} CLOUD CORE & DELTA-SYNC TESTS PASSED!`);
fs.rmSync('/tmp/game-core-test-bundle.mjs', { force: true });
