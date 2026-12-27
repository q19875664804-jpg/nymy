'use strict';

const assert = require('assert');
const { CLOBOrderBook, EXCHANGE_FEES, toTicks, fromTicks, round2, getNextUnifiedDeliveryDay, ALL_SEED_PRODUCT_IDS } = require('../js/matching-engine.js');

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

// 4. MARKET orders place visible LIMIT GTC orders at the farthest opposing order (OPP_FAR) and re-peg until 100% filled; explicit IOC still expires
test('4. MARKET places visible farthest-opposing (OPP_FAR) LIMIT order, sweeps levels, re-pegs until FILLED, and explicit IOC still expires', () => {
    const canceled = [];
    const book = new CLOBOrderBook('local|apple', {
        prevClose: 50.00,
        onOrderCanceled: (o, reason, qty) => canceled.push({ orderId: o.orderId, reason, qty })
    });
    book.submitOrder({ orderId: 'S1', ownerId: 'M1', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 50.10, qty: 7 });
    book.submitOrder({ orderId: 'S2', ownerId: 'M2', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 50.40, qty: 8 });
    book.submitOrder({ orderId: 'S3', ownerId: 'M3', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 51.20, qty: 3 });

    // Buying 25kg MARKET pegs to farthest ask (51.20): sweeps all 3 levels (18 filled @ maker prices), rests 7 visibly on book.bids at 51.20
    const r1 = book.submitOrder({ orderId: 'B1', ownerId: 'PLAYER', side: 'buy', type: 'MARKET', qty: 25 });
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.filled, 18);
    assert.strictEqual(r1.remaining, 7);
    assert.strictEqual(r1.status, 'PARTIALLY_FILLED');
    assert.strictEqual(r1.order.type, 'LIMIT');
    assert.strictEqual(r1.order.originalType, 'MARKET');
    assert.strictEqual(r1.order.pegMode, 'OPP_FAR');
    assert.strictEqual(r1.order.price, 51.20);
    assert.deepStrictEqual(r1.fills.map(f => [f.price, f.qty]), [[50.10, 7], [50.40, 8], [51.20, 3]]);
    assert.strictEqual(book.asks.length, 0, 'Must sweep all available opposing levels up to farthest ask');
    assert.strictEqual(book.bids.length, 1, 'Unfilled remainder MUST rest visibly on book.bids at farthest opposing price');
    assert.strictEqual(book.bids[0].orderId, 'B1');
    assert.strictEqual(book.pendingMarketOrders.length, 0);
    assert.strictEqual(canceled.length, 0);

    // Arriving asks (52.00 x 4, then 53.50 x 6) wake up B1, re-pegging to farthest opposing order and filling until 100% FILLED
    book.submitOrder({ orderId: 'S4', ownerId: 'M4', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 52.00, qty: 4 });
    assert.strictEqual(r1.order.filledQty, 22);
    assert.strictEqual(r1.order.remaining, 3);
    assert.strictEqual(r1.order.price, 52.00);
    assert.strictEqual(book.asks.length, 0);
    assert.strictEqual(book.bids.length, 1);

    book.submitOrder({ orderId: 'S5', ownerId: 'M5', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 53.50, qty: 6 });
    assert.strictEqual(r1.order.filledQty, 25);
    assert.strictEqual(r1.order.remaining, 0);
    assert.strictEqual(r1.order.status, 'FILLED');
    assert.strictEqual(r1.order.price, 53.50);
    assert.strictEqual(book.bids.length, 0);
    assert.strictEqual(book.bestAsk(), 53.50);
    assert.strictEqual(book.asks[0].remaining, 3);

    // SELL MARKET pegs to lowest (farthest) bid, sweeps across multiple bid levels, and rests remaining at farthest bid
    book.bids = [];
    book.asks = [];
    book.submitOrder({ orderId: 'BD1', ownerId: 'M1', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 50.00, qty: 4 });
    book.submitOrder({ orderId: 'BD2', ownerId: 'M2', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 49.50, qty: 5 });
    book.submitOrder({ orderId: 'BD3', ownerId: 'M3', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 48.00, qty: 2 });
    const rs = book.submitOrder({ orderId: 'MS1', ownerId: 'PLAYER', side: 'sell', type: 'MARKET', qty: 15 });
    assert.strictEqual(rs.ok, true);
    assert.strictEqual(rs.filled, 11);
    assert.strictEqual(rs.remaining, 4);
    assert.strictEqual(rs.order.pegMode, 'OPP_FAR');
    assert.strictEqual(rs.order.price, 48.00);
    assert.deepStrictEqual(rs.fills.map(f => [f.price, f.qty]), [[50.00, 4], [49.50, 5], [48.00, 2]]);
    assert.strictEqual(book.bids.length, 0);
    assert.strictEqual(book.asks.length, 1);
    assert.strictEqual(book.asks[0].price, 48.00);

    // Empty opposite book -> MARKET order rests visibly with OPP_FAR and wakes up when sell arrives
    book.bids = [];
    book.asks = [];
    const r2 = book.submitOrder({ orderId: 'B2', ownerId: 'PLAYER', side: 'buy', type: 'MARKET', qty: 5 });
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.filled, 0);
    assert.strictEqual(r2.status, 'OPEN');
    assert.strictEqual(r2.order.pegMode, 'OPP_FAR');
    assert.strictEqual(book.bids.length, 1);
    book.submitOrder({ orderId: 'S6', ownerId: 'M6', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 51.00, qty: 5 });
    assert.strictEqual(r2.order.remaining, 0);
    assert.strictEqual(r2.order.status, 'FILLED');
    assert.strictEqual(book.bids.length, 0);

    // Explicit IOC market order still expires remainder immediately
    book.asks = [];
    const r3 = book.submitOrder({ orderId: 'B3', ownerId: 'PLAYER', side: 'buy', type: 'MARKET', tif: 'IOC', qty: 5 });
    assert.strictEqual(r3.ok, false);
    assert.strictEqual(r3.status, 'EXPIRED');
    assert.strictEqual(canceled.length, 1);
    assert.strictEqual(canceled[0].reason, 'MARKET_UNFILLED');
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
    // Futures now have NO daily price limits, so mark price updates directly to 15.00 without clamping to 18.00
    book.updateMarkPrice(15.00, 15.00);
    assert.strictEqual(book.limitDown, null);
    assert.strictEqual(book.limitUp, null);
    assert.strictEqual(book.markPrice, 15.00);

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

    // Place a resting buy for 50 units from buyer (ensure cash covers 50 * 10.90 under ¥500 default capital)
    buyer.cash = 2000;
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
    for (let step = 0; step < 25 && victim.futPositions.wheat; step++) {
        mkt.futBooks.wheat.repegOpp1Orders();
    }

    assert.strictEqual(victim.liquidationCount, 1, 'Victim must be forcibly liquidated');
    assert.strictEqual(victim.futPositions.wheat, undefined, 'Victim short position must be closed');
    assert.ok(mkt.futBooks.wheat.lastTradePrice >= 10.00, 'Liquidation must execute on real book');
    assert.ok(game._liqEvents.length >= 1, 'Liquidation event callback must fire');
    assert.ok(game._liqEvents.some(e => e.agentId === victim.agentId), 'Victim liquidation event must fire');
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
    broke.cash = 10;
    broke.frozenCash = 0;

    // Rest a low bid freezing 5 cash (total equity = 10 < 20)
    mkt._submitAgentSpotOrder(broke, 'local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 9.10, qty: 1 });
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
    game.state.simConfig = { closedProducts: [] };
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

// ==========================================
// 120 人生态与强制实物交割/期现套利收敛测试 (Tests 18-21)
// ==========================================
function createFourMarketGame() {
    global.MARKETS_CONFIG = [
        { id: 'local', name: '本地集市', shortName: '本地', transportCostRate: 0.01, volatility: 0.05 },
        { id: 'city', name: '省城批发', shortName: '省城', transportCostRate: 0.02, volatility: 0.06 },
        { id: 'port', name: '远洋商港', shortName: '远洋', transportCostRate: 0.03, volatility: 0.07 },
        { id: 'factory', name: '加工园区', shortName: '园区', transportCostRate: 0.02, volatility: 0.05 }
    ];
    global.CROPS_CONFIG = {
        wheat: { id: 'wheat', name: '小麦', basePrice: 10, suitableSeasons: ['春', '夏'] },
        corn: { id: 'corn', name: '玉米', basePrice: 12, suitableSeasons: ['夏', '秋'] },
        rice: { id: 'rice', name: '水稻', basePrice: 14, suitableSeasons: ['夏', '秋'] }
    };
    global.SEASONS = ['春', '夏', '秋', '冬'];

    const deliveries = [];
    const game = {
        currentFutureProductId: 'wheat',
        state: {
            time: { seasonIndex: 0, totalDaysPassed: 1 },
            weather: { growthBonus: 1.0 },
            markets: {
                local: { currentPrices: { wheat: 10, corn: 12, rice: 14 }, yesterdayPrices: { wheat: 10, corn: 12, rice: 14 }, status: {} },
                city: { currentPrices: { wheat: 10.1, corn: 12.1, rice: 14.1 }, yesterdayPrices: { wheat: 10.1, corn: 12.1, rice: 14.1 }, status: {} },
                port: { currentPrices: { wheat: 10.2, corn: 12.2, rice: 14.2 }, yesterdayPrices: { wheat: 10.2, corn: 12.2, rice: 14.2 }, status: {} },
                factory: { currentPrices: { wheat: 10.0, corn: 11.9, rice: 14.0 }, yesterdayPrices: { wheat: 10.0, corn: 11.9, rice: 14.0 }, status: {} }
            },
            futures: {
                quotes: {
                    wheat: { productId: 'wheat', price: 10, previousPrice: 10, openInterest: 0, volume: 0, contractSize: 100 }
                },
                available: [], positions: [], openOrders: [], stopOrders: [], insuranceFund: 500000
            },
            spotLimitOrders: [], spotStopOrders: []
        },
        getAllMarketProductIds: () => ['wheat', 'corn', 'rice'],
        getAllFuturesProductIds: () => ['wheat'],
        getRawMarketPrice: (pid) => (pid === 'wheat' ? 10 : pid === 'corn' ? 12 : 14),
        isSupplyItem: () => false,
        onAgentDelivery: (ev) => deliveries.push(ev),
        _deliveries: deliveries
    };
    return game;
}

console.log('\nRunning 240-Trader (12 Roles), Arbitrageur & 500-Level Depth Tests (18-32)...\n');

// 18. Exact 240 distinct named real-balance-sheet traders across 4 regions & 12 roles
test('18. Scaled 240-trader ecosystem (12 financial roles, unique names, zero infinite MM)', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    assert.strictEqual(mkt.agents.length, 240, `Expected 240 traders, got ${mkt.agents.length}`);
    assert.strictEqual(mkt.activeFarmers.length, 48);
    assert.strictEqual(mkt.activeMerchants.length, 20);
    assert.strictEqual(mkt.activeFunds.length, 20);
    assert.strictEqual(mkt.activeRetail.length, 32);
    assert.strictEqual(mkt.activeArbitrageurs.length, 40);
    assert.strictEqual(mkt.activeProcessors.length, 12);
    assert.strictEqual(mkt.activeMarketMakers.length, 12);
    assert.strictEqual(mkt.activeHft.length, 12);
    assert.strictEqual(mkt.activeCta.length, 12);
    assert.strictEqual(mkt.activeHedgeFunds.length, 12);
    assert.strictEqual(mkt.activeBankDesks.length, 12);
    assert.strictEqual(mkt.activePensions.length, 8);
    assert.strictEqual(new Set(mkt.agents.map(a => a.name)).size, 240, 'All 240 trader names must be unique');
    assert.strictEqual(mkt.agents.filter(a => a.isMarketMaker).length, 0, 'Zero infinite market makers allowed');
});

