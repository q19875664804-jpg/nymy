/**
 * 《农业模拟 PRO v5.1.0》真实交易所级 CLOB 中央限价订单簿撮合引擎
 * 零依赖，兼容浏览器全局 (window.*) 与 Node.js CommonJS (module.exports)
 *
 * 核心真实市场不变量：
 * 1. 整数 tick (0.01元 = 1 tick) 价格运算，消除浮点精度误差
 * 2. 严格价格-时间优先 (Price-Time Priority / FIFO) 撮合
 * 3. Maker 价格成交规则 (Taker 吃单按盘口挂单价成交，获得价格改善)
 * 4. 完整订单类型与 TIF：MARKET (IOC)、LIMIT (GTC / IOC / FOK / POST_ONLY)、STOP_MARKET、STOP_LIMIT
 * 5. 自成交防范 (STP - Cancel Resting)：同账户自成交时撤销挂单方并释放冻结资产
 * 6. 每日 ±10% 涨跌停板限制 (涨停/跌停封板，超限委托直接拒单)
 * 7. 无虚假流动性池兜底：吃穿真实盘口后剩余数量按 IOC 撤单/部分成交
 * 8. 期货精确持仓量 (OI) 核算（双开 +qty、双平 -qty、多换/空换 0）与标记价格 (Mark Price)
 * 9. 多智能体有机生态（做市商/基本面/趋势CTA/跨市期现套利/散户）统一通过 CLOB 接口下单撮合
 */
