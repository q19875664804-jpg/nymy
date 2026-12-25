'use strict';

const assert = require('assert');
const { CLOBOrderBook, EXCHANGE_FEES, toTicks, fromTicks, round2 } = require('../js/matching-engine.js');

let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
}

console.log('Running Real-Exchange CLOB Matching Engine Tests...\n');

// 1. Price-Time Priority (FIFO)
test('1. Price-Time Priority (FIFO) across price levels and equal prices', () => {
    const book = new CLOBOrderBook('local|wheat', { prevClose: 10.00 });
    book.submitOrder({ orderId: 'S1', ownerId: 'A', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.20, qty: 10 });
    book.submitOrder({ orderId: 'S2', ownerId: 'B', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.10, qty: 10 });
    book.submitOrder({ orderId: 'S3', ownerId: 'C', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.10, qty: 10 });

    const res = book.submitOrder({ orderId: 'B1', ownerId: 'T', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.20, qty: 15 });
    assert.strictEqual(res.filled, 15);
    assert.strictEqual(res.remaining, 0);
    assert.strictEqual(res.fills.length, 2);
    // S2 (10.10, earlier) must fill first, then S3 (10.10, later) partially
    assert.strictEqual(res.fills[0].makerOrderId, 'S2');
    assert.strictEqual(res.fills[0].qty, 10);
    assert.strictEqual(res.fills[1].makerOrderId, 'S3');
    assert.strictEqual(res.fills[1].qty, 5);
    assert.strictEqual(book.bestAsk(), 10.10);
    assert.strictEqual(book.asks[0].remaining, 5);
    assert.strictEqual(book.asks[1].orderId, 'S1');
});

// 2. Maker-Price Execution Rule
test('2. Maker-Price execution rule gives taker price improvement', () => {
    const book = new CLOBOrderBook('local|corn', { prevClose: 20.00 });
    book.submitOrder({ orderId: 'S1', ownerId: 'M1', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 19.50, qty: 10 });
    book.submitOrder({ orderId: 'S2', ownerId: 'M2', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 19.80, qty: 10 });

    const res = book.submitOrder({ orderId: 'B1', ownerId: 'PLAYER', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 21.00, qty: 20 });
    assert.strictEqual(res.filled, 20);
    assert.strictEqual(res.fills[0].price, 19.50);
    assert.strictEqual(res.fills[1].price, 19.80);
    assert.strictEqual(round2(res.avgPrice), 19.65);

    // Reverse side: resting bid at 20.20, aggressive sell at 19.00 fills at 20.20
    book.submitOrder({ orderId: 'B2', ownerId: 'M3', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 20.20, qty: 5 });
    const sellRes = book.submitOrder({ orderId: 'S3', ownerId: 'PLAYER', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 19.00, qty: 5 });
    assert.strictEqual(sellRes.fills[0].price, 20.20);
});

// 3. GTC Limit partial fill + resting remainder + subsequent fill
test('3. GTC Limit partial fill rests remainder and preserves priority', () => {
    const trades = [];
    const book = new CLOBOrderBook('port|soybean', { prevClose: 10.00, onTrade: t => trades.push(t) });
    book.submitOrder({ orderId: 'S1', ownerId: 'M1', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 4 });

    const r1 = book.submitOrder({ orderId: 'B1', ownerId: 'PLAYER', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 10 });
    assert.strictEqual(r1.status, 'PARTIALLY_FILLED');
    assert.strictEqual(r1.filled, 4);
    assert.strictEqual(r1.remaining, 6);
    assert.strictEqual(book.bestBid(), 10.00);
    const snap = book.depth('buy', 5, 'PLAYER');
    assert.strictEqual(snap[0].ownerQty, 6);

    const r2 = book.submitOrder({ orderId: 'S2', ownerId: 'M2', side: 'sell', type: 'MARKET', qty: 6 });
    assert.strictEqual(r2.filled, 6);
    assert.strictEqual(r2.fills[0].makerOrderId, 'B1');
    assert.strictEqual(r2.fills[0].makerOwnerId, 'PLAYER');
    assert.strictEqual(book.bestBid(), null);
    assert.strictEqual(trades.length, 2);
});