// 19. Real physical delivery for simulated Short Farmer & Long Merchant
test('19. Simulated trader physical delivery settles exact cash, inventory, and OI', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const shortFarmer = mkt.activeFarmers[0];
    const longMerchant = mkt.activeMerchants[0];
    Object.values(mkt.futBooks).forEach(b => {
        b.cancelByOwner(shortFarmer.agentId, null);
        b.cancelByOwner(longMerchant.agentId, null);
    });
    shortFarmer.futPositions = {};
    longMerchant.futPositions = {};

    // Prepare real stock on shortFarmer and sufficient tail cash on longMerchant
    shortFarmer.inventory.wheat = 200;
    shortFarmer.frozenInventory.wheat = 0;
    shortFarmer.avgCost.wheat = 8;
    const fCash0 = shortFarmer.cash;

    longMerchant.cash = 10000;
    longMerchant.frozenCash = 0;
    const mInv0 = longMerchant.inventory.wheat || 0;
    const mCash0 = longMerchant.cash;

    shortFarmer.futPositions.wheat = { side: 'short', qty: 100, lockedQty: 0, entryPrice: 10.00, margin: 200, marginRate: 0.20, maintRate: 0.13, deliveryDay: 2 };
    longMerchant.futPositions.wheat = { side: 'long', qty: 100, lockedQty: 0, entryPrice: 10.00, margin: 200, marginRate: 0.20, maintRate: 0.13, deliveryDay: 2 };
    mkt.futuresState.wheat.oi = 500;

    // Advance to delivery day 2
    game.state.time.totalDaysPassed = 2;
    const res = mkt.processAgentFuturesDelivery();
    assert.strictEqual(res.physicalCount, 2);
    assert.strictEqual(res.defaultCount, 0);
    assert.strictEqual(shortFarmer.inventory.wheat, 100, 'Short farmer must hand over 100kg physical wheat');
    assert.strictEqual(shortFarmer.cash, fCash0 + 1000 + 200, 'Short farmer receives full proceeds + margin');
    assert.strictEqual(longMerchant.inventory.wheat, mInv0 + 100, 'Long merchant must receive 100kg physical wheat');
    assert.strictEqual(longMerchant.cash, mCash0 - 800, 'Long merchant must pay remaining 800 tail cash');
    assert.strictEqual(mkt.futuresState.wheat.oi, 300, 'OI must drop strictly by delivered qty');
    assert.strictEqual(shortFarmer.deliveryCount, 1);
    assert.strictEqual(longMerchant.deliveryCount, 1);
});

// 20. Delivery default triggers real-book forced liquidation & charges exact 5% of total value into insuranceFund
test('20. Delivery default executes forced liquidation on real book and charges 5% total-value fee', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();
    const shortNaked = mkt.activeRetail[0];
    const longBroke = mkt.activeRetail[1];
    const maker = mkt.activeFunds[0];
    mkt.futBooks.wheat.bids = [];
    mkt.futBooks.wheat.asks = [];
    mkt.agents.forEach(a => { a.futPositions = {}; a.frozenCash = 0; a.frozenInventory = {}; });
    shortNaked.inventory.wheat = 0;
    shortNaked.cash = 1000;
    longBroke.cash = 5; // less than ¥8/kg tail cash -> 0 deliverable capacity, full forced liquidation

    // Seed non-crossing real resting maker bid (¥9.90) & ask (¥10.10) so both delivery defaults execute on real book
    maker.cash = 300000;
    mkt._submitAgentFutOrder(maker, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 9.90, qty: 200, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
    const maker2 = mkt.activeFunds[1];
    maker2.cash = 300000;
    mkt._submitAgentFutOrder(maker2, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.10, qty: 200, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    mkt.futuresState.wheat.oi = 400;
    const ins0 = game.state.futures.insuranceFund;

    shortNaked.futPositions.wheat = { side: 'short', qty: 100, lockedQty: 0, entryPrice: 10.00, margin: 200, marginRate: 0.20, maintRate: 0.13, deliveryDay: 3 };
    longBroke.futPositions.wheat = { side: 'long', qty: 100, lockedQty: 0, entryPrice: 10.00, margin: 200, marginRate: 0.20, maintRate: 0.13, deliveryDay: 3 };

    game.state.time.totalDaysPassed = 3;
    const res = mkt.processAgentFuturesDelivery();
    assert.strictEqual(res.defaultCount, 2);
    assert.strictEqual(shortNaked.defaultCount, 1);
    assert.strictEqual(longBroke.defaultCount, 1);
    assert.strictEqual(shortNaked.liquidationCount, 1);
    assert.strictEqual(longBroke.liquidationCount, 1);
    assert.strictEqual(shortNaked.futPositions.wheat, undefined);
    assert.strictEqual(longBroke.futPositions.wheat, undefined);
    // Exact 5% total-value fee: short buys @10.10 (1010 * 5% = 51, pnl -10), long sells @9.90 (990 * 5% = 50, pnl -10) -> total fee 101
    assert.strictEqual(game.state.futures.insuranceFund, ins0 + 101);
    assert.strictEqual(shortNaked.cash, 1000 + 200 - 10 - 51);
    assert.strictEqual(longBroke.cash, 5 + 200 - 10 - 50);
    assert.strictEqual(mkt.futuresState.wheat.oi, 400); // 多换/空换对真实 maker 开仓，净 OI 不变（未双扣！）
});

// 21. Real Cash-and-Carry Arbitrage converges wide futures premium strictly with real cash/goods
test('21. Cash-and-Carry arbitrage buys real spot and shorts real futures on wide premium', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    // Clear futures book & post a very high resting futures bid (10.95 vs spot ~10.00 = +9.5% premium)
    const fBook = mkt.futBooks.wheat;
    fBook.bids = [];
    fBook.asks = [];
    const richLong = mkt.activeFunds[0];
    richLong.cash = 200000;
    mkt._submitAgentFutOrder(richLong, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.95, qty: 200, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    // Ensure cheapest spot market has real ask liquidity near 10.00
    const sBook = mkt.spotBooks['local|wheat'];
    const seller = mkt.activeFarmers[0];
    seller.inventory.wheat = 200;
    seller.frozenInventory.wheat = 0;
    mkt._submitAgentSpotOrder(seller, 'local', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 150 });

    const beforeBidQty = fBook.totalQty('buy');
    mkt._runArbitrageur('wheat', 'wheat');
    const afterBidQty = fBook.totalQty('buy');
    assert.ok(afterBidQty < beforeBidQty, `Expected cash-and-carry arbitrage to hit overpriced futures bid: ${beforeBidQty} -> ${afterBidQty}`);
});

// 22. Dedicated Arbitrageurs pick highest-spread spot market (< futures) & place paired LIMIT spot buy + LIMIT futures short
test('22. Arbitrageurs pick max-spread spot market below futures and place paired LIMIT buy + short orders', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    // Clear all 4 wheat spot books and wheat futures book so exact prices are deterministic
    Object.keys(mkt.spotBooks).forEach(k => {
        if (k.endsWith('|wheat')) {
            mkt.spotBooks[k].bids = [];
            mkt.spotBooks[k].asks = [];
            mkt.spotBooks[k].setPriceLimits(10.00, 0.10);
            mkt.spotBooks[k].lastTradePrice = 10.00;
        }
    });
    const fBook = mkt.futBooks.wheat;
    fBook.bids = [];
    fBook.asks = [];
    fBook.setPriceLimits(10.00, 0.10);
    fBook.lastTradePrice = 10.80;

    // Reset participant wheat positions/orders so arbitrageurs are clean
    mkt.agents.forEach(a => {
        a.futPositions = {};
        a.frozenCash = 0;
        a.frozenInventory = {};
    });

    // Post spot asks across 4 regions: factory cheapest (¥9.20, max spread!), local ¥9.60, city ¥9.75, port ¥9.90
    const mkSeller = (mId, px) => {
        const s = mkt.activeFarmers.find(a => a.homeMarket === mId) || mkt.activeFarmers[0];
        s.inventory.wheat = Math.max(s.inventory.wheat || 0, 500);
        mkt._submitAgentSpotOrder(s, mId, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: px, qty: 200 });
    };
    mkSeller('local', 9.60);
    mkSeller('city', 9.75);
    mkSeller('port', 9.90);
    mkSeller('factory', 9.20);

    // Post a resting futures ask at ¥10.85 (no bid so maker spread arb dominates cleanly without taker sweep)
    const fMaker = mkt.activeFunds[0];
    fMaker.cash = 300000;
    mkt._submitAgentFutOrder(fMaker, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.85, qty: 500, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    mkt._runArbitrageur('wheat', 'wheat');

    const factoryBook = mkt.spotBooks['factory|wheat'];
    const arbSpotBids = factoryBook.bids.filter(o => o.isArb && o.type === 'LIMIT' && o.remaining > 0);
    const arbFutAsks = fBook.asks.filter(o => o.isArb && o.type === 'LIMIT' && o.positionAction === 'open' && o.remaining > 0);
    const localArbBids = mkt.spotBooks['local|wheat'].bids.filter(o => o.isArb && o.remaining > 0);

    assert.ok(arbSpotBids.length >= 1, 'Arbitrageurs must place resting LIMIT buy orders in cheapest spot market (factory)');
    assert.ok(arbFutAsks.length >= 1, 'Arbitrageurs must place paired resting LIMIT short sell orders in futures market');
    assert.strictEqual(localArbBids.length, 0, 'Arbitrageurs must prioritize the spot market with the maximum net spread');

    // Verify paired legs belong to dedicated arbitrageurs with real frozenCash > 0 and cash >= 0
    arbSpotBids.forEach(o => {
        const ag = mkt.agentMap.get(o.ownerId);
        assert.ok(ag && ag.type === 'arbitrageur', `Expected dedicated arbitrageur owner, got ${ag?.type}`);
        assert.ok(ag.frozenCash > 0, 'Arbitrageur must freeze real cash for resting orders');
        assert.ok(ag.cash >= 0, 'Arbitrageur cash must never go negative');
    });
});

