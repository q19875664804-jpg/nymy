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
            maker: 0.0002,      // 0.02% Maker
            taker: 0.0005,      // 0.05% Taker
            liquidation: 0.0050 // 0.50% 强平清算费（注入风险准备金）
        }
    };

    const PRICE_LIMIT_BAND = 0.10; // 每日 ±10% 涨跌停限制
    const TICK_SCALE = 100;        // 最小变动价位 0.01 元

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
            this.bandPct = options.bandPct != null ? options.bandPct : PRICE_LIMIT_BAND;

            this.bids = []; // 买盘：priceTicks 降序，seq 升序
            this.asks = []; // 卖盘：priceTicks 升序，seq 升序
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

            if (options.prevClose && options.prevClose > 0) {
                this.setPriceLimits(options.prevClose, this.bandPct);
            }
        }

        setPriceLimits(prevClose, bandPct = this.bandPct) {
            const pc = Math.max(0.05, round2(prevClose));
            this.bandPct = bandPct;
            this.prevClose = pc;
            this.prevCloseTicks = toTicks(pc);
            this.limitUpTicks = Math.max(this.prevCloseTicks + 1, Math.round(this.prevCloseTicks * (1 + bandPct)));
            this.limitDownTicks = Math.max(1, Math.round(this.prevCloseTicks * (1 - bandPct)));
            this.limitUp = fromTicks(this.limitUpTicks);
            this.limitDown = fromTicks(this.limitDownTicks);
            if (this.lastTradePrice == null) this.lastTradePrice = pc;
            if (this.markPrice == null) this.markPrice = pc;
            if (this.indexPrice == null) this.indexPrice = pc;
        }

        isPriceInLimits(priceTicks) {
            if (this.limitUpTicks == null || this.limitDownTicks == null) return true;
            return priceTicks >= this.limitDownTicks && priceTicks <= this.limitUpTicks;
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

        depth(side, levels = 10, ownerId = null) {
            const arr = side === 'buy' ? this.bids : this.asks;
            const map = new Map();
            for (let i = 0; i < arr.length; i++) {
                const o = arr[i];
                if (o.remaining <= 0) continue;
                let entry = map.get(o.priceTicks);
                if (!entry) {
                    entry = {
                        priceTicks: o.priceTicks,
                        price: fromTicks(o.priceTicks),
                        qty: 0,
                        orderCount: 0,
                        ownerQty: 0
                    };
                    map.set(o.priceTicks, entry);
                }
                entry.qty += o.remaining;
                entry.orderCount += 1;
                if (ownerId && o.ownerId === ownerId) {
                    entry.ownerQty += o.remaining;
                }
            }
            const sorted = [...map.values()].sort((a, b) =>
                side === 'buy' ? b.priceTicks - a.priceTicks : a.priceTicks - b.priceTicks
            );
            let cumQty = 0;
            return sorted.slice(0, levels).map(r => {
                cumQty += r.qty;
                return {
                    price: r.price,
                    qty: r.qty,
                    cumQty,
                    orderCount: r.orderCount,
                    ownerQty: r.ownerQty
                };
            });
        }

        _insertResting(order) {
            const arr = order.side === 'buy' ? this.bids : this.asks;
            // 按严格价格-时间优先插入，保持有序，避免每次全量排序
            let idx = arr.length;
            if (order.side === 'buy') {
                for (let i = 0; i < arr.length; i++) {
                    const cur = arr[i];
                    if (order.priceTicks > cur.priceTicks || (order.priceTicks === cur.priceTicks && order.seq < cur.seq)) {
                        idx = i;
                        break;
                    }
                }
            } else {
                for (let i = 0; i < arr.length; i++) {
                    const cur = arr[i];
                    if (order.priceTicks < cur.priceTicks || (order.priceTicks === cur.priceTicks && order.seq < cur.seq)) {
                        idx = i;
                        break;
                    }
                }
            }
            arr.splice(idx, 0, order);
        }

        _doesCross(side, priceTicks, restingOrder) {
            if (side === 'buy') return priceTicks >= restingOrder.priceTicks;
            return priceTicks <= restingOrder.priceTicks;
        }

        _canFillAll(side, qty, type, limitTicks, ownerId) {
            const opp = side === 'buy' ? this.asks : this.bids;
            let avail = 0;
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

        /**
         * 非破坏性订单撮合模拟（准确反映真实深度、STP 排除自挂单、涨跌停限制与 FOK/Post-Only 校验）
         */
        simulateOrder(side, qty, opts = {}) {
            const type = String(opts.type || 'MARKET').toUpperCase();
            const tif = type === 'MARKET' ? 'IOC' : String(opts.tif || 'GTC').toUpperCase();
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
                        reason: `委托价超出涨跌停限制 [¥${this.limitDown.toFixed(2)} ~ ¥${this.limitUp.toFixed(2)}]`
                    };
                }
            }

            const opp = side === 'buy' ? this.asks : this.bids;
            const bestOpp = side === 'buy' ? this.bestAskOrder() : this.bestBidOrder();

            if (type === 'LIMIT' && tif === 'POST_ONLY' && bestOpp && this._doesCross(side, limitTicks, bestOpp)) {
                return {
                    filled: 0, unfilled: targetQty, avgPrice: fromTicks(limitTicks), cost: 0, slippagePct: 0, levelsUsed: 0,
                    wouldRejectLimit: false, wouldRejectFOK: false, wouldRejectPostOnly: true,
                    reason: `只做 Maker 单会立即吃单（最优对手价 ¥${bestOpp.price.toFixed(2)}），将被交易所拒绝`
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
                reason: filled === 0 ? '当前盘口无可成交对手单' : (rem > 0 ? `深度有限，预计成交 ${filled}，余 ${rem}` : '预计全部成交')
            };
        }

        /**
         * 核心真实撮合入口：所有玩家与多智能体统一走此接口
         */
        submitOrder(rawOrder) {
            const side = rawOrder.side === 'sell' ? 'sell' : 'buy';
            const type = String(rawOrder.type || 'LIMIT').toUpperCase();
            const tif = type === 'MARKET' ? 'IOC' : String(rawOrder.tif || 'GTC').toUpperCase();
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
            if (type === 'LIMIT') {
                priceTicks = toTicks(rawOrder.price);
                if (priceTicks <= 0) {
                    return { ok: false, status: 'REJECTED_INVALID_PRICE', reason: '委托价格必须大于 0', filled: 0, remaining: qty, fills: [], stpCanceled: [] };
                }
                if (!rawOrder.bypassPriceLimit && !this.isPriceInLimits(priceTicks)) {
                    return {
                        ok: false,
                        status: 'REJECTED_PRICE_LIMIT',
                        reason: `委托价 ¥${fromTicks(priceTicks).toFixed(2)} 超出今日涨跌停限制 [¥${this.limitDown.toFixed(2)} ~ ¥${this.limitUp.toFixed(2)}]`,
                        filled: 0,
                        remaining: qty,
                        fills: [],
                        stpCanceled: []
                    };
                }
                price = fromTicks(priceTicks);
            }

            // POST_ONLY：若立即触及对手最优价，原子拒单，绝不吃单也不触发 STP
            if (type === 'LIMIT' && tif === 'POST_ONLY') {
                const bestOpp = side === 'buy' ? this.bestAskOrder() : this.bestBidOrder();
                if (bestOpp && this._doesCross(side, priceTicks, bestOpp)) {
                    return {
                        ok: false,
                        status: 'REJECTED_POST_ONLY',
                        reason: `只做 Maker (Post-Only) 拒单：委托价会与最优对手价 ¥${bestOpp.price.toFixed(2)} 立即成交`,
                        filled: 0,
                        remaining: qty,
                        fills: [],
                        stpCanceled: []
                    };
                }
            }

            // FOK：原子预检是否可全额成交（排除自身挂单），不足则零变更直接撤单
            if (type === 'LIMIT' && tif === 'FOK') {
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
                type,
                tif,
                price: type === 'MARKET' ? null : price,
                priceTicks: type === 'MARKET' ? null : priceTicks,
                quantity: qty,
                remaining: qty,
                filledQty: 0,
                filledNotional: 0,
                positionAction: rawOrder.positionAction || 'open', // 'open' | 'close'（期货精确 OI 用）
                ts,
                status: 'NEW',
                isFutures: this.isFutures,
                isPlayer: !!rawOrder.isPlayer || ownerId === 'PLAYER',
                isMM: !!rawOrder.isMM
            };

            const opp = side === 'buy' ? this.asks : this.bids;
            const fills = [];
            const stpCanceled = [];

            // 主撮合循环：严格按照对手盘价格-时间优先逐笔成交
            while (order.remaining > 0 && opp.length > 0) {
                const top = opp[0];
                if (top.remaining <= 0) {
                    opp.shift();
                    continue;
                }
                if (type === 'LIMIT' && !this._doesCross(side, priceTicks, top)) {
                    break;
                }

                // 自成交防范 (STP - Cancel Resting)：撤销自己已有挂单并通知回调解冻资金/库存/保证金
                if (ownerId && top.ownerId === ownerId) {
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

                const fillQty = Math.min(order.remaining, top.remaining);
                const execPrice = top.price; // 严格按 Maker (挂单方) 价格成交
                const execTicks = top.priceTicks;

                top.remaining -= fillQty;
                top.filledQty = (top.filledQty || 0) + fillQty;
                top.filledNotional = (top.filledNotional || 0) + execPrice * fillQty;
                top.status = top.remaining <= 0 ? 'FILLED' : 'PARTIALLY_FILLED';

                order.remaining -= fillQty;
                order.filledQty += fillQty;
                order.filledNotional += execPrice * fillQty;

                if (top.remaining <= 0) {
                    opp.shift();
                }

                const buyOrder = side === 'buy' ? order : top;
                const sellOrder = side === 'sell' ? order : top;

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
                    side, // taker side ('buy' | 'sell')
                    takerSide: side,
                    makerOrderId: top.orderId,
                    takerOrderId: order.orderId,
                    makerOwnerId: top.ownerId,
                    takerOwnerId: order.ownerId,
                    buyAgent: buyOrder.ownerId,
                    sellAgent: sellOrder.ownerId,
                    makerOrder: top,
                    takerOrder: order,
                    buyOrder,
                    sellOrder,
                    ts: rawOrder.realTs || Date.now(),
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
                fills.push(trade);

                if (typeof this.onTrade === 'function') {
                    this.onTrade(trade, this);
                }
            }

            // 处理未成交余量
            if (order.remaining <= 0) {
                order.status = 'FILLED';
            } else if (type === 'MARKET' || tif === 'IOC') {
                order.status = order.filledQty > 0 ? 'PARTIALLY_FILLED' : 'EXPIRED';
                const expiredQty = order.remaining;
                if (typeof this.onOrderCanceled === 'function' && expiredQty > 0) {
                    this.onOrderCanceled(order, type === 'MARKET' ? 'MARKET_UNFILLED' : 'IOC_EXPIRED', expiredQty);
                }
            } else {
                // GTC 或 POST_ONLY 入簿排队
                order.status = order.filledQty > 0 ? 'PARTIALLY_FILLED' : 'OPEN';
                this._insertResting(order);
            }

            // 若有成交，立即评估依赖最新成交价 (last) 的条件单
            if (fills.length > 0 && !rawOrder._fromStop) {
                this.evaluateStops('last');
            }

            const avgPrice = order.filledQty > 0 ? +(order.filledNotional / order.filledQty).toFixed(4) : 0;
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
                    order.status === 'OPEN' ? '已挂入盘口等待撮合' :
                    order.status === 'PARTIALLY_FILLED' && (type === 'MARKET' || tif === 'IOC') ? `部分成交 ${order.filledQty}，其余 ${order.remaining} 已按 IOC 撤单` :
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
                tif: orderType === 'STOP_MARKET' ? 'IOC' : (rawStop.tif || 'GTC'),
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
                if (this.limitDownTicks != null && this.limitUpTicks != null) {
                    mp = clamp(mp, this.limitDownTicks, this.limitUpTicks);
                }
                this.markPrice = fromTicks(mp);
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
                    tif: st.type === 'STOP_LIMIT' ? (st.tif || 'GTC') : 'IOC',
                    price: st.type === 'STOP_LIMIT' ? st.limitPrice : undefined,
                    qty: st.quantity,
                    frozenCash: st.frozenCash || 0,
                    frozenMargin: st.frozenMargin || 0,
                    marginRate: st.marginRate,
                    deliveryDays: st.deliveryDays,
                    positionAction: st.positionAction || 'open',
                    targetPositionId: st.targetPositionId || null,
                    isPlayer: st.isPlayer,
                    _fromStop: true
                };
                const childRes = this.submitOrder(childOrder);
                if (childRes.order && childRes.order.remaining > 0 && (childRes.status === 'OPEN' || childRes.status === 'PARTIALLY_FILLED') && childRes.order.type === 'LIMIT' && childRes.order.tif !== 'IOC') {
                    if (typeof this.onOrderRested === 'function') this.onOrderRested(childRes.order);
                }
                results.push(childRes);
            });
            return results;
        }

        cancelOrder(orderId, reason = 'USER') {
            for (const sideArr of [this.bids, this.asks]) {
                const idx = sideArr.findIndex(o => o.orderId === orderId);
                if (idx >= 0) {
                    const [order] = sideArr.splice(idx, 1);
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
            const lists = side === 'buy' ? [this.bids] : side === 'sell' ? [this.asks] : [this.bids, this.asks];
            lists.forEach(arr => {
                for (let i = arr.length - 1; i >= 0; i--) {
                    const o = arr[i];
                    if (o.ownerId === ownerId && (!predicate || predicate(o))) {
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
                status: rem < qty ? 'PARTIALLY_FILLED' : 'OPEN',
                isFutures: this.isFutures,
                isPlayer: true
            };
            this._insertResting(order);
            return order;
        }
    }

    // ==========================================
    // 2. 市场参与者 (多智能体真实账户)
    // ==========================================
    class MarketParticipant {
        constructor(id, type, name, capital, marketId) {
            this.agentId = id;
            this.type = type; // 'market_maker' | 'fundamental' | 'momentum' | 'arbitrage' | 'retail'
            this.name = name;
            this.homeMarket = marketId;
            this.initialCapital = capital;
            this.cash = capital;
            this.inventory = {};    // { prodId: qty }
            this.targetInv = {};    // { prodId: targetQty } (做市商库存偏斜用)
            this.futPosition = {};  // { prodId: netSignedQty } (>0 多, <0 空)
            this.nextDecisionAt = 0;
            this.reactionMs = 200 + Math.floor(Math.random() * 1400);
            this.isMarketMaker = type === 'market_maker';
        }
    }

    // ==========================================
    // 3. 多智能体全品类真实撮合交易生态 (现货 4×57 + 期货 36)
    // ==========================================
    class MultiAgentMarket {
        constructor(game) {
            this.game = game;
            this.agents = [];
            this.spotBooks = {};
            this.futBooks = {};
            this.futuresState = {};
            this.playerOrders = [];
            this.playerFutOrders = [];
            this.regionEvents = {};
            this.tradeTape = [];
            this.tickKlines = {};
            this.emaShort = {};
            this.emaLong = {};
            this.simTimeMs = 0;
            this._lastMMMs = 0;
            this._bgSpotCursor = 0;
            this._bgFutCursor = 0;
            this.orderSeq = 1;
        }

        _bookKey(marketId, prodId) {
            return `${marketId}|${prodId}`;
        }

        bootstrap() {
            this.agents = [];
            this.spotBooks = {};
            this.futBooks = {};
            this.futuresState = {};
            this.playerOrders = [];
            this.playerFutOrders = [];
            this.regionEvents = {};
            this.tradeTape = [];
            this.tickKlines = {};
            this.emaShort = {};
            this.emaLong = {};
            this.orderSeq = 1;

            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            const allSpotProducts = this.game.getAllMarketProductIds();
            const allFutProducts = this.game.getAllFuturesProductIds();

            // 为每个市场构建 5 类真实角色参与者
            markets.forEach(m => {
                const roster = [
                    { type: 'market_maker', name: '主力做市', cap: 6500000, reaction: 220 },
                    { type: 'fundamental', name: '基本面机构', cap: 1800000, reaction: 650 },
                    { type: 'momentum', name: '量化CTA', cap: 1200000, reaction: 480 },
                    { type: 'arbitrage', name: '跨市套利', cap: 2000000, reaction: 400 },
                    { type: 'retail', name: '现货商户A', cap: 450000, reaction: 520 },
                    { type: 'retail', name: '现货商户B', cap: 450000, reaction: 680 }
                ];

                roster.forEach((r, idx) => {
                    const a = new MarketParticipant(
                        `${m.id}_${r.type}_${idx + 1}`,
                        r.type,
                        `${(m.shortName || m.name).slice(0, 4)}-${r.name}`,
                        r.cap,
                        m.id
                    );
                    a.reactionMs = r.reaction;
                    allSpotProducts.forEach(pid => {
                        const baseInv = r.type === 'market_maker' ? 4000 : 600;
                        a.inventory[pid] = baseInv;
                        a.targetInv[pid] = baseInv;
                    });
                    allFutProducts.forEach(pid => {
                        a.futPosition[pid] = 0;
                    });
                    this.agents.push(a);
                });

                // 初始化现货真实订单簿（含 ±10% 涨跌停板）
                allSpotProducts.forEach(pid => {
                    const key = this._bookKey(m.id, pid);
                    const stateMs = this.game.state?.markets?.[m.id];
                    const curPx = stateMs?.currentPrices?.[pid] || this.game.getRawMarketPrice(pid, m.id) || 15;
                    const prevClose = stateMs?.yesterdayPrices?.[pid] || curPx;
                    const book = new CLOBOrderBook(key, {
                        isFutures: false,
                        prevClose,
                        bandPct: PRICE_LIMIT_BAND,
                        onTrade: (t) => this._onSpotTrade(t),
                        onOrderCanceled: (o, reason, qty) => this._onSpotOrderCanceled(o, reason, qty),
                        onStopTriggered: (st, px) => this.game.onPlayerStopTriggered?.('spot', st, px),
                        onOrderRested: (o) => { if (o.ownerId === 'PLAYER' && !this.playerOrders.some(x => x.orderId === o.orderId)) this.playerOrders.push(o); }
                    });
                    book.lastTradePrice = round2(clamp(curPx, book.limitDown, book.limitUp));
                    book.dayHigh = book.lastTradePrice;
                    book.dayLow = book.lastTradePrice;
                    this.spotBooks[key] = book;
                    this.emaShort[key] = book.lastTradePrice;
                    this.emaLong[key] = book.lastTradePrice;
                });
            });

            // 初始化期货真实订单簿（含标记价格 Mark Price、精确 OI 与 ±10% 涨跌停板）
            allFutProducts.forEach(pid => {
                const existingQuote = this.game.state?.futures?.quotes?.[pid];
                const spots = markets.map(m => this.game.state?.markets?.[m.id]?.currentPrices?.[pid]).filter(x => x > 0);
                const anchor = spots.length ? spots.reduce((a, b) => a + b, 0) / spots.length : 15;
                const prevClose = existingQuote?.previousPrice || anchor;
                const initPx = existingQuote?.price || round2(anchor * (1 + (Math.random() - 0.5) * 0.006));
                const book = new CLOBOrderBook('FUT|' + pid, {
                    isFutures: true,
                    prevClose,
                    bandPct: PRICE_LIMIT_BAND,
                    onTrade: (t) => this._onFuturesTrade(pid, t),
                    onOrderCanceled: (o, reason, qty) => this._onFutOrderCanceled(o, reason, qty),
                    onStopTriggered: (st, px) => this.game.onPlayerStopTriggered?.('futures', st, px),
                    onOrderRested: (o) => { if (o.ownerId === 'PLAYER' && !this.playerFutOrders.some(x => x.orderId === o.orderId)) this.playerFutOrders.push(o); }
                });
                const clampedInit = round2(clamp(initPx, book.limitDown, book.limitUp));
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
                    oi: Math.max(0, existingQuote?.openInterest != null ? existingQuote.openInterest : 1200 + Math.floor(Math.random() * 1800)),
                    volume: existingQuote?.volume || 0
                };
            });

            // 铺设初始做市商十档双边流动性
            this._refreshMMAll(true);

            // 恢复玩家存档中的现货 GTC 挂单
            if (Array.isArray(this.game.state?.spotLimitOrders)) {
                this.game.state.spotLimitOrders.forEach(saved => {
                    if (!saved || !(saved.remaining > 0)) return;
                    const book = this.spotBooks[this._bookKey(saved.marketId, saved.productId)];
                    if (!book) return;
                    const restored = book.restoreOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                    if (restored) this.playerOrders.push(restored);
                });
            }

            // 恢复玩家存档中的现货条件单
            if (Array.isArray(this.game.state?.spotStopOrders)) {
                this.game.state.spotStopOrders.forEach(saved => {
                    if (!saved || saved.status !== 'WATCHING') return;
                    const book = this.spotBooks[this._bookKey(saved.marketId, saved.productId)];
                    if (book) book.placeStopOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                });
            }

            // 恢复玩家存档中的期货 GTC 挂单
            if (Array.isArray(this.game.state?.futures?.openOrders)) {
                this.game.state.futures.openOrders.forEach(saved => {
                    if (!saved || !(saved.remaining > 0)) return;
                    const book = this.futBooks[saved.productId];
                    if (!book) return;
                    const restored = book.restoreOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                    if (restored) this.playerFutOrders.push(restored);
                });
            }

            // 恢复玩家存档中的期货条件单
            if (Array.isArray(this.game.state?.futures?.stopOrders)) {
                this.game.state.futures.stopOrders.forEach(saved => {
                    if (!saved || saved.status !== 'WATCHING') return;
                    const book = this.futBooks[saved.productId];
                    if (book) book.placeStopOrder({ ...saved, ownerId: 'PLAYER', isPlayer: true });
                });
            }

            // 预先产生数笔真实有机成交，让初始盘口与成交流活跃
            const activeSpot = this._getActiveSpotProd();
            const activeFut = this.game.currentFutureProductId || 'wheat';
            MARKETS_CONFIG.forEach(m => {
                this._runAgentRoundForSpotBook(m.id, activeSpot, true);
            });
            this._runAgentRoundForFutBook(activeFut, true);
            this._updateAllMarkPrices();
            this._syncAllPricesToGame();
        }

        _getActiveSpotProd() {
            if (typeof document !== 'undefined') {
                const el = document.getElementById('crop-market-select');
                if (el && el.value) return el.value;
            }
            return 'wheat';
        }

        _getActiveSpotMarket() {
            if (typeof document !== 'undefined') {
                const el = document.getElementById('market-select');
                if (el && el.value) return el.value;
            }
            return (typeof MARKETS_CONFIG !== 'undefined' && MARKETS_CONFIG[0]?.id) || 'local';
        }

        tick(dtSec) {
            this.simTimeMs += dtSec * 1000;
            this._maybeSpawnRegionNews();

            const activeSpotProd = this._getActiveSpotProd();
            const activeFutProd = this.game.currentFutureProductId || 'wheat';
            const allSpotProds = this.game.getAllMarketProductIds();
            const allFutProds = this.game.getAllFuturesProductIds();
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];

            // 1. 做市商高频维护活跃品种，低频轮巡后台品种（增量撤补，不抹除玩家与自然排队）
            if (this.simTimeMs - this._lastMMMs >= 420) {
                this._lastMMMs = this.simTimeMs;
                markets.forEach(m => {
                    this._maintainMMQuotesForSpot(m.id, activeSpotProd);
                });
                this._maintainMMQuotesForFut(activeFutProd);

                // 后台轮巡 4 个现货品种 + 3 个期货品种
                for (let k = 0; k < 4 && allSpotProds.length; k++) {
                    const pid = allSpotProds[(this._bgSpotCursor + k) % allSpotProds.length];
                    if (pid !== activeSpotProd) {
                        markets.forEach(m => this._maintainMMQuotesForSpot(m.id, pid));
                    }
                }
                this._bgSpotCursor = (this._bgSpotCursor + 4) % Math.max(1, allSpotProds.length);

                for (let k = 0; k < 3 && allFutProds.length; k++) {
                    const pid = allFutProds[(this._bgFutCursor + k) % allFutProds.length];
                    if (pid !== activeFutProd) this._maintainMMQuotesForFut(pid);
                }
                this._bgFutCursor = (this._bgFutCursor + 3) % Math.max(1, allFutProds.length);
            }

            // 2. 多智能体决策：活跃品种高频参与，后台轮巡参与
            markets.forEach(m => {
                this._runAgentRoundForSpotBook(m.id, activeSpotProd, false);
            });
            this._runAgentRoundForFutBook(activeFutProd, false);

            // 后台随机撮合少量品种，保持全市场有机演化
            if (allSpotProds.length && markets.length) {
                const m = markets[Math.floor(Math.random() * markets.length)];
                const pid = allSpotProds[Math.floor(Math.random() * allSpotProds.length)];
                if (pid !== activeSpotProd) this._runAgentRoundForSpotBook(m.id, pid, false);
            }
            if (allFutProds.length) {
                const pid = allFutProds[Math.floor(Math.random() * allFutProds.length)];
                if (pid !== activeFutProd) this._runAgentRoundForFutBook(pid, false);
            }

            // 3. 跨市场现货套利与期现套利（通过真实下单推动价格自然收敛）
            this._runArbitrageur(activeSpotProd, activeFutProd);

            // 4. 更新期货指数价 / 标记价格 (Mark Price) 并触发 mark 条件单
            this._updateAllMarkPrices();

            // 5. 同步行情到 GameEngine 状态
            this._syncAllPricesToGame();
        }

        _refreshMMAll(fullInit = false) {
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            const allSpotProds = this.game.getAllMarketProductIds();
            const allFutProds = this.game.getAllFuturesProductIds();
            markets.forEach(m => {
                allSpotProds.forEach(pid => this._maintainMMQuotesForSpot(m.id, pid, fullInit));
            });
            allFutProds.forEach(pid => this._maintainMMQuotesForFut(pid, fullInit));
        }

        /**
         * Avellaneda-Stoikov 库存偏斜做市商：
         * 仅撤销偏离新公允报价超过阈值或过期的 MM 挂单，缺档位时精准补齐，保留盘口时间优先队列
         */
        _maintainMMQuotesForSpot(marketId, prodId, fullInit = false) {
            const mcfg = (typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : []).find(m => m.id === marketId);
            const mm = this.agents.find(a => a.homeMarket === marketId && a.isMarketMaker);
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!mcfg || !mm || !book) return;

            const levels = mcfg.bookLevels || 10;
            const depthScale = mcfg.depthScale || 1;
            const spreadScale = mcfg.spreadScale || 1;
            const event = this.regionEvents[marketId];
            const volMul = (event ? event.vol : 1) * (1 + (mcfg.volatility || 0.1) * 1.2);
            const newsBias = event ? event.bias : 0;

            const cfg = this.game.getMarketProductConfig(prodId);
            const econBase = this.game.getProductEconomicBasePrice?.(prodId, marketId) || cfg?.basePrice || cfg?.price || 15;
            const baseMid = book.lastTradePrice || book.prevClose || econBase;
            const inv = mm.inventory[prodId] || 0;
            const targetInv = mm.targetInv[prodId] || 4000;
            // 库存越多报价微幅下偏，库存越少报价微幅上偏
            const invSkew = clamp((targetInv - inv) / Math.max(1, targetInv), -1, 1) * 0.008;
            const meanRev = clamp((econBase - baseMid) / Math.max(1, econBase), -0.35, 0.35) * 0.004;
            const fairPx = Math.max(0.1, baseMid * (1 + newsBias * 0.08 + invSkew + meanRev));

            const clampedFair = book.limitUp != null ? clamp(fairPx, book.limitDown, book.limitUp) : fairPx;
            const halfSpread = Math.max(0.01, clampedFair * 0.0020 * spreadScale * volMul);
            const step = Math.max(0.01, clampedFair * 0.0018 * spreadScale);

            const targetBids = new Map();
            const targetAsks = new Map();
            for (let lvl = 0; lvl < levels; lvl++) {
                const rawB = round2(clampedFair - halfSpread - lvl * step);
                const rawA = round2(clampedFair + halfSpread + lvl * step);
                if (book.limitDown == null || rawB >= book.limitDown) {
                    const bt = toTicks(Math.max(0.01, rawB));
                    if (book.isPriceInLimits(bt)) targetBids.set(bt, Math.max(12, Math.floor((35 + lvl * 22 + Math.random() * 18) * depthScale)));
                }
                if (book.limitUp == null || rawA <= book.limitUp) {
                    const at = toTicks(rawA);
                    if (book.isPriceInLimits(at) && (!targetBids.size || at > Math.max(...targetBids.keys()))) {
                        targetAsks.set(at, Math.max(12, Math.floor((35 + lvl * 22 + Math.random() * 18) * depthScale)));
                    }
                }
            }

            // 增量撤掉不在目标价位带或过多的做市挂单
            const existingBidTicks = new Set();
            const existingAskTicks = new Set();
            const driftTol = Math.max(2, Math.round(step * TICK_SCALE * 1.4));
            book.cancelByOwner(mm.agentId, 'buy', o => {
                if (fullInit) return true;
                const stale = this.simTimeMs - o.ts > 22000;
                const offBand = !targetBids.has(o.priceTicks) && Math.abs(o.priceTicks - toTicks(clampedFair - halfSpread)) > levels * driftTol;
                if (stale || offBand || existingBidTicks.has(o.priceTicks)) return true;
                existingBidTicks.add(o.priceTicks);
                return false;
            }, 'MM_REFRESH');

            book.cancelByOwner(mm.agentId, 'sell', o => {
                if (fullInit) return true;
                const stale = this.simTimeMs - o.ts > 22000;
                const offBand = !targetAsks.has(o.priceTicks) && Math.abs(o.priceTicks - toTicks(clampedFair + halfSpread)) > levels * driftTol;
                if (stale || offBand || existingAskTicks.has(o.priceTicks)) return true;
                existingAskTicks.add(o.priceTicks);
                return false;
            }, 'MM_REFRESH');

            // 补充缺失档位（POST_ONLY 确保做市单永远不会吃掉玩家限价单或自成交）
            targetBids.forEach((q, bt) => {
                if (existingBidTicks.has(bt)) return;
                const bestA = book.bestAskOrder();
                if (bestA && bt >= bestA.priceTicks) return;
                book.submitOrder({
                    ownerId: mm.agentId,
                    side: 'buy',
                    type: 'LIMIT',
                    tif: 'POST_ONLY',
                    price: fromTicks(bt),
                    qty: q,
                    productId: prodId,
                    marketId,
                    ts: this.simTimeMs,
                    isMM: true
                });
            });
            targetAsks.forEach((q, at) => {
                if (existingAskTicks.has(at)) return;
                const bestB = book.bestBidOrder();
                if (bestB && at <= bestB.priceTicks) return;
                book.submitOrder({
                    ownerId: mm.agentId,
                    side: 'sell',
                    type: 'LIMIT',
                    tif: 'POST_ONLY',
                    price: fromTicks(at),
                    qty: q,
                    productId: prodId,
                    marketId,
                    ts: this.simTimeMs,
                    isMM: true
                });
            });

            // 保持做市商长期流动库存充足（相当于交易所签约机构补货）
            if (mm.inventory[prodId] < 1000) mm.inventory[prodId] = 3500;
            if (mm.cash < mm.initialCapital * 0.25) mm.cash = mm.initialCapital;
        }

        _maintainMMQuotesForFut(prodId, fullInit = false) {
            const mm = this.agents.find(a => a.isMarketMaker);
            const book = this.futBooks[prodId];
            if (!mm || !book) return;

            const spotIdx = this._multiMarketSpotAnchor(prodId) || book.indexPrice || book.prevClose || 15;
            const last = book.lastTradePrice || spotIdx;
            const pos = mm.futPosition[prodId] || 0;
            const invSkew = clamp(-pos / 6000, -1, 1) * 0.006;
            const rawFair = Math.max(0.2, last * 0.78 + spotIdx * 0.22) * (1 + invSkew);
            const clampedFair = book.limitUp != null ? clamp(rawFair, book.limitDown, book.limitUp) : rawFair;

            const halfS = Math.max(0.01, clampedFair * 0.0018);
            const step = Math.max(0.01, clampedFair * 0.0016);

            const targetBids = new Map();
            const targetAsks = new Map();
            for (let lvl = 0; lvl < 10; lvl++) {
                const bp = round2(clampedFair - halfS - lvl * step);
                const ap = round2(clampedFair + halfS + lvl * step);
                const bt = toTicks(Math.max(0.01, bp));
                const at = toTicks(ap);
                if (book.isPriceInLimits(bt)) targetBids.set(bt, Math.max(150, 220 + lvl * 120 + Math.floor(Math.random() * 80)));
                if (book.isPriceInLimits(at) && (!targetBids.size || at > Math.max(...targetBids.keys()))) {
                    targetAsks.set(at, Math.max(150, 220 + lvl * 120 + Math.floor(Math.random() * 80)));
                }
            }

            const keepB = new Set();
            const keepA = new Set();
            const driftTol = Math.max(2, Math.round(step * TICK_SCALE * 1.4));
            book.cancelByOwner(mm.agentId, 'buy', o => {
                if (fullInit) return true;
                if (this.simTimeMs - o.ts > 22000 || (!targetBids.has(o.priceTicks) && Math.abs(o.priceTicks - toTicks(clampedFair - halfS)) > 10 * driftTol) || keepB.has(o.priceTicks)) return true;
                keepB.add(o.priceTicks);
                return false;
            }, 'MM_REFRESH');
            book.cancelByOwner(mm.agentId, 'sell', o => {
                if (fullInit) return true;
                if (this.simTimeMs - o.ts > 22000 || (!targetAsks.has(o.priceTicks) && Math.abs(o.priceTicks - toTicks(clampedFair + halfS)) > 10 * driftTol) || keepA.has(o.priceTicks)) return true;
                keepA.add(o.priceTicks);
                return false;
            }, 'MM_REFRESH');

            targetBids.forEach((fq, bt) => {
                if (keepB.has(bt)) return;
                const bestA = book.bestAskOrder();
                if (bestA && bt >= bestA.priceTicks) return;
                book.submitOrder({
                    ownerId: mm.agentId,
                    side: 'buy',
                    type: 'LIMIT',
                    tif: 'POST_ONLY',
                    price: fromTicks(bt),
                    qty: fq,
                    productId: prodId,
                    positionAction: pos < 0 ? 'close' : 'open',
                    ts: this.simTimeMs,
                    isMM: true
                });
            });
            targetAsks.forEach((fq, at) => {
                if (keepA.has(at)) return;
                const bestB = book.bestBidOrder();
                if (bestB && at <= bestB.priceTicks) return;
                book.submitOrder({
                    ownerId: mm.agentId,
                    side: 'sell',
                    type: 'LIMIT',
                    tif: 'POST_ONLY',
                    price: fromTicks(at),
                    qty: fq,
                    productId: prodId,
                    positionAction: pos > 0 ? 'close' : 'open',
                    ts: this.simTimeMs,
                    isMM: true
                });
            });
        }

        _runAgentRoundForSpotBook(marketId, prodId, forceActive = false) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return;
            const traders = this.agents.filter(a => a.homeMarket === marketId && !a.isMarketMaker && a.type !== 'arbitrage');
            if (!traders.length) return;
            const agent = traders[Math.floor(Math.random() * traders.length)];
            if (!forceActive && this.simTimeMs < agent.nextDecisionAt) return;
            agent.nextDecisionAt = this.simTimeMs + agent.reactionMs * (0.55 + Math.random() * 0.9);

            // 清理该智能体超时未成交的旧单，防止积压
            book.cancelByOwner(agent.agentId, null, o => this.simTimeMs - o.ts > 14000, 'EXPIRE');

            const key = this._bookKey(marketId, prodId);
            const mid = book.midPrice();
            const ev = this.regionEvents[marketId];
            const newsBias = ev ? ev.bias : 0;
            const emaS = this.emaShort[key] || mid;
            const emaL = this.emaLong[key] || mid;
            const trend = (emaS - emaL) / Math.max(0.01, emaL);
            const cfg = this.game.getMarketProductConfig(prodId);
            const fair = this.game.getProductEconomicBasePrice?.(prodId, marketId) || cfg?.basePrice || cfg?.price || mid;
            const valGap = (fair - mid) / Math.max(0.01, mid);

            let buyProb = 0.5 + newsBias * 3.5;
            if (agent.type === 'fundamental') buyProb += clamp(valGap * 0.9, -0.25, 0.25);
            else if (agent.type === 'momentum') buyProb += clamp(trend * 12, -0.3, 0.3);
            else buyProb += (Math.random() - 0.5) * 0.16;

            const side = Math.random() < clamp(buyProb, 0.15, 0.85) ? 'buy' : 'sell';
            const qty = Math.max(4, Math.floor(8 + Math.random() * 44));
            const bb = book.bestBid();
            const ba = book.bestAsk();

            // 约 48% 概率走真实市价单吃单（活跃推动成交与秒级 K 线，也能吃到玩家盘口挂单）
            if (Math.random() < 0.48 || forceActive) {
                book.submitOrder({
                    ownerId: agent.agentId,
                    side,
                    type: 'MARKET',
                    tif: 'IOC',
                    qty,
                    productId: prodId,
                    marketId,
                    ts: this.simTimeMs
                });
            } else {
                // 在价差内或 BBO 附近挂限价单，改善点差
                const offset = (Math.random() - 0.35) * 0.004 * mid;
                let px = side === 'buy'
                    ? round2((bb || mid) + offset)
                    : round2((ba || mid) - offset);
                px = clamp(px, book.limitDown || 0.05, book.limitUp || 999999);
                book.submitOrder({
                    ownerId: agent.agentId,
                    side,
                    type: 'LIMIT',
                    tif: 'GTC',
                    price: px,
                    qty,
                    productId: prodId,
                    marketId,
                    ts: this.simTimeMs
                });
            }
        }

        _runAgentRoundForFutBook(prodId, forceActive = false) {
            const book = this.futBooks[prodId];
            if (!book) return;
            const traders = this.agents.filter(a => !a.isMarketMaker && a.type !== 'arbitrage');
            if (!traders.length) return;
            const agent = traders[Math.floor(Math.random() * traders.length)];
            if (!forceActive && this.simTimeMs < agent.nextDecisionAt) return;
            agent.nextDecisionAt = this.simTimeMs + agent.reactionMs * (0.55 + Math.random() * 0.8);

            book.cancelByOwner(agent.agentId, null, o => this.simTimeMs - o.ts > 12000, 'EXPIRE');

            const fkey = 'FUT|' + prodId;
            const mid = book.midPrice();
            const spotAnchor = this._multiMarketSpotAnchor(prodId) || mid;
            const basisPct = (mid - spotAnchor) / Math.max(0.01, spotAnchor);
            const trend = ((this.emaShort[fkey] || mid) - (this.emaLong[fkey] || mid)) / Math.max(0.01, this.emaLong[fkey] || mid);

            let buyProb = 0.5 - clamp(basisPct * 4, -0.25, 0.25);
            if (agent.type === 'momentum') buyProb += clamp(trend * 14, -0.25, 0.25);

            const side = Math.random() < clamp(buyProb, 0.2, 0.8) ? 'buy' : 'sell';
            const qty = 50 + Math.floor(Math.random() * 260);
            const curPos = agent.futPosition[prodId] || 0;
            const isClosing = (side === 'sell' && curPos > 0) || (side === 'buy' && curPos < 0);
            const positionAction = isClosing ? 'close' : 'open';

            if (Math.random() < 0.52 || forceActive) {
                book.submitOrder({
                    ownerId: agent.agentId,
                    side,
                    type: 'MARKET',
                    tif: 'IOC',
                    qty,
                    productId: prodId,
                    positionAction,
                    ts: this.simTimeMs
                });
            } else {
                const ref = side === 'buy' ? (book.bestBid() || mid) : (book.bestAsk() || mid);
                const px = clamp(round2(ref + (side === 'buy' ? 1 : -1) * Math.max(0.01, mid * 0.001) * (Math.random() > 0.5 ? 1 : -1)), book.limitDown || 0.05, book.limitUp || 999999);
                book.submitOrder({
                    ownerId: agent.agentId,
                    side,
                    type: 'LIMIT',
                    tif: 'GTC',
                    price: px,
                    qty,
                    productId: prodId,
                    positionAction,
                    ts: this.simTimeMs
                });
            }
        }

        /**
         * 跨市场套利与期现套利者：真实扫单两侧盘口，自然收敛过大价差与期现基差
         */
        _runArbitrageur(spotProdId, futProdId) {
            const arbs = this.agents.filter(a => a.type === 'arbitrage');
            if (!arbs.length) return;
            const arb = arbs[Math.floor(Math.random() * arbs.length)];
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];

            // 1. 跨市场现货套利（检查净价差是否超过双边运费 + 手续费）
            let bestBuyM = null, bestSellM = null;
            let minBuyPx = Infinity, maxSellPx = -Infinity;
            markets.forEach(m => {
                const b = this.spotBooks[this._bookKey(m.id, spotProdId)];
                if (!b) return;
                const a1 = b.bestAsk();
                const b1 = b.bestBid();
                const fee = (m.transportCostRate || 0) + EXCHANGE_FEES.spot.taker;
                if (a1 != null && a1 * (1 + fee) < minBuyPx) {
                    minBuyPx = a1 * (1 + fee);
                    bestBuyM = m;
                }
                if (b1 != null && b1 * (1 - fee) > maxSellPx) {
                    maxSellPx = b1 * (1 - fee);
                    bestSellM = m;
                }
            });
            if (bestBuyM && bestSellM && bestBuyM.id !== bestSellM.id && maxSellPx - minBuyPx > minBuyPx * 0.008) {
                const qty = 20 + Math.floor(Math.random() * 40);
                this.spotBooks[this._bookKey(bestBuyM.id, spotProdId)].submitOrder({
                    ownerId: arb.agentId, side: 'buy', type: 'MARKET', tif: 'IOC', qty, productId: spotProdId, marketId: bestBuyM.id, ts: this.simTimeMs
                });
                this.spotBooks[this._bookKey(bestSellM.id, spotProdId)].submitOrder({
                    ownerId: arb.agentId, side: 'sell', type: 'MARKET', tif: 'IOC', qty, productId: spotProdId, marketId: bestSellM.id, ts: this.simTimeMs
                });
            }

            // 2. 期现基差套利（|基差| > 1.8% 时反向入场收敛）
            const fBook = this.futBooks[futProdId];
            const spotIdx = this._multiMarketSpotAnchor(futProdId);
            if (fBook && spotIdx > 0) {
                const fMid = fBook.midPrice();
                const prem = (fMid - spotIdx) / spotIdx;
                if (Math.abs(prem) > 0.018) {
                    const side = prem > 0 ? 'sell' : 'buy';
                    const pos = arb.futPosition[futProdId] || 0;
                    fBook.submitOrder({
                        ownerId: arb.agentId,
                        side,
                        type: 'MARKET',
                        tif: 'IOC',
                        qty: 100,
                        productId: futProdId,
                        positionAction: ((side === 'sell' && pos > 0) || (side === 'buy' && pos < 0)) ? 'close' : 'open',
                        ts: this.simTimeMs
                    });
                }
            }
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
                const instBasis = fMid - idx;
                // 指数平滑基差 (EMA)，防止单笔插针恶意打爆杠杆仓位
                st.basisEMA = st.basisEMA * 0.92 + instBasis * 0.08;
                st.indexPrice = round2(idx);
                const rawMark = idx + st.basisEMA;
                book.updateMarkPrice(rawMark, st.indexPrice);
                st.markPrice = book.markPrice;
                st.basis = idx > 0 ? (fMid - idx) / idx : 0;
            });
        }

        _onSpotTrade(t) {
            const [marketId, prodId] = t.key.split('|');
            const k = t.key;
            this.emaShort[k] = this.emaShort[k] == null ? t.price : this.emaShort[k] * 0.85 + t.price * 0.15;
            this.emaLong[k] = this.emaLong[k] == null ? t.price : this.emaLong[k] * 0.97 + t.price * 0.03;

            // 更新智能体库存账本
            this.agents.forEach(a => {
                if (a.agentId === t.buyAgent) a.inventory[prodId] = (a.inventory[prodId] || 0) + t.qty;
                if (a.agentId === t.sellAgent) a.inventory[prodId] = Math.max(0, (a.inventory[prodId] || 0) - t.qty);
            });

            // 通知玩家成交（区分 Maker / Taker）
            if (t.makerOwnerId === 'PLAYER' || t.takerOwnerId === 'PLAYER') {
                const isMaker = t.makerOwnerId === 'PLAYER';
                const pOrder = isMaker ? t.makerOrder : t.takerOrder;
                const role = isMaker ? 'maker' : 'taker';
                try {
                    this.game.onPlayerSpotFill?.(t, marketId, prodId, pOrder, role);
                } catch (e) {
                    console.error('[onPlayerSpotFill error]', e);
                }
            }

            this.tradeTape.unshift({ kind: 'spot', marketId, prodId, price: t.price, qty: t.qty, side: t.side, ts: t.ts });
            if (this.tradeTape.length > 100) this.tradeTape.pop();
            this._recordTradeKline(k, t.price, t.qty);
        }

        _onFuturesTrade(prodId, t) {
            const k = 'FUT|' + prodId;
            this.emaShort[k] = this.emaShort[k] == null ? t.price : this.emaShort[k] * 0.85 + t.price * 0.15;
            this.emaLong[k] = this.emaLong[k] == null ? t.price : this.emaLong[k] * 0.97 + t.price * 0.03;

            // 更新智能体净持仓
            this.agents.forEach(a => {
                if (a.agentId === t.buyAgent) a.futPosition[prodId] = (a.futPosition[prodId] || 0) + t.qty;
                if (a.agentId === t.sellAgent) a.futPosition[prodId] = (a.futPosition[prodId] || 0) - t.qty;
            });

            // 精确 OI 核算（双开 +qty，双平 -qty，多换/空换 0）
            const st = this.futuresState[prodId] || { price: t.price, previousPrice: t.price, basis: 0, basisEMA: 0, indexPrice: t.price, markPrice: t.price, oi: 0, volume: 0 };
            st.price = t.price;
            st.volume = (st.volume || 0) + t.qty;
            st.oi = Math.max(0, (st.oi || 0) + (t.oiDelta || 0));
            const idx = st.indexPrice || this._multiMarketSpotAnchor(prodId) || t.price;
            st.basis = idx > 0 ? (t.price - idx) / idx : 0;
            this.futuresState[prodId] = st;

            if (t.makerOwnerId === 'PLAYER' || t.takerOwnerId === 'PLAYER') {
                const isMaker = t.makerOwnerId === 'PLAYER';
                const pOrder = isMaker ? t.makerOrder : t.takerOrder;
                const role = isMaker ? 'maker' : 'taker';
                try {
                    this.game.onPlayerFuturesFill?.(t, prodId, pOrder, role);
                } catch (e) {
                    console.error('[onPlayerFuturesFill error]', e);
                }
            }

            this.tradeTape.unshift({ kind: 'futures', prodId, price: t.price, qty: t.qty, side: t.side, ts: t.ts, tag: t.positionActionTag });
            if (this.tradeTape.length > 100) this.tradeTape.pop();
            this._recordTradeKline(k, t.price, t.qty);
        }

        _onSpotOrderCanceled(order, reason, canceledQty) {
            if (!order || order.ownerId !== 'PLAYER') return;
            // 移除已结束订单引用
            if (order.type === 'STOP_MARKET' || order.type === 'STOP_LIMIT') {
                this.game.onPlayerSpotOrderDone?.(order, reason, canceledQty, true);
            } else {
                this.game.onPlayerSpotOrderDone?.(order, reason, canceledQty, false);
            }
        }

        _onFutOrderCanceled(order, reason, canceledQty) {
            if (!order || order.ownerId !== 'PLAYER') return;
            const isStop = order.type === 'STOP_MARKET' || order.type === 'STOP_LIMIT';
            this.game.onPlayerFuturesOrderDone?.(order, reason, canceledQty, isStop);
        }

        // ====== 玩家现货下单 / 撤单 / 模拟接口 ======
        simulateSpotOrder(marketId, prodId, side, qty, opts = {}) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return null;
            return book.simulateOrder(side, qty, { ...opts, ownerId: 'PLAYER' });
        }

        // 兼容旧方法名
        simulateMarketOrder(marketId, prodId, side, qty) {
            return this.simulateSpotOrder(marketId, prodId, side, qty, { type: 'MARKET', tif: 'IOC' });
        }

        submitPlayerSpotOrder(marketId, prodId, params) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return { ok: false, reason: '无对应现货订单簿' };
            const res = book.submitOrder({
                ...params,
                ownerId: 'PLAYER',
                agentId: 'PLAYER',
                marketId,
                productId: prodId,
                isPlayer: true,
                ts: this.simTimeMs,
                realTs: Date.now()
            });
            if (res.order && res.order.status !== 'FILLED' && res.order.remaining > 0 && res.order.type === 'LIMIT' && (res.order.tif === 'GTC' || res.order.tif === 'POST_ONLY')) {
                this.playerOrders.push(res.order);
            }
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0);
            this._syncAllPricesToGame();
            return res;
        }

        submitPlayerSpotStopOrder(marketId, prodId, params) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return { ok: false, reason: '无对应现货订单簿' };
            return book.placeStopOrder({
                ...params,
                ownerId: 'PLAYER',
                marketId,
                productId: prodId,
                isPlayer: true,
                ts: this.simTimeMs
            });
        }

        cancelPlayerSpotOrder(orderId) {
            let found = null;
            Object.values(this.spotBooks).forEach(book => {
                if (found) return;
                const c = book.cancelOrder(orderId, 'USER');
                if (c) found = c;
            });
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0 && o.orderId !== orderId);
            return found;
        }

        cancelPlayerOrder(orderId) {
            return this.cancelPlayerSpotOrder(orderId);
        }

        cancelPlayerSpotStopOrder(orderId) {
            let found = null;
            Object.values(this.spotBooks).forEach(book => {
                if (found) return;
                const c = book.cancelStopOrder(orderId, 'USER');
                if (c) found = c;
            });
            return found;
        }

        // ====== 玩家期货下单 / 撤单 / 强平 / 模拟接口 ======
        simulateFuturesOrder(prodId, side, qtyKg, opts = {}) {
            const book = this.futBooks[prodId];
            if (!book) return null;
            return book.simulateOrder(side, qtyKg, { ...opts, ownerId: 'PLAYER' });
        }

        submitPlayerFuturesOrder(prodId, params) {
            const book = this.futBooks[prodId];
            if (!book) return { ok: false, reason: '无对应期货订单簿' };
            const res = book.submitOrder({
                ...params,
                ownerId: 'PLAYER',
                agentId: 'PLAYER',
                productId: prodId,
                isPlayer: true,
                ts: this.simTimeMs,
                realTs: Date.now()
            });
            if (res.order && res.order.remaining > 0 && res.order.type === 'LIMIT' && (res.order.tif === 'GTC' || res.order.tif === 'POST_ONLY')) {
                this.playerFutOrders.push(res.order);
            }
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
            this._updateAllMarkPrices();
            this._syncAllPricesToGame();
            return res;
        }

        submitPlayerFuturesStopOrder(prodId, params) {
            const book = this.futBooks[prodId];
            if (!book) return { ok: false, reason: '无对应期货订单簿' };
            return book.placeStopOrder({
                ...params,
                ownerId: 'PLAYER',
                productId: prodId,
                isPlayer: true,
                ts: this.simTimeMs
            });
        }

        cancelPlayerFuturesOrder(orderId) {
            let found = null;
            Object.values(this.futBooks).forEach(book => {
                if (found) return;
                const c = book.cancelOrder(orderId, 'USER');
                if (c) found = c;
            });
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0 && o.orderId !== orderId);
            return found;
        }

        cancelPlayerFuturesStopOrder(orderId) {
            let found = null;
            Object.values(this.futBooks).forEach(book => {
                if (found) return;
                const c = book.cancelStopOrder(orderId, 'USER');
                if (c) found = c;
            });
            return found;
        }

        /**
         * 强平引擎：向真实期货订单簿发送市价强平单 (LIQUIDATION)，无虚假价格兜底
         */
        executeLiquidationOrder(prodId, closeSide, qtyKg) {
            const book = this.futBooks[prodId];
            if (!book) return { ok: false, filled: 0, avgPrice: 0, remaining: qtyKg };
            const res = book.submitOrder({
                ownerId: 'LIQUIDATION_ENGINE',
                agentId: 'LIQUIDATION_ENGINE',
                side: closeSide,
                type: 'MARKET',
                tif: 'IOC',
                qty: qtyKg,
                productId: prodId,
                positionAction: 'close',
                isLiquidation: true,
                ts: this.simTimeMs,
                realTs: Date.now()
            });
            this._updateAllMarkPrices();
            this._syncAllPricesToGame();
            return res;
        }

        getAllSpotStopOrders(ownerId = 'PLAYER') {
            const arr = [];
            Object.values(this.spotBooks).forEach(b => {
                b.stopOrders.forEach(s => { if (s.ownerId === ownerId) arr.push(s); });
            });
            return arr;
        }

        getAllFutStopOrders(ownerId = 'PLAYER') {
            const arr = [];
            Object.values(this.futBooks).forEach(b => {
                b.stopOrders.forEach(s => { if (s.ownerId === ownerId) arr.push(s); });
            });
            return arr;
        }

        /**
         * 每日日终结算：更新所有现货/期货订单簿昨收/昨结价与新 ±10% 涨跌停板
         */
        onDailyReset() {
            Object.values(this.spotBooks).forEach(book => {
                const close = book.lastTradePrice || book.prevClose || 15;
                book.setPriceLimits(close, PRICE_LIMIT_BAND);
                book.dayVolume = 0;
                book.dayTurnover = 0;
                book.dayHigh = close;
                book.dayLow = close;
            });
            Object.entries(this.futBooks).forEach(([pid, book]) => {
                const settle = book.markPrice || book.lastTradePrice || book.prevClose || 15;
                book.setPriceLimits(settle, PRICE_LIMIT_BAND);
                book.dayVolume = 0;
                book.dayTurnover = 0;
                book.dayHigh = settle;
                book.dayLow = settle;
                if (this.futuresState[pid]) {
                    this.futuresState[pid].previousPrice = settle;
                }
            });
            this._refreshMMAll(true);
            this._syncAllPricesToGame();
        }

        _maybeSpawnRegionNews() {
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            markets.forEach(m => {
                const cur = this.regionEvents[m.id];
                if (cur && this.simTimeMs < cur.expireAt) return;
                if (Math.random() > 0.010) return;
                const pool = REGION_NEWS_POOL[m.id] || REGION_NEWS_POOL.local;
                const n = pool[Math.floor(Math.random() * pool.length)];
                this.regionEvents[m.id] = {
                    title: n.title,
                    bias: n.bias,
                    vol: n.vol,
                    desc: n.desc,
                    expireAt: this.simTimeMs + 15000 + Math.random() * 18000
                };
                try {
                    this.game.addNews?.(`🏛 ${m.name}·${n.title}`, n.desc);
                } catch (e) {}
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
                }
            });
            g.state.futures.available = Object.values(g.state.futures.quotes);
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0);
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
        }

        _recordTradeKline(key, price, qty) {
            if (!this.tickKlines[key]) this.tickKlines[key] = { '1s': [], '5s': [], '10s': [] };
            const now = Date.now();
            const intervals = [
                { name: '1s', ms: 1000, max: 90 },
                { name: '5s', ms: 5000, max: 72 },
                { name: '10s', ms: 10000, max: 60 }
            ];
            intervals.forEach(({ name, ms, max }) => {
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
            if (!store) return [];
            return store[interval] || store['1s'] || [];
        }

        getFutTickKlines(prodId, interval) {
            const store = this.tickKlines['FUT|' + prodId];
            if (!store) return [];
            return store[interval] || store['1s'] || [];
        }

        getOrderBookSnapshot(marketId, prodId) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return { bids: [], asks: [], last: null, bidQty: 0, askQty: 0, trades: [], imbalance: 0.5, limitUp: null, limitDown: null, isLimitUpLocked: false, isLimitDownLocked: false, spread: null };
            return {
                bids: book.depth('buy', 10, 'PLAYER'),
                asks: book.depth('sell', 10, 'PLAYER'),
                last: book.lastTradePrice,
                lastQty: book.lastTradeQty,
                bestBid: book.bestBid(),
                bestAsk: book.bestAsk(),
                spread: book.spread(),
                bidQty: book.totalQty('buy'),
                askQty: book.totalQty('sell'),
                imbalance: book.imbalance(5),
                limitUp: book.limitUp,
                limitDown: book.limitDown,
                prevClose: book.prevClose,
                isLimitUpLocked: book.isLimitUpLocked(),
                isLimitDownLocked: book.isLimitDownLocked(),
                trades: book.trades.slice(-14).reverse()
            };
        }

        getFuturesBookSnapshot(prodId) {
            const book = this.futBooks[prodId];
            const st = this.futuresState[prodId] || {};
            if (!book) return { bids: [], asks: [], last: null, bidQty: 0, askQty: 0, trades: [], basis: 0, markPrice: null, indexPrice: null, imbalance: 0.5, limitUp: null, limitDown: null, isLimitUpLocked: false, isLimitDownLocked: false, oi: 0 };
            return {
                bids: book.depth('buy', 10, 'PLAYER'),
                asks: book.depth('sell', 10, 'PLAYER'),
                last: book.lastTradePrice,
                lastQty: book.lastTradeQty,
                bestBid: book.bestBid(),
                bestAsk: book.bestAsk(),
                spread: book.spread(),
                bidQty: book.totalQty('buy'),
                askQty: book.totalQty('sell'),
                imbalance: book.imbalance(5),
                markPrice: st.markPrice || book.markPrice,
                indexPrice: st.indexPrice || book.indexPrice,
                limitUp: book.limitUp,
                limitDown: book.limitDown,
                prevClose: book.prevClose,
                oi: st.oi || 0,
                isLimitUpLocked: book.isLimitUpLocked(),
                isLimitDownLocked: book.isLimitDownLocked(),
                trades: book.trades.slice(-14).reverse(),
                basis: st.basis || 0
            };
        }

        getRegionEvent(marketId) {
            const e = this.regionEvents[marketId];
            if (!e || this.simTimeMs > e.expireAt) return null;
            return e;
        }
    }

    const exported = {
        EXCHANGE_FEES,
        PRICE_LIMIT_BAND,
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