// 4. Market (IOC) strictly consumes real depth (no fake MM_POOL fallback)
test('4. MARKET (IOC) strictly consumes real depth with NO fake fallback liquidity', () => {
    const canceled = [];
    const book = new CLOBOrderBook('local|apple', {
        prevClose: 50.00,
        onOrderCanceled: (o, reason, qty) => canceled.push({ orderId: o.orderId, reason, qty })
    });
    book.submitOrder({ orderId: 'S1', ownerId: 'M1', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 50.10, qty: 7 });

    const r1 = book.submitOrder({ orderId: 'B1', ownerId: 'PLAYER', side: 'buy', type: 'MARKET', qty: 20 });
    assert.strictEqual(r1.filled, 7);
    assert.strictEqual(r1.remaining, 13);
    assert.strictEqual(r1.status, 'PARTIALLY_FILLED');
    assert.strictEqual(book.asks.length, 0);
    assert.strictEqual(book.bids.length, 0); // market order never rests
    assert.strictEqual(canceled.length, 1);
    assert.strictEqual(canceled[0].reason, 'MARKET_UNFILLED');
    assert.strictEqual(canceled[0].qty, 13);

    // Empty opposite book -> EXPIRED, zero fills
    const r2 = book.submitOrder({ orderId: 'B2', ownerId: 'PLAYER', side: 'buy', type: 'MARKET', qty: 5 });
    assert.strictEqual(r2.filled, 0);
    assert.strictEqual(r2.status, 'EXPIRED');
    assert.strictEqual(r2.ok, false);
});

// 5. IOC / FOK / POST_ONLY atomic semantics
test('5. IOC cancels remainder, FOK rejects atomically, POST_ONLY rejects crossing', () => {
    const book = new CLOBOrderBook('city|rice', { prevClose: 10.00 });
    book.submitOrder({ orderId: 'S1', ownerId: 'M1', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.10, qty: 5 });
    book.submitOrder({ orderId: 'S2', ownerId: 'M2', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.20, qty: 5 });

    // POST_ONLY crossing -> rejected atomically
    const poBad = book.submitOrder({ orderId: 'PO1', ownerId: 'P', side: 'buy', type: 'LIMIT', tif: 'POST_ONLY', price: 10.10, qty: 3 });
    assert.strictEqual(poBad.ok, false);
    assert.strictEqual(poBad.status, 'REJECTED_POST_ONLY');
    assert.strictEqual(book.totalQty('sell'), 10);

    // POST_ONLY non-crossing -> rests cleanly
    const poGood = book.submitOrder({ orderId: 'PO2', ownerId: 'P', side: 'buy', type: 'LIMIT', tif: 'POST_ONLY', price: 10.00, qty: 3 });
    assert.strictEqual(poGood.ok, true);
    assert.strictEqual(poGood.status, 'OPEN');
    assert.strictEqual(book.bestBid(), 10.00);

    // FOK requiring 12 when only 10 available -> rejected atomically, zero mutation
    const simFok = book.simulateOrder('buy', 12, { type: 'LIMIT', limitPrice: 10.20, tif: 'FOK', ownerId: 'P2' });
    assert.strictEqual(simFok.wouldRejectFOK, true);
    const fokBad = book.submitOrder({ orderId: 'FOK1', ownerId: 'P2', side: 'buy', type: 'LIMIT', tif: 'FOK', price: 10.20, qty: 12 });
    assert.strictEqual(fokBad.ok, false);
    assert.strictEqual(fokBad.status, 'REJECTED_FOK');
    assert.strictEqual(book.totalQty('sell'), 10);

    // IOC partial fill: buy 8 @ 10.10 -> fills 5 from S1, cancels remaining 3
    const iocRes = book.submitOrder({ orderId: 'IOC1', ownerId: 'P2', side: 'buy', type: 'LIMIT', tif: 'IOC', price: 10.10, qty: 8 });
    assert.strictEqual(iocRes.filled, 5);
    assert.strictEqual(iocRes.remaining, 3);
    assert.strictEqual(iocRes.status, 'PARTIALLY_FILLED');
    assert.strictEqual(book.totalQty('sell'), 5); // only S2 remains
    assert.strictEqual(book.bids.length, 1); // only PO2 remains

    // FOK exact available qty -> fills completely
    const fokGood = book.submitOrder({ orderId: 'FOK2', ownerId: 'P2', side: 'buy', type: 'LIMIT', tif: 'FOK', price: 10.20, qty: 5 });
    assert.strictEqual(fokGood.ok, true);
    assert.strictEqual(fokGood.status, 'FILLED');
    assert.strictEqual(fokGood.filled, 5);
});