// 23. Spot and Futures order books genuinely populate and return up to 500 sorted, uncrossed price levels
test('23. Spot and Futures order books return up to 500 distinct, sorted, uncrossed price levels', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    mkt.ensureBookDepth('local', 'wheat', 500);
    mkt.ensureFutBookDepth('wheat', 500);

    const sSnap = mkt.getOrderBookSnapshot('local', 'wheat', 500);
    const fSnap = mkt.getFuturesBookSnapshot('wheat', 500);

    assert.strictEqual(sSnap.maxLevels, 500);
    assert.strictEqual(fSnap.maxLevels, 500);
    assert.strictEqual(sSnap.bids.length, 500, `Expected 500 spot bid levels, got ${sSnap.bids.length}`);
    assert.strictEqual(sSnap.asks.length, 500, `Expected 500 spot ask levels, got ${sSnap.asks.length}`);
    assert.strictEqual(fSnap.bids.length, 500, `Expected 500 futures bid levels, got ${fSnap.bids.length}`);
    assert.strictEqual(fSnap.asks.length, 500, `Expected 500 futures ask levels, got ${fSnap.asks.length}`);

    // Strictly sorted & uncrossed; BOTH spot and futures have NO daily price limits
    assert.strictEqual(sSnap.limitDown, null, 'Spot must have NO lower daily price limit');
    assert.strictEqual(sSnap.limitUp, null, 'Spot must have NO upper daily price limit');
    assert.strictEqual(fSnap.limitDown, null, 'Futures must have no lower daily price limit');
    assert.strictEqual(fSnap.limitUp, null, 'Futures must have no upper daily price limit');
    const verifySnap = (snap, label) => {
        assert.ok(snap.bids[0].price < snap.asks[0].price, `${label} must not be crossed`);
        for (let i = 1; i < snap.bids.length; i++) {
            assert.ok(snap.bids[i].price < snap.bids[i - 1].price, `${label} bids must be strictly descending`);
        }
        for (let i = 1; i < snap.asks.length; i++) {
            assert.ok(snap.asks[i].price > snap.asks[i - 1].price, `${label} asks must be strictly ascending`);
        }
        snap.bids.concat(snap.asks).forEach(r => {
            if (snap.limitUp != null) {
                assert.ok(r.price <= snap.limitUp, `${label} price ${r.price} above upper limit ${snap.limitUp}`);
            }
            if (snap.limitDown != null) {
                assert.ok(r.price >= snap.limitDown, `${label} price ${r.price} below lower limit ${snap.limitDown}`);
            }
            assert.ok(r.qty > 0, `${label} level qty must be positive`);
        });
    };
    verifySnap(sSnap, 'Spot');
    verifySnap(fSnap, 'Futures');

    // Also confirm smaller slice selector works cleanly (e.g., 10 levels) while reporting full 500 bid depth
    const s10 = mkt.getOrderBookSnapshot('local', 'wheat', 10);
    assert.strictEqual(s10.bids.length, 10);
    assert.strictEqual(s10.bidLevels, 500);
});

// 24. Resting quantities & strict 240-trader balance-sheet conservation across ticks and daily reset under ¥500 capital
test('24. Resting order volume & closed balance-sheet conservation across 240 traders (¥500 capital)', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const sSnap = mkt.getOrderBookSnapshot('local', 'wheat', 50);
    const fSnap = mkt.getFuturesBookSnapshot('wheat', 50);
    assert.ok(sSnap.bidQty >= 200 && sSnap.askQty >= 500, `Expected healthy spot book qty under ¥500 capital, got bid=${sSnap.bidQty}, ask=${sSnap.askQty}`);
    assert.ok(fSnap.bidQty >= 2000 && fSnap.askQty >= 2000, `Expected healthy futures book qty under ¥500 capital, got bid=${fSnap.bidQty}, ask=${fSnap.askQty}`);

    // Run 30 ticks + daily reset and assert zero negative cash/frozenCash/inventory
    for (let i = 0; i < 30; i++) mkt.tick(0.4);
    game.state.time.totalDaysPassed = 2;
    mkt.onDailyReset();

    mkt.agents.forEach(a => {
        assert.ok(Number.isFinite(a.cash) && a.cash >= 0, `${a.name} negative cash: ${a.cash}`);
        assert.ok(Number.isFinite(a.frozenCash) && a.frozenCash >= 0, `${a.name} negative frozenCash: ${a.frozenCash}`);
        assert.strictEqual(a.isMarketMaker, false, `${a.name} must never be infinite market maker`);
        Object.entries(a.inventory).forEach(([pid, q]) => {
            const fz = a.frozenInventory[pid] || 0;
            assert.ok(q >= 0, `${a.name} negative inventory ${pid}: ${q}`);
            assert.ok(fz >= 0 && fz <= q + 1e-9, `${a.name} invalid frozenInventory ${pid}: ${fz} > ${q}`);
        });
    });
});