(function (root) {
    'use strict';

    const EXCHANGE_FEES = {
        spot: {
            maker: 0.0005, // 0.05% Maker
            taker: 0.0010  // 0.10% Taker
        },
        futures: {
            maker: 0.0002,              // 0.02% Maker
            taker: 0.0005,              // 0.05% Taker
            liquidation: 0.0050,        // 0.50% 日内爆仓强平清算费（注入风险准备金）
            deliveryLiquidation: 0.0500 // 5.00% 交割缺资金/缺货强制平仓手续费（按平仓总价值计算）
        }
    };

    const PRICE_LIMIT_BAND = 0.10; // 仅保留供显式传参的独立限价测试使用；现货与期货均已取消单日涨跌幅限制
    const MAX_BOOK_LEVELS = 500;   // 现货与期货均支持最高 500 档真实挂单深度
    const FUTURES_DELIVERY_CYCLE_DAYS = 30; // 全服统一固定 30 天实物交割周期
    const INITIAL_AGENT_CAPITAL = 500;      // 全服模拟玩家/做市商统一初始资金 ¥500
    const ALL_SEED_PRODUCT_IDS = [
        'seed_wheat', 'seed_corn', 'seed_tomato', 'seed_strawberry', 'seed_potato',
        'seed_rice', 'seed_soybean', 'seed_carrot', 'seed_cucumber', 'seed_onion',
        'seed_cabbage', 'seed_pumpkin', 'seed_apple', 'seed_grape', 'seed_cotton',
        'seed_chili', 'seed_tea'
    ];
    const DEFAULT_SIM_CONFIG = {
        seedDropProb0: 0.35,
        seedDropProb1: 0.45,
        seedDropProb2: 0.20,
        cropDeathBaseProb: 0.03,
        cropDeathStressBonus: 0.06,
        cropDeathMaxProb: 0.35,
        futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS,
        closedProducts: [...ALL_SEED_PRODUCT_IDS]
    };
    const TICK_SCALE = 100;        // 最小变动价位 0.01 元

    function getNextUnifiedDeliveryDay(today) {
        const t = Math.max(1, Math.floor(Number(today) || 1));
        return (Math.floor(t / FUTURES_DELIVERY_CYCLE_DAYS) + 1) * FUTURES_DELIVERY_CYCLE_DAYS;
    }

    function toTicks(price) {
        const n = Number(price);
        if (!Number.isFinite(n)) return 0;
        return Math.round(n * TICK_SCALE);
    }

    function fromTicks(ticks) {
        return +(Math.round(ticks) / TICK_SCALE).toFixed(2);
    }

    function round2(n) {
        return fromTicks(toTicks(n));
    }

    function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    function createSeededPrng(seed) {
        let state = (Number(seed) >>> 0) || 0x9e3779b9;
        let hasSpare = false;
        let spare = 0;
        const next = () => {
            state = (state + 0x6d2b79f5) >>> 0;
            let t = Math.imul(state ^ (state >>> 15), 1 | state);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const nextGaussian = (mean = 0, std = 1) => {
            if (std <= 0) return mean;
            if (hasSpare) { hasSpare = false; return mean + std * spare; }
            let u = 0, v = 0;
            while (u <= 1e-12) u = next();
            while (v <= 1e-12) v = next();
            const mag = Math.sqrt(-2.0 * Math.log(u));
            spare = mag * Math.sin(2.0 * Math.PI * v);
            hasSpare = true;
            return mean + std * (mag * Math.cos(2.0 * Math.PI * v));
        };
        return { next, nextGaussian };
    }

    function formatClock(ts) {
        const d = new Date(ts || Date.now());
        const pad = x => (x < 10 ? '0' + x : String(x));
        return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }

    const REGION_NEWS_POOL = {
        local: [
            { title: '本地农贸检疫抽检', bias: -0.008, vol: 1.08, desc: '集市抽检趋严，短线流通放缓' },
            { title: '乡镇采购补贴发放', bias: 0.011, vol: 1.05, desc: '本地农资与农产品采购补贴刺激买盘' },
            { title: '田间冷链专线开通', bias: 0.005, vol: 0.96, desc: '集市损耗下降，交投活跃' },
            { title: '周边村社集中上市', bias: -0.009, vol: 1.08, desc: '周边农户供应增加，现货温和承压' },
            { title: '节庆农贸备货启动', bias: 0.014, vol: 1.18, desc: '本地餐饮与家庭备货推高需求' }
        ],
        city: [
            { title: '省城批发冷库满仓', bias: -0.011, vol: 1.12, desc: '库存充裕短暂压制批发报价' },
            { title: '连锁商超集中补货', bias: 0.016, vol: 1.22, desc: '商超订单放量推升大宗需求' },
            { title: '城际干线限行', bias: 0.010, vol: 1.25, desc: '到货速度放缓，短线现货偏紧' },
            { title: '发改委保供稳价倡议', bias: -0.005, vol: 0.92, desc: '政策平抑过度投机波动' },
            { title: '会展餐饮旺季拉动', bias: 0.013, vol: 1.12, desc: '餐饮及深加工品采购激增' }
        ],
        port: [
            { title: '国际海运指数上调', bias: 0.018, vol: 1.35, desc: '远洋到岸成本显著上升' },
            { title: '海外出口配额传闻', bias: 0.015, vol: 1.30, desc: '出口买盘预期推升港口报价' },
            { title: '跨境汇率双向波动', bias: 0.002, vol: 1.40, desc: '汇率波动放大港口套利空间' },
            { title: '港口检疫通关放缓', bias: 0.011, vol: 1.25, desc: '进口卸货延迟，港口现货偏紧' },
            { title: '海外丰产货轮抵港', bias: -0.019, vol: 1.35, desc: '大宗进口到港冲击港口卖盘' }
        ],
        factory: [
            { title: '深加工园区满负荷开工', bias: 0.014, vol: 1.15, desc: '原料与包装农资采购积极' },
            { title: '环保节能轮休通知', bias: -0.009, vol: 1.15, desc: '部分产线检修，短线原料需求放缓' },
            { title: '预制菜与礼盒订单回流', bias: 0.018, vol: 1.22, desc: '加工成品订单火爆拉动全产业链' },
            { title: '工业能源成本回落', bias: -0.005, vol: 0.95, desc: '加工能耗下降传导至终端' },
            { title: '高品质农产溢价扩大', bias: 0.009, vol: 1.08, desc: '园区提高优品收购标准与溢价' }
        ]
    };

    // ==========================================
    // 1. 严格价格-时间优先 CLOB 中央限价订单簿
    // ==========================================
    class CLOBOrderBook {
        constructor(key, options = {}) {
            this.key = key;
            this.isFutures = !!options.isFutures;
            if (options.upperBandPct !== undefined || options.lowerBandPct !== undefined) {
                this.upperBandPct = options.upperBandPct !== undefined ? options.upperBandPct : null;
                this.lowerBandPct = options.lowerBandPct !== undefined ? options.lowerBandPct : null;
            } else if (options.bandPct !== undefined) {
                this.upperBandPct = options.bandPct;
                this.lowerBandPct = options.noLowerLimit ? null : options.bandPct;
            } else {
                this.upperBandPct = null;
                this.lowerBandPct = null;
            }
            this.bandPct = this.upperBandPct;

            this.bids = []; // 买盘：priceTicks 降序，seq 升序
            this.asks = []; // 卖盘：priceTicks 升序，seq 升序
            this.pendingMarketOrders = []; // 兼容旧版队列（现市价单/强平单均以 OPP_FAR 最远对手价限价单直接挂在盘口）
            this._inRepeg = false;
            this.stopOrders = []; // 活跃条件止盈止损单
            this.trades = []; // 最近成交记录

            this.seq = 1;
            this.tradeSeq = 1;
            this.stopSeq = 1;

            this.prevClose = null;
            this.prevCloseTicks = null;
            this.limitUp = null;
            this.limitUpTicks = null;
            this.limitDown = null;
            this.limitDownTicks = null;

            this.lastTradePrice = null;
            this.lastTradeQty = 0;
            this.lastTradeTs = 0;
            this.markPrice = null;
            this.indexPrice = null;

            this.dayVolume = 0;
            this.dayTurnover = 0;
            this.dayHigh = null;
            this.dayLow = null;

            this.onTrade = options.onTrade || null;
            this.onOrderCanceled = options.onOrderCanceled || null;
            this.onStopTriggered = options.onStopTriggered || null;
            this.onOrderRested = options.onOrderRested || null;
            this.canMatchMarketOrder = options.canMatchMarketOrder || null;

            if (options.prevClose && options.prevClose > 0) {
                this.setPriceLimits(options.prevClose, this.upperBandPct, this.lowerBandPct);
            }
        }

        setPriceLimits(prevClose, upperBandPct = this.upperBandPct, lowerBandPct = undefined) {
            const pc = Math.max(0.05, round2(prevClose));
            this.prevClose = pc;
            this.prevCloseTicks = toTicks(pc);

            const effUpper = upperBandPct !== undefined ? upperBandPct : this.upperBandPct;
            let effLower;
            if (lowerBandPct !== undefined) {
                effLower = lowerBandPct;
            } else if (arguments.length >= 2) {
                effLower = (upperBandPct === null || this.lowerBandPct !== null) ? upperBandPct : null;
            } else {
                effLower = this.lowerBandPct;
            }

            this.upperBandPct = (effUpper != null && Number.isFinite(effUpper) && effUpper > 0) ? effUpper : null;
            this.lowerBandPct = (effLower != null && Number.isFinite(effLower) && effLower > 0) ? effLower : null;
            this.bandPct = this.upperBandPct;

            if (this.upperBandPct == null) {
                this.limitUpTicks = null;
                this.limitUp = null;
            } else {
                this.limitUpTicks = Math.max(this.prevCloseTicks + 1, Math.round(this.prevCloseTicks * (1 + this.upperBandPct)));
                this.limitUp = fromTicks(this.limitUpTicks);
            }
            if (this.lowerBandPct == null) {
                this.limitDownTicks = null;
                this.limitDown = null;
            } else {
                this.limitDownTicks = Math.max(1, Math.round(this.prevCloseTicks * (1 - this.lowerBandPct)));
                this.limitDown = fromTicks(this.limitDownTicks);
            }
            if (this.lastTradePrice == null) this.lastTradePrice = pc;
            if (this.markPrice == null) this.markPrice = pc;
            if (this.indexPrice == null) this.indexPrice = pc;
        }

        isPriceInLimits(priceTicks) {
            if (priceTicks < 1) return false;
            if (this.limitUpTicks != null && priceTicks > this.limitUpTicks) return false;
            if (this.limitDownTicks != null && priceTicks < this.limitDownTicks) return false;
            return true;
        }

        _formatLimitReason(priceVal) {
            const p = priceVal != null ? `¥${Number(priceVal).toFixed(2)} ` : '';
            if (this.limitUp != null && this.limitDown != null) {
                return `委托价 ${p}超出涨跌停限制 [¥${this.limitDown.toFixed(2)} ~ ¥${this.limitUp.toFixed(2)}]`;
            }
            if (this.limitUp != null) {
                return `委托价 ${p}超出今日涨停限制（上限 ¥${this.limitUp.toFixed(2)}，已取消跌停限制）`;
            }
            if (this.limitDown != null) {
                return `委托价 ${p}低于今日跌停限制（下限 ¥${this.limitDown.toFixed(2)}）`;
            }
            return `委托价 ${p}无效`;
        }

        bestBidOrder() {
            for (let i = 0; i < this.bids.length; i++) {
                if (this.bids[i].remaining > 0) return this.bids[i];
            }
            return null;
        }

        bestAskOrder() {
            for (let i = 0; i < this.asks.length; i++) {
                if (this.asks[i].remaining > 0) return this.asks[i];
            }
            return null;
        }

        bestBid() {
            const o = this.bestBidOrder();
            return o ? o.price : null;
        }

        bestAsk() {
            const o = this.bestAskOrder();
            return o ? o.price : null;
        }

        midPrice() {
            const b = this.bestBid();
            const a = this.bestAsk();
            if (b != null && a != null) return round2((b + a) / 2);
            if (this.lastTradePrice != null) return this.lastTradePrice;
            if (b != null) return b;
            if (a != null) return a;
            return this.prevClose || 10;
        }

        spread() {
            const b = this.bestBid();
            const a = this.bestAsk();
            if (b == null || a == null) return null;
            return +(Math.max(0, a - b)).toFixed(2);
        }

        imbalance(levels = 5) {
            const bd = this.depth('buy', levels);
            const ad = this.depth('sell', levels);
            const bq = bd.reduce((s, r) => s + r.qty, 0);
            const aq = ad.reduce((s, r) => s + r.qty, 0);
            if (bq + aq <= 0) return 0.5;
            return bq / (bq + aq);
        }

        isLimitUpLocked() {
            if (this.limitUpTicks == null) return false;
            const bb = this.bestBidOrder();
            const ba = this.bestAskOrder();
            return !!bb && bb.priceTicks >= this.limitUpTicks && !ba;
        }

        isLimitDownLocked() {
            if (this.limitDownTicks == null) return false;
            const bb = this.bestBidOrder();
            const ba = this.bestAskOrder();
            return !!ba && ba.priceTicks <= this.limitDownTicks && !bb;
        }

        totalQty(side) {
            const arr = side === 'buy' ? this.bids : this.asks;
            let s = 0;
            for (let i = 0; i < arr.length; i++) {
                if (arr[i].remaining > 0) s += arr[i].remaining;
            }
            return s;
        }

        countDistinctLevels(side, cap = MAX_BOOK_LEVELS) {
            const arr = side === 'buy' ? this.bids : this.asks;
            let count = 0;
            let lastTicks = -1;
            for (let i = 0; i < arr.length; i++) {
                const o = arr[i];
                if (o.remaining <= 0) continue;
                if (o.priceTicks !== lastTicks) {
                    count++;
                    lastTicks = o.priceTicks;
                    if (count >= cap) return count;
                }
            }
            return count;
        }

        depth(side, levels = MAX_BOOK_LEVELS, ownerId = null) {
            const maxLv = Math.max(1, Math.min(MAX_BOOK_LEVELS, Number(levels) || MAX_BOOK_LEVELS));
            const arr = side === 'buy' ? this.bids : this.asks;
            const out = [];
            let cur = null;
            let cumQty = 0;
            // 单次 O(N) 线性归并（this.bids / this.asks 始终严格有序）
            for (let i = 0; i < arr.length; i++) {
                const o = arr[i];
                if (o.remaining <= 0) continue;
                if (!cur || o.priceTicks !== cur._ticks) {
                    if (out.length >= maxLv) break;
                    cur = {
                        _ticks: o.priceTicks,
                        price: fromTicks(o.priceTicks),
                        qty: 0,
                        cumQty: 0,
                        orderCount: 0,
                        ownerQty: 0
                    };
                    out.push(cur);
                }
                cur.qty += o.remaining;
                cur.orderCount += 1;
                cumQty += o.remaining;
                cur.cumQty = cumQty;
                if (ownerId && o.ownerId === ownerId) {
                    cur.ownerQty += o.remaining;
                }
            }
            for (let i = 0; i < out.length; i++) delete out[i]._ticks;
            return out;
        }

        _insertResting(order) {
            const arr = order.side === 'buy' ? this.bids : this.asks;
            const isBuy = order.side === 'buy';
            const pt = order.priceTicks;
            const sq = order.seq;
            // 二分查找严格价格-时间优先插入位置，支撑 500+ 档高速入簿
            let lo = 0, hi = arr.length;
            while (lo < hi) {
                const mid = (lo + hi) >>> 1;
                const cur = arr[mid];
                const before = isBuy
                    ? (pt > cur.priceTicks || (pt === cur.priceTicks && sq < cur.seq))
                    : (pt < cur.priceTicks || (pt === cur.priceTicks && sq < cur.seq));
                if (before) hi = mid;
                else lo = mid + 1;
            }
            arr.splice(lo, 0, order);
        }

        _doesCross(side, priceTicks, restingOrder) {
            if (side === 'buy') return priceTicks >= restingOrder.priceTicks;
            return priceTicks <= restingOrder.priceTicks;
        }

        _insertPendingMarket(order) {
            const isLiq = !!order.isLiquidation;
            const sq = order.seq;
            let idx = this.pendingMarketOrders.length;
            for (let i = 0; i < this.pendingMarketOrders.length; i++) {
                const cur = this.pendingMarketOrders[i];
                const curLiq = !!cur.isLiquidation;
                if ((isLiq && !curLiq) || (isLiq === curLiq && sq < cur.seq)) {
                    idx = i;
                    break;
                }
            }
            this.pendingMarketOrders.splice(idx, 0, order);
        }

        _isPeggedOrder(o) {
            return !!(o && (o.pegMode === 'OPP_FAR' || o.pegMode === 'OPP_1') && o.remaining > 0);
        }

        _resolveFarthestOppTicks(side, ownerId = null) {
            const oppArr = side === 'buy' ? this.asks : this.bids;
            let ref = null;
            for (let i = oppArr.length - 1; i >= 0; i--) {
                const o = oppArr[i];
                if (!o || o.remaining <= 0) continue;
                if (ownerId && o.ownerId === ownerId) continue;
                ref = o.price;
                break;
            }
            if (ref == null) {
                if (this.lastTradePrice != null) ref = this.lastTradePrice;
                else if (side === 'buy') ref = this.bestBid() != null ? this.bestBid() : (this.prevClose || 10);
                else ref = this.bestAsk() != null ? this.bestAsk() : (this.prevClose || 10);
            }
            let t = toTicks(Math.max(0.01, Number(ref) || 10));
            if (this.limitDownTicks != null && t < this.limitDownTicks) t = this.limitDownTicks;
            if (this.limitUpTicks != null && t > this.limitUpTicks) t = this.limitUpTicks;
            return Math.max(1, t);
        }

        _resolveOpp1Ticks(side, ownerId = null) {
            return this._resolveFarthestOppTicks(side, ownerId);
        }

        hasOpp1Orders(side = null) {
            if (side !== 'sell') {
                for (let i = 0; i < this.bids.length; i++) {
                    if (this._isPeggedOrder(this.bids[i])) return true;
                }
            }
            if (side !== 'buy') {
                for (let i = 0; i < this.asks.length; i++) {
                    if (this._isPeggedOrder(this.asks[i])) return true;
                }
            }
            return false;
        }

        _hasMatchingPendingMarket(side, ownerId, priceVal = null) {
            for (let i = 0; i < this.pendingMarketOrders.length; i++) {
                const pm = this.pendingMarketOrders[i];
                if (!pm || pm.remaining <= 0 || pm.side === side) continue;
                if (ownerId && pm.ownerId === ownerId) continue;
                if (typeof this.canMatchMarketOrder === 'function' && priceVal != null) {
                    if (this.canMatchMarketOrder(pm, priceVal, 1) <= 0) continue;
                }
                return pm;
            }
            return null;
        }

        _canFillAll(side, qty, type, limitTicks, ownerId) {
            let avail = 0;
            const limitPx = limitTicks != null ? fromTicks(limitTicks) : null;
            for (let i = 0; i < this.pendingMarketOrders.length; i++) {
                const pm = this.pendingMarketOrders[i];
                if (!pm || pm.remaining <= 0 || pm.side === side) continue;
                if (ownerId && pm.ownerId === ownerId) continue;
                let cap = pm.remaining;
                if (typeof this.canMatchMarketOrder === 'function' && limitPx != null) {
                    cap = this.canMatchMarketOrder(pm, limitPx, cap);
                }
                if (cap <= 0) continue;
                avail += cap;
                if (avail >= qty) return true;
            }
            const opp = side === 'buy' ? this.asks : this.bids;
            for (let i = 0; i < opp.length; i++) {
                const rest = opp[i];
                if (rest.remaining <= 0) continue;
                if (type === 'LIMIT' && !this._doesCross(side, limitTicks, rest)) break;
                if (ownerId && rest.ownerId === ownerId) continue; // STP 会撤掉自己的挂单，不可计入可成交量
                avail += rest.remaining;
                if (avail >= qty) return true;
            }
            return avail >= qty;
        }

        _executeMatchedTrade(makerOrder, takerOrder, fillQty, realTs) {
            const execPrice = makerOrder.price; // 严格按 Maker (挂单方) 价格成交
            const execTicks = makerOrder.priceTicks;
            const takerSide = takerOrder.side;

            makerOrder.remaining -= fillQty;
            makerOrder.filledQty = (makerOrder.filledQty || 0) + fillQty;
            makerOrder.filledNotional = (makerOrder.filledNotional || 0) + execPrice * fillQty;
            makerOrder.status = makerOrder.remaining <= 0 ? 'FILLED' : 'PARTIALLY_FILLED';

            takerOrder.remaining -= fillQty;
            takerOrder.filledQty = (takerOrder.filledQty || 0) + fillQty;
            takerOrder.filledNotional = (takerOrder.filledNotional || 0) + execPrice * fillQty;

            const buyOrder = takerSide === 'buy' ? takerOrder : makerOrder;
            const sellOrder = takerSide === 'sell' ? takerOrder : makerOrder;

            let oiDelta = 0;
            let positionActionTag = '';
            if (this.isFutures) {
                const bOpen = buyOrder.positionAction !== 'close';
                const sOpen = sellOrder.positionAction !== 'close';
                if (bOpen && sOpen) {
                    oiDelta = fillQty;
                    positionActionTag = '双开';
                } else if (!bOpen && !sOpen) {
                    oiDelta = -fillQty;
                    positionActionTag = '双平';
                } else if (bOpen && !sOpen) {
                    oiDelta = 0;
                    positionActionTag = '多换';
                } else {
                    oiDelta = 0;
                    positionActionTag = '空换';
                }
            }

            const trade = {
                tradeId: `${this.key}#T${this.tradeSeq++}`,
                seq: this.tradeSeq - 1,
                key: this.key,
                price: execPrice,
                priceTicks: execTicks,
                qty: fillQty,
                side: takerSide,
                takerSide,
                makerOrderId: makerOrder.orderId,
                takerOrderId: takerOrder.orderId,
                makerOwnerId: makerOrder.ownerId,
                takerOwnerId: takerOrder.ownerId,
                buyAgent: buyOrder.ownerId,
                sellAgent: sellOrder.ownerId,
                makerOrder,
                takerOrder,
                buyOrder,
                sellOrder,
                ts: realTs || Date.now(),
                isFutures: this.isFutures,
                oiDelta,
                positionActionTag
            };

            this.lastTradePrice = execPrice;
            this.lastTradeQty = fillQty;
            this.lastTradeTs = trade.ts;
            this.dayVolume += fillQty;
            this.dayTurnover += execPrice * fillQty;
            this.dayHigh = this.dayHigh == null ? execPrice : Math.max(this.dayHigh, execPrice);
            this.dayLow = this.dayLow == null ? execPrice : Math.min(this.dayLow, execPrice);
            this.trades.push(trade);
            if (this.trades.length > 100) this.trades.shift();

            if (typeof this.onTrade === 'function') {
                this.onTrade(trade, this);
            }
            return trade;
        }

        _matchLimitAgainstPendingMarkets(limitOrder, fills, stpCanceled, realTs) {
            if (!this.pendingMarketOrders.length || limitOrder.remaining <= 0) return;
            let i = 0;
            while (i < this.pendingMarketOrders.length && limitOrder.remaining > 0) {
                const pm = this.pendingMarketOrders[i];
                if (!pm || pm.remaining <= 0) {
                    this.pendingMarketOrders.splice(i, 1);
                    continue;
                }
                if (pm.side === limitOrder.side) {
                    i++;
                    continue;
                }
                if (limitOrder.ownerId && pm.ownerId === limitOrder.ownerId) {
                    // 严禁用户通过自身挂单触发 STP 撤销自己的强平单
                    if (pm.isLiquidation) {
                        i++;
                        continue;
                    }
                    this.pendingMarketOrders.splice(i, 1);
                    const canceledQty = pm.remaining;
                    pm.remaining = 0;
                    pm.status = 'CANCELED_STP';
                    stpCanceled.push({ order: pm, canceledQty });
                    if (typeof this.onOrderCanceled === 'function') {
                        this.onOrderCanceled(pm, 'STP', canceledQty);
                    }
                    continue;
                }
                let fillQty = Math.min(limitOrder.remaining, pm.remaining);
                if (typeof this.canMatchMarketOrder === 'function') {
                    fillQty = Math.min(fillQty, this.canMatchMarketOrder(pm, limitOrder.price, fillQty));
                }
                if (fillQty <= 0) {
                    i++;
                    continue;
                }
                const trade = this._executeMatchedTrade(limitOrder, pm, fillQty, realTs);
                fills.push(trade);
                if (pm.remaining <= 0) {
                    pm.status = 'FILLED';
                    this.pendingMarketOrders.splice(i, 1);
                } else {
                    pm.status = 'PARTIALLY_FILLED';
                    i++;
                }
            }
        }

        repegOppOrders(onlySide = null) {
            return this.repegOpp1Orders(onlySide);
        }

        repegOpp1Orders(onlySide = null) {
            if (this._inRepeg) return [];
            this._inRepeg = true;
            const allFills = [];
            try {
                const candidates = [];
                if (onlySide !== 'sell') {
                    for (let i = 0; i < this.bids.length; i++) {
                        const o = this.bids[i];
                        if (this._isPeggedOrder(o)) candidates.push(o);
                    }
                }
                if (onlySide !== 'buy') {
                    for (let i = 0; i < this.asks.length; i++) {
                        const o = this.asks[i];
                        if (this._isPeggedOrder(o)) candidates.push(o);
                    }
                }
                if (!candidates.length) return allFills;

                // 强平单优先追价，同级按 FIFO
                candidates.sort((a, b) => {
                    const al = a.isLiquidation ? 1 : 0;
                    const bl = b.isLiquidation ? 1 : 0;
                    if (al !== bl) return bl - al;
                    return a.seq - b.seq;
                });

                for (let c = 0; c < candidates.length; c++) {
                    const ord = candidates[c];
                    if (!ord || ord.remaining <= 0) continue;
                    const mySide = ord.side === 'buy' ? this.bids : this.asks;
                    const oppSide = ord.side === 'buy' ? this.asks : this.bids;

                    // 找市场距离最远的对手挂单（忽略零余量及同账户挂单）
                    let oppFar = null;
                    for (let j = oppSide.length - 1; j >= 0; j--) {
                        const x = oppSide[j];
                        if (!x || x.remaining <= 0) continue;
                        if (ord.ownerId && x.ownerId === ord.ownerId) continue;
                        oppFar = x;
                        break;
                    }
                    if (!oppFar) continue;

                    let targetTicks = oppFar.priceTicks;
                    if (this.limitDownTicks != null && targetTicks < this.limitDownTicks) targetTicks = this.limitDownTicks;
                    if (this.limitUpTicks != null && targetTicks > this.limitUpTicks) targetTicks = this.limitUpTicks;
                    targetTicks = Math.max(1, targetTicks);

                    const myIdx = mySide.indexOf(ord);
                    if (myIdx < 0) continue;
                    mySide.splice(myIdx, 1);

                    if (targetTicks !== ord.priceTicks) {
                        ord.priceTicks = targetTicks;
                        ord.price = fromTicks(targetTicks);
                        ord.seq = this.seq++;
                    }

                    // 持续吃掉所有价格穿过 targetTicks 的对手挂单直至成交完毕或盘口吃尽
                    while (ord.remaining > 0 && oppSide.length > 0) {
                        const top = oppSide[0];
                        if (!top || top.remaining <= 0) {
                            oppSide.shift();
                            continue;
                        }
                        if (!this._doesCross(ord.side, targetTicks, top)) break;
                        if (ord.ownerId && top.ownerId === ord.ownerId) {
                            if (top.isLiquidation) break;
                            oppSide.shift();
                            const canceledQty = top.remaining;
                            top.remaining = 0;
                            top.status = 'CANCELED_STP';
                            if (typeof this.onOrderCanceled === 'function') {
                                this.onOrderCanceled(top, 'STP', canceledQty);
                            }
                            continue;
                        }
                        let fillQty = Math.min(ord.remaining, top.remaining);
                        if (!ord.isLiquidation && typeof this.canMatchMarketOrder === 'function') {
                            fillQty = Math.min(fillQty, this.canMatchMarketOrder(ord, top.price, fillQty));
                            if (fillQty <= 0) break;
                        }
                        const trade = this._executeMatchedTrade(top, ord, fillQty, Date.now());
                        allFills.push(trade);
                        if (top.remaining <= 0) oppSide.shift();
                    }

                    if (ord.remaining <= 0) {
                        ord.status = 'FILLED';
                    } else {
                        ord.status = ord.filledQty > 0 ? 'PARTIALLY_FILLED' : 'OPEN';
                        this._insertResting(ord);
                    }
                }
            } finally {
                this._inRepeg = false;
            }
            if (allFills.length > 0) {
                this.evaluateStops('last');
            }
            return allFills;
        }

        sweepPendingMarketOrders() {
            const allFills = [];
            if (this.pendingMarketOrders.length) {
                let i = 0;
                while (i < this.pendingMarketOrders.length) {
                    const pm = this.pendingMarketOrders[i];
                    if (!pm || pm.remaining <= 0) {
                        this.pendingMarketOrders.splice(i, 1);
                        continue;
                    }
                    const opp = pm.side === 'buy' ? this.asks : this.bids;
                    while (pm.remaining > 0 && opp.length > 0) {
                        const top = opp[0];
                        if (top.remaining <= 0) {
                            opp.shift();
                            continue;
                        }
                        if (pm.ownerId && top.ownerId === pm.ownerId) {
                            if (top.isLiquidation) break;
                            opp.shift();
                            const canceledQty = top.remaining;
                            top.remaining = 0;
                            top.status = 'CANCELED_STP';
                            if (typeof this.onOrderCanceled === 'function') {
                                this.onOrderCanceled(top, 'STP', canceledQty);
                            }
                            continue;
                        }
                        let fillQty = Math.min(pm.remaining, top.remaining);
                        if (typeof this.canMatchMarketOrder === 'function') {
                            fillQty = Math.min(fillQty, this.canMatchMarketOrder(pm, top.price, fillQty));
                        }
                        if (fillQty <= 0) break;
                        const trade = this._executeMatchedTrade(top, pm, fillQty, Date.now());
                        allFills.push(trade);
                        if (top.remaining <= 0) opp.shift();
                    }
                    if (pm.remaining <= 0) {
                        pm.status = 'FILLED';
                        this.pendingMarketOrders.splice(i, 1);
                    } else {
                        if (pm.filledQty > 0) pm.status = 'PARTIALLY_FILLED';
                        i++;
                    }
                }
                if (allFills.length > 0) {
                    this.evaluateStops('last');
                }
            }
            const repegFills = this.repegOpp1Orders();
            if (repegFills.length > 0) allFills.push(...repegFills);
            return allFills;
        }

        /**
         * 非破坏性订单撮合模拟（准确反映真实深度、STP 排除自挂单、涨停限制与 FOK/Post-Only 校验）
         */
        simulateOrder(side, qty, opts = {}) {
            const type = String(opts.type || 'MARKET').toUpperCase();
            const tif = type === 'MARKET'
                ? (opts.tif ? String(opts.tif).toUpperCase() : 'GTC')
                : String(opts.tif || 'GTC').toUpperCase();
            const ownerId = opts.ownerId || null;
            const targetQty = Math.floor(Number(qty) || 0);
            if (targetQty <= 0) {
                return { filled: 0, unfilled: 0, avgPrice: 0, cost: 0, slippagePct: 0, levelsUsed: 0, wouldRejectLimit: false, wouldRejectFOK: false, wouldRejectPostOnly: false, reason: '无效数量' };
            }

            let limitTicks = null;
            if (type === 'LIMIT') {
                limitTicks = toTicks(opts.limitPrice);
                if (limitTicks <= 0) {
                    return { filled: 0, unfilled: targetQty, avgPrice: 0, cost: 0, slippagePct: 0, levelsUsed: 0, wouldRejectLimit: true, wouldRejectFOK: false, wouldRejectPostOnly: false, reason: '无效限价' };
                }
                if (!this.isPriceInLimits(limitTicks)) {
                    return {
                        filled: 0, unfilled: targetQty, avgPrice: 0, cost: 0, slippagePct: 0, levelsUsed: 0,
                        wouldRejectLimit: true, wouldRejectFOK: false, wouldRejectPostOnly: false,
                        reason: this._formatLimitReason(fromTicks(limitTicks))
                    };
                }
            }

            const opp = side === 'buy' ? this.asks : this.bids;
            const bestOpp = side === 'buy' ? this.bestAskOrder() : this.bestBidOrder();
            const pendingHit = type === 'LIMIT' ? this._hasMatchingPendingMarket(side, ownerId, fromTicks(limitTicks)) : null;

            if (type === 'LIMIT' && tif === 'POST_ONLY' && (pendingHit || (bestOpp && this._doesCross(side, limitTicks, bestOpp)))) {
                return {
                    filled: 0, unfilled: targetQty, avgPrice: fromTicks(limitTicks), cost: 0, slippagePct: 0, levelsUsed: 0,
                    wouldRejectLimit: false, wouldRejectFOK: false, wouldRejectPostOnly: true,
                    reason: pendingHit
                        ? '只做 Maker 单会立即与待成交市价单成交，将被交易所拒绝'
                        : `只做 Maker 单会立即吃单（最优对手价 ¥${bestOpp.price.toFixed(2)}），将被交易所拒绝`
                };
            }

            if (type === 'LIMIT' && tif === 'FOK' && !this._canFillAll(side, targetQty, 'LIMIT', limitTicks, ownerId)) {
                return {
                    filled: 0, unfilled: targetQty, avgPrice: fromTicks(limitTicks), cost: 0, slippagePct: 0, levelsUsed: 0,
                    wouldRejectLimit: false, wouldRejectFOK: true, wouldRejectPostOnly: false,
                    reason: '盘口可立即成交深度不足，FOK 单将被整笔撤回'
                };
            }

            const refPx = bestOpp ? bestOpp.price : (type === 'LIMIT' ? fromTicks(limitTicks) : (this.lastTradePrice || 0));
            let rem = targetQty;
            let filled = 0;
            let cost = 0;
            const touchedTicks = new Set();
            let skippedSelf = 0;

            for (let i = 0; i < opp.length && rem > 0; i++) {
                const rest = opp[i];
                if (rest.remaining <= 0) continue;
                if (type === 'LIMIT' && !this._doesCross(side, limitTicks, rest)) break;
                if (ownerId && rest.ownerId === ownerId) {
                    skippedSelf += rest.remaining;
                    continue;
                }
                const take = Math.min(rem, rest.remaining);
                filled += take;
                cost += take * rest.price;
                rem -= take;
                touchedTicks.add(rest.priceTicks);
            }

            const avgPrice = filled > 0 ? cost / filled : (type === 'LIMIT' ? fromTicks(limitTicks) : refPx);
            const slippagePct = refPx > 0 && filled > 0 ? (Math.abs(avgPrice - refPx) / refPx) * 100 : 0;

            return {
                filled,
                unfilled: rem,
                avgPrice: filled > 0 ? +(avgPrice.toFixed(4)) : round2(avgPrice),
                cost,
                refPrice: refPx,
                slippagePct,
                levelsUsed: touchedTicks.size,
                skippedSelf,
                wouldRejectLimit: false,
                wouldRejectFOK: false,
                wouldRejectPostOnly: false,
                isLimitUpLocked: this.isLimitUpLocked(),
                isLimitDownLocked: this.isLimitDownLocked(),
                reason: filled === 0
                    ? (tif === 'IOC' ? '当前盘口无可成交对手单' : '当前无对手单，提交后将持续吃单直至全部成交')
                    : (rem > 0 ? `深度有限，即时成交 ${filled}，余 ${rem}${tif === 'IOC' ? ' 将撤单' : ' 将持续吃单'}` : '预计全部成交')
            };
        }

        /**
         * 核心真实撮合入口：所有玩家与多智能体统一走此接口
         */
        submitOrder(rawOrder) {
            const side = rawOrder.side === 'sell' ? 'sell' : 'buy';
            const type = String(rawOrder.type || 'LIMIT').toUpperCase();
            const tif = type === 'MARKET'
                ? (rawOrder.tif ? String(rawOrder.tif).toUpperCase() : 'GTC')
                : String(rawOrder.tif || 'GTC').toUpperCase();
            const isOpp1Peg = (type === 'MARKET' && tif !== 'IOC') || !!rawOrder.isLiquidation;
            const effType = isOpp1Peg ? 'LIMIT' : type;
            const effTif = isOpp1Peg ? 'GTC' : tif;
            const qty = Math.floor(Number(rawOrder.qty != null ? rawOrder.qty : rawOrder.quantity) || 0);
            const ownerId = rawOrder.ownerId || rawOrder.agentId || 'ANON';
            const ts = rawOrder.ts != null ? rawOrder.ts : Date.now();
            const seq = rawOrder.seq != null ? rawOrder.seq : this.seq++;
            if (seq >= this.seq) this.seq = seq + 1;

            if (qty <= 0) {
                return { ok: false, status: 'REJECTED_INVALID_QTY', reason: '委托数量必须大于 0', filled: 0, remaining: 0, fills: [], stpCanceled: [] };
            }

            let priceTicks = null;
            let price = null;
            if (isOpp1Peg) {
                priceTicks = this._resolveOpp1Ticks(side, ownerId, !!rawOrder.isLiquidation);
                price = fromTicks(priceTicks);
            } else if (effType === 'LIMIT') {
                priceTicks = toTicks(rawOrder.price);
                if (priceTicks <= 0) {
                    return { ok: false, status: 'REJECTED_INVALID_PRICE', reason: '委托价格必须大于 0', filled: 0, remaining: qty, fills: [], stpCanceled: [] };
                }
                if (!rawOrder.bypassPriceLimit && !this.isPriceInLimits(priceTicks)) {
                    return {
                        ok: false,
                        status: 'REJECTED_PRICE_LIMIT',
                        reason: this._formatLimitReason(fromTicks(priceTicks)),
                        filled: 0,
                        remaining: qty,
                        fills: [],
                        stpCanceled: []
                    };
                }
                price = fromTicks(priceTicks);
            }

            // POST_ONLY：若立即触及对手最优价或待成交市价单，原子拒单，绝不吃单也不触发 STP
            if (!isOpp1Peg && effType === 'LIMIT' && effTif === 'POST_ONLY') {
                const pendingHit = this._hasMatchingPendingMarket(side, ownerId, price);
                const bestOpp = side === 'buy' ? this.bestAskOrder() : this.bestBidOrder();
                if (pendingHit || (bestOpp && this._doesCross(side, priceTicks, bestOpp))) {
                    return {
                        ok: false,
                        status: 'REJECTED_POST_ONLY',
                        reason: pendingHit
                            ? '只做 Maker (Post-Only) 拒单：委托会立即与排队中的市价/强平单成交'
                            : `只做 Maker (Post-Only) 拒单：委托价会与最优对手价 ¥${bestOpp.price.toFixed(2)} 立即成交`,
                        filled: 0,
                        remaining: qty,
                        fills: [],
                        stpCanceled: []
                    };
                }
            }

            // FOK：原子预检是否可全额成交（排除自身挂单），不足则零变更直接撤单
            if (!isOpp1Peg && effType === 'LIMIT' && effTif === 'FOK') {
                if (!this._canFillAll(side, qty, 'LIMIT', priceTicks, ownerId)) {
                    return {
                        ok: false,
                        status: 'REJECTED_FOK',
                        reason: 'FOK (全部成交或撤单) 拒单：当前对手盘可立即成交深度不足',
                        filled: 0,
                        remaining: qty,
                        fills: [],
                        stpCanceled: []
                    };
                }
            }

            const order = {
                ...rawOrder,
                orderId: rawOrder.orderId || `${this.isFutures ? 'F' : 'S'}${seq}`,
                seq,
                ownerId,
                agentId: rawOrder.agentId || ownerId,
                side,
                type: effType,
                originalType: type === 'MARKET' ? 'MARKET' : (rawOrder.originalType || type),
                pegMode: isOpp1Peg ? 'OPP_FAR' : (rawOrder.pegMode || null),
                tif: effTif,
                price: effType === 'MARKET' ? null : price,
                priceTicks: effType === 'MARKET' ? null : priceTicks,
                quantity: qty,
                remaining: qty,
                filledQty: 0,
                filledNotional: 0,
                positionAction: rawOrder.positionAction || 'open', // 'open' | 'close'（期货精确 OI 用）
                isLiquidation: !!rawOrder.isLiquidation,
                ts,
                status: 'NEW',
                isFutures: this.isFutures,
                isPlayer: !!rawOrder.isPlayer || ownerId === 'PLAYER',
                isMM: !!rawOrder.isMM
            };

            const opp = side === 'buy' ? this.asks : this.bids;
            const fills = [];
            const stpCanceled = [];
            const realTs = rawOrder.realTs || Date.now();

            // 兼容旧版 pendingMarketOrders 排队撮合
            if (effType === 'LIMIT' && this.pendingMarketOrders.length > 0) {
                this._matchLimitAgainstPendingMarkets(order, fills, stpCanceled, realTs);
            }

            // 主撮合循环：OPP_1 单仅在对手价1成交，普通限价单按价格-时间优先撮合
            while (order.remaining > 0 && opp.length > 0) {
                const top = opp[0];
                if (top.remaining <= 0) {
                    opp.shift();
                    continue;
                }
                if (effType === 'LIMIT' && !this._doesCross(side, priceTicks, top)) {
                    break;
                }

                // 自成交防范 (STP - Cancel Resting)：严禁撤销自身强平单
                if (ownerId && top.ownerId === ownerId) {
                    if (top.isLiquidation) break;
                    opp.shift();
                    const canceledQty = top.remaining;
                    top.remaining = 0;
                    top.status = 'CANCELED_STP';
                    stpCanceled.push({ order: top, canceledQty });
                    if (typeof this.onOrderCanceled === 'function') {
                        this.onOrderCanceled(top, 'STP', canceledQty);
                    }
                    continue;
                }

                let fillQty = Math.min(order.remaining, top.remaining);
                if ((type === 'MARKET' || isOpp1Peg) && !order.isLiquidation && typeof this.canMatchMarketOrder === 'function') {
                    fillQty = Math.min(fillQty, this.canMatchMarketOrder(order, top.price, fillQty));
                    if (fillQty <= 0) break;
                }

                const trade = this._executeMatchedTrade(top, order, fillQty, realTs);
                if (top.remaining <= 0) {
                    opp.shift();
                }
                fills.push(trade);
            }

            // 处理未成交余量
            if (order.remaining <= 0) {
                order.status = 'FILLED';
            } else if (effTif === 'IOC') {
                order.status = order.filledQty > 0 ? 'PARTIALLY_FILLED' : 'EXPIRED';
                const expiredQty = order.remaining;
                if (typeof this.onOrderCanceled === 'function' && expiredQty > 0) {
                    this.onOrderCanceled(order, type === 'MARKET' ? 'MARKET_UNFILLED' : 'IOC_EXPIRED', expiredQty);
                }
            } else {
                // GTC / POST_ONLY / OPP_1 均直接以真实限价挂单入簿展示
                const sideArr = side === 'buy' ? this.bids : this.asks;
                const sideWasEmpty = sideArr.length === 0;
                order.status = order.filledQty > 0 ? 'PARTIALLY_FILLED' : 'OPEN';
                this._insertResting(order);
                if (typeof this.onOrderRested === 'function' && !rawOrder._fromStop) {
                    this.onOrderRested(order);
                }
                // 当原本为空的一侧迎来新普通限价单时，立即唤醒对侧 OPP_1 追价挂单
                if (!isOpp1Peg && !this._inRepeg) {
                    const oppSideName = side === 'buy' ? 'sell' : 'buy';
                    if (this.hasOpp1Orders(oppSideName)) {
                        const wakeFills = this.repegOpp1Orders(oppSideName);
                        if (wakeFills.length) fills.push(...wakeFills);
                    }
                }
            }

            // 若有成交，立即评估依赖最新成交价 (last) 的条件单
            if (fills.length > 0 && !rawOrder._fromStop) {
                this.evaluateStops('last');
            }

            const avgPrice = order.filledQty > 0 ? +(order.filledNotional / order.filledQty).toFixed(4) : 0;
            const oppPxText = order.price != null ? `¥${order.price.toFixed(2)}` : '';
            return {
                ok: order.filledQty > 0 || order.status === 'OPEN',
                order,
                orderId: order.orderId,
                status: order.status,
                filled: order.filledQty,
                remaining: order.remaining,
                avgPrice,
                cost: order.filledNotional,
                fills,
                stpCanceled,
                reason:
                    order.status === 'FILLED' ? '全部成交' :
                    order.status === 'OPEN' && isOpp1Peg ? `已按市场最远对手价限价 ${oppPxText} 挂单排队，随盘口自动追价直至全部成交` :
                    order.status === 'OPEN' ? '已挂入盘口等待撮合' :
                    order.status === 'PARTIALLY_FILLED' && effTif === 'IOC' ? `部分成交 ${order.filledQty}，其余 ${order.remaining} 已按 IOC 撤单` :
                    order.status === 'PARTIALLY_FILLED' && isOpp1Peg ? `部分成交 ${order.filledQty}，余 ${order.remaining} 按市场最远对手价限价 ${oppPxText} 挂单追价` :
                    order.status === 'PARTIALLY_FILLED' ? `部分成交 ${order.filledQty}，余 ${order.remaining} 继续排队` :
                    '当前盘口无对手单，已撤回'
            };
        }

        /**
         * 挂入条件止损/止盈单（支持 STOP_MARKET 与 STOP_LIMIT）
         */
        placeStopOrder(rawStop) {
            const side = rawStop.side === 'sell' ? 'sell' : 'buy';
            const orderType = String(rawStop.type || 'STOP_MARKET').toUpperCase();
            const triggerPrice = round2(rawStop.triggerPrice);
            const triggerDirection = rawStop.triggerDirection === 'lte' ? 'lte' : 'gte';
            const triggerSource = rawStop.triggerSource === 'mark' ? 'mark' : 'last';
            const limitPrice = orderType === 'STOP_LIMIT' ? round2(rawStop.limitPrice) : null;
            const qty = Math.floor(Number(rawStop.qty != null ? rawStop.qty : rawStop.quantity) || 0);

            if (qty <= 0 || triggerPrice <= 0) {
                return { ok: false, reason: '条件单触发价与数量必须大于 0' };
            }
            if (orderType === 'STOP_LIMIT' && (!limitPrice || limitPrice <= 0)) {
                return { ok: false, reason: '止损限价单必须指定有效的委托限价' };
            }

            const stopOrder = {
                ...rawStop,
                orderId: rawStop.orderId || `${this.isFutures ? 'FST' : 'SST'}${this.stopSeq++}`,
                ownerId: rawStop.ownerId || 'PLAYER',
                side,
                type: orderType,
                tif: orderType === 'STOP_MARKET' ? (rawStop.tif || 'GTC') : (rawStop.tif || 'GTC'),
                triggerPrice,
                triggerPriceTicks: toTicks(triggerPrice),
                triggerDirection,
                triggerSource,
                limitPrice,
                quantity: qty,
                remaining: qty,
                status: 'WATCHING',
                ts: rawStop.ts != null ? rawStop.ts : Date.now(),
                isFutures: this.isFutures,
                isPlayer: !!rawStop.isPlayer || rawStop.ownerId === 'PLAYER'
            };
            this.stopOrders.push(stopOrder);
            return { ok: true, stopOrder, orderId: stopOrder.orderId };
        }

        cancelStopOrder(orderId, reason = 'USER') {
            const idx = this.stopOrders.findIndex(o => o.orderId === orderId);
            if (idx < 0) return null;
            const [target] = this.stopOrders.splice(idx, 1);
            target.status = 'CANCELED';
            if (typeof this.onOrderCanceled === 'function') {
                this.onOrderCanceled(target, reason, target.remaining);
            }
            return target;
        }

        updateMarkPrice(markPrice, indexPrice = null) {
            if (indexPrice != null && indexPrice > 0) this.indexPrice = round2(indexPrice);
            if (markPrice != null && markPrice > 0) {
                let mp = toTicks(markPrice);
                if (this.limitDownTicks != null) mp = Math.max(this.limitDownTicks, mp);
                if (this.limitUpTicks != null) mp = Math.min(this.limitUpTicks, mp);
                this.markPrice = fromTicks(Math.max(1, mp));
                this.evaluateStops('mark');
            }
        }

        evaluateStops(source = 'last') {
            if (!this.stopOrders.length) return [];
            const refPx = source === 'mark' ? (this.markPrice || this.lastTradePrice) : this.lastTradePrice;
            if (refPx == null) return [];
            const refTicks = toTicks(refPx);

            const triggered = [];
            const keep = [];
            for (let i = 0; i < this.stopOrders.length; i++) {
                const st = this.stopOrders[i];
                if (st.triggerSource !== source) {
                    keep.push(st);
                    continue;
                }
                const hit = st.triggerDirection === 'gte'
                    ? refTicks >= st.triggerPriceTicks
                    : refTicks <= st.triggerPriceTicks;
                if (hit) triggered.push(st);
                else keep.push(st);
            }
            if (!triggered.length) return [];
            this.stopOrders = keep;

            const results = [];
            triggered.forEach(st => {
                st.status = 'TRIGGERED';
                st.triggeredAtPrice = refPx;
                if (typeof this.onStopTriggered === 'function') {
                    this.onStopTriggered(st, refPx, this);
                }
                const childOrder = {
                    orderId: st.orderId + '_E',
                    parentStopId: st.orderId,
                    ownerId: st.ownerId,
                    agentId: st.ownerId,
                    productId: st.productId,
                    marketId: st.marketId,
                    side: st.side,
                    type: st.type === 'STOP_LIMIT' ? 'LIMIT' : 'MARKET',
                    tif: st.type === 'STOP_LIMIT' ? (st.tif || 'GTC') : (st.tif || 'GTC'),
                    price: st.type === 'STOP_LIMIT' ? st.limitPrice : undefined,
                    qty: st.quantity,
                    frozenCash: st.frozenCash || 0,
                    remainingFrozenCash: st.remainingFrozenCash != null ? st.remainingFrozenCash : (st.frozenCash || 0),
                    reservedStockQty: st.reservedStockQty || 0,
                    frozenMargin: st.frozenMargin || 0,
                    marginRate: st.marginRate,
                    marginMode: st.marginMode,
                    deliveryDays: st.deliveryDays,
                    positionAction: st.positionAction || 'open',
                    targetPositionId: st.targetPositionId || null,
                    isPlayer: st.isPlayer,
                    _fromStop: true
                };
                const childRes = this.submitOrder(childOrder);
                if (childRes.order && childRes.order.remaining > 0 && (childRes.status === 'OPEN' || childRes.status === 'PARTIALLY_FILLED') && childRes.order.tif !== 'IOC') {
                    if (typeof this.onOrderRested === 'function') this.onOrderRested(childRes.order);
                }
                results.push(childRes);
            });
            return results;
        }

        cancelOrder(orderId, reason = 'USER') {
            for (const sideArr of [this.bids, this.asks, this.pendingMarketOrders]) {
                const idx = sideArr.findIndex(o => o.orderId === orderId);
                if (idx >= 0) {
                    const order = sideArr[idx];
                    // 强平单严禁手动或常规撤单，必须持续吃单直至全部平仓
                    if (order.isLiquidation && (reason === 'USER' || reason === 'LIQ_CANCEL' || reason === 'QUOTE_REFRESH')) {
                        return null;
                    }
                    sideArr.splice(idx, 1);
                    const canceledQty = order.remaining;
                    order.remaining = 0;
                    order.status = 'CANCELED';
                    if (typeof this.onOrderCanceled === 'function' && canceledQty > 0) {
                        this.onOrderCanceled(order, reason, canceledQty);
                    }
                    return order;
                }
            }
            return null;
        }

        cancelByOwner(ownerId, side = null, predicate = null, reason = 'CANCEL') {
            const canceled = [];
            const lists = side === 'buy' ? [this.bids, this.pendingMarketOrders] : side === 'sell' ? [this.asks, this.pendingMarketOrders] : [this.bids, this.asks, this.pendingMarketOrders];
            lists.forEach(arr => {
                for (let i = arr.length - 1; i >= 0; i--) {
                    const o = arr[i];
                    if (side && arr === this.pendingMarketOrders && o.side !== side) continue;
                    if (o.ownerId === ownerId && (!predicate || predicate(o))) {
                        if (o.isLiquidation && (reason === 'USER' || reason === 'LIQ_CANCEL' || reason === 'QUOTE_REFRESH')) {
                            continue;
                        }
                        arr.splice(i, 1);
                        const rem = o.remaining;
                        o.remaining = 0;
                        o.status = 'CANCELED';
                        if (rem > 0) {
                            if (typeof this.onOrderCanceled === 'function') {
                                this.onOrderCanceled(o, reason, rem);
                            }
                            canceled.push(o);
                        }
                    }
                }
            });
            return canceled;
        }

        /**
         * 直接恢复存档中的挂单（按原始价格-时间顺序）
         */
        restoreOrder(saved) {
            const priceTicks = toTicks(saved.price);
            const qty = Math.floor(Number(saved.quantity) || 0);
            const rem = Math.floor(Number(saved.remaining) || 0);
            if (priceTicks <= 0 || rem <= 0) return null;
            const order = {
                ...saved,
                seq: this.seq++,
                priceTicks,
                price: fromTicks(priceTicks),
                quantity: qty || rem,
                remaining: rem,
                filledQty: Math.max(0, (qty || rem) - rem),
                ownerId: saved.ownerId || 'PLAYER',
                agentId: saved.agentId || 'PLAYER',
                pegMode: saved.pegMode || null,
                originalType: saved.originalType || saved.type || 'LIMIT',
                isLiquidation: !!saved.isLiquidation,
                isDeliveryLiquidation: !!saved.isDeliveryLiquidation,
                isCrossLiq: !!saved.isCrossLiq,
                feeRateOverride: saved.feeRateOverride != null ? saved.feeRateOverride : undefined,
                targetPositionId: saved.targetPositionId || null,
                status: rem < qty ? 'PARTIALLY_FILLED' : 'OPEN',
                isFutures: this.isFutures,
                isPlayer: true
            };
            this._insertResting(order);
            return order;
        }
    }

    // ==========================================
    // 2. 真实资产负债表市场参与者 (虚拟农场主 / 区域粮商 / 期货基金 / 散户)
    // - 严格资金与实物库存约束，零无限印钞、零凭空刷货
    // - 所有挂单先冻结真实资金/库存/保证金，撤单/成交原子结算
    // - 同样受强平线与破产规则制约，对手盘亏损与爆仓完全真实
    // ==========================================
    // ==========================================
    // 2. 240 位具名真实账户参与者生成器 (每区域 60 位 × 4 区域 = 240 位 · 12 类真实金融角色)
    //    - 12 农场主(48) + 5 区域粮商(20) + 5 期货基金(20) + 8 散户游资(32) + 10 市场套利者(40)
    //    - + 3 食品加工厂(12) + 3 合规做市商(12) + 3 高频量化(12) + 3 CTA趋势基金(12)
    //    - + 3 宏观对冲基金(12) + 3 投行大宗柜台(12) + 2 养老/指数基金(8) = 240 位真实资金/库存账户
    //    - 严格真实资金/实物库存/保证金/交割日约束，零无限印钞、零凭空刷货
    // ==========================================
    const REGION_TRADER_THEMES = {
        local: {
            farmers: ['绿野家庭农场', '金穗合作社', '田园老张农庄', '丰谷种植园', '春雨农社', '青山稻麦庄', '东坡果蔬园', '溪畔生态农场', '富民家庭农场', '稻花香农场', '老王杂粮庄', '乡里优品合作社'],
            merchants: ['本地汇通商行', '县城粮油直批', '南街农产品行', '兴村交割仓库', '同心仓储贸易'],
            funds: ['青原农投基金', '田埂量化CTA', '丰年套利一号', '本土产业对冲', '乡村期现私募'],
            retails: ['乡镇散户小李', '集市短线大刘', '农资店陈老板', '县城游资阿强', '村东养殖老吴', '回乡青年小赵', '个体粮贩王姐', '周末操盘老孙'],
            arbitrageurs: ['田野价差一号', '谷仓期现猎手', '青原跨市套利', '本土无风险搬砖', '东庄基差收敛', '溪畔闪电套利', '丰收折价买盘', '县城升水空头', '麦浪价差捕手', '农贸期现均衡'],
            processors: ['青原面粉加工厂', '乡镇粮油精炼厂', '乡丰食品加工厂'],
            market_makers: ['青原合规做市商', '田野流动性席位', '丰谷双边做市'],
            hfts: ['溪畔高频量化', '麦浪微秒脉冲', '青原算法撮合'],
            ctas: ['本土动量CTA', '农贸突破CTA', '青原顺势趋势'],
            hedge_funds: ['田园宏观对冲', '丰年多空策略', '青原事件驱动'],
            bank_desks: ['县域农信商品台', '乡商大宗交易部', '青原投行衍生台'],
            pensions: ['乡镇社保配置金', '青原农指数基金']
        },
        city: {
            farmers: ['丰登生态农园', '清泉种植大户', '沃土蔬果基地', '省郊千亩麦田', '绿源现代农庄', '晨光温室农场', '白杨庄园合作社', '禾润农业基地', '佳禾有机农场', '锦绣果蔬联盟', '新禾智慧农场', '云岭种植社'],
            merchants: ['省城大宗粮商', '中州交割库房', '华盛商超直采', '都会冷链贸易', '瑞丰粮油集团'],
            funds: ['中州量化CTA', '鼎盛期现套利', '银杏宏观农投', '星辰趋势基金', '金禾产业资本'],
            retails: ['城际游资阿杰', '期货老手老徐', '省城散户小周', '高频散户阿凯', '波段玩家林哥', '白领交易员小何', '私房菜老板娘', '退休股民老郑'],
            arbitrageurs: ['都会期现一号', '中州价差量化', '星河跨市搬砖', '商都贴水套利', '省城基差矩阵', '金鼎正向套利', '晨曦极速套利', '银谷双边挂单', '华中升水狙击', '丰泽价差工坊'],
            processors: ['中州粮油集团厂', '都会中央烘焙厂', '瑞丰精加工基地'],
            market_makers: ['中州合规做市商', '都会双边流动性', '鼎盛报价做市'],
            hfts: ['星辰高频量化', '中州闪电微结构', '银杏统计套利'],
            ctas: ['商都趋势CTA', '中州海龟CTA', '金鼎系统化趋势'],
            hedge_funds: ['都会宏观对冲', '银杏全天候策略', '中州基本面多空'],
            bank_desks: ['中州商行商品台', '省投行大宗柜台', '华盛衍生品做市台'],
            pensions: ['中州企业年金', '都会商品指数金']
        },
        port: {
            farmers: ['海风农场联盟', '滨海有机庄园', '港湾果蔬社', '潮汐农业合作社', '蓝海生态农园', '灯塔种植基地', '盐田高产农场', '南湾果木庄园', '晴空现代农场', '海韵杂粮庄', '帆影大户农社', '浪花蔬果园'],
            merchants: ['远洋粮油贸易', '商港保税交割仓', '海通进口商行', '港务集散冷库', '航运农产直供'],
            funds: ['沧澜宏观基金', '跨海期现套利', '蓝鲸量化CTA', '远东大宗对冲', '海潮价值农投'],
            retails: ['港口短线老周', '报关员小陈', '船务游资阿豪', '码头散户强哥', '海贸新手小敏', '外汇转期老马', '自由交易员阿乐', '港城大户老胡'],
            arbitrageurs: ['深港期现一号', '海风跨区搬砖', '远洋价差雷达', '潮涌贴水猎手', '保税交割套利', '蓝湾正向矩阵', '灯塔挂单套利', '港口基差平抑', '海鸥双向套利', '帆影极速价差'],
            processors: ['商港压榨精炼厂', '海风进口粮加工', '远洋食品冷链厂'],
            market_makers: ['深港合规做市商', '远洋双边报价台', '蓝湾流动性引擎'],
            hfts: ['海潮高频脉冲', '深港订单流HFT', '灯塔极速量化'],
            ctas: ['沧澜跨市CTA', '远洋波动率CTA', '港湾量化趋势'],
            hedge_funds: ['深港宏观对冲', '蓝鲸全球商品基金', '远东跨境多空'],
            bank_desks: ['港投行大宗柜台', '远洋银行商品部', '保税金融衍生台'],
            pensions: ['海港主权配置金', '远洋商品指数金']
        },
        factory: {
            farmers: ['兴农直供农场', '阳光麦田农庄', '百川原料合作社', '园郊高产农场', '金谷加工原料社', '厚土种植基地', '丰硕农业园', '恒丰订单农场', '源头果蔬庄园', '绿谷农场联社', '瑞穗现代农庄', '佳农生态基地'],
            merchants: ['园区供应链公司', '工业区交割总库', '康达食品原料行', '聚力冷链物流', '宏业大宗批发'],
            funds: ['北疆产业对冲', '加工套保基金', '链动期现一号', '方圆量化CTA', '深谷价值资本'],
            retails: ['园区交易员小林', '厂区采购老杨', '烘焙店主阿芳', '年轻短线小宋', '夜盘玩家老钱', '产业个体老蔡', '激进多头小武', '稳健套利老罗'],
            arbitrageurs: ['工业园套利一号', '原料期现捕手', '百川价差引擎', '宏业跨市套利', '厂区贴水买盘', '恒丰交割套利', '金谷升水空头', '链动极速搬砖', '阳光基差平衡', '聚力双向套利'],
            processors: ['北疆深加工总厂', '康达食品工业园', '宏业淀粉酿造厂'],
            market_makers: ['园区合规做市商', '百川双边报价台', '聚力流动性做市'],
            hfts: ['链动高频量化', '工业区微秒算法', '方圆订单流HFT'],
            ctas: ['北疆系统CTA', '园区动量CTA', '百川波段趋势'],
            hedge_funds: ['深谷宏观对冲', '北疆产业链多空', '方圆全策略基金'],
            bank_desks: ['园区银团商品台', '北疆投行大宗部', '宏业衍生品柜台'],
            pensions: ['工业区养老金', '北疆长线指数金']
        }
    };

    const TYPE_LABELS = {
        farmer: '农场主',
        merchant: '区域粮商',
        fund: '期货基金',
        retail: '散户游资',
        arbitrageur: '市场套利者',
        processor: '食品加工厂',
        market_maker: '合规做市商',
        hft: '高频量化机构',
        cta: 'CTA趋势基金',
        hedge_fund: '宏观对冲基金',
        bank_desk: '投行大宗柜台',
        pension: '养老/指数基金'
    };

    function buildRegionalRoster(marketId) {
        const theme = REGION_TRADER_THEMES[marketId] || REGION_TRADER_THEMES.local;
        const roster = [];
        const baseCap = INITIAL_AGENT_CAPITAL;
        // 12 位农场主
        theme.farmers.forEach((rawName, i) => {
            const name = rawName.replace('生态 farm', '生态农场');
            let plots, style;
            if (i < 4) { plots = 10 + i * 2; style = 'small_farm'; }
            else if (i < 9) { plots = 22 + (i - 4) * 5; style = 'coop_farm'; }
            else { plots = 50 + (i - 9) * 14; style = 'estate_farm'; }
            roster.push({ type: 'farmer', name, plots, cap: baseCap, canPlant: true, style, risk: 0.22, lev: [0.15, 0.28], reaction: 600 + i * 40 });
        });
        // 5 位区域粮商 / 交割仓库
        theme.merchants.forEach((name, i) => {
            roster.push({ type: 'merchant', name, plots: 0, cap: baseCap, style: i % 2 === 0 ? 'delivery_house' : 'wholesaler', risk: 0.30, lev: [0.12, 0.22], reaction: 300 + i * 35 });
        });
        // 5 位期货基金 / CTA / 期现套利机构
        const fundStyles = ['basis_arb', 'trend', 'value', 'hedger', 'basis_arb'];
        theme.funds.forEach((name, i) => {
            roster.push({ type: 'fund', name, plots: 0, cap: baseCap, style: fundStyles[i % fundStyles.length], risk: 0.40, lev: [0.08, 0.18], reaction: 340 + i * 35 });
        });
        // 8 位散户游资
        theme.retails.forEach((name, i) => {
            roster.push({ type: 'retail', name, plots: 0, cap: baseCap, style: i % 2 === 0 ? 'momentum_retail' : 'speculator', risk: 0.55, lev: [0.04, 0.10], reaction: 400 + i * 45 });
        });
        // 10 位专职市场套利者
        (theme.arbitrageurs || []).forEach((name, i) => {
            const style = i < 4 ? 'max_spread_arb' : (i < 8 ? 'limit_basis_arb' : 'cross_market_arb');
            roster.push({ type: 'arbitrageur', name, plots: 0, cap: baseCap, style, risk: 0.45, lev: [0.12, 0.22], reaction: 240 + i * 25 });
        });
        // 3 位食品加工厂
        (theme.processors || []).forEach((name, i) => {
            roster.push({ type: 'processor', name, plots: 0, cap: baseCap, style: 'industrial_buyer', risk: 0.32, lev: [0.14, 0.24], reaction: 380 + i * 40 });
        });
        // 3 位合规有限资金做市商（严格有限资金与库存）
        (theme.market_makers || []).forEach((name, i) => {
            roster.push({ type: 'market_maker', name, plots: 0, cap: baseCap, style: 'inventory_skew_mm', risk: 0.35, lev: [0.15, 0.25], reaction: 180 + i * 25 });
        });
        // 3 位高频量化机构
        (theme.hfts || []).forEach((name, i) => {
            roster.push({ type: 'hft', name, plots: 0, cap: baseCap, style: 'micro_imbalance', risk: 0.42, lev: [0.08, 0.16], reaction: 120 + i * 25 });
        });
        // 3 位 CTA 趋势基金
        (theme.ctas || []).forEach((name, i) => {
            roster.push({ type: 'cta', name, plots: 0, cap: baseCap, style: 'ema_breakout', risk: 0.45, lev: [0.08, 0.16], reaction: 290 + i * 35 });
        });
        // 3 位宏观对冲基金
        (theme.hedge_funds || []).forEach((name, i) => {
            roster.push({ type: 'hedge_fund', name, plots: 0, cap: baseCap, style: 'macro_fundamental', risk: 0.40, lev: [0.10, 0.20], reaction: 360 + i * 40 });
        });
        // 3 位投行大宗商品柜台
        (theme.bank_desks || []).forEach((name, i) => {
            roster.push({ type: 'bank_desk', name, plots: 0, cap: baseCap, style: 'dealer_ladder', risk: 0.28, lev: [0.16, 0.28], reaction: 260 + i * 30 });
        });
        // 2 位养老/指数基金
        (theme.pensions || []).forEach((name, i) => {
            roster.push({ type: 'pension', name, plots: 0, cap: baseCap, style: 'passive_value', risk: 0.22, lev: [0.22, 0.35], reaction: 520 + i * 60 });
        });
        return roster;
    }

    class MarketParticipant {
        constructor(id, type, name, capital, marketId, opts = {}) {
            this.agentId = id;
            this.type = type; // 'farmer' | 'merchant' | 'fund' | 'retail'
            this.style = opts.style || type;
            this.name = name;
            this.homeMarket = marketId;
            this.initialCapital = Math.max(0, round2(capital));
            this.cash = this.initialCapital;
            this.frozenCash = 0;
            this.inventory = {};        // { prodId: totalQty }
            this.frozenInventory = {};  // { prodId: lockedSellQty }
            this.avgCost = {};          // { prodId: weightedAvgUnitCost }
            this.futPositions = {};     // { prodId: { side, qty, lockedQty, entryPrice, margin, marginRate, maintRate, liqPrice, deliveryDay, deliveryDays } }
            this.realizedPnL = 0;
            this.liquidationCount = 0;
            this.deliveryCount = 0;
            this.defaultCount = 0;
            this.tradeCount = 0;
            this.status = 'ACTIVE';     // 'ACTIVE' | 'BANKRUPT'
            this.bankruptAt = null;
            this.canPlant = opts.canPlant !== undefined ? !!opts.canPlant : (type === 'farmer');
            this.farmPlots = opts.farmPlots != null ? Math.max(0, Math.floor(opts.farmPlots)) : (this.canPlant ? 20 : 0);
            if (this.canPlant && this.farmPlots <= 0) this.farmPlots = 12;
            this.specialtyCrops = opts.specialtyCrops || [];
            this.plots = this.farmPlots > 0
                ? Array.from({ length: this.farmPlots }, (_, idx) => ({
                    id: idx,
                    soilWater: 70 + Math.floor(Math.random() * 21),
                    soilFertility: 75 + Math.floor(Math.random() * 21),
                    weeds: 0,
                    pests: 0,
                    crop: null
                }))
                : [];
            this.seedPurchases = 0;
            this.seedsHarvested = 0;
            this.cropsDied = 0;
            this.plantedTotal = 0;
            this.harvestedTotal = 0;
            this.nextDecisionAt = 0;
            this.reactionMs = opts.reactionMs || (type === 'merchant' ? 350 : type === 'fund' ? 420 : type === 'retail' ? 480 : 680);
            this.isMarketMaker = false; // 严禁无限资金做市商
            this.riskAppetite = opts.riskAppetite || (type === 'retail' ? 0.55 : type === 'fund' ? 0.36 : type === 'merchant' ? 0.25 : 0.16);
            this.leverageRange = opts.leverageRange || (type === 'retail' ? [0.04, 0.10] : type === 'fund' ? [0.08, 0.18] : [0.12, 0.25]);
            this.specSubtype = opts.specSubtype || (type === 'arbitrageur' ? 'fundamental' : 'trend');
            this.newsDelayTicks = opts.newsDelayTicks || 800;
            this.estimationNoiseStd = opts.estimationNoiseStd || 0.04;
            this.sentiment = 0;
            this.perceivedYield = 1.0;
            this.lastSeenNewsId = 0;
            this.loanBalance = 0;
            this.roiHistory = [];
            this.lastEquity = this.initialCapital;
            this.specParams = opts.specParams || { fomoThreshold: 0.025, herdSusceptibility: 0.25, riskScale: 1.0 };
            this.lastAction = '初始化入场';
        }

        computeSharpe() {
            const arr = this.roiHistory;
            if (!arr || arr.length < 4) return 0;
            let sum = 0;
            for (let i = 0; i < arr.length; i++) sum += arr[i];
            const mean = sum / arr.length;
            let v = 0;
            for (let i = 0; i < arr.length; i++) {
                const d = arr[i] - mean;
                v += d * d;
            }
            const std = Math.sqrt(v / arr.length);
            if (std < 1e-6) return mean > 0 ? 1.0 : 0;
            return clamp((mean / std) * Math.sqrt(120), -10, 10);
        }

        availInventory(prodId) {
            return Math.max(0, (this.inventory[prodId] || 0) - (this.frozenInventory[prodId] || 0));
        }

        computeInventoryValue(getSpotPx) {
            let v = 0;
            Object.entries(this.inventory).forEach(([pid, qty]) => {
                if (qty <= 0) return;
                v += qty * (getSpotPx ? getSpotPx(pid, this.homeMarket) : (this.avgCost[pid] || 10));
            });
            return v;
        }

        computeFuturesEquity(getMarkPx) {
            let v = 0;
            Object.entries(this.futPositions).forEach(([pid, pos]) => {
                if (!pos || pos.qty <= 0) return;
                const mp = getMarkPx ? getMarkPx(pid) : pos.entryPrice;
                const pnl = (mp - pos.entryPrice) * pos.qty * (pos.side === 'long' ? 1 : -1);
                v += Math.max(0, pos.margin + pnl);
            });
            return v;
        }

        computeEquity(getSpotPx, getMarkPx) {
            return this.cash + this.frozenCash + this.computeInventoryValue(getSpotPx) + this.computeFuturesEquity(getMarkPx);
        }
    }

    function calcLiqPrice(entryPrice, side, marginRate, maintRate) {
        const diff = Math.max(0.01, marginRate - maintRate);
        if (side === 'long') return round2(Math.max(0.01, entryPrice * (1 - diff)));
        return round2(entryPrice * (1 + diff));
    }

    // ==========================================
    // 3. 120 人闭环真实经济 CLOB 交易生态 (含强制实物交割与期现套利收敛)
    // ==========================================
    class MultiAgentMarket {
        constructor(game) {
            this.game = game;
            this.agents = [];
            this.agentMap = new Map();
            // 预索引池，保障 160 人规模下 60fps 流畅调度
            this.agentsByMarket = {};
            this.activeFarmers = [];
            this.activeMerchants = [];
            this.activeFunds = [];
            this.activeRetail = [];
            this.activeArbitrageurs = [];
            this.activeProcessors = [];
            this.activeMarketMakers = [];
            this.activeHft = [];
            this.activeCta = [];
            this.activeHedgeFunds = [];
            this.activeBankDesks = [];
            this.activePensions = [];
            this.activeFutTraders = [];
            this.activeSpotLevels = 50;
            this.activeFutLevels = 50;

            this.spotBooks = {};
            this.futBooks = {};
            this.futuresState = {};
            this.playerOrders = [];
            this.playerFutOrders = [];
            this.regionEvents = {};
            this.tradeTape = [];
            this.liquidationFeed = [];
            this.tickKlines = {};
            this.emaShort = {};
            this.emaLong = {};
            this.totalAgentDeliveries = 0;
            this.totalAgentDefaults = 0;
            this.simTimeMs = 0;
            this._lastMerchantMs = 0;
            this._lastRiskMs = 0;
            this._bgSpotCursor = 0;
            this._bgFutCursor = 0;
            this._entrantSeq = 1;
            this.orderSeq = 1;
        }

        _bookKey(marketId, prodId) {
            return `${marketId}|${prodId}`;
        }

        _getToday() {
            return this.game?.state?.time?.totalDaysPassed || 1;
        }

        _rebuildIndexes() {
            this.agentsByMarket = {};
            this.activeFarmers = [];
            this.activeMerchants = [];
            this.activeFunds = [];
            this.activeRetail = [];
            this.activeArbitrageurs = [];
            this.activeProcessors = [];
            this.activeMarketMakers = [];
            this.activeHft = [];
            this.activeCta = [];
            this.activeHedgeFunds = [];
            this.activeBankDesks = [];
            this.activePensions = [];
            this.activeFutTraders = [];

            for (let i = 0; i < this.agents.length; i++) {
                const a = this.agents[i];
                if (a.status === 'BANKRUPT') continue;
                if (!this.agentsByMarket[a.homeMarket]) this.agentsByMarket[a.homeMarket] = [];
                this.agentsByMarket[a.homeMarket].push(a);
                if (a.type === 'farmer') this.activeFarmers.push(a);
                else if (a.type === 'merchant') { this.activeMerchants.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'fund') { this.activeFunds.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'arbitrageur') { this.activeArbitrageurs.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'processor') { this.activeProcessors.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'market_maker') { this.activeMarketMakers.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'hft') { this.activeHft.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'cta') { this.activeCta.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'hedge_fund') { this.activeHedgeFunds.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'bank_desk') { this.activeBankDesks.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'pension') { this.activePensions.push(a); this.activeFutTraders.push(a); }
                else { this.activeRetail.push(a); this.activeFutTraders.push(a); }
            }
        }

        getParticipantName(ownerId) {
            if (ownerId === 'PLAYER') return '玩家(我)';
            if (ownerId === 'LIQUIDATION_ENGINE') return '强平清算引擎';
            if (ownerId === 'STATE_RESERVE') return '国家粮食储备局';
            if (ownerId === 'EXTERNAL_TRADE') return '跨境进出口平价署';
            if (ownerId === 'INSURANCE_FUND') return '交易所风险准备金席位';
            const a = this.agentMap.get(ownerId);
            return a ? a.name : String(ownerId || '匿名账户');
        }

        getParticipantRoleLabel(ownerId) {
            if (ownerId === 'PLAYER') return '玩家农场主';
            if (ownerId === 'STATE_RESERVE') return '国储机构';
            if (ownerId === 'EXTERNAL_TRADE') return '进出口平价机构';
            if (ownerId === 'INSURANCE_FUND') return '清算风险准备金';
            if (ownerId === 'LIQUIDATION_ENGINE') return '强平引擎';
            const a = this.agentMap.get(ownerId);
            return a ? (TYPE_LABELS[a.type] || a.type) : '市场对手方';
        }

        bootstrap() {
            this.agents = [];
            this.agentMap = new Map();
            this.spotBooks = {};
            this.futBooks = {};
            this.futuresState = {};
            this.playerOrders = [];
            this.playerFutOrders = [];
            this.regionEvents = {};
            this.tradeTape = [];
            this.liquidationFeed = [];
            this.tickKlines = {};
            this.emaShort = {};
            this.emaLong = {};
            this.totalAgentDeliveries = 0;
            this.totalAgentDefaults = 0;
            this._entrantSeq = 1;
            this.orderSeq = 1;

            const seed = Number(this.game?.state?.meta?.worldSeed || 42);
            this._macroPrng = createSeededPrng(seed);
            const allFutIdsForInit = this.game.getAllFuturesProductIds();
            const intlRefPrices = {};
            const stateReserveStock = {};
            allFutIdsForInit.forEach(pid => {
                const base = this._getProdBaseCost(pid);
                intlRefPrices[pid] = round2(base * 1.18);
                stateReserveStock[pid] = 1200;
            });
            this.macroEnv = {
                rainfallIndex: 0.52,
                droughtIndex: 0.10,
                pestIndex: 0.05,
                trueYieldMultiplier: 1.0,
                macroNews: [],
                newsSeq: 0,
                intlRefPrices,
                stateReserveStock,
                totalImports: 0,
                totalExports: 0,
                dailyConsumption: 80,
                stockToUseDays: 60
            };
            this.macroMonetary = {
                treasuryCash: 20000000,
                reserveCash: 2000000,
                totalFeesCollected: 0,
                totalStorageFees: 0,
                totalInterestCollected: 0,
                totalTaxesCollected: 0,
                whaleExtractions: 0,
                totalWhaleExtractedCash: 0,
                marginBrakeTriggers: 0,
                stateReserveBuys: 0,
                stateReserveSells: 0,
                specSpawns: 0
            };

            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            const allSpotProducts = this.game.getAllMarketProductIds();
            const allFutProducts = this.game.getAllFuturesProductIds();
            const cropIds = typeof CROPS_CONFIG !== 'undefined' ? Object.keys(CROPS_CONFIG) : allSpotProducts.slice(0, 10);

            // 1. 初始化现货真实订单簿（仅保留 +10% 涨停，已取消跌停限制）
            markets.forEach(m => {
                const tRate = this._getTransportRate(m.id);
                allSpotProducts.forEach(pid => {
                    const key = this._bookKey(m.id, pid);
                    const stateMs = this.game.state?.markets?.[m.id];
                    const curPx = stateMs?.currentPrices?.[pid] || this.game.getRawMarketPrice(pid, m.id) || 15;
                    const prevClose = stateMs?.yesterdayPrices?.[pid] || curPx;
                    const book = new CLOBOrderBook(key, {
                        isFutures: false,
                        prevClose,
                        upperBandPct: null,
                        lowerBandPct: null,
                        onTrade: (t) => this._onSpotTrade(t),
                        onOrderCanceled: (o, reason, qty) => this._onSpotOrderCanceled(o, reason, qty),
                        onStopTriggered: (st, px) => this.game.onPlayerStopTriggered?.('spot', st, px),
                        onOrderRested: (o) => { if (o.ownerId === 'PLAYER' && !this.playerOrders.some(x => x.orderId === o.orderId)) this.playerOrders.push(o); },
                        canMatchMarketOrder: (pm, px, maxQty) => {
                            if (!pm || pm.isLiquidation || pm.ownerId === 'PLAYER' || pm.ownerId === 'STATE_RESERVE' || pm.ownerId === 'EXTERNAL_TRADE') return maxQty;
                            if (pm.side === 'sell') return maxQty;
                            const ag = this.agentMap.get(pm.ownerId);
                            if (!ag) return 0;
                            const unit = Math.max(0.05, px * (1 + tRate + EXCHANGE_FEES.spot.taker));
                            const budget = (pm.frozenCash || 0) + ag.cash;
                            return Math.min(maxQty, Math.floor(budget / unit));
                        }
                    });
                    book.lastTradePrice = round2(clamp(curPx, book.limitDown || 0.01, book.limitUp || 999999));
                    book.dayHigh = book.lastTradePrice;
                    book.dayLow = book.lastTradePrice;
                    this.spotBooks[key] = book;
                    this.emaShort[key] = book.lastTradePrice;
                    this.emaLong[key] = book.lastTradePrice;
                });
            });

            // 2. 初始化期货真实订单簿（Mark Price、精确 OI、无单日涨跌幅限制）
            allFutProducts.forEach(pid => {
                const existingQuote = this.game.state?.futures?.quotes?.[pid];
                const spots = markets.map(m => this.game.state?.markets?.[m.id]?.currentPrices?.[pid]).filter(x => x > 0);
                const anchor = spots.length ? spots.reduce((a, b) => a + b, 0) / spots.length : 15;
                const prevClose = existingQuote?.previousPrice || anchor;
                const initPx = existingQuote?.price || round2(anchor * (1 + (Math.random() - 0.5) * 0.008));
                const book = new CLOBOrderBook('FUT|' + pid, {
                    isFutures: true,
                    prevClose,
                    upperBandPct: null,
                    lowerBandPct: null,
                    onTrade: (t) => this._onFuturesTrade(pid, t),
                    onOrderCanceled: (o, reason, qty) => this._onFutOrderCanceled(o, reason, qty),
                    onStopTriggered: (st, px) => this.game.onPlayerStopTriggered?.('futures', st, px),
                    onOrderRested: (o) => { if (o.ownerId === 'PLAYER' && !this.playerFutOrders.some(x => x.orderId === o.orderId)) this.playerFutOrders.push(o); },
                    canMatchMarketOrder: (pm, px, maxQty) => {
                        if (!pm || pm.isLiquidation || pm.positionAction === 'close' || pm.ownerId === 'PLAYER' || pm.ownerId === 'LIQUIDATION_ENGINE' || pm.ownerId === 'INSURANCE_FUND') return maxQty;
                        const ag = this.agentMap.get(pm.ownerId);
                        if (!ag) return 0;
                        const mRate = pm.marginRate || 0.15;
                        const unit = Math.max(0.01, px * (mRate + EXCHANGE_FEES.futures.taker));
                        const budget = (pm.frozenCash || 0) + ag.cash;
                        return Math.min(maxQty, Math.floor(budget / unit));
                    }
                });
                const clampedInit = Math.max(0.05, round2(initPx));
                book.lastTradePrice = clampedInit;
                book.indexPrice = round2(anchor);
                book.markPrice = clampedInit;
                book.dayHigh = clampedInit;
                book.dayLow = clampedInit;
                this.futBooks[pid] = book;
                const fkey = 'FUT|' + pid;
                this.emaShort[fkey] = clampedInit;
                this.emaLong[fkey] = clampedInit;

                this.futuresState[pid] = {
                    price: clampedInit,
                    previousPrice: book.prevClose,
                    indexPrice: round2(anchor),
                    markPrice: clampedInit,
                    basisEMA: +(clampedInit - anchor).toFixed(4),
                    basis: anchor > 0 ? (clampedInit - anchor) / anchor : 0,
                    oi: 0, // 严格从 0 开始，随真实双开/双平/交割核算
                    volume: existingQuote?.volume || 0,
                    marginStepIndex: 0,
                    dynamicMarginRate: 0.10,
                    consecutiveBigUpDays: 0,
                    consecutiveBigDownDays: 0,
                    calmDays: 0
                };
            });

            // 3. 创建 240 位具名真实账户参与者（每区域 60 位 × 4 区域 · 12 类真实金融角色）
            let specCounter = 0;
            const specPoolOrder = ['fundamental', 'trend', 'trend', 'mean_reversion', 'noise'];
            markets.forEach((m, mIdx) => {
                const roster = buildRegionalRoster(m.id);
                roster.forEach((def, idx) => {
                    const id = `${m.id}_${def.type}_${idx + 1}`;
                    const specCrops = [];
                    if (def.type === 'farmer' && cropIds.length) {
                        const start = (idx * 2 + mIdx * 3) % cropIds.length;
                        const cnt = def.style === 'estate_farm' ? 4 : def.style === 'coop_farm' ? 3 : 2;
                        for (let c = 0; c < Math.min(cnt, cropIds.length); c++) {
                            specCrops.push(cropIds[(start + c) % cropIds.length]);
                        }
                    }
                    const isSpec = def.type === 'fund' || def.type === 'retail';
                    let sub = isSpec ? specPoolOrder[(specCounter++) % specPoolOrder.length] : 'trend';
                    if (def.type === 'arbitrageur' || def.type === 'hedge_fund' || def.type === 'pension') sub = 'fundamental';
                    else if (def.type === 'hft' || def.type === 'market_maker') sub = 'mean_reversion';
                    else if (def.type === 'cta') sub = 'trend';
                    const agent = new MarketParticipant(id, def.type, def.name, def.cap, m.id, {
                        farmPlots: def.plots,
                        canPlant: def.canPlant,
                        specialtyCrops: specCrops,
                        style: def.style,
                        riskAppetite: def.risk,
                        leverageRange: def.lev,
                        reactionMs: def.reaction,
                        specSubtype: sub,
                        newsDelayTicks: Math.round(400 + this._macroPrng.next() * 3200),
                        estimationNoiseStd: 0.02 + this._macroPrng.next() * 0.07,
                        specParams: {
                            fomoThreshold: 0.02 + this._macroPrng.next() * 0.03,
                            herdSusceptibility: 0.15 + this._macroPrng.next() * 0.45,
                            riskScale: 0.8 + this._macroPrng.next() * 0.4
                        }
                    });
                    // 真实初始实物库存分布（覆盖全部 57 种商品，确保最高 500 档真实卖盘充足）
                    allSpotProducts.forEach(pid => {
                        const px = this.spotBooks[this._bookKey(m.id, pid)]?.lastTradePrice || 15;
                        let qty = 0;
                        const isSupply = this.game.isSupplyItem?.(pid);
                        if (def.type === 'bank_desk') {
                            qty = pid.startsWith('seed_') ? Math.floor(240 + Math.random() * 140) : Math.floor(175 + Math.random() * 95);
                        } else if (def.type === 'market_maker') {
                            qty = pid.startsWith('seed_') ? Math.floor(180 + Math.random() * 100) : Math.floor(125 + Math.random() * 70);
                        } else if (def.type === 'merchant') {
                            qty = pid.startsWith('seed_') ? Math.floor(160 + Math.random() * 140) : (isSupply ? Math.floor(85 + Math.random() * 95) : Math.floor(105 + Math.random() * 125));
                        } else if (def.type === 'processor') {
                            qty = Math.floor(45 + Math.random() * 55);
                        } else if (def.type === 'pension') {
                            if (Math.random() < 0.35) qty = Math.floor(35 + Math.random() * 45);
                        } else if (def.type === 'farmer') {
                            // 严禁农场主凭空获得任何农产品货物，必须先买良种再经真实种植采收！
                            qty = 0;
                        } else if (def.type === 'arbitrageur') {
                            if (Math.random() < 0.22) qty = Math.floor(18 + Math.random() * 28);
                        } else if (def.type === 'retail') {
                            if (Math.random() < 0.35) qty = Math.floor(16 + Math.random() * 44);
                        }
                        if (qty > 0) {
                            agent.inventory[pid] = qty;
                            agent.avgCost[pid] = px;
                        }
                    });
                    this._registerAgent(agent, false);
                });
            });
            this._rebuildIndexes();

            // 4. 恢复玩家存档挂单与条件单
            if (Array.isArray(this.game.state?.spotLimitOrders)) {
                this.game.state.spotLimitOrders.forEach(saved => {
                    if (!saved || !(saved.remaining > 0)) return;
                    const book = this.spotBooks[this._bookKey(saved.marketId, saved.productId)];
                    if (!book) return;
                    const restored = book.restoreOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                    if (restored) this.playerOrders.push(restored);
                });
            }
            if (Array.isArray(this.game.state?.spotStopOrders)) {
                this.game.state.spotStopOrders.forEach(saved => {
                    if (!saved || saved.status !== 'WATCHING') return;
                    const book = this.spotBooks[this._bookKey(saved.marketId, saved.productId)];
                    if (book) book.placeStopOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                });
            }
            if (Array.isArray(this.game.state?.futures?.openOrders)) {
                this.game.state.futures.openOrders.forEach(saved => {
                    if (!saved || !(saved.remaining > 0)) return;
                    const book = this.futBooks[saved.productId];
                    if (!book) return;
                    const restored = book.restoreOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                    if (restored) this.playerFutOrders.push(restored);
                });
            }
            if (Array.isArray(this.game.state?.futures?.stopOrders)) {
                this.game.state.futures.stopOrders.forEach(saved => {
                    if (!saved || saved.status !== 'WATCHING') return;
                    const book = this.futBooks[saved.productId];
                    if (book) book.placeStopOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                });
            }

            // 5. 由真实参与者铺设首日流动性（活跃品种深档，非活跃品种轻量铺设保证启动 <150ms）
            const activeSpot = this._getActiveSpotProd();
            const activeFut = this.game.currentFutureProductId || 'wheat';
            markets.forEach(m => {
                allSpotProducts.forEach(pid => {
                    this._seedRealBookLiquidity(m.id, pid, pid === activeSpot, pid === activeSpot ? 50 : 4);
                });
            });
            allFutProducts.forEach(pid => {
                this._seedRealFutLiquidity(pid, pid === activeFut, pid === activeFut ? 50 : 5);
            });

            // 5b. 农场主真实从种子市场购种并播种初始化地块（零凭空刷货）
            this._initializeFarmerPlots();

            // 产生首日真实开盘撮合成交（让活跃合约和前 6 个农产品从第 1 天就有真实持仓与到期交割计划）
            markets.forEach(m => {
                for (let r = 0; r < 3; r++) this._runAgentSpotRound(m.id, activeSpot, true);
            });
            const seedFutTargets = [activeFut, ...allFutProducts.slice(0, 6).filter(x => x !== activeFut)];
            seedFutTargets.forEach(pid => {
                for (let r = 0; r < 4; r++) this._runAgentFutRound(pid, true);
            });

            // 补足开盘撮合消耗掉的活跃盘口档位，确保首屏即展示完整最高 50 档（切换档位可达 500 档）真实深度
            markets.forEach(m => this.ensureBookDepth(m.id, activeSpot, 50));
            this.ensureFutBookDepth(activeFut, 50);

            this.enforceClosedProducts();
            this._updateAllMarkPrices();
            this._syncAllPricesToGame();
        }

        _registerAgent(agent, rebuild = true) {
            this.agents.push(agent);
            this.agentMap.set(agent.agentId, agent);
            if (rebuild) this._rebuildIndexes();
        }

        _getActiveSpotProd() {
            if (typeof document !== 'undefined') {
                const el = document.getElementById('crop-market-select');
                if (el && el.value) return el.value;
            }
            return 'wheat';
        }

        _getSpotRefPrice(prodId, marketId = 'local') {
            return this.spotBooks[this._bookKey(marketId, prodId)]?.lastTradePrice || 15;
        }

        _getMarkPrice(prodId) {
            return this.futuresState[prodId]?.markPrice || this.futBooks[prodId]?.lastTradePrice || 15;
        }

        _getTransportRate(marketId) {
            const m = (typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : []).find(x => x.id === marketId);
            return m ? (m.transportCostRate || 0) : 0;
        }

        _pickRoleDeliveryDays(/* agent */) {
            const today = this._getToday();
            return Math.max(1, getNextUnifiedDeliveryDay(today) - today);
        }

        _getSimConfig() {
            const raw = this.game?.state?.simConfig || {};
            const closedProducts = Array.isArray(raw.closedProducts)
                ? Array.from(new Set(raw.closedProducts.map(x => String(x || '')).filter(Boolean)))
                : [...DEFAULT_SIM_CONFIG.closedProducts];
            return {
                seedDropProb0: raw.seedDropProb0 != null ? clamp(Number(raw.seedDropProb0), 0, 1) : DEFAULT_SIM_CONFIG.seedDropProb0,
                seedDropProb1: raw.seedDropProb1 != null ? clamp(Number(raw.seedDropProb1), 0, 1) : DEFAULT_SIM_CONFIG.seedDropProb1,
                seedDropProb2: raw.seedDropProb2 != null ? clamp(Number(raw.seedDropProb2), 0, 1) : DEFAULT_SIM_CONFIG.seedDropProb2,
                cropDeathBaseProb: raw.cropDeathBaseProb != null ? clamp(Number(raw.cropDeathBaseProb), 0, 1) : DEFAULT_SIM_CONFIG.cropDeathBaseProb,
                cropDeathStressBonus: raw.cropDeathStressBonus != null ? clamp(Number(raw.cropDeathStressBonus), 0, 1) : DEFAULT_SIM_CONFIG.cropDeathStressBonus,
                cropDeathMaxProb: raw.cropDeathMaxProb != null ? clamp(Number(raw.cropDeathMaxProb), 0, 1) : DEFAULT_SIM_CONFIG.cropDeathMaxProb,
                futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS,
                closedProducts
            };
        }

        isProductMarketClosed(prodId) {
            if (!prodId) return false;
            return this._getSimConfig().closedProducts.includes(String(prodId));
        }

        enforceClosedProducts() {
            const closedList = this._getSimConfig().closedProducts;
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            closedList.forEach(prodId => {
                markets.forEach(m => {
                    const book = this.spotBooks[this._bookKey(m.id, prodId)];
                    if (!book) return;
                    [...book.bids, ...book.asks, ...book.pendingMarketOrders].forEach(o => {
                        book.cancelOrder(o.orderId, 'MARKET_CLOSED');
                    });
                    [...book.stopOrders].forEach(st => {
                        book.cancelStopOrder(st.orderId, 'MARKET_CLOSED');
                    });
                });
                const fBook = this.futBooks[prodId];
                if (fBook) {
                    [...fBook.bids, ...fBook.asks, ...fBook.pendingMarketOrders].forEach(o => {
                        fBook.cancelOrder(o.orderId, 'MARKET_CLOSED');
                    });
                    [...fBook.stopOrders].forEach(st => {
                        fBook.cancelStopOrder(st.orderId, 'MARKET_CLOSED');
                    });
                }
            });
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0);
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
        }

        reopenProductMarkets(productIds = []) {
            if (!Array.isArray(productIds) || !productIds.length) return;
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            const activeSpot = this._getActiveSpotProd();
            const activeFut = this.game.currentFutureProductId || 'wheat';
            productIds.forEach(rawId => {
                const prodId = String(rawId || '');
                if (!prodId || this.isProductMarketClosed(prodId)) return;
                markets.forEach(m => {
                    if (this.spotBooks[this._bookKey(m.id, prodId)]) {
                        this._seedRealBookLiquidity(m.id, prodId, prodId === activeSpot, prodId === activeSpot ? 50 : 4);
                    }
                });
                if (this.futBooks[prodId]) {
                    this._seedRealFutLiquidity(prodId, prodId === activeFut, prodId === activeFut ? 50 : 5);
                }
            });
        }

        _rollHarvestSeedDrop() {
            const cfg = this._getSimConfig();
            const p0 = Math.max(0, cfg.seedDropProb0);
            const p1 = Math.max(0, cfg.seedDropProb1);
            const p2 = Math.max(0, cfg.seedDropProb2);
            const sum = p0 + p1 + p2;
            if (sum <= 0) return 0;
            const r = Math.random() * sum;
            if (r < p0) return 0;
            if (r < p0 + p1) return 1;
            return 2;
        }

        _calcCropDeathProb(plot, weatherObj = {}) {
            const cfg = this._getSimConfig();
            const base = Math.max(0, cfg.cropDeathBaseProb);
            const stress = Math.max(0, cfg.cropDeathStressBonus);
            const maxP = Math.max(base, cfg.cropDeathMaxProb);
            if (base <= 0 && stress <= 0) return 0;
            let p = base;
            if ((plot?.soilWater ?? 50) < 15) p += stress;
            if ((plot?.pests ?? 0) > 60) p += stress;
            const wName = String(weatherObj?.name || '');
            if (wName.includes('干旱') || wName.includes('暴雨')) p += stress * 0.5;
            return clamp(p, 0, Math.min(1, maxP));
        }

        // ====== 严格资产负债表约束下单（零虚空交易） ======
        _submitAgentSpotOrder(agent, marketId, prodId, rawOrder) {
            if (!agent || agent.status !== 'ACTIVE') return null;
            if (this.isProductMarketClosed(prodId)) return null;
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return null;

            const side = rawOrder.side === 'sell' ? 'sell' : 'buy';
            const type = String(rawOrder.type || 'LIMIT').toUpperCase();
            const tif = type === 'MARKET'
                ? (rawOrder.tif ? String(rawOrder.tif).toUpperCase() : 'GTC')
                : String(rawOrder.tif || 'GTC').toUpperCase();
            let qty = Math.floor(Number(rawOrder.qty) || 0);
            if (qty <= 0) return null;

            const transportRate = this._getTransportRate(marketId);
            const feeRate = (type === 'LIMIT' && tif === 'POST_ONLY') ? EXCHANGE_FEES.spot.maker : EXCHANGE_FEES.spot.taker;
            let frozenCash = 0;

            if (side === 'sell') {
                const avail = agent.availInventory(prodId);
                qty = Math.min(qty, avail);
                if (qty <= 0) return null;
                agent.frozenInventory[prodId] = (agent.frozenInventory[prodId] || 0) + qty;
            } else {
                if (type === 'MARKET') {
                    if (tif === 'IOC') {
                        const sim = book.simulateOrder('buy', qty, { type: 'MARKET', tif: 'IOC', ownerId: agent.agentId });
                        if (!sim || sim.filled <= 0) return null;
                        qty = Math.min(qty, sim.filled);
                        const estTotal = Math.ceil(sim.cost * (1 + transportRate + feeRate));
                        if (agent.cash < estTotal) {
                            const unitEst = Math.max(0.05, sim.avgPrice * (1 + transportRate + feeRate));
                            qty = Math.floor(agent.cash / unitEst);
                            if (qty <= 0) return null;
                            const sim2 = book.simulateOrder('buy', qty, { type: 'MARKET', tif: 'IOC', ownerId: agent.agentId });
                            if (!sim2 || sim2.filled <= 0) return null;
                            qty = sim2.filled;
                            frozenCash = Math.min(agent.cash, Math.ceil(sim2.cost * (1 + transportRate + feeRate)));
                        } else {
                            frozenCash = estTotal;
                        }
                    } else {
                        const sim = book.simulateOrder('buy', qty, { type: 'MARKET', tif: 'GTC', ownerId: agent.agentId });
                        let refPx = sim && sim.filled > 0 ? sim.avgPrice : (book.bestAsk() || book.lastTradePrice || 10);
                        if (book.limitUp != null) refPx = Math.min(book.limitUp, Math.max(refPx, book.bestAsk() || refPx));
                        const unitEst = Math.max(0.05, refPx * (1 + transportRate + feeRate));
                        const maxQty = Math.floor(agent.cash / unitEst);
                        qty = Math.min(qty, maxQty);
                        if (qty <= 0) return null;
                        frozenCash = Math.min(agent.cash, Math.ceil(unitEst * qty));
                    }
                } else {
                    const px = round2(rawOrder.price);
                    if (px <= 0 || !book.isPriceInLimits(toTicks(px))) return null;
                    const unitCost = px * (1 + transportRate + feeRate);
                    const maxQty = Math.floor(agent.cash / Math.max(0.01, unitCost));
                    qty = Math.min(qty, maxQty);
                    if (qty <= 0) return null;
                    frozenCash = Math.min(agent.cash, Math.ceil(px * qty * (1 + transportRate + feeRate)));
                }
                if (frozenCash <= 0 || agent.cash < frozenCash) return null;
                agent.cash -= frozenCash;
                agent.frozenCash += frozenCash;
            }

            const res = book.submitOrder({
                ...rawOrder,
                ownerId: agent.agentId,
                agentId: agent.agentId,
                marketId,
                productId: prodId,
                side,
                type,
                tif,
                qty,
                frozenCash,
                ts: this.simTimeMs,
                realTs: Date.now()
            });

            if (!res.ok && res.filled === 0) {
                if (side === 'buy' && frozenCash > 0) {
                    agent.frozenCash = Math.max(0, agent.frozenCash - frozenCash);
                    agent.cash += frozenCash;
                } else if (side === 'sell') {
                    agent.frozenInventory[prodId] = Math.max(0, (agent.frozenInventory[prodId] || 0) - qty);
                }
            }
            return res;
        }

        _submitAgentFutOrder(agent, prodId, rawOrder) {
            if (!agent || agent.status !== 'ACTIVE') return null;
            if (this.isProductMarketClosed(prodId)) return null;
            const book = this.futBooks[prodId];
            if (!book) return null;

            const side = rawOrder.side === 'sell' ? 'sell' : 'buy';
            const type = String(rawOrder.type || 'LIMIT').toUpperCase();
            const tif = type === 'MARKET'
                ? (rawOrder.tif ? String(rawOrder.tif).toUpperCase() : 'GTC')
                : String(rawOrder.tif || 'GTC').toUpperCase();
            const action = rawOrder.positionAction === 'close' ? 'close' : 'open';
            let qty = Math.floor(Number(rawOrder.qty) || 0);
            if (qty <= 0) return null;

            let frozenCash = 0;
            let frozenMargin = 0;
            const marginRate = rawOrder.marginRate || 0.12;
            const maintRate = rawOrder.maintRate || Math.max(0.03, +(marginRate * 0.65).toFixed(4));
            const today = this._getToday();
            const deliveryDays = Math.max(1, getNextUnifiedDeliveryDay(today) - today);

            if (action === 'close') {
                const pos = agent.futPositions[prodId];
                if (!pos || pos.qty <= 0) return null;
                const expectedSide = pos.side === 'long' ? 'sell' : 'buy';
                if (side !== expectedSide) return null;
                const avail = Math.max(0, pos.qty - (pos.lockedQty || 0));
                qty = Math.min(qty, avail);
                if (qty <= 0) return null;
                pos.lockedQty = (pos.lockedQty || 0) + qty;
            } else {
                const curPos = agent.futPositions[prodId];
                if (curPos && curPos.qty > 0 && ((curPos.side === 'long' && side === 'sell') || (curPos.side === 'short' && side === 'buy'))) {
                    return this._submitAgentFutOrder(agent, prodId, { ...rawOrder, positionAction: 'close', qty: Math.min(qty, curPos.qty) });
                }
                const feeRate = (type === 'LIMIT' && tif === 'POST_ONLY') ? EXCHANGE_FEES.futures.maker : EXCHANGE_FEES.futures.taker;
                const refPx = type === 'LIMIT' ? round2(rawOrder.price) : (side === 'buy' ? (book.bestAsk() || book.lastTradePrice) : (book.bestBid() || book.lastTradePrice));
                if (!refPx || refPx <= 0) return null;
                if (type === 'LIMIT' && !book.isPriceInLimits(toTicks(refPx))) return null;

                const unitNeed = refPx * (marginRate + feeRate);
                const maxCashBudget = agent.cash * (rawOrder.isFullBudget ? 0.92 : agent.riskAppetite);
                const maxQty = Math.floor(maxCashBudget / Math.max(0.01, unitNeed));
                qty = Math.min(qty, maxQty);
                if (qty < 1) return null;

                frozenMargin = Math.ceil(refPx * qty * marginRate);
                const estFee = Math.ceil(refPx * qty * feeRate);
                frozenCash = Math.min(agent.cash, frozenMargin + estFee);
                if (frozenCash <= 0 || agent.cash < frozenCash) return null;
                agent.cash -= frozenCash;
                agent.frozenCash += frozenCash;
            }

            const res = book.submitOrder({
                ...rawOrder,
                ownerId: agent.agentId,
                agentId: agent.agentId,
                productId: prodId,
                side,
                type,
                tif,
                qty,
                positionAction: action,
                frozenCash,
                frozenMargin,
                marginRate,
                maintRate,
                deliveryDays,
                ts: this.simTimeMs,
                realTs: Date.now()
            });

            if (!res.ok && res.filled === 0) {
                if (action === 'open' && frozenCash > 0) {
                    agent.frozenCash = Math.max(0, agent.frozenCash - frozenCash);
                    agent.cash += frozenCash;
                } else if (action === 'close') {
                    const pos = agent.futPositions[prodId];
                    if (pos) pos.lockedQty = Math.max(0, (pos.lockedQty || 0) - qty);
                }
            }
            return res;
        }

        // ====== 初始与增量真实流动性铺设（只跟随当前真实成交价与真实余量；活跃品种最高铺设 500 档真实深度） ======
        ensureBookDepth(marketId, prodId, targetLevels = null) {
            if (this.isProductMarketClosed(prodId)) return;
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return;
            const reqLevels = clamp(Number(targetLevels) || this.activeSpotLevels || 50, 1, MAX_BOOK_LEVELS);
            const cur = book.lastTradePrice || 15;
            const curTicks = toTicks(cur);
            const minTicks = book.limitDownTicks != null ? book.limitDownTicks : Math.max(1, curTicks - Math.max(120, reqLevels + 20));
            const maxTicks = book.limitUpTicks != null ? book.limitUpTicks : Math.max(curTicks + 120, curTicks + reqLevels + 20);
            const wantBids = Math.min(reqLevels, Math.max(1, curTicks - minTicks));
            const wantAsks = Math.min(reqLevels, Math.max(1, maxTicks - curTicks));
            if (book.countDistinctLevels('buy', reqLevels) < wantBids || book.countDistinctLevels('sell', reqLevels) < wantAsks) {
                this._seedRealBookLiquidity(marketId, prodId, true, reqLevels);
            }
        }

        ensureFutBookDepth(prodId, targetLevels = null) {
            if (this.isProductMarketClosed(prodId)) return;
            const book = this.futBooks[prodId];
            if (!book) return;
            const reqLevels = clamp(Number(targetLevels) || this.activeFutLevels || 50, 1, MAX_BOOK_LEVELS);
            const cur = book.lastTradePrice || 15;
            const spotIdx = this._multiMarketSpotAnchor(prodId) || cur;
            const curTicks = toTicks(cur);
            const minTicks = book.limitDownTicks != null
                ? book.limitDownTicks
                : Math.max(1, Math.min(toTicks(spotIdx * 0.90), curTicks - Math.max(120, reqLevels + 20)));
            const maxTicks = book.limitUpTicks != null
                ? book.limitUpTicks
                : Math.max(minTicks + 1, Math.max(toTicks(spotIdx * 1.10), curTicks + Math.max(120, reqLevels + 20)));
            const wantBids = Math.min(reqLevels, Math.max(1, curTicks - minTicks));
            const wantAsks = Math.min(reqLevels, Math.max(1, maxTicks - curTicks));
            if (book.countDistinctLevels('buy', reqLevels) < wantBids || book.countDistinctLevels('sell', reqLevels) < wantAsks) {
                this._seedRealFutLiquidity(prodId, true, reqLevels);
            }
        }

        // ====== 跨市场真实期现对比报价（仅参考现货各市场真实买卖盘，绝不引用 markPrice） ======
        _getCrossMarketSpotQuotes(prodId) {
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            const takerFee = EXCHANGE_FEES.spot.taker;
            const makerFee = EXCHANGE_FEES.spot.maker;
            let cheapestBuy = null;
            let richestSell = null;
            let wSum = 0, wTotal = 0;

            for (let i = 0; i < markets.length; i++) {
                const m = markets[i];
                const book = this.spotBooks[this._bookKey(m.id, prodId)];
                if (!book) continue;
                const a1 = book.bestAsk();
                const b1 = book.bestBid();
                const last = book.lastTradePrice;
                const tRate = m.transportCostRate || 0;
                const ref = last != null ? last : (a1 != null && b1 != null ? (a1 + b1) * 0.5 : (a1 ?? b1));
                if (ref != null && ref > 0) {
                    const w = 1 + Math.log10(1 + (book.dayVolume || 0));
                    wSum += ref * w;
                    wTotal += w;
                }
                if (a1 != null && a1 > 0) {
                    const effAsk = a1 * (1 + tRate + takerFee);
                    if (!cheapestBuy || effAsk < cheapestBuy.effAsk) {
                        cheapestBuy = { market: m, book, ask: a1, bid: b1, last, effAsk, takerFee: tRate + takerFee, makerFee: tRate + makerFee };
                    }
                }
                if (b1 != null && b1 > 0) {
                    const effBid = b1 * (1 - tRate - takerFee);
                    if (!richestSell || effBid > richestSell.effBid) {
                        richestSell = { market: m, book, bid: b1, ask: a1, last, effBid, takerFee: tRate + takerFee, makerFee: tRate + makerFee };
                    }
                }
            }
            const spotMid = wTotal > 0 ? wSum / wTotal : null;
            return { cheapestBuy, richestSell, spotMid };
        }

        // ====== 农场主真实购种与种植生命周期（零凭空刷货，与玩家一致） ======
        _farmerBuySeeds(ag, cropId, neededCount) {
            if (!ag || ag.status !== 'ACTIVE' || neededCount <= 0) return 0;
            const seedId = 'seed_' + cropId;
            if (this.isProductMarketClosed(seedId)) return 0;
            const cfg = typeof CROPS_CONFIG !== 'undefined' ? CROPS_CONFIG[cropId] : null;
            const baseSeedPx = Math.max(1, Number(cfg?.seedCost) || 15);
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            let bought = 0;

            // 1. 优先从四大现货市场挑选最便宜的真实良种卖盘购买
            let rem = Math.floor(neededCount);
            const hasSeedBook = markets.some(m => !!this.spotBooks[this._bookKey(m.id, seedId)]);
            if (hasSeedBook) {
                for (let attempt = 0; attempt < markets.length && rem > 0; attempt++) {
                    let bestM = null, bestAsk = Infinity;
                    for (let i = 0; i < markets.length; i++) {
                        const m = markets[i];
                        const b = this.spotBooks[this._bookKey(m.id, seedId)];
                        if (!b) continue;
                        const a1 = b.bestAsk();
                        if (a1 != null && a1 > 0) {
                            const eff = a1 * (1 + (m.transportCostRate || 0) + EXCHANGE_FEES.spot.taker);
                            if (eff < bestAsk) { bestAsk = eff; bestM = { m, a1 }; }
                        }
                    }
                    if (!bestM) break;
                    const res = this._submitAgentSpotOrder(ag, bestM.m.id, seedId, {
                        side: 'buy', type: 'LIMIT', tif: 'IOC', price: bestM.a1, qty: rem
                    });
                    if (!res || res.filled <= 0) break;
                    bought += res.filled;
                    rem -= res.filled;
                }
            }

            // 2. 现货良种市场未开启或卖盘暂缺时，严格付费向种子站购入（绝不免费刷种子）
            if (rem > 0 && ag.cash >= baseSeedPx) {
                const maxAfford = Math.floor(ag.cash / baseSeedPx);
                const buyQty = Math.min(rem, maxAfford);
                if (buyQty > 0) {
                    const cost = buyQty * baseSeedPx;
                    const paid = this._collectToTreasury(ag, cost, 'fee');
                    const actualQty = Math.floor(paid / baseSeedPx);
                    if (actualQty > 0) {
                        const oldQ = ag.inventory[seedId] || 0;
                        const oldAvg = ag.avgCost[seedId] || baseSeedPx;
                        ag.inventory[seedId] = oldQ + actualQty;
                        ag.avgCost[seedId] = (oldQ * oldAvg + actualQty * baseSeedPx) / Math.max(1, ag.inventory[seedId]);
                        bought += actualQty;
                        rem -= actualQty;
                    }
                }
            }

            ag.seedPurchases = (ag.seedPurchases || 0) + bought;
            return bought;
        }

        _farmerPlantAndCare(ag, season, allowCredit = true) {
            if (!ag || ag.status !== 'ACTIVE' || !ag.canPlant || !Array.isArray(ag.plots) || !ag.plots.length) return { bought: 0, planted: 0 };
            const cropsPool = (ag.specialtyCrops && ag.specialtyCrops.length)
                ? ag.specialtyCrops
                : Object.keys(typeof CROPS_CONFIG !== 'undefined' ? CROPS_CONFIG : {});
            if (!cropsPool.length) return { bought: 0, planted: 0 };

            const emptyPlots = ag.plots.filter(pl => !pl.crop);
            let bought = 0;
            let planted = 0;

            if (emptyPlots.length > 0) {
                // 优先选择当季适宜且盈利较高的作物
                const ranked = [...cropsPool].sort((a, b) => {
                    const ca = CROPS_CONFIG?.[a];
                    const cb = CROPS_CONFIG?.[b];
                    const sa = ca?.suitableSeasons?.includes(season) ? 1 : 0;
                    const sb = cb?.suitableSeasons?.includes(season) ? 1 : 0;
                    if (sa !== sb) return sb - sa;
                    const pa = (this._getSpotRefPrice(a, ag.homeMarket) || ca?.basePrice || 10) * (ca?.baseYield || 40) - (ca?.seedCost || 15);
                    const pb = (this._getSpotRefPrice(b, ag.homeMarket) || cb?.basePrice || 10) * (cb?.baseYield || 40) - (cb?.seedCost || 15);
                    return pb - pa;
                });

                const desired = {};
                emptyPlots.forEach((_, idx) => {
                    const cid = ranked[idx % Math.min(2, ranked.length)];
                    desired[cid] = (desired[cid] || 0) + 1;
                });

                Object.entries(desired).forEach(([cid, cnt]) => {
                    const seedId = 'seed_' + cid;
                    const have = ag.availInventory(seedId);
                    if (have < cnt) {
                        const need = cnt - have;
                        let got = this._farmerBuySeeds(ag, cid, need);
                        if (got < need && allowCredit && ag.loanBalance < ag.initialCapital * 0.8 && this.macroMonetary) {
                            const seedCost = Math.max(1, CROPS_CONFIG?.[cid]?.seedCost || 15);
                            const loanWant = Math.min((need - got) * seedCost, this.macroMonetary.treasuryCash * 0.015);
                            if (loanWant >= seedCost) {
                                this._disburseFromTreasury(ag, loanWant);
                                ag.loanBalance += loanWant;
                                got += this._farmerBuySeeds(ag, cid, need - got);
                            }
                        }
                        bought += got;
                    }
                });

                for (let i = 0; i < emptyPlots.length; i++) {
                    const pl = emptyPlots[i];
                    let chosen = null;
                    for (let r = 0; r < ranked.length; r++) {
                        const cid = ranked[(i + r) % ranked.length];
                        if (ag.availInventory('seed_' + cid) >= 1) { chosen = cid; break; }
                    }
                    if (!chosen) continue;
                    const seedId = 'seed_' + chosen;
                    const seedUnitCost = ag.avgCost[seedId] || CROPS_CONFIG?.[chosen]?.seedCost || 15;
                    ag.inventory[seedId] = Math.max(0, (ag.inventory[seedId] || 0) - 1);
                    pl.crop = {
                        cropId: chosen,
                        growth: 0,
                        stage: 'seed',
                        careScore: 80,
                        harvestWaitDays: 0,
                        seedCostPaid: seedUnitCost,
                        careCostPaid: 0
                    };
                    planted += 1;
                    ag.plantedTotal = (ag.plantedTotal || 0) + 1;
                }
            }

            // 模拟与玩家一致的田间照料（耗材库存或真实扣款）
            const useToolOrPay = (toolId, unitFee) => {
                if (ag.availInventory(toolId) >= 1) {
                    ag.inventory[toolId] = Math.max(0, (ag.inventory[toolId] || 0) - 1);
                    return ag.avgCost[toolId] || unitFee;
                }
                if (ag.cash >= unitFee) {
                    return this._collectToTreasury(ag, unitFee, 'storage');
                }
                return 0;
            };
            for (let i = 0; i < ag.plots.length; i++) {
                const pl = ag.plots[i];
                if (!pl.crop) continue;
                const cfg = CROPS_CONFIG?.[pl.crop.cropId];
                if (!cfg) continue;
                if (pl.soilWater < cfg.waterNeed) {
                    const paid = useToolOrPay('water_bucket', 6);
                    if (paid > 0) { pl.soilWater = Math.min(100, pl.soilWater + 40); pl.crop.careCostPaid += paid; }
                }
                if (pl.soilFertility < cfg.fertilizerNeed) {
                    const paid = useToolOrPay('fertilizer_pack', 25);
                    if (paid > 0) { pl.soilFertility = Math.min(100, pl.soilFertility + 35); pl.crop.careCostPaid += paid; }
                }
                if (pl.weeds > 25) {
                    const paid = useToolOrPay('weed_tool', 10);
                    if (paid > 0) { pl.weeds = 0; pl.crop.careCostPaid += paid; }
                }
                if (pl.pests > 15) {
                    const paid = useToolOrPay('pest_spray', 18);
                    if (paid > 0) { pl.pests = 0; pl.crop.careCostPaid += paid; }
                }
            }
            return { bought, planted };
        }

        _initializeFarmerPlots() {
            const season = (typeof SEASONS !== 'undefined' && this.game.state?.time) ? SEASONS[this.game.state.time.seasonIndex] : '春';
            this.activeFarmers.forEach(ag => {
                if (!ag || ag.status !== 'ACTIVE' || !ag.canPlant || !Array.isArray(ag.plots) || !ag.plots.length) return;
                const cropsPool = (ag.specialtyCrops && ag.specialtyCrops.length)
                    ? ag.specialtyCrops
                    : Object.keys(typeof CROPS_CONFIG !== 'undefined' ? CROPS_CONFIG : {});
                if (!cropsPool.length) return;

                const avgSeedCost = cropsPool.reduce((s, cid) => s + Math.max(1, CROPS_CONFIG?.[cid]?.seedCost || 15), 0) / cropsPool.length;
                const seedBudget = Math.max(0, ag.cash * 0.65);
                const maxAffordable = Math.floor(seedBudget / Math.max(1, avgSeedCost));
                const targetCount = Math.min(Math.floor(ag.plots.length * 0.75), maxAffordable);
                if (targetCount <= 0) {
                    ag.lastAction = `购种0粒 · 资金¥${Math.round(ag.cash)}`;
                    return;
                }

                // 真实购入初始在田种子（绝不免费刷货）
                const perCrop = {};
                for (let i = 0; i < targetCount; i++) {
                    const cid = cropsPool[i % cropsPool.length];
                    perCrop[cid] = (perCrop[cid] || 0) + 1;
                }
                Object.entries(perCrop).forEach(([cid, cnt]) => {
                    this._farmerBuySeeds(ag, cid, cnt);
                });

                let plantedIdx = 0;
                for (let i = 0; i < targetCount; i++) {
                    const cid = cropsPool[i % cropsPool.length];
                    const seedId = 'seed_' + cid;
                    if (ag.availInventory(seedId) < 1) continue;
                    const seedUnitCost = ag.avgCost[seedId] || CROPS_CONFIG?.[cid]?.seedCost || 15;
                    ag.inventory[seedId] = Math.max(0, (ag.inventory[seedId] || 0) - 1);
                    // 模拟持续经营中的地块生长阶段（所有在田作物均已真实付费购种）
                    const isNearMature = (plantedIdx % 3 === 0);
                    const growth = isNearMature ? (84 + Math.floor(Math.random() * 11)) : (22 + Math.floor(Math.random() * 44));
                    const stage = growth >= 100 ? 'mature' : growth > 60 ? 'fruiting' : growth > 25 ? 'sprout' : 'seed';
                    ag.plots[plantedIdx].crop = {
                        cropId: cid,
                        growth,
                        stage,
                        careScore: 80 + Math.floor(Math.random() * 12),
                        harvestWaitDays: 0,
                        seedCostPaid: seedUnitCost,
                        careCostPaid: 0
                    };
                    ag.plantedTotal = (ag.plantedTotal || 0) + 1;
                    plantedIdx += 1;
                }
                ag.lastAction = `购种${ag.seedPurchases || 0}粒 · 在田${plantedIdx}/${ag.plots.length}块`;
            });
        }

        _seedRealBookLiquidity(marketId, prodId, isActive = false, targetLevels = null) {
            if (this.isProductMarketClosed(prodId)) return;
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return;
            const reqLevels = isActive ? clamp(Number(targetLevels) || this.activeSpotLevels || 50, 1, MAX_BOOK_LEVELS) : 4;
            const cur = book.lastTradePrice || 15;
            const curTicks = toTicks(cur);
            const minTicks = book.limitDownTicks != null
                ? book.limitDownTicks
                : Math.max(1, curTicks - Math.max(120, reqLevels + 20));
            const maxTicks = book.limitUpTicks != null
                ? book.limitUpTicks
                : Math.max(curTicks + 120, curTicks + reqLevels + 20);
            const downRoom = Math.max(1, curTicks - minTicks);
            const upRoom = Math.max(1, maxTicks - curTicks);
            const pool = (this.agentsByMarket[marketId] || []).filter(a => a.status === 'ACTIVE');
            if (!pool.length) return;

            const existingBidTicks = new Set();
            for (let i = 0; i < book.bids.length; i++) if (book.bids[i].remaining > 0) existingBidTicks.add(book.bids[i].priceTicks);
            const existingAskTicks = new Set();
            for (let i = 0; i < book.asks.length; i++) if (book.asks[i].remaining > 0) existingAskTicks.add(book.asks[i].priceTicks);

            // 优先由投行柜台、合规做市商、粮商、养老金、套利者和农户铺设真实多档挂单
            const tierWeight = a => (a.type === 'bank_desk' ? 0 : a.type === 'market_maker' ? 1 : a.type === 'merchant' ? 2 : a.type === 'pension' ? 3 : a.type === 'arbitrageur' ? 4 : a.type === 'processor' ? 5 : 6);
            const buyers = pool.filter(a => a.cash >= Math.max(1, cur * 1.05)).sort((a, b) => tierWeight(a) - tierWeight(b));
            const sellers = pool.filter(a => a.availInventory(prodId) >= 1).sort((a, b) => tierWeight(a) - tierWeight(b));
            const bestAskTicks = book.bestAsk() != null ? toTicks(book.bestAsk()) : null;
            const bestBidTicks = book.bestBid() != null ? toTicks(book.bestBid()) : null;

            const bidTarget = isActive ? Math.min(reqLevels, downRoom) : Math.min(2, downRoom);
            const askTarget = isActive ? Math.min(reqLevels, upRoom) : Math.min(3, upRoom);
            const bidStep = !isActive
                ? Math.max(1, Math.floor((downRoom * 0.16) / Math.max(1, bidTarget)))
                : (reqLevels > 50 ? 1 : Math.max(1, Math.floor((downRoom * 0.94) / Math.max(1, bidTarget))));
            const askStep = !isActive
                ? Math.max(1, Math.floor((upRoom * 0.16) / Math.max(1, askTarget)))
                : (reqLevels > 50 ? 1 : Math.max(1, Math.floor((upRoom * 0.94) / Math.max(1, askTarget))));

            // 1. 铺设买盘深度（严格 POST_ONLY，不穿透卖盘不改写最新成交价）
            if (buyers.length && existingBidTicks.size < bidTarget) {
                let bCursor = Math.floor(Math.random() * buyers.length);
                let lvl = 0;
                for (let bt = curTicks - bidStep; bt >= minTicks && existingBidTicks.size < bidTarget; bt -= bidStep) {
                    lvl += 1;
                    if (bestAskTicks != null && bt >= bestAskTicks) continue;
                    if (existingBidTicks.has(bt)) continue;
                    const bp = fromTicks(bt);
                    const isDeep = lvl > 50;
                    const desiredQty = !isActive
                        ? 1
                        : isDeep
                            ? (1 + Math.floor(Math.random() * 2))
                            : Math.max(2, Math.min(18, Math.floor(4 + lvl * 0.25 + Math.random() * 6)));
                    const minQty = 1;
                    const budgetFrac = !isActive ? 0.04 : (isDeep ? 0.08 : 0.14);
                    let placed = false;
                    for (let tries = 0; tries < Math.min(buyers.length, 24); tries++) {
                        const ag = buyers[(bCursor + tries) % buyers.length];
                        const maxAfford = Math.floor((ag.cash * budgetFrac) / Math.max(0.05, bp * 1.05));
                        const qty = Math.min(desiredQty, maxAfford);
                        if (qty < minQty) continue;
                        const hasWaitSell = book.pendingMarketOrders.some(o => o.side === 'sell' && o.remaining > 0) || book.hasOpp1Orders('sell');
                        const res = this._submitAgentSpotOrder(ag, marketId, prodId, { side: 'buy', type: 'LIMIT', tif: hasWaitSell ? 'GTC' : 'POST_ONLY', price: bp, qty });
                        if (res && res.ok) {
                            if (res.remaining > 0) existingBidTicks.add(bt);
                            bCursor = (bCursor + tries + 1) % buyers.length;
                            placed = true;
                            break;
                        }
                    }
                    if (!placed) bCursor = (bCursor + 1) % buyers.length;
                }
            }

            // 2. 铺设卖盘深度（严格校验真实 availInventory）
            if (sellers.length && existingAskTicks.size < askTarget) {
                let sCursor = Math.floor(Math.random() * sellers.length);
                let lvl = 0;
                for (let at = curTicks + askStep; at <= maxTicks && existingAskTicks.size < askTarget; at += askStep) {
                    lvl += 1;
                    if (bestBidTicks != null && at <= bestBidTicks) continue;
                    if (existingAskTicks.has(at)) continue;
                    const ap = fromTicks(at);
                    const isDeep = lvl > 50;
                    const minQty = 1;
                    let placed = false;
                    for (let tries = 0; tries < Math.min(sellers.length, 24); tries++) {
                        const ag = sellers[(sCursor + tries) % sellers.length];
                        const avail = ag.availInventory(prodId);
                        if (avail < minQty) continue;
                        const sellQty = !isActive
                            ? Math.min(avail, Math.max(4, Math.floor(avail * 0.25)))
                            : isDeep
                                ? Math.min(avail, 1 + Math.floor(Math.random() * 2))
                                : Math.min(avail, Math.max(4, Math.min(20, Math.floor(avail * 0.06) + Math.floor(lvl * 0.25))));
                        const hasWaitBuy = book.pendingMarketOrders.some(o => o.side === 'buy' && o.remaining > 0) || book.hasOpp1Orders('buy');
                        const res = this._submitAgentSpotOrder(ag, marketId, prodId, { side: 'sell', type: 'LIMIT', tif: hasWaitBuy ? 'GTC' : 'POST_ONLY', price: ap, qty: sellQty });
                        if (res && res.ok) {
                            if (res.remaining > 0) existingAskTicks.add(at);
                            sCursor = (sCursor + tries + 1) % sellers.length;
                            placed = true;
                            break;
                        }
                    }
                    if (!placed) sCursor = (sCursor + 1) % sellers.length;
                }
            }
        }

        _seedRealFutLiquidity(prodId, isActive = false, targetLevels = null) {
            if (this.isProductMarketClosed(prodId)) return;
            const book = this.futBooks[prodId];
            if (!book) return;
            const reqLevels = isActive ? clamp(Number(targetLevels) || this.activeFutLevels || 50, 1, MAX_BOOK_LEVELS) : 5;
            const cur = book.lastTradePrice || 15;
            const spotQuotes = this._getCrossMarketSpotQuotes(prodId);
            const spotIdx = spotQuotes.spotMid || this._multiMarketSpotAnchor(prodId) || cur;
            const basisPct = (cur - spotIdx) / Math.max(0.01, spotIdx);
            const anchor = Math.abs(basisPct) > 0.05
                ? round2(spotIdx + clamp(cur - spotIdx, -spotIdx * 0.04, spotIdx * 0.04))
                : cur;
            const bidQtyScale = basisPct > 0.02 ? Math.max(0.45, 1 - basisPct * 3) : (basisPct < -0.02 ? (1 + Math.min(1.6, -basisPct * 4)) : 1);
            const askQtyScale = basisPct < -0.02 ? Math.max(0.45, 1 + basisPct * 3) : (basisPct > 0.02 ? (1 + Math.min(1.6, basisPct * 4)) : 1);

            const bestAskTicks = book.bestAsk() != null ? toTicks(book.bestAsk()) : null;
            const bestBidTicks = book.bestBid() != null ? toTicks(book.bestBid()) : null;
            const anchorTicks = toTicks(anchor);
            const bidStartTicks = bestAskTicks != null ? Math.min(anchorTicks, bestAskTicks - 1) : anchorTicks;
            const askStartTicks = bestBidTicks != null ? Math.max(anchorTicks, bestBidTicks + 1) : anchorTicks;
            const minTicks = book.limitDownTicks != null
                ? book.limitDownTicks
                : Math.max(1, Math.min(toTicks(spotIdx * 0.90), bidStartTicks - Math.max(120, reqLevels + 20)));
            const maxTicks = book.limitUpTicks != null
                ? book.limitUpTicks
                : Math.max(minTicks + 1, Math.max(toTicks(spotIdx * 1.10), askStartTicks + Math.max(120, reqLevels + 20)));
            const downRoom = Math.max(1, bidStartTicks - minTicks);
            const upRoom = Math.max(1, maxTicks - askStartTicks);
            const pool = this.activeFutTraders.filter(a => a && a.status === 'ACTIVE' && a.cash >= 15);
            if (!pool.length) return;

            const existingBidTicks = new Set();
            for (let i = 0; i < book.bids.length; i++) if (book.bids[i].remaining > 0) existingBidTicks.add(book.bids[i].priceTicks);
            const existingAskTicks = new Set();
            for (let i = 0; i < book.asks.length; i++) if (book.asks[i].remaining > 0) existingAskTicks.add(book.asks[i].priceTicks);

            const bidTarget = isActive ? Math.min(reqLevels, downRoom) : Math.min(3, downRoom);
            const askTarget = isActive ? Math.min(reqLevels, upRoom) : Math.min(3, upRoom);
            const bidStep = !isActive
                ? Math.max(1, Math.floor((downRoom * 0.18) / Math.max(1, bidTarget)))
                : (reqLevels > 50 ? 1 : Math.max(1, Math.floor((downRoom * 0.94) / Math.max(1, bidTarget))));
            const askStep = !isActive
                ? Math.max(1, Math.floor((upRoom * 0.18) / Math.max(1, askTarget)))
                : (reqLevels > 50 ? 1 : Math.max(1, Math.floor((upRoom * 0.94) / Math.max(1, askTarget))));

            // 拆分买/卖两组活跃期货交易者，避免同账户自成交触发 STP 或反向意外平仓
            const bidPool = pool.filter((_, idx) => idx % 2 === 0);
            const askPool = pool.filter((_, idx) => idx % 2 === 1);
            const safeBids = bidPool.length ? bidPool : pool;
            const safeAsks = askPool.length ? askPool : pool;

            let bCursor = Math.floor(Math.random() * safeBids.length);
            const waitSellPm = book.pendingMarketOrders.some(o => o.side === 'sell' && o.remaining > 0);
            const waitSellOpp1 = book.asks.find(o => (o.pegMode === 'OPP_FAR' || o.pegMode === 'OPP_1') && o.remaining > 0);
            if (waitSellPm || waitSellOpp1) {
                let absorbBidTicks = waitSellOpp1
                    ? waitSellOpp1.priceTicks
                    : Math.max(minTicks, bidStartTicks - bidStep);
                if (!waitSellOpp1 && bestAskTicks != null) absorbBidTicks = Math.min(absorbBidTicks, bestAskTicks - 1);
                absorbBidTicks = clamp(absorbBidTicks, minTicks, maxTicks);
                if (absorbBidTicks >= 1) {
                    const absorbBp = fromTicks(absorbBidTicks);
                    const absorbQty = Math.max(20, Math.round(60 * bidQtyScale));
                    const maxIter = Math.min(safeBids.length, 32);
                    for (let k = 0; k < maxIter; k++) {
                        if (!book.pendingMarketOrders.some(o => o.side === 'sell' && o.remaining > 0) && !book.hasOpp1Orders('sell')) break;
                        const ag = safeBids[(bCursor + k) % safeBids.length];
                        const pos = ag.futPositions[prodId];
                        if (pos && pos.side === 'short') continue;
                        const marginRate = ag.leverageRange[0] + (ag.leverageRange[1] - ag.leverageRange[0]) * 0.5;
                        this._submitAgentFutOrder(ag, prodId, {
                            side: 'buy', type: 'LIMIT', tif: 'GTC', price: absorbBp, qty: absorbQty, positionAction: 'open', marginRate
                        });
                    }
                    bCursor = (bCursor + 1) % safeBids.length;
                }
            }
            let bLvl = 0;
            for (let bt = bidStartTicks - bidStep; bt >= minTicks && existingBidTicks.size < bidTarget; bt -= bidStep) {
                bLvl += 1;
                if (bestAskTicks != null && bt >= bestAskTicks) continue;
                if (existingBidTicks.has(bt)) continue;
                const bp = fromTicks(bt);
                const isDeep = bLvl > 50;
                const baseQty = !isActive ? (6 + bLvl * 2) : (isDeep ? (2 + Math.floor(Math.random() * 4)) : (18 + bLvl * 2 + Math.floor(Math.random() * 20)));
                const qty = Math.max(1, Math.round(baseQty * bidQtyScale));
                for (let tries = 0; tries < Math.min(safeBids.length, 24); tries++) {
                    const ag = safeBids[(bCursor + tries) % safeBids.length];
                    const pos = ag.futPositions[prodId];
                    if (pos && pos.side === 'short') continue;
                    const marginRate = ag.leverageRange[0] + (ag.leverageRange[1] - ag.leverageRange[0]) * 0.5;
                    const hasWaitSell = book.pendingMarketOrders.some(o => o.side === 'sell' && o.remaining > 0) || book.hasOpp1Orders('sell');
                    const res = this._submitAgentFutOrder(ag, prodId, {
                        side: 'buy', type: 'LIMIT', tif: hasWaitSell ? 'GTC' : 'POST_ONLY', price: bp, qty, positionAction: 'open', marginRate
                    });
                    if (res && res.ok) {
                        if (res.remaining > 0) existingBidTicks.add(bt);
                        bCursor = (bCursor + tries + 1) % safeBids.length;
                        break;
                    }
                }
            }

            let aCursor = Math.floor(Math.random() * safeAsks.length);
            const waitBuyPm = book.pendingMarketOrders.some(o => o.side === 'buy' && o.remaining > 0);
            const waitBuyOpp1 = book.bids.find(o => (o.pegMode === 'OPP_FAR' || o.pegMode === 'OPP_1') && o.remaining > 0);
            if (waitBuyPm || waitBuyOpp1) {
                let absorbAskTicks = waitBuyOpp1
                    ? waitBuyOpp1.priceTicks
                    : Math.min(maxTicks, askStartTicks + askStep);
                if (!waitBuyOpp1 && bestBidTicks != null) absorbAskTicks = Math.max(absorbAskTicks, bestBidTicks + 1);
                absorbAskTicks = clamp(absorbAskTicks, minTicks, maxTicks);
                if (absorbAskTicks >= 1 && absorbAskTicks <= maxTicks) {
                    const absorbAp = fromTicks(absorbAskTicks);
                    const absorbQty = Math.max(20, Math.round(60 * askQtyScale));
                    const maxIter = Math.min(safeAsks.length, 32);
                    for (let k = 0; k < maxIter; k++) {
                        if (!book.pendingMarketOrders.some(o => o.side === 'buy' && o.remaining > 0) && !book.hasOpp1Orders('buy')) break;
                        const ag = safeAsks[(aCursor + k) % safeAsks.length];
                        const pos = ag.futPositions[prodId];
                        if (pos && pos.side === 'long') continue;
                        const marginRate = ag.leverageRange[0] + (ag.leverageRange[1] - ag.leverageRange[0]) * 0.5;
                        this._submitAgentFutOrder(ag, prodId, {
                            side: 'sell', type: 'LIMIT', tif: 'GTC', price: absorbAp, qty: absorbQty, positionAction: 'open', marginRate
                        });
                    }
                    aCursor = (aCursor + 1) % safeAsks.length;
                }
            }
            let aLvl = 0;
            for (let at = askStartTicks + askStep; at <= maxTicks && existingAskTicks.size < askTarget; at += askStep) {
                aLvl += 1;
                if (bestBidTicks != null && at <= bestBidTicks) continue;
                if (existingAskTicks.has(at)) continue;
                const ap = fromTicks(at);
                const isDeep = aLvl > 50;
                const baseQty = !isActive ? (6 + aLvl * 2) : (isDeep ? (2 + Math.floor(Math.random() * 4)) : (18 + aLvl * 2 + Math.floor(Math.random() * 20)));
                const qty = Math.max(1, Math.round(baseQty * askQtyScale));
                for (let tries = 0; tries < Math.min(safeAsks.length, 24); tries++) {
                    const ag = safeAsks[(aCursor + tries) % safeAsks.length];
                    const pos = ag.futPositions[prodId];
                    if (pos && pos.side === 'long') continue;
                    const marginRate = ag.leverageRange[0] + (ag.leverageRange[1] - ag.leverageRange[0]) * 0.5;
                    const hasWaitBuy = book.pendingMarketOrders.some(o => o.side === 'buy' && o.remaining > 0) || book.hasOpp1Orders('buy');
                    const res = this._submitAgentFutOrder(ag, prodId, {
                        side: 'sell', type: 'LIMIT', tif: hasWaitBuy ? 'GTC' : 'POST_ONLY', price: ap, qty, positionAction: 'open', marginRate
                    });
                    if (res && res.ok) {
                        if (res.remaining > 0) existingAskTicks.add(at);
                        aCursor = (aCursor + tries + 1) % safeAsks.length;
                        break;
                    }
                }
            }
        }

        // ====== 主驱动循环（240 人 12 类角色 O(batch) 预索引高频调度） ======
        tick(dtSec) {
            this.simTimeMs += dtSec * 1000;
            this._maybeSpawnRegionNews();

            const activeSpotProd = this._getActiveSpotProd();
            const activeFutProd = this.game.currentFutureProductId || 'wheat';
            const allSpotProds = this.game.getAllMarketProductIds();
            const allFutProds = this.game.getAllFuturesProductIds();
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];

            // 1. 增量维护活跃订单簿真实报价与最高 500 档深度
            if (this.simTimeMs - this._lastMerchantMs >= 650) {
                this._lastMerchantMs = this.simTimeMs;
                markets.forEach(m => this._maintainRealSpotQuotes(m.id, activeSpotProd));
                this._maintainRealFutQuotes(activeFutProd);

                for (let k = 0; k < 2 && allSpotProds.length; k++) {
                    const pid = allSpotProds[(this._bgSpotCursor + k) % allSpotProds.length];
                    if (pid !== activeSpotProd) {
                        const m = markets[(this._bgSpotCursor + k) % markets.length];
                        if (m) this._maintainRealSpotQuotes(m.id, pid);
                    }
                }
                this._bgSpotCursor = (this._bgSpotCursor + 2) % Math.max(1, allSpotProds.length);

                if (allFutProds.length) {
                    const fpid = allFutProds[this._bgFutCursor % allFutProds.length];
                    if (fpid !== activeFutProd) this._maintainRealFutQuotes(fpid);
                    this._bgFutCursor = (this._bgFutCursor + 1) % allFutProds.length;
                }
                this._runTradeParityAndStateReserve(activeSpotProd);
            }

            // 2. 活跃品种多智能体并发博弈（每区域 2-3 笔现货，期货 3-4 笔）
            markets.forEach(m => {
                this._runAgentSpotRound(m.id, activeSpotProd, false);
                this._runAgentSpotRound(m.id, activeSpotProd, false);
            });
            this._runAgentFutRound(activeFutProd, false);
            this._runAgentFutRound(activeFutProd, false);
            this._runAgentFutRound(activeFutProd, false);

            // 3. 临近交割日（<=2天）主动备货或平仓收敛，外加 40 位专职市场套利者双边限价挂单与正向/反向套利
            this._runPreDeliveryConvergence(activeFutProd);
            this._runArbitrageur(activeSpotProd, activeFutProd);
            if (activeSpotProd !== activeFutProd) this._runArbitrageur(activeFutProd, activeFutProd);
            if (allFutProds.length) {
                const bgFut = allFutProds[this._bgFutCursor % allFutProds.length];
                if (bgFut !== activeFutProd) this._runArbitrageur(bgFut, bgFut);
            }

            // 4. 持续推进排队中的市价/强平单（市场最远对手价限价单自动追价直至全部成交），更新风险指标
            Object.values(this.spotBooks).forEach(sb => {
                if ((sb.pendingMarketOrders && sb.pendingMarketOrders.length > 0) || sb.hasOpp1Orders()) {
                    sb.sweepPendingMarketOrders();
                }
            });
            Object.entries(this.futBooks).forEach(([pid, fb]) => {
                const hasPending = fb.pendingMarketOrders && fb.pendingMarketOrders.length > 0;
                const hasOpp1 = fb.hasOpp1Orders();
                if (hasPending || hasOpp1) {
                    const hasLiqBuy = (fb.pendingMarketOrders || []).some(o => o.isLiquidation && o.side === 'buy' && o.remaining > 0)
                        || fb.bids.some(o => (o.pegMode === 'OPP_FAR' || o.pegMode === 'OPP_1') && o.isLiquidation && o.remaining > 0);
                    const hasLiqSell = (fb.pendingMarketOrders || []).some(o => o.isLiquidation && o.side === 'sell' && o.remaining > 0)
                        || fb.asks.some(o => (o.pegMode === 'OPP_FAR' || o.pegMode === 'OPP_1') && o.isLiquidation && o.remaining > 0);
                    if ((hasLiqBuy && fb.asks.length === 0) || (hasLiqSell && fb.bids.length === 0)) {
                        this._seedRealFutLiquidity(pid, true, Math.max(20, this.activeFutLevels || 50));
                    }
                    fb.sweepPendingMarketOrders();
                }
            });

            this._updateAllMarkPrices();
            if (this.simTimeMs - this._lastRiskMs >= 350) {
                this._lastRiskMs = this.simTimeMs;
                this._checkAgentLiquidationsAndBankruptcy();
            }

            const afBook = this.futBooks[activeFutProd];
            if (afBook && (afBook.countDistinctLevels('buy', 10) < 10 || afBook.countDistinctLevels('sell', 10) < 10)) {
                this._seedRealFutLiquidity(activeFutProd, true, Math.max(50, this.activeFutLevels || 50));
                this._updateAllMarkPrices();
            }

            this._syncAllPricesToGame();
        }

        _maintainRealSpotQuotes(marketId, prodId) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return;
            const cur = book.lastTradePrice || 15;
            const activeSpotProd = this._getActiveSpotProd();
            const isActiveBook = prodId === activeSpotProd || prodId === (this.game.currentFutureProductId || 'wheat');
            const reqLevels = isActiveBook ? clamp(this.activeSpotLevels || 50, 1, MAX_BOOK_LEVELS) : 4;
            const tol = Math.max(reqLevels + 80, Math.round(cur * 0.12 * TICK_SCALE));
            const pool = this.agentsByMarket[marketId] || [];

            const sample = Math.min(8, pool.length);
            for (let i = 0; i < sample; i++) {
                const ag = pool[Math.floor(Math.random() * pool.length)];
                if (!ag || ag.status !== 'ACTIVE') continue;
                book.cancelByOwner(ag.agentId, null, o =>
                    this.simTimeMs - o.ts > (o.isArb ? 25000 : 50000) || Math.abs(o.priceTicks - toTicks(cur)) > tol,
                    'QUOTE_REFRESH'
                );
            }

            const minLevels = isActiveBook ? Math.min(reqLevels, Math.max(32, Math.floor(reqLevels * 0.72))) : 4;
            if (book.countDistinctLevels('buy', reqLevels) < minLevels || book.countDistinctLevels('sell', reqLevels) < minLevels) {
                this._seedRealBookLiquidity(marketId, prodId, isActiveBook, reqLevels);
            }
        }

        _maintainRealFutQuotes(prodId) {
            const book = this.futBooks[prodId];
            if (!book) return;
            const cur = book.lastTradePrice || 15;
            const spotIdx = this._multiMarketSpotAnchor(prodId) || cur;
            const basisPct = (cur - spotIdx) / Math.max(0.01, spotIdx);
            const isActiveBook = prodId === (this.game.currentFutureProductId || 'wheat');
            const reqLevels = isActiveBook ? clamp(this.activeFutLevels || 50, 1, MAX_BOOK_LEVELS) : 4;
            const tol = Math.max(reqLevels + 80, Math.round(spotIdx * 0.12 * TICK_SCALE));
            const spotTicks = toTicks(spotIdx);
            const maxBidTicks = toTicks(spotIdx * 1.035);
            const minAskTicks = toTicks(spotIdx * 0.965);
            const pool = this.activeFutTraders;

            const sample = Math.min(isActiveBook || Math.abs(basisPct) > 0.04 ? 24 : 12, pool.length);
            for (let i = 0; i < sample; i++) {
                const ag = pool[Math.floor(Math.random() * pool.length)];
                if (!ag || ag.status !== 'ACTIVE') continue;
                book.cancelByOwner(ag.agentId, null, o => {
                    const overBid = basisPct > 0.03 && o.side === 'buy' && o.priceTicks > maxBidTicks;
                    const underAsk = basisPct < -0.03 && o.side === 'sell' && o.priceTicks < minAskTicks;
                    const tooFarFromSpot = Math.abs(o.priceTicks - spotTicks) > tol;
                    return this.simTimeMs - o.ts > (o.isArb ? 20000 : 45000) || tooFarFromSpot || overBid || underAsk;
                }, 'QUOTE_REFRESH');
            }
            const minLevels = isActiveBook ? Math.min(reqLevels, Math.max(32, Math.floor(reqLevels * 0.72))) : 4;
            if (book.countDistinctLevels('buy', reqLevels) < minLevels || book.countDistinctLevels('sell', reqLevels) < minLevels) {
                this._seedRealFutLiquidity(prodId, isActiveBook, reqLevels);
            }
        }

        _runAgentSpotRound(marketId, prodId, forceActive = false) {
            if (this.isProductMarketClosed(prodId)) return;
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            const pool = this.agentsByMarket[marketId];
            if (!book || !pool || !pool.length) return;
            const agent = pool[Math.floor(Math.random() * pool.length)];
            if (!agent || agent.status !== 'ACTIVE') return;
            if (!forceActive && this.simTimeMs < agent.nextDecisionAt) return;
            agent.nextDecisionAt = this.simTimeMs + agent.reactionMs * (0.55 + Math.random() * 0.9);

            const key = this._bookKey(marketId, prodId);
            const cur = book.lastTradePrice || 15;
            const ev = this.regionEvents[marketId];
            const newsBias = ev ? ev.bias : 0;
            const trend = ((this.emaShort[key] || cur) - (this.emaLong[key] || cur)) / Math.max(0.01, this.emaLong[key] || cur);

            let buyProb = 0.5 + newsBias * 3.0 + clamp(trend * 8, -0.22, 0.22);
            if (agent.type === 'farmer' && !this.game.isSupplyItem?.(prodId)) buyProb = 0.22;
            else if (agent.type === 'processor') {
                const inv = agent.availInventory(prodId);
                buyProb = inv < 35 ? 0.90 : 0.62;
            } else if (agent.type === 'market_maker') {
                // 合规做市商库存偏斜报价：库存过多倾向卖出，库存偏少倾向买入
                const inv = agent.availInventory(prodId);
                buyProb = clamp(0.5 + (80 - inv) * 0.004, 0.20, 0.80);
            } else if (agent.type === 'hft') {
                const imb = book.imbalance(5);
                buyProb = clamp(0.5 + (imb - 0.5) * 0.65, 0.20, 0.80);
            } else if (agent.type === 'cta') {
                buyProb = clamp(0.5 + trend * 12, 0.12, 0.88);
            } else if (agent.type === 'hedge_fund') {
                const yEst = agent.perceivedYield || 1.0;
                buyProb = clamp(0.5 + (1 - yEst) * 0.9 + newsBias * 3.5, 0.15, 0.85);
            } else if (agent.type === 'pension') {
                const baseCost = this._getProdBaseCost(prodId);
                buyProb = cur < baseCost * 1.15 ? 0.78 : (cur > baseCost * 1.45 ? 0.30 : 0.52);
            } else if (agent.type === 'bank_desk') {
                buyProb = clamp(0.5 - trend * 4, 0.30, 0.70);
            }
            const side = Math.random() < clamp(buyProb, 0.12, 0.88) ? 'buy' : 'sell';
            const qty = agent.type === 'bank_desk' ? (18 + Math.floor(Math.random() * 48))
                : agent.type === 'hft' ? (6 + Math.floor(Math.random() * 18))
                : Math.max(5, Math.floor(12 + Math.random() * 44));

            if (agent.type === 'market_maker' || agent.type === 'bank_desk' || agent.type === 'pension') {
                const bb = book.bestBid() || cur;
                const ba = book.bestAsk() || cur;
                const skew = agent.type === 'market_maker' ? clamp((agent.availInventory(prodId) - 80) * 0.0005, -0.02, 0.02) : 0;
                const rawPx = side === 'buy'
                    ? bb * (1 - skew) - 0.01
                    : ba * (1 - skew) + 0.01;
                const px = clamp(round2(rawPx), book.limitDown || 0.05, book.limitUp || 999999);
                this._submitAgentSpotOrder(agent, marketId, prodId, { side, type: 'LIMIT', tif: 'POST_ONLY', price: px, qty });
            } else if (Math.random() < 0.42 || forceActive || (agent.type === 'processor' && agent.availInventory(prodId) < 25)) {
                this._submitAgentSpotOrder(agent, marketId, prodId, { side, type: 'MARKET', tif: 'IOC', qty });
            } else {
                const bb = book.bestBid() || cur;
                const ba = book.bestAsk() || cur;
                const px = side === 'buy'
                    ? clamp(round2(bb + (Math.random() - 0.35) * 0.008 * cur), book.limitDown || 0.05, book.limitUp || 999999)
                    : clamp(round2(ba - (Math.random() - 0.35) * 0.008 * cur), book.limitDown || 0.05, book.limitUp || 999999);
                this._submitAgentSpotOrder(agent, marketId, prodId, { side, type: 'LIMIT', tif: 'GTC', price: px, qty });
            }
        }

        _runAgentFutRound(prodId, forceActive = false) {
            if (this.isProductMarketClosed(prodId)) return;
            const book = this.futBooks[prodId];
            const pool = this.activeFutTraders;
            if (!book || !pool.length) return;
            const agent = pool[Math.floor(Math.random() * pool.length)];
            if (!agent || agent.status !== 'ACTIVE') return;

            const fkey = 'FUT|' + prodId;
            const cur = book.lastTradePrice || 15;
            const fBid = book.bestBid();
            const fAsk = book.bestAsk();
            const spotQuotes = this._getCrossMarketSpotQuotes(prodId);
            const spotIdx = spotQuotes.spotMid || this._multiMarketSpotAnchor(prodId) || cur;
            const basisPct = (cur - spotIdx) / Math.max(0.01, spotIdx);
            if (!forceActive && Math.abs(basisPct) <= 0.035 && this.simTimeMs < agent.nextDecisionAt) return;
            agent.nextDecisionAt = this.simTimeMs + agent.reactionMs * (Math.abs(basisPct) > 0.035 ? 0.3 : (0.5 + Math.random() * 0.85));

            // 严禁引用 markPrice：做市商与各模拟角色直接对比四大市场真实最低/最高现货价与期货盘口
            const dynFloor = this.futuresState[prodId]?.dynamicMarginRate || 0.10;
            const rawMargin = agent.leverageRange[0] + Math.random() * (agent.leverageRange[1] - agent.leverageRange[0]);
            const mRate = Math.max(dynFloor, rawMargin);
            const cheapest = spotQuotes.cheapestBuy;
            const richest = spotQuotes.richestSell;
            const isSpotArbRole = agent.type === 'market_maker' || agent.type === 'arbitrageur' || agent.type === 'bank_desk' || agent.type === 'merchant' || agent.type === 'hedge_fund' || agent.type === 'fund' || agent.type === 'processor' || agent.type === 'farmer';

            // 情况一：期货高于最便宜现货 -> 买最便宜市场现货 + 期货开空单
            if (isSpotArbRole && cheapest && (cur > cheapest.effAsk * 1.002 || (fBid != null && fBid > cheapest.effAsk))) {
                const pairUnit = cheapest.ask * (1 + cheapest.takerFee) + Math.max(cheapest.effAsk, cur) * (mRate + EXCHANGE_FEES.futures.taker);
                const pairQty = Math.min(160, Math.floor((agent.cash * 0.25) / Math.max(0.1, pairUnit)));
                if (pairQty >= 10) {
                    const sRes = this._submitAgentSpotOrder(agent, cheapest.market.id, prodId, {
                        side: 'buy', type: 'LIMIT', tif: 'IOC', price: cheapest.ask, qty: pairQty, isArb: true
                    });
                    const futQty = (sRes && sRes.filled >= 10) ? sRes.filled : (agent.type === 'market_maker' || agent.type === 'bank_desk' || agent.type === 'arbitrageur' ? pairQty : 0);
                    if (futQty >= 10) {
                        const fShortPx = Math.max(0.05, round2(Math.max(cheapest.effAsk * 1.001, (fBid != null && fBid > cheapest.effAsk) ? fBid : (fAsk || cur))));
                        this._submitAgentFutOrder(agent, prodId, {
                            side: 'sell', type: 'LIMIT', tif: (fBid != null && fBid >= fShortPx) ? 'IOC' : 'GTC',
                            price: fShortPx, qty: futQty, positionAction: 'open', marginRate: mRate, isArb: true
                        });
                        agent.lastAction = `现货套利 买${cheapest.market.shortName || cheapest.market.id}${sRes?.filled || 0}+空期${futQty}@¥${fShortPx.toFixed(2)}`;
                        return;
                    }
                }
            }

            // 情况二：最高价现货高于期货且自有现货库存 -> 卖出现货 + 期货开多买回同样或更多数量 (1.0x~1.35x)
            if (isSpotArbRole && richest && agent.availInventory(prodId) >= 10 && (richest.effBid > cur * 1.002 || (fAsk != null && richest.effBid > fAsk))) {
                const sellQty = Math.min(160, agent.availInventory(prodId));
                const sRes = this._submitAgentSpotOrder(agent, richest.market.id, prodId, {
                    side: 'sell', type: 'LIMIT', tif: 'IOC', price: richest.bid, qty: sellQty, isArb: true
                });
                if (sRes && sRes.filled >= 10) {
                    const buyBackMult = 1.0 + Math.random() * 0.35;
                    const desiredLong = Math.max(sRes.filled, Math.round(sRes.filled * buyBackMult));
                    const fLongPx = Math.max(0.05, round2(Math.min(richest.effBid * 0.999, (fAsk != null && fAsk < richest.effBid) ? fAsk : (fBid || cur))));
                    this._submitAgentFutOrder(agent, prodId, {
                        side: 'buy', type: 'LIMIT', tif: (fAsk != null && fAsk <= fLongPx) ? 'IOC' : 'GTC',
                        price: fLongPx, qty: desiredLong, positionAction: 'open', marginRate: mRate, isArb: true
                    });
                    agent.lastAction = `反向现货套利 卖${richest.market.shortName || richest.market.id}${sRes.filled}+多期${desiredLong}@¥${fLongPx.toFixed(2)}`;
                    return;
                }
            }

            const trend = ((this.emaShort[fkey] || cur) - (this.emaLong[fkey] || cur)) / Math.max(0.01, this.emaLong[fkey] || cur);
            // 更新延迟/带噪气候新闻感知与情绪指标 (FOMO / Panic)
            if (this.macroEnv?.macroNews?.length && (agent.type === 'fund' || agent.type === 'retail' || agent.type === 'hedge_fund' || agent.type === 'cta')) {
                const newsList = this.macroEnv.macroNews;
                for (let ni = newsList.length - 1; ni >= 0; ni--) {
                    const n = newsList[ni];
                    if (n.newsId <= (agent.lastSeenNewsId || 0)) break;
                    if (this.simTimeMs - n.publishedTick >= (agent.newsDelayTicks || 800)) {
                        const noise = this._macroPrng ? this._macroPrng.nextGaussian(0, agent.estimationNoiseStd || 0.04) : 0;
                        agent.perceivedYield = clamp(n.trueYieldEstimate + noise, 0.65, 1.35);
                        agent.lastSeenNewsId = n.newsId;
                        break;
                    }
                }
            }
            agent.sentiment = clamp((agent.sentiment || 0) * 0.90 + clamp(trend * 12, -0.45, 0.45), -1, 1);

            let strategyAdj = 0;
            const sub = agent.specSubtype || 'trend';
            const fomoTh = agent.specParams?.fomoThreshold || 0.025;
            const herding = (agent.type === 'fund' || agent.type === 'retail') &&
                sub !== 'trend' &&
                Math.abs(trend) > fomoTh &&
                Math.abs(agent.sentiment) > 0.45 &&
                Math.random() < (agent.specParams?.herdSusceptibility || 0.25);

            if (agent.type === 'market_maker') {
                const pos = agent.futPositions[prodId];
                const netQty = pos ? (pos.side === 'long' ? pos.qty : -pos.qty) : 0;
                strategyAdj = clamp(-netQty / 900, -0.24, 0.24);
            } else if (agent.type === 'hft') {
                const imb = book.imbalance(5);
                strategyAdj = clamp((imb - 0.5) * 0.45 - trend * 4, -0.25, 0.25);
            } else if (agent.type === 'cta') {
                strategyAdj = clamp(trend * 14, -0.26, 0.26);
            } else if (agent.type === 'hedge_fund') {
                const stu = this.macroEnv?.stockToUseDays || 60;
                const yEst = agent.perceivedYield || 1.0;
                const estFair = spotIdx * Math.pow(1 / Math.max(0.6, yEst), 0.42) * clamp(1.14 - (stu - 60) * 0.0012, 0.92, 1.10);
                strategyAdj = clamp(((estFair - cur) / Math.max(0.1, estFair)) * 7, -0.26, 0.26);
            } else if (agent.type === 'processor') {
                strategyAdj = cur < spotIdx * 1.02 ? 0.20 : -0.04;
            } else if (agent.type === 'pension') {
                const baseCost = this._getProdBaseCost(prodId);
                strategyAdj = cur < baseCost * 1.18 ? 0.22 : (cur > baseCost * 1.50 ? -0.14 : 0.04);
            } else if (agent.type === 'bank_desk') {
                strategyAdj = -clamp(basisPct * 12, -0.24, 0.24);
            } else if (herding) {
                strategyAdj = agent.sentiment > 0 ? 0.20 : -0.20;
            } else if (sub === 'fundamental') {
                const stu = this.macroEnv?.stockToUseDays || 60;
                const yEst = agent.perceivedYield || 1.0;
                const estFair = spotIdx * Math.pow(1 / Math.max(0.6, yEst), 0.35) * clamp(1.12 - (stu - 60) * 0.001, 0.94, 1.08);
                strategyAdj = clamp(((estFair - cur) / Math.max(0.1, estFair)) * 6, -0.22, 0.22);
            } else if (sub === 'mean_reversion') {
                strategyAdj = -clamp(trend * 11, -0.22, 0.22);
            } else if (sub === 'noise') {
                strategyAdj = (Math.random() - 0.5) * 0.24;
            } else {
                strategyAdj = clamp(trend * 10, -0.22, 0.22);
            }

            if (basisPct > 0.02 && strategyAdj > 0) strategyAdj = basisPct > 0.04 ? 0 : strategyAdj * 0.35;
            if (basisPct < -0.02 && strategyAdj < 0) strategyAdj = basisPct < -0.04 ? 0 : strategyAdj * 0.35;

            const basisStrength = (agent.style === 'basis_arb' || agent.style === 'value' || agent.type === 'arbitrageur' || agent.type === 'bank_desk' || agent.type === 'hedge_fund' || sub === 'fundamental') ? 16 : 9;
            const buyProb = 0.5 + strategyAdj - clamp(basisPct * basisStrength, -0.46, 0.46);
            const side = Math.random() < clamp(buyProb, 0.04, 0.96) ? 'buy' : 'sell';

            const pos = agent.futPositions[prodId];
            const stretchedProfit = pos && ((pos.side === 'long' && basisPct > 0.025) || (pos.side === 'short' && basisPct < -0.025));
            const closeProb = stretchedProfit ? 0.90 : 0.60;
            const shouldClose = pos && pos.qty >= 5 && ((pos.side === 'long' && side === 'sell' && Math.random() < closeProb) || (pos.side === 'short' && side === 'buy' && Math.random() < closeProb));
            const marginRate = mRate;
            const qty = shouldClose ? Math.min(pos.qty, 15 + Math.floor(Math.random() * 45)) : (15 + Math.floor(Math.random() * 55));

            if (Math.random() < (Math.abs(basisPct) > 0.03 ? 0.62 : 0.44) || forceActive) {
                const iocPx = side === 'buy'
                    ? round2(Math.min(spotIdx * 1.045, Math.max(cur * 1.025, (book.bestAsk() || spotIdx) * 1.015)))
                    : Math.max(0.05, round2(Math.max(spotIdx * 0.955, Math.min(cur * 0.975, (book.bestBid() || spotIdx) * 0.985))));
                this._submitAgentFutOrder(agent, prodId, {
                    side, type: 'LIMIT', tif: 'IOC',
                    price: clamp(iocPx, book.limitDown || 0.05, book.limitUp || 999999),
                    qty,
                    positionAction: shouldClose ? 'close' : 'open',
                    marginRate
                });
            } else {
                const ref = side === 'buy' ? (book.bestBid() || cur) : (book.bestAsk() || cur);
                let px = clamp(round2(ref + (Math.random() - 0.5) * 0.008 * spotIdx), Math.max(book.limitDown || 0.05, round2(spotIdx * 0.94)), Math.min(book.limitUp || 999999, round2(spotIdx * 1.06)));
                if (basisPct > 0.025 && side === 'sell') {
                    px = Math.max(round2(spotIdx * 1.005), Math.min(book.bestAsk() || cur, round2(cur * 0.996)));
                } else if (basisPct < -0.025 && side === 'buy') {
                    px = Math.min(round2(spotIdx * 0.995), Math.max(book.bestBid() || cur, round2(cur * 1.004)));
                }
                this._submitAgentFutOrder(agent, prodId, {
                    side, type: 'LIMIT', tif: 'GTC', price: px, qty,
                    positionAction: shouldClose ? 'close' : 'open',
                    marginRate
                });
            }
        }

        // ====== 真实期现套利引擎（40 位专职市场套利者）：现货<期货时优先挑选最高额度差价市场双边挂单买现货+空期货 ======
        _runArbitrageur(spotProdId, futProdId) {
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            if (!markets.length) return;
            const futClosed = this.isProductMarketClosed(futProdId);
            const spotClosed = this.isProductMarketClosed(spotProdId);
            if (futClosed) {
                if (!spotClosed && spotProdId !== futProdId) {
                    let sBuyM = null, sSellM = null, sMin = Infinity, sMax = -Infinity;
                    markets.forEach(m => {
                        const b = this.spotBooks[this._bookKey(m.id, spotProdId)];
                        if (!b) return;
                        const a1 = b.bestAsk();
                        const b1 = b.bestBid();
                        const t = m.transportCostRate || 0;
                        if (a1 != null && a1 * (1 + t) < sMin) { sMin = a1 * (1 + t); sBuyM = m; }
                        if (b1 != null && b1 * (1 - t) > sMax) { sMax = b1 * (1 - t); sSellM = m; }
                    });
                    if (sBuyM && sSellM && sBuyM.id !== sSellM.id && sMax - sMin > sMin * 0.025) {
                        const pool = this.activeArbitrageurs.concat(this.activeFunds).filter(a => a.availInventory(spotProdId) >= 10);
                        if (pool.length) {
                            const f = pool[Math.floor(Math.random() * pool.length)];
                            const q = Math.min(f.availInventory(spotProdId), 35);
                            this._submitAgentSpotOrder(f, sSellM.id, spotProdId, { side: 'sell', type: 'MARKET', tif: 'IOC', qty: q, isArb: true });
                            this._submitAgentSpotOrder(f, sBuyM.id, spotProdId, { side: 'buy', type: 'MARKET', tif: 'IOC', qty: q, isArb: true });
                        }
                    }
                }
                return;
            }
            const fBook = this.futBooks[futProdId];
            if (!fBook) return;

            const fBid = fBook.bestBid();
            const fAsk = fBook.bestAsk();
            const fLast = fBook.lastTradePrice || 15;
            const spotIdx = this._multiMarketSpotAnchor(futProdId) || fLast;
            const fairIdx = this.computeCostOfCarryFairPrice(futProdId, spotIdx, 5);
            const basisPct = (fLast - fairIdx) / Math.max(0.01, fairIdx);
            const futMakerFee = EXCHANGE_FEES.futures.maker;
            const futTakerFee = EXCHANGE_FEES.futures.taker;

            let bestBuyM = null, bestSellM = null;
            let minBuyEff = Infinity, maxSellEff = -Infinity;
            let minBuyAsk = null, maxSellBid = null;
            const limitOpps = [];

            markets.forEach(m => {
                const b = this.spotBooks[this._bookKey(m.id, futProdId)];
                if (!b) return;
                const a1 = b.bestAsk();
                const b1 = b.bestBid();
                const sLast = b.lastTradePrice || 15;
                const tFee = (m.transportCostRate || 0) + EXCHANGE_FEES.spot.taker;
                const mFee = (m.transportCostRate || 0) + EXCHANGE_FEES.spot.maker;

                if (a1 != null && a1 * (1 + tFee) < minBuyEff) { minBuyEff = a1 * (1 + tFee); minBuyAsk = a1; bestBuyM = m; }
                if (b1 != null && b1 * (1 - tFee) > maxSellEff) { maxSellEff = b1 * (1 - tFee); maxSellBid = b1; bestSellM = m; }

                // 评估该现货市场相对期货的最高额净挂单差价（现货低于期货即参与买现空期）
                const spotRef = a1 != null ? a1 : (sLast != null ? sLast : b1);
                const futRef = fAsk != null ? fAsk : (fBid != null ? fBid : fLast);
                if (spotRef != null && futRef != null && spotRef < futRef) {
                    let rawBid = b1 != null ? b1 : round2(spotRef - 0.01);
                    if (a1 != null && rawBid + 0.01 < a1) rawBid = round2(rawBid + 0.01);
                    else if (a1 != null && rawBid >= a1) rawBid = round2(a1 - 0.01);
                    const spotBuyPx = clamp(rawBid, b.limitDown || 0.05, b.limitUp || 999999);

                    const rawFutAsk = fAsk != null ? fAsk : (fBid != null ? round2(fBid + 0.01) : round2(fLast + 0.01));
                    const futShortPx = clamp(rawFutAsk, fBook.limitDown || 0.05, fBook.limitUp || 999999);

                    const netSpread = futShortPx * (1 - futMakerFee) - spotBuyPx * (1 + mFee);
                    if (netSpread > 0 && spotBuyPx < futShortPx) {
                        limitOpps.push({ market: m, book: b, spotBuyPx, futShortPx, spotFee: mFee, netSpread });
                    }
                }
            });

            // A. 主机制：限价双边挂单期现套利（锁定差价最大的现货市场，同时挂现货买单 + 期货空单）
            if (limitOpps.length) {
                limitOpps.sort((x, y) => y.netSpread - x.netSpread);
                const bestOpp = limitOpps[0];
                const arbCandidates = this.activeArbitrageurs.length
                    ? this.activeArbitrageurs
                    : (this.activeFunds.length ? this.activeFunds : this.activeMerchants);

                const eligible = [];
                const startIdx = Math.floor(Math.random() * Math.max(1, arbCandidates.length));
                for (let i = 0; i < arbCandidates.length && eligible.length < 5; i++) {
                    const arb = arbCandidates[(startIdx + i) % arbCandidates.length];
                    if (!arb || arb.status !== 'ACTIVE' || arb.cash < 40) continue;
                    const existingPos = arb.futPositions[futProdId];
                    if (existingPos && existingPos.side === 'long' && existingPos.qty > 0) continue;
                    // 限制单套利者在同一合约上的未成交套利挂单数，避免无限堆单
                    let openSpotArb = 0;
                    for (let j = 0; j < bestOpp.book.bids.length; j++) {
                        const o = bestOpp.book.bids[j];
                        if (o.ownerId === arb.agentId && o.isArb && o.remaining > 0) openSpotArb += 1;
                    }
                    if (openSpotArb >= 2) continue;
                    eligible.push(arb);
                }

                eligible.forEach((arb, k) => {
                    const sPx = clamp(round2(bestOpp.spotBuyPx - k * 0.01), bestOpp.book.limitDown || 0.05, bestOpp.book.limitUp || 999999);
                    const fPx = clamp(round2(bestOpp.futShortPx + k * 0.01), fBook.limitDown || 0.05, fBook.limitUp || 999999);
                    if (!(fPx * (1 - futMakerFee) > sPx * (1 + bestOpp.spotFee))) return;

                    const marginRate = 0.18;
                    const unitTotalCash = sPx * (1 + bestOpp.spotFee) + fPx * (marginRate + futMakerFee);
                    const pairQty = Math.min(180, Math.floor((arb.cash * 0.30) / Math.max(0.1, unitTotalCash)));
                    if (pairQty < 2) return;

                    const sRes = this._submitAgentSpotOrder(arb, bestOpp.market.id, futProdId, {
                        side: 'buy', type: 'LIMIT', tif: 'GTC', price: sPx, qty: pairQty, isArb: true
                    });
                    if (sRes && (sRes.ok || sRes.filled > 0)) {
                        const fRes = this._submitAgentFutOrder(arb, futProdId, {
                            side: 'sell', type: 'LIMIT', tif: 'GTC', price: fPx, qty: pairQty,
                            positionAction: 'open', marginRate, isArb: true, isFullBudget: true
                        });
                        if (fRes && (fRes.ok || fRes.filled > 0)) {
                            arb.lastAction = `挂单套利 买${bestOpp.market.shortName || bestOpp.market.id}@¥${sPx.toFixed(2)}+空期@¥${fPx.toFixed(2)} (差¥${(fPx - sPx).toFixed(2)})`;
                        }
                    }
                });

                // 价差足够大时，做市商/投行/粮商/对冲基金同步参与买最便宜现货 + 期货挂空单
                if (bestOpp.netSpread > bestOpp.spotBuyPx * 0.008) {
                    const extraPool = (this.activeMarketMakers || []).concat(this.activeBankDesks || [], this.activeMerchants || [], this.activeHedgeFunds || [])
                        .filter(a => a && a.status === 'ACTIVE' && a.cash >= 40);
                    const exStart = Math.floor(Math.random() * Math.max(1, extraPool.length));
                    for (let e = 0; e < Math.min(3, extraPool.length); e++) {
                        const ag = extraPool[(exStart + e) % extraPool.length];
                        const existingPos = ag.futPositions[futProdId];
                        if (existingPos && existingPos.side === 'long' && existingPos.qty > 0) continue;
                        const sPx = clamp(round2(bestOpp.spotBuyPx), bestOpp.book.limitDown || 0.05, bestOpp.book.limitUp || 999999);
                        const fPx = clamp(round2(bestOpp.futShortPx), fBook.limitDown || 0.05, fBook.limitUp || 999999);
                        if (!(fPx * (1 - futMakerFee) > sPx * (1 + bestOpp.spotFee))) continue;
                        const marginRate = 0.18;
                        const unitTotalCash = sPx * (1 + bestOpp.spotFee) + fPx * (marginRate + futMakerFee);
                        const pairQty = Math.min(150, Math.floor((ag.cash * 0.22) / Math.max(0.1, unitTotalCash)));
                        if (pairQty < 2) continue;
                        const sRes = this._submitAgentSpotOrder(ag, bestOpp.market.id, futProdId, {
                            side: 'buy', type: 'LIMIT', tif: 'GTC', price: sPx, qty: pairQty, isCrossArb: true
                        });
                        if (sRes && (sRes.ok || sRes.filled > 0)) {
                            this._submitAgentFutOrder(ag, futProdId, {
                                side: 'sell', type: 'LIMIT', tif: 'GTC', price: fPx, qty: pairQty,
                                positionAction: 'open', marginRate, isCrossArb: true, isFullBudget: true
                            });
                            ag.lastAction = `联动套利 买${bestOpp.market.shortName || bestOpp.market.id}@¥${sPx.toFixed(2)}+空期@¥${fPx.toFixed(2)}`;
                        }
                    }
                }
            }

            // B. 吃单正向期现套利 (Cash-and-Carry): 期货买一明显高于最便宜现货含费卖一 -> 买现货 + 限价 IOC 空期货（绝不低于现货锚砸盘！）
            if (bestBuyM && fBid != null && fBid * (1 - futTakerFee) > minBuyEff * 1.006) {
                const takerPool = this.activeArbitrageurs.concat(this.activeMarketMakers || [], this.activeBankDesks || [], this.activeHedgeFunds || [], this.activeMerchants, this.activeFunds);
                const maxPicks = basisPct > 0.05 ? 4 : (basisPct > 0.02 ? 3 : 2);
                const picks = Math.min(maxPicks, takerPool.length);
                const futMinSellPx = Math.max(0.05, round2(Math.max(minBuyEff * 1.004, spotIdx * 1.002)));
                for (let t = 0; t < picks; t++) {
                    const arb = takerPool[Math.floor(Math.random() * takerPool.length)];
                    if (!arb || arb.status !== 'ACTIVE' || arb.cash < 30) continue;
                    const qty = Math.min(200, Math.floor((arb.cash * 0.25) / Math.max(1, minBuyAsk * 1.3)));
                    if (qty >= 2) {
                        const sRes = this._submitAgentSpotOrder(arb, bestBuyM.id, futProdId, { side: 'buy', type: 'MARKET', tif: 'IOC', qty, isArb: true });
                        if (sRes && sRes.filled >= 2) {
                            this._submitAgentFutOrder(arb, futProdId, {
                                side: 'sell', type: 'LIMIT', tif: 'IOC', price: futMinSellPx, qty: sRes.filled,
                                positionAction: 'open', marginRate: 0.18, isArb: true
                            });
                            arb.lastAction = `正向吃单套利 买${bestBuyM.shortName || bestBuyM.id}${sRes.filled}+限空期货>=¥${futMinSellPx.toFixed(2)}`;
                        }
                    }
                }
            }

            // B2. 现货持仓套保与高升水基差收敛做空（严格以 spotIdx 为下限 LIMIT IOC，只吃溢价买单绝不向下击穿现货！）
            const countOpenFutArb = (agentId, side) => {
                const arr = side === 'sell' ? fBook.asks : fBook.bids;
                let cnt = 0;
                for (let j = 0; j < arr.length; j++) {
                    const o = arr[j];
                    if (o.ownerId === agentId && o.isArb && o.remaining > 0) cnt += 1;
                }
                return cnt;
            };
            if (fBid != null && fBid > spotIdx * 1.018) {
                const hedgeMinPx = Math.max(0.05, round2(spotIdx * 1.008));
                const holders = this.activeFarmers.concat(this.activeMerchants, this.activeArbitrageurs, this.activeMarketMakers || [], this.activeBankDesks || [])
                    .filter(a => a && a.status === 'ACTIVE' && a.cash >= 25 && a.availInventory(futProdId) >= 3);
                for (let h = 0; h < Math.min(2, holders.length); h++) {
                    const arb = holders[Math.floor(Math.random() * holders.length)];
                    const pos = arb.futPositions[futProdId];
                    if (pos && pos.side === 'long') continue;
                    const qty = Math.min(180, arb.availInventory(futProdId));
                    const res = this._submitAgentFutOrder(arb, futProdId, {
                        side: 'sell', type: 'LIMIT', tif: 'IOC', price: hedgeMinPx, qty,
                        positionAction: 'open', marginRate: 0.18, isArb: true
                    });
                    if (res && res.filled > 0) {
                        arb.lastAction = `持货套保空期 ${futProdId}${res.filled}@¥${fBid.toFixed(2)}`;
                    }
                }
                if (fBid > spotIdx * 1.03) {
                    const convMinPx = Math.max(0.05, round2(spotIdx * 1.01));
                    const convPool = this.activeArbitrageurs.concat(this.activeFunds, this.activeMarketMakers || [], this.activeHedgeFunds || []).filter(a => a && a.status === 'ACTIVE' && a.cash >= 30);
                    const start = Math.floor(Math.random() * Math.max(1, convPool.length));
                    for (let c = 0; c < Math.min(3, convPool.length); c++) {
                        const arb = convPool[(start + c) % convPool.length];
                        const pos = arb.futPositions[futProdId];
                        if (pos && pos.side === 'long' && pos.qty >= 2) {
                            this._submitAgentFutOrder(arb, futProdId, {
                                side: 'sell', type: 'LIMIT', tif: 'IOC', price: convMinPx, qty: Math.min(pos.qty, 200),
                                positionAction: 'close', isArb: true
                            });
                        } else {
                            const qty = Math.min(200, Math.max(4, Math.floor((arb.cash * 0.28) / Math.max(1, fBid * 0.22))));
                            this._submitAgentFutOrder(arb, futProdId, {
                                side: 'sell', type: 'LIMIT', tif: 'IOC', price: convMinPx, qty,
                                positionAction: 'open', marginRate: 0.18, isArb: true
                            });
                            if (countOpenFutArb(arb.agentId, 'sell') < 2) {
                                const capAsk = round2(spotIdx * 1.015);
                                this._submitAgentFutOrder(arb, futProdId, {
                                    side: 'sell', type: 'LIMIT', tif: 'GTC', price: capAsk, qty: Math.min(140, qty),
                                    positionAction: 'open', marginRate: 0.18, isArb: true
                                });
                            }
                        }
                        arb.lastAction = `高升水收敛做空 >=¥${convMinPx.toFixed(2)} (锚¥${spotIdx.toFixed(2)})`;
                    }
                }
            }

            // C. 反向期现套利 (Reverse Cash-and-Carry): 现货高于期货时，持货角色在最高价现货市场卖出现货并在期货开多买回同样或更多数量 (1.0x~1.35x)
            if (bestSellM && fAsk != null && maxSellEff > fAsk * (1 + futTakerFee) * 1.006) {
                const holders = this.activeArbitrageurs.concat(this.activeMarketMakers || [], this.activeBankDesks || [], this.activeMerchants, this.activeFarmers, this.activeProcessors || [], this.activeHedgeFunds || [])
                    .filter(a => a && a.status === 'ACTIVE' && a.availInventory(futProdId) >= 2);
                const picks = basisPct < -0.05 ? 4 : (basisPct < -0.02 ? 3 : 2);
                const futMaxBuyPx = round2(Math.min(maxSellEff * 0.996, spotIdx * 0.999));
                for (let t = 0; t < Math.min(picks, holders.length); t++) {
                    const arb = holders[Math.floor(Math.random() * holders.length)];
                    const qty = Math.min(180, arb.availInventory(futProdId));
                    const sRes = this._submitAgentSpotOrder(arb, bestSellM.id, futProdId, { side: 'sell', type: 'MARKET', tif: 'IOC', qty, isArb: true });
                    if (sRes && sRes.filled >= 2) {
                        const longQty = Math.max(sRes.filled, Math.round(sRes.filled * (1.0 + Math.random() * 0.35)));
                        this._submitAgentFutOrder(arb, futProdId, {
                            side: 'buy', type: 'LIMIT', tif: 'IOC', price: futMaxBuyPx, qty: longQty,
                            positionAction: 'open', marginRate: 0.20, isArb: true
                        });
                        arb.lastAction = `反向期现套利 卖${bestSellM.shortName || bestSellM.id}${sRes.filled}+多期${longQty}<=¥${futMaxBuyPx.toFixed(2)}`;
                    }
                }
            }

            // C-limit. 限价反向套利：最贵现货净卖价高于当前期货盘口参考价时，持货方挂现货卖单 + 挂期货多单买回 >= 卖出数量
            const fCompareForRev = fAsk != null ? fAsk : (fBid != null ? fBid : fLast);
            if (bestSellM && maxSellEff > fCompareForRev * 1.004 && !(fBid != null && fBid >= maxSellEff)) {
                const sBook = this.spotBooks[this._bookKey(bestSellM.id, futProdId)];
                const holders = (this.activeMarketMakers || []).concat(this.activeBankDesks || [], this.activeArbitrageurs, this.activeMerchants, this.activeFarmers)
                    .filter(a => a && a.status === 'ACTIVE' && a.cash >= 25 && a.availInventory(futProdId) >= 2);
                if (sBook && holders.length) {
                    const sAskPx = clamp(round2(maxSellBid != null ? maxSellBid : (sBook.lastTradePrice || fCompareForRev)), sBook.limitDown || 0.05, sBook.limitUp || 999999);
                    const fBidPx = clamp(round2(fCompareForRev), fBook.limitDown || 0.05, fBook.limitUp || 999999);
                    if (sAskPx > fBidPx) {
                        const startH = Math.floor(Math.random() * holders.length);
                        for (let h = 0; h < Math.min(2, holders.length); h++) {
                            const ag = holders[(startH + h) % holders.length];
                            const sellQty = Math.min(120, ag.availInventory(futProdId));
                            const longQty = Math.max(sellQty, Math.round(sellQty * (1.0 + Math.random() * 0.30)));
                            if (countOpenFutArb(ag.agentId, 'buy') >= 2) continue;
                            const sRes = this._submitAgentSpotOrder(ag, bestSellM.id, futProdId, {
                                side: 'sell', type: 'LIMIT', tif: 'GTC', price: sAskPx, qty: sellQty, isArb: true
                            });
                            if (sRes && (sRes.ok || sRes.filled > 0)) {
                                this._submitAgentFutOrder(ag, futProdId, {
                                    side: 'buy', type: 'LIMIT', tif: 'GTC', price: fBidPx, qty: longQty,
                                    positionAction: 'open', marginRate: 0.18, isArb: true
                                });
                                ag.lastAction = `挂单反向套利 卖${bestSellM.shortName || bestSellM.id}${sellQty}@¥${sAskPx.toFixed(2)}+多期${longQty}@¥${fBidPx.toFixed(2)}`;
                            }
                        }
                    }
                }
            }

            // C2. 深度贴水基差收敛做多（严格以 spotIdx 为上限 LIMIT IOC，只吃折价卖单绝不扫高！）
            if (fAsk != null && fAsk < spotIdx * 0.97) {
                const convMaxPx = round2(spotIdx * 0.99);
                const convPool = this.activeArbitrageurs.concat(this.activeFunds).filter(a => a && a.status === 'ACTIVE' && a.cash >= 30);
                const start = Math.floor(Math.random() * Math.max(1, convPool.length));
                for (let c = 0; c < Math.min(3, convPool.length); c++) {
                    const arb = convPool[(start + c) % convPool.length];
                    const pos = arb.futPositions[futProdId];
                    if (pos && pos.side === 'short' && pos.qty >= 2) {
                        this._submitAgentFutOrder(arb, futProdId, {
                            side: 'buy', type: 'LIMIT', tif: 'IOC', price: convMaxPx, qty: Math.min(pos.qty, 200),
                            positionAction: 'close', isArb: true
                        });
                    } else {
                        const qty = Math.min(200, Math.max(4, Math.floor((arb.cash * 0.28) / Math.max(1, fAsk * 0.22))));
                        this._submitAgentFutOrder(arb, futProdId, {
                            side: 'buy', type: 'LIMIT', tif: 'IOC', price: convMaxPx, qty,
                            positionAction: 'open', marginRate: 0.18, isArb: true
                        });
                        if (countOpenFutArb(arb.agentId, 'buy') < 2) {
                            const floorBid = round2(spotIdx * 0.985);
                            this._submitAgentFutOrder(arb, futProdId, {
                                side: 'buy', type: 'LIMIT', tif: 'GTC', price: floorBid, qty: Math.min(140, qty),
                                positionAction: 'open', marginRate: 0.18, isArb: true
                            });
                        }
                    }
                    arb.lastAction = `深贴水收敛做多 <=¥${convMaxPx.toFixed(2)} (锚¥${spotIdx.toFixed(2)})`;
                }
            }

            // D. 跨市场纯现货搬砖
            if (spotProdId !== futProdId && bestBuyM && bestSellM && bestBuyM.id !== bestSellM.id && maxSellEff - minBuyEff > minBuyEff * 0.025) {
                const pool = this.activeArbitrageurs.concat(this.activeFunds).filter(a => a.availInventory(spotProdId) >= 10);
                if (pool.length) {
                    const f = pool[Math.floor(Math.random() * pool.length)];
                    const q = Math.min(f.availInventory(spotProdId), 35);
                    this._submitAgentSpotOrder(f, bestSellM.id, spotProdId, { side: 'sell', type: 'MARKET', tif: 'IOC', qty: q, isArb: true });
                    this._submitAgentSpotOrder(f, bestBuyM.id, spotProdId, { side: 'buy', type: 'MARKET', tif: 'IOC', qty: q, isArb: true });
                    f.lastAction = `跨市现货搬砖 ${bestBuyM.shortName || bestBuyM.id}↔${bestSellM.shortName || bestSellM.id}`;
                }
            }
        }

        // ====== 临近交割日（<=2 天）强制收敛机制：无货空头/无钱多头主动买现货备货或平仓避罚 ======
        _runPreDeliveryConvergence(prodId) {
            if (this.isProductMarketClosed(prodId)) return;
            const today = this._getToday();
            const fBook = this.futBooks[prodId];
            if (!fBook) return;
            const pool = this.activeFutTraders;
            const sample = Math.min(8, pool.length);
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];

            for (let i = 0; i < sample; i++) {
                const ag = pool[Math.floor(Math.random() * pool.length)];
                if (!ag || ag.status !== 'ACTIVE') continue;
                const pos = ag.futPositions[prodId];
                if (!pos || pos.qty <= 0) continue;
                const daysLeft = (pos.deliveryDay || today + 5) - today;
                if (daysLeft > 2) continue;

                const spotIdx = this._multiMarketSpotAnchor(prodId) || fBook.lastTradePrice || 15;
                if (pos.side === 'short') {
                    const shortfall = pos.qty - ag.availInventory(prodId);
                    if (shortfall > 0) {
                        // 优先尝试在最便宜现货市场买入备货交割；买不够或太贵则限价 IOC 平空防 5% 违约罚金！
                        let cheapM = null, cheapAsk = Infinity;
                        markets.forEach(m => {
                            const b = this.spotBooks[this._bookKey(m.id, prodId)];
                            const a1 = b?.bestAsk();
                            if (a1 != null && a1 < cheapAsk) { cheapAsk = a1; cheapM = m; }
                        });
                        if (cheapM && ag.cash > cheapAsk * Math.min(shortfall, 50) && cheapAsk <= (fBook.lastTradePrice || cheapAsk) * 1.01) {
                            this._submitAgentSpotOrder(ag, cheapM.id, prodId, { side: 'buy', type: 'MARKET', tif: 'IOC', qty: Math.min(shortfall, 80) });
                            ag.lastAction = `临期备货交割 ${prodId}`;
                        } else {
                            this._submitAgentFutOrder(ag, prodId, { side: 'buy', type: 'LIMIT', tif: 'IOC', price: round2(spotIdx * 1.06), qty: pos.qty, positionAction: 'close' });
                            ag.lastAction = `临期平空避违约 ${prodId}`;
                        }
                    }
                } else {
                    const needPay = Math.max(0, Math.round(pos.entryPrice * pos.qty - pos.margin));
                    if (ag.cash < needPay) {
                        this._submitAgentFutOrder(ag, prodId, { side: 'sell', type: 'LIMIT', tif: 'IOC', price: Math.max(0.05, round2(spotIdx * 0.94)), qty: pos.qty, positionAction: 'close' });
                        ag.lastAction = `临期尾款不足平多 ${prodId}`;
                    }
                }
            }
        }

        // ====== 真实成交账本结算（现货 + 期货） ======
        _onSpotTrade(t) {
            const [marketId, prodId] = t.key.split('|');
            t.makerName = this.getParticipantName(t.makerOwnerId);
            t.takerName = this.getParticipantName(t.takerOwnerId);
            t.makerRole = this.getParticipantRoleLabel(t.makerOwnerId);
            t.takerRole = this.getParticipantRoleLabel(t.takerOwnerId);
            t.matchType = t.matchType || 'CLOB';

            this.emaShort[t.key] = this.emaShort[t.key] == null ? t.price : this.emaShort[t.key] * 0.80 + t.price * 0.20;
            this.emaLong[t.key] = this.emaLong[t.key] == null ? t.price : this.emaLong[t.key] * 0.96 + t.price * 0.04;

            const transportRate = this._getTransportRate(marketId);
            const settleAgent = (ownerId, isMaker, order, isBuyer) => {
                if (ownerId === 'PLAYER') return;
                const gross = t.price * t.qty;
                if (ownerId === 'STATE_RESERVE') {
                    if (this.macroMonetary && this.macroEnv) {
                        const cost = Math.round(gross);
                        if (isBuyer) {
                            this.macroMonetary.reserveCash = Math.max(0, this.macroMonetary.reserveCash - cost);
                            this.macroEnv.stateReserveStock[prodId] = (this.macroEnv.stateReserveStock[prodId] || 0) + t.qty;
                        } else {
                            this.macroMonetary.reserveCash += cost;
                            this.macroEnv.stateReserveStock[prodId] = Math.max(0, (this.macroEnv.stateReserveStock[prodId] || 0) - t.qty);
                        }
                    }
                    return;
                }
                if (ownerId === 'EXTERNAL_TRADE') {
                    if (this.macroMonetary) {
                        const val = Math.round(gross);
                        if (isBuyer) this.macroMonetary.treasuryCash = Math.max(0, this.macroMonetary.treasuryCash - val);
                        else this.macroMonetary.treasuryCash += val;
                    }
                    return;
                }
                const ag = this.agentMap.get(ownerId);
                if (!ag) return;
                const feeRate = isMaker ? EXCHANGE_FEES.spot.maker : EXCHANGE_FEES.spot.taker;
                const totalFee = Math.round(gross * (feeRate + transportRate));
                if (totalFee > 0 && this.macroMonetary) {
                    this.macroMonetary.treasuryCash += totalFee;
                    this.macroMonetary.totalFeesCollected += totalFee;
                }
                ag.tradeCount += 1;

                if (isBuyer) {
                    const actualCost = Math.round(gross) + totalFee;
                    if (order && order.frozenCash > 0) {
                        const prevRem = Math.max(1, order.remaining + t.qty);
                        const alloc = order.remaining <= 0 ? order.frozenCash : Math.min(order.frozenCash, Math.round(order.frozenCash * (t.qty / prevRem)));
                        order.frozenCash = Math.max(0, order.frozenCash - alloc);
                        ag.frozenCash = Math.max(0, ag.frozenCash - alloc);
                        const diff = alloc - actualCost;
                        if (diff >= 0) ag.cash += diff;
                        else ag.cash = Math.max(0, ag.cash + diff);
                    } else {
                        ag.cash = Math.max(0, ag.cash - actualCost);
                    }
                    const oldQty = ag.inventory[prodId] || 0;
                    const oldAvg = ag.avgCost[prodId] || t.price;
                    ag.inventory[prodId] = oldQty + t.qty;
                    ag.avgCost[prodId] = (oldQty * oldAvg + gross) / Math.max(1, ag.inventory[prodId]);
                    ag.lastAction = `买入 ${prodId} ${t.qty}@¥${t.price.toFixed(2)}`;
                } else {
                    ag.frozenInventory[prodId] = Math.max(0, (ag.frozenInventory[prodId] || 0) - t.qty);
                    ag.inventory[prodId] = Math.max(0, (ag.inventory[prodId] || 0) - t.qty);
                    const netRev = Math.max(0, Math.round(gross) - totalFee);
                    const costBasis = (ag.avgCost[prodId] || t.price) * t.qty;
                    ag.cash += netRev;
                    ag.realizedPnL += Math.round(netRev - costBasis);
                    ag.lastAction = `卖出 ${prodId} ${t.qty}@¥${t.price.toFixed(2)}`;
                }
            };

            settleAgent(t.buyAgent, t.buyOrder === t.makerOrder, t.buyOrder, true);
            settleAgent(t.sellAgent, t.sellOrder === t.makerOrder, t.sellOrder, false);

            if (t.makerOwnerId === 'PLAYER' || t.takerOwnerId === 'PLAYER') {
                const isMaker = t.makerOwnerId === 'PLAYER';
                const pOrder = isMaker ? t.makerOrder : t.takerOrder;
                const role = isMaker ? 'maker' : 'taker';
                this.playerOrders = this.playerOrders.filter(o => o.remaining > 0);
                try { this.game.onPlayerSpotFill?.(t, marketId, prodId, pOrder, role); } catch (e) { console.error('[onPlayerSpotFill error]', e); }
            }

            this.tradeTape.unshift({
                kind: 'spot', marketId, prodId, price: t.price, qty: t.qty, side: t.side, ts: t.ts,
                makerOwnerId: t.makerOwnerId, takerOwnerId: t.takerOwnerId,
                buyAgent: t.buyAgent, sellAgent: t.sellAgent,
                makerName: t.makerName, takerName: t.takerName,
                makerRole: t.makerRole, takerRole: t.takerRole,
                matchType: t.matchType
            });
            if (this.tradeTape.length > 100) this.tradeTape.pop();
            this._recordTradeKline(t.key, t.price, t.qty);
        }

        _onFuturesTrade(prodId, t) {
            const k = 'FUT|' + prodId;
            t.makerName = this.getParticipantName(t.makerOwnerId);
            t.takerName = this.getParticipantName(t.takerOwnerId);
            t.makerRole = this.getParticipantRoleLabel(t.makerOwnerId);
            t.takerRole = this.getParticipantRoleLabel(t.takerOwnerId);
            t.matchType = t.matchType || 'CLOB';

            this.emaShort[k] = this.emaShort[k] == null ? t.price : this.emaShort[k] * 0.80 + t.price * 0.20;
            this.emaLong[k] = this.emaLong[k] == null ? t.price : this.emaLong[k] * 0.96 + t.price * 0.04;

            const st = this.futuresState[prodId] || { price: t.price, previousPrice: t.price, basis: 0, basisEMA: 0, indexPrice: t.price, markPrice: t.price, oi: 0, volume: 0 };
            st.price = t.price;
            st.volume = (st.volume || 0) + t.qty;
            st.oi = Math.max(0, (st.oi || 0) + (t.oiDelta || 0));
            const idx = st.indexPrice || this._multiMarketSpotAnchor(prodId) || t.price;
            const book = this.futBooks[prodId];
            const fMid = book ? book.midPrice() : t.price;
            st.basis = idx > 0 ? (fMid - idx) / idx : 0;
            this.futuresState[prodId] = st;

            const today = this._getToday();
            const settleFutAgent = (ownerId, isMaker, order, isBuyer) => {
                if (ownerId === 'PLAYER' || ownerId === 'LIQUIDATION_ENGINE' || ownerId === 'INSURANCE_FUND') return;
                const ag = this.agentMap.get(ownerId);
                if (!ag) return;
                const feeRate = order?.feeRateOverride != null
                    ? order.feeRateOverride
                    : (order?.isLiquidation ? EXCHANGE_FEES.futures.liquidation : (isMaker ? EXCHANGE_FEES.futures.maker : EXCHANGE_FEES.futures.taker));
                const fee = Math.round(t.price * t.qty * feeRate);
                if (fee > 0 && this.macroMonetary) {
                    this.macroMonetary.treasuryCash += fee;
                    this.macroMonetary.totalFeesCollected += fee;
                }
                ag.tradeCount += 1;

                if (order?.positionAction === 'close') {
                    const pos = ag.futPositions[prodId];
                    if (pos && pos.qty > 0) {
                        const take = Math.min(pos.qty, t.qty);
                        const ratio = take / Math.max(1, pos.qty);
                        const releasedMargin = take >= pos.qty ? pos.margin : Math.round(pos.margin * ratio);
                        const pnl = Math.round((t.price - pos.entryPrice) * take * (pos.side === 'long' ? 1 : -1));
                        const rawEq = releasedMargin + pnl - fee;
                        let credited = 0;
                        if (rawEq < 0) {
                            if (order.isDeliveryLiquidation) {
                                const owed = Math.abs(rawEq);
                                const paidFromCash = Math.min(ag.cash, owed);
                                ag.cash -= paidFromCash;
                                const bankruptShortfall = owed - paidFromCash;
                                if (this.game.state?.futures) {
                                    if (bankruptShortfall > 0) {
                                        this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 500000) - bankruptShortfall);
                                    } else {
                                        this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 500000) + fee;
                                    }
                                }
                            } else {
                                const shortfall = Math.abs(rawEq);
                                if (this.game.state?.futures) {
                                    this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 500000) - shortfall);
                                }
                            }
                        } else {
                            credited = rawEq;
                            if (order.isLiquidation && this.game.state?.futures) {
                                this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 500000) + fee;
                            }
                        }
                        ag.cash += credited;
                        ag.realizedPnL += (pnl - fee);
                        pos.margin = Math.max(0, pos.margin - releasedMargin);
                        pos.qty = Math.max(0, pos.qty - take);
                        pos.lockedQty = Math.max(0, (pos.lockedQty || 0) - take);
                        if (pos.qty <= 0) delete ag.futPositions[prodId];
                        const tag = order.isDeliveryLiquidation ? '交割强平' : (order.isLiquidation ? '强平' : '平仓');
                        ag.lastAction = `${tag} ${prodId} ${take}kg (${pnl >= 0 ? '+' : ''}¥${pnl})`;
                    }
                } else {
                    const marginRate = order?.marginRate || 0.15;
                    const maintRate = order?.maintRate || Math.max(0.03, +(marginRate * 0.65).toFixed(4));
                    const dDay = getNextUnifiedDeliveryDay(today);
                    const dDays = Math.max(1, dDay - today);
                    const actualMargin = Math.ceil(t.price * t.qty * marginRate);
                    const actualTotal = actualMargin + fee;

                    if (order && order.frozenCash > 0) {
                        const prevRem = Math.max(1, order.remaining + t.qty);
                        const alloc = order.remaining <= 0 ? order.frozenCash : Math.min(order.frozenCash, Math.round(order.frozenCash * (t.qty / prevRem)));
                        order.frozenCash = Math.max(0, order.frozenCash - alloc);
                        ag.frozenCash = Math.max(0, ag.frozenCash - alloc);
                        const diff = alloc - actualTotal;
                        if (diff >= 0) ag.cash += diff;
                        else ag.cash = Math.max(0, ag.cash + diff);
                    } else {
                        ag.cash = Math.max(0, ag.cash - actualTotal);
                    }

                    const side = isBuyer ? 'long' : 'short';
                    const existing = ag.futPositions[prodId];
                    if (existing && existing.side === side) {
                        const newQty = existing.qty + t.qty;
                        existing.entryPrice = +((existing.entryPrice * existing.qty + t.price * t.qty) / newQty).toFixed(2);
                        existing.qty = newQty;
                        existing.margin += actualMargin;
                        existing.deliveryDay = Math.min(existing.deliveryDay || dDay, dDay);
                        existing.deliveryDays = Math.max(1, existing.deliveryDay - today);
                        existing.liqPrice = calcLiqPrice(existing.entryPrice, side, existing.marginRate, existing.maintRate);
                    } else {
                        ag.futPositions[prodId] = {
                            side,
                            qty: t.qty,
                            lockedQty: 0,
                            entryPrice: t.price,
                            margin: actualMargin,
                            marginRate,
                            maintRate,
                            deliveryDay: dDay,
                            deliveryDays: dDays,
                            liqPrice: calcLiqPrice(t.price, side, marginRate, maintRate)
                        };
                    }
                    ag.lastAction = `开${side === 'long' ? '多' : '空'} ${prodId} ${t.qty}kg (D-${dDays}交割)`;
                }
            };

            settleFutAgent(t.buyAgent, t.buyOrder === t.makerOrder, t.buyOrder, true);
            settleFutAgent(t.sellAgent, t.sellOrder === t.makerOrder, t.sellOrder, false);

            if (t.makerOwnerId === 'PLAYER' || t.takerOwnerId === 'PLAYER') {
                const isMaker = t.makerOwnerId === 'PLAYER';
                const pOrder = isMaker ? t.makerOrder : t.takerOrder;
                const role = isMaker ? 'maker' : 'taker';
                this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
                if (!pOrder?._skipPlayerFillCallback) {
                    try { this.game.onPlayerFuturesFill?.(t, prodId, pOrder, role); } catch (e) { console.error('[onPlayerFuturesFill error]', e); }
                }
            }

            this.tradeTape.unshift({
                kind: 'futures', prodId, price: t.price, qty: t.qty, side: t.side, ts: t.ts, tag: t.positionActionTag,
                makerOwnerId: t.makerOwnerId, takerOwnerId: t.takerOwnerId,
                buyAgent: t.buyAgent, sellAgent: t.sellAgent,
                makerName: t.makerName, takerName: t.takerName,
                makerRole: t.makerRole, takerRole: t.takerRole,
                matchType: t.matchType
            });
            if (this.tradeTape.length > 100) this.tradeTape.pop();
            this._recordTradeKline(k, t.price, t.qty);
        }

        // ====== 真实对手方接管 (ADL 自动减仓优先 -> 风险准备金席位兜底)，确保每笔成交均有明确对手 ======
        _executeCounterpartyTakeover(prodId, takerOwnerId, closeSide, qty, settlePx, opts = {}) {
            const book = this.futBooks[prodId];
            let rem = Math.floor(Number(qty) || 0);
            const px = Math.max(0.05, round2(settlePx));
            const fills = [];
            if (rem <= 0) return fills;

            const oppPosSide = closeSide === 'buy' ? 'long' : 'short';
            const recordTakeover = (makerOwnerId, takeQty, matchType) => {
                const buyAgent = closeSide === 'buy' ? takerOwnerId : makerOwnerId;
                const sellAgent = closeSide === 'sell' ? takerOwnerId : makerOwnerId;
                const trade = {
                    tradeId: `${book ? book.key : 'FUT|' + prodId}#${matchType === 'ADL' ? 'ADL' : 'INS'}${book ? book.tradeSeq++ : this.orderSeq++}`,
                    key: book ? book.key : `FUT|${prodId}`,
                    price: px,
                    priceTicks: toTicks(px),
                    qty: takeQty,
                    side: closeSide,
                    takerSide: closeSide,
                    makerOrderId: `${matchType}_${Date.now()}`,
                    takerOrderId: opts.takerOrderId || `LIQ_${Date.now()}`,
                    makerOwnerId,
                    takerOwnerId,
                    buyAgent,
                    sellAgent,
                    makerName: this.getParticipantName(makerOwnerId),
                    takerName: this.getParticipantName(takerOwnerId),
                    makerRole: this.getParticipantRoleLabel(makerOwnerId),
                    takerRole: this.getParticipantRoleLabel(takerOwnerId),
                    ts: Date.now(),
                    isFutures: true,
                    oiDelta: -takeQty,
                    positionActionTag: matchType === 'ADL' ? 'ADL减仓' : '准备金接管',
                    matchType
                };
                if (book) {
                    book.lastTradePrice = px;
                    book.lastTradeQty = takeQty;
                    book.lastTradeTs = trade.ts;
                    book.dayVolume += takeQty;
                    book.dayTurnover += px * takeQty;
                    book.trades.push(trade);
                    if (book.trades.length > 100) book.trades.shift();
                }
                this.tradeTape.unshift({
                    kind: 'futures', prodId, price: trade.price, qty: trade.qty, side: trade.side, ts: trade.ts, tag: trade.positionActionTag,
                    makerOwnerId: trade.makerOwnerId, takerOwnerId: trade.takerOwnerId,
                    buyAgent: trade.buyAgent, sellAgent: trade.sellAgent,
                    makerName: trade.makerName, takerName: trade.takerName,
                    makerRole: trade.makerRole, takerRole: trade.takerRole,
                    matchType: trade.matchType
                });
                if (this.tradeTape.length > 100) this.tradeTape.pop();
                if (!opts.skipOiUpdate && this.futuresState[prodId]) {
                    this.futuresState[prodId].oi = Math.max(0, (this.futuresState[prodId].oi || 0) - takeQty);
                }
                fills.push(trade);
            };

            // 1. 优先寻找持反向盈利仓位的真实活跃交易者执行 ADL 自动减仓对敲
            const candidates = [];
            for (let i = 0; i < this.agents.length; i++) {
                const a = this.agents[i];
                if (!a || a.status !== 'ACTIVE' || a.agentId === takerOwnerId) continue;
                const op = a.futPositions[prodId];
                if (!op || op.side !== oppPosSide || op.qty <= 0) continue;
                const upnl = (px - op.entryPrice) * op.qty * (op.side === 'long' ? 1 : -1);
                candidates.push({ agent: a, pos: op, upnl });
            }
            candidates.sort((x, y) => y.upnl - x.upnl);

            for (let i = 0; i < candidates.length && rem > 0; i++) {
                const { agent: opp, pos: op } = candidates[i];
                const avail = Math.max(0, op.qty - (op.lockedQty || 0));
                if (avail <= 0) continue;
                const take = Math.min(rem, avail);
                const ratio = take / Math.max(1, op.qty);
                const relMargin = take >= op.qty ? op.margin : Math.round(op.margin * ratio);
                const pnl = Math.round((px - op.entryPrice) * take * (op.side === 'long' ? 1 : -1));
                opp.cash += Math.max(0, relMargin + pnl);
                opp.realizedPnL += pnl;
                opp.tradeCount += 1;
                opp.lastAction = `ADL对手减仓 ${prodId} ${take}kg (${pnl >= 0 ? '+' : ''}¥${pnl})`;
                op.margin = Math.max(0, op.margin - relMargin);
                op.qty = Math.max(0, op.qty - take);
                if (op.qty <= 0) delete opp.futPositions[prodId];
                recordTakeover(opp.agentId, take, 'ADL');
                rem -= take;
            }

            // 2. 若仍无足够反向仓位，由交易所风险准备金席位作为明确登记对手方接管
            if (rem > 0) {
                recordTakeover('INSURANCE_FUND', rem, 'INSURANCE_TAKEOVER');
            }
            return fills;
        }

        _onSpotOrderCanceled(order, reason, canceledQty) {
            if (!order || canceledQty <= 0) return;
            if (order.ownerId === 'PLAYER') {
                this.game.onPlayerSpotOrderDone?.(order, reason, canceledQty, order.type === 'STOP_MARKET' || order.type === 'STOP_LIMIT');
                return;
            }
            if (order.ownerId === 'STATE_RESERVE' || order.ownerId === 'EXTERNAL_TRADE') return;
            const ag = this.agentMap.get(order.ownerId);
            if (!ag) return;
            if (order.side === 'buy' && order.frozenCash > 0) {
                const refund = Math.min(ag.frozenCash, order.frozenCash);
                ag.frozenCash = Math.max(0, ag.frozenCash - refund);
                ag.cash += refund;
                order.frozenCash = 0;
            } else if (order.side === 'sell') {
                ag.frozenInventory[order.productId] = Math.max(0, (ag.frozenInventory[order.productId] || 0) - canceledQty);
            }
        }

        _onFutOrderCanceled(order, reason, canceledQty) {
            if (!order || canceledQty <= 0) return;
            if (order.ownerId === 'PLAYER') {
                this.game.onPlayerFuturesOrderDone?.(order, reason, canceledQty, order.type === 'STOP_MARKET' || order.type === 'STOP_LIMIT');
                return;
            }
            const ag = this.agentMap.get(order.ownerId);
            if (!ag) return;
            if (order.positionAction === 'close') {
                const pos = ag.futPositions[order.productId];
                if (pos) pos.lockedQty = Math.max(0, (pos.lockedQty || 0) - canceledQty);
            } else if (order.frozenCash > 0) {
                const refund = Math.min(ag.frozenCash, order.frozenCash);
                ag.frozenCash = Math.max(0, ag.frozenCash - refund);
                ag.cash += refund;
                order.frozenCash = 0;
            }
        }

        // ====== 模拟交易者统一 30 天期货交割（T-3/T-2/T-1 提前检测并强减；交割日优先实物交割，超出能力部分强制平仓扣 5% 费） ======
        processAgentFuturesDelivery() {
            const today = this._getToday();
            const delivLiqRate = EXCHANGE_FEES.futures.deliveryLiquidation || 0.05;
            let physicalCount = 0;
            let defaultCount = 0;
            let preDeliveryReduceCount = 0;
            let deliveredQty = 0;

            const calcAgentDeliverableQty = (ag, prodId, pos) => {
                if (!pos || pos.qty <= 0) return 0;
                if (pos.side === 'long') {
                    const mPerUnit = pos.margin / Math.max(1, pos.qty);
                    const tailPerUnit = Math.max(0, pos.entryPrice - mPerUnit);
                    if (tailPerUnit <= 0) return pos.qty;
                    return Math.min(pos.qty, Math.floor(Math.max(0, ag.cash) / tailPerUnit));
                }
                return Math.min(pos.qty, Math.floor(ag.availInventory(prodId)));
            };

            const forceReduceOrClose = (ag, prodId, pos, closeQty, reasonLabel, spotIdx, isPartial) => {
                const closeSide = pos.side === 'long' ? 'sell' : 'buy';
                const qtyToClose = Math.max(0, Math.min(pos.qty - (isPartial ? (pos.lockedQty || 0) : 0), Math.floor(closeQty)));
                if (qtyToClose <= 0) return '';
                if (!isPartial) {
                    pos.lockedQty = 0;
                    pos.liquidating = true;
                }

                const res = this._submitAgentFutOrder(ag, prodId, {
                    side: closeSide,
                    type: 'MARKET',
                    tif: 'GTC',
                    qty: qtyToClose,
                    positionAction: 'close',
                    isLiquidation: true,
                    isDeliveryLiquidation: true,
                    feeRateOverride: delivLiqRate
                });

                const filledQty = res?.filled || 0;
                const remQty = res?.remaining || 0;
                const filledAvgPx = filledQty > 0 ? round2(res.avgPrice) : spotIdx;
                const estFee = Math.round(filledAvgPx * qtyToClose * delivLiqRate);

                if (isPartial) {
                    preDeliveryReduceCount += 1;
                    ag.lastAction = `⚠️ 临期强减 ${prodId} ${qtyToClose}kg (余${Math.max(0, pos.qty - filledQty)}kg)`;
                    if ((pos.lockedQty || 0) >= pos.qty && pos.qty > 0) pos.liquidating = true;
                    return remQty > 0
                        ? `${reasonLabel}：已强减 ${filledQty}kg，余 ${remQty}kg 按市场最远对手价限价持续追价`
                        : `${reasonLabel}：强制减仓 ${qtyToClose}kg @ ¥${filledAvgPx.toFixed(2)}（5%强平费 ¥${estFee}）`;
                }

                ag.liquidationCount += 1;
                ag.defaultCount += 1;
                defaultCount += 1;
                this.totalAgentDefaults += 1;
                if (remQty > 0) {
                    ag.lastAction = `⚠️ 交割强平追价 ${prodId} 余${remQty}/${qtyToClose}kg`;
                    return `${reasonLabel}：已成交 ${filledQty}kg，余 ${remQty}kg 按市场最远对手价挂限价单持续追价直至全部平仓（5%强平费）`;
                }
                ag.lastAction = `⚠️ 交割强平 ${prodId} ${qtyToClose}kg (费¥${estFee})`;
                return `${reasonLabel}：强制平仓 ${qtyToClose}kg @ ¥${filledAvgPx.toFixed(2)}（扣总价值5%强平费 ¥${estFee}）`;
            };

            this.agents.forEach(ag => {
                if (ag.status === 'BANKRUPT') return;
                Object.entries({ ...ag.futPositions }).forEach(([prodId, pos]) => {
                    if (!pos || pos.qty <= 0 || pos.liquidating) return;
                    const book = this.futBooks[prodId];
                    const dDay = pos.deliveryDay || getNextUnifiedDeliveryDay(today);
                    const daysLeft = dDay - today;
                    const spotIdx = round2(this._multiMarketSpotAnchor(prodId) || this.futuresState[prodId]?.indexPrice || book?.lastTradePrice || pos.entryPrice);

                    // T-3 / T-2 / T-1：检测资金/现货是否足以交割，不足则提前强制减仓
                    if (daysLeft >= 1 && daysLeft <= 3) {
                        const maxDeliv = calcAgentDeliverableQty(ag, prodId, pos);
                        const excess = pos.qty - maxDeliv;
                        if (excess > 0) {
                            const ratio = daysLeft === 3 ? 0.35 : (daysLeft === 2 ? 0.50 : 0.75);
                            const availClose = Math.max(0, pos.qty - (pos.lockedQty || 0));
                            const reduceQty = Math.min(availClose, Math.max(1, Math.ceil(excess * ratio)));
                            if (reduceQty > 0) {
                                const detail = forceReduceOrClose(
                                    ag, prodId, pos, reduceQty,
                                    `交割前D-${daysLeft}${pos.side === 'long' ? '资金' : '货物'}不足`,
                                    spotIdx, true
                                );
                                if (detail) {
                                    const ev = {
                                        ts: Date.now(), agentId: ag.agentId, name: ag.name,
                                        type: TYPE_LABELS[ag.type] || ag.type, prodId, side: pos.side,
                                        qty: reduceQty, spotIndex: spotIdx, detail, kind: 'PRE_DELIVERY_REDUCE'
                                    };
                                    this.liquidationFeed.unshift(ev);
                                    if (this.liquidationFeed.length > 80) this.liquidationFeed.pop();
                                    this.game.onAgentDelivery?.(ev);
                                }
                            }
                        }
                        return;
                    }

                    if (daysLeft > 0) return;

                    // T-0 统一交割日：先撤销非强平挂单释放资源
                    if (book) book.cancelByOwner(ag.agentId, null, null, 'DELIVERY');
                    const maxDeliv = calcAgentDeliverableQty(ag, prodId, pos);
                    let evKind = 'DELIVERY_PHYSICAL';
                    const parts = [];

                    // 1. 优先执行可承受范围内的真实实物交割
                    if (maxDeliv > 0) {
                        const frac = maxDeliv / Math.max(1, pos.qty);
                        const relMargin = Math.round(pos.margin * frac);
                        if (pos.side === 'long') {
                            const totalCost = Math.round(pos.entryPrice * maxDeliv);
                            const needPay = Math.max(0, totalCost - relMargin);
                            ag.cash = Math.max(0, ag.cash - needPay);
                            const oldQ = ag.inventory[prodId] || 0;
                            const oldAvg = ag.avgCost[prodId] || pos.entryPrice;
                            ag.inventory[prodId] = oldQ + maxDeliv;
                            ag.avgCost[prodId] = (oldQ * oldAvg + totalCost) / Math.max(1, ag.inventory[prodId]);
                            parts.push(`多头实物交割 ${maxDeliv}kg，补尾款 ¥${needPay}`);
                            ag.lastAction = `📦 交割入库 ${prodId} ${maxDeliv}kg`;
                        } else {
                            ag.inventory[prodId] = Math.max(0, (ag.inventory[prodId] || 0) - maxDeliv);
                            const receive = Math.round(pos.entryPrice * maxDeliv);
                            const costBasis = (ag.avgCost[prodId] || pos.entryPrice) * maxDeliv;
                            ag.cash += receive + relMargin;
                            ag.realizedPnL += Math.round(receive - costBasis);
                            parts.push(`空头实物交割 ${maxDeliv}kg，收款 ¥${receive}`);
                            ag.lastAction = `📦 交割出库 ${prodId} ${maxDeliv}kg`;
                        }
                        ag.deliveryCount += 1;
                        physicalCount += 1;
                        this.totalAgentDeliveries += 1;
                        deliveredQty += maxDeliv;
                        if (this.futuresState[prodId]) {
                            this.futuresState[prodId].oi = Math.max(0, (this.futuresState[prodId].oi || 0) - maxDeliv);
                        }
                        pos.qty -= maxDeliv;
                        pos.margin = Math.max(0, pos.margin - relMargin);
                        if (pos.qty <= 0) delete ag.futPositions[prodId];
                    }

                    // 2. 超出自身交割能力的剩余仓位：强制平仓（5% 强平费）
                    if (pos.qty > 0) {
                        evKind = 'DELIVERY_DEFAULT';
                        const reason = pos.side === 'long' ? '多头交割资金不足' : '空头交割货物不足';
                        parts.push(forceReduceOrClose(ag, prodId, pos, pos.qty, reason, spotIdx, false));
                    }

                    const ev = {
                        ts: Date.now(),
                        agentId: ag.agentId,
                        name: ag.name,
                        type: TYPE_LABELS[ag.type] || ag.type,
                        prodId,
                        side: pos.side,
                        qty: maxDeliv + (pos.qty > 0 ? pos.qty : 0),
                        spotIndex: spotIdx,
                        detail: parts.join('；'),
                        kind: evKind
                    };
                    this.liquidationFeed.unshift(ev);
                    if (this.liquidationFeed.length > 80) this.liquidationFeed.pop();
                    this.game.onAgentDelivery?.(ev);
                });
            });

            return { physicalCount, defaultCount, preDeliveryReduceCount, deliveredQty };
        }

        // ====== 真实虚拟交易者强平与破产清算 ======
        _checkAgentLiquidationsAndBankruptcy() {
            let needRebuild = false;
            this.agents.forEach(ag => {
                if (ag.status === 'BANKRUPT') return;
                Object.entries({ ...ag.futPositions }).forEach(([prodId, pos]) => {
                    if (!pos || pos.qty <= 0 || pos.liquidating) return;
                    const book = this.futBooks[prodId];
                    if (!book) return;
                    const markPx = this._getMarkPrice(prodId);
                    const pnl = (markPx - pos.entryPrice) * pos.qty * (pos.side === 'long' ? 1 : -1);
                    const eq = pos.margin + pnl;
                    const maint = markPx * pos.qty * pos.maintRate;
                    if (eq <= maint) {
                        book.cancelByOwner(ag.agentId, null, null, 'LIQ_CANCEL');
                        pos.lockedQty = 0;
                        pos.liquidating = true;
                        const closeSide = pos.side === 'long' ? 'sell' : 'buy';
                        const res = this._submitAgentFutOrder(ag, prodId, {
                            side: closeSide, type: 'MARKET', tif: 'GTC', qty: pos.qty,
                            positionAction: 'close', isLiquidation: true
                        });
                        if (res) {
                            ag.liquidationCount += 1;
                            const ev = {
                                ts: Date.now(), agentId: ag.agentId, name: ag.name,
                                type: TYPE_LABELS[ag.type] || ag.type, prodId, side: pos.side,
                                qty: res.filled || pos.qty, remaining: res.remaining || 0,
                                price: res.avgPrice || markPx, markPrice: markPx,
                                remainingCash: Math.round(ag.cash), kind: 'LIQUIDATION'
                            };
                            this.liquidationFeed.unshift(ev);
                            if (this.liquidationFeed.length > 80) this.liquidationFeed.pop();
                            this.game.onAgentLiquidation?.(ev);
                        }
                    }
                });

                const totalEq = ag.computeEquity((pid, m) => this._getSpotRefPrice(pid, m), pid => this._getMarkPrice(pid));
                const hasFut = Object.keys(ag.futPositions).length > 0;
                if (totalEq < 20 && !hasFut) {
                    Object.values(this.spotBooks).forEach(b => b.cancelByOwner(ag.agentId, null, null, 'BANKRUPT'));
                    Object.values(this.futBooks).forEach(b => b.cancelByOwner(ag.agentId, null, null, 'BANKRUPT'));
                    ag.status = 'BANKRUPT';
                    ag.bankruptAt = Date.now();
                    ag.lastAction = '资金枯竭 · 已破产退出';
                    needRebuild = true;
                    const ev = { ts: Date.now(), agentId: ag.agentId, name: ag.name, type: TYPE_LABELS[ag.type] || ag.type, equity: Math.round(totalEq), kind: 'BANKRUPT' };
                    this.liquidationFeed.unshift(ev);
                    if (this.liquidationFeed.length > 80) this.liquidationFeed.pop();
                    this.game.onAgentBankrupt?.(ev);
                }
            });
            if (needRebuild) this._rebuildIndexes();
        }

        _multiMarketSpotAnchor(prodId) {
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            let sum = 0, wsum = 0;
            markets.forEach(m => {
                const book = this.spotBooks[this._bookKey(m.id, prodId)];
                if (!book || book.lastTradePrice == null) return;
                const w = 1 + Math.log10(1 + (book.dayVolume || 0));
                const regionW = m.id === 'port' ? 1.35 : m.id === 'city' ? 1.2 : m.id === 'factory' ? 1.1 : 1.0;
                sum += book.lastTradePrice * w * regionW;
                wsum += w * regionW;
            });
            return wsum > 0 ? sum / wsum : null;
        }

        _updateAllMarkPrices() {
            Object.keys(this.futBooks).forEach(pid => {
                const book = this.futBooks[pid];
                const st = this.futuresState[pid];
                if (!book || !st) return;
                const idx = this._multiMarketSpotAnchor(pid) || st.indexPrice || book.lastTradePrice || 15;
                const fMid = book.midPrice();
                const maxBasisDev = idx * 0.06;
                const instBasis = clamp(fMid - idx, -maxBasisDev, maxBasisDev);
                st.basisEMA = st.basisEMA * 0.78 + instBasis * 0.22;
                st.indexPrice = round2(idx);
                book.updateMarkPrice(idx + st.basisEMA, st.indexPrice);
                st.markPrice = book.markPrice;
                st.basis = idx > 0 ? (fMid - idx) / idx : 0;
            });
        }

        // ====== 玩家下单 / 撤单 / 强平 / 模拟接口 ======
        simulateSpotOrder(marketId, prodId, side, qty, opts = {}) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            return book ? book.simulateOrder(side, qty, { ...opts, ownerId: 'PLAYER' }) : null;
        }
        simulateMarketOrder(marketId, prodId, side, qty) {
            return this.simulateSpotOrder(marketId, prodId, side, qty, { type: 'MARKET' });
        }
        submitPlayerSpotOrder(marketId, prodId, params) {
            if (this.isProductMarketClosed(prodId)) {
                return { ok: false, status: 'REJECTED_MARKET_CLOSED', reason: '该商品市场交易已暂时关闭', filled: 0, remaining: params?.qty || 0, fills: [] };
            }
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return { ok: false, reason: '无对应现货订单簿' };
            const res = book.submitOrder({ ...params, ownerId: 'PLAYER', agentId: 'PLAYER', marketId, productId: prodId, isPlayer: true, ts: this.simTimeMs, realTs: Date.now() });
            if (res.order && res.order.remaining > 0 && res.order.tif !== 'IOC' && !this.playerOrders.some(o => o.orderId === res.order.orderId)) {
                this.playerOrders.push(res.order);
            }
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0);
            this._updateAllMarkPrices();
            this._checkAgentLiquidationsAndBankruptcy();
            this._syncAllPricesToGame();
            return res;
        }
        submitPlayerSpotStopOrder(marketId, prodId, params) {
            if (this.isProductMarketClosed(prodId)) {
                return { ok: false, status: 'REJECTED_MARKET_CLOSED', reason: '该商品市场交易已暂时关闭', filled: 0, remaining: params?.qty || 0, fills: [] };
            }
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            return book ? book.placeStopOrder({ ...params, ownerId: 'PLAYER', marketId, productId: prodId, isPlayer: true, ts: this.simTimeMs }) : { ok: false, reason: '无对应现货订单簿' };
        }
        cancelPlayerSpotOrder(orderId) {
            let found = null;
            Object.values(this.spotBooks).forEach(b => { if (!found) found = b.cancelOrder(orderId, 'USER'); });
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0 && o.orderId !== orderId);
            return found;
        }
        cancelPlayerOrder(orderId) { return this.cancelPlayerSpotOrder(orderId); }
        cancelPlayerSpotStopOrder(orderId) {
            let found = null;
            Object.values(this.spotBooks).forEach(b => { if (!found) found = b.cancelStopOrder(orderId, 'USER'); });
            return found;
        }

        simulateFuturesOrder(prodId, side, qtyKg, opts = {}) {
            const book = this.futBooks[prodId];
            return book ? book.simulateOrder(side, qtyKg, { ...opts, ownerId: 'PLAYER' }) : null;
        }
        submitPlayerFuturesOrder(prodId, params) {
            if (this.isProductMarketClosed(prodId)) {
                return { ok: false, status: 'REJECTED_MARKET_CLOSED', reason: '该商品市场交易已暂时关闭', filled: 0, remaining: params?.qty || 0, fills: [] };
            }
            const book = this.futBooks[prodId];
            if (!book) return { ok: false, reason: '无对应期货订单簿' };
            const res = book.submitOrder({ ...params, ownerId: 'PLAYER', agentId: 'PLAYER', productId: prodId, isPlayer: true, ts: this.simTimeMs, realTs: Date.now() });
            if (res.order && res.order.remaining > 0 && res.order.tif !== 'IOC' && !this.playerFutOrders.some(o => o.orderId === res.order.orderId)) {
                this.playerFutOrders.push(res.order);
            }
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
            this._updateAllMarkPrices();
            this._checkAgentLiquidationsAndBankruptcy();
            this._syncAllPricesToGame();
            return res;
        }
        submitPlayerFuturesStopOrder(prodId, params) {
            if (this.isProductMarketClosed(prodId)) {
                return { ok: false, status: 'REJECTED_MARKET_CLOSED', reason: '该商品市场交易已暂时关闭', filled: 0, remaining: params?.qty || 0, fills: [] };
            }
            const book = this.futBooks[prodId];
            return book ? book.placeStopOrder({ ...params, ownerId: 'PLAYER', productId: prodId, isPlayer: true, ts: this.simTimeMs }) : { ok: false, reason: '无对应期货订单簿' };
        }
        cancelPlayerFuturesOrder(orderId) {
            let found = null;
            Object.values(this.futBooks).forEach(b => { if (!found) found = b.cancelOrder(orderId, 'USER'); });
            if (found) {
                this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0 && o.orderId !== orderId);
            }
            return found;
        }
        cancelPlayerFuturesStopOrder(orderId) {
            let found = null;
            Object.values(this.futBooks).forEach(b => { if (!found) found = b.cancelStopOrder(orderId, 'USER'); });
            return found;
        }
        executeLiquidationOrder(prodId, closeSide, qtyKg, ownerId = 'PLAYER', opts = {}) {
            const book = this.futBooks[prodId];
            if (!book) return { ok: false, filled: 0, avgPrice: 0, remaining: qtyKg, fills: [] };
            const skipPlayerCb = ownerId === 'PLAYER' && !opts.usePlayerCallback;
            const res = book.submitOrder({
                ...opts,
                ownerId, agentId: ownerId,
                side: closeSide, type: 'MARKET', tif: 'GTC', qty: qtyKg,
                productId: prodId, positionAction: 'close', isLiquidation: true,
                _skipPlayerFillCallback: skipPlayerCb,
                ts: this.simTimeMs, realTs: Date.now()
            });
            if (ownerId === 'PLAYER' && res.order && res.order.remaining > 0 && !this.playerFutOrders.some(o => o.orderId === res.order.orderId)) {
                this.playerFutOrders.push(res.order);
            }
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
            this._updateAllMarkPrices();
            this._checkAgentLiquidationsAndBankruptcy();
            this._syncAllPricesToGame();
            return res;
        }

        getAllSpotStopOrders(ownerId = 'PLAYER') {
            const arr = [];
            Object.values(this.spotBooks).forEach(b => b.stopOrders.forEach(s => { if (s.ownerId === ownerId) arr.push(s); }));
            return arr;
        }
        getAllFutStopOrders(ownerId = 'PLAYER') {
            const arr = [];
            Object.values(this.futBooks).forEach(b => b.stopOrders.forEach(s => { if (s.ownerId === ownerId) arr.push(s); }));
            return arr;
        }

        // ====== 四层宏观环境 / 闭环货币 / 国储 / 进出口平价 / 阶梯提保 / 进化孵化 ======
        _getProdBaseCost(prodId) {
            const cfg = typeof CROPS_CONFIG !== 'undefined' ? CROPS_CONFIG[prodId] : null;
            if (cfg && cfg.basePrice > 0) return cfg.basePrice;
            const raw = this.game?.getRawMarketPrice?.(prodId);
            return raw > 0 ? raw : 15;
        }

        _getSeasonPhase() {
            const totalDays = this._getToday();
            const d = ((totalDays - 1) % 120) + 1; // 4 seasons × 30 days in game
            if (d <= 20) return 'PLANTING';
            if (d <= 70) return 'GROWING';
            if (d <= 95) return 'HARVEST';
            return 'OFF_SEASON';
        }

        computeElasticDemandMultiplier(spotPrice, baseCost) {
            const cost = Math.max(0.1, Number(baseCost) || 15);
            const r = clamp((Number(spotPrice) || cost) / cost, 0.1, 6.0);
            const highSig = 1 / (1 + Math.exp(clamp(6.5 * (r - 2.0), -30, 30)));
            const highFactor = 0.25 + 0.75 * highSig;
            const lowSig = 1 / (1 + Math.exp(clamp(11.0 * (r - 0.80), -30, 30)));
            const lowBoost = 1 + 0.48 * lowSig;
            return clamp(highFactor * lowBoost, 0.25, 1.48);
        }

        computeCostOfCarryFairPrice(prodId, spotPrice, daysToExpiry = 5) {
            const s = Math.max(0.05, Number(spotPrice) || 15);
            const t = Math.max(0, Number(daysToExpiry) || 0);
            const storagePerDay = s * 0.00035;
            const spoilCost = s * 0.0005 * t;
            const carryInterest = s * 0.00010 * t;
            return round2(s + storagePerDay * t + spoilCost + carryInterest);
        }

        _collectToTreasury(ag, amount, bucket) {
            if (!ag || !this.macroMonetary || !Number.isFinite(amount) || amount <= 0) return 0;
            const paid = Math.min(ag.cash, amount);
            if (paid <= 0) return 0;
            ag.cash = Math.max(0, ag.cash - paid);
            this.macroMonetary.treasuryCash += paid;
            if (bucket === 'fee') this.macroMonetary.totalFeesCollected += paid;
            else if (bucket === 'storage') this.macroMonetary.totalStorageFees += paid;
            else if (bucket === 'interest') this.macroMonetary.totalInterestCollected += paid;
            else if (bucket === 'tax') this.macroMonetary.totalTaxesCollected += paid;
            else if (bucket === 'whale') {
                this.macroMonetary.whaleExtractions += 1;
                this.macroMonetary.totalWhaleExtractedCash += paid;
            }
            return paid;
        }

        _disburseFromTreasury(ag, amount) {
            if (!ag || !this.macroMonetary || !Number.isFinite(amount) || amount <= 0) return 0;
            const paid = Math.min(this.macroMonetary.treasuryCash, amount);
            if (paid <= 0) return 0;
            this.macroMonetary.treasuryCash -= paid;
            ag.cash += paid;
            return paid;
        }

        _updateStockToUseDays(prodId = 'wheat') {
            let totalInv = 0;
            for (let i = 0; i < this.agents.length; i++) {
                const a = this.agents[i];
                if (a.status === 'ACTIVE') totalInv += (a.inventory[prodId] || 0);
            }
            const dailyCons = Math.max(20, this.macroEnv?.dailyConsumption || 80);
            const stu = clamp(totalInv / dailyCons, 1, 999);
            if (this.macroEnv) this.macroEnv.stockToUseDays = stu;
            return stu;
        }

        _updateMacroEnvironmentOnDailyReset() {
            const env = this.macroEnv;
            if (!env) return;
            const rng = this._macroPrng;
            const phase = this._getSeasonPhase();
            if (phase === 'PLANTING') {
                env.rainfallIndex = clamp(0.52 + rng.nextGaussian(0, 0.05), 0.15, 0.90);
                env.droughtIndex = clamp(0.10 + rng.nextGaussian(0, 0.04), 0, 0.45);
                env.pestIndex = clamp(0.05 + rng.nextGaussian(0, 0.02), 0, 0.25);
            } else if (phase === 'GROWING') {
                env.rainfallIndex = clamp(env.rainfallIndex + 0.04 * (0.50 - env.rainfallIndex) + rng.nextGaussian(0, 0.045), 0.05, 0.98);
                const dTarget = clamp(0.65 - env.rainfallIndex, 0, 0.95);
                env.droughtIndex = clamp(env.droughtIndex * 0.85 + dTarget * 0.15 + rng.nextGaussian(0, 0.03), 0, 0.95);
                env.pestIndex = clamp(env.pestIndex * 0.88 + rng.nextGaussian(0.006, 0.02), 0, 0.85);
                if (rng.next() < 0.18) {
                    const roll = rng.next();
                    let headline = '';
                    if (roll < 0.38) {
                        const d = 0.08 + rng.next() * 0.16;
                        env.droughtIndex = clamp(env.droughtIndex + d, 0, 0.95);
                        headline = d > 0.16 ? '主产区遭遇阶段性旱情预警' : '主产区降雨偏少，墒情偏干';
                    } else if (roll < 0.72) {
                        const b = 0.08 + rng.next() * 0.14;
                        env.rainfallIndex = clamp(env.rainfallIndex + b, 0.1, 0.95);
                        env.droughtIndex = clamp(env.droughtIndex - b * 0.65, 0, 0.95);
                        headline = '主产区迎来充沛降雨，单产预期改善';
                    } else {
                        const p = 0.06 + rng.next() * 0.14;
                        env.pestIndex = clamp(env.pestIndex + p, 0, 0.85);
                        headline = '局部产区出现病虫害防治通报';
                    }
                    env.newsSeq += 1;
                    env.macroNews.push({
                        newsId: env.newsSeq,
                        day: this._getToday(),
                        publishedTick: this.simTimeMs,
                        season: phase,
                        trueYieldEstimate: env.trueYieldMultiplier,
                        headline
                    });
                    if (env.macroNews.length > 40) env.macroNews.shift();
                    try { this.game.addNews?.(`🌦 气候宏观·${headline}`, `单产预期 ${(env.trueYieldMultiplier * 100).toFixed(1)}%`); } catch (e) {}
                }
            }
            const rainPenalty = Math.abs(env.rainfallIndex - 0.52) * 0.42;
            env.trueYieldMultiplier = +clamp(1.24 - rainPenalty - env.droughtIndex * 0.34 - env.pestIndex * 0.25, 0.70, 1.25).toFixed(3);

            // 缓慢均值回归随机游走的国际参考价
            const allProds = this.game.getAllFuturesProductIds();
            allProds.forEach(pid => {
                const base = this._getProdBaseCost(pid);
                const mean = base * 1.18;
                const cur = env.intlRefPrices[pid] || mean;
                const next = cur * (1 + 0.03 * ((mean - cur) / mean) + rng.nextGaussian(0, 0.012));
                env.intlRefPrices[pid] = round2(clamp(next, base * 0.82, base * 1.85));
            });
        }

        _runTradeParityAndStateReserve(prodId) {
            if (this.isProductMarketClosed(prodId)) return;
            const env = this.macroEnv;
            const mon = this.macroMonetary;
            if (!env || !mon) return;
            const book = this.spotBooks[this._bookKey('port', prodId)] || this.spotBooks[this._bookKey('local', prodId)];
            if (!book) return;
            const mId = book.key.split('|')[0];
            const spotPx = book.lastTradePrice || this._getProdBaseCost(prodId);
            const baseCost = this._getProdBaseCost(prodId);
            const intl = env.intlRefPrices[prodId] || baseCost * 1.18;
            const freight = baseCost * 0.12;
            const tariff = baseCost * 0.16;
            const importTrig = intl + freight + tariff;
            const exportTrig = Math.max(0.5, intl - freight);

            // 1. 进出口平价阀门（闭环资金流经 macroMonetary.treasuryCash）
            if (spotPx > importTrig && book.bestBid() != null) {
                const px = Math.max(book.limitDown || 0.05, round2(spotPx * 0.99));
                const qty = Math.min(28, Math.max(4, Math.round((spotPx - importTrig) / Math.max(1, baseCost) * 120)));
                const res = book.submitOrder({
                    ownerId: 'EXTERNAL_TRADE', agentId: 'EXTERNAL_TRADE',
                    marketId: mId, productId: prodId, side: 'sell', type: 'LIMIT', tif: 'IOC',
                    price: px, qty, ts: this.simTimeMs, realTs: Date.now()
                });
                if (res && res.filled > 0) env.totalImports = (env.totalImports || 0) + res.filled;
            } else if (spotPx < exportTrig && book.bestAsk() != null && mon.treasuryCash > spotPx * 20) {
                const px = Math.min(book.limitUp || 999999, round2(spotPx * 1.01));
                const qty = Math.min(24, Math.max(4, Math.round((exportTrig - spotPx) / Math.max(1, baseCost) * 100)));
                const res = book.submitOrder({
                    ownerId: 'EXTERNAL_TRADE', agentId: 'EXTERNAL_TRADE',
                    marketId: mId, productId: prodId, side: 'buy', type: 'LIMIT', tif: 'IOC',
                    price: px, qty, ts: this.simTimeMs, realTs: Date.now()
                });
                if (res && res.filled > 0) env.totalExports = (env.totalExports || 0) + res.filled;
            }

            // 2. 国储局极端托底收储 / 高位抛储
            const floorPx = baseCost * 0.85;
            const ceilPx = baseCost * 2.50;
            const stu = this._updateStockToUseDays(prodId);
            const curStock = env.stateReserveStock[prodId] || 0;
            if (spotPx < floorPx && mon.reserveCash >= spotPx * 10 && book.bestAsk() != null) {
                const qty = Math.min(40, Math.floor(mon.reserveCash / Math.max(0.1, spotPx * 1.05)));
                if (qty >= 4) {
                    const res = book.submitOrder({
                        ownerId: 'STATE_RESERVE', agentId: 'STATE_RESERVE',
                        marketId: mId, productId: prodId, side: 'buy', type: 'LIMIT', tif: 'IOC',
                        price: Math.min(book.limitUp || 999999, round2(floorPx * 1.04)), qty, ts: this.simTimeMs, realTs: Date.now()
                    });
                    if (res && res.filled > 0) {
                        mon.stateReserveBuys += 1;
                        try { this.game.addNews?.(`🏛 国储局收储托底`, `${prodId} 跌破保护线，收储 ${res.filled}kg`); } catch (e) {}
                    }
                }
            } else if (spotPx > ceilPx && stu < 22 && curStock >= 5 && book.bestBid() != null) {
                const qty = Math.min(40, Math.floor(curStock));
                const res = book.submitOrder({
                    ownerId: 'STATE_RESERVE', agentId: 'STATE_RESERVE',
                    marketId: mId, productId: prodId, side: 'sell', type: 'LIMIT', tif: 'IOC',
                    price: Math.max(book.limitDown || 0.05, round2(ceilPx * 0.96)), qty, ts: this.simTimeMs, realTs: Date.now()
                });
                if (res && res.filled > 0) {
                    mon.stateReserveSells += 1;
                    try { this.game.addNews?.(`🏛 国储局抛储平抑`, `${prodId} 高位紧缺，抛储陈粮 ${res.filled}kg`); } catch (e) {}
                }
            }
        }

        _updateSteppedMarginBrake(prodId, settle, prevClose) {
            const st = this.futuresState[prodId];
            if (!st || !(prevClose > 0)) return;
            const steps = [0.10, 0.20, 0.30];
            const ret = (settle - prevClose) / prevClose;
            if (ret >= 0.07) {
                st.consecutiveBigUpDays = (st.consecutiveBigUpDays || 0) + 1;
                st.consecutiveBigDownDays = 0;
                st.calmDays = 0;
            } else if (ret <= -0.07) {
                st.consecutiveBigDownDays = (st.consecutiveBigDownDays || 0) + 1;
                st.consecutiveBigUpDays = 0;
                st.calmDays = 0;
            } else {
                st.consecutiveBigUpDays = 0;
                st.consecutiveBigDownDays = 0;
                st.calmDays = (st.calmDays || 0) + 1;
            }
            if ((st.consecutiveBigUpDays >= 2 || st.consecutiveBigDownDays >= 2) && (st.marginStepIndex || 0) < steps.length - 1) {
                st.marginStepIndex = (st.marginStepIndex || 0) + 1;
                st.dynamicMarginRate = steps[st.marginStepIndex];
                st.consecutiveBigUpDays = 0;
                st.consecutiveBigDownDays = 0;
                if (this.macroMonetary) this.macroMonetary.marginBrakeTriggers += 1;
                try { this.game.addNews?.(`⚠️ 阶梯提保刹车`, `${prodId} 连续异动，最低保证金提至 ${Math.round(st.dynamicMarginRate * 100)}%`); } catch (e) {}
            } else if ((st.marginStepIndex || 0) > 0 && st.calmDays >= 3) {
                st.marginStepIndex -= 1;
                st.dynamicMarginRate = steps[st.marginStepIndex];
                st.calmDays = 0;
            }
        }

        _extractWhaleProfits() {
            const getSpot = (pid, m) => this._getSpotRefPrice(pid, m);
            const getMark = pid => this._getMarkPrice(pid);
            let extracted = 0;
            const eligible = new Set(['fund', 'retail', 'cta', 'hedge_fund', 'hft', 'market_maker']);
            for (let i = 0; i < this.agents.length; i++) {
                const ag = this.agents[i];
                if (ag.status !== 'ACTIVE' || !eligible.has(ag.type)) continue;
                const eq = ag.computeEquity(getSpot, getMark);
                if (eq > ag.initialCapital * 2.0) {
                    const target = (eq - ag.initialCapital) * 0.25;
                    const paid = this._collectToTreasury(ag, target, 'whale');
                    if (paid > 0) {
                        ag.lastAction = `盈利大户强制提现 ¥${Math.round(paid)}`;
                        extracted += 1;
                    }
                }
            }
            return extracted;
        }

        _spawnEvolutionarySpeculators() {
            const mon = this.macroMonetary;
            if (!mon) return 0;
            const specTypes = new Set(['fund', 'retail', 'cta', 'hedge_fund', 'hft']);
            const bankruptCnt = this.agents.filter(a => a.status === 'BANKRUPT').length;
            const liveSpecs = this.agents.filter(a => a.status === 'ACTIVE' && specTypes.has(a.type));
            if (bankruptCnt === 0 && liveSpecs.length >= 88) return 0;
            const spawnCount = Math.min(3, Math.max(bankruptCnt > 0 ? 1 : 0, Math.floor(bankruptCnt * 0.35)));
            if (spawnCount <= 0) return 0;

            const getSpot = (pid, m) => this._getSpotRefPrice(pid, m);
            const getMark = pid => this._getMarkPrice(pid);
            const ranked = liveSpecs.map(ag => ({
                ag,
                score: (ag.computeSharpe ? ag.computeSharpe() : 0) * 0.6 + ((ag.computeEquity(getSpot, getMark) - ag.initialCapital) / Math.max(1, ag.initialCapital)) * 0.4
            })).sort((a, b) => b.score - a.score);
            const elites = ranked.slice(0, Math.max(1, Math.ceil(ranked.length * 0.20))).map(x => x.ag);
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [{ id: 'local' }];
            const subtypes = ['fundamental', 'trend', 'mean_reversion', 'noise'];
            const rng = this._macroPrng;

            let spawned = 0;
            for (let n = 0; n < spawnCount; n++) {
                const capWant = INITIAL_AGENT_CAPITAL;
                if (mon.treasuryCash < capWant * 2) break;
                const m = markets[Math.floor(rng.next() * markets.length)] || { id: 'local' };
                const seq = this._entrantSeq++;
                const isClone = elites.length > 0 && rng.next() < 0.50;
                const parent = isClone ? elites[Math.floor(rng.next() * elites.length)] : null;
                const sub = parent ? parent.specSubtype : subtypes[Math.floor(rng.next() * subtypes.length)];
                const cap = Math.min(capWant, mon.treasuryCash * 0.1);
                mon.treasuryCash -= cap;
                const ag = new MarketParticipant(
                    `evo_spec_${seq}`,
                    rng.next() < 0.4 ? 'fund' : 'retail',
                    isClone ? `进化交易者#${seq}` : `新锐投机者#${seq}`,
                    cap,
                    m.id,
                    {
                        style: sub,
                        specSubtype: sub,
                        newsDelayTicks: parent ? Math.max(200, Math.round(parent.newsDelayTicks + rng.nextGaussian(0, 600))) : Math.round(400 + rng.next() * 3500),
                        estimationNoiseStd: parent ? clamp(parent.estimationNoiseStd + rng.nextGaussian(0, 0.015), 0.01, 0.14) : (0.02 + rng.next() * 0.07),
                        specParams: parent && parent.specParams
                            ? {
                                fomoThreshold: clamp(parent.specParams.fomoThreshold + rng.nextGaussian(0, 0.005), 0.015, 0.06),
                                herdSusceptibility: clamp(parent.specParams.herdSusceptibility + rng.nextGaussian(0, 0.06), 0.05, 0.70),
                                riskScale: clamp(parent.specParams.riskScale + rng.nextGaussian(0, 0.06), 0.5, 1.5)
                            }
                            : { fomoThreshold: 0.02 + rng.next() * 0.03, herdSusceptibility: 0.15 + rng.next() * 0.45, riskScale: 0.8 + rng.next() * 0.4 }
                    }
                );
                this._registerAgent(ag, false);
                mon.specSpawns += 1;
                spawned += 1;
            }
            if (spawned > 0) this._rebuildIndexes();
            return spawned;
        }

        // ====== 每日日终结算：气候演化 + 到期交割 + 农场采收/信贷 + 加工消耗 + 抽水/进化 + 提保刹车 + 国储/进出口 ======
        onDailyReset() {
            const today = this._getToday();
            const weatherBoost = this.game.state?.weather?.growthMod || this.game.state?.weather?.growthBonus || 1;
            const season = (typeof SEASONS !== 'undefined' && this.game.state?.time) ? SEASONS[this.game.state.time.seasonIndex] : '春';
            const getSpot = (pid, m) => this._getSpotRefPrice(pid, m);
            const getMark = pid => this._getMarkPrice(pid);

            // 0. 演化天气、干旱/病虫害、单产倍率与国际参考价
            this._updateMacroEnvironmentOnDailyReset();
            const yieldMult = this.macroEnv?.trueYieldMultiplier || 1;

            // 1. 先执行所有虚拟交易者统一 30 天期货合约 T-3..T-1 强减与 T-0 交割/强平
            this.processAgentFuturesDelivery();
            this._checkAgentLiquidationsAndBankruptcy();

            // 2. 所有具备种植权限或持有在田作物的模拟账户每日生长、死亡判定、采收(含0-2粒种子掉落)与付费购种复种
            const activeProd = this.game.currentFutureProductId || 'wheat';
            const weatherObj = this.game.state?.weather || {};
            const wLoss = weatherObj.waterLoss != null ? weatherObj.waterLoss : 12;
            const wRain = weatherObj.rain || 0;
            const wPestRisk = weatherObj.pestRisk != null ? weatherObj.pestRisk : 0.10;
            const hasFullCfg = typeof CROPS_CONFIG !== 'undefined';

            this.agents.forEach(ag => {
                if (ag.status !== 'ACTIVE') return;
                const plots = Array.isArray(ag.plots) ? ag.plots : [];
                const hasCrop = plots.some(pl => !!pl.crop);
                if (!ag.canPlant && !hasCrop) return;

                if (ag.loanBalance > 0) {
                    const interest = ag.loanBalance * 0.00025;
                    const paid = this._collectToTreasury(ag, interest, 'interest');
                    if (paid < interest) ag.loanBalance += (interest - paid);
                }

                let dayHarvest = 0;
                let daySeeds = 0;
                let dayDead = 0;
                let matureCount = 0;
                let growingCount = 0;
                for (let i = 0; i < plots.length; i++) {
                    const pl = plots[i];
                    pl.soilWater = clamp(Math.round(pl.soilWater - wLoss + wRain), 0, 100);
                    if (Math.random() < 0.22) pl.weeds = Math.min(100, (pl.weeds || 0) + 5 + Math.floor(Math.random() * 15));
                    if (Math.random() < wPestRisk) pl.pests = Math.min(100, (pl.pests || 0) + 8 + Math.floor(Math.random() * 20));

                    if (pl.crop) {
                        // 可配置每日作物死亡概率
                        const deathProb = this._calcCropDeathProb(pl, weatherObj);
                        if (deathProb > 0 && Math.random() < deathProb) {
                            pl.crop = null;
                            ag.cropsDied = (ag.cropsDied || 0) + 1;
                            dayDead += 1;
                            continue;
                        }

                        const cfg = hasFullCfg ? CROPS_CONFIG[pl.crop.cropId] : null;
                        const waterNeed = cfg?.waterNeed || 40;
                        const fertNeed = cfg?.fertilizerNeed || 40;
                        const baseRate = cfg?.baseGrowthRate || 20;
                        const baseYield = cfg?.baseYield || 45;
                        const suitable = cfg?.suitableSeasons ? cfg.suitableSeasons.includes(season) : true;

                        const waterMod = pl.soilWater >= waterNeed ? 1.2 : pl.soilWater < 20 ? 0.75 : 0.9;
                        const fertMod = pl.soilFertility >= fertNeed ? 1.15 : pl.soilFertility < 30 ? 0.8 : 0.95;
                        const weedMod = pl.weeds > 40 ? 0.85 : 1.0;
                        const pestMod = pl.pests > 30 ? 0.8 : 1.0;
                        const seasonMod = suitable ? 1.1 : 0.7;

                        if (pl.crop.stage !== 'mature') {
                            const delta = baseRate * waterMod * fertMod * weedMod * pestMod * weatherBoost * seasonMod;
                            pl.crop.growth = Math.min(100, +(pl.crop.growth + delta).toFixed(1));
                            if (pl.crop.growth >= 100) pl.crop.stage = 'mature';
                            else if (pl.crop.growth > 60) pl.crop.stage = 'fruiting';
                            else if (pl.crop.growth > 25) pl.crop.stage = 'sprout';
                            else pl.crop.stage = 'seed';
                        } else {
                            pl.crop.harvestWaitDays = (pl.crop.harvestWaitDays || 0) + 1;
                            if (pl.crop.harvestWaitDays > 3) pl.crop.careScore = Math.max(10, pl.crop.careScore - 4);
                        }
                        if (pl.soilWater >= waterNeed && pl.weeds === 0 && pl.pests === 0) {
                            pl.crop.careScore = Math.min(100, (pl.crop.careScore || 80) + 4);
                        } else if (pl.pests > 40 || pl.soilWater < 15) {
                            pl.crop.careScore = Math.max(20, (pl.crop.careScore || 80) - 5);
                        }
                        pl.soilFertility = Math.max(10, pl.soilFertility - 2);

                        // 仅当作物真实成熟后才可采收进入库存（与玩家 harvestPlot 公式一致，并概率掉落 0-2 粒种子）
                        if (pl.crop.stage === 'mature') {
                            const finalYield = Math.max(
                                1,
                                Math.round(
                                    baseYield *
                                    (0.7 + (pl.soilFertility / 100) * 0.5) *
                                    (0.8 + (pl.crop.careScore / 100) * 0.4) *
                                    yieldMult *
                                    (0.95 + Math.random() * 0.1)
                                )
                            );
                            const cropId = pl.crop.cropId;
                            const totalPlotCost = (pl.crop.seedCostPaid || (cfg?.seedCost || 15)) + (pl.crop.careCostPaid || 0);
                            const unitCost = totalPlotCost / Math.max(1, finalYield);
                            const oldQ = ag.inventory[cropId] || 0;
                            const oldAvg = ag.avgCost[cropId] || unitCost;
                            ag.inventory[cropId] = oldQ + finalYield;
                            ag.avgCost[cropId] = (oldQ * oldAvg + finalYield * unitCost) / Math.max(1, ag.inventory[cropId]);
                            ag.harvestedTotal = (ag.harvestedTotal || 0) + finalYield;

                            const seedDrop = this._rollHarvestSeedDrop();
                            if (seedDrop > 0) {
                                const sid = 'seed_' + cropId;
                                ag.inventory[sid] = (ag.inventory[sid] || 0) + seedDrop;
                                ag.seedsHarvested = (ag.seedsHarvested || 0) + seedDrop;
                                daySeeds += seedDrop;
                            }

                            dayHarvest += finalYield;
                            matureCount += 1;
                            pl.crop = null;
                        } else {
                            growingCount += 1;
                        }
                    } else if (pl.soilFertility < 95) {
                        pl.soilFertility = Math.min(95, pl.soilFertility + 1);
                    }
                }

                // 空地付费购种播种 & 在田作物照料（仅当管理员允许种植）
                const pc = ag.canPlant ? this._farmerPlantAndCare(ag, season, true) : { bought: 0, planted: 0 };
                growingCount = plots.filter(pl => !!pl.crop).length;

                // 盈余归还农业信贷
                if (ag.loanBalance > 0 && ag.cash > ag.initialCapital * 0.5) {
                    const repay = Math.min(ag.loanBalance, ag.cash - ag.initialCapital * 0.4);
                    const paid = this._collectToTreasury(ag, repay, 'interest');
                    ag.loanBalance = Math.max(0, ag.loanBalance - paid);
                }
                ag.lastAction = `购种${pc.bought}·在田${growingCount}/${plots.length}·熟收${dayHarvest}kg(${matureCount}块)·返种${daySeeds}${dayDead ? `·枯死${dayDead}` : ''}`;
            });

            // 2b. 区域粮商与食品加工厂每日弹性终端消费消耗、加工成本与利润税回流国库
            let consumedToday = 0;
            const consumers = this.activeMerchants.concat(this.activeProcessors || []);
            consumers.forEach(ag => {
                if (ag.status !== 'ACTIVE') return;
                const spotPx = this._getSpotRefPrice(activeProd, ag.homeMarket);
                const baseCost = this._getProdBaseCost(activeProd);
                const demandMult = this.computeElasticDemandMultiplier(spotPx, baseCost);
                const inv = ag.availInventory(activeProd);
                const baseWant = ag.type === 'processor' ? 6 : 4;
                const want = Math.max(1, Math.round(baseWant * demandMult));
                const take = Math.min(inv, want);
                if (take > 0) {
                    ag.inventory[activeProd] = Math.max(0, (ag.inventory[activeProd] || 0) - take);
                    const outputPx = baseCost * 1.48 + Math.max(0, (spotPx - baseCost) * 0.42);
                    const rev = take * outputPx;
                    this._disburseFromTreasury(ag, rev);
                    const procCost = take * baseCost * 0.16;
                    this._collectToTreasury(ag, procCost, 'fee');
                    const profit = rev - procCost - take * spotPx;
                    if (profit > 0) this._collectToTreasury(ag, profit * 0.10, 'tax');
                    consumedToday += take;
                    if (ag.type === 'processor') ag.lastAction = `加工消耗 ${activeProd} ${take}kg`;
                }
            });
            if (this.macroEnv && consumedToday > 0) {
                this.macroEnv.dailyConsumption = this.macroEnv.dailyConsumption * 0.8 + consumedToday * 0.2;
            }
            this._updateStockToUseDays(activeProd);

            // 2c. 记录全员日收益率用于夏普进化评分 + 每 10 天盈利大户抽水 + 热度驱动进化孵化
            this.agents.forEach(ag => {
                if (ag.status === 'ACTIVE') {
                    const eq = ag.computeEquity(getSpot, getMark);
                    const prev = ag.lastEquity || ag.initialCapital || eq;
                    if (!ag.roiHistory) ag.roiHistory = [];
                    ag.roiHistory.push(clamp((eq - prev) / Math.max(1, prev), -0.9, 3.0));
                    if (ag.roiHistory.length > 40) ag.roiHistory.shift();
                    ag.lastEquity = eq;
                }
            });
            if (today % 10 === 0) this._extractWhaleProfits();
            this._spawnEvolutionarySpeculators();

            // 3. 现货与期货均取消单日涨跌幅限制（每日仅刷新昨收盘/昨结价与阶梯提保刹车，不引用 markPrice）
            Object.values(this.spotBooks).forEach(book => {
                const close = book.lastTradePrice || book.prevClose || 15;
                book.setPriceLimits(close, null, null);
                book.dayVolume = 0;
                book.dayTurnover = 0;
                book.dayHigh = close;
                book.dayLow = close;
            });
            Object.entries(this.futBooks).forEach(([pid, book]) => {
                const settle = book.lastTradePrice || book.prevClose || 15;
                const prev = this.futuresState[pid]?.previousPrice || settle;
                this._updateSteppedMarginBrake(pid, settle, prev);
                book.setPriceLimits(settle, null, null);
                book.dayVolume = 0;
                book.dayTurnover = 0;
                book.dayHigh = settle;
                book.dayLow = settle;
                if (this.futuresState[pid]) this.futuresState[pid].previousPrice = settle;
            });

            // 4. 进出口平价阀门 & 国储局收储/抛储
            this._runTradeParityAndStateReserve(activeProd);
            this.ensureFutBookDepth(activeProd, Math.max(50, this.activeFutLevels || 50));
            this._syncAllPricesToGame();
        }

        // ====== 生态面板快照 API ======
        getMarketEcologySnapshot() {
            const today = this._getToday();
            const getSpot = (pid, m) => this._getSpotRefPrice(pid, m);
            const getMark = pid => this._getMarkPrice(pid);
            let activeCount = 0, bankruptCount = 0, totalLiquidations = 0, totalCash = 0, totalEquity = 0;

            const list = this.agents.map(ag => {
                const eq = ag.computeEquity(getSpot, getMark);
                const pnl = eq - ag.initialCapital;
                const roiPct = ag.initialCapital > 0 ? (pnl / ag.initialCapital) * 100 : 0;
                if (ag.status === 'BANKRUPT') bankruptCount += 1;
                else activeCount += 1;
                totalLiquidations += ag.liquidationCount;
                totalCash += ag.cash + ag.frozenCash;
                totalEquity += eq;

                const topInv = Object.entries(ag.inventory)
                    .filter(([, q]) => q > 0)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 3)
                    .map(([pid, q]) => ({ prodId: pid, qty: q }));

                const futPosList = Object.entries(ag.futPositions).map(([pid, pos]) => {
                    const mp = getMark(pid);
                    const upnl = (mp - pos.entryPrice) * pos.qty * (pos.side === 'long' ? 1 : -1);
                    const daysLeft = Math.max(0, (pos.deliveryDay || today + 5) - today);
                    return { prodId: pid, side: pos.side, qty: pos.qty, entryPrice: pos.entryPrice, markPrice: mp, liqPrice: pos.liqPrice, margin: pos.margin, upnl: Math.round(upnl), deliveryDay: pos.deliveryDay, daysLeft };
                });

                const plotsArr = Array.isArray(ag.plots) ? ag.plots : [];
                const plantedPlots = plotsArr.filter(pl => !!pl.crop).length;
                const maturePlots = plotsArr.filter(pl => pl.crop && pl.crop.stage === 'mature').length;

                return {
                    agentId: ag.agentId, name: ag.name, type: ag.type, style: ag.style,
                    typeLabel: TYPE_LABELS[ag.type] || ag.type, homeMarket: ag.homeMarket,
                    status: ag.status, initialCapital: ag.initialCapital,
                    cash: Math.round(ag.cash), frozenCash: Math.round(ag.frozenCash),
                    equity: Math.round(eq), pnl: Math.round(pnl), roiPct: +roiPct.toFixed(1),
                    realizedPnL: Math.round(ag.realizedPnL),
                    liquidationCount: ag.liquidationCount,
                    deliveryCount: ag.deliveryCount || 0,
                    defaultCount: ag.defaultCount || 0,
                    tradeCount: ag.tradeCount,
                    canPlant: !!ag.canPlant,
                    farmPlots: ag.farmPlots,
                    plantedPlots, maturePlots,
                    seedPurchases: ag.seedPurchases || 0,
                    seedsHarvested: ag.seedsHarvested || 0,
                    cropsDied: ag.cropsDied || 0,
                    harvestedTotal: ag.harvestedTotal || 0,
                    topInv, futPositions: futPosList, lastAction: ag.lastAction
                };
            });

            return {
                activeCount,
                bankruptCount,
                totalLiquidations,
                totalDeliveries: this.totalAgentDeliveries,
                totalDefaults: this.totalAgentDefaults,
                totalCash: Math.round(totalCash),
                totalEquity: Math.round(totalEquity),
                insuranceFund: Math.round(this.game.state?.futures?.insuranceFund || 500000),
                participants: list,
                liquidationFeed: this.liquidationFeed.slice(0, 30)
            };
        }

        _maybeSpawnRegionNews() {
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            markets.forEach(m => {
                const cur = this.regionEvents[m.id];
                if (cur && this.simTimeMs < cur.expireAt) return;
                if (Math.random() > 0.009) return;
                const pool = REGION_NEWS_POOL[m.id] || REGION_NEWS_POOL.local;
                const n = pool[Math.floor(Math.random() * pool.length)];
                this.regionEvents[m.id] = { title: n.title, bias: n.bias, vol: n.vol, desc: n.desc, expireAt: this.simTimeMs + 15000 + Math.random() * 18000 };
                try { this.game.addNews?.(`🏛 ${m.name}·${n.title}`, n.desc); } catch (e) {}
            });
        }

        _syncAllPricesToGame() {
            const g = this.game;
            if (!g?.state?.markets) return;
            Object.entries(this.spotBooks).forEach(([key, book]) => {
                if (book.lastTradePrice == null) return;
                const [marketId, prodId] = key.split('|');
                const ms = g.state.markets[marketId];
                if (!ms?.currentPrices) return;
                ms.currentPrices[prodId] = book.lastTradePrice;
                const bidQ = book.totalQty('buy');
                const askQ = book.totalQty('sell');
                ms.status[prodId] = book.isLimitUpLocked() ? 'limit_up'
                    : book.isLimitDownLocked() ? 'limit_down'
                    : bidQ > askQ * 1.25 ? 'hot'
                    : askQ > bidQ * 1.25 ? 'weak'
                    : 'normal';
            });

            if (!g.state.futures) g.state.futures = { quotes: {}, available: [], positions: [], holdings: [], cashSettlement: 0 };
            if (!g.state.futures.quotes) g.state.futures.quotes = {};
            Object.keys(this.futBooks).forEach(prodId => {
                const st = this.futuresState[prodId];
                const book = this.futBooks[prodId];
                if (!st || book.lastTradePrice == null) return;
                const existing = g.state.futures.quotes[prodId];
                if (existing) {
                    existing.price = book.lastTradePrice;
                    existing.markPrice = st.markPrice;
                    existing.indexPrice = st.indexPrice;
                    existing.limitUp = book.limitUp;
                    existing.limitDown = book.limitDown;
                    existing.volume = st.volume || book.dayVolume || existing.volume || 0;
                    existing.openInterest = st.oi;
                    existing.basis = st.basis || 0;
                    existing.dynamicMarginRate = st.dynamicMarginRate || 0.10;
                    existing.marginStepIndex = st.marginStepIndex || 0;
                }
            });
            g.state.futures.available = Object.values(g.state.futures.quotes);
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0);
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
        }

        _recordTradeKline(key, price, qty) {
            if (!this.tickKlines[key]) this.tickKlines[key] = { '1s': [], '5s': [], '10s': [] };
            const now = Date.now();
            [
                { name: '1s', ms: 1000, max: 300 },
                { name: '5s', ms: 5000, max: 240 },
                { name: '10s', ms: 10000, max: 240 }
            ].forEach(({ name, ms, max }) => {
                const arr = this.tickKlines[key][name];
                const bucket = Math.floor(now / ms) * ms;
                let bar = arr.length ? arr[arr.length - 1] : null;
                if (!bar || bar.ts !== bucket) {
                    const openPx = bar ? bar.close : price;
                    bar = { open: openPx, high: Math.max(openPx, price), low: Math.min(openPx, price), close: price, volume: qty, ts: bucket };
                    arr.push(bar);
                    if (arr.length > max) arr.shift();
                } else {
                    bar.high = Math.max(bar.high, price);
                    bar.low = Math.min(bar.low, price);
                    bar.close = price;
                    bar.volume += qty;
                }
            });
        }

        getTickKlines(marketId, prodId, interval) {
            const store = this.tickKlines[this._bookKey(marketId, prodId)];
            return store ? (store[interval] || store['1s'] || []) : [];
        }
        getFutTickKlines(prodId, interval) {
            const store = this.tickKlines['FUT|' + prodId];
            return store ? (store[interval] || store['1s'] || []) : [];
        }
        getOrderBookSnapshot(marketId, prodId, levels = 50) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            const lv = Math.max(1, Math.min(MAX_BOOK_LEVELS, Number(levels) || 50));
            const marketClosed = this.isProductMarketClosed(prodId);
            if (!book) return { bids: [], asks: [], maxLevels: MAX_BOOK_LEVELS, bidLevels: 0, askLevels: 0, last: null, bidQty: 0, askQty: 0, trades: [], imbalance: 0.5, limitUp: null, limitDown: null, isLimitUpLocked: false, isLimitDownLocked: false, marketClosed, spread: null };
            const bids = book.depth('buy', lv, 'PLAYER');
            const asks = book.depth('sell', lv, 'PLAYER');
            return {
                bids,
                asks,
                maxLevels: MAX_BOOK_LEVELS,
                bidLevels: book.countDistinctLevels('buy', MAX_BOOK_LEVELS),
                askLevels: book.countDistinctLevels('sell', MAX_BOOK_LEVELS),
                last: book.lastTradePrice, lastQty: book.lastTradeQty,
                bestBid: book.bestBid(), bestAsk: book.bestAsk(), spread: book.spread(),
                bidQty: book.totalQty('buy'), askQty: book.totalQty('sell'),
                imbalance: book.imbalance(5),
                limitUp: book.limitUp, limitDown: book.limitDown, prevClose: book.prevClose,
                isLimitUpLocked: book.isLimitUpLocked(), isLimitDownLocked: book.isLimitDownLocked(),
                marketClosed,
                trades: book.trades.slice(-14).reverse()
            };
        }
        getFuturesBookSnapshot(prodId, levels = 50) {
            const book = this.futBooks[prodId];
            const st = this.futuresState[prodId] || {};
            const lv = Math.max(1, Math.min(MAX_BOOK_LEVELS, Number(levels) || 50));
            const marketClosed = this.isProductMarketClosed(prodId);
            if (!book) return { bids: [], asks: [], maxLevels: MAX_BOOK_LEVELS, bidLevels: 0, askLevels: 0, last: null, bidQty: 0, askQty: 0, trades: [], basis: 0, markPrice: null, indexPrice: null, imbalance: 0.5, limitUp: null, limitDown: null, isLimitUpLocked: false, isLimitDownLocked: false, marketClosed, oi: 0 };
            const bids = book.depth('buy', lv, 'PLAYER');
            const asks = book.depth('sell', lv, 'PLAYER');
            return {
                bids,
                asks,
                maxLevels: MAX_BOOK_LEVELS,
                bidLevels: book.countDistinctLevels('buy', MAX_BOOK_LEVELS),
                askLevels: book.countDistinctLevels('sell', MAX_BOOK_LEVELS),
                last: book.lastTradePrice, lastQty: book.lastTradeQty,
                bestBid: book.bestBid(), bestAsk: book.bestAsk(), spread: book.spread(),
                bidQty: book.totalQty('buy'), askQty: book.totalQty('sell'),
                imbalance: book.imbalance(5),
                markPrice: st.markPrice || book.markPrice, indexPrice: st.indexPrice || book.indexPrice,
                limitUp: book.limitUp, limitDown: book.limitDown, prevClose: book.prevClose,
                oi: st.oi || 0,
                isLimitUpLocked: book.isLimitUpLocked(), isLimitDownLocked: book.isLimitDownLocked(),
                marketClosed,
                trades: book.trades.slice(-14).reverse(),
                basis: st.basis || 0,
                dynamicMarginRate: st.dynamicMarginRate || 0.10,
                marginStepIndex: st.marginStepIndex || 0
            };
        }
        getMacroSnapshot(prodId = 'wheat') {
            const env = this.macroEnv || {};
            const mon = this.macroMonetary || {};
            const st = this.futuresState[prodId] || {};
            const spotPx = this._multiMarketSpotAnchor(prodId) || this.game?.getRawMarketPrice?.(prodId) || 15;
            const baseCost = this._getProdBaseCost(prodId);
            const reserveStock = Math.round((env.stateReserveStock && env.stateReserveStock[prodId]) || 0);
            return {
                seasonPhase: this._getSeasonPhase(),
                yieldMult: +(env.trueYieldMultiplier ?? 1).toFixed(3),
                rainfallIndex: +(env.rainfallIndex ?? 0.52).toFixed(2),
                droughtIndex: +(env.droughtIndex ?? 0.10).toFixed(2),
                pestIndex: +(env.pestIndex ?? 0.05).toFixed(2),
                elasticDemandMult: +(this.computeElasticDemandMultiplier(spotPx, baseCost)).toFixed(3),
                stockToUseDays: +(env.stockToUseDays ?? 60).toFixed(1),
                intlRefPrice: round2((env.intlRefPrices && env.intlRefPrices[prodId]) || spotPx * 1.15),
                treasuryCash: Math.round(mon.treasuryCash || 0),
                reserveCash: Math.round(mon.reserveCash || 0),
                reserveStock,
                totalFeesCollected: Math.round(mon.totalFeesCollected || 0),
                totalStorageFees: Math.round(mon.totalStorageFees || 0),
                totalInterestCollected: Math.round(mon.totalInterestCollected || 0),
                totalTaxesCollected: Math.round(mon.totalTaxesCollected || 0),
                whaleExtractions: mon.whaleExtractions || 0,
                totalWhaleExtractedCash: Math.round(mon.totalWhaleExtractedCash || 0),
                marginBrakeTriggers: mon.marginBrakeTriggers || 0,
                stateReserveBuys: mon.stateReserveBuys || 0,
                stateReserveSells: mon.stateReserveSells || 0,
                specSpawns: mon.specSpawns || 0,
                totalImports: Math.round(env.totalImports || 0),
                totalExports: Math.round(env.totalExports || 0),
                dynamicMarginRate: st.dynamicMarginRate || 0.10,
                marginStepIndex: st.marginStepIndex || 0
            };
        }
        getRegionEvent(marketId) {
            const e = this.regionEvents[marketId];
            return (!e || this.simTimeMs > e.expireAt) ? null : e;
        }

        // ====== 管理员后台：任意修改模拟玩家/做市商数据与持久化导入导出 ======
        updateAgentAdmin(agentId, patch = {}) {
            const ag = this.agentMap.get(agentId);
            if (!ag) return { ok: false, error: '未找到指定模拟账户' };

            if (patch.name !== undefined && String(patch.name).trim()) {
                ag.name = String(patch.name).trim().slice(0, 48);
            }
            if (patch.homeMarket !== undefined && ['local', 'city', 'port', 'factory'].includes(String(patch.homeMarket))) {
                ag.homeMarket = String(patch.homeMarket);
            }
            if (patch.status === 'ACTIVE' || patch.status === 'BANKRUPT') {
                ag.status = patch.status;
                if (patch.status === 'BANKRUPT') {
                    Object.values(this.spotBooks).forEach(b => b.cancelByOwner(ag.agentId, null, null, 'ADMIN'));
                    Object.values(this.futBooks).forEach(b => b.cancelByOwner(ag.agentId, null, null, 'ADMIN'));
                    ag.bankruptAt = Date.now();
                } else {
                    ag.bankruptAt = null;
                }
            }
            if (patch.cash !== undefined && Number.isFinite(Number(patch.cash))) {
                ag.cash = Math.max(0, round2(Number(patch.cash)));
            }
            if (patch.initialCapital !== undefined && Number.isFinite(Number(patch.initialCapital))) {
                ag.initialCapital = Math.max(0, round2(Number(patch.initialCapital)));
            }
            if (patch.loanBalance !== undefined && Number.isFinite(Number(patch.loanBalance))) {
                ag.loanBalance = Math.max(0, round2(Number(patch.loanBalance)));
            }
            if (patch.riskAppetite !== undefined && Number.isFinite(Number(patch.riskAppetite))) {
                ag.riskAppetite = clamp(Number(patch.riskAppetite), 0.01, 1.0);
            }
            if (Array.isArray(patch.leverageRange) && patch.leverageRange.length === 2) {
                const lo = clamp(Number(patch.leverageRange[0]) || 0.05, 0.02, 0.9);
                const hi = clamp(Number(patch.leverageRange[1]) || lo, lo, 0.95);
                ag.leverageRange = [lo, hi];
            }
            if (patch.reactionMs !== undefined && Number.isFinite(Number(patch.reactionMs))) {
                ag.reactionMs = clamp(Math.floor(Number(patch.reactionMs)), 50, 10000);
            }
            if (patch.specSubtype !== undefined && String(patch.specSubtype).trim()) {
                ag.specSubtype = String(patch.specSubtype).trim();
            }
            if (patch.sentiment !== undefined && Number.isFinite(Number(patch.sentiment))) {
                ag.sentiment = clamp(Number(patch.sentiment), -1, 1);
            }
            if (Array.isArray(patch.specialtyCrops)) {
                ag.specialtyCrops = patch.specialtyCrops.map(x => String(x)).filter(Boolean);
            }
            if (patch.canPlant !== undefined) {
                ag.canPlant = !!patch.canPlant;
                if (ag.canPlant && (!Array.isArray(ag.plots) || ag.plots.length === 0)) {
                    const count = Math.max(10, Math.floor(Number(patch.farmPlots) || ag.farmPlots || 12));
                    ag.farmPlots = count;
                    ag.plots = Array.from({ length: count }, (_, idx) => ({
                        id: idx, soilWater: 80, soilFertility: 85, weeds: 0, pests: 0, crop: null
                    }));
                }
            }
            if (patch.farmPlots !== undefined && Number.isFinite(Number(patch.farmPlots))) {
                const nextCount = clamp(Math.floor(Number(patch.farmPlots)), 0, 500);
                ag.farmPlots = nextCount;
                if (!Array.isArray(ag.plots)) ag.plots = [];
                if (ag.plots.length > nextCount) {
                    ag.plots = ag.plots.slice(0, nextCount);
                } else {
                    while (ag.plots.length < nextCount) {
                        ag.plots.push({
                            id: ag.plots.length, soilWater: 80, soilFertility: 85, weeds: 0, pests: 0, crop: null
                        });
                    }
                }
            }
            if (patch.clearPlots && Array.isArray(ag.plots)) {
                ag.plots.forEach(pl => { pl.crop = null; });
            }
            if (patch.clearFutPositions) {
                Object.values(this.futBooks).forEach(b => b.cancelByOwner(ag.agentId, null, null, 'ADMIN'));
                ag.futPositions = {};
            }
            if (patch.clearInventory) {
                Object.values(this.spotBooks).forEach(b => b.cancelByOwner(ag.agentId, 'sell', null, 'ADMIN'));
                ag.inventory = {};
                ag.frozenInventory = {};
            }
            if (patch.inventorySet && typeof patch.inventorySet === 'object') {
                Object.entries(patch.inventorySet).forEach(([pid, rawQ]) => {
                    const q = Math.floor(Number(rawQ));
                    if (!Number.isFinite(q) || q < 0) return;
                    if (q === 0) {
                        delete ag.inventory[pid];
                        if (ag.frozenInventory[pid]) ag.frozenInventory[pid] = 0;
                    } else {
                        ag.inventory[pid] = q;
                        if ((ag.frozenInventory[pid] || 0) > q) ag.frozenInventory[pid] = q;
                        if (!ag.avgCost[pid]) ag.avgCost[pid] = this._getSpotRefPrice(pid, ag.homeMarket) || 10;
                    }
                });
            }
            ag.lastAction = '管理员已更新账户';
            this._rebuildIndexes();
            return { ok: true, agent: ag };
        }

        exportAgentsState() {
            return this.agents.map(ag => ({
                agentId: ag.agentId,
                name: ag.name,
                type: ag.type,
                style: ag.style,
                homeMarket: ag.homeMarket,
                status: ag.status,
                initialCapital: ag.initialCapital,
                cash: round2(ag.cash),
                frozenCash: 0,
                inventory: { ...ag.inventory },
                avgCost: { ...ag.avgCost },
                futPositions: JSON.parse(JSON.stringify(ag.futPositions || {})),
                realizedPnL: round2(ag.realizedPnL || 0),
                liquidationCount: ag.liquidationCount || 0,
                deliveryCount: ag.deliveryCount || 0,
                defaultCount: ag.defaultCount || 0,
                tradeCount: ag.tradeCount || 0,
                canPlant: !!ag.canPlant,
                farmPlots: ag.farmPlots || 0,
                specialtyCrops: [...(ag.specialtyCrops || [])],
                plots: JSON.parse(JSON.stringify(ag.plots || [])),
                seedPurchases: ag.seedPurchases || 0,
                seedsHarvested: ag.seedsHarvested || 0,
                cropsDied: ag.cropsDied || 0,
                plantedTotal: ag.plantedTotal || 0,
                harvestedTotal: ag.harvestedTotal || 0,
                loanBalance: round2(ag.loanBalance || 0),
                riskAppetite: ag.riskAppetite,
                leverageRange: [...(ag.leverageRange || [0.1, 0.2])],
                reactionMs: ag.reactionMs,
                specSubtype: ag.specSubtype,
                sentiment: ag.sentiment || 0,
                lastAction: ag.lastAction || ''
            }));
        }

        importAgentsState(list) {
            if (!Array.isArray(list) || !list.length) return 0;
            let count = 0;
            for (let i = 0; i < list.length; i++) {
                const s = list[i];
                if (!s || !s.agentId) continue;
                let ag = this.agentMap.get(s.agentId);
                if (!ag) {
                    ag = new MarketParticipant(s.agentId, s.type || 'retail', s.name || s.agentId, s.initialCapital ?? INITIAL_AGENT_CAPITAL, s.homeMarket || 'local', {
                        canPlant: !!s.canPlant,
                        farmPlots: s.farmPlots || 0,
                        specialtyCrops: s.specialtyCrops || [],
                        style: s.style,
                        riskAppetite: s.riskAppetite,
                        leverageRange: s.leverageRange,
                        reactionMs: s.reactionMs,
                        specSubtype: s.specSubtype
                    });
                    this._registerAgent(ag, false);
                }
                ag.name = s.name || ag.name;
                ag.homeMarket = s.homeMarket || ag.homeMarket;
                ag.status = s.status === 'BANKRUPT' ? 'BANKRUPT' : 'ACTIVE';
                ag.initialCapital = Math.max(0, round2(Number(s.initialCapital ?? ag.initialCapital)));
                ag.cash = Math.max(0, round2(Number(s.cash ?? ag.cash)));
                ag.frozenCash = 0;
                ag.inventory = s.inventory && typeof s.inventory === 'object' ? { ...s.inventory } : {};
                ag.frozenInventory = {};
                ag.avgCost = s.avgCost && typeof s.avgCost === 'object' ? { ...s.avgCost } : {};
                ag.futPositions = s.futPositions && typeof s.futPositions === 'object' ? JSON.parse(JSON.stringify(s.futPositions)) : {};
                ag.realizedPnL = round2(Number(s.realizedPnL || 0));
                ag.liquidationCount = Number(s.liquidationCount || 0);
                ag.deliveryCount = Number(s.deliveryCount || 0);
                ag.defaultCount = Number(s.defaultCount || 0);
                ag.tradeCount = Number(s.tradeCount || 0);
                ag.canPlant = !!s.canPlant;
                ag.farmPlots = Number(s.farmPlots || 0);
                ag.specialtyCrops = Array.isArray(s.specialtyCrops) ? [...s.specialtyCrops] : ag.specialtyCrops;
                ag.plots = Array.isArray(s.plots) ? JSON.parse(JSON.stringify(s.plots)) : ag.plots;
                ag.seedPurchases = Number(s.seedPurchases || 0);
                ag.seedsHarvested = Number(s.seedsHarvested || 0);
                ag.cropsDied = Number(s.cropsDied || 0);
                ag.plantedTotal = Number(s.plantedTotal || 0);
                ag.harvestedTotal = Number(s.harvestedTotal || 0);
                ag.loanBalance = round2(Number(s.loanBalance || 0));
                if (s.riskAppetite != null) ag.riskAppetite = clamp(Number(s.riskAppetite), 0.01, 1);
                if (Array.isArray(s.leverageRange) && s.leverageRange.length === 2) ag.leverageRange = [...s.leverageRange];
                if (s.reactionMs != null) ag.reactionMs = clamp(Math.floor(Number(s.reactionMs)), 50, 10000);
                if (s.specSubtype) ag.specSubtype = s.specSubtype;
                if (s.sentiment != null) ag.sentiment = clamp(Number(s.sentiment), -1, 1);
                if (s.lastAction) ag.lastAction = s.lastAction;
                count += 1;
            }
            this._rebuildIndexes();
            return count;
        }
    }

    const exported = {
        EXCHANGE_FEES,
        PRICE_LIMIT_BAND,
        MAX_BOOK_LEVELS,
        FUTURES_DELIVERY_CYCLE_DAYS,
        INITIAL_AGENT_CAPITAL,
        ALL_SEED_PRODUCT_IDS,
        DEFAULT_SIM_CONFIG,
        getNextUnifiedDeliveryDay,
        TYPE_LABELS,
        CLOBOrderBook,
        MarketParticipant,
        MultiAgentMarket,
        REGION_NEWS_POOL,
        toTicks,
        fromTicks,
        round2,
        formatClock
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
    if (typeof root !== 'undefined') {
        Object.assign(root, exported);
    }
})(typeof window !== 'undefined' ? window : globalThis);