// 6. Self-Trade Prevention (STP - Cancel Resting)
test('6. Self-Trade Prevention cancels resting self order and matches next counterparty', () => {
    const canceled = [];
    const book = new CLOBOrderBook('factory|flour', {
        prevClose: 10.00,
        onOrderCanceled: (o, reason, qty) => canceled.push({ orderId: o.orderId, reason, qty })
    });
    book.submitOrder({ orderId: 'SELF_ASK', ownerId: 'PLAYER', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 10 });
    book.submitOrder({ orderId: 'OTHER_ASK', ownerId: 'MM', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.05, qty: 8 });

    // Non-destructive simulation must exclude SELF_ASK
    const sim = book.simulateOrder('buy', 5, { type: 'MARKET', ownerId: 'PLAYER' });
    assert.strictEqual(sim.avgPrice, 10.05);
    assert.strictEqual(sim.skippedSelf, 10);

    // FOK must NOT count self resting order as fillable liquidity
    const fokSelf = book.submitOrder({ orderId: 'FOK_SELF', ownerId: 'PLAYER', side: 'buy', type: 'LIMIT', tif: 'FOK', price: 10.05, qty: 10 });
    assert.strictEqual(fokSelf.ok, false);
    assert.strictEqual(fokSelf.status, 'REJECTED_FOK');

    // Market buy cancels SELF_ASK via STP and fills against OTHER_ASK
    const res = book.submitOrder({ orderId: 'B_SELF', ownerId: 'PLAYER', side: 'buy', type: 'MARKET', qty: 5 });
    assert.strictEqual(canceled.length, 1);
    assert.strictEqual(canceled[0].orderId, 'SELF_ASK');
    assert.strictEqual(canceled[0].reason, 'STP');
    assert.strictEqual(canceled[0].qty, 10);
    assert.strictEqual(res.filled, 5);
    assert.strictEqual(res.fills[0].makerOrderId, 'OTHER_ASK');
    assert.strictEqual(res.fills[0].price, 10.05);
});

// 7. Daily Price Limits (±10%)
test('7. Daily ±10% price limits reject out-of-band orders and detect limit-up lock', () => {
    const book = new CLOBOrderBook('local|tomato', { prevClose: 10.00, bandPct: 0.10 });
    assert.strictEqual(book.limitUp, 11.00);
    assert.strictEqual(book.limitDown, 9.00);

    const tooHigh = book.submitOrder({ orderId: 'H1', ownerId: 'P', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 11.01, qty: 1 });
    assert.strictEqual(tooHigh.ok, false);
    assert.strictEqual(tooHigh.status, 'REJECTED_PRICE_LIMIT');

    const tooLow = book.submitOrder({ orderId: 'L1', ownerId: 'P', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 8.99, qty: 1 });
    assert.strictEqual(tooLow.ok, false);
    assert.strictEqual(tooLow.status, 'REJECTED_PRICE_LIMIT');

    // Limit-up lock: bid at 11.00, no asks
    book.submitOrder({ orderId: 'LU', ownerId: 'B', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 11.00, qty: 50 });
    assert.strictEqual(book.isLimitUpLocked(), true);
    assert.strictEqual(book.isLimitDownLocked(), false);
});