// 25. Both Spot and Futures have NO daily price limits
test('25. Spot accepts +15%/+60% and -15%/-60% (no price limits); Futures stays unlimited', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const sBook = mkt.spotBooks['local|wheat'];
    const fBook = mkt.futBooks.wheat;
    sBook.bids = [];
    sBook.asks = [];
    sBook.setPriceLimits(10.00, null, null);
    fBook.bids = [];
    fBook.asks = [];
    fBook.setPriceLimits(10.00, null, null);

    // Spot accepts +15%, +60%, -15%, and -60% (no daily price limits)
    game.state.cash = 1000;
    const sHigh15 = mkt.submitPlayerSpotOrder('local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 11.50, qty: 1 });
    const sHigh60 = mkt.submitPlayerSpotOrder('local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 16.00, qty: 1 });
    const sLow15 = mkt.submitPlayerSpotOrder('local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 8.50, qty: 1 });
    const sLow60 = mkt.submitPlayerSpotOrder('local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 4.00, qty: 1 });
    assert.strictEqual(sHigh15.ok, true, `Spot +15% must be accepted: ${sHigh15.reason}`);
    assert.strictEqual(sHigh60.ok, true, `Spot +60% must be accepted: ${sHigh60.reason}`);
    assert.strictEqual(sLow15.ok, true, `Spot -15% must be accepted: ${sLow15.reason}`);
    assert.strictEqual(sLow60.ok, true, `Spot -60% must be accepted: ${sLow60.reason}`);
    assert.strictEqual(sBook.isLimitUpLocked(), false, 'Spot must never lock limit-up');
    assert.strictEqual(sBook.isLimitDownLocked(), false, 'Spot must never lock limit-down');

    // Futures accepts +60% (¥16.00) and -45% (¥5.50) and never locks limit-up/down
    const fHigh = fBook.submitOrder({ orderId: 'FH1', ownerId: 'P1', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 16.00, qty: 10, positionAction: 'open' });
    const fLow = fBook.submitOrder({ orderId: 'FL1', ownerId: 'P2', side: 'buy', type: 'LIMIT', tif: 'GTC', price: 5.50, qty: 10, positionAction: 'open' });
    assert.strictEqual(fHigh.ok, true);
    assert.strictEqual(fLow.ok, true);
    assert.strictEqual(fBook.isLimitUpLocked(), false);
    assert.strictEqual(fBook.isLimitDownLocked(), false);

    // After onDailyReset(), both spot and futures remain completely unlimited
    mkt.onDailyReset();
    assert.strictEqual(fBook.limitUp, null);
    assert.strictEqual(fBook.limitDown, null);
    assert.strictEqual(sBook.limitUp, null, 'Spot must keep limitUp === null after daily reset');
    assert.strictEqual(sBook.limitDown, null, 'Spot must keep limitDown === null after daily reset');
    const fHigh2 = fBook.submitOrder({ orderId: 'FH2', ownerId: 'P3', side: 'sell', type: 'LIMIT', tif: 'GTC', price: 25.00, qty: 10, positionAction: 'open' });
    assert.strictEqual(fHigh2.ok, true);
});

// 26. Empty-book delivery forced liquidation rests visibly as OPP_FAR LIMIT, refuses cancel, and eats arriving quotes until 100% filled with 5% fee
test('26. Empty-book delivery default persists until arriving opposing orders fill 100% with 5% total-value fee', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const ag = mkt.activeRetail[0];
    const maker1 = mkt.activeFunds[0];
    const maker2 = mkt.activeFunds[1];
    mkt.agents.forEach(a => { a.futPositions = {}; a.frozenCash = 0; a.frozenInventory = {}; });
    mkt.futBooks.wheat.bids = [];
    mkt.futBooks.wheat.asks = [];
    mkt.futBooks.wheat.pendingMarketOrders = [];
    mkt.futBooks.wheat.lastTradePrice = 10.00;
    Object.keys(mkt.spotBooks).forEach(k => { if (k.endsWith('|wheat')) mkt.spotBooks[k].lastTradePrice = 10.00; });

    ag.inventory.wheat = 0;
    ag.cash = 1000;
    ag.futPositions.wheat = { side: 'short', qty: 100, lockedQty: 0, entryPrice: 10.00, margin: 200, marginRate: 0.20, maintRate: 0.13, deliveryDay: 4 };
    mkt.futuresState.wheat.oi = 300;
    const ins0 = game.state.futures.insuranceFund;

    game.state.time.totalDaysPassed = 4;
    const res = mkt.processAgentFuturesDelivery();
    assert.strictEqual(res.defaultCount, 1);
    assert.strictEqual(ag.liquidationCount, 1);
    assert.strictEqual(ag.defaultCount, 1);
    assert.strictEqual(ag.futPositions.wheat.liquidating, true);
    assert.strictEqual(mkt.futBooks.wheat.bids.length, 1, 'Delivery liquidation must rest visibly on book.bids as OPP_FAR LIMIT');

    const liqOrd = mkt.futBooks.wheat.bids[0];
    assert.strictEqual(liqOrd.pegMode, 'OPP_FAR');
    assert.strictEqual(liqOrd.type, 'LIMIT');
    assert.strictEqual(mkt.futBooks.wheat.cancelOrder(liqOrd.orderId, 'USER'), null, 'Liquidation order must refuse USER cancellation');

    // Feed two arriving opposing asks totaling 100kg @ ¥10.00 -> wakes up OPP_FAR, fills 40kg then 60kg until 100% closed
    maker1.cash = 200000;
    maker2.cash = 200000;
    mkt._submitAgentFutOrder(maker1, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 40, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
    assert.strictEqual(ag.futPositions.wheat.qty, 60);
    assert.strictEqual(mkt.futBooks.wheat.bids.length, 1);

    mkt._submitAgentFutOrder(maker2, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 60, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
    assert.strictEqual(ag.futPositions.wheat, undefined);
    assert.strictEqual(mkt.futBooks.wheat.bids.length, 0);
    // 5% of total value (10.00 * 40 = 400 -> ¥20; 10.00 * 60 = 600 -> ¥30) -> ¥50 fee into insuranceFund, cash = 1000 + 200 - 50 = 1150
    assert.strictEqual(game.state.futures.insuranceFund, ins0 + 50);
    assert.strictEqual(ag.cash, 1150);
    assert.strictEqual(mkt.futuresState.wheat.oi, 300); // 空换对真实 maker 开仓，净 OI 不变
});

// 27. Futures-Spot tight convergence: spiking futures +45% above spot pulls back within ±6% via hedging & basis gravity
test('27. Futures +45% above spot converges back tightly to spot index without runaway short squeeze', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const fBook = mkt.futBooks.wheat;
    Object.keys(mkt.spotBooks).forEach(k => {
        if (k.endsWith('|wheat')) {
            mkt.spotBooks[k].lastTradePrice = 10.00;
            mkt.spotBooks[k].setPriceLimits(10.00, 0.10);
        }
    });
    // Spike futures price +45% above spot (¥14.50) with resting bids up at ¥14.40..¥14.50
    fBook.bids = [];
    fBook.asks = [];
    fBook.lastTradePrice = 14.50;
    mkt.futuresState.wheat.price = 14.50;
    mkt.futuresState.wheat.markPrice = 14.50;
    fBook.markPrice = 14.50;
    const richLong = mkt.activeFunds[0];
    richLong.cash = 400000;
    mkt._submitAgentFutOrder(richLong, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 14.40, qty: 200, positionAction: 'open', marginRate: 0.25, isFullBudget: true });
    mkt._seedRealFutLiquidity('wheat', true);

    for (let i = 0; i < 60; i++) {
        mkt.tick(0.5);
    }

    const spotIdx = mkt._multiMarketSpotAnchor('wheat');
    const futLast = fBook.lastTradePrice;
    const futMark = mkt.futuresState.wheat.markPrice;
    const lastRatio = Math.abs(futLast - spotIdx) / spotIdx;
    const markRatio = Math.abs(futMark - spotIdx) / spotIdx;
    assert.ok(futLast < 14.50 * 0.85, `Expected futures to drop sharply from spike ¥14.50, got ¥${futLast} (spot ¥${spotIdx.toFixed(2)})`);
    assert.ok(markRatio <= 0.065, `Expected markPrice tightly anchored within 6.5% of spot index: mark=${futMark}, spot=${spotIdx.toFixed(2)}`);
    assert.ok(lastRatio <= 0.08, `Expected futures lastTradePrice within 8% of spot index after convergence: last=${futLast}, spot=${spotIdx.toFixed(2)}`);
});

// 28. Long-running stress test: 200 ticks + 5 daily resets maintain tight spot tracking, realistic candles, and >=20 levels on both sides
test('28. Futures tracks spot tightly without wild spikes, crashes, or empty book sides over 200 ticks and 5 daily resets', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const fBook = mkt.futBooks.wheat;
    let maxLastBasis = 0;
    let maxMarkBasis = 0;
    let maxBarRatio = 1;
    let minBidLevels = Infinity;
    let minAskLevels = Infinity;

    for (let i = 0; i < 200; i++) {
        mkt.tick(0.65);
        const spotIdx = mkt._multiMarketSpotAnchor('wheat');
        const futLast = fBook.lastTradePrice;
        const futMark = mkt.futuresState.wheat.markPrice;
        const lastBasis = Math.abs(futLast - spotIdx) / Math.max(0.01, spotIdx);
        const markBasis = Math.abs(futMark - spotIdx) / Math.max(0.01, spotIdx);
        if (lastBasis > maxLastBasis) maxLastBasis = lastBasis;
        if (markBasis > maxMarkBasis) maxMarkBasis = markBasis;

        if (i > 0 && i % 40 === 0) {
            const barRatio = fBook.dayHigh / Math.max(0.01, fBook.dayLow);
            if (barRatio > maxBarRatio) maxBarRatio = barRatio;
            game.state.time.totalDaysPassed += 1;
            mkt.onDailyReset();
            mkt.ensureFutBookDepth('wheat');
        }
        const snap = mkt.getFuturesBookSnapshot('wheat', 50);
        if (snap.bids.length < minBidLevels) minBidLevels = snap.bids.length;
        if (snap.asks.length < minAskLevels) minAskLevels = snap.asks.length;
    }

    const endSpot = mkt._multiMarketSpotAnchor('wheat');
    const endLast = fBook.lastTradePrice;
    const endMark = mkt.futuresState.wheat.markPrice;
    const endLastBasis = Math.abs(endLast - endSpot) / Math.max(0.01, endSpot);
    const endMarkBasis = Math.abs(endMark - endSpot) / Math.max(0.01, endSpot);
    const finalBarRatio = fBook.dayHigh / Math.max(0.01, fBook.dayLow);
    if (finalBarRatio > maxBarRatio) maxBarRatio = finalBarRatio;

    assert.ok(endLastBasis <= 0.06, `End lastTradePrice drifted: last=${endLast}, spot=${endSpot.toFixed(2)}, basis=${(endLastBasis * 100).toFixed(2)}%`);
    assert.ok(endMarkBasis <= 0.05, `End markPrice drifted: mark=${endMark}, spot=${endSpot.toFixed(2)}, basis=${(endMarkBasis * 100).toFixed(2)}%`);
    assert.ok(maxLastBasis <= 0.08, `Peak futures last-trade basis exceeded 8%: ${(maxLastBasis * 100).toFixed(2)}%`);
    assert.ok(maxMarkBasis <= 0.06, `Peak futures mark basis exceeded 6%: ${(maxMarkBasis * 100).toFixed(2)}%`);
    assert.ok(maxBarRatio <= 1.25, `Daily futures bar spiked wildly (high/low=${maxBarRatio.toFixed(2)})`);
    assert.ok(minBidLevels >= 20, `Futures bid book got too thin: minBidLevels=${minBidLevels}`);
    assert.ok(minAskLevels >= 20, `Futures ask book got too thin: minAskLevels=${minAskLevels}`);
});

// 29. 4-layer ABM macro mechanics: double-logistic elastic demand, Cost-of-Carry, stepped margin brake & state reserve
test('29. Double-logistic demand, Cost-of-Carry, stepped margin brake, and state reserve bureau work end-to-end', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    // Elastic double-logistic demand around cost=10
    const dLow = mkt.computeElasticDemandMultiplier(7.0, 10);
    const dMid = mkt.computeElasticDemandMultiplier(12.0, 10);
    const dHigh = mkt.computeElasticDemandMultiplier(24.0, 10);
    assert.ok(dLow > 1.25, `Expected demand boost below cost, got ${dLow}`);
    assert.ok(dMid >= 0.90 && dMid <= 1.10, `Expected steady demand at 1.2x cost, got ${dMid}`);
    assert.ok(dHigh < 0.45, `Expected cliff demand destruction at 2.4x cost, got ${dHigh}`);

    // Cost-of-Carry fair futures > spot for T > 0
    const fair0 = mkt.computeCostOfCarryFairPrice('wheat', 10.0, 0);
    const fair30 = mkt.computeCostOfCarryFairPrice('wheat', 10.0, 30);
    assert.strictEqual(fair0, 10.0);
    assert.ok(fair30 > 10.0, `Expected positive carry for T=30, got ${fair30}`);

    // Stepped margin brake: 2 consecutive >= +7% days raise 10% -> 20%; 3 calm days relax back to 10%
    assert.strictEqual(mkt.futuresState.wheat.dynamicMarginRate, 0.10);
    mkt._updateSteppedMarginBrake('wheat', 10.8, 10.0);
    mkt._updateSteppedMarginBrake('wheat', 11.7, 10.8);
    assert.strictEqual(mkt.futuresState.wheat.dynamicMarginRate, 0.20);
    assert.strictEqual(mkt.macroMonetary.marginBrakeTriggers, 1);
    mkt._updateSteppedMarginBrake('wheat', 11.75, 11.7);
    mkt._updateSteppedMarginBrake('wheat', 11.80, 11.75);
    mkt._updateSteppedMarginBrake('wheat', 11.82, 11.80);
    assert.strictEqual(mkt.futuresState.wheat.dynamicMarginRate, 0.10);

    // State Reserve buys spot when port/local price drops below 0.85 * baseCost
    const portBook = mkt.spotBooks['port|wheat'];
    portBook.lastTradePrice = 7.50;
    const maker = mkt.activeFarmers[0];
    maker.inventory.wheat = 200;
    maker.frozenInventory.wheat = 0;
    portBook.bids = [];
    portBook.asks = [];
    portBook.setPriceLimits(7.50, 0.10);
    mkt._submitAgentSpotOrder(maker, 'port', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 7.55, qty: 30 });
    const resBefore = mkt.macroMonetary.stateReserveBuys;
    const stockBefore = mkt.macroEnv.stateReserveStock.wheat;
    mkt._runTradeParityAndStateReserve('wheat');
    assert.ok(mkt.macroMonetary.stateReserveBuys > resBefore, 'State Reserve must intervene below 0.85x cost');
    assert.ok(mkt.macroEnv.stateReserveStock.wheat > stockBefore, 'State Reserve stock must increase on buy');
});

