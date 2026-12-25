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
    // 2. 真实资产负债表市场参与者 (虚拟农场主 / 区域粮商 / 期货基金 / 散户)
    // - 严格资金与实物库存约束，零无限印钞、零凭空刷货
    // - 所有挂单先冻结真实资金/库存/保证金，撤单/成交原子结算
    // - 同样受强平线与破产规则制约，对手盘亏损与爆仓完全真实
    // ==========================================
    // ==========================================
    // 2. 120 位具名真实账户参与者生成器 (每区域 30 位 × 4 区域 = 120 位)
    //    - 12 农场主 (48) + 5 区域粮商/交割仓 (20) + 5 期货基金/CTA/套利 (20) + 8 散户游资 (32)
    //    - 严格真实资金/实物库存/保证金/交割日约束，零无限印钞、零凭空刷货
    // ==========================================
    const REGION_TRADER_THEMES = {
        local: {
            farmers: ['绿野家庭农场', '金穗合作社', '田园老张农庄', '丰谷种植园', '春雨农社', '青山稻麦庄', '东坡果蔬园', '溪畔生态 farm', '富民家庭农场', '稻花香农场', '老王杂粮庄', '乡里优品合作社'],
            merchants: ['本地汇通商行', '县城粮油直批', '南街农产品行', '兴村交割仓库', '同心仓储贸易'],
            funds: ['青原农投基金', '田埂量化CTA', '丰年套利一号', '本土产业对冲', '乡村期现私募'],
            retails: ['乡镇散户小李', '集市短线大刘', '农资店陈老板', '县城游资阿强', '村东养殖老吴', '回乡青年小赵', '个体粮贩王姐', '周末操盘老孙']
        },
        city: {
            farmers: ['丰登生态农园', '清泉种植大户', '沃土蔬果基地', '省郊千亩麦田', '绿源现代农庄', '晨光温室农场', '白杨庄园合作社', '禾润农业基地', '佳禾有机农场', '锦绣果蔬联盟', '新禾智慧农场', '云岭种植社'],
            merchants: ['省城大宗粮商', '中州交割库房', '华盛商超直采', '都会冷链贸易', '瑞丰粮油集团'],
            funds: ['中州量化CTA', '鼎盛期现套利', '银杏宏观农投', '星辰趋势基金', '金禾产业资本'],
            retails: ['城际游资阿杰', '期货老手老徐', '省城散户小周', '高频散户阿凯', '波段玩家林哥', '白领交易员小何', '私房菜老板娘', '退休股民老郑']
        },
        port: {
            farmers: ['海风农场联盟', '滨海有机庄园', '港湾果蔬社', '潮汐农业合作社', '蓝海生态农园', '灯塔种植基地', '盐田高产农场', '南湾果木庄园', '晴空现代农场', '海韵杂粮庄', '帆影大户农社', '浪花蔬果园'],
            merchants: ['远洋粮油贸易', '商港保税交割仓', '海通进口商行', '港务集散冷库', '航运农产直供'],
            funds: ['沧澜宏观基金', '跨海期现套利', '蓝鲸量化CTA', '远东大宗对冲', '海潮价值农投'],
            retails: ['港口短线老周', '报关员小陈', '船务游资阿豪', '码头散户强哥', '海贸新手小敏', '外汇转期老马', '自由交易员阿乐', '港城大户老胡']
        },
        factory: {
            farmers: ['兴农直供农场', '阳光麦田农庄', '百川原料合作社', '园郊高产农场', '金谷加工原料社', '厚土种植基地', '丰硕农业园', '恒丰订单农场', '源头果蔬庄园', '绿谷农场联社', '瑞穗现代农庄', '佳农生态基地'],
            merchants: ['园区供应链公司', '工业区交割总库', '康达食品原料行', '聚力冷链物流', '宏业大宗批发'],
            funds: ['北疆产业对冲', '加工套保基金', '链动期现一号', '方圆量化CTA', '深谷价值资本'],
            retails: ['园区交易员小林', '厂区采购老杨', '烘焙店主阿芳', '年轻短线小宋', '夜盘玩家老钱', '产业个体老蔡', '激进多头小武', '稳健套利老罗']
        }
    };

    const TYPE_LABELS = {
        farmer: '农场主',
        merchant: '区域粮商',
        fund: '期货基金',
        retail: '散户游资'
    };

    function buildRegionalRoster(marketId) {
        const theme = REGION_TRADER_THEMES[marketId] || REGION_TRADER_THEMES.local;
        const roster = [];
        // 12 位农场主（小户 8-16 亩 / 中型合作社 20-42 亩 / 大型庄园 48-85 亩）
        theme.farmers.forEach((rawName, i) => {
            const name = rawName.replace('生态 farm', '生态农场');
            let plots, cap, style;
            if (i < 4) { plots = 10 + i * 2; cap = 15000 + i * 3200; style = 'small_farm'; }
            else if (i < 9) { plots = 22 + (i - 4) * 5; cap = 30000 + (i - 4) * 6500; style = 'coop_farm'; }
            else { plots = 50 + (i - 9) * 14; cap = 68000 + (i - 9) * 16000; style = 'estate_farm'; }
            roster.push({ type: 'farmer', name, plots, cap, style, risk: 0.16, lev: [0.15, 0.28], reaction: 620 + i * 45 });
        });
        // 5 位区域粮商 / 交割仓库
        theme.merchants.forEach((name, i) => {
            const cap = 78000 + i * 24000;
            roster.push({ type: 'merchant', name, plots: 0, cap, style: i % 2 === 0 ? 'delivery_house' : 'wholesaler', risk: 0.25, lev: [0.12, 0.22], reaction: 320 + i * 40 });
        });
        // 5 位期货基金 / CTA / 期现套利机构
        const fundStyles = ['basis_arb', 'trend', 'value', 'hedger', 'basis_arb'];
        theme.funds.forEach((name, i) => {
            const cap = 95000 + i * 38000;
            roster.push({ type: 'fund', name, plots: 0, cap, style: fundStyles[i % fundStyles.length], risk: 0.36, lev: [0.08, 0.18], reaction: 360 + i * 40 });
        });
        // 8 位散户游资
        theme.retails.forEach((name, i) => {
            const cap = 10000 + i * 4200;
            roster.push({ type: 'retail', name, plots: 0, cap, style: i % 2 === 0 ? 'momentum_retail' : 'speculator', risk: 0.55, lev: [0.04, 0.10], reaction: 420 + i * 50 });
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
            this.initialCapital = Math.max(0, Math.round(capital));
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
            this.farmPlots = opts.farmPlots || (type === 'farmer' ? 20 : 0);
            this.specialtyCrops = opts.specialtyCrops || [];
            this.nextDecisionAt = 0;
            this.reactionMs = opts.reactionMs || (type === 'merchant' ? 350 : type === 'fund' ? 420 : type === 'retail' ? 480 : 680);
            this.isMarketMaker = false; // 严禁无限资金做市商
            this.riskAppetite = opts.riskAppetite || (type === 'retail' ? 0.55 : type === 'fund' ? 0.36 : type === 'merchant' ? 0.25 : 0.16);
            this.leverageRange = opts.leverageRange || (type === 'retail' ? [0.04, 0.10] : type === 'fund' ? [0.08, 0.18] : [0.12, 0.25]);
            this.lastAction = '初始化入场';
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
            // 预索引池，保障 120 人规模下 60fps 流畅调度
            this.agentsByMarket = {};
            this.activeFarmers = [];
            this.activeMerchants = [];
            this.activeFunds = [];
            this.activeRetail = [];
            this.activeFutTraders = [];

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
            this.activeFutTraders = [];

            for (let i = 0; i < this.agents.length; i++) {
                const a = this.agents[i];
                if (a.status === 'BANKRUPT') continue;
                if (!this.agentsByMarket[a.homeMarket]) this.agentsByMarket[a.homeMarket] = [];
                this.agentsByMarket[a.homeMarket].push(a);
                if (a.type === 'farmer') this.activeFarmers.push(a);
                else if (a.type === 'merchant') { this.activeMerchants.push(a); this.activeFutTraders.push(a); }
                else if (a.type === 'fund') { this.activeFunds.push(a); this.activeFutTraders.push(a); }
                else { this.activeRetail.push(a); this.activeFutTraders.push(a); }
            }
        }

        getParticipantName(ownerId) {
            if (ownerId === 'PLAYER') return '玩家(我)';
            if (ownerId === 'LIQUIDATION_ENGINE') return '强平清算引擎';
            const a = this.agentMap.get(ownerId);
            return a ? a.name : String(ownerId || '匿名账户');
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

            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            const allSpotProducts = this.game.getAllMarketProductIds();
            const allFutProducts = this.game.getAllFuturesProductIds();
            const cropIds = typeof CROPS_CONFIG !== 'undefined' ? Object.keys(CROPS_CONFIG) : allSpotProducts.slice(0, 10);

            // 1. 初始化现货真实订单簿（±10% 涨跌停板）
            markets.forEach(m => {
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

            // 2. 初始化期货真实订单簿（Mark Price、精确 OI、±10% 涨跌停板）
            allFutProducts.forEach(pid => {
                const existingQuote = this.game.state?.futures?.quotes?.[pid];
                const spots = markets.map(m => this.game.state?.markets?.[m.id]?.currentPrices?.[pid]).filter(x => x > 0);
                const anchor = spots.length ? spots.reduce((a, b) => a + b, 0) / spots.length : 15;
                const prevClose = existingQuote?.previousPrice || anchor;
                const initPx = existingQuote?.price || round2(anchor * (1 + (Math.random() - 0.5) * 0.008));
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
                    oi: 0, // 严格从 0 开始，随真实双开/双平/交割核算
                    volume: existingQuote?.volume || 0
                };
            });

            // 3. 创建 120 位具名真实账户参与者（每区域 30 位 × 4 区域）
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
                    const agent = new MarketParticipant(id, def.type, def.name, def.cap, m.id, {
                        farmPlots: def.plots,
                        specialtyCrops: specCrops,
                        style: def.style,
                        riskAppetite: def.risk,
                        leverageRange: def.lev,
                        reactionMs: def.reaction
                    });
                    // 真实初始实物库存分布（覆盖全部 57 种商品，确保首日良种/农资/农产品有真实卖方）
                    allSpotProducts.forEach(pid => {
                        const px = this.spotBooks[this._bookKey(m.id, pid)]?.lastTradePrice || 15;
                        let qty = 0;
                        const isSupply = this.game.isSupplyItem?.(pid);
                        if (def.type === 'merchant') {
                            qty = isSupply ? Math.floor(25 + Math.random() * 45) : Math.floor(35 + Math.random() * 65);
                        } else if (def.type === 'farmer') {
                            if (specCrops.includes(pid)) {
                                qty = def.style === 'estate_farm' ? Math.floor(85 + Math.random() * 90)
                                    : def.style === 'coop_farm' ? Math.floor(45 + Math.random() * 55)
                                    : Math.floor(22 + Math.random() * 35);
                            } else if (isSupply && Math.random() < 0.5) {
                                qty = Math.floor(8 + Math.random() * 18);
                            }
                        } else if (def.type === 'retail') {
                            if (Math.random() < 0.25) qty = Math.floor(8 + Math.random() * 24);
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

            // 5. 由真实参与者铺设首日流动性（活跃品种深档，非活跃品种轻量铺设保证启动 <100ms）
            const activeSpot = this._getActiveSpotProd();
            const activeFut = this.game.currentFutureProductId || 'wheat';
            markets.forEach(m => {
                allSpotProducts.forEach(pid => {
                    this._seedRealBookLiquidity(m.id, pid, pid === activeSpot);
                });
            });
            allFutProducts.forEach(pid => {
                this._seedRealFutLiquidity(pid, pid === activeFut);
            });

            // 产生首日真实开盘撮合成交（让活跃合约和前 6 个农产品从第 1 天就有真实持仓与到期交割计划）
            markets.forEach(m => {
                for (let r = 0; r < 3; r++) this._runAgentSpotRound(m.id, activeSpot, true);
            });
            const seedFutTargets = [activeFut, ...allFutProducts.slice(0, 6).filter(x => x !== activeFut)];
            seedFutTargets.forEach(pid => {
                for (let r = 0; r < 4; r++) this._runAgentFutRound(pid, true);
            });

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

        _pickRoleDeliveryDays(agent) {
            if (agent.type === 'farmer') return 4 + Math.floor(Math.random() * 5); // 4~8 天交割
            if (agent.type === 'merchant') return 3 + Math.floor(Math.random() * 5); // 3~7 天交割
            if (agent.type === 'fund') return 5 + Math.floor(Math.random() * 7); // 5~11 天交割
            return 2 + Math.floor(Math.random() * 5); // 散户 2~6 天交割
        }

        // ====== 严格资产负债表约束下单（零虚空交易） ======
        _submitAgentSpotOrder(agent, marketId, prodId, rawOrder) {
            if (!agent || agent.status !== 'ACTIVE') return null;
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return null;

            const side = rawOrder.side === 'sell' ? 'sell' : 'buy';
            const type = String(rawOrder.type || 'LIMIT').toUpperCase();
            const tif = type === 'MARKET' ? 'IOC' : String(rawOrder.tif || 'GTC').toUpperCase();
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
                    const sim = book.simulateOrder('buy', qty, { type: 'MARKET', ownerId: agent.agentId });
                    if (!sim || sim.filled <= 0) return null;
                    qty = Math.min(qty, sim.filled);
                    const estTotal = Math.ceil(sim.cost * (1 + transportRate + feeRate));
                    if (agent.cash < estTotal) {
                        const unitEst = Math.max(0.05, sim.avgPrice * (1 + transportRate + feeRate));
                        qty = Math.floor(agent.cash / unitEst);
                        if (qty <= 0) return null;
                        const sim2 = book.simulateOrder('buy', qty, { type: 'MARKET', ownerId: agent.agentId });
                        if (!sim2 || sim2.filled <= 0) return null;
                        qty = sim2.filled;
                        frozenCash = Math.min(agent.cash, Math.ceil(sim2.cost * (1 + transportRate + feeRate)));
                    } else {
                        frozenCash = estTotal;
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
            const book = this.futBooks[prodId];
            if (!book) return null;

            const side = rawOrder.side === 'sell' ? 'sell' : 'buy';
            const type = String(rawOrder.type || 'LIMIT').toUpperCase();
            const tif = type === 'MARKET' ? 'IOC' : String(rawOrder.tif || 'GTC').toUpperCase();
            const action = rawOrder.positionAction === 'close' ? 'close' : 'open';
            let qty = Math.floor(Number(rawOrder.qty) || 0);
            if (qty <= 0) return null;

            let frozenCash = 0;
            let frozenMargin = 0;
            const marginRate = rawOrder.marginRate || 0.12;
            const maintRate = rawOrder.maintRate || Math.max(0.03, +(marginRate * 0.65).toFixed(4));
            const deliveryDays = rawOrder.deliveryDays || this._pickRoleDeliveryDays(agent);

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
                if (qty < 10) return null;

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

        // ====== 初始与增量真实流动性铺设（只跟随当前真实成交价与真实余量，绝不锚回老价） ======
        _seedRealBookLiquidity(marketId, prodId, isActive = false) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return;
            const cur = book.lastTradePrice || 15;
            const pool = this.agentsByMarket[marketId] || [];
            const merchants = pool.filter(a => a.status === 'ACTIVE' && a.type === 'merchant');
            const farmers = pool.filter(a => a.status === 'ACTIVE' && a.type === 'farmer' && a.availInventory(prodId) >= 4);

            // 随机抽选活跃粮商挂出双边有限档位（库存越少报价越高！）
            const pickedMerchants = isActive ? merchants : merchants.slice(0, 2);
            pickedMerchants.forEach((merchant, mIdx) => {
                const availInv = merchant.availInventory(prodId);
                const levels = isActive ? 3 : 1;
                const invFactor = clamp((availInv - 35) / 100, -1, 1);
                const skewPct = -invFactor * 0.016;
                const center = clamp(cur * (1 + skewPct), book.limitDown || 0.05, book.limitUp || 999999);
                const step = Math.max(0.01, center * 0.005);
                const spreadHalf = Math.max(0.01, center * (0.003 + mIdx * 0.0018));

                for (let lvl = 0; lvl < levels; lvl++) {
                    if (merchant.cash > center * 10) {
                        const bp = clamp(round2(center - spreadHalf - lvl * step), book.limitDown || 0.05, book.limitUp || 999999);
                        const bestA = book.bestAsk();
                        if (bestA == null || bp < bestA) {
                            const buyQty = Math.min(isActive ? 20 + lvl * 10 : 14, Math.floor((merchant.cash * 0.05) / Math.max(0.05, bp)));
                            if (buyQty >= 3) {
                                this._submitAgentSpotOrder(merchant, marketId, prodId, { side: 'buy', type: 'LIMIT', tif: 'POST_ONLY', price: bp, qty: buyQty });
                            }
                        }
                    }
                    const leftInv = merchant.availInventory(prodId);
                    if (leftInv >= 5) {
                        const ap = clamp(round2(center + spreadHalf + lvl * step), book.limitDown || 0.05, book.limitUp || 999999);
                        const bestB = book.bestBid();
                        if (bestB == null || ap > bestB) {
                            const sellQty = Math.min(leftInv, isActive ? 18 + lvl * 12 : 14);
                            if (sellQty >= 3) {
                                this._submitAgentSpotOrder(merchant, marketId, prodId, { side: 'sell', type: 'LIMIT', tif: 'POST_ONLY', price: ap, qty: sellQty });
                            }
                        }
                    }
                }
            });

            // 最多挑 4 位有货的农场主挂载自己产出的真实卖盘
            const sellFarmers = isActive ? farmers.slice(0, 6) : farmers.slice(0, 2);
            sellFarmers.forEach((f, idx) => {
                const avail = f.availInventory(prodId);
                if (avail < 4) return;
                const markup = 0.005 + idx * 0.007 + Math.random() * 0.008;
                const ap = clamp(round2(cur * (1 + markup)), book.limitDown || 0.05, book.limitUp || 999999);
                const sellQty = Math.min(avail, Math.max(4, Math.floor(avail * 0.40)));
                this._submitAgentSpotOrder(f, marketId, prodId, { side: 'sell', type: 'LIMIT', tif: 'POST_ONLY', price: ap, qty: sellQty });
            });
        }

        _seedRealFutLiquidity(prodId, isActive = false) {
            const book = this.futBooks[prodId];
            if (!book) return;
            const cur = book.lastTradePrice || 15;
            const pool = this.activeFutTraders;
            if (!pool.length) return;
            const count = isActive ? Math.min(10, pool.length) : Math.min(4, pool.length);
            const start = Math.floor(Math.random() * pool.length);

            for (let i = 0; i < count; i++) {
                const ag = pool[(start + i) % pool.length];
                if (!ag || ag.status !== 'ACTIVE' || ag.cash < 500) continue;
                const pos = ag.futPositions[prodId];
                const step = Math.max(0.02, cur * (0.003 + (i % 4) * 0.0035));
                const bp = clamp(round2(cur - step), book.limitDown || 0.05, book.limitUp || 999999);
                const ap = clamp(round2(cur + step), book.limitDown || 0.05, book.limitUp || 999999);
                const marginRate = ag.leverageRange[0] + (ag.leverageRange[1] - ag.leverageRange[0]) * 0.5;
                const qty = isActive ? (80 + Math.floor(Math.random() * 180)) : 80;

                if (!pos || pos.side === 'long') {
                    this._submitAgentFutOrder(ag, prodId, {
                        side: 'buy', type: 'LIMIT', tif: 'POST_ONLY', price: bp, qty, positionAction: 'open', marginRate
                    });
                }
                if (pos && pos.side === 'long' && pos.qty >= 80) {
                    this._submitAgentFutOrder(ag, prodId, {
                        side: 'sell', type: 'LIMIT', tif: 'POST_ONLY', price: ap, qty: Math.min(qty, pos.qty), positionAction: 'close'
                    });
                } else if (!pos || pos.side === 'short') {
                    this._submitAgentFutOrder(ag, prodId, {
                        side: 'sell', type: 'LIMIT', tif: 'POST_ONLY', price: ap, qty, positionAction: 'open', marginRate
                    });
                }
            }
        }

        // ====== 主驱动循环（120 人 O(batch) 预索引高频调度） ======
        tick(dtSec) {
            this.simTimeMs += dtSec * 1000;
            this._maybeSpawnRegionNews();

            const activeSpotProd = this._getActiveSpotProd();
            const activeFutProd = this.game.currentFutureProductId || 'wheat';
            const allSpotProds = this.game.getAllMarketProductIds();
            const allFutProds = this.game.getAllFuturesProductIds();
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];

            // 1. 增量维护活跃订单簿真实报价与深度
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
            }

            // 2. 活跃品种多智能体并发博弈（每区域 2-3 笔现货，期货 3-4 笔）
            markets.forEach(m => {
                this._runAgentSpotRound(m.id, activeSpotProd, false);
                this._runAgentSpotRound(m.id, activeSpotProd, false);
            });
            this._runAgentFutRound(activeFutProd, false);
            this._runAgentFutRound(activeFutProd, false);
            this._runAgentFutRound(activeFutProd, false);

            // 3. 临近交割日（<=2天）主动备货或平仓收敛，外加期现正向/反向套利（零虚空套利！）
            this._runPreDeliveryConvergence(activeFutProd);
            this._runArbitrageur(activeSpotProd, activeFutProd);
            this._runArbitrageur(activeFutProd, activeFutProd);

            // 4. 更新 Mark Price 并检查强平/破产
            this._updateAllMarkPrices();
            if (this.simTimeMs - this._lastRiskMs >= 350) {
                this._lastRiskMs = this.simTimeMs;
                this._checkAgentLiquidationsAndBankruptcy();
            }

            this._syncAllPricesToGame();
        }

        _maintainRealSpotQuotes(marketId, prodId) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return;
            const cur = book.lastTradePrice || 15;
            const tol = Math.max(3, Math.round(cur * 0.048 * TICK_SCALE));
            const pool = this.agentsByMarket[marketId] || [];

            for (let i = 0; i < pool.length; i++) {
                const ag = pool[i];
                if (ag.status !== 'ACTIVE' || (ag.type !== 'merchant' && ag.type !== 'farmer')) continue;
                book.cancelByOwner(ag.agentId, null, o =>
                    this.simTimeMs - o.ts > 22000 || Math.abs(o.priceTicks - toTicks(cur)) > tol,
                    'QUOTE_REFRESH'
                );
            }

            const bidsCnt = book.depth('buy', 6).length;
            const asksCnt = book.depth('sell', 6).length;
            if (bidsCnt < 4 || asksCnt < 4) {
                this._seedRealBookLiquidity(marketId, prodId, true);
            }
        }

        _maintainRealFutQuotes(prodId) {
            const book = this.futBooks[prodId];
            if (!book) return;
            const cur = book.lastTradePrice || 15;
            const tol = Math.max(4, Math.round(cur * 0.045 * TICK_SCALE));
            const pool = this.activeFutTraders;
            for (let i = 0; i < Math.min(12, pool.length); i++) {
                const ag = pool[Math.floor(Math.random() * pool.length)];
                if (!ag || ag.status !== 'ACTIVE') continue;
                book.cancelByOwner(ag.agentId, null, o =>
                    this.simTimeMs - o.ts > 20000 || Math.abs(o.priceTicks - toTicks(cur)) > tol,
                    'QUOTE_REFRESH'
                );
            }
            if (book.depth('buy', 6).length < 4 || book.depth('sell', 6).length < 4) {
                this._seedRealFutLiquidity(prodId, true);
            }
        }

        _runAgentSpotRound(marketId, prodId, forceActive = false) {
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
            const side = Math.random() < clamp(buyProb, 0.15, 0.85) ? 'buy' : 'sell';
            const qty = Math.max(3, Math.floor(6 + Math.random() * 28));

            if (Math.random() < 0.44 || forceActive) {
                this._submitAgentSpotOrder(agent, marketId, prodId, { side, type: 'MARKET', tif: 'IOC', qty });
            } else {
                const bb = book.bestBid() || cur;
                const ba = book.bestAsk() || cur;
                const px = side === 'buy'
                    ? clamp(round2(bb + (Math.random() - 0.3) * 0.005 * cur), book.limitDown || 0.05, book.limitUp || 999999)
                    : clamp(round2(ba - (Math.random() - 0.3) * 0.005 * cur), book.limitDown || 0.05, book.limitUp || 999999);
                this._submitAgentSpotOrder(agent, marketId, prodId, { side, type: 'LIMIT', tif: 'GTC', price: px, qty });
            }
        }

        _runAgentFutRound(prodId, forceActive = false) {
            const book = this.futBooks[prodId];
            const pool = this.activeFutTraders;
            if (!book || !pool.length) return;
            const agent = pool[Math.floor(Math.random() * pool.length)];
            if (!agent || agent.status !== 'ACTIVE') return;
            if (!forceActive && this.simTimeMs < agent.nextDecisionAt) return;
            agent.nextDecisionAt = this.simTimeMs + agent.reactionMs * (0.5 + Math.random() * 0.85);

            const fkey = 'FUT|' + prodId;
            const cur = book.lastTradePrice || 15;
            const spotIdx = this._multiMarketSpotAnchor(prodId) || cur;
            const basisPct = (cur - spotIdx) / Math.max(0.01, spotIdx);
            const trend = ((this.emaShort[fkey] || cur) - (this.emaLong[fkey] || cur)) / Math.max(0.01, this.emaLong[fkey] || cur);

            let buyProb = 0.5 + clamp(trend * 10, -0.22, 0.22);
            if (agent.style === 'basis_arb' || agent.style === 'value') {
                buyProb -= clamp(basisPct * 6, -0.32, 0.32); // 基差偏高倾向做空收敛
            }
            const side = Math.random() < clamp(buyProb, 0.16, 0.84) ? 'buy' : 'sell';

            const pos = agent.futPositions[prodId];
            const shouldClose = pos && pos.qty >= 50 && ((pos.side === 'long' && side === 'sell' && Math.random() < 0.6) || (pos.side === 'short' && side === 'buy' && Math.random() < 0.6));
            const marginRate = agent.leverageRange[0] + Math.random() * (agent.leverageRange[1] - agent.leverageRange[0]);
            const qty = shouldClose ? Math.min(pos.qty, 80 + Math.floor(Math.random() * 140)) : (50 + Math.floor(Math.random() * 160));

            if (Math.random() < 0.48 || forceActive) {
                this._submitAgentFutOrder(agent, prodId, {
                    side, type: 'MARKET', tif: 'IOC', qty,
                    positionAction: shouldClose ? 'close' : 'open',
                    marginRate
                });
            } else {
                const ref = side === 'buy' ? (book.bestBid() || cur) : (book.bestAsk() || cur);
                const px = clamp(round2(ref + (Math.random() - 0.5) * 0.004 * cur), book.limitDown || 0.05, book.limitUp || 999999);
                this._submitAgentFutOrder(agent, prodId, {
                    side, type: 'LIMIT', tif: 'GTC', price: px, qty,
                    positionAction: shouldClose ? 'close' : 'open',
                    marginRate
                });
            }
        }

        // ====== 真实期现正向/反向套利：零虚空资金/库存，靠真实交割预期让期货跟随现货 ======
        _runArbitrageur(spotProdId, futProdId) {
            const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
            const fBook = this.futBooks[futProdId];
            if (!fBook || !markets.length) return;

            let bestBuyM = null, bestSellM = null;
            let minBuyEff = Infinity, maxSellEff = -Infinity;
            let minBuyAsk = null, maxSellBid = null;

            markets.forEach(m => {
                const b = this.spotBooks[this._bookKey(m.id, futProdId)];
                if (!b) return;
                const a1 = b.bestAsk();
                const b1 = b.bestBid();
                const fee = (m.transportCostRate || 0) + EXCHANGE_FEES.spot.taker;
                if (a1 != null && a1 * (1 + fee) < minBuyEff) { minBuyEff = a1 * (1 + fee); minBuyAsk = a1; bestBuyM = m; }
                if (b1 != null && b1 * (1 - fee) > maxSellEff) { maxSellEff = b1 * (1 - fee); maxSellBid = b1; bestSellM = m; }
            });

            const fBid = fBook.bestBid();
            const fAsk = fBook.bestAsk();
            const futFee = EXCHANGE_FEES.futures.taker;

            // 1. 正向期现套利 (Cash-and-Carry): 期货买一明显高于最便宜现货含费卖一 -> 买真现货 + 开真期货空单等待实物交割！
            if (bestBuyM && fBid != null && fBid * (1 - futFee) > minBuyEff * 1.012) {
                const arbPool = this.activeMerchants.length ? this.activeMerchants.concat(this.activeFunds) : this.activeFunds;
                if (arbPool.length) {
                    const arb = arbPool[Math.floor(Math.random() * arbPool.length)];
                    const qty = Math.min(120, Math.floor((arb.cash * 0.25) / Math.max(1, minBuyAsk * 1.3)));
                    if (qty >= 15) {
                        const sRes = this._submitAgentSpotOrder(arb, bestBuyM.id, futProdId, { side: 'buy', type: 'MARKET', tif: 'IOC', qty });
                        if (sRes && sRes.filled >= 10) {
                            this._submitAgentFutOrder(arb, futProdId, {
                                side: 'sell', type: 'MARKET', tif: 'IOC', qty: sRes.filled,
                                positionAction: 'open', marginRate: 0.18, deliveryDays: 5
                            });
                            arb.lastAction = `正向期现套利 买现货${sRes.filled}+空期货`;
                        }
                    }
                }
            }

            // 2. 反向期现套利 (Reverse Cash-and-Carry): 最贵现货净卖一明显高于期货卖一 -> 卖出现有真现货 + 开真期货多单接货交割！
            if (bestSellM && fAsk != null && maxSellEff > fAsk * (1 + futFee) * 1.012) {
                const holders = this.activeMerchants.concat(this.activeFarmers).filter(a => a.availInventory(futProdId) >= 20);
                if (holders.length) {
                    const arb = holders[Math.floor(Math.random() * holders.length)];
                    const qty = Math.min(120, arb.availInventory(futProdId));
                    const sRes = this._submitAgentSpotOrder(arb, bestSellM.id, futProdId, { side: 'sell', type: 'MARKET', tif: 'IOC', qty });
                    if (sRes && sRes.filled >= 10) {
                        this._submitAgentFutOrder(arb, futProdId, {
                            side: 'buy', type: 'MARKET', tif: 'IOC', qty: sRes.filled,
                            positionAction: 'open', marginRate: 0.20, deliveryDays: 5
                        });
                        arb.lastAction = `反向期现套利 卖现货${sRes.filled}+多期货`;
                    }
                }
            }

            // 3. 跨市场纯现货搬砖
            if (spotProdId !== futProdId && bestBuyM && bestSellM && bestBuyM.id !== bestSellM.id && maxSellEff - minBuyEff > minBuyEff * 0.025) {
                const f = this.activeFunds[Math.floor(Math.random() * Math.max(1, this.activeFunds.length))];
                if (f && f.availInventory(spotProdId) >= 10) {
                    const q = Math.min(f.availInventory(spotProdId), 25);
                    this._submitAgentSpotOrder(f, bestSellM.id, spotProdId, { side: 'sell', type: 'MARKET', tif: 'IOC', qty: q });
                    this._submitAgentSpotOrder(f, bestBuyM.id, spotProdId, { side: 'buy', type: 'MARKET', tif: 'IOC', qty: q });
                }
            }
        }

        // ====== 临近交割日（<=2 天）强制收敛机制：无货空头/无钱多头主动买现货备货或平仓避罚 ======
        _runPreDeliveryConvergence(prodId) {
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

                if (pos.side === 'short') {
                    const shortfall = pos.qty - ag.availInventory(prodId);
                    if (shortfall > 0) {
                        // 优先尝试在最便宜现货市场买入备货交割；买不够或太贵则市价平空防 5% 违约罚金！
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
                            this._submitAgentFutOrder(ag, prodId, { side: 'buy', type: 'MARKET', tif: 'IOC', qty: pos.qty, positionAction: 'close' });
                            ag.lastAction = `临期平空避违约 ${prodId}`;
                        }
                    }
                } else {
                    const needPay = Math.max(0, Math.round(pos.entryPrice * pos.qty - pos.margin));
                    if (ag.cash < needPay) {
                        this._submitAgentFutOrder(ag, prodId, { side: 'sell', type: 'MARKET', tif: 'IOC', qty: pos.qty, positionAction: 'close' });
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

            this.emaShort[t.key] = this.emaShort[t.key] == null ? t.price : this.emaShort[t.key] * 0.80 + t.price * 0.20;
            this.emaLong[t.key] = this.emaLong[t.key] == null ? t.price : this.emaLong[t.key] * 0.96 + t.price * 0.04;

            const transportRate = this._getTransportRate(marketId);
            const settleAgent = (ownerId, isMaker, order, isBuyer) => {
                if (ownerId === 'PLAYER') return;
                const ag = this.agentMap.get(ownerId);
                if (!ag) return;
                const feeRate = isMaker ? EXCHANGE_FEES.spot.maker : EXCHANGE_FEES.spot.taker;
                const gross = t.price * t.qty;
                const totalFee = Math.round(gross * (feeRate + transportRate));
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
                try { this.game.onPlayerSpotFill?.(t, marketId, prodId, pOrder, role); } catch (e) { console.error('[onPlayerSpotFill error]', e); }
            }

            this.tradeTape.unshift({ kind: 'spot', marketId, prodId, price: t.price, qty: t.qty, side: t.side, ts: t.ts });
            if (this.tradeTape.length > 100) this.tradeTape.pop();
            this._recordTradeKline(t.key, t.price, t.qty);
        }

        _onFuturesTrade(prodId, t) {
            const k = 'FUT|' + prodId;
            t.makerName = this.getParticipantName(t.makerOwnerId);
            t.takerName = this.getParticipantName(t.takerOwnerId);

            this.emaShort[k] = this.emaShort[k] == null ? t.price : this.emaShort[k] * 0.80 + t.price * 0.20;
            this.emaLong[k] = this.emaLong[k] == null ? t.price : this.emaLong[k] * 0.96 + t.price * 0.04;

            const st = this.futuresState[prodId] || { price: t.price, previousPrice: t.price, basis: 0, basisEMA: 0, indexPrice: t.price, markPrice: t.price, oi: 0, volume: 0 };
            st.price = t.price;
            st.volume = (st.volume || 0) + t.qty;
            st.oi = Math.max(0, (st.oi || 0) + (t.oiDelta || 0));
            const idx = st.indexPrice || this._multiMarketSpotAnchor(prodId) || t.price;
            st.basis = idx > 0 ? (t.price - idx) / idx : 0;
            this.futuresState[prodId] = st;

            const today = this._getToday();
            const settleFutAgent = (ownerId, isMaker, order, isBuyer) => {
                if (ownerId === 'PLAYER' || ownerId === 'LIQUIDATION_ENGINE') return;
                const ag = this.agentMap.get(ownerId);
                if (!ag) return;
                const feeRate = order?.isLiquidation ? EXCHANGE_FEES.futures.liquidation : (isMaker ? EXCHANGE_FEES.futures.maker : EXCHANGE_FEES.futures.taker);
                const fee = Math.round(t.price * t.qty * feeRate);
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
                            const shortfall = Math.abs(rawEq);
                            if (this.game.state?.futures) {
                                this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 500000) - shortfall);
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
                        ag.lastAction = `${order.isLiquidation ? '强平' : '平仓'} ${prodId} ${take}kg (${pnl >= 0 ? '+' : ''}¥${pnl})`;
                    }
                } else {
                    const marginRate = order?.marginRate || 0.15;
                    const maintRate = order?.maintRate || Math.max(0.03, +(marginRate * 0.65).toFixed(4));
                    const dDays = order?.deliveryDays || this._pickRoleDeliveryDays(ag);
                    const dDay = today + dDays;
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
                try { this.game.onPlayerFuturesFill?.(t, prodId, pOrder, role); } catch (e) { console.error('[onPlayerFuturesFill error]', e); }
            }

            this.tradeTape.unshift({ kind: 'futures', prodId, price: t.price, qty: t.qty, side: t.side, ts: t.ts, tag: t.positionActionTag });
            if (this.tradeTape.length > 100) this.tradeTape.pop();
            this._recordTradeKline(k, t.price, t.qty);
        }

        _onSpotOrderCanceled(order, reason, canceledQty) {
            if (!order || canceledQty <= 0) return;
            if (order.ownerId === 'PLAYER') {
                this.game.onPlayerSpotOrderDone?.(order, reason, canceledQty, order.type === 'STOP_MARKET' || order.type === 'STOP_LIMIT');
                return;
            }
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

        // ====== 模拟交易者强制期货交割（实物交割或按现货指数现金交割+违约罚金） ======
        processAgentFuturesDelivery() {
            const today = this._getToday();
            let physicalCount = 0;
            let defaultCount = 0;
            let deliveredQty = 0;

            this.agents.forEach(ag => {
                if (ag.status === 'BANKRUPT') return;
                Object.entries({ ...ag.futPositions }).forEach(([prodId, pos]) => {
                    if (!pos || pos.qty <= 0 || (pos.deliveryDay || 999999) > today) return;

                    // 先撤销该账户在该期货合约的挂单，释放冻结资源
                    const book = this.futBooks[prodId];
                    if (book) book.cancelByOwner(ag.agentId, null, null, 'DELIVERY');

                    const spotIdx = round2(this._multiMarketSpotAnchor(prodId) || this.futuresState[prodId]?.indexPrice || book?.lastTradePrice || pos.entryPrice);
                    let evKind = 'DELIVERY_PHYSICAL';
                    let detail = '';

                    if (pos.side === 'long') {
                        const totalCost = Math.round(pos.entryPrice * pos.qty);
                        const needPay = Math.max(0, totalCost - Math.round(pos.margin));
                        if (ag.cash >= needPay) {
                            // 真实多头实物交割：补尾款、现货真实入库
                            ag.cash -= needPay;
                            const oldQ = ag.inventory[prodId] || 0;
                            const oldAvg = ag.avgCost[prodId] || pos.entryPrice;
                            ag.inventory[prodId] = oldQ + pos.qty;
                            ag.avgCost[prodId] = (oldQ * oldAvg + totalCost) / Math.max(1, ag.inventory[prodId]);
                            ag.deliveryCount += 1;
                            physicalCount += 1;
                            this.totalAgentDeliveries += 1;
                            deliveredQty += pos.qty;
                            detail = `多头实物交割：补尾款 ¥${needPay}，收货 ${pos.qty}kg`;
                            ag.lastAction = `📦 交割入库 ${prodId} ${pos.qty}kg`;
                        } else {
                            // 尾款不足：按现货指数价现金交割并罚 2% 违约金进风险准备金
                            const grossPnl = (spotIdx - pos.entryPrice) * pos.qty;
                            const penalty = Math.round(spotIdx * pos.qty * 0.02);
                            const rawReturn = Math.round(pos.margin + grossPnl - penalty);
                            if (rawReturn < 0) {
                                if (this.game.state?.futures) this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 500000) - Math.abs(rawReturn));
                            } else {
                                ag.cash += rawReturn;
                                if (this.game.state?.futures) this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 500000) + penalty;
                            }
                            ag.realizedPnL += Math.round(grossPnl - penalty);
                            ag.defaultCount += 1;
                            defaultCount += 1;
                            this.totalAgentDefaults += 1;
                            evKind = 'DELIVERY_DEFAULT';
                            detail = `多头尾款不足：按现货指数 ¥${spotIdx.toFixed(2)} 结算（罚2% ¥${penalty}）`;
                            ag.lastAction = `⚠️ 交割违约 ${prodId} (${pos.qty}kg)`;
                        }
                    } else {
                        const avail = ag.availInventory(prodId);
                        if (avail >= pos.qty) {
                            // 真实空头实物交割：扣现货、收开仓全款并退保证金
                            ag.inventory[prodId] = Math.max(0, (ag.inventory[prodId] || 0) - pos.qty);
                            const receive = Math.round(pos.entryPrice * pos.qty);
                            const costBasis = (ag.avgCost[prodId] || pos.entryPrice) * pos.qty;
                            ag.cash += receive + Math.round(pos.margin);
                            ag.realizedPnL += Math.round(receive - costBasis);
                            ag.deliveryCount += 1;
                            physicalCount += 1;
                            this.totalAgentDeliveries += 1;
                            deliveredQty += pos.qty;
                            detail = `空头实物交割：交货 ${pos.qty}kg，收款 ¥${receive}`;
                            ag.lastAction = `📦 交割出库 ${prodId} ${pos.qty}kg`;
                        } else {
                            // 缺货部分按现货指数价现金交割并罚 5% 违约金进风险准备金
                            const delivered = Math.max(0, avail);
                            const shortage = pos.qty - delivered;
                            if (delivered > 0) {
                                ag.inventory[prodId] = Math.max(0, (ag.inventory[prodId] || 0) - delivered);
                                ag.cash += Math.round(pos.entryPrice * delivered);
                                deliveredQty += delivered;
                            }
                            const shortagePnl = (pos.entryPrice - spotIdx) * shortage;
                            const penalty = Math.round(spotIdx * shortage * 0.05);
                            const rawMarginReturn = Math.round(pos.margin + shortagePnl - penalty);
                            if (rawMarginReturn < 0) {
                                if (this.game.state?.futures) this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 500000) - Math.abs(rawMarginReturn));
                            } else {
                                ag.cash += rawMarginReturn;
                                if (this.game.state?.futures) this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 500000) + penalty;
                            }
                            ag.realizedPnL += Math.round(shortagePnl - penalty);
                            ag.defaultCount += 1;
                            defaultCount += 1;
                            this.totalAgentDefaults += 1;
                            evKind = 'DELIVERY_DEFAULT';
                            detail = `空头缺货违约：实交${delivered}kg，缺${shortage}kg按指数¥${spotIdx.toFixed(2)}结算（罚5% ¥${penalty}）`;
                            ag.lastAction = `⚠️ 空头交割缺货 ${prodId} (${shortage}kg)`;
                        }
                    }

                    // 精确核销未平仓持仓量 OI
                    if (this.futuresState[prodId]) {
                        this.futuresState[prodId].oi = Math.max(0, (this.futuresState[prodId].oi || 0) - pos.qty);
                    }
                    delete ag.futPositions[prodId];

                    const ev = {
                        ts: Date.now(),
                        agentId: ag.agentId,
                        name: ag.name,
                        type: TYPE_LABELS[ag.type] || ag.type,
                        prodId,
                        side: pos.side,
                        qty: pos.qty,
                        spotIndex: spotIdx,
                        detail,
                        kind: evKind
                    };
                    this.liquidationFeed.unshift(ev);
                    if (this.liquidationFeed.length > 80) this.liquidationFeed.pop();
                    this.game.onAgentDelivery?.(ev);
                });
            });

            return { physicalCount, defaultCount, deliveredQty };
        }

        // ====== 真实虚拟交易者强平与破产清算 ======
        _checkAgentLiquidationsAndBankruptcy() {
            let needRebuild = false;
            this.agents.forEach(ag => {
                if (ag.status === 'BANKRUPT') return;
                Object.entries({ ...ag.futPositions }).forEach(([prodId, pos]) => {
                    if (!pos || pos.qty <= 0) return;
                    const book = this.futBooks[prodId];
                    if (!book) return;
                    const markPx = this._getMarkPrice(prodId);
                    const pnl = (markPx - pos.entryPrice) * pos.qty * (pos.side === 'long' ? 1 : -1);
                    const eq = pos.margin + pnl;
                    const maint = markPx * pos.qty * pos.maintRate;
                    if (eq <= maint) {
                        book.cancelByOwner(ag.agentId, null, null, 'LIQ_CANCEL');
                        const closeSide = pos.side === 'long' ? 'sell' : 'buy';
                        const res = this._submitAgentFutOrder(ag, prodId, {
                            side: closeSide, type: 'MARKET', tif: 'IOC', qty: pos.qty,
                            positionAction: 'close', isLiquidation: true
                        });
                        if (res && res.filled > 0) {
                            ag.liquidationCount += 1;
                            const ev = {
                                ts: Date.now(), agentId: ag.agentId, name: ag.name,
                                type: TYPE_LABELS[ag.type] || ag.type, prodId, side: pos.side,
                                qty: res.filled, price: res.avgPrice, markPrice: markPx,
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
                if (totalEq < 300 && !hasFut) {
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
                const instBasis = fMid - idx;
                st.basisEMA = st.basisEMA * 0.72 + instBasis * 0.28;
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
            return this.simulateSpotOrder(marketId, prodId, side, qty, { type: 'MARKET', tif: 'IOC' });
        }
        submitPlayerSpotOrder(marketId, prodId, params) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return { ok: false, reason: '无对应现货订单簿' };
            const res = book.submitOrder({ ...params, ownerId: 'PLAYER', agentId: 'PLAYER', marketId, productId: prodId, isPlayer: true, ts: this.simTimeMs, realTs: Date.now() });
            if (res.order && res.order.remaining > 0 && res.order.type === 'LIMIT' && (res.order.tif === 'GTC' || res.order.tif === 'POST_ONLY')) this.playerOrders.push(res.order);
            this.playerOrders = this.playerOrders.filter(o => o.remaining > 0);
            this._updateAllMarkPrices();
            this._checkAgentLiquidationsAndBankruptcy();
            this._syncAllPricesToGame();
            return res;
        }
        submitPlayerSpotStopOrder(marketId, prodId, params) {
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
            const book = this.futBooks[prodId];
            if (!book) return { ok: false, reason: '无对应期货订单簿' };
            const res = book.submitOrder({ ...params, ownerId: 'PLAYER', agentId: 'PLAYER', productId: prodId, isPlayer: true, ts: this.simTimeMs, realTs: Date.now() });
            if (res.order && res.order.remaining > 0 && res.order.type === 'LIMIT' && (res.order.tif === 'GTC' || res.order.tif === 'POST_ONLY')) this.playerFutOrders.push(res.order);
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0);
            this._updateAllMarkPrices();
            this._checkAgentLiquidationsAndBankruptcy();
            this._syncAllPricesToGame();
            return res;
        }
        submitPlayerFuturesStopOrder(prodId, params) {
            const book = this.futBooks[prodId];
            return book ? book.placeStopOrder({ ...params, ownerId: 'PLAYER', productId: prodId, isPlayer: true, ts: this.simTimeMs }) : { ok: false, reason: '无对应期货订单簿' };
        }
        cancelPlayerFuturesOrder(orderId) {
            let found = null;
            Object.values(this.futBooks).forEach(b => { if (!found) found = b.cancelOrder(orderId, 'USER'); });
            this.playerFutOrders = this.playerFutOrders.filter(o => o.remaining > 0 && o.orderId !== orderId);
            return found;
        }
        cancelPlayerFuturesStopOrder(orderId) {
            let found = null;
            Object.values(this.futBooks).forEach(b => { if (!found) found = b.cancelStopOrder(orderId, 'USER'); });
            return found;
        }
        executeLiquidationOrder(prodId, closeSide, qtyKg) {
            const book = this.futBooks[prodId];
            if (!book) return { ok: false, filled: 0, avgPrice: 0, remaining: qtyKg };
            const res = book.submitOrder({
                ownerId: 'LIQUIDATION_ENGINE', agentId: 'LIQUIDATION_ENGINE',
                side: closeSide, type: 'MARKET', tif: 'IOC', qty: qtyKg,
                productId: prodId, positionAction: 'close', isLiquidation: true,
                ts: this.simTimeMs, realTs: Date.now()
            });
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

        // ====== 每日日终结算：强制到期实物交割 + 有机农场采收 + 新人补位 + 更新 ±10% 涨跌停 ======
        onDailyReset() {
            const weatherBoost = this.game.state?.weather?.growthBonus || 1;
            const season = (typeof SEASONS !== 'undefined' && this.game.state?.time) ? SEASONS[this.game.state.time.seasonIndex] : '春';

            // 1. 先执行所有虚拟交易者到期期货合约交割！
            this.processAgentFuturesDelivery();
            this._checkAgentLiquidationsAndBankruptcy();

            // 2. 活跃虚拟农场主每日从自己耕地中真实收获农产品
            this.activeFarmers.forEach(ag => {
                if (ag.status !== 'ACTIVE') return;
                ag.specialtyCrops.forEach(cropId => {
                    const cfg = typeof CROPS_CONFIG !== 'undefined' ? CROPS_CONFIG[cropId] : null;
                    const suit = cfg && cfg.suitableSeasons ? (cfg.suitableSeasons.includes(season) ? 1.2 : 0.7) : 1;
                    const harvest = Math.max(4, Math.round((ag.farmPlots * 0.75) * suit * weatherBoost));
                    const oldQ = ag.inventory[cropId] || 0;
                    const oldAvg = ag.avgCost[cropId] || (cfg?.basePrice || 10);
                    const growCostUnit = Math.max(1, (cfg?.basePrice || 10) * 0.35);
                    ag.inventory[cropId] = oldQ + harvest;
                    ag.avgCost[cropId] = (oldQ * oldAvg + harvest * growCostUnit) / Math.max(1, ag.inventory[cropId]);
                });
                ag.lastAction = `农场每日采收 (${ag.farmPlots}亩)`;
            });

            // 3. 若生态破产率超过 30%，次日最多补入 3 位新参与者（原破产者永久淘汰）
            const bankruptCnt = this.agents.filter(a => a.status === 'BANKRUPT').length;
            if (bankruptCnt / Math.max(1, this.agents.length) > 0.30) {
                const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
                const cropIds = typeof CROPS_CONFIG !== 'undefined' ? Object.keys(CROPS_CONFIG) : ['wheat'];
                for (let n = 0; n < 3; n++) {
                    const m = markets[Math.floor(Math.random() * markets.length)] || { id: 'local' };
                    const isFarmer = Math.random() < 0.5;
                    const seq = this._entrantSeq++;
                    const ag = new MarketParticipant(
                        `entrant_${seq}`,
                        isFarmer ? 'farmer' : 'fund',
                        isFarmer ? `新晋农场主#${seq}` : `新锐农投#${seq}`,
                        isFarmer ? 32000 : 120000,
                        m.id,
                        { farmPlots: 24, specialtyCrops: [cropIds[seq % cropIds.length]] }
                    );
                    if (isFarmer) {
                        const cid = cropIds[seq % cropIds.length];
                        ag.inventory[cid] = 45;
                        ag.avgCost[cid] = this._getSpotRefPrice(cid, m.id);
                    }
                    this._registerAgent(ag, false);
                }
                this._rebuildIndexes();
            }

            // 4. 更新全部现货/期货订单簿新一日 ±10% 涨跌停板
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
                if (this.futuresState[pid]) this.futuresState[pid].previousPrice = settle;
            });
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
                    tradeCount: ag.tradeCount, farmPlots: ag.farmPlots,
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
                { name: '1s', ms: 1000, max: 90 },
                { name: '5s', ms: 5000, max: 72 },
                { name: '10s', ms: 10000, max: 60 }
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
        getOrderBookSnapshot(marketId, prodId) {
            const book = this.spotBooks[this._bookKey(marketId, prodId)];
            if (!book) return { bids: [], asks: [], last: null, bidQty: 0, askQty: 0, trades: [], imbalance: 0.5, limitUp: null, limitDown: null, isLimitUpLocked: false, isLimitDownLocked: false, spread: null };
            return {
                bids: book.depth('buy', 10, 'PLAYER'),
                asks: book.depth('sell', 10, 'PLAYER'),
                last: book.lastTradePrice, lastQty: book.lastTradeQty,
                bestBid: book.bestBid(), bestAsk: book.bestAsk(), spread: book.spread(),
                bidQty: book.totalQty('buy'), askQty: book.totalQty('sell'),
                imbalance: book.imbalance(5),
                limitUp: book.limitUp, limitDown: book.limitDown, prevClose: book.prevClose,
                isLimitUpLocked: book.isLimitUpLocked(), isLimitDownLocked: book.isLimitDownLocked(),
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
                last: book.lastTradePrice, lastQty: book.lastTradeQty,
                bestBid: book.bestBid(), bestAsk: book.bestAsk(), spread: book.spread(),
                bidQty: book.totalQty('buy'), askQty: book.totalQty('sell'),
                imbalance: book.imbalance(5),
                markPrice: st.markPrice || book.markPrice, indexPrice: st.indexPrice || book.indexPrice,
                limitUp: book.limitUp, limitDown: book.limitDown, prevClose: book.prevClose,
                oi: st.oi || 0,
                isLimitUpLocked: book.isLimitUpLocked(), isLimitDownLocked: book.isLimitDownLocked(),
                trades: book.trades.slice(-14).reverse(),
                basis: st.basis || 0
            };
        }
        getRegionEvent(marketId) {
            const e = this.regionEvents[marketId];
            return (!e || this.simTimeMs > e.expireAt) ? null : e;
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