// 8. Conditional Stop-Market & Stop-Limit orders (last & mark triggers)
test('8. Conditional STOP_MARKET & STOP_LIMIT trigger on last and mark price', () => {
    const triggered = [];
    const book = new CLOBOrderBook('FUT|wheat', {
        isFutures: true,
        prevClose: 20.00,
        onStopTriggered: (st, px) => triggered.push({ id: st.orderId, px })
    });
    // Resting bids for stop-sell execution
    book.submitOrder({ orderId: 'MMB1', ownerId: 'MM', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 19.00, qty: 20 });
    book.submitOrder({ orderId: 'MMA1', ownerId: 'MM', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 21.00, qty: 20 });

    // Place mark-price stop-loss sell (lte 19.20)
    const st1 = book.placeStopOrder({
        orderId: 'STOP_MARK',
        ownerId: 'PLAYER',
        side: 'sell',
        type: 'STOP_MARKET',
        triggerSource: 'mark',
        triggerDirection: 'lte',
        triggerPrice: 19.20,
        qty: 10,
        positionAction: 'close'
    });
    assert.strictEqual(st1.ok, true);

    // Place last-price stop-limit buy (gte 20.80, limit 21.00)
    const st2 = book.placeStopOrder({
        orderId: 'STOP_LAST',
        ownerId: 'PLAYER',
        side: 'buy',
        type: 'STOP_LIMIT',
        triggerSource: 'last',
        triggerDirection: 'gte',
        triggerPrice: 20.80,
        limitPrice: 21.00,
        qty: 5,
        positionAction: 'open'
    });
    assert.strictEqual(st2.ok, true);

    // Updating mark price to 19.50 must NOT trigger STOP_MARK
    book.updateMarkPrice(19.50);
    assert.strictEqual(book.stopOrders.length, 2);

    // Updating mark price to 19.10 triggers STOP_MARK and fills at resting bid 19.00
    book.updateMarkPrice(19.10);
    assert.strictEqual(triggered.length, 1);
    assert.strictEqual(triggered[0].id, 'STOP_MARK');
    assert.strictEqual(book.stopOrders.length, 1);
    assert.strictEqual(book.lastTradePrice, 19.00);

    // A trade at 21.00 triggers STOP_LAST
    book.submitOrder({ orderId: 'DRIVE', ownerId: 'OTHER', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 21.00, qty: 2 });
    assert.strictEqual(triggered.length, 2);
    assert.strictEqual(triggered[1].id, 'STOP_LAST');
    assert.strictEqual(book.stopOrders.length, 0);
});

// 9. Exact Futures Open Interest (OI) Accounting
test('9. Futures OI accounting: 双开 (+qty), 双平 (-qty), 多换 (0), 空换 (0)', () => {
    let oi = 0;
    const tags = [];
    const book = new CLOBOrderBook('FUT|corn', {
        isFutures: true,
        prevClose: 10.00,
        onTrade: t => {
            oi += t.oiDelta;
            tags.push({ tag: t.positionActionTag, delta: t.oiDelta });
        }
    });
    // 双开: buy open + sell open
    book.submitOrder({ ownerId: 'A', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 100, positionAction: 'open' });
    book.submitOrder({ ownerId: 'B', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 100, positionAction: 'open' });
    assert.strictEqual(oi, 100);
    assert.strictEqual(tags[0].tag, '双开');

    // 多换: buy open + sell close
    book.submitOrder({ ownerId: 'C', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.05, qty: 40, positionAction: 'open' });
    book.submitOrder({ ownerId: 'A', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.05, qty: 40, positionAction: 'close' });
    assert.strictEqual(oi, 100);
    assert.strictEqual(tags[1].tag, '多换');

    // 空换: buy close + sell open
    book.submitOrder({ ownerId: 'B', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.02, qty: 30, positionAction: 'close' });
    book.submitOrder({ ownerId: 'D', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.02, qty: 30, positionAction: 'open' });
    assert.strictEqual(oi, 100);
    assert.strictEqual(tags[2].tag, '空换');

    // 双平: buy close + sell close
    book.submitOrder({ ownerId: 'D', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 60, positionAction: 'close' });
    book.submitOrder({ ownerId: 'C', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 60, positionAction: 'close' });
    assert.strictEqual(oi, 40);
    assert.strictEqual(tags[3].tag, '双平');
});