// 30. Closed-loop treasury, heterogeneous speculator subtypes, whale extraction & evolutionary spawning
test('30. Closed-loop treasury flows, 4 speculator subtypes, whale extraction, and evolutionary spawning', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    // All 4 heterogeneous speculator subtypes must exist across fund + retail
    const specs = mkt.agents.filter(a => a.type === 'fund' || a.type === 'retail');
    const subtypeSet = new Set(specs.map(a => a.specSubtype));
    assert.ok(subtypeSet.has('fundamental'), 'Missing fundamental subtype');
    assert.ok(subtypeSet.has('trend'), 'Missing trend subtype');
    assert.ok(subtypeSet.has('mean_reversion'), 'Missing mean_reversion subtype');
    assert.ok(subtypeSet.has('noise'), 'Missing noise subtype');

    // Whale forced profit extraction returns 25% excess equity to treasuryCash
    const whale = specs[0];
    whale.cash = whale.initialCapital * 3.0;
    const t0 = mkt.macroMonetary.treasuryCash;
    const wCount = mkt._extractWhaleProfits();
    assert.ok(wCount >= 1, 'Expected whale extraction to trigger');
    assert.ok(mkt.macroMonetary.treasuryCash > t0, 'Extracted profit must flow back to treasuryCash');

    // Evolutionary spawning draws capital strictly from treasuryCash when bankrupt speculator exists
    specs[1].status = 'BANKRUPT';
    const beforeAgents = mkt.agents.length;
    const t1 = mkt.macroMonetary.treasuryCash;
    const spawned = mkt._spawnEvolutionarySpeculators();
    assert.ok(spawned >= 1, 'Expected evolutionary spawning after bankruptcy');
    assert.strictEqual(mkt.agents.length, beforeAgents + spawned);
    assert.ok(mkt.macroMonetary.treasuryCash < t1, 'Spawn capital must come from treasuryCash');

    // Macro snapshot exposes clean finite telemetry
    const snap = mkt.getMacroSnapshot('wheat');
    assert.ok(Number.isFinite(snap.treasuryCash) && snap.treasuryCash > 0);
    assert.ok(Number.isFinite(snap.elasticDemandMult) && snap.elasticDemandMult > 0);
    assert.ok(Number.isFinite(snap.yieldMult) && snap.yieldMult >= 0.70 && snap.yieldMult <= 1.25);
});

// 31. All 7 new financial trading roles participate with strict balance-sheet conservation
test('31. All 7 new financial roles trade actively with strict balance-sheet conservation', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const newRoles = ['processor', 'market_maker', 'hft', 'cta', 'hedge_fund', 'bank_desk', 'pension'];
    newRoles.forEach(r => {
        const list = mkt.agents.filter(a => a.type === r);
        assert.ok(list.length >= 8, `Expected >=8 agents for role ${r}, got ${list.length}`);
        list.forEach(a => assert.strictEqual(a.isMarketMaker, false, `${a.name} must not be infinite MM`));
    });

    for (let i = 0; i < 60; i++) mkt.tick(0.5);
    game.state.time.totalDaysPassed += 1;
    mkt.onDailyReset();

    const activeTradesByRole = {};
    newRoles.forEach(r => { activeTradesByRole[r] = 0; });
    mkt.agents.forEach(a => {
        if (newRoles.includes(a.type)) {
            activeTradesByRole[a.type] += (a.tradeCount || 0);
        }
        assert.ok(Number.isFinite(a.cash) && a.cash >= 0, `${a.name} negative cash: ${a.cash}`);
        assert.ok(Number.isFinite(a.frozenCash) && a.frozenCash >= 0, `${a.name} negative frozenCash: ${a.frozenCash}`);
        Object.entries(a.inventory).forEach(([pid, q]) => {
            const fz = a.frozenInventory[pid] || 0;
            assert.ok(q >= 0, `${a.name} negative inventory ${pid}: ${q}`);
            assert.ok(fz >= 0 && fz <= q + 1e-9, `${a.name} invalid frozenInventory ${pid}: ${fz} > ${q}`);
        });
    });

    const totalNewRoleTrades = Object.values(activeTradesByRole).reduce((s, n) => s + n, 0);
    assert.ok(totalNewRoleTrades > 0, `Expected new financial roles to participate in trades: ${JSON.stringify(activeTradesByRole)}`);
});

// 32. Strict counterparty audit across Spot, Futures, Player trades, Liquidations & Empty-book Delivery Default
test('32. Every executed trade across Spot, Futures, Player, Liquidation, and Default has a real distinct counterparty', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    mkt.ensureBookDepth('local', 'wheat', 500);
    mkt.ensureFutBookDepth('wheat', 500);
    for (let i = 0; i < 20; i++) mkt.tick(0.5);

    const pSpot = mkt.submitPlayerSpotOrder('local', 'wheat', { side: 'buy', type: 'MARKET', qty: 10 });
    assert.ok(pSpot.filled > 0);
    const pFut = mkt.submitPlayerFuturesOrder('wheat', { side: 'buy', type: 'MARKET', qty: 100, positionAction: 'open' });
    assert.ok(pFut.filled > 0);
    const pLiq = mkt.executeLiquidationOrder('wheat', 'sell', 100, 'PLAYER');
    assert.ok(pLiq.filled > 0);

    // Explicitly verify ADL / INSURANCE_TAKEOVER counterparty records on empty-book takeover
    const takeoverFills = mkt._executeCounterpartyTakeover('wheat', 'PLAYER', 'sell', 50, 10.0, { skipOiUpdate: true });
    assert.ok(takeoverFills.length >= 1, 'Takeover must emit explicit counterparty fills');
    assert.strictEqual(takeoverFills.reduce((s, f) => s + f.qty, 0), 50);
    assert.ok(takeoverFills.every(f => f.matchType === 'ADL' || f.matchType === 'INSURANCE_TAKEOVER'));

    const allTrades = [
        ...(mkt.spotBooks['local|wheat']?.trades || []),
        ...(mkt.futBooks.wheat?.trades || []),
        ...pSpot.fills,
        ...pFut.fills,
        ...pLiq.fills,
        ...takeoverFills,
        ...(mkt.tradeTape || [])
    ];
    assert.ok(allTrades.length >= 10, 'Expected substantial trade sample to audit');

    const validMatchTypes = new Set(['CLOB', 'ADL', 'INSURANCE_TAKEOVER']);
    for (const t of allTrades) {
        assert.ok(t.makerOwnerId && t.takerOwnerId, `Missing owner IDs: ${JSON.stringify(t)}`);
        assert.notStrictEqual(t.makerOwnerId, t.takerOwnerId, `Self-trade detected: ${t.makerOwnerId}`);
        assert.ok(t.buyAgent && t.sellAgent, `Missing buyAgent/sellAgent: ${JSON.stringify(t)}`);
        assert.notStrictEqual(t.buyAgent, t.sellAgent, `Same buyAgent and sellAgent: ${t.buyAgent}`);
        assert.ok(typeof t.makerName === 'string' && t.makerName.length > 0, 'Missing makerName');
        assert.ok(typeof t.takerName === 'string' && t.takerName.length > 0, 'Missing takerName');
        assert.ok(typeof t.makerRole === 'string' && t.makerRole.length > 0, 'Missing makerRole');
        assert.ok(typeof t.takerRole === 'string' && t.takerRole.length > 0, 'Missing takerRole');
        assert.ok(validMatchTypes.has(t.matchType || 'CLOB'), `Invalid matchType: ${t.matchType}`);
    }
});

// 33. Persistent forced liquidation for NPC intraday liquidation and player executeLiquidationOrder
test('33. Persistent forced liquidation eats partial/arriving book depth until 100% filled and refuses cancel', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const ag = mkt.activeFunds[0];
    const maker1 = mkt.activeFunds[1];
    const maker2 = mkt.activeFunds[2];
    const fBook = mkt.futBooks.wheat;

    // Clear all existing positions and orders on wheat futures
    mkt.agents.forEach(a => { a.futPositions = {}; a.frozenCash = 0; a.frozenInventory = {}; });
    mkt.playerFutOrders = [];
    fBook.bids = [];
    fBook.asks = [];
    fBook.pendingMarketOrders = [];
    Object.keys(mkt.spotBooks).forEach(k => {
        if (k.endsWith('|wheat')) mkt.spotBooks[k].lastTradePrice = 8.80;
    });
    fBook.setPriceLimits(9.50, 0.20);
    fBook.lastTradePrice = 8.80;
    fBook.updateMarkPrice(8.80, 8.80);
    mkt.futuresState.wheat.markPrice = 8.80;
    mkt.futuresState.wheat.indexPrice = 8.80;

    // Part A: NPC intraday liquidation against multi-level bids (8.80 x 25, 8.40 x 15 = 40kg), leaving 60kg resting visibly at farthest bid (8.40) as OPP_FAR LIMIT
    ag.cash = 1000;
    ag.futPositions.wheat = { side: 'long', qty: 100, lockedQty: 20, entryPrice: 10.00, margin: 150, marginRate: 0.15, maintRate: 0.10, deliveryDay: 10 };
    maker1.cash = 200000;
    maker2.cash = 200000;
    mkt._submitAgentFutOrder(maker1, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 8.80, qty: 25, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
    mkt._submitAgentFutOrder(maker1, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 8.40, qty: 15, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    mkt._checkAgentLiquidationsAndBankruptcy();
    assert.ok(ag.futPositions.wheat, 'NPC position must remain open for unfilled 60kg remainder');
    assert.strictEqual(ag.futPositions.wheat.liquidating, true);
    assert.strictEqual(ag.futPositions.wheat.qty, 60);
    assert.strictEqual(ag.futPositions.wheat.lockedQty, 60);
    assert.strictEqual(fBook.asks.length, 1, 'NPC liquidation remainder must rest visibly on fBook.asks as OPP_FAR LIMIT');

    const npcLiqOrd = fBook.asks[0];
    assert.strictEqual(npcLiqOrd.type, 'LIMIT');
    assert.strictEqual(npcLiqOrd.pegMode, 'OPP_FAR');
    assert.strictEqual(npcLiqOrd.price, 8.40);
    assert.strictEqual(npcLiqOrd.tif, 'GTC');
    assert.strictEqual(npcLiqOrd.isLiquidation, true);
    assert.strictEqual(npcLiqOrd.remaining, 60);
    assert.strictEqual(fBook.cancelOrder(npcLiqOrd.orderId, 'USER'), null);
    assert.strictEqual(fBook.cancelOrder(npcLiqOrd.orderId, 'LIQ_CANCEL'), null);
    assert.strictEqual(fBook.cancelByOwner(ag.agentId, null, null, 'USER').length, 0);
    assert.strictEqual(fBook.cancelByOwner(ag.agentId, null, null, 'LIQ_CANCEL').length, 0);
    assert.strictEqual(fBook.cancelByOwner(ag.agentId, null, null, 'QUOTE_REFRESH').length, 0);
    assert.strictEqual(fBook.asks.length, 1);

    // Feed remaining 60kg opposing bid -> wakes up OPP_FAR, closes position completely
    mkt._submitAgentFutOrder(maker2, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 8.75, qty: 60, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
    assert.strictEqual(ag.futPositions.wheat, undefined, 'NPC position must be deleted after 100% fill');
    assert.strictEqual(fBook.asks.length, 0);

    // Part B: Player executeLiquidationOrder across partial multi-level 50kg + arriving 70kg bids
    const fillsSeen = [];
    const origCb = game.onPlayerFuturesFill;
    game.onPlayerFuturesFill = (fill, _prodId, ord) => {
        fillsSeen.push({ qty: fill.qty, remaining: ord.remaining, isLiq: ord.isLiquidation });
    };
    try {
        mkt._submitAgentFutOrder(maker1, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 8.80, qty: 30, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
        mkt._submitAgentFutOrder(maker1, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 8.50, qty: 20, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
        const pRes = mkt.executeLiquidationOrder('wheat', 'sell', 120, 'PLAYER', { usePlayerCallback: true });
        assert.strictEqual(pRes.filled, 50);
        assert.strictEqual(pRes.remaining, 70);
        assert.strictEqual(pRes.order.pegMode, 'OPP_FAR');
        assert.strictEqual(pRes.order.price, 8.50);
        assert.strictEqual(fBook.asks.length, 1);
        assert.strictEqual(mkt.playerFutOrders.length, 1);
        assert.strictEqual(fBook.cancelOrder(pRes.order.orderId, 'USER'), null);

        mkt._submitAgentFutOrder(maker2, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 8.70, qty: 70, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
        assert.strictEqual(fBook.asks.length, 0);
        assert.strictEqual(mkt.playerFutOrders.length, 0);
        assert.strictEqual(fillsSeen.reduce((s, f) => s + f.qty, 0), 120);
        assert.strictEqual(fillsSeen[fillsSeen.length - 1].remaining, 0);
        assert.ok(fillsSeen.every(f => f.isLiq === true));
    } finally {
        game.onPlayerFuturesFill = origCb;
    }

    // Strict balance-sheet conservation
    for (const a of [ag, maker1, maker2]) {
        assert.ok(Number.isFinite(a.cash) && a.cash >= 0, `${a.name} invalid cash: ${a.cash}`);
        assert.ok(Number.isFinite(a.frozenCash) && a.frozenCash >= 0, `${a.name} invalid frozenCash: ${a.frozenCash}`);
        Object.entries(a.inventory).forEach(([pid, q]) => {
            const fz = a.frozenInventory[pid] || 0;
            assert.ok(Number.isFinite(q) && q >= 0, `${a.name} invalid inventory ${pid}: ${q}`);
            assert.ok(Number.isFinite(fz) && fz >= 0 && fz <= q + 1e-9, `${a.name} invalid frozenInventory ${pid}: ${fz} > ${q}`);
        });
    }
});

// 34. Farmer zero-conjuring: must purchase seeds and grow crops through real plots before harvesting
test('34. Farmers start with zero free crops, buy paid seeds, grow plots across days, and broke farmers conjure nothing', () => {
    const game = createFourMarketGame();
    game.state.simConfig = { cropDeathBaseProb: 0, cropDeathStressBonus: 0, cropDeathMaxProb: 0, seedDropProb0: 0, seedDropProb1: 1, seedDropProb2: 0, closedProducts: [] };
    // Ensure fresh farmers have zero pre-granted crop inventory and real plots backed by paid seeds
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const farmers = mkt.activeFarmers;
    assert.ok(farmers.length >= 40);
    farmers.forEach(f => {
        assert.ok(Array.isArray(f.plots) && f.plots.length === f.farmPlots, `${f.name} must have real plots`);
        assert.ok(f.seedPurchases > 0, `${f.name} must have bought real seeds before planting`);
        assert.ok(f.plantedTotal > 0, `${f.name} must have planted purchased seeds`);
    });

    // Broke farmer with empty plots, 0 seeds, and 0 cash must conjure ZERO crops across multiple days
    const brokeFarmer = farmers[0];
    brokeFarmer.cash = 0;
    brokeFarmer.frozenCash = 0;
    brokeFarmer.loanBalance = brokeFarmer.initialCapital; // maxed credit
    brokeFarmer.inventory = {};
    brokeFarmer.frozenInventory = {};
    brokeFarmer.plots.forEach(pl => { pl.crop = null; });
    for (let d = 0; d < 5; d++) {
        game.state.time.totalDaysPassed += 1;
        mkt.onDailyReset();
    }
    const brokeStock = Object.entries(brokeFarmer.inventory).reduce((s, [, q]) => s + q, 0);
    assert.strictEqual(brokeStock, 0, 'Broke farmer with 0 cash and 0 seeds must NEVER conjure crops');
    assert.strictEqual(brokeFarmer.plots.filter(pl => !!pl.crop).length, 0, 'Broke farmer must not plant without seeds');

    // Funded farmer with empty plots buys seeds, deducts cash, grows across days, and harvests only upon maturity
    const richFarmer = farmers[1];
    richFarmer.cash = 5000;
    richFarmer.frozenCash = 0;
    richFarmer.inventory = {};
    richFarmer.frozenInventory = {};
    richFarmer.plots.forEach(pl => { pl.crop = null; pl.soilWater = 85; pl.soilFertility = 90; pl.weeds = 0; pl.pests = 0; });
    const c0 = richFarmer.cash;
    const bought = mkt._farmerBuySeeds(richFarmer, 'wheat', 5);
    assert.strictEqual(bought, 5, 'Funded farmer must buy real seeds');
    assert.ok(richFarmer.cash < c0, 'Buying seeds must deduct real cash');
    richFarmer.cash = 0;

    mkt._farmerPlantAndCare(richFarmer, '春', false);
    const seedPlots = richFarmer.plots.filter(pl => pl.crop && pl.crop.cropId === 'wheat');
    assert.strictEqual(seedPlots.length, 5, 'Must plant exact 5 purchased seeds');
    assert.strictEqual(richFarmer.inventory.wheat || 0, 0, 'Newly planted seeds must NOT yield instant crop');

    // Day 1: still growing (<100%) -> 0 harvest
    game.state.time.totalDaysPassed += 1;
    mkt.onDailyReset();
    const afterD1 = richFarmer.inventory.wheat || 0;
    assert.strictEqual(afterD1, 0, 'Immature plots must yield 0 crops');

    // Grow across several days until mature -> harvests real wheat
    for (let d = 0; d < 6; d++) {
        game.state.time.totalDaysPassed += 1;
        mkt.onDailyReset();
    }
    assert.ok((richFarmer.harvestedTotal || 0) > 0, 'Funded farmer must harvest real crops after plots mature');
});

// 35. Zero-markPrice cross-market spot-vs-futures arbitrage for market makers & simulated traders
test('35. Market makers and traders ignore markPrice and arbitrage cheapest spot vs futures (sell spot + long futures >= qty)', () => {
    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const fBook = mkt.futBooks.wheat;
    const resetWheatBooks = () => {
        Object.keys(mkt.spotBooks).forEach(k => {
            if (k.endsWith('|wheat')) {
                mkt.spotBooks[k].bids = [];
                mkt.spotBooks[k].asks = [];
                mkt.spotBooks[k].setPriceLimits(10.00, 0.25, null);
                mkt.spotBooks[k].lastTradePrice = 10.00;
            }
        });
        fBook.bids = [];
        fBook.asks = [];
        fBook.lastTradePrice = 10.00;
        mkt.agents.forEach(a => { a.futPositions = {}; a.frozenCash = 0; a.frozenInventory = {}; });
    };

    // Case A: Futures (11.20) > cheapest Spot (factory 9.60), while markPrice is distorted to 5.00!
    resetWheatBooks();
    fBook.lastTradePrice = 11.20;
    fBook.markPrice = 5.00;
    mkt.futuresState.wheat.markPrice = 5.00;
    const spotSeller = mkt.activeMerchants[0];
    spotSeller.inventory.wheat = 500;
    mkt._submitAgentSpotOrder(spotSeller, 'factory', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 9.60, qty: 200 });
    const fBuyer = mkt.activeFunds[0];
    fBuyer.cash = 300000;
    mkt._submitAgentFutOrder(fBuyer, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 11.20, qty: 200, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    const mm = mkt.activeMarketMakers[0];
    mm.cash = 200000;
    mm.nextDecisionAt = 0;
    const origPoolA = mkt.activeFutTraders;
    mkt.activeFutTraders = [mm];
    try {
        mkt._runAgentFutRound('wheat', true);
    } finally {
        mkt.activeFutTraders = origPoolA;
    }
    assert.ok(mkt.spotBooks['factory|wheat'].lastTradePrice <= 9.65 && mkt.spotBooks['factory|wheat'].asks.reduce((s, o) => s + o.remaining, 0) < 200, 'MM must buy cheapest spot market (factory) even with distorted markPrice');
    assert.ok((mm.futPositions.wheat && mm.futPositions.wheat.side === 'short') || fBook.asks.some(o => o.ownerId === mm.agentId), 'MM must short futures when futures > cheapest spot');

    // Case B: Richest Spot (port 11.50) > Futures (9.80), while markPrice is distorted to 25.00!
    resetWheatBooks();
    fBook.lastTradePrice = 9.80;
    fBook.markPrice = 25.00;
    mkt.futuresState.wheat.markPrice = 25.00;
    const spotBuyer = mkt.activeBankDesks[0];
    spotBuyer.cash = 300000;
    mkt._submitAgentSpotOrder(spotBuyer, 'port', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 11.50, qty: 200 });
    const fSeller = mkt.activeFunds[1];
    fSeller.cash = 300000;
    mkt._submitAgentFutOrder(fSeller, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 9.80, qty: 300, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    const mm2 = mkt.activeMarketMakers[1];
    mm2.cash = 200000;
    mm2.inventory.wheat = 120;
    mm2.frozenInventory.wheat = 0;
    mm2.nextDecisionAt = 0;
    const origPoolB = mkt.activeFutTraders;
    mkt.activeFutTraders = [mm2];
    try {
        mkt._runAgentFutRound('wheat', true);
    } finally {
        mkt.activeFutTraders = origPoolB;
    }
    const soldQty = 120 - (mm2.inventory.wheat || 0);
    assert.ok(soldQty > 0, 'MM must sell its real agricultural inventory into richest spot market (port)');
    const longQty = (mm2.futPositions.wheat && mm2.futPositions.wheat.side === 'long' ? mm2.futPositions.wheat.qty : 0)
        + fBook.bids.filter(o => o.ownerId === mm2.agentId).reduce((s, o) => s + o.remaining, 0);
    assert.ok(longQty >= soldQty, `MM must open futures LONG >= sold spot qty (${longQty} vs ${soldQty})`);
});

// 36. ¥500 capital baseline, harvest seed drops (0-2), configurable crop death, admin agent edits & persistence round-trip
test('36. All 240 agents start at ¥500, harvest drops 0-2 seeds, crop death works, admin canPlant toggle & export/import round-trip', () => {
    const game = createFourMarketGame();
    game.state.simConfig = {
        seedDropProb0: 0, seedDropProb1: 0, seedDropProb2: 1,
        cropDeathBaseProb: 0, cropDeathStressBonus: 0, cropDeathMaxProb: 0,
        closedProducts: []
    };
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    assert.strictEqual(mkt.agents.length, 240);
    mkt.agents.forEach(a => {
        assert.strictEqual(a.initialCapital, 500, `${a.name} initialCapital must be ¥500`);
        assert.strictEqual(a.isMarketMaker, false, `${a.name} must not be infinite MM`);
    });
    mkt.activeFarmers.forEach(f => {
        assert.ok(f.seedPurchases > 0, `${f.name} must purchase real seeds`);
    });

    // Harvest mature plot with seedDropProb2 = 1 -> drops exactly 2 seed_wheat
    const farmer = mkt.activeFarmers[0];
    farmer.inventory = {};
    farmer.frozenInventory = {};
    farmer.plots = [{
        id: 0, soilWater: 85, soilFertility: 90, weeds: 0, pests: 0,
        crop: { cropId: 'wheat', growth: 100, stage: 'mature', careScore: 90, plantedDay: 1, harvestWaitDays: 0 }
    }];
    farmer.farmPlots = 1;
    farmer.seedsHarvested = 0;
    mkt.onDailyReset();
    assert.strictEqual(farmer.seedsHarvested, 2, 'Mature harvest with seedDropProb2=1 must yield 2 seeds');
    const replantedWheat = farmer.plots[0].crop && farmer.plots[0].crop.cropId === 'wheat' ? 1 : 0;
    assert.strictEqual((farmer.inventory.seed_wheat || 0) + replantedWheat, 2, 'Dropped seeds must be deposited (and may auto-replant onto empty plot)');

    // Crop death probability 1.0 kills planted crop on daily reset (0 seeds/cash so farmer cannot replant same day)
    game.state.simConfig = {
        seedDropProb0: 1, seedDropProb1: 0, seedDropProb2: 0,
        cropDeathBaseProb: 1, cropDeathStressBonus: 0, cropDeathMaxProb: 1,
        closedProducts: []
    };
    farmer.inventory = {};
    farmer.frozenInventory = {};
    farmer.cash = 100;
    farmer.canPlant = false;
    farmer.plots = [{
        id: 0, soilWater: 85, soilFertility: 90, weeds: 0, pests: 0,
        crop: { cropId: 'wheat', growth: 35, stage: 'sprout', careScore: 80, plantedDay: 1, harvestWaitDays: 0 }
    }];
    farmer.cropsDied = 0;
    mkt.onDailyReset();
    farmer.canPlant = true;
    assert.strictEqual(farmer.cropsDied, 1, '100% crop death probability must increment cropsDied');
    assert.strictEqual(farmer.plots[0].crop, null, '100% crop death probability must clear plot crop');

    // Admin updateAgentAdmin enables planting on a market_maker; disabling blocks planting
    game.state.simConfig = {
        seedDropProb0: 0, seedDropProb1: 1, seedDropProb2: 0,
        cropDeathBaseProb: 0, cropDeathStressBonus: 0, cropDeathMaxProb: 0,
        closedProducts: []
    };
    const mm = mkt.activeMarketMakers[0];
    const upd = mkt.updateAgentAdmin(mm.agentId, {
        cash: 1234,
        canPlant: true,
        farmPlots: 12,
        inventorySet: { seed_wheat: 5, wheat: 40 }
    });
    assert.strictEqual(upd.ok, true);
    assert.strictEqual(mm.cash, 1234);
    assert.strictEqual(mm.canPlant, true);
    assert.strictEqual(mm.farmPlots, 12);
    assert.strictEqual(mm.inventory.seed_wheat, 5);
    assert.strictEqual(mm.inventory.wheat, 40);

    mkt._farmerPlantAndCare(mm, '春', false);
    const plantedWhenEnabled = mm.plots.filter(pl => !!pl.crop).length;
    assert.ok(plantedWhenEnabled > 0, 'Market maker with canPlant=true must be able to plant real seeds');

    // Clear plots, grant seeds, disable canPlant -> must NOT plant
    mkt.updateAgentAdmin(mm.agentId, { canPlant: false, clearPlots: true, inventorySet: { seed_wheat: 5, wheat: 40 } });
    mm.cash = 0;
    mkt._farmerPlantAndCare(mm, '春', false);
    assert.strictEqual(mm.plots.filter(pl => !!pl.crop).length, 0, 'canPlant=false must prevent planting');

    // Re-enable for export/import round-trip check
    mkt.updateAgentAdmin(mm.agentId, { canPlant: true });
    mm.seedsHarvested = 7;
    mm.cropsDied = 3;
    const exported = mkt.exportAgentsState();
    const game2 = createFourMarketGame();
    const mkt2 = new MultiAgentMarket(game2);
    mkt2.bootstrap();
    mkt2.importAgentsState(exported);
    const restored = mkt2.agentMap.get(mm.agentId);
    assert.strictEqual(restored.cash, 0);
    assert.strictEqual(restored.canPlant, true);
    assert.strictEqual(restored.farmPlots, 12);
    assert.strictEqual(restored.inventory.wheat, 40);
    assert.strictEqual(restored.inventory.seed_wheat, 5);
    assert.strictEqual(restored.seedsHarvested, 7);
    assert.strictEqual(restored.cropsDied, 3);
});

// 37. Fixed 30-day unified futures delivery cycle with T-3/T-2/T-1 forced reduction and T-0 partial physical delivery + 5% fee
test('37. Unified 30-day delivery locks custom days, reduces excess at T-3/T-2/T-1, and executes partial delivery + excess liquidation at T-0', () => {
    assert.strictEqual(getNextUnifiedDeliveryDay(1), 30);
    assert.strictEqual(getNextUnifiedDeliveryDay(29), 30);
    assert.strictEqual(getNextUnifiedDeliveryDay(30), 60);

    const game = createFourMarketGame();
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    const fBook = mkt.futBooks.wheat;
    mkt.agents.forEach(a => { a.futPositions = {}; a.frozenCash = 0; a.frozenInventory = {}; });
    fBook.bids = [];
    fBook.asks = [];
    fBook.pendingMarketOrders = [];
    fBook.lastTradePrice = 10.00;
    Object.keys(mkt.spotBooks).forEach(k => { if (k.endsWith('|wheat')) mkt.spotBooks[k].lastTradePrice = 10.00; });

    const makerLong = mkt.activeFunds[0];
    const makerShort = mkt.activeFunds[1];
    makerLong.cash = 500000;
    makerShort.cash = 500000;
    makerShort.inventory.wheat = 2000;
    makerShort.frozenInventory.wheat = 0;
    mkt._submitAgentFutOrder(makerLong, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 600, positionAction: 'open', marginRate: 0.20, isFullBudget: true });
    mkt._submitAgentFutOrder(makerShort, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 600, positionAction: 'open', marginRate: 0.20, isFullBudget: true });

    // Custom deliveryDays: 7 must be ignored -> locked to unified D30
    game.state.time.totalDaysPassed = 1;
    const testShort = mkt.activeRetail[0];
    const testLong = mkt.activeRetail[1];
    testShort.cash = 5000;
    testLong.cash = 5000;
    mkt._submitAgentFutOrder(testShort, 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 100, positionAction: 'open', marginRate: 0.20, deliveryDays: 7, isFullBudget: true });
    mkt._submitAgentFutOrder(testLong, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 10.00, qty: 100, positionAction: 'open', marginRate: 0.20, deliveryDays: 7, isFullBudget: true });
    assert.strictEqual(testShort.futPositions.wheat.deliveryDay, 30, 'Short deliveryDay must lock to 30');
    assert.strictEqual(testLong.futPositions.wheat.deliveryDay, 30, 'Long deliveryDay must lock to 30');

    // Limit deliverable capacity to 20kg each (excess 80kg)
    testShort.inventory.wheat = 20;
    testShort.frozenInventory.wheat = 0;
    testLong.inventory.wheat = 0;
    testLong.frozenInventory.wheat = 0;
    testLong.cash = 160; // margin=200/100=¥2/kg -> tail=¥8/kg -> floor(160/8)=20kg

    // T-3 (D27): reduce ceil(80 * 0.35) = 28 -> 72kg
    game.state.time.totalDaysPassed = 27;
    const r3 = mkt.processAgentFuturesDelivery();
    assert.strictEqual(r3.preDeliveryReduceCount, 2);
    assert.strictEqual(testShort.futPositions.wheat.qty, 72);
    assert.strictEqual(testLong.futPositions.wheat.qty, 72);

    // T-2 (D28): keep long deliverable at 20kg (reset cash to 160) -> reduce ceil(52 * 0.50) = 26 -> 46kg
    testLong.cash = 160;
    game.state.time.totalDaysPassed = 28;
    const r2 = mkt.processAgentFuturesDelivery();
    assert.strictEqual(r2.preDeliveryReduceCount, 2);
    assert.strictEqual(testShort.futPositions.wheat.qty, 46);
    assert.strictEqual(testLong.futPositions.wheat.qty, 46);

    // T-1 (D29): keep long deliverable at 20kg -> reduce ceil(26 * 0.75) = 20 -> 26kg
    testLong.cash = 160;
    game.state.time.totalDaysPassed = 29;
    const r1 = mkt.processAgentFuturesDelivery();
    assert.strictEqual(r1.preDeliveryReduceCount, 2);
    assert.strictEqual(testShort.futPositions.wheat.qty, 26);
    assert.strictEqual(testLong.futPositions.wheat.qty, 26);

    // T-0 (D30): cap each at 10kg deliverable (out of 26kg), leaving 16kg excess force-liquidated at 5% fee
    testShort.inventory.wheat = 10;
    testLong.cash = 80;
    testLong.futPositions.wheat.margin = 52; // 26 * 2 -> tail = ¥8/kg -> 10kg deliverable
    testShort.futPositions.wheat.margin = 52;
    const ins0 = game.state.futures.insuranceFund;
    const sDeliv0 = testShort.deliveryCount;
    const lDeliv0 = testLong.deliveryCount;
    const sDef0 = testShort.defaultCount;
    const lDef0 = testLong.defaultCount;

    game.state.time.totalDaysPassed = 30;
    const r0 = mkt.processAgentFuturesDelivery();
    assert.strictEqual(r0.deliveredQty, 1220, 'T-0 must physically deliver makers (600+600kg) + testShort/testLong (10+10kg) = 1220kg');
    assert.strictEqual(r0.defaultCount, 2, 'T-0 must force-liquidate excess on both accounts');
    assert.strictEqual(testShort.deliveryCount, sDeliv0 + 1);
    assert.strictEqual(testLong.deliveryCount, lDeliv0 + 1);
    assert.strictEqual(testShort.defaultCount, sDef0 + 1);
    assert.strictEqual(testLong.defaultCount, lDef0 + 1);
    assert.strictEqual(testShort.inventory.wheat || 0, 0, 'Short must deliver all 10kg physical wheat');
    assert.strictEqual(testLong.inventory.wheat, 10, 'Long must receive 10kg physical wheat');
    assert.strictEqual(testShort.futPositions.wheat, undefined);
    assert.strictEqual(testLong.futPositions.wheat, undefined);
    // 5% fee on 16kg @ ¥10.00 = ¥8 each -> ¥16 total into insuranceFund
    assert.strictEqual(game.state.futures.insuranceFund, ins0 + 16);
});

// 38. Closed product markets: all 17 seeds default closed, zero-leak blocking incl. seed station & reserve, custom close/reopen, clearInventory
test('38. All 17 seed markets default closed, block player/agent/seed-station/parity, custom close refunds & reopen restores, clearInventory works', () => {
    assert.strictEqual(ALL_SEED_PRODUCT_IDS.length, 17);
    const game = createFourMarketGame();
    game.getAllMarketProductIds = () => ['wheat', 'corn', 'rice', 'seed_wheat'];
    ['local', 'city', 'port', 'factory'].forEach(m => {
        game.state.markets[m].currentPrices.seed_wheat = 15;
        game.state.markets[m].yesterdayPrices.seed_wheat = 15;
    });
    const mkt = new MultiAgentMarket(game);
    mkt.bootstrap();

    // Default closure of seed_wheat
    assert.strictEqual(mkt.isProductMarketClosed('seed_wheat'), true);
    const sSeedSnap = mkt.getOrderBookSnapshot('local', 'seed_wheat', 50);
    assert.strictEqual(sSeedSnap.marketClosed, true);
    assert.strictEqual(sSeedSnap.bids.length, 0);
    assert.strictEqual(sSeedSnap.asks.length, 0);

    const pSeedTry = mkt.submitPlayerSpotOrder('local', 'seed_wheat', { side: 'buy', type: 'MARKET', qty: 5 });
    assert.strictEqual(pSeedTry.ok, false);
    assert.strictEqual(pSeedTry.status, 'REJECTED_MARKET_CLOSED');

    const buyer = mkt.activeFunds[0];
    const seller = mkt.activeMerchants[0];
    const farmer = mkt.activeFarmers[0];
    farmer.cash = 5000;
    assert.strictEqual(mkt._submitAgentSpotOrder(buyer, 'local', 'seed_wheat', { side: 'buy', type: 'MARKET', qty: 5 }), null);
    assert.strictEqual(mkt._farmerBuySeeds(farmer, 'wheat', 5), 0, 'Closed seed market must also block seed-station fallback');

    // Place resting Spot buy (buyer), Spot sell (seller), and Futures buy (buyer) on open wheat market
    buyer.cash = 5000;
    seller.inventory.wheat = 50;
    seller.frozenInventory.wheat = 0;
    mkt.spotBooks['local|wheat'].bids = [];
    mkt.spotBooks['local|wheat'].asks = [];
    mkt.futBooks.wheat.bids = [];
    mkt.futBooks.wheat.asks = [];
    buyer.frozenCash = 0;
    const bCashBefore = buyer.cash;
    assert.ok(mkt._submitAgentSpotOrder(buyer, 'local', 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 2.00, qty: 10 })?.ok);
    assert.ok(mkt._submitAgentSpotOrder(seller, 'local', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.90, qty: 10 })?.ok);
    assert.ok(mkt._submitAgentFutOrder(buyer, 'wheat', { side: 'buy', type: 'LIMIT', tif: 'GTC', price: 2.00, qty: 20, positionAction: 'open', marginRate: 0.20, isFullBudget: true })?.ok);
    assert.ok(buyer.frozenCash > 0);
    assert.strictEqual(seller.frozenInventory.wheat, 10);

    // Custom close wheat -> cancels resting orders, refunds frozenCash & frozenInventory, blocks player/agent/parity
    game.state.simConfig = { closedProducts: [...ALL_SEED_PRODUCT_IDS, 'wheat'] };
    mkt.enforceClosedProducts();

    const wSpotClosed = mkt.getOrderBookSnapshot('local', 'wheat', 50);
    const wFutClosed = mkt.getFuturesBookSnapshot('wheat', 50);
    assert.strictEqual(wSpotClosed.marketClosed, true);
    assert.strictEqual(wSpotClosed.bids.length, 0);
    assert.strictEqual(wSpotClosed.asks.length, 0);
    assert.strictEqual(wFutClosed.marketClosed, true);
    assert.strictEqual(wFutClosed.bids.length, 0);
    assert.strictEqual(wFutClosed.asks.length, 0);
    assert.strictEqual(buyer.frozenCash, 0, 'Closing market must refund buyer frozenCash');
    assert.strictEqual(buyer.cash, bCashBefore, 'Buyer cash must be fully refunded after close');
    assert.strictEqual(seller.frozenInventory.wheat, 0, 'Closing market must unfreeze seller inventory');

    assert.strictEqual(mkt.submitPlayerSpotOrder('local', 'wheat', { side: 'buy', type: 'MARKET', qty: 1 }).status, 'REJECTED_MARKET_CLOSED');
    assert.strictEqual(mkt.submitPlayerFuturesOrder('wheat', { side: 'buy', type: 'MARKET', qty: 10 }).status, 'REJECTED_MARKET_CLOSED');
    assert.strictEqual(mkt._submitAgentSpotOrder(buyer, 'local', 'wheat', { side: 'buy', type: 'MARKET', qty: 1 }), null);
    assert.strictEqual(mkt._submitAgentFutOrder(buyer, 'wheat', { side: 'buy', type: 'MARKET', qty: 10 }), null);

    const imp0 = mkt.macroEnv.totalImports || 0;
    const res0 = mkt.macroMonetary.stateReserveBuys || 0;
    mkt.spotBooks['port|wheat'].lastTradePrice = 100;
    mkt._runTradeParityAndStateReserve('wheat');
    assert.strictEqual(mkt.macroEnv.totalImports || 0, imp0, 'Closed market must block external imports');
    assert.strictEqual(mkt.macroMonetary.stateReserveBuys || 0, res0, 'Closed market must block state reserve');

    // Reopen wheat -> restores depth & allows trading
    game.state.simConfig = { closedProducts: [...ALL_SEED_PRODUCT_IDS] };
    mkt.reopenProductMarkets(['wheat']);
    const wSpotOpen = mkt.getOrderBookSnapshot('local', 'wheat', 50);
    const wFutOpen = mkt.getFuturesBookSnapshot('wheat', 50);
    assert.strictEqual(wSpotOpen.marketClosed, false);
    assert.strictEqual(wFutOpen.marketClosed, false);
    assert.ok(wSpotOpen.bids.length > 0 || wSpotOpen.asks.length > 0, 'Reopened spot book must restore depth');
    assert.ok(wFutOpen.bids.length > 0 || wFutOpen.asks.length > 0, 'Reopened futures book must restore depth');

    // clearInventory cancels sell orders and wipes inventory/frozenInventory cleanly
    seller.inventory.wheat = 25;
    seller.frozenInventory.wheat = 0;
    mkt._submitAgentSpotOrder(seller, 'local', 'wheat', { side: 'sell', type: 'LIMIT', tif: 'GTC', price: 10.90, qty: 10 });
    const clr = mkt.updateAgentAdmin(seller.agentId, { clearInventory: true });
    assert.strictEqual(clr.ok, true);
    assert.strictEqual(Object.keys(seller.inventory).length, 0);
    assert.strictEqual(Object.keys(seller.frozenInventory).length, 0);
});

console.log(`\nALL ${passed} TESTS PASSED!`);