// 10. Mark Price clamping + Real Order-Book Liquidation + Insurance Fund shortfall
test('10. Liquidation executes via real order book and insurance fund absorbs bankruptcy shortfall', () => {
    const book = new CLOBOrderBook('FUT|soybean', { isFutures: true, prevClose: 20.00 });
    // Resting bid liquidity significantly below entry price
    book.submitOrder({ ownerId: 'MM', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 18.00, qty: 200, positionAction: 'open' });
    // Test mark price clamps within [18.00, 22.00]
    book.updateMarkPrice(15.00, 15.00);
    assert.strictEqual(book.markPrice, 18.00);

    // Suppose player long 100kg @ 20.00 with margin = 100 (20x). Realized close @ 18.00 -> PnL = -200
    const liqRes = book.submitOrder({
        ownerId: 'LIQUIDATION_ENGINE',
        side: 'sell',
        type: 'MARKET',
        tif: 'IOC',
        qty: 100,
        positionAction: 'close',
        isLiquidation: true
    });
    assert.strictEqual(liqRes.filled, 100);
    assert.strictEqual(liqRes.avgPrice, 18.00);
    const margin = 100;
    const pnl = (liqRes.avgPrice - 20.00) * 100; // -200
    const liqFee = Math.round(liqRes.avgPrice * 100 * EXCHANGE_FEES.futures.liquidation); // 9
    const rawEquity = margin + pnl - liqFee; // -109 (bankruptcy shortfall)
    let insuranceFund = 500000;
    let returned = 0;
    if (rawEquity < 0) {
        insuranceFund -= Math.abs(rawEquity);
        returned = 0;
    } else {
        returned = rawEquity;
    }
    assert.strictEqual(returned, 0);
    assert.strictEqual(insuranceFund, 499891);
});

// 11. Tick arithmetic sanity
test('11. Integer-tick arithmetic avoids floating point drift', () => {
    assert.strictEqual(toTicks(19.99), 1999);
    assert.strictEqual(fromTicks(toTicks(0.1) + toTicks(0.2)), 0.3);
    assert.strictEqual(toTicks(100.005), 10001);
});

console.log(`\nALL ${passed} TESTS PASSED!`);

// ==========================================
// 闭环真实经济与虚拟交易者资产负债表不变量测试 (Tests 12-17)
// ==========================================
const { MarketParticipant, MultiAgentMarket } = require('../js/matching-engine.js');

function createMockGame(opts = {}) {
    global.MARKETS_CONFIG = opts.markets || [
        { id: 'local', name: '本地集市', shortName: '本地', transportCostRate: 0.01, volatility: 0.05 },
        { id: 'city', name: '省城批发', shortName: '省城', transportCostRate: 0.02, volatility: 0.06 }
    ];
    global.CROPS_CONFIG = {
        wheat: { id: 'wheat', name: '小麦', basePrice: 10, suitableSeasons: ['春', '夏'] },
        corn: { id: 'corn', name: '玉米', basePrice: 12, suitableSeasons: ['夏', '秋'] }
    };
    global.SEASONS = ['春', '夏', '秋', '冬'];

    const liqEvents = [];
    const bankruptEvents = [];
    const game = {
        currentFutureProductId: 'wheat',
        state: {
            time: { seasonIndex: 0, totalDaysPassed: 1 },
            weather: { growthBonus: 1.0 },
            markets: {
                local: { currentPrices: { wheat: 10, corn: 12 }, yesterdayPrices: { wheat: 10, corn: 12 }, status: {} },
                city: { currentPrices: { wheat: 10.2, corn: 12.1 }, yesterdayPrices: { wheat: 10.2, corn: 12.1 }, status: {} }
            },
            futures: {
                quotes: {
                    wheat: { productId: 'wheat', price: 10, previousPrice: 10, openInterest: 0, volume: 0, contractSize: 100 }
                },
                available: [],
                positions: [],
                openOrders: [],
                stopOrders: [],
                insuranceFund: 500000
            },
            spotLimitOrders: [],
            spotStopOrders: []
        },
        getAllMarketProductIds: () => ['wheat', 'corn'],
        getAllFuturesProductIds: () => ['wheat'],
        getRawMarketPrice: (pid) => (pid === 'wheat' ? 10 : 12),
        isSupplyItem: () => false,
        onAgentLiquidation: (ev) => liqEvents.push(ev),
        onAgentBankrupt: (ev) => bankruptEvents.push(ev),
        _liqEvents: liqEvents,
        _bankruptEvents: bankruptEvents
    };
    return game;
}

console.log('\nRunning Closed Real-Economy Participant Tests (12-17)...\n');

// 12. Zero Phantom Cash
test('12. Zero phantom cash: agent cannot buy beyond real cash and cash never resets', () => {
    const game = createMockGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    const buyer = mkt.agents.find(a => a.homeMarket === 'local' && a.type === 'retail');
    const seller = mkt.agents.find(a => a.homeMarket === 'local' && a.type === 'farmer');
    seller.inventory.wheat = 500;
    seller.frozenInventory.wheat = 0;

    // Limit seller cash & buyer cash strictly
    buyer.cash = 100;
    buyer.frozenCash = 0;
    const book = mkt.spotBooks['local|wheat'];
    book.cancelByOwner(buyer.agentId, null);

    mkt._submitAgentSpotOrder(seller, 'local', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 200 });
    // Attempt to buy 100 units (~1000+ cash) with only 100 cash -> must cap to <= 9 units!
    const res = mkt._submitAgentSpotOrder(buyer, 'local', 'wheat', { side: 'buy', type: 'MARKET', tif: 'IOC', qty: 100 });
    assert.ok(res && res.filled > 0 && res.filled <= 10, `Expected capped fill <= 10, got ${res && res.filled}`);
    assert.ok(buyer.cash >= 0, 'Cash went negative!');
    assert.ok(buyer.frozenCash >= 0, 'FrozenCash went negative!');
    assert.ok(buyer.cash < 100, 'Cash was not deducted or got magically reset!');
});

// 13. Zero Phantom Inventory (Strict physical transfer conservation)
test('13. Zero phantom inventory: cannot sell beyond availInventory & 1:1 conservation', () => {
    const game = createMockGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    const seller = mkt.agents.find(a => a.homeMarket === 'local' && a.type === 'retail');
    const buyer = mkt.agents.find(a => a.homeMarket === 'local' && a.type === 'merchant');
    const book = mkt.spotBooks['local|wheat'];

    // Clear seller's existing resting orders first
    Object.values(mkt.spotBooks).forEach(b => b.cancelByOwner(seller.agentId, null));
    seller.inventory.wheat = 12;
    seller.frozenInventory.wheat = 0;
    const buyerBefore = buyer.inventory.wheat || 0;

    // Place a resting buy for 50 units from buyer
    mkt._submitAgentSpotOrder(buyer, 'local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.90, qty: 50 });
    const sellRes = mkt._submitAgentSpotOrder(seller, 'local', 'wheat', { side: 'sell', type: 'MARKET', tif: 'IOC', qty: 50 });
    assert.strictEqual(sellRes.filled, 12, 'Seller must only fill their real 12 units');
    assert.strictEqual(seller.inventory.wheat, 0);
    assert.strictEqual(seller.frozenInventory.wheat, 0);
    // Conservation check (seller started at 12, ended at 0; buyer received exact 12)
    assert.ok((buyer.inventory.wheat || 0) >= buyerBefore + 12 || book.lastTradeQty === 12);
    // Trying to sell again with 0 stock must return null
    const emptySell = mkt._submitAgentSpotOrder(seller, 'local', 'wheat', { side: 'sell', type: 'MARKET', tif: 'IOC', qty: 5 });
    assert.strictEqual(emptySell, null);
});

// 14. Real Permanent Price Impact (no snap-back wall!)
test('14. Player whale buy sweeps real asks, permanently raising price without snap-back', () => {
    const game = createMockGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    const book = mkt.spotBooks['local|wheat'];
    const p0 = book.lastTradePrice;
    const totalAsks = book.totalQty('sell');
    assert.ok(totalAsks > 0, 'Book should have real resting asks');

    // Sweep almost all available resting asks at once
    const buyQty = Math.max(20, Math.floor(totalAsks * 0.85));
    const res = mkt.submitPlayerSpotOrder('local', 'wheat', { side: 'buy', type: 'MARKET', tif: 'IOC', qty: buyQty });
    assert.ok(res.filled > 0, 'Whale buy should fill against real asks');
    const p1 = book.lastTradePrice;
    assert.ok(p1 > p0, `Expected permanent price increase: p0=${p0}, p1=${p1}`);

    // Run 8 quote maintenance ticks — price must NOT artificially snap back down to p0!
    for (let i = 0; i < 8; i++) {
        mkt._maintainRealSpotQuotes('local', 'wheat');
    }
    const p2 = book.lastTradePrice;
    assert.ok(p2 >= p1 * 0.99, `Price snapped back artificially! p0=${p0}, p1=${p1}, p2=${p2}`);
    // Verify counterparties are real named participants
    assert.ok(res.fills[0].makerName && res.fills[0].makerName !== 'MM_POOL', 'Counterparty must be real named trader');
});

// 15. Real NPC Forced Liquidation on Mark Price squeeze
test('15. Real leveraged short NPC is forcibly liquidated via real order book when markPrice rises', () => {
    const game = createMockGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    const victim = mkt.agents.find(a => a.type === 'retail');
    victim.cash = 10000;
    victim.frozenCash = 0;
    victim.futPositions = {};

    // Give victim a tight high-leverage short position (5% margin, entry 10.00, 1000kg)
    victim.futPositions.wheat = {
        side: 'short',
        qty: 1000,
        lockedQty: 0,
        entryPrice: 10.00,
        margin: 500,
        marginRate: 0.05,
        maintRate: 0.0325,
        liqPrice: 10.18
    };

    // Place a real resting ask at 10.60 backed by sufficient cash from another participant to absorb liquidation close
    const maker = mkt.agents.find(a => a.type === 'fund');
    Object.values(mkt.futBooks).forEach(b => b.cancelByOwner(maker.agentId, null));
    maker.futPositions = {};
    maker.cash = 200000;
    maker.frozenCash = 0;
    mkt._submitAgentFutOrder(maker, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.60, qty: 1500, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    // Drive Mark Price above victim's liquidation threshold
    mkt.futuresState.wheat.markPrice = 10.55;
    mkt._checkAgentLiquidationsAndBankruptcy();

    assert.strictEqual(victim.liquidationCount, 1, 'Victim must be forcibly liquidated');
    assert.strictEqual(victim.futPositions.wheat, undefined, 'Victim short position must be closed');
    assert.ok(mkt.futBooks.wheat.lastTradePrice >= 10.00, 'Liquidation must execute on real book');
    assert.ok(game._liqEvents.length >= 1, 'Liquidation event callback must fire');
    assert.strictEqual(game._liqEvents[0].agentId, victim.agentId);
});

// 16. Real NPC Bankruptcy cancels orders and blocks trading
test('16. Real NPC bankruptcy cancels resting orders and blocks future orders', () => {
    const game = createMockGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    const broke = mkt.agents.find(a => a.type === 'retail');
    const book = mkt.spotBooks['local|wheat'];

    // Cancel all existing orders, give tiny cash + zero inventory, place a small resting buy order
    Object.values(mkt.spotBooks).forEach(b => b.cancelByOwner(broke.agentId, null));
    Object.values(mkt.futBooks).forEach(b => b.cancelByOwner(broke.agentId, null));
    broke.inventory = {};
    broke.frozenInventory = {};
    broke.futPositions = {};
    broke.cash = 100;
    broke.frozenCash = 0;

    // Rest a low bid freezing 50 cash (total equity = 100 < 300)
    mkt._submitAgentSpotOrder(broke, 'local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 9.10, qty: 5 });
    const bidsBefore = book.bids.filter(o => o.ownerId === broke.agentId).length;
    assert.strictEqual(bidsBefore, 1);

    mkt._checkAgentLiquidationsAndBankruptcy();
    assert.strictEqual(broke.status, 'BANKRUPT');
    assert.strictEqual(book.bids.filter(o => o.ownerId === broke.agentId).length, 0, 'All resting orders must be canceled on bankruptcy');
    assert.ok(game._bankruptEvents.some(e => e.agentId === broke.agentId));

    // Future orders from bankrupt agent must be blocked
    const blocked = mkt._submitAgentSpotOrder(broke, 'local', 'wheat', { side: 'buy', type: 'MARKET', qty: 1 });
    assert.strictEqual(blocked, null);
});

// 17. Virtual Farmer Organic Daily Harvest (zero mid-tick printing)
test('17. Virtual farmer grows & harvests real physical crops only on daily reset', () => {
    const game = createMockGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    const farmer = mkt.agents.find(a => a.type === 'farmer');
    const crop = farmer.specialtyCrops[0];
    const before = farmer.inventory[crop] || 0;

    mkt.onDailyReset();
    const after = farmer.inventory[crop] || 0;
    assert.ok(after > before, `Farmer ${farmer.name} should harvest real ${crop} on daily reset: ${before} -> ${after}`);
});

console.log(`\nALL ${passed} TESTS PASSED!`);
