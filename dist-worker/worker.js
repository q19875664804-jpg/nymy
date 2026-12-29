var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// dist-worker/worker.js
import { DurableObject as Jt } from "cloudflare:workers";
var Et = Object.create;
var vt = Object.defineProperty;
var Ft = Object.getOwnPropertyDescriptor;
var Lt = Object.getOwnPropertyNames;
var Nt = Object.getPrototypeOf;
var qt = Object.prototype.hasOwnProperty;
var Bt = /* @__PURE__ */ __name((q, t) => () => {
  try {
    return t || q((t = { exports: {} }).exports, t), t.exports;
  } catch (n) {
    throw t = 0, n;
  }
}, "Bt");
var $t = /* @__PURE__ */ __name((q, t, n, r) => {
  if (t && typeof t == "object" || typeof t == "function") for (let i of Lt(t)) !qt.call(q, i) && i !== n && vt(q, i, { get: /* @__PURE__ */ __name(() => t[i], "get"), enumerable: !(r = Ft(t, i)) || r.enumerable });
  return q;
}, "$t");
var Ut = /* @__PURE__ */ __name((q, t, n) => (n = q != null ? Et(Nt(q)) : {}, $t(t || !q || !q.__esModule ? vt(n, "default", { value: q, enumerable: true }) : n, q)), "Ut");
var Ot = Bt((ns, nt) => {
  "use strict";
  (function(q) {
    "use strict";
    let t = { spot: { maker: 5e-4, taker: 1e-3 }, futures: { maker: 2e-4, taker: 5e-4, liquidation: 5e-3, deliveryLiquidation: 0.05 } }, n = 0.1, r = 500, i = 30, c = 500;
    function h(ne) {
      return ne === "PLAYER" || typeof ne == "string" && ne.startsWith("PLAYER:");
    }
    __name(h, "h");
    let p = ["seed_wheat", "seed_corn", "seed_tomato", "seed_strawberry", "seed_potato", "seed_rice", "seed_soybean", "seed_carrot", "seed_cucumber", "seed_onion", "seed_cabbage", "seed_pumpkin", "seed_apple", "seed_grape", "seed_cotton", "seed_chili", "seed_tea"], M = { seedDropProb0: 0.35, seedDropProb1: 0.45, seedDropProb2: 0.2, cropDeathBaseProb: 0.03, cropDeathStressBonus: 0.06, cropDeathMaxProb: 0.35, futuresDeliveryCycleDays: i, closedProducts: [...p] }, _ = 100;
    function R(ne) {
      let e = Math.max(1, Math.floor(Number(ne) || 1));
      return (Math.floor(e / i) + 1) * i;
    }
    __name(R, "R");
    function T(ne) {
      let e = Number(ne);
      return Number.isFinite(e) ? Math.round(e * _) : 0;
    }
    __name(T, "T");
    function I(ne) {
      return +(Math.round(ne) / _).toFixed(2);
    }
    __name(I, "I");
    function A(ne) {
      return I(T(ne));
    }
    __name(A, "A");
    function x(ne, e, s) {
      return Math.max(e, Math.min(s, ne));
    }
    __name(x, "x");
    function G(ne) {
      let e = Number(ne) >>> 0 || 2654435769, s = false, o = 0, a = /* @__PURE__ */ __name(() => {
        e = e + 1831565813 >>> 0;
        let u = Math.imul(e ^ e >>> 15, 1 | e);
        return u = u + Math.imul(u ^ u >>> 7, 61 | u) ^ u, ((u ^ u >>> 14) >>> 0) / 4294967296;
      }, "a");
      return { next: a, nextGaussian: /* @__PURE__ */ __name((u = 0, d = 1) => {
        if (d <= 0) return u;
        if (s) return s = false, u + d * o;
        let y = 0, f = 0;
        for (; y <= 1e-12; ) y = a();
        for (; f <= 1e-12; ) f = a();
        let g = Math.sqrt(-2 * Math.log(y));
        return o = g * Math.sin(2 * Math.PI * f), s = true, u + d * (g * Math.cos(2 * Math.PI * f));
      }, "nextGaussian") };
    }
    __name(G, "G");
    function ie(ne) {
      let e = new Date(ne || Date.now()), s = /* @__PURE__ */ __name((o) => o < 10 ? "0" + o : String(o), "s");
      return `${s(e.getHours())}:${s(e.getMinutes())}:${s(e.getSeconds())}`;
    }
    __name(ie, "ie");
    let ee = { local: [{ title: "\u672C\u5730\u519C\u8D38\u68C0\u75AB\u62BD\u68C0", bias: -8e-3, vol: 1.08, desc: "\u96C6\u5E02\u62BD\u68C0\u8D8B\u4E25\uFF0C\u77ED\u7EBF\u6D41\u901A\u653E\u7F13" }, { title: "\u4E61\u9547\u91C7\u8D2D\u8865\u8D34\u53D1\u653E", bias: 0.011, vol: 1.05, desc: "\u672C\u5730\u519C\u8D44\u4E0E\u519C\u4EA7\u54C1\u91C7\u8D2D\u8865\u8D34\u523A\u6FC0\u4E70\u76D8" }, { title: "\u7530\u95F4\u51B7\u94FE\u4E13\u7EBF\u5F00\u901A", bias: 5e-3, vol: 0.96, desc: "\u96C6\u5E02\u635F\u8017\u4E0B\u964D\uFF0C\u4EA4\u6295\u6D3B\u8DC3" }, { title: "\u5468\u8FB9\u6751\u793E\u96C6\u4E2D\u4E0A\u5E02", bias: -9e-3, vol: 1.08, desc: "\u5468\u8FB9\u519C\u6237\u4F9B\u5E94\u589E\u52A0\uFF0C\u73B0\u8D27\u6E29\u548C\u627F\u538B" }, { title: "\u8282\u5E86\u519C\u8D38\u5907\u8D27\u542F\u52A8", bias: 0.014, vol: 1.18, desc: "\u672C\u5730\u9910\u996E\u4E0E\u5BB6\u5EAD\u5907\u8D27\u63A8\u9AD8\u9700\u6C42" }], city: [{ title: "\u7701\u57CE\u6279\u53D1\u51B7\u5E93\u6EE1\u4ED3", bias: -0.011, vol: 1.12, desc: "\u5E93\u5B58\u5145\u88D5\u77ED\u6682\u538B\u5236\u6279\u53D1\u62A5\u4EF7" }, { title: "\u8FDE\u9501\u5546\u8D85\u96C6\u4E2D\u8865\u8D27", bias: 0.016, vol: 1.22, desc: "\u5546\u8D85\u8BA2\u5355\u653E\u91CF\u63A8\u5347\u5927\u5B97\u9700\u6C42" }, { title: "\u57CE\u9645\u5E72\u7EBF\u9650\u884C", bias: 0.01, vol: 1.25, desc: "\u5230\u8D27\u901F\u5EA6\u653E\u7F13\uFF0C\u77ED\u7EBF\u73B0\u8D27\u504F\u7D27" }, { title: "\u53D1\u6539\u59D4\u4FDD\u4F9B\u7A33\u4EF7\u5021\u8BAE", bias: -5e-3, vol: 0.92, desc: "\u653F\u7B56\u5E73\u6291\u8FC7\u5EA6\u6295\u673A\u6CE2\u52A8" }, { title: "\u4F1A\u5C55\u9910\u996E\u65FA\u5B63\u62C9\u52A8", bias: 0.013, vol: 1.12, desc: "\u9910\u996E\u53CA\u6DF1\u52A0\u5DE5\u54C1\u91C7\u8D2D\u6FC0\u589E" }], port: [{ title: "\u56FD\u9645\u6D77\u8FD0\u6307\u6570\u4E0A\u8C03", bias: 0.018, vol: 1.35, desc: "\u8FDC\u6D0B\u5230\u5CB8\u6210\u672C\u663E\u8457\u4E0A\u5347" }, { title: "\u6D77\u5916\u51FA\u53E3\u914D\u989D\u4F20\u95FB", bias: 0.015, vol: 1.3, desc: "\u51FA\u53E3\u4E70\u76D8\u9884\u671F\u63A8\u5347\u6E2F\u53E3\u62A5\u4EF7" }, { title: "\u8DE8\u5883\u6C47\u7387\u53CC\u5411\u6CE2\u52A8", bias: 2e-3, vol: 1.4, desc: "\u6C47\u7387\u6CE2\u52A8\u653E\u5927\u6E2F\u53E3\u5957\u5229\u7A7A\u95F4" }, { title: "\u6E2F\u53E3\u68C0\u75AB\u901A\u5173\u653E\u7F13", bias: 0.011, vol: 1.25, desc: "\u8FDB\u53E3\u5378\u8D27\u5EF6\u8FDF\uFF0C\u6E2F\u53E3\u73B0\u8D27\u504F\u7D27" }, { title: "\u6D77\u5916\u4E30\u4EA7\u8D27\u8F6E\u62B5\u6E2F", bias: -0.019, vol: 1.35, desc: "\u5927\u5B97\u8FDB\u53E3\u5230\u6E2F\u51B2\u51FB\u6E2F\u53E3\u5356\u76D8" }], factory: [{ title: "\u6DF1\u52A0\u5DE5\u56ED\u533A\u6EE1\u8D1F\u8377\u5F00\u5DE5", bias: 0.014, vol: 1.15, desc: "\u539F\u6599\u4E0E\u5305\u88C5\u519C\u8D44\u91C7\u8D2D\u79EF\u6781" }, { title: "\u73AF\u4FDD\u8282\u80FD\u8F6E\u4F11\u901A\u77E5", bias: -9e-3, vol: 1.15, desc: "\u90E8\u5206\u4EA7\u7EBF\u68C0\u4FEE\uFF0C\u77ED\u7EBF\u539F\u6599\u9700\u6C42\u653E\u7F13" }, { title: "\u9884\u5236\u83DC\u4E0E\u793C\u76D2\u8BA2\u5355\u56DE\u6D41", bias: 0.018, vol: 1.22, desc: "\u52A0\u5DE5\u6210\u54C1\u8BA2\u5355\u706B\u7206\u62C9\u52A8\u5168\u4EA7\u4E1A\u94FE" }, { title: "\u5DE5\u4E1A\u80FD\u6E90\u6210\u672C\u56DE\u843D", bias: -5e-3, vol: 0.95, desc: "\u52A0\u5DE5\u80FD\u8017\u4E0B\u964D\u4F20\u5BFC\u81F3\u7EC8\u7AEF" }, { title: "\u9AD8\u54C1\u8D28\u519C\u4EA7\u6EA2\u4EF7\u6269\u5927", bias: 9e-3, vol: 1.08, desc: "\u56ED\u533A\u63D0\u9AD8\u4F18\u54C1\u6536\u8D2D\u6807\u51C6\u4E0E\u6EA2\u4EF7" }] };
    class se {
      static {
        __name(this, "se");
      }
      constructor(e, s = {}) {
        this.key = e, this.isFutures = !!s.isFutures, s.upperBandPct !== void 0 || s.lowerBandPct !== void 0 ? (this.upperBandPct = s.upperBandPct !== void 0 ? s.upperBandPct : null, this.lowerBandPct = s.lowerBandPct !== void 0 ? s.lowerBandPct : null) : s.bandPct !== void 0 ? (this.upperBandPct = s.bandPct, this.lowerBandPct = s.noLowerLimit ? null : s.bandPct) : (this.upperBandPct = null, this.lowerBandPct = null), this.bandPct = this.upperBandPct, this.bids = [], this.asks = [], this.pendingMarketOrders = [], this._inRepeg = false, this.stopOrders = [], this.trades = [], this.seq = 1, this.tradeSeq = 1, this.stopSeq = 1, this.prevClose = null, this.prevCloseTicks = null, this.limitUp = null, this.limitUpTicks = null, this.limitDown = null, this.limitDownTicks = null, this.lastTradePrice = null, this.lastTradeQty = 0, this.lastTradeTs = 0, this.markPrice = null, this.indexPrice = null, this.dayVolume = 0, this.dayTurnover = 0, this.dayHigh = null, this.dayLow = null, this.onTrade = s.onTrade || null, this.onOrderCanceled = s.onOrderCanceled || null, this.onStopTriggered = s.onStopTriggered || null, this.onOrderRested = s.onOrderRested || null, this.canMatchMarketOrder = s.canMatchMarketOrder || null, s.prevClose && s.prevClose > 0 && this.setPriceLimits(s.prevClose, this.upperBandPct, this.lowerBandPct);
      }
      setPriceLimits(e, s = this.upperBandPct, o = void 0) {
        let a = Math.max(0.05, A(e));
        this.prevClose = a, this.prevCloseTicks = T(a);
        let l = s !== void 0 ? s : this.upperBandPct, u;
        o !== void 0 ? u = o : arguments.length >= 2 ? u = s === null || this.lowerBandPct !== null ? s : null : u = this.lowerBandPct, this.upperBandPct = l != null && Number.isFinite(l) && l > 0 ? l : null, this.lowerBandPct = u != null && Number.isFinite(u) && u > 0 ? u : null, this.bandPct = this.upperBandPct, this.upperBandPct == null ? (this.limitUpTicks = null, this.limitUp = null) : (this.limitUpTicks = Math.max(this.prevCloseTicks + 1, Math.round(this.prevCloseTicks * (1 + this.upperBandPct))), this.limitUp = I(this.limitUpTicks)), this.lowerBandPct == null ? (this.limitDownTicks = null, this.limitDown = null) : (this.limitDownTicks = Math.max(1, Math.round(this.prevCloseTicks * (1 - this.lowerBandPct))), this.limitDown = I(this.limitDownTicks)), this.lastTradePrice == null && (this.lastTradePrice = a), this.markPrice == null && (this.markPrice = a), this.indexPrice == null && (this.indexPrice = a);
      }
      isPriceInLimits(e) {
        return !(e < 1 || this.limitUpTicks != null && e > this.limitUpTicks || this.limitDownTicks != null && e < this.limitDownTicks);
      }
      _formatLimitReason(e) {
        let s = e != null ? `\xA5${Number(e).toFixed(2)} ` : "";
        return this.limitUp != null && this.limitDown != null ? `\u59D4\u6258\u4EF7 ${s}\u8D85\u51FA\u6DA8\u8DCC\u505C\u9650\u5236 [\xA5${this.limitDown.toFixed(2)} ~ \xA5${this.limitUp.toFixed(2)}]` : this.limitUp != null ? `\u59D4\u6258\u4EF7 ${s}\u8D85\u51FA\u4ECA\u65E5\u6DA8\u505C\u9650\u5236\uFF08\u4E0A\u9650 \xA5${this.limitUp.toFixed(2)}\uFF0C\u5DF2\u53D6\u6D88\u8DCC\u505C\u9650\u5236\uFF09` : this.limitDown != null ? `\u59D4\u6258\u4EF7 ${s}\u4F4E\u4E8E\u4ECA\u65E5\u8DCC\u505C\u9650\u5236\uFF08\u4E0B\u9650 \xA5${this.limitDown.toFixed(2)}\uFF09` : `\u59D4\u6258\u4EF7 ${s}\u65E0\u6548`;
      }
      bestBidOrder() {
        for (let e = 0; e < this.bids.length; e++) if (this.bids[e].remaining > 0) return this.bids[e];
        return null;
      }
      bestAskOrder() {
        for (let e = 0; e < this.asks.length; e++) if (this.asks[e].remaining > 0) return this.asks[e];
        return null;
      }
      bestBid() {
        let e = this.bestBidOrder();
        return e ? e.price : null;
      }
      bestAsk() {
        let e = this.bestAskOrder();
        return e ? e.price : null;
      }
      midPrice() {
        let e = this.bestBid(), s = this.bestAsk();
        return e != null && s != null ? A((e + s) / 2) : this.lastTradePrice != null ? this.lastTradePrice : e ?? s ?? (this.prevClose || 10);
      }
      spread() {
        let e = this.bestBid(), s = this.bestAsk();
        return e == null || s == null ? null : +Math.max(0, s - e).toFixed(2);
      }
      imbalance(e = 5) {
        let s = this.depth("buy", e), o = this.depth("sell", e), a = s.reduce((u, d) => u + d.qty, 0), l = o.reduce((u, d) => u + d.qty, 0);
        return a + l <= 0 ? 0.5 : a / (a + l);
      }
      isLimitUpLocked() {
        if (this.limitUpTicks == null) return false;
        let e = this.bestBidOrder(), s = this.bestAskOrder();
        return !!e && e.priceTicks >= this.limitUpTicks && !s;
      }
      isLimitDownLocked() {
        if (this.limitDownTicks == null) return false;
        let e = this.bestBidOrder(), s = this.bestAskOrder();
        return !!s && s.priceTicks <= this.limitDownTicks && !e;
      }
      totalQty(e) {
        let s = e === "buy" ? this.bids : this.asks, o = 0;
        for (let a = 0; a < s.length; a++) s[a].remaining > 0 && (o += s[a].remaining);
        return o;
      }
      countDistinctLevels(e, s = r) {
        let o = e === "buy" ? this.bids : this.asks, a = 0, l = -1;
        for (let u = 0; u < o.length; u++) {
          let d = o[u];
          if (!(d.remaining <= 0) && d.priceTicks !== l && (a++, l = d.priceTicks, a >= s)) return a;
        }
        return a;
      }
      depth(e, s = r, o = null) {
        let a = Math.max(1, Math.min(r, Number(s) || r)), l = e === "buy" ? this.bids : this.asks, u = [], d = null, y = 0;
        for (let f = 0; f < l.length; f++) {
          let g = l[f];
          if (!(g.remaining <= 0)) {
            if (!d || g.priceTicks !== d._ticks) {
              if (u.length >= a) break;
              d = { _ticks: g.priceTicks, price: I(g.priceTicks), qty: 0, cumQty: 0, orderCount: 0, ownerQty: 0 }, u.push(d);
            }
            d.qty += g.remaining, d.orderCount += 1, y += g.remaining, d.cumQty = y, o && g.ownerId === o && (d.ownerQty += g.remaining);
          }
        }
        for (let f = 0; f < u.length; f++) delete u[f]._ticks;
        return u;
      }
      _insertResting(e) {
        let s = e.side === "buy" ? this.bids : this.asks, o = e.side === "buy", a = e.priceTicks, l = e.seq, u = 0, d = s.length;
        for (; u < d; ) {
          let y = u + d >>> 1, f = s[y];
          (o ? a > f.priceTicks || a === f.priceTicks && l < f.seq : a < f.priceTicks || a === f.priceTicks && l < f.seq) ? d = y : u = y + 1;
        }
        s.splice(u, 0, e);
      }
      _doesCross(e, s, o) {
        return e === "buy" ? s >= o.priceTicks : s <= o.priceTicks;
      }
      _insertPendingMarket(e) {
        let s = !!e.isLiquidation, o = e.seq, a = this.pendingMarketOrders.length;
        for (let l = 0; l < this.pendingMarketOrders.length; l++) {
          let u = this.pendingMarketOrders[l], d = !!u.isLiquidation;
          if (s && !d || s === d && o < u.seq) {
            a = l;
            break;
          }
        }
        this.pendingMarketOrders.splice(a, 0, e);
      }
      _isPeggedOrder(e) {
        return !!(e && (e.pegMode === "OPP_FAR" || e.pegMode === "OPP_1") && e.remaining > 0);
      }
      _resolveFarthestOppTicks(e, s = null) {
        let o = e === "buy" ? this.asks : this.bids, a = null;
        for (let u = o.length - 1; u >= 0; u--) {
          let d = o[u];
          if (!(!d || d.remaining <= 0) && !(s && d.ownerId === s)) {
            a = d.price;
            break;
          }
        }
        a == null && (this.lastTradePrice != null ? a = this.lastTradePrice : e === "buy" ? a = this.bestBid() != null ? this.bestBid() : this.prevClose || 10 : a = this.bestAsk() != null ? this.bestAsk() : this.prevClose || 10);
        let l = T(Math.max(0.01, Number(a) || 10));
        return this.limitDownTicks != null && l < this.limitDownTicks && (l = this.limitDownTicks), this.limitUpTicks != null && l > this.limitUpTicks && (l = this.limitUpTicks), Math.max(1, l);
      }
      _resolveOpp1Ticks(e, s = null) {
        return this._resolveFarthestOppTicks(e, s);
      }
      hasOpp1Orders(e = null) {
        if (e !== "sell") {
          for (let s = 0; s < this.bids.length; s++) if (this._isPeggedOrder(this.bids[s])) return true;
        }
        if (e !== "buy") {
          for (let s = 0; s < this.asks.length; s++) if (this._isPeggedOrder(this.asks[s])) return true;
        }
        return false;
      }
      _hasMatchingPendingMarket(e, s, o = null) {
        for (let a = 0; a < this.pendingMarketOrders.length; a++) {
          let l = this.pendingMarketOrders[a];
          if (!(!l || l.remaining <= 0 || l.side === e) && !(s && l.ownerId === s) && !(typeof this.canMatchMarketOrder == "function" && o != null && this.canMatchMarketOrder(l, o, 1) <= 0)) return l;
        }
        return null;
      }
      _canFillAll(e, s, o, a, l) {
        let u = 0, d = a != null ? I(a) : null;
        for (let f = 0; f < this.pendingMarketOrders.length; f++) {
          let g = this.pendingMarketOrders[f];
          if (!g || g.remaining <= 0 || g.side === e || l && g.ownerId === l) continue;
          let b = g.remaining;
          if (typeof this.canMatchMarketOrder == "function" && d != null && (b = this.canMatchMarketOrder(g, d, b)), !(b <= 0) && (u += b, u >= s)) return true;
        }
        let y = e === "buy" ? this.asks : this.bids;
        for (let f = 0; f < y.length; f++) {
          let g = y[f];
          if (!(g.remaining <= 0)) {
            if (o === "LIMIT" && !this._doesCross(e, a, g)) break;
            if (!(l && g.ownerId === l) && (u += g.remaining, u >= s)) return true;
          }
        }
        return u >= s;
      }
      _executeMatchedTrade(e, s, o, a) {
        let l = e.price, u = e.priceTicks, d = s.side;
        e.remaining -= o, e.filledQty = (e.filledQty || 0) + o, e.filledNotional = (e.filledNotional || 0) + l * o, e.status = e.remaining <= 0 ? "FILLED" : "PARTIALLY_FILLED", s.remaining -= o, s.filledQty = (s.filledQty || 0) + o, s.filledNotional = (s.filledNotional || 0) + l * o;
        let y = d === "buy" ? s : e, f = d === "sell" ? s : e, g = 0, b = "";
        if (this.isFutures) {
          let C = y.positionAction !== "close", v = f.positionAction !== "close";
          C && v ? (g = o, b = "\u53CC\u5F00") : !C && !v ? (g = -o, b = "\u53CC\u5E73") : C && !v ? (g = 0, b = "\u591A\u6362") : (g = 0, b = "\u7A7A\u6362");
        }
        let P = { tradeId: `${this.key}#T${this.tradeSeq++}`, seq: this.tradeSeq - 1, key: this.key, price: l, priceTicks: u, qty: o, side: d, takerSide: d, makerOrderId: e.orderId, takerOrderId: s.orderId, makerOwnerId: e.ownerId, takerOwnerId: s.ownerId, buyAgent: y.ownerId, sellAgent: f.ownerId, makerOrder: e, takerOrder: s, buyOrder: y, sellOrder: f, ts: a || Date.now(), isFutures: this.isFutures, oiDelta: g, positionActionTag: b };
        return this.lastTradePrice = l, this.lastTradeQty = o, this.lastTradeTs = P.ts, this.dayVolume += o, this.dayTurnover += l * o, this.dayHigh = this.dayHigh == null ? l : Math.max(this.dayHigh, l), this.dayLow = this.dayLow == null ? l : Math.min(this.dayLow, l), this.trades.push(P), this.trades.length > 100 && this.trades.shift(), typeof this.onTrade == "function" && this.onTrade(P, this), P;
      }
      _matchLimitAgainstPendingMarkets(e, s, o, a) {
        if (!this.pendingMarketOrders.length || e.remaining <= 0) return;
        let l = 0;
        for (; l < this.pendingMarketOrders.length && e.remaining > 0; ) {
          let u = this.pendingMarketOrders[l];
          if (!u || u.remaining <= 0) {
            this.pendingMarketOrders.splice(l, 1);
            continue;
          }
          if (u.side === e.side) {
            l++;
            continue;
          }
          if (e.ownerId && u.ownerId === e.ownerId) {
            if (u.isLiquidation) {
              l++;
              continue;
            }
            this.pendingMarketOrders.splice(l, 1);
            let f = u.remaining;
            u.remaining = 0, u.status = "CANCELED_STP", o.push({ order: u, canceledQty: f }), typeof this.onOrderCanceled == "function" && this.onOrderCanceled(u, "STP", f);
            continue;
          }
          let d = Math.min(e.remaining, u.remaining);
          if (typeof this.canMatchMarketOrder == "function" && (d = Math.min(d, this.canMatchMarketOrder(u, e.price, d))), d <= 0) {
            l++;
            continue;
          }
          let y = this._executeMatchedTrade(e, u, d, a);
          s.push(y), u.remaining <= 0 ? (u.status = "FILLED", this.pendingMarketOrders.splice(l, 1)) : (u.status = "PARTIALLY_FILLED", l++);
        }
      }
      repegOppOrders(e = null) {
        return this.repegOpp1Orders(e);
      }
      repegOpp1Orders(e = null) {
        if (this._inRepeg) return [];
        this._inRepeg = true;
        let s = [];
        try {
          let o = [];
          if (e !== "sell") for (let a = 0; a < this.bids.length; a++) {
            let l = this.bids[a];
            this._isPeggedOrder(l) && o.push(l);
          }
          if (e !== "buy") for (let a = 0; a < this.asks.length; a++) {
            let l = this.asks[a];
            this._isPeggedOrder(l) && o.push(l);
          }
          if (!o.length) return s;
          o.sort((a, l) => {
            let u = a.isLiquidation ? 1 : 0, d = l.isLiquidation ? 1 : 0;
            return u !== d ? d - u : a.seq - l.seq;
          });
          for (let a = 0; a < o.length; a++) {
            let l = o[a];
            if (!l || l.remaining <= 0) continue;
            let u = l.side === "buy" ? this.bids : this.asks, d = l.side === "buy" ? this.asks : this.bids, y = null;
            for (let b = d.length - 1; b >= 0; b--) {
              let P = d[b];
              if (!(!P || P.remaining <= 0) && !(l.ownerId && P.ownerId === l.ownerId)) {
                y = P;
                break;
              }
            }
            if (!y) continue;
            let f = y.priceTicks;
            this.limitDownTicks != null && f < this.limitDownTicks && (f = this.limitDownTicks), this.limitUpTicks != null && f > this.limitUpTicks && (f = this.limitUpTicks), f = Math.max(1, f);
            let g = u.indexOf(l);
            if (!(g < 0)) {
              for (u.splice(g, 1), f !== l.priceTicks && (l.priceTicks = f, l.price = I(f), l.seq = this.seq++); l.remaining > 0 && d.length > 0; ) {
                let b = d[0];
                if (!b || b.remaining <= 0) {
                  d.shift();
                  continue;
                }
                if (!this._doesCross(l.side, f, b)) break;
                if (l.ownerId && b.ownerId === l.ownerId) {
                  if (b.isLiquidation) break;
                  d.shift();
                  let v = b.remaining;
                  b.remaining = 0, b.status = "CANCELED_STP", typeof this.onOrderCanceled == "function" && this.onOrderCanceled(b, "STP", v);
                  continue;
                }
                let P = Math.min(l.remaining, b.remaining);
                if (!l.isLiquidation && typeof this.canMatchMarketOrder == "function" && (P = Math.min(P, this.canMatchMarketOrder(l, b.price, P)), P <= 0)) break;
                let C = this._executeMatchedTrade(b, l, P, Date.now());
                s.push(C), b.remaining <= 0 && d.shift();
              }
              l.remaining <= 0 ? l.status = "FILLED" : (l.status = l.filledQty > 0 ? "PARTIALLY_FILLED" : "OPEN", this._insertResting(l));
            }
          }
        } finally {
          this._inRepeg = false;
        }
        return s.length > 0 && this.evaluateStops("last"), s;
      }
      sweepPendingMarketOrders() {
        let e = [];
        if (this.pendingMarketOrders.length) {
          let o = 0;
          for (; o < this.pendingMarketOrders.length; ) {
            let a = this.pendingMarketOrders[o];
            if (!a || a.remaining <= 0) {
              this.pendingMarketOrders.splice(o, 1);
              continue;
            }
            let l = a.side === "buy" ? this.asks : this.bids;
            for (; a.remaining > 0 && l.length > 0; ) {
              let u = l[0];
              if (u.remaining <= 0) {
                l.shift();
                continue;
              }
              if (a.ownerId && u.ownerId === a.ownerId) {
                if (u.isLiquidation) break;
                l.shift();
                let f = u.remaining;
                u.remaining = 0, u.status = "CANCELED_STP", typeof this.onOrderCanceled == "function" && this.onOrderCanceled(u, "STP", f);
                continue;
              }
              let d = Math.min(a.remaining, u.remaining);
              if (typeof this.canMatchMarketOrder == "function" && (d = Math.min(d, this.canMatchMarketOrder(a, u.price, d))), d <= 0) break;
              let y = this._executeMatchedTrade(u, a, d, Date.now());
              e.push(y), u.remaining <= 0 && l.shift();
            }
            a.remaining <= 0 ? (a.status = "FILLED", this.pendingMarketOrders.splice(o, 1)) : (a.filledQty > 0 && (a.status = "PARTIALLY_FILLED"), o++);
          }
          e.length > 0 && this.evaluateStops("last");
        }
        let s = this.repegOpp1Orders();
        return s.length > 0 && e.push(...s), e;
      }
      simulateOrder(e, s, o = {}) {
        let a = String(o.type || "MARKET").toUpperCase(), l = a === "MARKET" ? o.tif ? String(o.tif).toUpperCase() : "GTC" : String(o.tif || "GTC").toUpperCase(), u = o.ownerId || null, d = Math.floor(Number(s) || 0);
        if (d <= 0) return { filled: 0, unfilled: 0, avgPrice: 0, cost: 0, slippagePct: 0, levelsUsed: 0, wouldRejectLimit: false, wouldRejectFOK: false, wouldRejectPostOnly: false, reason: "\u65E0\u6548\u6570\u91CF" };
        let y = null;
        if (a === "LIMIT") {
          if (y = T(o.limitPrice), y <= 0) return { filled: 0, unfilled: d, avgPrice: 0, cost: 0, slippagePct: 0, levelsUsed: 0, wouldRejectLimit: true, wouldRejectFOK: false, wouldRejectPostOnly: false, reason: "\u65E0\u6548\u9650\u4EF7" };
          if (!this.isPriceInLimits(y)) return { filled: 0, unfilled: d, avgPrice: 0, cost: 0, slippagePct: 0, levelsUsed: 0, wouldRejectLimit: true, wouldRejectFOK: false, wouldRejectPostOnly: false, reason: this._formatLimitReason(I(y)) };
        }
        let f = e === "buy" ? this.asks : this.bids, g = e === "buy" ? this.bestAskOrder() : this.bestBidOrder(), b = a === "LIMIT" ? this._hasMatchingPendingMarket(e, u, I(y)) : null;
        if (a === "LIMIT" && l === "POST_ONLY" && (b || g && this._doesCross(e, y, g))) return { filled: 0, unfilled: d, avgPrice: I(y), cost: 0, slippagePct: 0, levelsUsed: 0, wouldRejectLimit: false, wouldRejectFOK: false, wouldRejectPostOnly: true, reason: b ? "\u53EA\u505A Maker \u5355\u4F1A\u7ACB\u5373\u4E0E\u5F85\u6210\u4EA4\u5E02\u4EF7\u5355\u6210\u4EA4\uFF0C\u5C06\u88AB\u4EA4\u6613\u6240\u62D2\u7EDD" : `\u53EA\u505A Maker \u5355\u4F1A\u7ACB\u5373\u5403\u5355\uFF08\u6700\u4F18\u5BF9\u624B\u4EF7 \xA5${g.price.toFixed(2)}\uFF09\uFF0C\u5C06\u88AB\u4EA4\u6613\u6240\u62D2\u7EDD` };
        if (a === "LIMIT" && l === "FOK" && !this._canFillAll(e, d, "LIMIT", y, u)) return { filled: 0, unfilled: d, avgPrice: I(y), cost: 0, slippagePct: 0, levelsUsed: 0, wouldRejectLimit: false, wouldRejectFOK: true, wouldRejectPostOnly: false, reason: "\u76D8\u53E3\u53EF\u7ACB\u5373\u6210\u4EA4\u6DF1\u5EA6\u4E0D\u8DB3\uFF0CFOK \u5355\u5C06\u88AB\u6574\u7B14\u64A4\u56DE" };
        let P = g ? g.price : a === "LIMIT" ? I(y) : this.lastTradePrice || 0, C = d, v = 0, m = 0, S = /* @__PURE__ */ new Set(), E = 0;
        for (let z = 0; z < f.length && C > 0; z++) {
          let L = f[z];
          if (L.remaining <= 0) continue;
          if (a === "LIMIT" && !this._doesCross(e, y, L)) break;
          if (u && L.ownerId === u) {
            E += L.remaining;
            continue;
          }
          let B = Math.min(C, L.remaining);
          v += B, m += B * L.price, C -= B, S.add(L.priceTicks);
        }
        let D = v > 0 ? m / v : a === "LIMIT" ? I(y) : P, $ = P > 0 && v > 0 ? Math.abs(D - P) / P * 100 : 0;
        return { filled: v, unfilled: C, avgPrice: v > 0 ? +D.toFixed(4) : A(D), cost: m, refPrice: P, slippagePct: $, levelsUsed: S.size, skippedSelf: E, wouldRejectLimit: false, wouldRejectFOK: false, wouldRejectPostOnly: false, isLimitUpLocked: this.isLimitUpLocked(), isLimitDownLocked: this.isLimitDownLocked(), reason: v === 0 ? l === "IOC" ? "\u5F53\u524D\u76D8\u53E3\u65E0\u53EF\u6210\u4EA4\u5BF9\u624B\u5355" : "\u5F53\u524D\u65E0\u5BF9\u624B\u5355\uFF0C\u63D0\u4EA4\u540E\u5C06\u6301\u7EED\u5403\u5355\u76F4\u81F3\u5168\u90E8\u6210\u4EA4" : C > 0 ? `\u6DF1\u5EA6\u6709\u9650\uFF0C\u5373\u65F6\u6210\u4EA4 ${v}\uFF0C\u4F59 ${C}${l === "IOC" ? " \u5C06\u64A4\u5355" : " \u5C06\u6301\u7EED\u5403\u5355"}` : "\u9884\u8BA1\u5168\u90E8\u6210\u4EA4" };
      }
      submitOrder(e) {
        let s = e.side === "sell" ? "sell" : "buy", o = String(e.type || "LIMIT").toUpperCase(), a = o === "MARKET" ? e.tif ? String(e.tif).toUpperCase() : "GTC" : String(e.tif || "GTC").toUpperCase(), l = o === "MARKET" && a !== "IOC" || !!e.isLiquidation, u = l ? "LIMIT" : o, d = l ? "GTC" : a, y = Math.floor(Number(e.qty != null ? e.qty : e.quantity) || 0), f = e.ownerId || e.agentId || "ANON", g = e.ts != null ? e.ts : Date.now(), b = e.seq != null ? e.seq : this.seq++;
        if (b >= this.seq && (this.seq = b + 1), y <= 0) return { ok: false, status: "REJECTED_INVALID_QTY", reason: "\u59D4\u6258\u6570\u91CF\u5FC5\u987B\u5927\u4E8E 0", filled: 0, remaining: 0, fills: [], stpCanceled: [] };
        let P = null, C = null;
        if (l) P = this._resolveOpp1Ticks(s, f, !!e.isLiquidation), C = I(P);
        else if (u === "LIMIT") {
          if (P = T(e.price), P <= 0) return { ok: false, status: "REJECTED_INVALID_PRICE", reason: "\u59D4\u6258\u4EF7\u683C\u5FC5\u987B\u5927\u4E8E 0", filled: 0, remaining: y, fills: [], stpCanceled: [] };
          if (!e.bypassPriceLimit && !this.isPriceInLimits(P)) return { ok: false, status: "REJECTED_PRICE_LIMIT", reason: this._formatLimitReason(I(P)), filled: 0, remaining: y, fills: [], stpCanceled: [] };
          C = I(P);
        }
        if (!l && u === "LIMIT" && d === "POST_ONLY") {
          let L = this._hasMatchingPendingMarket(s, f, C), B = s === "buy" ? this.bestAskOrder() : this.bestBidOrder();
          if (L || B && this._doesCross(s, P, B)) return { ok: false, status: "REJECTED_POST_ONLY", reason: L ? "\u53EA\u505A Maker (Post-Only) \u62D2\u5355\uFF1A\u59D4\u6258\u4F1A\u7ACB\u5373\u4E0E\u6392\u961F\u4E2D\u7684\u5E02\u4EF7/\u5F3A\u5E73\u5355\u6210\u4EA4" : `\u53EA\u505A Maker (Post-Only) \u62D2\u5355\uFF1A\u59D4\u6258\u4EF7\u4F1A\u4E0E\u6700\u4F18\u5BF9\u624B\u4EF7 \xA5${B.price.toFixed(2)} \u7ACB\u5373\u6210\u4EA4`, filled: 0, remaining: y, fills: [], stpCanceled: [] };
        }
        if (!l && u === "LIMIT" && d === "FOK" && !this._canFillAll(s, y, "LIMIT", P, f)) return { ok: false, status: "REJECTED_FOK", reason: "FOK (\u5168\u90E8\u6210\u4EA4\u6216\u64A4\u5355) \u62D2\u5355\uFF1A\u5F53\u524D\u5BF9\u624B\u76D8\u53EF\u7ACB\u5373\u6210\u4EA4\u6DF1\u5EA6\u4E0D\u8DB3", filled: 0, remaining: y, fills: [], stpCanceled: [] };
        let v = { ...e, orderId: e.orderId || `${this.isFutures ? "F" : "S"}${b}`, seq: b, ownerId: f, agentId: e.agentId || f, side: s, type: u, originalType: o === "MARKET" ? "MARKET" : e.originalType || o, pegMode: l ? "OPP_FAR" : e.pegMode || null, tif: d, price: u === "MARKET" ? null : C, priceTicks: u === "MARKET" ? null : P, quantity: y, remaining: y, filledQty: 0, filledNotional: 0, positionAction: e.positionAction || "open", isLiquidation: !!e.isLiquidation, ts: g, status: "NEW", isFutures: this.isFutures, isPlayer: !!e.isPlayer || h(f), isMM: !!e.isMM }, m = s === "buy" ? this.asks : this.bids, S = [], E = [], D = e.realTs || Date.now();
        for (u === "LIMIT" && this.pendingMarketOrders.length > 0 && this._matchLimitAgainstPendingMarkets(v, S, E, D); v.remaining > 0 && m.length > 0; ) {
          let L = m[0];
          if (L.remaining <= 0) {
            m.shift();
            continue;
          }
          if (u === "LIMIT" && !this._doesCross(s, P, L)) break;
          if (f && L.ownerId === f) {
            if (L.isLiquidation) break;
            m.shift();
            let O = L.remaining;
            L.remaining = 0, L.status = "CANCELED_STP", E.push({ order: L, canceledQty: O }), typeof this.onOrderCanceled == "function" && this.onOrderCanceled(L, "STP", O);
            continue;
          }
          let B = Math.min(v.remaining, L.remaining);
          if ((o === "MARKET" || l) && !v.isLiquidation && typeof this.canMatchMarketOrder == "function" && (B = Math.min(B, this.canMatchMarketOrder(v, L.price, B)), B <= 0)) break;
          let W = this._executeMatchedTrade(L, v, B, D);
          L.remaining <= 0 && m.shift(), S.push(W);
        }
        if (v.remaining <= 0) v.status = "FILLED";
        else if (d === "IOC") {
          v.status = v.filledQty > 0 ? "PARTIALLY_FILLED" : "EXPIRED";
          let L = v.remaining;
          typeof this.onOrderCanceled == "function" && L > 0 && this.onOrderCanceled(v, o === "MARKET" ? "MARKET_UNFILLED" : "IOC_EXPIRED", L);
        } else {
          let B = (s === "buy" ? this.bids : this.asks).length === 0;
          if (v.status = v.filledQty > 0 ? "PARTIALLY_FILLED" : "OPEN", this._insertResting(v), typeof this.onOrderRested == "function" && !e._fromStop && this.onOrderRested(v), !l && !this._inRepeg) {
            let W = s === "buy" ? "sell" : "buy";
            if (this.hasOpp1Orders(W)) {
              let O = this.repegOpp1Orders(W);
              O.length && S.push(...O);
            }
          }
        }
        S.length > 0 && !e._fromStop && this.evaluateStops("last");
        let $ = v.filledQty > 0 ? +(v.filledNotional / v.filledQty).toFixed(4) : 0, z = v.price != null ? `\xA5${v.price.toFixed(2)}` : "";
        return { ok: v.filledQty > 0 || v.status === "OPEN", order: v, orderId: v.orderId, status: v.status, filled: v.filledQty, remaining: v.remaining, avgPrice: $, cost: v.filledNotional, fills: S, stpCanceled: E, reason: v.status === "FILLED" ? "\u5168\u90E8\u6210\u4EA4" : v.status === "OPEN" && l ? `\u5DF2\u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7 ${z} \u6302\u5355\u6392\u961F\uFF0C\u968F\u76D8\u53E3\u81EA\u52A8\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u6210\u4EA4` : v.status === "OPEN" ? "\u5DF2\u6302\u5165\u76D8\u53E3\u7B49\u5F85\u64AE\u5408" : v.status === "PARTIALLY_FILLED" && d === "IOC" ? `\u90E8\u5206\u6210\u4EA4 ${v.filledQty}\uFF0C\u5176\u4F59 ${v.remaining} \u5DF2\u6309 IOC \u64A4\u5355` : v.status === "PARTIALLY_FILLED" && l ? `\u90E8\u5206\u6210\u4EA4 ${v.filledQty}\uFF0C\u4F59 ${v.remaining} \u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7 ${z} \u6302\u5355\u8FFD\u4EF7` : v.status === "PARTIALLY_FILLED" ? `\u90E8\u5206\u6210\u4EA4 ${v.filledQty}\uFF0C\u4F59 ${v.remaining} \u7EE7\u7EED\u6392\u961F` : "\u5F53\u524D\u76D8\u53E3\u65E0\u5BF9\u624B\u5355\uFF0C\u5DF2\u64A4\u56DE" };
      }
      placeStopOrder(e) {
        let s = e.side === "sell" ? "sell" : "buy", o = String(e.type || "STOP_MARKET").toUpperCase(), a = A(e.triggerPrice), l = e.triggerDirection === "lte" ? "lte" : "gte", u = e.triggerSource === "mark" ? "mark" : "last", d = o === "STOP_LIMIT" ? A(e.limitPrice) : null, y = Math.floor(Number(e.qty != null ? e.qty : e.quantity) || 0);
        if (y <= 0 || a <= 0) return { ok: false, reason: "\u6761\u4EF6\u5355\u89E6\u53D1\u4EF7\u4E0E\u6570\u91CF\u5FC5\u987B\u5927\u4E8E 0" };
        if (o === "STOP_LIMIT" && (!d || d <= 0)) return { ok: false, reason: "\u6B62\u635F\u9650\u4EF7\u5355\u5FC5\u987B\u6307\u5B9A\u6709\u6548\u7684\u59D4\u6258\u9650\u4EF7" };
        let f = { ...e, orderId: e.orderId || `${this.isFutures ? "FST" : "SST"}${this.stopSeq++}`, ownerId: e.ownerId || "PLAYER", side: s, type: o, tif: e.tif || "GTC", triggerPrice: a, triggerPriceTicks: T(a), triggerDirection: l, triggerSource: u, limitPrice: d, quantity: y, remaining: y, status: "WATCHING", ts: e.ts != null ? e.ts : Date.now(), isFutures: this.isFutures, isPlayer: !!e.isPlayer || h(e.ownerId) };
        return this.stopOrders.push(f), { ok: true, stopOrder: f, orderId: f.orderId };
      }
      cancelStopOrder(e, s = "USER") {
        let o = this.stopOrders.findIndex((l) => l.orderId === e);
        if (o < 0) return null;
        let [a] = this.stopOrders.splice(o, 1);
        return a.status = "CANCELED", typeof this.onOrderCanceled == "function" && this.onOrderCanceled(a, s, a.remaining), a;
      }
      updateMarkPrice(e, s = null) {
        if (s != null && s > 0 && (this.indexPrice = A(s)), e != null && e > 0) {
          let o = T(e);
          this.limitDownTicks != null && (o = Math.max(this.limitDownTicks, o)), this.limitUpTicks != null && (o = Math.min(this.limitUpTicks, o)), this.markPrice = I(Math.max(1, o)), this.evaluateStops("mark");
        }
      }
      evaluateStops(e = "last") {
        if (!this.stopOrders.length) return [];
        let s = e === "mark" ? this.markPrice || this.lastTradePrice : this.lastTradePrice;
        if (s == null) return [];
        let o = T(s), a = [], l = [];
        for (let d = 0; d < this.stopOrders.length; d++) {
          let y = this.stopOrders[d];
          if (y.triggerSource !== e) {
            l.push(y);
            continue;
          }
          (y.triggerDirection === "gte" ? o >= y.triggerPriceTicks : o <= y.triggerPriceTicks) ? a.push(y) : l.push(y);
        }
        if (!a.length) return [];
        this.stopOrders = l;
        let u = [];
        return a.forEach((d) => {
          d.status = "TRIGGERED", d.triggeredAtPrice = s, typeof this.onStopTriggered == "function" && this.onStopTriggered(d, s, this);
          let y = { orderId: d.orderId + "_E", parentStopId: d.orderId, ownerId: d.ownerId, agentId: d.ownerId, productId: d.productId, marketId: d.marketId, side: d.side, type: d.type === "STOP_LIMIT" ? "LIMIT" : "MARKET", tif: (d.type === "STOP_LIMIT", d.tif || "GTC"), price: d.type === "STOP_LIMIT" ? d.limitPrice : void 0, qty: d.quantity, frozenCash: d.frozenCash || 0, remainingFrozenCash: d.remainingFrozenCash != null ? d.remainingFrozenCash : d.frozenCash || 0, reservedStockQty: d.reservedStockQty || 0, frozenMargin: d.frozenMargin || 0, marginRate: d.marginRate, marginMode: d.marginMode, deliveryDays: d.deliveryDays, positionAction: d.positionAction || "open", targetPositionId: d.targetPositionId || null, isPlayer: d.isPlayer, _fromStop: true }, f = this.submitOrder(y);
          f.order && f.order.remaining > 0 && (f.status === "OPEN" || f.status === "PARTIALLY_FILLED") && f.order.tif !== "IOC" && typeof this.onOrderRested == "function" && this.onOrderRested(f.order), u.push(f);
        }), u;
      }
      cancelOrder(e, s = "USER") {
        for (let o of [this.bids, this.asks, this.pendingMarketOrders]) {
          let a = o.findIndex((l) => l.orderId === e);
          if (a >= 0) {
            let l = o[a];
            if (l.isLiquidation && (s === "USER" || s === "LIQ_CANCEL" || s === "QUOTE_REFRESH")) return null;
            o.splice(a, 1);
            let u = l.remaining;
            return l.remaining = 0, l.status = "CANCELED", typeof this.onOrderCanceled == "function" && u > 0 && this.onOrderCanceled(l, s, u), l;
          }
        }
        return null;
      }
      cancelByOwner(e, s = null, o = null, a = "CANCEL") {
        let l = [];
        return (s === "buy" ? [this.bids, this.pendingMarketOrders] : s === "sell" ? [this.asks, this.pendingMarketOrders] : [this.bids, this.asks, this.pendingMarketOrders]).forEach((d) => {
          for (let y = d.length - 1; y >= 0; y--) {
            let f = d[y];
            if (!(s && d === this.pendingMarketOrders && f.side !== s) && f.ownerId === e && (!o || o(f))) {
              if (f.isLiquidation && (a === "USER" || a === "LIQ_CANCEL" || a === "QUOTE_REFRESH")) continue;
              d.splice(y, 1);
              let g = f.remaining;
              f.remaining = 0, f.status = "CANCELED", g > 0 && (typeof this.onOrderCanceled == "function" && this.onOrderCanceled(f, a, g), l.push(f));
            }
          }
        }), l;
      }
      restoreOrder(e) {
        let s = T(e.price), o = Math.floor(Number(e.quantity) || 0), a = Math.floor(Number(e.remaining) || 0);
        if (s <= 0 || a <= 0) return null;
        let l = { ...e, seq: this.seq++, priceTicks: s, price: I(s), quantity: o || a, remaining: a, filledQty: Math.max(0, (o || a) - a), ownerId: e.ownerId || "PLAYER", agentId: e.agentId || "PLAYER", pegMode: e.pegMode || null, originalType: e.originalType || e.type || "LIMIT", isLiquidation: !!e.isLiquidation, isDeliveryLiquidation: !!e.isDeliveryLiquidation, isCrossLiq: !!e.isCrossLiq, feeRateOverride: e.feeRateOverride != null ? e.feeRateOverride : void 0, targetPositionId: e.targetPositionId || null, status: a < o ? "PARTIALLY_FILLED" : "OPEN", isFutures: this.isFutures, isPlayer: true };
        return this._insertResting(l), l;
      }
    }
    let V = { local: { farmers: ["\u7EFF\u91CE\u5BB6\u5EAD\u519C\u573A", "\u91D1\u7A57\u5408\u4F5C\u793E", "\u7530\u56ED\u8001\u5F20\u519C\u5E84", "\u4E30\u8C37\u79CD\u690D\u56ED", "\u6625\u96E8\u519C\u793E", "\u9752\u5C71\u7A3B\u9EA6\u5E84", "\u4E1C\u5761\u679C\u852C\u56ED", "\u6EAA\u7554\u751F\u6001\u519C\u573A", "\u5BCC\u6C11\u5BB6\u5EAD\u519C\u573A", "\u7A3B\u82B1\u9999\u519C\u573A", "\u8001\u738B\u6742\u7CAE\u5E84", "\u4E61\u91CC\u4F18\u54C1\u5408\u4F5C\u793E"], merchants: ["\u672C\u5730\u6C47\u901A\u5546\u884C", "\u53BF\u57CE\u7CAE\u6CB9\u76F4\u6279", "\u5357\u8857\u519C\u4EA7\u54C1\u884C", "\u5174\u6751\u4EA4\u5272\u4ED3\u5E93", "\u540C\u5FC3\u4ED3\u50A8\u8D38\u6613"], funds: ["\u9752\u539F\u519C\u6295\u57FA\u91D1", "\u7530\u57C2\u91CF\u5316CTA", "\u4E30\u5E74\u5957\u5229\u4E00\u53F7", "\u672C\u571F\u4EA7\u4E1A\u5BF9\u51B2", "\u4E61\u6751\u671F\u73B0\u79C1\u52DF"], retails: ["\u4E61\u9547\u6563\u6237\u5C0F\u674E", "\u96C6\u5E02\u77ED\u7EBF\u5927\u5218", "\u519C\u8D44\u5E97\u9648\u8001\u677F", "\u53BF\u57CE\u6E38\u8D44\u963F\u5F3A", "\u6751\u4E1C\u517B\u6B96\u8001\u5434", "\u56DE\u4E61\u9752\u5E74\u5C0F\u8D75", "\u4E2A\u4F53\u7CAE\u8D29\u738B\u59D0", "\u5468\u672B\u64CD\u76D8\u8001\u5B59"], arbitrageurs: ["\u7530\u91CE\u4EF7\u5DEE\u4E00\u53F7", "\u8C37\u4ED3\u671F\u73B0\u730E\u624B", "\u9752\u539F\u8DE8\u5E02\u5957\u5229", "\u672C\u571F\u65E0\u98CE\u9669\u642C\u7816", "\u4E1C\u5E84\u57FA\u5DEE\u6536\u655B", "\u6EAA\u7554\u95EA\u7535\u5957\u5229", "\u4E30\u6536\u6298\u4EF7\u4E70\u76D8", "\u53BF\u57CE\u5347\u6C34\u7A7A\u5934", "\u9EA6\u6D6A\u4EF7\u5DEE\u6355\u624B", "\u519C\u8D38\u671F\u73B0\u5747\u8861"], processors: ["\u9752\u539F\u9762\u7C89\u52A0\u5DE5\u5382", "\u4E61\u9547\u7CAE\u6CB9\u7CBE\u70BC\u5382", "\u4E61\u4E30\u98DF\u54C1\u52A0\u5DE5\u5382"], market_makers: ["\u9752\u539F\u5408\u89C4\u505A\u5E02\u5546", "\u7530\u91CE\u6D41\u52A8\u6027\u5E2D\u4F4D", "\u4E30\u8C37\u53CC\u8FB9\u505A\u5E02"], hfts: ["\u6EAA\u7554\u9AD8\u9891\u91CF\u5316", "\u9EA6\u6D6A\u5FAE\u79D2\u8109\u51B2", "\u9752\u539F\u7B97\u6CD5\u64AE\u5408"], ctas: ["\u672C\u571F\u52A8\u91CFCTA", "\u519C\u8D38\u7A81\u7834CTA", "\u9752\u539F\u987A\u52BF\u8D8B\u52BF"], hedge_funds: ["\u7530\u56ED\u5B8F\u89C2\u5BF9\u51B2", "\u4E30\u5E74\u591A\u7A7A\u7B56\u7565", "\u9752\u539F\u4E8B\u4EF6\u9A71\u52A8"], bank_desks: ["\u53BF\u57DF\u519C\u4FE1\u5546\u54C1\u53F0", "\u4E61\u5546\u5927\u5B97\u4EA4\u6613\u90E8", "\u9752\u539F\u6295\u884C\u884D\u751F\u53F0"], pensions: ["\u4E61\u9547\u793E\u4FDD\u914D\u7F6E\u91D1", "\u9752\u539F\u519C\u6307\u6570\u57FA\u91D1"] }, city: { farmers: ["\u4E30\u767B\u751F\u6001\u519C\u56ED", "\u6E05\u6CC9\u79CD\u690D\u5927\u6237", "\u6C83\u571F\u852C\u679C\u57FA\u5730", "\u7701\u90CA\u5343\u4EA9\u9EA6\u7530", "\u7EFF\u6E90\u73B0\u4EE3\u519C\u5E84", "\u6668\u5149\u6E29\u5BA4\u519C\u573A", "\u767D\u6768\u5E84\u56ED\u5408\u4F5C\u793E", "\u79BE\u6DA6\u519C\u4E1A\u57FA\u5730", "\u4F73\u79BE\u6709\u673A\u519C\u573A", "\u9526\u7EE3\u679C\u852C\u8054\u76DF", "\u65B0\u79BE\u667A\u6167\u519C\u573A", "\u4E91\u5CAD\u79CD\u690D\u793E"], merchants: ["\u7701\u57CE\u5927\u5B97\u7CAE\u5546", "\u4E2D\u5DDE\u4EA4\u5272\u5E93\u623F", "\u534E\u76DB\u5546\u8D85\u76F4\u91C7", "\u90FD\u4F1A\u51B7\u94FE\u8D38\u6613", "\u745E\u4E30\u7CAE\u6CB9\u96C6\u56E2"], funds: ["\u4E2D\u5DDE\u91CF\u5316CTA", "\u9F0E\u76DB\u671F\u73B0\u5957\u5229", "\u94F6\u674F\u5B8F\u89C2\u519C\u6295", "\u661F\u8FB0\u8D8B\u52BF\u57FA\u91D1", "\u91D1\u79BE\u4EA7\u4E1A\u8D44\u672C"], retails: ["\u57CE\u9645\u6E38\u8D44\u963F\u6770", "\u671F\u8D27\u8001\u624B\u8001\u5F90", "\u7701\u57CE\u6563\u6237\u5C0F\u5468", "\u9AD8\u9891\u6563\u6237\u963F\u51EF", "\u6CE2\u6BB5\u73A9\u5BB6\u6797\u54E5", "\u767D\u9886\u4EA4\u6613\u5458\u5C0F\u4F55", "\u79C1\u623F\u83DC\u8001\u677F\u5A18", "\u9000\u4F11\u80A1\u6C11\u8001\u90D1"], arbitrageurs: ["\u90FD\u4F1A\u671F\u73B0\u4E00\u53F7", "\u4E2D\u5DDE\u4EF7\u5DEE\u91CF\u5316", "\u661F\u6CB3\u8DE8\u5E02\u642C\u7816", "\u5546\u90FD\u8D34\u6C34\u5957\u5229", "\u7701\u57CE\u57FA\u5DEE\u77E9\u9635", "\u91D1\u9F0E\u6B63\u5411\u5957\u5229", "\u6668\u66E6\u6781\u901F\u5957\u5229", "\u94F6\u8C37\u53CC\u8FB9\u6302\u5355", "\u534E\u4E2D\u5347\u6C34\u72D9\u51FB", "\u4E30\u6CFD\u4EF7\u5DEE\u5DE5\u574A"], processors: ["\u4E2D\u5DDE\u7CAE\u6CB9\u96C6\u56E2\u5382", "\u90FD\u4F1A\u4E2D\u592E\u70D8\u7119\u5382", "\u745E\u4E30\u7CBE\u52A0\u5DE5\u57FA\u5730"], market_makers: ["\u4E2D\u5DDE\u5408\u89C4\u505A\u5E02\u5546", "\u90FD\u4F1A\u53CC\u8FB9\u6D41\u52A8\u6027", "\u9F0E\u76DB\u62A5\u4EF7\u505A\u5E02"], hfts: ["\u661F\u8FB0\u9AD8\u9891\u91CF\u5316", "\u4E2D\u5DDE\u95EA\u7535\u5FAE\u7ED3\u6784", "\u94F6\u674F\u7EDF\u8BA1\u5957\u5229"], ctas: ["\u5546\u90FD\u8D8B\u52BFCTA", "\u4E2D\u5DDE\u6D77\u9F9FCTA", "\u91D1\u9F0E\u7CFB\u7EDF\u5316\u8D8B\u52BF"], hedge_funds: ["\u90FD\u4F1A\u5B8F\u89C2\u5BF9\u51B2", "\u94F6\u674F\u5168\u5929\u5019\u7B56\u7565", "\u4E2D\u5DDE\u57FA\u672C\u9762\u591A\u7A7A"], bank_desks: ["\u4E2D\u5DDE\u5546\u884C\u5546\u54C1\u53F0", "\u7701\u6295\u884C\u5927\u5B97\u67DC\u53F0", "\u534E\u76DB\u884D\u751F\u54C1\u505A\u5E02\u53F0"], pensions: ["\u4E2D\u5DDE\u4F01\u4E1A\u5E74\u91D1", "\u90FD\u4F1A\u5546\u54C1\u6307\u6570\u91D1"] }, port: { farmers: ["\u6D77\u98CE\u519C\u573A\u8054\u76DF", "\u6EE8\u6D77\u6709\u673A\u5E84\u56ED", "\u6E2F\u6E7E\u679C\u852C\u793E", "\u6F6E\u6C50\u519C\u4E1A\u5408\u4F5C\u793E", "\u84DD\u6D77\u751F\u6001\u519C\u56ED", "\u706F\u5854\u79CD\u690D\u57FA\u5730", "\u76D0\u7530\u9AD8\u4EA7\u519C\u573A", "\u5357\u6E7E\u679C\u6728\u5E84\u56ED", "\u6674\u7A7A\u73B0\u4EE3\u519C\u573A", "\u6D77\u97F5\u6742\u7CAE\u5E84", "\u5E06\u5F71\u5927\u6237\u519C\u793E", "\u6D6A\u82B1\u852C\u679C\u56ED"], merchants: ["\u8FDC\u6D0B\u7CAE\u6CB9\u8D38\u6613", "\u5546\u6E2F\u4FDD\u7A0E\u4EA4\u5272\u4ED3", "\u6D77\u901A\u8FDB\u53E3\u5546\u884C", "\u6E2F\u52A1\u96C6\u6563\u51B7\u5E93", "\u822A\u8FD0\u519C\u4EA7\u76F4\u4F9B"], funds: ["\u6CA7\u6F9C\u5B8F\u89C2\u57FA\u91D1", "\u8DE8\u6D77\u671F\u73B0\u5957\u5229", "\u84DD\u9CB8\u91CF\u5316CTA", "\u8FDC\u4E1C\u5927\u5B97\u5BF9\u51B2", "\u6D77\u6F6E\u4EF7\u503C\u519C\u6295"], retails: ["\u6E2F\u53E3\u77ED\u7EBF\u8001\u5468", "\u62A5\u5173\u5458\u5C0F\u9648", "\u8239\u52A1\u6E38\u8D44\u963F\u8C6A", "\u7801\u5934\u6563\u6237\u5F3A\u54E5", "\u6D77\u8D38\u65B0\u624B\u5C0F\u654F", "\u5916\u6C47\u8F6C\u671F\u8001\u9A6C", "\u81EA\u7531\u4EA4\u6613\u5458\u963F\u4E50", "\u6E2F\u57CE\u5927\u6237\u8001\u80E1"], arbitrageurs: ["\u6DF1\u6E2F\u671F\u73B0\u4E00\u53F7", "\u6D77\u98CE\u8DE8\u533A\u642C\u7816", "\u8FDC\u6D0B\u4EF7\u5DEE\u96F7\u8FBE", "\u6F6E\u6D8C\u8D34\u6C34\u730E\u624B", "\u4FDD\u7A0E\u4EA4\u5272\u5957\u5229", "\u84DD\u6E7E\u6B63\u5411\u77E9\u9635", "\u706F\u5854\u6302\u5355\u5957\u5229", "\u6E2F\u53E3\u57FA\u5DEE\u5E73\u6291", "\u6D77\u9E25\u53CC\u5411\u5957\u5229", "\u5E06\u5F71\u6781\u901F\u4EF7\u5DEE"], processors: ["\u5546\u6E2F\u538B\u69A8\u7CBE\u70BC\u5382", "\u6D77\u98CE\u8FDB\u53E3\u7CAE\u52A0\u5DE5", "\u8FDC\u6D0B\u98DF\u54C1\u51B7\u94FE\u5382"], market_makers: ["\u6DF1\u6E2F\u5408\u89C4\u505A\u5E02\u5546", "\u8FDC\u6D0B\u53CC\u8FB9\u62A5\u4EF7\u53F0", "\u84DD\u6E7E\u6D41\u52A8\u6027\u5F15\u64CE"], hfts: ["\u6D77\u6F6E\u9AD8\u9891\u8109\u51B2", "\u6DF1\u6E2F\u8BA2\u5355\u6D41HFT", "\u706F\u5854\u6781\u901F\u91CF\u5316"], ctas: ["\u6CA7\u6F9C\u8DE8\u5E02CTA", "\u8FDC\u6D0B\u6CE2\u52A8\u7387CTA", "\u6E2F\u6E7E\u91CF\u5316\u8D8B\u52BF"], hedge_funds: ["\u6DF1\u6E2F\u5B8F\u89C2\u5BF9\u51B2", "\u84DD\u9CB8\u5168\u7403\u5546\u54C1\u57FA\u91D1", "\u8FDC\u4E1C\u8DE8\u5883\u591A\u7A7A"], bank_desks: ["\u6E2F\u6295\u884C\u5927\u5B97\u67DC\u53F0", "\u8FDC\u6D0B\u94F6\u884C\u5546\u54C1\u90E8", "\u4FDD\u7A0E\u91D1\u878D\u884D\u751F\u53F0"], pensions: ["\u6D77\u6E2F\u4E3B\u6743\u914D\u7F6E\u91D1", "\u8FDC\u6D0B\u5546\u54C1\u6307\u6570\u91D1"] }, factory: { farmers: ["\u5174\u519C\u76F4\u4F9B\u519C\u573A", "\u9633\u5149\u9EA6\u7530\u519C\u5E84", "\u767E\u5DDD\u539F\u6599\u5408\u4F5C\u793E", "\u56ED\u90CA\u9AD8\u4EA7\u519C\u573A", "\u91D1\u8C37\u52A0\u5DE5\u539F\u6599\u793E", "\u539A\u571F\u79CD\u690D\u57FA\u5730", "\u4E30\u7855\u519C\u4E1A\u56ED", "\u6052\u4E30\u8BA2\u5355\u519C\u573A", "\u6E90\u5934\u679C\u852C\u5E84\u56ED", "\u7EFF\u8C37\u519C\u573A\u8054\u793E", "\u745E\u7A57\u73B0\u4EE3\u519C\u5E84", "\u4F73\u519C\u751F\u6001\u57FA\u5730"], merchants: ["\u56ED\u533A\u4F9B\u5E94\u94FE\u516C\u53F8", "\u5DE5\u4E1A\u533A\u4EA4\u5272\u603B\u5E93", "\u5EB7\u8FBE\u98DF\u54C1\u539F\u6599\u884C", "\u805A\u529B\u51B7\u94FE\u7269\u6D41", "\u5B8F\u4E1A\u5927\u5B97\u6279\u53D1"], funds: ["\u5317\u7586\u4EA7\u4E1A\u5BF9\u51B2", "\u52A0\u5DE5\u5957\u4FDD\u57FA\u91D1", "\u94FE\u52A8\u671F\u73B0\u4E00\u53F7", "\u65B9\u5706\u91CF\u5316CTA", "\u6DF1\u8C37\u4EF7\u503C\u8D44\u672C"], retails: ["\u56ED\u533A\u4EA4\u6613\u5458\u5C0F\u6797", "\u5382\u533A\u91C7\u8D2D\u8001\u6768", "\u70D8\u7119\u5E97\u4E3B\u963F\u82B3", "\u5E74\u8F7B\u77ED\u7EBF\u5C0F\u5B8B", "\u591C\u76D8\u73A9\u5BB6\u8001\u94B1", "\u4EA7\u4E1A\u4E2A\u4F53\u8001\u8521", "\u6FC0\u8FDB\u591A\u5934\u5C0F\u6B66", "\u7A33\u5065\u5957\u5229\u8001\u7F57"], arbitrageurs: ["\u5DE5\u4E1A\u56ED\u5957\u5229\u4E00\u53F7", "\u539F\u6599\u671F\u73B0\u6355\u624B", "\u767E\u5DDD\u4EF7\u5DEE\u5F15\u64CE", "\u5B8F\u4E1A\u8DE8\u5E02\u5957\u5229", "\u5382\u533A\u8D34\u6C34\u4E70\u76D8", "\u6052\u4E30\u4EA4\u5272\u5957\u5229", "\u91D1\u8C37\u5347\u6C34\u7A7A\u5934", "\u94FE\u52A8\u6781\u901F\u642C\u7816", "\u9633\u5149\u57FA\u5DEE\u5E73\u8861", "\u805A\u529B\u53CC\u5411\u5957\u5229"], processors: ["\u5317\u7586\u6DF1\u52A0\u5DE5\u603B\u5382", "\u5EB7\u8FBE\u98DF\u54C1\u5DE5\u4E1A\u56ED", "\u5B8F\u4E1A\u6DC0\u7C89\u917F\u9020\u5382"], market_makers: ["\u56ED\u533A\u5408\u89C4\u505A\u5E02\u5546", "\u767E\u5DDD\u53CC\u8FB9\u62A5\u4EF7\u53F0", "\u805A\u529B\u6D41\u52A8\u6027\u505A\u5E02"], hfts: ["\u94FE\u52A8\u9AD8\u9891\u91CF\u5316", "\u5DE5\u4E1A\u533A\u5FAE\u79D2\u7B97\u6CD5", "\u65B9\u5706\u8BA2\u5355\u6D41HFT"], ctas: ["\u5317\u7586\u7CFB\u7EDFCTA", "\u56ED\u533A\u52A8\u91CFCTA", "\u767E\u5DDD\u6CE2\u6BB5\u8D8B\u52BF"], hedge_funds: ["\u6DF1\u8C37\u5B8F\u89C2\u5BF9\u51B2", "\u5317\u7586\u4EA7\u4E1A\u94FE\u591A\u7A7A", "\u65B9\u5706\u5168\u7B56\u7565\u57FA\u91D1"], bank_desks: ["\u56ED\u533A\u94F6\u56E2\u5546\u54C1\u53F0", "\u5317\u7586\u6295\u884C\u5927\u5B97\u90E8", "\u5B8F\u4E1A\u884D\u751F\u54C1\u67DC\u53F0"], pensions: ["\u5DE5\u4E1A\u533A\u517B\u8001\u91D1", "\u5317\u7586\u957F\u7EBF\u6307\u6570\u91D1"] } }, te = { farmer: "\u519C\u573A\u4E3B", merchant: "\u533A\u57DF\u7CAE\u5546", fund: "\u671F\u8D27\u57FA\u91D1", retail: "\u6563\u6237\u6E38\u8D44", arbitrageur: "\u5E02\u573A\u5957\u5229\u8005", processor: "\u98DF\u54C1\u52A0\u5DE5\u5382", market_maker: "\u5408\u89C4\u505A\u5E02\u5546", hft: "\u9AD8\u9891\u91CF\u5316\u673A\u6784", cta: "CTA\u8D8B\u52BF\u57FA\u91D1", hedge_fund: "\u5B8F\u89C2\u5BF9\u51B2\u57FA\u91D1", bank_desk: "\u6295\u884C\u5927\u5B97\u67DC\u53F0", pension: "\u517B\u8001/\u6307\u6570\u57FA\u91D1" };
    function ce(ne) {
      let e = V[ne] || V.local, s = [], o = c;
      e.farmers.forEach((l, u) => {
        let d = l.replace("\u751F\u6001 farm", "\u751F\u6001\u519C\u573A"), y, f;
        u < 4 ? (y = 10 + u * 2, f = "small_farm") : u < 9 ? (y = 22 + (u - 4) * 5, f = "coop_farm") : (y = 50 + (u - 9) * 14, f = "estate_farm"), s.push({ type: "farmer", name: d, plots: y, cap: o, canPlant: true, style: f, risk: 0.22, lev: [0.15, 0.28], reaction: 600 + u * 40 });
      }), e.merchants.forEach((l, u) => {
        s.push({ type: "merchant", name: l, plots: 0, cap: o, style: u % 2 === 0 ? "delivery_house" : "wholesaler", risk: 0.3, lev: [0.12, 0.22], reaction: 300 + u * 35 });
      });
      let a = ["basis_arb", "trend", "value", "hedger", "basis_arb"];
      return e.funds.forEach((l, u) => {
        s.push({ type: "fund", name: l, plots: 0, cap: o, style: a[u % a.length], risk: 0.4, lev: [0.08, 0.18], reaction: 340 + u * 35 });
      }), e.retails.forEach((l, u) => {
        s.push({ type: "retail", name: l, plots: 0, cap: o, style: u % 2 === 0 ? "momentum_retail" : "speculator", risk: 0.55, lev: [0.04, 0.1], reaction: 400 + u * 45 });
      }), (e.arbitrageurs || []).forEach((l, u) => {
        let d = u < 4 ? "max_spread_arb" : u < 8 ? "limit_basis_arb" : "cross_market_arb";
        s.push({ type: "arbitrageur", name: l, plots: 0, cap: o, style: d, risk: 0.45, lev: [0.12, 0.22], reaction: 240 + u * 25 });
      }), (e.processors || []).forEach((l, u) => {
        s.push({ type: "processor", name: l, plots: 0, cap: o, style: "industrial_buyer", risk: 0.32, lev: [0.14, 0.24], reaction: 380 + u * 40 });
      }), (e.market_makers || []).forEach((l, u) => {
        s.push({ type: "market_maker", name: l, plots: 0, cap: o, style: "inventory_skew_mm", risk: 0.35, lev: [0.15, 0.25], reaction: 180 + u * 25 });
      }), (e.hfts || []).forEach((l, u) => {
        s.push({ type: "hft", name: l, plots: 0, cap: o, style: "micro_imbalance", risk: 0.42, lev: [0.08, 0.16], reaction: 120 + u * 25 });
      }), (e.ctas || []).forEach((l, u) => {
        s.push({ type: "cta", name: l, plots: 0, cap: o, style: "ema_breakout", risk: 0.45, lev: [0.08, 0.16], reaction: 290 + u * 35 });
      }), (e.hedge_funds || []).forEach((l, u) => {
        s.push({ type: "hedge_fund", name: l, plots: 0, cap: o, style: "macro_fundamental", risk: 0.4, lev: [0.1, 0.2], reaction: 360 + u * 40 });
      }), (e.bank_desks || []).forEach((l, u) => {
        s.push({ type: "bank_desk", name: l, plots: 0, cap: o, style: "dealer_ladder", risk: 0.28, lev: [0.16, 0.28], reaction: 260 + u * 30 });
      }), (e.pensions || []).forEach((l, u) => {
        s.push({ type: "pension", name: l, plots: 0, cap: o, style: "passive_value", risk: 0.22, lev: [0.22, 0.35], reaction: 520 + u * 60 });
      }), s;
    }
    __name(ce, "ce");
    class he {
      static {
        __name(this, "he");
      }
      constructor(e, s, o, a, l, u = {}) {
        this.agentId = e, this.type = s, this.style = u.style || s, this.name = o, this.homeMarket = l, this.initialCapital = Math.max(0, A(a)), this.cash = this.initialCapital, this.frozenCash = 0, this.inventory = {}, this.frozenInventory = {}, this.avgCost = {}, this.futPositions = {}, this.realizedPnL = 0, this.liquidationCount = 0, this.deliveryCount = 0, this.defaultCount = 0, this.tradeCount = 0, this.status = "ACTIVE", this.bankruptAt = null, this.canPlant = u.canPlant !== void 0 ? !!u.canPlant : s === "farmer", this.farmPlots = u.farmPlots != null ? Math.max(0, Math.floor(u.farmPlots)) : this.canPlant ? 20 : 0, this.canPlant && this.farmPlots <= 0 && (this.farmPlots = 12), this.specialtyCrops = u.specialtyCrops || [], this.plots = this.farmPlots > 0 ? Array.from({ length: this.farmPlots }, (d, y) => ({ id: y, soilWater: 70 + Math.floor(Math.random() * 21), soilFertility: 75 + Math.floor(Math.random() * 21), weeds: 0, pests: 0, crop: null })) : [], this.seedPurchases = 0, this.seedsHarvested = 0, this.cropsDied = 0, this.plantedTotal = 0, this.harvestedTotal = 0, this.nextDecisionAt = 0, this.reactionMs = u.reactionMs || (s === "merchant" ? 350 : s === "fund" ? 420 : s === "retail" ? 480 : 680), this.isMarketMaker = false, this.riskAppetite = u.riskAppetite || (s === "retail" ? 0.55 : s === "fund" ? 0.36 : s === "merchant" ? 0.25 : 0.16), this.leverageRange = u.leverageRange || (s === "retail" ? [0.04, 0.1] : s === "fund" ? [0.08, 0.18] : [0.12, 0.25]), this.specSubtype = u.specSubtype || (s === "arbitrageur" ? "fundamental" : "trend"), this.newsDelayTicks = u.newsDelayTicks || 800, this.estimationNoiseStd = u.estimationNoiseStd || 0.04, this.sentiment = 0, this.perceivedYield = 1, this.lastSeenNewsId = 0, this.loanBalance = 0, this.roiHistory = [], this.lastEquity = this.initialCapital, this.specParams = u.specParams || { fomoThreshold: 0.025, herdSusceptibility: 0.25, riskScale: 1 }, this.lastAction = "\u521D\u59CB\u5316\u5165\u573A";
      }
      computeSharpe() {
        let e = this.roiHistory;
        if (!e || e.length < 4) return 0;
        let s = 0;
        for (let u = 0; u < e.length; u++) s += e[u];
        let o = s / e.length, a = 0;
        for (let u = 0; u < e.length; u++) {
          let d = e[u] - o;
          a += d * d;
        }
        let l = Math.sqrt(a / e.length);
        return l < 1e-6 ? o > 0 ? 1 : 0 : x(o / l * Math.sqrt(120), -10, 10);
      }
      availInventory(e) {
        return Math.max(0, (this.inventory[e] || 0) - (this.frozenInventory[e] || 0));
      }
      computeInventoryValue(e) {
        let s = 0;
        return Object.entries(this.inventory).forEach(([o, a]) => {
          a <= 0 || (s += a * (e ? e(o, this.homeMarket) : this.avgCost[o] || 10));
        }), s;
      }
      computeFuturesEquity(e) {
        let s = 0;
        return Object.entries(this.futPositions).forEach(([o, a]) => {
          if (!a || a.qty <= 0) return;
          let u = ((e ? e(o) : a.entryPrice) - a.entryPrice) * a.qty * (a.side === "long" ? 1 : -1);
          s += Math.max(0, a.margin + u);
        }), s;
      }
      computeEquity(e, s) {
        return this.cash + this.frozenCash + this.computeInventoryValue(e) + this.computeFuturesEquity(s);
      }
    }
    function ke(ne, e, s, o) {
      let a = Math.max(0.01, s - o);
      return A(e === "long" ? Math.max(0.01, ne * (1 - a)) : ne * (1 + a));
    }
    __name(ke, "ke");
    function Ne(ne) {
      return ne >= 1 ? 0.03 : Math.max(0.03, +(ne * 0.65).toFixed(4));
    }
    __name(Ne, "Ne");
    class Ge {
      static {
        __name(this, "Ge");
      }
      constructor(e) {
        this.game = e, this.agents = [], this.agentMap = /* @__PURE__ */ new Map(), this.agentsByMarket = {}, this.activeFarmers = [], this.activeMerchants = [], this.activeFunds = [], this.activeRetail = [], this.activeArbitrageurs = [], this.activeProcessors = [], this.activeMarketMakers = [], this.activeHft = [], this.activeCta = [], this.activeHedgeFunds = [], this.activeBankDesks = [], this.activePensions = [], this.activeFutTraders = [], this.activeSpotLevels = 50, this.activeFutLevels = 50, this.spotBooks = {}, this.futBooks = {}, this.futuresState = {}, this.playerOrders = [], this.playerFutOrders = [], this.regionEvents = {}, this.tradeTape = [], this.liquidationFeed = [], this.deliveryLedger = [], this._deliverySeq = 1, this.tickKlines = {}, this.emaShort = {}, this.emaLong = {}, this.totalAgentDeliveries = 0, this.totalAgentDefaults = 0, this.simTimeMs = 0, this._lastMerchantMs = 0, this._lastRiskMs = 0, this._bgSpotCursor = 0, this._bgFutCursor = 0, this._entrantSeq = 1, this.orderSeq = 1;
      }
      _bookKey(e, s) {
        return `${e}|${s}`;
      }
      _getToday() {
        return this.game?.state?.time?.totalDaysPassed || 1;
      }
      _rebuildIndexes() {
        this.agentsByMarket = {}, this.activeFarmers = [], this.activeMerchants = [], this.activeFunds = [], this.activeRetail = [], this.activeArbitrageurs = [], this.activeProcessors = [], this.activeMarketMakers = [], this.activeHft = [], this.activeCta = [], this.activeHedgeFunds = [], this.activeBankDesks = [], this.activePensions = [], this.activeFutTraders = [];
        for (let e = 0; e < this.agents.length; e++) {
          let s = this.agents[e];
          s.status !== "BANKRUPT" && (this.agentsByMarket[s.homeMarket] || (this.agentsByMarket[s.homeMarket] = []), this.agentsByMarket[s.homeMarket].push(s), s.type === "farmer" ? this.activeFarmers.push(s) : s.type === "merchant" ? (this.activeMerchants.push(s), this.activeFutTraders.push(s)) : s.type === "fund" ? (this.activeFunds.push(s), this.activeFutTraders.push(s)) : s.type === "arbitrageur" ? (this.activeArbitrageurs.push(s), this.activeFutTraders.push(s)) : s.type === "processor" ? (this.activeProcessors.push(s), this.activeFutTraders.push(s)) : s.type === "market_maker" ? (this.activeMarketMakers.push(s), this.activeFutTraders.push(s)) : s.type === "hft" ? (this.activeHft.push(s), this.activeFutTraders.push(s)) : s.type === "cta" ? (this.activeCta.push(s), this.activeFutTraders.push(s)) : s.type === "hedge_fund" ? (this.activeHedgeFunds.push(s), this.activeFutTraders.push(s)) : s.type === "bank_desk" ? (this.activeBankDesks.push(s), this.activeFutTraders.push(s)) : s.type === "pension" ? (this.activePensions.push(s), this.activeFutTraders.push(s)) : (this.activeRetail.push(s), this.activeFutTraders.push(s)));
        }
      }
      getParticipantName(e) {
        if (e === "PLAYER") return "\u73A9\u5BB6(\u6211)";
        if (h(e)) return this.game?.getPlayerDisplayName?.(e) || "\u73A9\u5BB6 " + String(e).slice(7, 13);
        if (e === "LIQUIDATION_ENGINE") return "\u5F3A\u5E73\u6E05\u7B97\u5F15\u64CE";
        if (e === "STATE_RESERVE") return "\u56FD\u5BB6\u7CAE\u98DF\u50A8\u5907\u5C40";
        if (e === "EXTERNAL_TRADE") return "\u8DE8\u5883\u8FDB\u51FA\u53E3\u5E73\u4EF7\u7F72";
        if (e === "INSURANCE_FUND") return "\u4EA4\u6613\u6240\u98CE\u9669\u51C6\u5907\u91D1\u5E2D\u4F4D";
        let s = this.agentMap.get(e);
        return s ? s.name : String(e || "\u533F\u540D\u8D26\u6237");
      }
      getParticipantRoleLabel(e) {
        if (h(e)) return "\u73A9\u5BB6\u519C\u573A\u4E3B";
        if (e === "STATE_RESERVE") return "\u56FD\u50A8\u673A\u6784";
        if (e === "EXTERNAL_TRADE") return "\u8FDB\u51FA\u53E3\u5E73\u4EF7\u673A\u6784";
        if (e === "INSURANCE_FUND") return "\u6E05\u7B97\u98CE\u9669\u51C6\u5907\u91D1";
        if (e === "LIQUIDATION_ENGINE") return "\u5F3A\u5E73\u5F15\u64CE";
        let s = this.agentMap.get(e);
        return s ? te[s.type] || s.type : "\u5E02\u573A\u5BF9\u624B\u65B9";
      }
      bootstrap() {
        this.agents = [], this.agentMap = /* @__PURE__ */ new Map(), this.spotBooks = {}, this.futBooks = {}, this.futuresState = {}, this.playerOrders = [], this.playerFutOrders = [], this.regionEvents = {}, this.tradeTape = [], this.liquidationFeed = [], this.tickKlines = {}, this.emaShort = {}, this.emaLong = {}, this.totalAgentDeliveries = 0, this.totalAgentDefaults = 0, this._entrantSeq = 1, this.orderSeq = 1;
        let e = Number(this.game?.state?.meta?.worldSeed || 42);
        this._macroPrng = G(e);
        let s = this.game.getAllFuturesProductIds(), o = {}, a = {};
        s.forEach((m) => {
          let S = this._getProdBaseCost(m);
          o[m] = A(S * 1.18), a[m] = 1200;
        }), this.macroEnv = { rainfallIndex: 0.52, droughtIndex: 0.1, pestIndex: 0.05, trueYieldMultiplier: 1, macroNews: [], newsSeq: 0, intlRefPrices: o, stateReserveStock: a, totalImports: 0, totalExports: 0, dailyConsumption: 80, stockToUseDays: 60 }, this.macroMonetary = { treasuryCash: 2e7, reserveCash: 2e6, totalFeesCollected: 0, totalStorageFees: 0, totalInterestCollected: 0, totalTaxesCollected: 0, whaleExtractions: 0, totalWhaleExtractedCash: 0, marginBrakeTriggers: 0, stateReserveBuys: 0, stateReserveSells: 0, specSpawns: 0 };
        let l = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], u = this.game.getAllMarketProductIds(), d = this.game.getAllFuturesProductIds(), y = typeof CROPS_CONFIG < "u" ? Object.keys(CROPS_CONFIG) : u.slice(0, 10);
        l.forEach((m) => {
          let S = this._getTransportRate(m.id);
          u.forEach((E) => {
            let D = this._bookKey(m.id, E), $ = this.game.state?.markets?.[m.id], z = $?.currentPrices?.[E] || this.game.getRawMarketPrice(E, m.id) || 15, L = $?.yesterdayPrices?.[E] || z, B = new se(D, { isFutures: false, prevClose: L, upperBandPct: null, lowerBandPct: null, onTrade: /* @__PURE__ */ __name((W) => this._onSpotTrade(W), "onTrade"), onOrderCanceled: /* @__PURE__ */ __name((W, O, k) => this._onSpotOrderCanceled(W, O, k), "onOrderCanceled"), onStopTriggered: /* @__PURE__ */ __name((W, O) => this.game.onPlayerStopTriggered?.("spot", W, O, W.ownerId), "onStopTriggered"), onOrderRested: /* @__PURE__ */ __name((W) => {
              h(W.ownerId) && !this.playerOrders.some((O) => O.orderId === W.orderId) && this.playerOrders.push(W);
            }, "onOrderRested"), canMatchMarketOrder: /* @__PURE__ */ __name((W, O, k) => {
              if (!W || W.isLiquidation || h(W.ownerId) || W.ownerId === "STATE_RESERVE" || W.ownerId === "EXTERNAL_TRADE" || W.side === "sell") return k;
              let w = this.agentMap.get(W.ownerId);
              if (!w) return 0;
              let F = Math.max(0.05, O * (1 + S + t.spot.taker)), N = (W.frozenCash || 0) + w.cash;
              return Math.min(k, Math.floor(N / F));
            }, "canMatchMarketOrder") });
            B.lastTradePrice = A(x(z, B.limitDown || 0.01, B.limitUp || 999999)), B.dayHigh = B.lastTradePrice, B.dayLow = B.lastTradePrice, this.spotBooks[D] = B, this.emaShort[D] = B.lastTradePrice, this.emaLong[D] = B.lastTradePrice;
          });
        }), d.forEach((m) => {
          let S = this.game.state?.futures?.quotes?.[m], E = l.map((O) => this.game.state?.markets?.[O.id]?.currentPrices?.[m]).filter((O) => O > 0), D = E.length ? E.reduce((O, k) => O + k, 0) / E.length : 15, $ = S?.previousPrice || D, z = S?.price || A(D * (1 + (Math.random() - 0.5) * 8e-3)), L = new se("FUT|" + m, { isFutures: true, prevClose: $, upperBandPct: null, lowerBandPct: null, onTrade: /* @__PURE__ */ __name((O) => this._onFuturesTrade(m, O), "onTrade"), onOrderCanceled: /* @__PURE__ */ __name((O, k, w) => this._onFutOrderCanceled(O, k, w), "onOrderCanceled"), onStopTriggered: /* @__PURE__ */ __name((O, k) => this.game.onPlayerStopTriggered?.("futures", O, k, O.ownerId), "onStopTriggered"), onOrderRested: /* @__PURE__ */ __name((O) => {
            h(O.ownerId) && !this.playerFutOrders.some((k) => k.orderId === O.orderId) && this.playerFutOrders.push(O);
          }, "onOrderRested"), canMatchMarketOrder: /* @__PURE__ */ __name((O, k, w) => {
            if (!O || O.isLiquidation || O.positionAction === "close" || h(O.ownerId) || O.ownerId === "LIQUIDATION_ENGINE" || O.ownerId === "INSURANCE_FUND") return w;
            let F = this.agentMap.get(O.ownerId);
            if (!F) return 0;
            let N = O.marginRate || 0.15, Y = Math.max(0.01, k * (N + t.futures.taker)), j = (O.frozenCash || 0) + F.cash;
            return Math.min(w, Math.floor(j / Y));
          }, "canMatchMarketOrder") }), B = Math.max(0.05, A(z));
          L.lastTradePrice = B, L.indexPrice = A(D), L.markPrice = B, L.dayHigh = B, L.dayLow = B, this.futBooks[m] = L;
          let W = "FUT|" + m;
          this.emaShort[W] = B, this.emaLong[W] = B, this.futuresState[m] = { price: B, previousPrice: L.prevClose, indexPrice: A(D), markPrice: B, basisEMA: +(B - D).toFixed(4), basis: D > 0 ? (B - D) / D : 0, oi: 0, volume: S?.volume || 0, marginStepIndex: 0, dynamicMarginRate: 0.1, consecutiveBigUpDays: 0, consecutiveBigDownDays: 0, calmDays: 0 };
        });
        let f = 0, g = ["fundamental", "trend", "trend", "mean_reversion", "noise"];
        l.forEach((m, S) => {
          ce(m.id).forEach((D, $) => {
            let z = `${m.id}_${D.type}_${$ + 1}`, L = [];
            if (D.type === "farmer" && y.length) {
              let k = ($ * 2 + S * 3) % y.length, w = D.style === "estate_farm" ? 4 : D.style === "coop_farm" ? 3 : 2;
              for (let F = 0; F < Math.min(w, y.length); F++) L.push(y[(k + F) % y.length]);
            }
            let W = D.type === "fund" || D.type === "retail" ? g[f++ % g.length] : "trend";
            D.type === "arbitrageur" || D.type === "hedge_fund" || D.type === "pension" ? W = "fundamental" : D.type === "hft" || D.type === "market_maker" ? W = "mean_reversion" : D.type === "cta" && (W = "trend");
            let O = new he(z, D.type, D.name, D.cap, m.id, { farmPlots: D.plots, canPlant: D.canPlant, specialtyCrops: L, style: D.style, riskAppetite: D.risk, leverageRange: D.lev, reactionMs: D.reaction, specSubtype: W, newsDelayTicks: Math.round(400 + this._macroPrng.next() * 3200), estimationNoiseStd: 0.02 + this._macroPrng.next() * 0.07, specParams: { fomoThreshold: 0.02 + this._macroPrng.next() * 0.03, herdSusceptibility: 0.15 + this._macroPrng.next() * 0.45, riskScale: 0.8 + this._macroPrng.next() * 0.4 } });
            u.forEach((k) => {
              let w = this.spotBooks[this._bookKey(m.id, k)]?.lastTradePrice || 15, F = 0, N = this.game.isSupplyItem?.(k);
              D.type === "bank_desk" ? F = k.startsWith("seed_") ? Math.floor(240 + Math.random() * 140) : Math.floor(175 + Math.random() * 95) : D.type === "market_maker" ? F = k.startsWith("seed_") ? Math.floor(180 + Math.random() * 100) : Math.floor(125 + Math.random() * 70) : D.type === "merchant" ? F = k.startsWith("seed_") ? Math.floor(160 + Math.random() * 140) : Math.floor(N ? 85 + Math.random() * 95 : 105 + Math.random() * 125) : D.type === "processor" ? F = Math.floor(45 + Math.random() * 55) : D.type === "pension" ? Math.random() < 0.35 && (F = Math.floor(35 + Math.random() * 45)) : D.type === "farmer" ? F = 0 : D.type === "arbitrageur" ? Math.random() < 0.22 && (F = Math.floor(18 + Math.random() * 28)) : D.type === "retail" && Math.random() < 0.35 && (F = Math.floor(16 + Math.random() * 44)), F > 0 && (O.inventory[k] = F, O.avgCost[k] = w);
            }), this._registerAgent(O, false);
          });
        }), this._rebuildIndexes();
        let b = typeof this.game?.getAllSavedPlayerOrders == "function" ? this.game.getAllSavedPlayerOrders() : { spotLimitOrders: (this.game.state?.spotLimitOrders || []).map((m) => ({ ...m, ownerId: "PLAYER" })), spotStopOrders: (this.game.state?.spotStopOrders || []).map((m) => ({ ...m, ownerId: "PLAYER" })), futOpenOrders: (this.game.state?.futures?.openOrders || []).map((m) => ({ ...m, ownerId: "PLAYER" })), futStopOrders: (this.game.state?.futures?.stopOrders || []).map((m) => ({ ...m, ownerId: "PLAYER" })) };
        Array.isArray(b.spotLimitOrders) && b.spotLimitOrders.forEach((m) => {
          if (!m || !(m.remaining > 0)) return;
          let S = m.ownerId || "PLAYER", E = this.spotBooks[this._bookKey(m.marketId, m.productId)];
          if (!E) return;
          let D = E.restoreOrder({ ...m, ownerId: S, agentId: S, isPlayer: true });
          D && this.playerOrders.push(D);
        }), Array.isArray(b.spotStopOrders) && b.spotStopOrders.forEach((m) => {
          if (!m || m.status !== "WATCHING") return;
          let S = m.ownerId || "PLAYER", E = this.spotBooks[this._bookKey(m.marketId, m.productId)];
          E && E.placeStopOrder({ ...m, ownerId: S, isPlayer: true });
        }), Array.isArray(b.futOpenOrders) && b.futOpenOrders.forEach((m) => {
          if (!m || !(m.remaining > 0)) return;
          let S = m.ownerId || "PLAYER", E = this.futBooks[m.productId];
          if (!E) return;
          let D = E.restoreOrder({ ...m, ownerId: S, agentId: S, isPlayer: true });
          D && this.playerFutOrders.push(D);
        }), Array.isArray(b.futStopOrders) && b.futStopOrders.forEach((m) => {
          if (!m || m.status !== "WATCHING") return;
          let S = m.ownerId || "PLAYER", E = this.futBooks[m.productId];
          E && E.placeStopOrder({ ...m, ownerId: S, isPlayer: true });
        });
        let P = this._getActiveSpotProd(), C = this.game.currentFutureProductId || "wheat";
        l.forEach((m) => {
          u.forEach((S) => {
            this._seedRealBookLiquidity(m.id, S, S === P, S === P ? 50 : 4);
          });
        }), d.forEach((m) => {
          this._seedRealFutLiquidity(m, m === C, m === C ? 50 : 5);
        }), this._initializeFarmerPlots(), l.forEach((m) => {
          for (let S = 0; S < 3; S++) this._runAgentSpotRound(m.id, P, true);
        }), [C, ...d.slice(0, 6).filter((m) => m !== C)].forEach((m) => {
          for (let S = 0; S < 4; S++) this._runAgentFutRound(m, true);
        }), l.forEach((m) => this.ensureBookDepth(m.id, P, 50)), this.ensureFutBookDepth(C, 50), this.enforceClosedProducts(), this._updateAllMarkPrices(), this._syncAllPricesToGame();
      }
      _registerAgent(e, s = true) {
        this.agents.push(e), this.agentMap.set(e.agentId, e), s && this._rebuildIndexes();
      }
      _getActiveSpotProd() {
        if (typeof document < "u") {
          let e = document.getElementById("crop-market-select");
          if (e && e.value) return e.value;
        }
        return "wheat";
      }
      _getSpotRefPrice(e, s = "local") {
        return this.spotBooks[this._bookKey(s, e)]?.lastTradePrice || 15;
      }
      _getMarkPrice(e) {
        return this.futBooks[e]?.lastTradePrice || this.futuresState[e]?.price || 15;
      }
      _getTransportRate(e) {
        let s = (typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : []).find((o) => o.id === e);
        return s && s.transportCostRate || 0;
      }
      _pickRoleDeliveryDays() {
        let e = this._getToday();
        return Math.max(1, R(e) - e);
      }
      _getSimConfig() {
        let e = this.game?.state?.simConfig || {}, s = Array.isArray(e.closedProducts) ? Array.from(new Set(e.closedProducts.map((o) => String(o || "")).filter(Boolean))) : [...M.closedProducts];
        return { seedDropProb0: e.seedDropProb0 != null ? x(Number(e.seedDropProb0), 0, 1) : M.seedDropProb0, seedDropProb1: e.seedDropProb1 != null ? x(Number(e.seedDropProb1), 0, 1) : M.seedDropProb1, seedDropProb2: e.seedDropProb2 != null ? x(Number(e.seedDropProb2), 0, 1) : M.seedDropProb2, cropDeathBaseProb: e.cropDeathBaseProb != null ? x(Number(e.cropDeathBaseProb), 0, 1) : M.cropDeathBaseProb, cropDeathStressBonus: e.cropDeathStressBonus != null ? x(Number(e.cropDeathStressBonus), 0, 1) : M.cropDeathStressBonus, cropDeathMaxProb: e.cropDeathMaxProb != null ? x(Number(e.cropDeathMaxProb), 0, 1) : M.cropDeathMaxProb, futuresDeliveryCycleDays: i, closedProducts: s };
      }
      isProductMarketClosed(e) {
        return e ? this._getSimConfig().closedProducts.includes(String(e)) : false;
      }
      enforceClosedProducts() {
        let e = this._getSimConfig().closedProducts, s = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [];
        e.forEach((o) => {
          s.forEach((l) => {
            let u = this.spotBooks[this._bookKey(l.id, o)];
            u && ([...u.bids, ...u.asks, ...u.pendingMarketOrders].forEach((d) => {
              u.cancelOrder(d.orderId, "MARKET_CLOSED");
            }), [...u.stopOrders].forEach((d) => {
              u.cancelStopOrder(d.orderId, "MARKET_CLOSED");
            }));
          });
          let a = this.futBooks[o];
          a && ([...a.bids, ...a.asks, ...a.pendingMarketOrders].forEach((l) => {
            a.cancelOrder(l.orderId, "MARKET_CLOSED");
          }), [...a.stopOrders].forEach((l) => {
            a.cancelStopOrder(l.orderId, "MARKET_CLOSED");
          }));
        }), this.playerOrders = this.playerOrders.filter((o) => o.remaining > 0), this.playerFutOrders = this.playerFutOrders.filter((o) => o.remaining > 0);
      }
      reopenProductMarkets(e = []) {
        if (!Array.isArray(e) || !e.length) return;
        let s = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], o = this._getActiveSpotProd(), a = this.game.currentFutureProductId || "wheat";
        e.forEach((l) => {
          let u = String(l || "");
          !u || this.isProductMarketClosed(u) || (s.forEach((d) => {
            this.spotBooks[this._bookKey(d.id, u)] && this._seedRealBookLiquidity(d.id, u, u === o, u === o ? 50 : 4);
          }), this.futBooks[u] && this._seedRealFutLiquidity(u, u === a, u === a ? 50 : 5));
        });
      }
      _rollHarvestSeedDrop() {
        let e = this._getSimConfig(), s = Math.max(0, e.seedDropProb0), o = Math.max(0, e.seedDropProb1), a = Math.max(0, e.seedDropProb2), l = s + o + a;
        if (l <= 0) return 0;
        let u = Math.random() * l;
        return u < s ? 0 : u < s + o ? 1 : 2;
      }
      _calcCropDeathProb(e, s = {}) {
        let o = this._getSimConfig(), a = Math.max(0, o.cropDeathBaseProb), l = Math.max(0, o.cropDeathStressBonus), u = Math.max(a, o.cropDeathMaxProb);
        if (a <= 0 && l <= 0) return 0;
        let d = a;
        (e?.soilWater ?? 50) < 15 && (d += l), (e?.pests ?? 0) > 60 && (d += l);
        let y = String(s?.name || "");
        return (y.includes("\u5E72\u65F1") || y.includes("\u66B4\u96E8")) && (d += l * 0.5), x(d, 0, Math.min(1, u));
      }
      _submitAgentSpotOrder(e, s, o, a) {
        if (!e || e.status !== "ACTIVE" || this.isProductMarketClosed(o)) return null;
        let l = this.spotBooks[this._bookKey(s, o)];
        if (!l) return null;
        let u = a.side === "sell" ? "sell" : "buy", d = String(a.type || "LIMIT").toUpperCase(), y = d === "MARKET" ? a.tif ? String(a.tif).toUpperCase() : "GTC" : String(a.tif || "GTC").toUpperCase(), f = Math.floor(Number(a.qty) || 0);
        if (f <= 0) return null;
        let g = this._getTransportRate(s), b = d === "LIMIT" && y === "POST_ONLY" ? t.spot.maker : t.spot.taker, P = 0;
        if (u === "sell") {
          let v = a.isDeliveryPrep ? 0 : this._getAgentDeliveryReservedSpot(e, o), m = Math.max(0, e.availInventory(o) - v);
          if (f = Math.min(f, m), f <= 0) return null;
          e.frozenInventory[o] = (e.frozenInventory[o] || 0) + f;
        } else {
          let v = a.isDeliveryPrep ? e.cash : Math.max(0, e.cash - this._getAgentDeliveryReservedCash(e));
          if (v <= 0) return null;
          if (d === "MARKET") if (y === "IOC") {
            let m = l.simulateOrder("buy", f, { type: "MARKET", tif: "IOC", ownerId: e.agentId });
            if (!m || m.filled <= 0) return null;
            f = Math.min(f, m.filled);
            let S = Math.ceil(m.cost * (1 + g + b));
            if (v < S) {
              let E = Math.max(0.05, m.avgPrice * (1 + g + b));
              if (f = Math.floor(v / E), f <= 0) return null;
              let D = l.simulateOrder("buy", f, { type: "MARKET", tif: "IOC", ownerId: e.agentId });
              if (!D || D.filled <= 0) return null;
              f = D.filled, P = Math.min(v, Math.ceil(D.cost * (1 + g + b)));
            } else P = S;
          } else {
            let m = l.simulateOrder("buy", f, { type: "MARKET", tif: "GTC", ownerId: e.agentId }), S = m && m.filled > 0 ? m.avgPrice : l.bestAsk() || l.lastTradePrice || 10;
            l.limitUp != null && (S = Math.min(l.limitUp, Math.max(S, l.bestAsk() || S)));
            let E = Math.max(0.05, S * (1 + g + b)), D = Math.floor(v / E);
            if (f = Math.min(f, D), f <= 0) return null;
            P = Math.min(v, Math.ceil(E * f));
          }
          else {
            let m = A(a.price);
            if (m <= 0 || !l.isPriceInLimits(T(m))) return null;
            let S = m * (1 + g + b), E = Math.floor(v / Math.max(0.01, S));
            if (f = Math.min(f, E), f <= 0) return null;
            P = Math.min(v, Math.ceil(m * f * (1 + g + b)));
          }
          if (P <= 0 || v < P) return null;
          e.cash -= P, e.frozenCash += P;
        }
        let C = l.submitOrder({ ...a, ownerId: e.agentId, agentId: e.agentId, marketId: s, productId: o, side: u, type: d, tif: y, qty: f, frozenCash: P, ts: this.simTimeMs, realTs: Date.now() });
        return !C.ok && C.filled === 0 && (u === "buy" && P > 0 ? (e.frozenCash = Math.max(0, e.frozenCash - P), e.cash += P) : u === "sell" && (e.frozenInventory[o] = Math.max(0, (e.frozenInventory[o] || 0) - f))), C;
      }
      _submitAgentFutOrder(e, s, o) {
        if (!e) return null;
        let a = o.positionAction === "close" ? "close" : "open";
        if (e.status !== "ACTIVE" && !(a === "close" && (o.isDeliveryLiquidation || o.isDeliveryUnwind)) || this.isProductMarketClosed(s)) return null;
        let l = this.futBooks[s];
        if (!l) return null;
        let u = o.side === "sell" ? "sell" : "buy", d = String(o.type || "LIMIT").toUpperCase(), y = d === "MARKET" ? o.tif ? String(o.tif).toUpperCase() : "GTC" : String(o.tif || "GTC").toUpperCase(), f = Math.floor(Number(o.qty) || 0);
        if (f <= 0) return null;
        let g = 0, b = 0, P = o.marginRate || 0.12, C = o.maintRate || Ne(P), v = this._getToday(), m = Math.max(1, R(v) - v);
        if (a === "close") {
          let E = e.futPositions[s];
          if (!E || E.qty <= 0) return null;
          let D = E.side === "long" ? "sell" : "buy";
          if (u !== D) return null;
          let $ = Math.max(0, E.qty - (E.lockedQty || 0));
          if (f = Math.min(f, $), f <= 0) return null;
          E.lockedQty = (E.lockedQty || 0) + f;
        } else {
          let E = e.futPositions[s];
          if (E && E.qty > 0 && (E.side === "long" && u === "sell" || E.side === "short" && u === "buy")) return this._submitAgentFutOrder(e, s, { ...o, positionAction: "close", qty: Math.min(f, E.qty) });
          let D = this.getContractDeliveryInfo(s);
          if (D.isDeliveryDay) return null;
          if (D.isPreDeliveryStrict) {
            if (u === "buy") {
              if (P < 1) return null;
            } else if (this.getAgentFreeSpotForShortOpen(e, s) < f) return null;
          }
          let $ = d === "LIMIT" && y === "POST_ONLY" ? t.futures.maker : t.futures.taker, z = d === "LIMIT" ? A(o.price) : u === "buy" ? l.bestAsk() || l.lastTradePrice : l.bestBid() || l.lastTradePrice;
          if (!z || z <= 0 || d === "LIMIT" && !l.isPriceInLimits(T(z))) return null;
          let L = Math.max(0, e.cash - this._getAgentDeliveryReservedCash(e)), B = z * (P + $), W = L * (o.isFullBudget ? 0.92 : e.riskAppetite), O = Math.floor(W / Math.max(0.01, B));
          if (f = Math.min(f, O), f < 1) return null;
          b = Math.ceil(z * f * P);
          let k = Math.ceil(z * f * $);
          if (g = Math.min(L, b + k), g <= 0 || L < g) return null;
          e.cash -= g, e.frozenCash += g;
        }
        let S = l.submitOrder({ ...o, ownerId: e.agentId, agentId: e.agentId, productId: s, side: u, type: d, tif: y, qty: f, positionAction: a, frozenCash: g, frozenMargin: b, marginRate: P, maintRate: C, deliveryDays: m, ts: this.simTimeMs, realTs: Date.now() });
        if (!S.ok && S.filled === 0) {
          if (a === "open" && g > 0) e.frozenCash = Math.max(0, e.frozenCash - g), e.cash += g;
          else if (a === "close") {
            let E = e.futPositions[s];
            E && (E.lockedQty = Math.max(0, (E.lockedQty || 0) - f));
          }
        }
        return S;
      }
      ensureBookDepth(e, s, o = null) {
        if (this.isProductMarketClosed(s)) return;
        let a = this.spotBooks[this._bookKey(e, s)];
        if (!a) return;
        let l = x(Number(o) || this.activeSpotLevels || 50, 1, r), u = a.lastTradePrice || 15, d = T(u), y = a.limitDownTicks != null ? a.limitDownTicks : Math.max(1, d - Math.max(120, l + 20)), f = a.limitUpTicks != null ? a.limitUpTicks : Math.max(d + 120, d + l + 20), g = Math.min(l, Math.max(1, d - y)), b = Math.min(l, Math.max(1, f - d));
        (a.countDistinctLevels("buy", l) < g || a.countDistinctLevels("sell", l) < b) && this._seedRealBookLiquidity(e, s, true, l);
      }
      ensureFutBookDepth(e, s = null) {
        if (this.isProductMarketClosed(e) || this.isFuturesOpenFrozen(e)) return;
        let o = this.futBooks[e];
        if (!o) return;
        let a = x(Number(s) || this.activeFutLevels || 50, 1, r), l = o.lastTradePrice || 15, u = T(l), d = o.limitDownTicks != null ? o.limitDownTicks : Math.max(1, u - Math.max(120, a + 20)), y = o.limitUpTicks != null ? o.limitUpTicks : Math.max(d + 1, u + Math.max(120, a + 20)), f = Math.min(a, Math.max(1, u - d)), g = Math.min(a, Math.max(1, y - u));
        (o.countDistinctLevels("buy", a) < f || o.countDistinctLevels("sell", a) < g) && this._seedRealFutLiquidity(e, true, a);
      }
      _getCrossMarketSpotQuotes(e) {
        let s = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], o = t.spot.taker, a = t.spot.maker, l = null, u = null, d = 0, y = 0;
        for (let g = 0; g < s.length; g++) {
          let b = s[g], P = this.spotBooks[this._bookKey(b.id, e)];
          if (!P) continue;
          let C = P.bestAsk(), v = P.bestBid(), m = P.lastTradePrice, S = b.transportCostRate || 0, E = m ?? (C != null && v != null ? (C + v) * 0.5 : C ?? v);
          if (E != null && E > 0) {
            let D = 1 + Math.log10(1 + (P.dayVolume || 0));
            d += E * D, y += D;
          }
          if (C != null && C > 0) {
            let D = C * (1 + S + o);
            (!l || D < l.effAsk) && (l = { market: b, book: P, ask: C, bid: v, last: m, effAsk: D, takerFee: S + o, makerFee: S + a });
          }
          if (v != null && v > 0) {
            let D = v * (1 - S - o);
            (!u || D > u.effBid) && (u = { market: b, book: P, bid: v, ask: C, last: m, effBid: D, takerFee: S + o, makerFee: S + a });
          }
        }
        let f = y > 0 ? d / y : null;
        return { cheapestBuy: l, richestSell: u, spotMid: f };
      }
      _farmerBuySeeds(e, s, o) {
        if (!e || e.status !== "ACTIVE" || o <= 0) return 0;
        let a = "seed_" + s;
        if (this.isProductMarketClosed(a)) return 0;
        let l = typeof CROPS_CONFIG < "u" ? CROPS_CONFIG[s] : null, u = Math.max(1, Number(l?.seedCost) || 15), d = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], y = 0, f = Math.floor(o);
        if (d.some((P) => !!this.spotBooks[this._bookKey(P.id, a)])) for (let P = 0; P < d.length && f > 0; P++) {
          let C = null, v = 1 / 0;
          for (let S = 0; S < d.length; S++) {
            let E = d[S], D = this.spotBooks[this._bookKey(E.id, a)];
            if (!D) continue;
            let $ = D.bestAsk();
            if ($ != null && $ > 0) {
              let z = $ * (1 + (E.transportCostRate || 0) + t.spot.taker);
              z < v && (v = z, C = { m: E, a1: $ });
            }
          }
          if (!C) break;
          let m = this._submitAgentSpotOrder(e, C.m.id, a, { side: "buy", type: "LIMIT", tif: "IOC", price: C.a1, qty: f });
          if (!m || m.filled <= 0) break;
          y += m.filled, f -= m.filled;
        }
        let b = Math.max(0, e.cash - this._getAgentDeliveryReservedCash(e));
        if (f > 0 && b >= u) {
          let P = Math.floor(b / u), C = Math.min(f, P);
          if (C > 0) {
            let v = C * u, m = this._collectToTreasury(e, v, "fee"), S = Math.floor(m / u);
            if (S > 0) {
              let E = e.inventory[a] || 0, D = e.avgCost[a] || u;
              e.inventory[a] = E + S, e.avgCost[a] = (E * D + S * u) / Math.max(1, e.inventory[a]), y += S, f -= S;
            }
          }
        }
        return e.seedPurchases = (e.seedPurchases || 0) + y, y;
      }
      _farmerPlantAndCare(e, s, o = true) {
        if (!e || e.status !== "ACTIVE" || !e.canPlant || !Array.isArray(e.plots) || !e.plots.length) return { bought: 0, planted: 0 };
        let a = e.specialtyCrops && e.specialtyCrops.length ? e.specialtyCrops : Object.keys(typeof CROPS_CONFIG < "u" ? CROPS_CONFIG : {});
        if (!a.length) return { bought: 0, planted: 0 };
        let l = e.plots.filter((f) => !f.crop), u = 0, d = 0;
        if (l.length > 0) {
          let f = [...a].sort((b, P) => {
            let C = CROPS_CONFIG?.[b], v = CROPS_CONFIG?.[P], m = C?.suitableSeasons?.includes(s) ? 1 : 0, S = v?.suitableSeasons?.includes(s) ? 1 : 0;
            if (m !== S) return S - m;
            let E = (this._getSpotRefPrice(b, e.homeMarket) || C?.basePrice || 10) * (C?.baseYield || 40) - (C?.seedCost || 15);
            return (this._getSpotRefPrice(P, e.homeMarket) || v?.basePrice || 10) * (v?.baseYield || 40) - (v?.seedCost || 15) - E;
          }), g = {};
          l.forEach((b, P) => {
            let C = f[P % Math.min(2, f.length)];
            g[C] = (g[C] || 0) + 1;
          }), Object.entries(g).forEach(([b, P]) => {
            let C = "seed_" + b, v = e.availInventory(C);
            if (v < P) {
              let m = P - v, S = this._farmerBuySeeds(e, b, m);
              if (S < m && o && e.loanBalance < e.initialCapital * 0.8 && this.macroMonetary) {
                let E = Math.max(1, CROPS_CONFIG?.[b]?.seedCost || 15), D = Math.min((m - S) * E, this.macroMonetary.treasuryCash * 0.015);
                D >= E && (this._disburseFromTreasury(e, D), e.loanBalance += D, S += this._farmerBuySeeds(e, b, m - S));
              }
              u += S;
            }
          });
          for (let b = 0; b < l.length; b++) {
            let P = l[b], C = null;
            for (let S = 0; S < f.length; S++) {
              let E = f[(b + S) % f.length];
              if (e.availInventory("seed_" + E) >= 1) {
                C = E;
                break;
              }
            }
            if (!C) continue;
            let v = "seed_" + C, m = e.avgCost[v] || CROPS_CONFIG?.[C]?.seedCost || 15;
            e.inventory[v] = Math.max(0, (e.inventory[v] || 0) - 1), P.crop = { cropId: C, growth: 0, stage: "seed", careScore: 80, harvestWaitDays: 0, seedCostPaid: m, careCostPaid: 0 }, d += 1, e.plantedTotal = (e.plantedTotal || 0) + 1;
          }
        }
        let y = /* @__PURE__ */ __name((f, g) => e.availInventory(f) >= 1 ? (e.inventory[f] = Math.max(0, (e.inventory[f] || 0) - 1), e.avgCost[f] || g) : Math.max(0, e.cash - this._getAgentDeliveryReservedCash(e)) >= g ? this._collectToTreasury(e, g, "storage") : 0, "y");
        for (let f = 0; f < e.plots.length; f++) {
          let g = e.plots[f];
          if (!g.crop) continue;
          let b = CROPS_CONFIG?.[g.crop.cropId];
          if (b) {
            if (g.soilWater < b.waterNeed) {
              let P = y("water_bucket", 6);
              P > 0 && (g.soilWater = Math.min(100, g.soilWater + 40), g.crop.careCostPaid += P);
            }
            if (g.soilFertility < b.fertilizerNeed) {
              let P = y("fertilizer_pack", 25);
              P > 0 && (g.soilFertility = Math.min(100, g.soilFertility + 35), g.crop.careCostPaid += P);
            }
            if (g.weeds > 25) {
              let P = y("weed_tool", 10);
              P > 0 && (g.weeds = 0, g.crop.careCostPaid += P);
            }
            if (g.pests > 15) {
              let P = y("pest_spray", 18);
              P > 0 && (g.pests = 0, g.crop.careCostPaid += P);
            }
          }
        }
        return { bought: u, planted: d };
      }
      _initializeFarmerPlots() {
        let e = typeof SEASONS < "u" && this.game.state?.time ? SEASONS[this.game.state.time.seasonIndex] : "\u6625";
        this.activeFarmers.forEach((s) => {
          if (!s || s.status !== "ACTIVE" || !s.canPlant || !Array.isArray(s.plots) || !s.plots.length) return;
          let o = s.specialtyCrops && s.specialtyCrops.length ? s.specialtyCrops : Object.keys(typeof CROPS_CONFIG < "u" ? CROPS_CONFIG : {});
          if (!o.length) return;
          let a = o.reduce((g, b) => g + Math.max(1, CROPS_CONFIG?.[b]?.seedCost || 15), 0) / o.length, l = Math.max(0, s.cash * 0.65), u = Math.floor(l / Math.max(1, a)), d = Math.min(Math.floor(s.plots.length * 0.75), u);
          if (d <= 0) {
            s.lastAction = `\u8D2D\u79CD0\u7C92 \xB7 \u8D44\u91D1\xA5${Math.round(s.cash)}`;
            return;
          }
          let y = {};
          for (let g = 0; g < d; g++) {
            let b = o[g % o.length];
            y[b] = (y[b] || 0) + 1;
          }
          Object.entries(y).forEach(([g, b]) => {
            this._farmerBuySeeds(s, g, b);
          });
          let f = 0;
          for (let g = 0; g < d; g++) {
            let b = o[g % o.length], P = "seed_" + b;
            if (s.availInventory(P) < 1) continue;
            let C = s.avgCost[P] || CROPS_CONFIG?.[b]?.seedCost || 15;
            s.inventory[P] = Math.max(0, (s.inventory[P] || 0) - 1);
            let m = f % 3 === 0 ? 84 + Math.floor(Math.random() * 11) : 22 + Math.floor(Math.random() * 44), S = m >= 100 ? "mature" : m > 60 ? "fruiting" : m > 25 ? "sprout" : "seed";
            s.plots[f].crop = { cropId: b, growth: m, stage: S, careScore: 80 + Math.floor(Math.random() * 12), harvestWaitDays: 0, seedCostPaid: C, careCostPaid: 0 }, s.plantedTotal = (s.plantedTotal || 0) + 1, f += 1;
          }
          s.lastAction = `\u8D2D\u79CD${s.seedPurchases || 0}\u7C92 \xB7 \u5728\u7530${f}/${s.plots.length}\u5757`;
        });
      }
      _seedRealBookLiquidity(e, s, o = false, a = null) {
        if (this.isProductMarketClosed(s)) return;
        let l = this.spotBooks[this._bookKey(e, s)];
        if (!l) return;
        let u = o ? x(Number(a) || this.activeSpotLevels || 50, 1, r) : 4, d = l.lastTradePrice || 15, y = T(d), f = l.limitDownTicks != null ? l.limitDownTicks : Math.max(1, y - Math.max(120, u + 20)), g = l.limitUpTicks != null ? l.limitUpTicks : Math.max(y + 120, y + u + 20), b = Math.max(1, y - f), P = Math.max(1, g - y), C = (this.agentsByMarket[e] || []).filter((k) => k.status === "ACTIVE");
        if (!C.length) return;
        let v = /* @__PURE__ */ new Set();
        for (let k = 0; k < l.bids.length; k++) l.bids[k].remaining > 0 && v.add(l.bids[k].priceTicks);
        let m = /* @__PURE__ */ new Set();
        for (let k = 0; k < l.asks.length; k++) l.asks[k].remaining > 0 && m.add(l.asks[k].priceTicks);
        let S = /* @__PURE__ */ __name((k) => k.type === "bank_desk" ? 0 : k.type === "market_maker" ? 1 : k.type === "merchant" ? 2 : k.type === "pension" ? 3 : k.type === "arbitrageur" ? 4 : k.type === "processor" ? 5 : 6, "S"), E = C.filter((k) => k.cash >= Math.max(1, d * 1.05)).sort((k, w) => S(k) - S(w)), D = C.filter((k) => k.availInventory(s) >= 1).sort((k, w) => S(k) - S(w)), $ = l.bestAsk() != null ? T(l.bestAsk()) : null, z = l.bestBid() != null ? T(l.bestBid()) : null, L = Math.min(o ? u : 2, b), B = Math.min(o ? u : 3, P), W = o ? u > 50 ? 1 : Math.max(1, Math.floor(b * 0.94 / Math.max(1, L))) : Math.max(1, Math.floor(b * 0.16 / Math.max(1, L))), O = o ? u > 50 ? 1 : Math.max(1, Math.floor(P * 0.94 / Math.max(1, B))) : Math.max(1, Math.floor(P * 0.16 / Math.max(1, B)));
        if (E.length && v.size < L) {
          let k = Math.floor(Math.random() * E.length), w = 0;
          for (let F = y - W; F >= f && v.size < L; F -= W) {
            if (w += 1, $ != null && F >= $ || v.has(F)) continue;
            let N = I(F), Y = w > 50, j = o ? Y ? 1 + Math.floor(Math.random() * 2) : Math.max(2, Math.min(18, Math.floor(4 + w * 0.25 + Math.random() * 6))) : 1, K = 1, J = o ? Y ? 0.08 : 0.14 : 0.04, Q = false;
            for (let X = 0; X < Math.min(E.length, 24); X++) {
              let Z = E[(k + X) % E.length], re = Math.floor(Z.cash * J / Math.max(0.05, N * 1.05)), ae = Math.min(j, re);
              if (ae < K) continue;
              let fe = l.pendingMarketOrders.some((de) => de.side === "sell" && de.remaining > 0) || l.hasOpp1Orders("sell"), H = this._submitAgentSpotOrder(Z, e, s, { side: "buy", type: "LIMIT", tif: fe ? "GTC" : "POST_ONLY", price: N, qty: ae });
              if (H && H.ok) {
                H.remaining > 0 && v.add(F), k = (k + X + 1) % E.length, Q = true;
                break;
              }
            }
            Q || (k = (k + 1) % E.length);
          }
        }
        if (D.length && m.size < B) {
          let k = Math.floor(Math.random() * D.length), w = 0;
          for (let F = y + O; F <= g && m.size < B; F += O) {
            if (w += 1, z != null && F <= z || m.has(F)) continue;
            let N = I(F), Y = w > 50, j = 1, K = false;
            for (let J = 0; J < Math.min(D.length, 24); J++) {
              let Q = D[(k + J) % D.length], X = Q.availInventory(s);
              if (X < j) continue;
              let Z = o ? Y ? Math.min(X, 1 + Math.floor(Math.random() * 2)) : Math.min(X, Math.max(4, Math.min(20, Math.floor(X * 0.06) + Math.floor(w * 0.25)))) : Math.min(X, Math.max(4, Math.floor(X * 0.25))), re = l.pendingMarketOrders.some((fe) => fe.side === "buy" && fe.remaining > 0) || l.hasOpp1Orders("buy"), ae = this._submitAgentSpotOrder(Q, e, s, { side: "sell", type: "LIMIT", tif: re ? "GTC" : "POST_ONLY", price: N, qty: Z });
              if (ae && ae.ok) {
                ae.remaining > 0 && m.add(F), k = (k + J + 1) % D.length, K = true;
                break;
              }
            }
            K || (k = (k + 1) % D.length);
          }
        }
      }
      _seedRealFutLiquidity(e, s = false, o = null) {
        if (this.isProductMarketClosed(e) || this.isFuturesOpenFrozen(e)) return;
        let a = this.futBooks[e];
        if (!a) return;
        let l = s ? x(Number(o) || this.activeFutLevels || 50, 1, r) : 5, d = a.lastTradePrice || 15, y = 1, f = 1, g = a.bestAsk() != null ? T(a.bestAsk()) : null, b = a.bestBid() != null ? T(a.bestBid()) : null, P = T(d), C = g != null ? Math.min(P, g - 1) : P, v = b != null ? Math.max(P, b + 1) : P, m = a.limitDownTicks != null ? a.limitDownTicks : Math.max(1, C - Math.max(120, l + 20)), S = a.limitUpTicks != null ? a.limitUpTicks : Math.max(m + 1, v + Math.max(120, l + 20)), E = Math.max(1, C - m), D = Math.max(1, S - v), $ = this.activeFutTraders.filter((H) => H && H.status === "ACTIVE" && H.cash >= 15);
        if (!$.length) return;
        let z = /* @__PURE__ */ new Set();
        for (let H = 0; H < a.bids.length; H++) a.bids[H].remaining > 0 && z.add(a.bids[H].priceTicks);
        let L = /* @__PURE__ */ new Set();
        for (let H = 0; H < a.asks.length; H++) a.asks[H].remaining > 0 && L.add(a.asks[H].priceTicks);
        let B = Math.min(s ? l : 3, E), W = Math.min(s ? l : 3, D), O = s ? l > 50 ? 1 : Math.max(1, Math.floor(E * 0.94 / Math.max(1, B))) : Math.max(1, Math.floor(E * 0.18 / Math.max(1, B))), k = s ? l > 50 ? 1 : Math.max(1, Math.floor(D * 0.94 / Math.max(1, W))) : Math.max(1, Math.floor(D * 0.18 / Math.max(1, W))), w = $.filter((H, de) => de % 2 === 0), F = $.filter((H, de) => de % 2 === 1), N = w.length ? w : $, Y = F.length ? F : $, j = this.isPreDeliveryStrict(e), K = Math.floor(Math.random() * N.length), J = a.pendingMarketOrders.some((H) => H.side === "sell" && H.remaining > 0), Q = a.asks.find((H) => (H.pegMode === "OPP_FAR" || H.pegMode === "OPP_1") && H.remaining > 0);
        if (J || Q) {
          let H = Q ? Q.priceTicks : Math.max(m, C - O);
          if (!Q && g != null && (H = Math.min(H, g - 1)), H = x(H, m, S), H >= 1) {
            let de = I(H), _e = Math.max(20, Math.round(60 * y)), Se = Math.min(N.length, 32);
            for (let me = 0; me < Se && !(!a.pendingMarketOrders.some((Me) => Me.side === "sell" && Me.remaining > 0) && !a.hasOpp1Orders("sell")); me++) {
              let le = N[(K + me) % N.length], ue = le.futPositions[e];
              if (ue && ue.side === "short") continue;
              let pe = le.leverageRange[0] + (le.leverageRange[1] - le.leverageRange[0]) * 0.5, we = j ? Math.max(1, pe) : pe;
              this._submitAgentFutOrder(le, e, { side: "buy", type: "LIMIT", tif: "GTC", price: de, qty: _e, positionAction: "open", marginRate: we, isFullBudget: j });
            }
            K = (K + 1) % N.length;
          }
        }
        let X = 0;
        for (let H = C - O; H >= m && z.size < B; H -= O) {
          if (X += 1, g != null && H >= g || z.has(H)) continue;
          let de = I(H), _e = X > 50, Se = s ? _e ? 2 + Math.floor(Math.random() * 4) : 18 + X * 2 + Math.floor(Math.random() * 20) : 6 + X * 2, me = Math.max(1, Math.round(Se * y));
          for (let le = 0; le < Math.min(N.length, 24); le++) {
            let ue = N[(K + le) % N.length], pe = ue.futPositions[e];
            if (pe && pe.side === "short") continue;
            let we = ue.leverageRange[0] + (ue.leverageRange[1] - ue.leverageRange[0]) * 0.5, Me = j ? Math.max(1, we) : we, Ie = a.pendingMarketOrders.some((Re) => Re.side === "sell" && Re.remaining > 0) || a.hasOpp1Orders("sell"), qe = this._submitAgentFutOrder(ue, e, { side: "buy", type: "LIMIT", tif: Ie ? "GTC" : "POST_ONLY", price: de, qty: me, positionAction: "open", marginRate: Me, isFullBudget: j });
            if (qe && qe.ok) {
              qe.remaining > 0 && z.add(H), K = (K + le + 1) % N.length;
              break;
            }
          }
        }
        let Z = Math.floor(Math.random() * Y.length), re = a.pendingMarketOrders.some((H) => H.side === "buy" && H.remaining > 0), ae = a.bids.find((H) => (H.pegMode === "OPP_FAR" || H.pegMode === "OPP_1") && H.remaining > 0);
        if (re || ae) {
          let H = ae ? ae.priceTicks : Math.min(S, v + k);
          if (!ae && b != null && (H = Math.max(H, b + 1)), H = x(H, m, S), H >= 1 && H <= S) {
            let de = I(H), _e = Math.max(20, Math.round(60 * f)), Se = Math.min(Y.length, 32);
            for (let me = 0; me < Se && !(!a.pendingMarketOrders.some((Me) => Me.side === "buy" && Me.remaining > 0) && !a.hasOpp1Orders("buy")); me++) {
              let le = Y[(Z + me) % Y.length], ue = le.futPositions[e];
              if (ue && ue.side === "long") continue;
              let pe = _e;
              if (j) {
                let Me = this.getAgentFreeSpotForShortOpen(le, e);
                if (Me < 1) continue;
                pe = Math.min(pe, Me);
              }
              let we = le.leverageRange[0] + (le.leverageRange[1] - le.leverageRange[0]) * 0.5;
              this._submitAgentFutOrder(le, e, { side: "sell", type: "LIMIT", tif: "GTC", price: de, qty: pe, positionAction: "open", marginRate: we });
            }
            Z = (Z + 1) % Y.length;
          }
        }
        let fe = 0;
        for (let H = v + k; H <= S && L.size < W; H += k) {
          if (fe += 1, b != null && H <= b || L.has(H)) continue;
          let de = I(H), _e = fe > 50, Se = s ? _e ? 2 + Math.floor(Math.random() * 4) : 18 + fe * 2 + Math.floor(Math.random() * 20) : 6 + fe * 2, me = Math.max(1, Math.round(Se * f));
          for (let le = 0; le < Math.min(Y.length, 24); le++) {
            let ue = Y[(Z + le) % Y.length], pe = ue.futPositions[e];
            if (pe && pe.side === "long") continue;
            let we = me;
            if (j) {
              let Re = this.getAgentFreeSpotForShortOpen(ue, e);
              if (Re < 1) continue;
              we = Math.min(we, Re);
            }
            let Me = ue.leverageRange[0] + (ue.leverageRange[1] - ue.leverageRange[0]) * 0.5, Ie = a.pendingMarketOrders.some((Re) => Re.side === "buy" && Re.remaining > 0) || a.hasOpp1Orders("buy"), qe = this._submitAgentFutOrder(ue, e, { side: "sell", type: "LIMIT", tif: Ie ? "GTC" : "POST_ONLY", price: de, qty: we, positionAction: "open", marginRate: Me });
            if (qe && qe.ok) {
              qe.remaining > 0 && L.add(H), Z = (Z + le + 1) % Y.length;
              break;
            }
          }
        }
      }
      tick(e, s = Date.now()) {
        this._currentRealTs = Number(s) || Date.now(), this.simTimeMs += e * 1e3, this._maybeSpawnRegionNews();
        let o = this._getActiveSpotProd(), a = this.game.currentFutureProductId || "wheat", l = this.game.getAllMarketProductIds(), u = this.game.getAllFuturesProductIds(), d = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [];
        if (this.simTimeMs - this._lastMerchantMs >= 650) {
          this._lastMerchantMs = this.simTimeMs, d.forEach((f) => this._maintainRealSpotQuotes(f.id, o)), this._maintainRealFutQuotes(a);
          for (let f = 0; f < 2 && l.length; f++) {
            let g = l[(this._bgSpotCursor + f) % l.length];
            if (g !== o) {
              let b = d[(this._bgSpotCursor + f) % d.length];
              b && this._maintainRealSpotQuotes(b.id, g);
            }
          }
          if (this._bgSpotCursor = (this._bgSpotCursor + 2) % Math.max(1, l.length), u.length) {
            let f = u[this._bgFutCursor % u.length];
            f !== a && this._maintainRealFutQuotes(f), this._bgFutCursor = (this._bgFutCursor + 1) % u.length;
          }
          this._runTradeParityAndStateReserve(o);
        }
        if (d.forEach((f) => {
          this._runAgentSpotRound(f.id, o, false), this._runAgentSpotRound(f.id, o, false);
        }), this._runAgentFutRound(a, false), this._runAgentFutRound(a, false), this._runAgentFutRound(a, false), this.runEveryTickDeliveryGuard(), this._unwindPreDeliveryLiquidations(), this._runArbitrageur(o, a), o !== a && this._runArbitrageur(a, a), u.length) {
          let f = u[this._bgFutCursor % u.length];
          f !== a && this._runArbitrageur(f, f);
        }
        Object.values(this.spotBooks).forEach((f) => {
          (f.pendingMarketOrders && f.pendingMarketOrders.length > 0 || f.hasOpp1Orders()) && f.sweepPendingMarketOrders();
        }), Object.entries(this.futBooks).forEach(([f, g]) => {
          let b = g.pendingMarketOrders && g.pendingMarketOrders.length > 0, P = g.hasOpp1Orders();
          if (b || P) {
            let C = (g.pendingMarketOrders || []).some((m) => m.isLiquidation && m.side === "buy" && m.remaining > 0) || g.bids.some((m) => (m.pegMode === "OPP_FAR" || m.pegMode === "OPP_1") && m.isLiquidation && m.remaining > 0), v = (g.pendingMarketOrders || []).some((m) => m.isLiquidation && m.side === "sell" && m.remaining > 0) || g.asks.some((m) => (m.pegMode === "OPP_FAR" || m.pegMode === "OPP_1") && m.isLiquidation && m.remaining > 0);
            !this.isFuturesOpenFrozen(f) && (C && g.asks.length === 0 || v && g.bids.length === 0) && this._seedRealFutLiquidity(f, true, Math.max(20, this.activeFutLevels || 50)), g.sweepPendingMarketOrders();
          }
        }), this._updateAllMarkPrices(), this.simTimeMs - this._lastRiskMs >= 350 && (this._lastRiskMs = this.simTimeMs, this._checkAgentLiquidationsAndBankruptcy());
        let y = this.futBooks[a];
        y && !this.isFuturesOpenFrozen(a) && (y.countDistinctLevels("buy", 25) < 24 || y.countDistinctLevels("sell", 25) < 24) && (this._seedRealFutLiquidity(a, true, Math.max(50, this.activeFutLevels || 50)), this._updateAllMarkPrices()), this.runEveryTickDeliveryGuard(), this._unwindPreDeliveryLiquidations(), this._syncAllPricesToGame();
      }
      _maintainRealSpotQuotes(e, s) {
        let o = this.spotBooks[this._bookKey(e, s)];
        if (!o) return;
        let a = o.lastTradePrice || 15, l = this._getActiveSpotProd(), u = s === l || s === (this.game.currentFutureProductId || "wheat"), d = u ? x(this.activeSpotLevels || 50, 1, r) : 4, y = Math.max(d + 80, Math.round(a * 0.12 * _)), f = this.agentsByMarket[e] || [], g = Math.min(8, f.length);
        for (let P = 0; P < g; P++) {
          let C = f[Math.floor(Math.random() * f.length)];
          !C || C.status !== "ACTIVE" || o.cancelByOwner(C.agentId, null, (v) => this.simTimeMs - v.ts > (v.isArb ? 25e3 : 5e4) || Math.abs(v.priceTicks - T(a)) > y, "QUOTE_REFRESH");
        }
        let b = u ? Math.min(d, Math.max(32, Math.floor(d * 0.72))) : 4;
        (o.countDistinctLevels("buy", d) < b || o.countDistinctLevels("sell", d) < b) && this._seedRealBookLiquidity(e, s, u, d);
      }
      _maintainRealFutQuotes(e) {
        if (this.isFuturesOpenFrozen(e)) {
          this._enforcePreDeliveryOpenRules(e);
          return;
        }
        this.isPreDeliveryStrict(e) && this._enforcePreDeliveryOpenRules(e);
        let s = this.futBooks[e];
        if (!s) return;
        let o = s.lastTradePrice || 15, a = T(o), l = e === (this.game.currentFutureProductId || "wheat"), u = l ? x(this.activeFutLevels || 50, 1, r) : 4, d = Math.max(u + 80, Math.round(o * 0.12 * _)), y = this.activeFutTraders, f = Math.min(l ? 24 : 12, y.length);
        for (let b = 0; b < f; b++) {
          let P = y[Math.floor(Math.random() * y.length)];
          !P || P.status !== "ACTIVE" || s.cancelByOwner(P.agentId, null, (C) => this.simTimeMs - C.ts > (C.isArb ? 2e4 : 45e3) || Math.abs(C.priceTicks - a) > d, "QUOTE_REFRESH");
        }
        let g = l ? Math.min(u, Math.max(32, Math.floor(u * 0.72))) : 4;
        (s.countDistinctLevels("buy", u) < g || s.countDistinctLevels("sell", u) < g) && this._seedRealFutLiquidity(e, l, u);
      }
      _runAgentSpotRound(e, s, o = false) {
        if (this.isProductMarketClosed(s)) return;
        let a = this.spotBooks[this._bookKey(e, s)], l = this.agentsByMarket[e];
        if (!a || !l || !l.length) return;
        let u = l[Math.floor(Math.random() * l.length)];
        if (!u || u.status !== "ACTIVE" || !o && this.simTimeMs < u.nextDecisionAt) return;
        u.nextDecisionAt = this.simTimeMs + u.reactionMs * (0.55 + Math.random() * 0.9);
        let d = this._bookKey(e, s), y = a.lastTradePrice || 15, f = this.regionEvents[e], g = f ? f.bias : 0, b = ((this.emaShort[d] || y) - (this.emaLong[d] || y)) / Math.max(0.01, this.emaLong[d] || y), P = 0.5 + g * 3 + x(b * 8, -0.22, 0.22);
        if (u.type === "farmer" && !this.game.isSupplyItem?.(s)) P = 0.22;
        else if (u.type === "processor") P = u.availInventory(s) < 35 ? 0.9 : 0.62;
        else if (u.type === "market_maker") {
          let m = u.availInventory(s);
          P = x(0.5 + (80 - m) * 4e-3, 0.2, 0.8);
        } else if (u.type === "hft") {
          let m = a.imbalance(5);
          P = x(0.5 + (m - 0.5) * 0.65, 0.2, 0.8);
        } else if (u.type === "cta") P = x(0.5 + b * 12, 0.12, 0.88);
        else if (u.type === "hedge_fund") {
          let m = u.perceivedYield || 1;
          P = x(0.5 + (1 - m) * 0.9 + g * 3.5, 0.15, 0.85);
        } else if (u.type === "pension") {
          let m = this._getProdBaseCost(s);
          P = y < m * 1.15 ? 0.78 : y > m * 1.45 ? 0.3 : 0.52;
        } else u.type === "bank_desk" && (P = x(0.5 - b * 4, 0.3, 0.7));
        let C = Math.random() < x(P, 0.12, 0.88) ? "buy" : "sell", v = u.type === "bank_desk" ? 18 + Math.floor(Math.random() * 48) : u.type === "hft" ? 6 + Math.floor(Math.random() * 18) : Math.max(5, Math.floor(12 + Math.random() * 44));
        if (u.type === "market_maker" || u.type === "bank_desk" || u.type === "pension") {
          let m = a.bestBid() || y, S = a.bestAsk() || y, E = u.type === "market_maker" ? x((u.availInventory(s) - 80) * 5e-4, -0.02, 0.02) : 0, D = C === "buy" ? m * (1 - E) - 0.01 : S * (1 - E) + 0.01, $ = x(A(D), a.limitDown || 0.05, a.limitUp || 999999);
          this._submitAgentSpotOrder(u, e, s, { side: C, type: "LIMIT", tif: "POST_ONLY", price: $, qty: v });
        } else if (Math.random() < 0.42 || o || u.type === "processor" && u.availInventory(s) < 25) this._submitAgentSpotOrder(u, e, s, { side: C, type: "MARKET", tif: "IOC", qty: v });
        else {
          let m = a.bestBid() || y, S = a.bestAsk() || y, E = x(A(C === "buy" ? m + (Math.random() - 0.35) * 8e-3 * y : S - (Math.random() - 0.35) * 8e-3 * y), a.limitDown || 0.05, a.limitUp || 999999);
          this._submitAgentSpotOrder(u, e, s, { side: C, type: "LIMIT", tif: "GTC", price: E, qty: v });
        }
      }
      _runAgentFutRound(e, s = false) {
        if (this.isProductMarketClosed(e)) return;
        let o = this.futBooks[e], a = this.activeFutTraders;
        if (!o || !a.length) return;
        let l = a[Math.floor(Math.random() * a.length)];
        if (!l || l.status !== "ACTIVE") return;
        if (this.isFuturesOpenFrozen(e)) {
          let Q = l.futPositions?.[e];
          if (!Q || Q.qty <= 0 || Q.liquidating) return;
          let X = Math.max(0, Q.qty - (Q.lockedQty || 0));
          if (X <= 0) return;
          let Z = Q.side === "long" ? "sell" : "buy", re = o.lastTradePrice || Q.entryPrice, ae = Z === "buy" ? o.bestAsk() : o.bestBid();
          ae != null && ((Z === "buy" ? ae <= re * 1.03 : ae >= re * 0.97) || Math.random() < 0.25) && this._submitAgentFutOrder(l, e, { side: Z, type: "LIMIT", tif: "IOC", price: ae, qty: Math.min(X, 80), positionAction: "close" });
          return;
        }
        let u = this.isPreDeliveryStrict(e), d = "FUT|" + e, y = o.lastTradePrice || 15, f = o.bestBid(), g = o.bestAsk();
        if (!s && this.simTimeMs < l.nextDecisionAt) return;
        l.nextDecisionAt = this.simTimeMs + l.reactionMs * (0.5 + Math.random() * 0.85);
        let b = this.futuresState[e]?.dynamicMarginRate || 0.1, P = l.leverageRange[0] + Math.random() * (l.leverageRange[1] - l.leverageRange[0]), C = Math.max(b, P), v = t.futures.maker, m = t.futures.taker, S = t.spot.maker, E = t.spot.taker, D = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], $ = [];
        for (let Q = 0; Q < D.length; Q++) {
          let X = D[Q], Z = this.spotBooks[this._bookKey(X.id, e)];
          if (!Z) continue;
          let re = Z.bestAsk(), ae = Z.bestBid(), fe = Z.lastTradePrice, H = X.transportCostRate || 0, de = re != null && re > 0 ? re * (1 + H + E) : 1 / 0, _e = re ?? fe ?? ae, Se = f ?? g ?? y;
          if (_e == null || Se == null || !(_e < Se)) continue;
          let me = f != null && de < f * (1 - m), le;
          if (me) le = x(A(re), Z.limitDown || 0.05, Z.limitUp || 999999);
          else {
            let Ie = ae ?? A(_e - 0.01);
            re != null && Ie + 0.01 < re ? Ie = A(Ie + 0.01) : re != null && Ie >= re && (Ie = A(re - 0.01)), le = x(A(Ie), Z.limitDown || 0.05, Z.limitUp || 999999);
          }
          let ue = x(A(me ? f : g ?? (f != null ? f + 0.01 : y + 0.01)), o.limitDown || 0.05, o.limitUp || 999999), pe = me ? H + E : H + S, Me = ue * (1 - (me ? m : v)) - le * (1 + pe);
          Me > 0 && le < ue && $.push({ market: X, book: Z, spotBuyPx: le, futShortPx: ue, spotFee: pe, crossing: me, netSpread: Me });
        }
        if ($.length > 0) {
          $.sort((re, ae) => ae.netSpread - re.netSpread);
          let Q = $[0], X = Q.spotBuyPx * (1 + Q.spotFee) + Math.max(Q.spotBuyPx, Q.futShortPx) * (C + m), Z = Math.min(160, Math.floor(l.cash * 0.25 / Math.max(0.1, X)));
          if (Z >= 2) {
            let re = this._submitAgentSpotOrder(l, Q.market.id, e, { side: "buy", type: "LIMIT", tif: "GTC", price: Q.spotBuyPx, qty: Z, isArb: true });
            if (re && (re.ok || re.filled > 0)) {
              let ae = u ? Math.min(Z, this.getAgentFreeSpotForShortOpen(l, e)) : Z;
              if (ae >= 1) {
                this._submitAgentFutOrder(l, e, { side: "sell", type: "LIMIT", tif: f != null && f >= Q.futShortPx ? "IOC" : "GTC", price: Q.futShortPx, qty: ae, positionAction: "open", marginRate: C, isArb: true }), l.lastAction = `\u73B0\u8D27\u5957\u5229 \u4E70${Q.market.shortName || Q.market.id}@\xA5${Q.spotBuyPx.toFixed(2)}+\u7A7A\u671F${ae}@\xA5${Q.futShortPx.toFixed(2)}`;
                return;
              }
            }
          }
        }
        let z = ((this.emaShort[d] || y) - (this.emaLong[d] || y)) / Math.max(0.01, this.emaLong[d] || y);
        if (this.macroEnv?.macroNews?.length && (l.type === "fund" || l.type === "retail" || l.type === "hedge_fund" || l.type === "cta")) {
          let Q = this.macroEnv.macroNews;
          for (let X = Q.length - 1; X >= 0; X--) {
            let Z = Q[X];
            if (Z.newsId <= (l.lastSeenNewsId || 0)) break;
            if (this.simTimeMs - Z.publishedTick >= (l.newsDelayTicks || 800)) {
              let re = this._macroPrng ? this._macroPrng.nextGaussian(0, l.estimationNoiseStd || 0.04) : 0;
              l.perceivedYield = x(Z.trueYieldEstimate + re, 0.65, 1.35), l.lastSeenNewsId = Z.newsId;
              break;
            }
          }
        }
        l.sentiment = x((l.sentiment || 0) * 0.9 + x(z * 12, -0.45, 0.45), -1, 1);
        let L = 0, B = l.specSubtype || "trend", W = l.specParams?.fomoThreshold || 0.025, O = (l.type === "fund" || l.type === "retail") && B !== "trend" && Math.abs(z) > W && Math.abs(l.sentiment) > 0.45 && Math.random() < (l.specParams?.herdSusceptibility || 0.25), k = this._getProdBaseCost(e);
        if (l.type === "market_maker") {
          let Q = l.futPositions[e], X = Q ? Q.side === "long" ? Q.qty : -Q.qty : 0;
          L = x(-X / 900, -0.24, 0.24);
        } else if (l.type === "hft") {
          let Q = o.imbalance(5);
          L = x((Q - 0.5) * 0.45 - z * 4, -0.25, 0.25);
        } else if (l.type === "cta") L = x(z * 14, -0.26, 0.26);
        else if (l.type === "hedge_fund") {
          let Q = this.macroEnv?.stockToUseDays || 60, X = l.perceivedYield || 1, Z = k * 1.25 * Math.pow(1 / Math.max(0.6, X), 0.42) * x(1.14 - (Q - 60) * 12e-4, 0.92, 1.1);
          L = x((Z - y) / Math.max(0.1, Z) * 4, -0.26, 0.26);
        } else if (l.type === "processor") L = y < k * 1.25 ? 0.2 : -0.04;
        else if (l.type === "pension") L = y < k * 1.18 ? 0.22 : y > k * 1.5 ? -0.14 : 0.04;
        else if (l.type === "bank_desk") L = -x(z * 6, -0.24, 0.24);
        else if (O) L = l.sentiment > 0 ? 0.2 : -0.2;
        else if (B === "fundamental") {
          let Q = this.macroEnv?.stockToUseDays || 60, X = l.perceivedYield || 1, Z = k * 1.25 * Math.pow(1 / Math.max(0.6, X), 0.35) * x(1.12 - (Q - 60) * 1e-3, 0.94, 1.08);
          L = x((Z - y) / Math.max(0.1, Z) * 4, -0.22, 0.22);
        } else B === "mean_reversion" ? L = -x(z * 11, -0.22, 0.22) : B === "noise" ? L = (Math.random() - 0.5) * 0.24 : L = x(z * 10, -0.22, 0.22);
        let w = 0.5 + L, F = Math.random() < x(w, 0.04, 0.96) ? "buy" : "sell", N = l.futPositions[e], Y = N && N.qty >= 5 && (N.side === "long" && F === "sell" && Math.random() < 0.6 || N.side === "short" && F === "buy" && Math.random() < 0.6), j = !Y && this.isPreDeliveryStrict(e), K = j && F === "buy" ? Math.max(1, C) : C, J = Y ? Math.min(N.qty, 15 + Math.floor(Math.random() * 45)) : 15 + Math.floor(Math.random() * 55);
        if (j && F === "sell") {
          let Q = this.getAgentFreeSpotForShortOpen(l, e);
          if (Q < 1) return;
          J = Math.min(J, Q);
        }
        if (Math.random() < 0.44 || s) {
          let Q = F === "buy" ? A(Math.max(y * 1.015, (o.bestAsk() || y) * 1.01)) : Math.max(0.05, A(Math.min(y * 0.985, (o.bestBid() || y) * 0.99)));
          this._submitAgentFutOrder(l, e, { side: F, type: "LIMIT", tif: "IOC", price: x(Q, o.limitDown || 0.05, o.limitUp || 999999), qty: J, positionAction: Y ? "close" : "open", marginRate: K, isFullBudget: j && F === "buy" });
        } else {
          let Q = F === "buy" ? o.bestBid() || y : o.bestAsk() || y, X = x(A(Q + (Math.random() - 0.5) * 8e-3 * y), o.limitDown || 0.05, o.limitUp || 999999);
          this._submitAgentFutOrder(l, e, { side: F, type: "LIMIT", tif: "GTC", price: X, qty: J, positionAction: Y ? "close" : "open", marginRate: K, isFullBudget: j && F === "buy" });
        }
      }
      _runArbitrageur(e, s) {
        let o = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [];
        if (!o.length) return;
        let a = this.isProductMarketClosed(s), l = this.getContractDeliveryInfo(s), u = l.isDeliveryDay, d = l.isPreDeliveryStrict, y = this.isProductMarketClosed(e);
        if (a || u) {
          if (!y && e !== s) {
            let L = null, B = null, W = 1 / 0, O = -1 / 0;
            if (o.forEach((k) => {
              let w = this.spotBooks[this._bookKey(k.id, e)];
              if (!w) return;
              let F = w.bestAsk(), N = w.bestBid(), Y = k.transportCostRate || 0;
              F != null && F * (1 + Y) < W && (W = F * (1 + Y), L = k), N != null && N * (1 - Y) > O && (O = N * (1 - Y), B = k);
            }), L && B && L.id !== B.id && O - W > W * 0.025) {
              let k = this.activeArbitrageurs.concat(this.activeFunds).filter((w) => w.availInventory(e) >= 10);
              if (k.length) {
                let w = k[Math.floor(Math.random() * k.length)], F = Math.min(w.availInventory(e), 35);
                this._submitAgentSpotOrder(w, B.id, e, { side: "sell", type: "MARKET", tif: "IOC", qty: F, isArb: true }), this._submitAgentSpotOrder(w, L.id, e, { side: "buy", type: "MARKET", tif: "IOC", qty: F, isArb: true });
              }
            }
          }
          return;
        }
        let f = this.futBooks[s];
        if (!f) return;
        let g = f.bestBid(), b = f.bestAsk(), P = f.lastTradePrice || 15, C = t.futures.maker, v = t.futures.taker, m = null, S = null, E = 1 / 0, D = -1 / 0, $ = null, z = [];
        if (o.forEach((L) => {
          let B = this.spotBooks[this._bookKey(L.id, s)];
          if (!B) return;
          let W = B.bestAsk(), O = B.bestBid(), k = B.lastTradePrice || 15, w = (L.transportCostRate || 0) + t.spot.taker, F = (L.transportCostRate || 0) + t.spot.maker;
          W != null && W * (1 + w) < E && (E = W * (1 + w), $ = W, m = L), O != null && O * (1 - w) > D && (D = O * (1 - w), S = L);
          let N = W ?? k ?? O, Y = b ?? g ?? P;
          if (N != null && Y != null && N < Y) {
            let j = O ?? A(N - 0.01);
            W != null && j + 0.01 < W ? j = A(j + 0.01) : W != null && j >= W && (j = A(W - 0.01));
            let K = x(j, B.limitDown || 0.05, B.limitUp || 999999), J = b ?? (g != null ? A(g + 0.01) : A(P + 0.01)), Q = x(J, f.limitDown || 0.05, f.limitUp || 999999), X = Q * (1 - C) - K * (1 + F);
            X > 0 && K < Q && z.push({ market: L, book: B, spotBuyPx: K, futShortPx: Q, spotFee: F, netSpread: X });
          }
        }), z.length) {
          z.sort((k, w) => w.netSpread - k.netSpread);
          let L = z[0], B = this.activeArbitrageurs.length ? this.activeArbitrageurs : this.activeFunds.length ? this.activeFunds : this.activeMerchants, W = [], O = Math.floor(Math.random() * Math.max(1, B.length));
          for (let k = 0; k < B.length && W.length < 5; k++) {
            let w = B[(O + k) % B.length];
            if (!w || w.status !== "ACTIVE" || w.cash < 40) continue;
            let F = w.futPositions[s];
            if (F && F.side === "long" && F.qty > 0) continue;
            let N = 0;
            for (let Y = 0; Y < L.book.bids.length; Y++) {
              let j = L.book.bids[Y];
              j.ownerId === w.agentId && j.isArb && j.remaining > 0 && (N += 1);
            }
            N >= 2 || W.push(w);
          }
          if (W.forEach((k, w) => {
            let F = x(A(L.spotBuyPx - w * 0.01), L.book.limitDown || 0.05, L.book.limitUp || 999999), N = x(A(L.futShortPx + w * 0.01), f.limitDown || 0.05, f.limitUp || 999999);
            if (!(N * (1 - C) > F * (1 + L.spotFee))) return;
            let Y = 0.18, j = F * (1 + L.spotFee) + N * (Y + C), K = Math.min(180, Math.floor(k.cash * 0.3 / Math.max(0.1, j)));
            if (K < 2) return;
            let J = this._submitAgentSpotOrder(k, L.market.id, s, { side: "buy", type: "LIMIT", tif: "GTC", price: F, qty: K, isArb: true });
            if (J && (J.ok || J.filled > 0)) {
              let Q = d ? Math.min(K, this.getAgentFreeSpotForShortOpen(k, s)) : K;
              if (Q < 2) return;
              let X = this._submitAgentFutOrder(k, s, { side: "sell", type: "LIMIT", tif: "GTC", price: N, qty: Q, positionAction: "open", marginRate: Y, isArb: true, isFullBudget: true });
              X && (X.ok || X.filled > 0) && (k.lastAction = `\u6302\u5355\u5957\u5229 \u4E70${L.market.shortName || L.market.id}@\xA5${F.toFixed(2)}+\u7A7A\u671F@\xA5${N.toFixed(2)} (\u5DEE\xA5${(N - F).toFixed(2)})`);
            }
          }), L.netSpread > L.spotBuyPx * 5e-3) {
            let k = this.agents.filter((F) => F && F.status === "ACTIVE" && F.type !== "arbitrageur" && F.cash >= 40), w = Math.floor(Math.random() * Math.max(1, k.length));
            for (let F = 0; F < Math.min(4, k.length); F++) {
              let N = k[(w + F) % k.length], Y = N.futPositions[s];
              if (Y && Y.side === "long" && Y.qty > 0) continue;
              let j = x(A(L.spotBuyPx), L.book.limitDown || 0.05, L.book.limitUp || 999999), K = x(A(L.futShortPx), f.limitDown || 0.05, f.limitUp || 999999);
              if (!(K * (1 - C) > j * (1 + L.spotFee))) continue;
              let J = 0.18, Q = j * (1 + L.spotFee) + K * (J + C), X = Math.min(150, Math.floor(N.cash * 0.22 / Math.max(0.1, Q)));
              if (X < 2) continue;
              let Z = this._submitAgentSpotOrder(N, L.market.id, s, { side: "buy", type: "LIMIT", tif: "GTC", price: j, qty: X, isCrossArb: true });
              if (Z && (Z.ok || Z.filled > 0)) {
                let re = d ? Math.min(X, this.getAgentFreeSpotForShortOpen(N, s)) : X;
                if (re < 2) continue;
                this._submitAgentFutOrder(N, s, { side: "sell", type: "LIMIT", tif: "GTC", price: K, qty: re, positionAction: "open", marginRate: J, isCrossArb: true, isFullBudget: true }), N.lastAction = `\u8054\u52A8\u5957\u5229 \u4E70${L.market.shortName || L.market.id}@\xA5${j.toFixed(2)}+\u7A7A\u671F@\xA5${K.toFixed(2)}`;
              }
            }
          }
        }
        if (m && g != null && g * (1 - v) > E * 1.004) {
          let L = this.agents.filter((O) => O && O.status === "ACTIVE" && O.cash >= 30), B = Math.min(4, L.length), W = Math.max(0.05, A(E * 1.003));
          for (let O = 0; O < B; O++) {
            let k = L[Math.floor(Math.random() * L.length)];
            if (!k || k.status !== "ACTIVE" || k.cash < 30) continue;
            let w = Math.min(200, Math.floor(k.cash * 0.25 / Math.max(1, $ * 1.3)));
            if (w >= 2) {
              let F = this._submitAgentSpotOrder(k, m.id, s, { side: "buy", type: "MARKET", tif: "IOC", qty: w, isArb: true });
              if (F && F.filled >= 2) {
                let N = d ? Math.min(F.filled, this.getAgentFreeSpotForShortOpen(k, s)) : F.filled;
                if (N < 2) continue;
                this._submitAgentFutOrder(k, s, { side: "sell", type: "LIMIT", tif: "IOC", price: W, qty: N, positionAction: "open", marginRate: 0.18, isArb: true }), k.lastAction = `\u6B63\u5411\u5403\u5355\u5957\u5229 \u4E70${m.shortName || m.id}${F.filled}+\u9650\u7A7A\u671F\u8D27>=\xA5${W.toFixed(2)}`;
              }
            }
          }
        }
        if (e !== s && m && S && m.id !== S.id && D - E > E * 0.025) {
          let L = this.activeArbitrageurs.concat(this.activeFunds).filter((B) => B.availInventory(e) >= 10);
          if (L.length) {
            let B = L[Math.floor(Math.random() * L.length)], W = Math.min(B.availInventory(e), 35);
            this._submitAgentSpotOrder(B, S.id, e, { side: "sell", type: "MARKET", tif: "IOC", qty: W, isArb: true }), this._submitAgentSpotOrder(B, m.id, e, { side: "buy", type: "MARKET", tif: "IOC", qty: W, isArb: true }), B.lastAction = `\u8DE8\u5E02\u73B0\u8D27\u642C\u7816 ${m.shortName || m.id}\u2194${S.shortName || S.id}`;
          }
        }
      }
      _runPreDeliveryConvergence(e) {
        if (this.isProductMarketClosed(e)) return;
        let s = this._getToday(), o = this.futBooks[e];
        if (!o) return;
        let a = this.activeFutTraders, l = Math.min(8, a.length), u = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [];
        for (let d = 0; d < l; d++) {
          let y = a[Math.floor(Math.random() * a.length)];
          if (!y || y.status !== "ACTIVE") continue;
          let f = y.futPositions[e];
          if (!f || f.qty <= 0 || (f.deliveryDay || s + 5) - s > 2) continue;
          let b = o.lastTradePrice || 15;
          if (f.side === "short") {
            let P = f.qty - y.availInventory(e);
            if (P > 0) {
              let C = null, v = 1 / 0;
              u.forEach((m) => {
                let E = this.spotBooks[this._bookKey(m.id, e)]?.bestAsk();
                E != null && E < v && (v = E, C = m);
              }), C && y.cash > v * Math.min(P, 50) && v <= b * 1.01 ? (this._submitAgentSpotOrder(y, C.id, e, { side: "buy", type: "MARKET", tif: "IOC", qty: Math.min(P, 80) }), y.lastAction = `\u4E34\u671F\u5907\u8D27\u4EA4\u5272 ${e}`) : (this._submitAgentFutOrder(y, e, { side: "buy", type: "LIMIT", tif: "IOC", price: A(b * 1.06), qty: f.qty, positionAction: "close" }), y.lastAction = `\u4E34\u671F\u5E73\u7A7A\u907F\u8FDD\u7EA6 ${e}`);
            }
          } else {
            let P = Math.max(0, Math.round(f.entryPrice * f.qty - f.margin));
            y.cash < P && (this._submitAgentFutOrder(y, e, { side: "sell", type: "LIMIT", tif: "IOC", price: Math.max(0.05, A(b * 0.94)), qty: f.qty, positionAction: "close" }), y.lastAction = `\u4E34\u671F\u5C3E\u6B3E\u4E0D\u8DB3\u5E73\u591A ${e}`);
          }
        }
      }
      _onSpotTrade(e) {
        let [s, o] = e.key.split("|");
        e.makerName = this.getParticipantName(e.makerOwnerId), e.takerName = this.getParticipantName(e.takerOwnerId), e.makerRole = this.getParticipantRoleLabel(e.makerOwnerId), e.takerRole = this.getParticipantRoleLabel(e.takerOwnerId), e.matchType = e.matchType || "CLOB", this.emaShort[e.key] = this.emaShort[e.key] == null ? e.price : this.emaShort[e.key] * 0.8 + e.price * 0.2, this.emaLong[e.key] = this.emaLong[e.key] == null ? e.price : this.emaLong[e.key] * 0.96 + e.price * 0.04;
        let a = this._getTransportRate(s), l = /* @__PURE__ */ __name((u, d, y, f) => {
          if (h(u)) return;
          let g = e.price * e.qty;
          if (u === "STATE_RESERVE") {
            if (this.macroMonetary && this.macroEnv) {
              let v = Math.round(g);
              f ? (this.macroMonetary.reserveCash = Math.max(0, this.macroMonetary.reserveCash - v), this.macroEnv.stateReserveStock[o] = (this.macroEnv.stateReserveStock[o] || 0) + e.qty) : (this.macroMonetary.reserveCash += v, this.macroEnv.stateReserveStock[o] = Math.max(0, (this.macroEnv.stateReserveStock[o] || 0) - e.qty));
            }
            return;
          }
          if (u === "EXTERNAL_TRADE") {
            if (this.macroMonetary) {
              let v = Math.round(g);
              f ? this.macroMonetary.treasuryCash = Math.max(0, this.macroMonetary.treasuryCash - v) : this.macroMonetary.treasuryCash += v;
            }
            return;
          }
          let b = this.agentMap.get(u);
          if (!b) return;
          let P = d ? t.spot.maker : t.spot.taker, C = Math.round(g * (P + a));
          if (C > 0 && this.macroMonetary && (this.macroMonetary.treasuryCash += C, this.macroMonetary.totalFeesCollected += C), b.tradeCount += 1, f) {
            let v = Math.round(g) + C;
            if (y && y.frozenCash > 0) {
              let E = Math.max(1, y.remaining + e.qty), D = y.remaining <= 0 ? y.frozenCash : Math.min(y.frozenCash, Math.round(y.frozenCash * (e.qty / E)));
              y.frozenCash = Math.max(0, y.frozenCash - D), b.frozenCash = Math.max(0, b.frozenCash - D);
              let $ = D - v;
              $ >= 0 ? b.cash += $ : b.cash = Math.max(0, b.cash + $);
            } else b.cash = Math.max(0, b.cash - v);
            let m = b.inventory[o] || 0, S = b.avgCost[o] || e.price;
            b.inventory[o] = m + e.qty, b.avgCost[o] = (m * S + g) / Math.max(1, b.inventory[o]), b.lastAction = `\u4E70\u5165 ${o} ${e.qty}@\xA5${e.price.toFixed(2)}`;
          } else {
            b.frozenInventory[o] = Math.max(0, (b.frozenInventory[o] || 0) - e.qty), b.inventory[o] = Math.max(0, (b.inventory[o] || 0) - e.qty);
            let v = Math.max(0, Math.round(g) - C), m = (b.avgCost[o] || e.price) * e.qty;
            b.cash += v, b.realizedPnL += Math.round(v - m), b.lastAction = `\u5356\u51FA ${o} ${e.qty}@\xA5${e.price.toFixed(2)}`;
          }
        }, "l");
        if (l(e.buyAgent, e.buyOrder === e.makerOrder, e.buyOrder, true), l(e.sellAgent, e.sellOrder === e.makerOrder, e.sellOrder, false), (h(e.makerOwnerId) || h(e.takerOwnerId)) && (this.playerOrders = this.playerOrders.filter((u) => u.remaining > 0)), h(e.makerOwnerId)) try {
          this.game.onPlayerSpotFill?.(e, s, o, e.makerOrder, "maker", e.makerOwnerId);
        } catch (u) {
          console.error("[onPlayerSpotFill maker error]", u);
        }
        if (h(e.takerOwnerId)) try {
          this.game.onPlayerSpotFill?.(e, s, o, e.takerOrder, "taker", e.takerOwnerId);
        } catch (u) {
          console.error("[onPlayerSpotFill taker error]", u);
        }
        this.tradeTape.unshift({ kind: "spot", marketId: s, prodId: o, price: e.price, qty: e.qty, side: e.side, ts: e.ts, makerOwnerId: e.makerOwnerId, takerOwnerId: e.takerOwnerId, buyAgent: e.buyAgent, sellAgent: e.sellAgent, makerName: e.makerName, takerName: e.takerName, makerRole: e.makerRole, takerRole: e.takerRole, matchType: e.matchType }), this.tradeTape.length > 100 && this.tradeTape.pop(), this._recordTradeKline(e.key, e.price, e.qty);
      }
      _onFuturesTrade(e, s) {
        let o = "FUT|" + e;
        s.makerName = this.getParticipantName(s.makerOwnerId), s.takerName = this.getParticipantName(s.takerOwnerId), s.makerRole = this.getParticipantRoleLabel(s.makerOwnerId), s.takerRole = this.getParticipantRoleLabel(s.takerOwnerId), s.matchType = s.matchType || "CLOB", this.emaShort[o] = this.emaShort[o] == null ? s.price : this.emaShort[o] * 0.8 + s.price * 0.2, this.emaLong[o] = this.emaLong[o] == null ? s.price : this.emaLong[o] * 0.96 + s.price * 0.04;
        let a = this.futuresState[e] || { price: s.price, previousPrice: s.price, basis: 0, basisEMA: 0, indexPrice: null, markPrice: s.price, oi: 0, volume: 0 };
        a.price = s.price, a.markPrice = s.price, a.indexPrice = null, a.basis = 0, a.basisEMA = 0, a.volume = (a.volume || 0) + s.qty;
        let l = this.futBooks[e];
        l && (l.markPrice = s.price, l.indexPrice = null), this.futuresState[e] = a;
        let u = this._getToday(), d = /* @__PURE__ */ __name((v, m, S, E) => {
          let D = Math.min(m.qty, S), $ = D / Math.max(1, m.qty), z = D >= m.qty ? m.margin : Math.round(m.margin * $), L = Math.round((s.price - m.entryPrice) * D * (m.side === "long" ? 1 : -1)), B = z + L - E, W = 0;
          if (B < 0) if (f) {
            let O = Math.abs(B), k = Math.min(v.cash, O);
            v.cash -= k;
            let w = O - k;
            this.game.state?.futures && (w > 0 ? this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 5e5) - w) : this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 5e5) + E);
          } else {
            let O = Math.abs(B);
            this.game.state?.futures && (this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 5e5) - O));
          }
          else W = B, y && this.game.state?.futures && (this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 5e5) + E);
          return v.cash += W, v.realizedPnL += L - E, m.margin = Math.max(0, m.margin - z), m.qty = Math.max(0, m.qty - D), m.lockedQty = Math.min(m.qty, Math.max(0, (m.lockedQty || 0) - D)), m.qty <= 0 && delete v.futPositions[e], { take: D, pnl: L };
        }, "d"), y = false, f = false, g = /* @__PURE__ */ __name((v, m, S, E) => {
          if (h(v) || v === "LIQUIDATION_ENGINE" || v === "INSURANCE_FUND") return S?.positionAction === "close" ? { actualOpenQty: 0, actualCloseQty: s.qty } : { actualOpenQty: s.qty, actualCloseQty: 0 };
          let D = this.agentMap.get(v);
          if (!D) return S?.positionAction === "close" ? { actualOpenQty: 0, actualCloseQty: s.qty } : { actualOpenQty: s.qty, actualCloseQty: 0 };
          y = !!S?.isLiquidation, f = !!S?.isDeliveryLiquidation;
          let $ = S?.feeRateOverride != null ? S.feeRateOverride : S?.isLiquidation ? t.futures.liquidation : m ? t.futures.maker : t.futures.taker, z = Math.round(s.price * s.qty * $);
          z > 0 && this.macroMonetary && (this.macroMonetary.treasuryCash += z, this.macroMonetary.totalFeesCollected += z), D.tradeCount += 1;
          let L = E ? "long" : "short";
          if (S?.positionAction === "close") {
            let B = D.futPositions[e], W = 0;
            if (B && B.qty > 0 && B.side !== L) {
              let k = Math.min(B.qty, s.qty), w = k >= s.qty ? z : Math.round(z * (k / Math.max(1, s.qty))), { pnl: F } = d(D, B, k, w);
              W = k;
              let N = S.isDeliveryLiquidation ? "\u4EA4\u5272\u5F3A\u5E73" : S.isLiquidation ? "\u5F3A\u5E73" : "\u5E73\u4ED3";
              D.lastAction = `${N} ${e} ${k}kg (${F >= 0 ? "+" : ""}\xA5${F})`;
            }
            let O = Math.max(0, s.qty - W);
            if (O > 0) {
              let k = S?.marginRate || 0.15, w = S?.maintRate || Ne(k), F = R(u), N = Math.max(1, F - u), Y = Math.max(0, z - Math.round(z * (W / Math.max(1, s.qty)))), j = Math.min(D.cash, Math.ceil(s.price * O * k));
              D.cash = Math.max(0, D.cash - j - Y);
              let K = D.futPositions[e];
              if (K && K.side === L) {
                let J = K.qty + O;
                K.entryPrice = +((K.entryPrice * K.qty + s.price * O) / J).toFixed(2), K.qty = J, K.margin += j, K.deliveryDay = Math.min(K.deliveryDay || F, F), K.deliveryDays = Math.max(1, K.deliveryDay - u), K.liqPrice = ke(K.entryPrice, L, K.marginRate, K.maintRate);
              } else D.futPositions[e] = { side: L, qty: O, lockedQty: 0, entryPrice: s.price, margin: j, marginRate: k, maintRate: w, deliveryDay: F, deliveryDays: N, liqPrice: ke(s.price, L, k, w) };
            }
            return { actualOpenQty: O, actualCloseQty: W };
          } else {
            let B = S?.marginRate || 0.15, W = S?.maintRate || Ne(B), O = R(u), k = Math.max(1, O - u), w = D.futPositions[e];
            if (w && w.side !== L && w.qty > 0) {
              let Y = 0;
              if (S && S.frozenCash > 0) {
                let Z = Math.max(1, S.remaining + s.qty);
                Y = S.remaining <= 0 ? S.frozenCash : Math.min(S.frozenCash, Math.round(S.frozenCash * (s.qty / Z))), S.frozenCash = Math.max(0, S.frozenCash - Y), D.frozenCash = Math.max(0, D.frozenCash - Y), D.cash += Y;
              }
              let j = Math.min(w.qty, s.qty), K = s.qty - j, J = Math.round(s.price * j * $), Q = Math.max(0, z - J), { pnl: X } = d(D, w, j, J);
              if (K > 0) {
                let Z = Math.ceil(s.price * K * B);
                D.cash = Math.max(0, D.cash - (Z + Q)), D.futPositions[e] = { side: L, qty: K, lockedQty: 0, entryPrice: s.price, margin: Z, marginRate: B, maintRate: W, deliveryDay: O, deliveryDays: k, liqPrice: ke(s.price, L, B, W) }, D.lastAction = `\u53CD\u624B\u5F00${L === "long" ? "\u591A" : "\u7A7A"} ${e} ${K}kg (\u5E73${j}kg)`;
              } else D.lastAction = `\u51C0\u989D\u5E73\u4ED3 ${e} ${j}kg (${X >= 0 ? "+" : ""}\xA5${X})`;
              return { actualOpenQty: K, actualCloseQty: j };
            }
            let F = Math.ceil(s.price * s.qty * B), N = F + z;
            if (S && S.frozenCash > 0) {
              let Y = Math.max(1, S.remaining + s.qty), j = S.remaining <= 0 ? S.frozenCash : Math.min(S.frozenCash, Math.round(S.frozenCash * (s.qty / Y)));
              S.frozenCash = Math.max(0, S.frozenCash - j), D.frozenCash = Math.max(0, D.frozenCash - j);
              let K = j - N;
              K >= 0 ? D.cash += K : D.cash = Math.max(0, D.cash + K);
            } else D.cash = Math.max(0, D.cash - N);
            if (w && w.side === L) {
              let Y = w.qty + s.qty;
              w.entryPrice = +((w.entryPrice * w.qty + s.price * s.qty) / Y).toFixed(2), w.qty = Y, w.margin += F, w.deliveryDay = Math.min(w.deliveryDay || O, O), w.deliveryDays = Math.max(1, w.deliveryDay - u), w.liqPrice = ke(w.entryPrice, L, w.marginRate, w.maintRate);
            } else D.futPositions[e] = { side: L, qty: s.qty, lockedQty: 0, entryPrice: s.price, margin: F, marginRate: B, maintRate: W, deliveryDay: O, deliveryDays: k, liqPrice: ke(s.price, L, B, W) };
            return D.lastAction = `\u5F00${L === "long" ? "\u591A" : "\u7A7A"} ${e} ${s.qty}kg (D-${k}\u4EA4\u5272)`, { actualOpenQty: s.qty, actualCloseQty: 0 };
          }
        }, "g"), b = g(s.buyAgent, s.buyOrder === s.makerOrder, s.buyOrder, true), P = g(s.sellAgent, s.sellOrder === s.makerOrder, s.sellOrder, false), C = b.actualOpenQty + P.actualOpenQty - s.qty;
        if (a.oi = Math.max(0, (a.oi || 0) + C), (h(s.makerOwnerId) || h(s.takerOwnerId)) && (this.playerFutOrders = this.playerFutOrders.filter((v) => v.remaining > 0)), h(s.makerOwnerId) && !s.makerOrder?._skipPlayerFillCallback) try {
          this.game.onPlayerFuturesFill?.(s, e, s.makerOrder, "maker", s.makerOwnerId);
        } catch (v) {
          console.error("[onPlayerFuturesFill maker error]", v);
        }
        if (h(s.takerOwnerId) && !s.takerOrder?._skipPlayerFillCallback) try {
          this.game.onPlayerFuturesFill?.(s, e, s.takerOrder, "taker", s.takerOwnerId);
        } catch (v) {
          console.error("[onPlayerFuturesFill taker error]", v);
        }
        this.tradeTape.unshift({ kind: "futures", prodId: e, price: s.price, qty: s.qty, side: s.side, ts: s.ts, tag: s.positionActionTag, makerOwnerId: s.makerOwnerId, takerOwnerId: s.takerOwnerId, buyAgent: s.buyAgent, sellAgent: s.sellAgent, makerName: s.makerName, takerName: s.takerName, makerRole: s.makerRole, takerRole: s.takerRole, matchType: s.matchType }), this.tradeTape.length > 100 && this.tradeTape.pop(), this._recordTradeKline(o, s.price, s.qty);
      }
      _executeCounterpartyTakeover(e, s, o, a, l, u = {}) {
        let d = this.futBooks[e], y = Math.floor(Number(a) || 0), f = Math.max(0.05, A(l)), g = [];
        if (y <= 0) return g;
        let b = o === "buy" ? "long" : "short", P = /* @__PURE__ */ __name((v, m, S) => {
          let E = o === "buy" ? s : v, D = o === "sell" ? s : v, $ = { tradeId: `${d ? d.key : "FUT|" + e}#${S === "ADL" ? "ADL" : "INS"}${d ? d.tradeSeq++ : this.orderSeq++}`, key: d ? d.key : `FUT|${e}`, price: f, priceTicks: T(f), qty: m, side: o, takerSide: o, makerOrderId: `${S}_${Date.now()}`, takerOrderId: u.takerOrderId || `LIQ_${Date.now()}`, makerOwnerId: v, takerOwnerId: s, buyAgent: E, sellAgent: D, makerName: this.getParticipantName(v), takerName: this.getParticipantName(s), makerRole: this.getParticipantRoleLabel(v), takerRole: this.getParticipantRoleLabel(s), ts: Date.now(), isFutures: true, oiDelta: -m, positionActionTag: S === "ADL" ? "ADL\u51CF\u4ED3" : "\u51C6\u5907\u91D1\u63A5\u7BA1", matchType: S };
          d && (d.lastTradePrice = f, d.lastTradeQty = m, d.lastTradeTs = $.ts, d.dayVolume += m, d.dayTurnover += f * m, d.trades.push($), d.trades.length > 100 && d.trades.shift()), this.tradeTape.unshift({ kind: "futures", prodId: e, price: $.price, qty: $.qty, side: $.side, ts: $.ts, tag: $.positionActionTag, makerOwnerId: $.makerOwnerId, takerOwnerId: $.takerOwnerId, buyAgent: $.buyAgent, sellAgent: $.sellAgent, makerName: $.makerName, takerName: $.takerName, makerRole: $.makerRole, takerRole: $.takerRole, matchType: $.matchType }), this.tradeTape.length > 100 && this.tradeTape.pop(), !u.skipOiUpdate && this.futuresState[e] && (this.futuresState[e].oi = Math.max(0, (this.futuresState[e].oi || 0) - m)), g.push($);
        }, "P"), C = [];
        for (let v = 0; v < this.agents.length; v++) {
          let m = this.agents[v];
          if (!m || m.status !== "ACTIVE" || m.agentId === s) continue;
          let S = m.futPositions[e];
          if (!S || S.side !== b || S.qty <= 0) continue;
          let E = (f - S.entryPrice) * S.qty * (S.side === "long" ? 1 : -1);
          C.push({ agent: m, pos: S, upnl: E });
        }
        C.sort((v, m) => m.upnl - v.upnl);
        for (let v = 0; v < C.length && y > 0; v++) {
          let { agent: m, pos: S } = C[v], E = Math.max(0, S.qty - (S.lockedQty || 0));
          if (E <= 0) continue;
          let D = Math.min(y, E), $ = D / Math.max(1, S.qty), z = D >= S.qty ? S.margin : Math.round(S.margin * $), L = Math.round((f - S.entryPrice) * D * (S.side === "long" ? 1 : -1));
          m.cash += Math.max(0, z + L), m.realizedPnL += L, m.tradeCount += 1, m.lastAction = `ADL\u5BF9\u624B\u51CF\u4ED3 ${e} ${D}kg (${L >= 0 ? "+" : ""}\xA5${L})`, S.margin = Math.max(0, S.margin - z), S.qty = Math.max(0, S.qty - D), S.qty <= 0 && delete m.futPositions[e], P(m.agentId, D, "ADL"), y -= D;
        }
        return y > 0 && P("INSURANCE_FUND", y, "INSURANCE_TAKEOVER"), g;
      }
      _onSpotOrderCanceled(e, s, o) {
        if (!e || o <= 0) return;
        if (h(e.ownerId)) {
          this.game.onPlayerSpotOrderDone?.(e, s, o, e.type === "STOP_MARKET" || e.type === "STOP_LIMIT", e.ownerId);
          return;
        }
        if (e.ownerId === "STATE_RESERVE" || e.ownerId === "EXTERNAL_TRADE") return;
        let a = this.agentMap.get(e.ownerId);
        if (a) if (e.side === "buy" && e.frozenCash > 0) {
          let l = Math.min(a.frozenCash, e.frozenCash);
          a.frozenCash = Math.max(0, a.frozenCash - l), a.cash += l, e.frozenCash = 0;
        } else e.side === "sell" && (a.frozenInventory[e.productId] = Math.max(0, (a.frozenInventory[e.productId] || 0) - o));
      }
      _onFutOrderCanceled(e, s, o) {
        if (!e || o <= 0) return;
        if (h(e.ownerId)) {
          this.game.onPlayerFuturesOrderDone?.(e, s, o, e.type === "STOP_MARKET" || e.type === "STOP_LIMIT", e.ownerId);
          return;
        }
        let a = this.agentMap.get(e.ownerId);
        if (a) {
          if (e.positionAction === "close") {
            let l = a.futPositions[e.productId];
            l && (l.lockedQty = Math.max(0, (l.lockedQty || 0) - o));
          } else if (e.frozenCash > 0) {
            let l = Math.min(a.frozenCash, e.frozenCash);
            a.frozenCash = Math.max(0, a.frozenCash - l), a.cash += l, e.frozenCash = 0;
          }
        }
      }
      _getAllPlayerPositionsForProduct(e) {
        if (typeof this.game?.getAllPlayerFuturesPositions == "function") {
          let a = this.game.getAllPlayerFuturesPositions(e);
          if (Array.isArray(a)) return a;
        }
        let s = this.game?.state?.futures?.positions;
        if (!Array.isArray(s)) return [];
        let o = [];
        for (let a = 0; a < s.length; a++) {
          let l = s[a];
          l && l.productId === e && l.contracts > 0 && o.push({ ownerId: "PLAYER", pos: l });
        }
        return o;
      }
      getFuturesPositionTotals(e) {
        let s = 0, o = 0;
        for (let l = 0; l < this.agents.length; l++) {
          let u = this.agents[l]?.futPositions?.[e];
          !u || u.qty <= 0 || (u.side === "long" ? s += u.qty : o += u.qty);
        }
        let a = this._getAllPlayerPositionsForProduct(e);
        for (let l = 0; l < a.length; l++) {
          let u = a[l].pos || a[l];
          !u || u.contracts <= 0 || (u.side === "long" ? s += u.contracts : o += u.contracts);
        }
        return s = Math.round(s), o = Math.round(o), { totalLong: s, totalShort: o, oi: Math.max(s, o), balanced: s === o };
      }
      getContractDeliveryInfo(e) {
        let s = this._getToday(), o = null;
        for (let g = 0; g < this.agents.length; g++) {
          let b = this.agents[g]?.futPositions?.[e];
          !b || b.qty <= 0 || !b.deliveryDay || (o == null || b.deliveryDay < o) && (o = b.deliveryDay);
        }
        let a = this._getAllPlayerPositionsForProduct(e);
        for (let g = 0; g < a.length; g++) {
          let b = a[g].pos || a[g];
          !b || b.contracts <= 0 || !b.deliveryDay || (o == null || b.deliveryDay < o) && (o = b.deliveryDay);
        }
        let l = R(s);
        if (o != null && o <= s) return { today: s, deliveryDay: o, daysLeft: 0, isDeliveryDay: true, isPreDeliveryStrict: false, isOpenFrozen: true };
        let u = o != null ? Math.min(l, o) : l, d = Math.max(0, u - s), y = d <= 0, f = !y && d >= 1 && d <= 3;
        return { today: s, deliveryDay: u, daysLeft: d, isDeliveryDay: y, isPreDeliveryStrict: f, isOpenFrozen: y };
      }
      isPreDeliveryStrict(e) {
        return this.getContractDeliveryInfo(e).isPreDeliveryStrict;
      }
      isFuturesOpenFrozen(e) {
        return this.getContractDeliveryInfo(e).isOpenFrozen;
      }
      _getAgentPendingOpenShortQty(e, s) {
        let o = this.futBooks[s];
        if (!o) return 0;
        let a = 0;
        for (let l of [o.asks, o.pendingMarketOrders, o.stopOrders]) if (Array.isArray(l)) for (let u = 0; u < l.length; u++) {
          let d = l[u];
          d && d.ownerId === e && d.side === "sell" && d.positionAction !== "close" && (d.remaining || 0) > 0 && (a += d.remaining);
        }
        return Math.floor(a);
      }
      getAgentFreeSpotForShortOpen(e, s) {
        if (!e) return 0;
        let o = Math.floor(e.availInventory(s)), a = e.futPositions?.[s]?.side === "short" ? Math.floor(e.futPositions[s].qty) : 0, l = this._getAgentPendingOpenShortQty(e.agentId, s);
        return Math.max(0, o - a - l);
      }
      _getAgentDeliveryReservedSpot(e, s) {
        if (!e || !s || !this.isPreDeliveryStrict(s) && !this.isFuturesOpenFrozen(s)) return 0;
        let o = e.futPositions?.[s];
        return !o || o.side !== "short" || o.qty <= 0 ? 0 : Math.max(0, Math.floor(o.qty));
      }
      _getAgentDeliveryReservedCash(e) {
        if (!e || !e.futPositions) return 0;
        let s = 0, o = Object.entries(e.futPositions);
        for (let a = 0; a < o.length; a++) {
          let [l, u] = o[a];
          if (!u || u.side !== "long" || u.qty <= 0 || !this.isPreDeliveryStrict(l) && !this.isFuturesOpenFrozen(l)) continue;
          let d = u.margin / Math.max(1, u.qty), y = Math.max(0, u.entryPrice - d);
          s += y * Math.max(0, u.qty);
        }
        return s;
      }
      _getAgentDeliveryLiqLockedQty(e, s) {
        let o = this.futBooks[s];
        if (!o) return 0;
        let a = 0;
        for (let l of [o.bids, o.asks, o.pendingMarketOrders]) if (Array.isArray(l)) for (let u = 0; u < l.length; u++) {
          let d = l[u];
          d && d.ownerId === e && d.isDeliveryLiquidation && d.remaining > 0 && (a += d.remaining);
        }
        return Math.floor(a);
      }
      getPlayerFreeSpotForShortOpen(e, s = "PLAYER") {
        if (typeof this.game?.getPlayerFreeSpotForShortOpen == "function") return Math.max(0, Math.floor(this.game.getPlayerFreeSpotForShortOpen(e, s)));
        let o = Math.floor(this.game?.getWarehouseItemCount?.(e, true) || 0), l = (this.game?.state?.futures?.positions || []).filter((d) => d && d.productId === e && d.side === "short" && d.contracts > 0).reduce((d, y) => d + Math.floor(y.contracts), 0), u = this._getAgentPendingOpenShortQty(s, e);
        return Math.max(0, o - l - u);
      }
      _enforcePreDeliveryOpenRules(e) {
        let s = this.getContractDeliveryInfo(e);
        if (!s.isDeliveryDay && !s.isPreDeliveryStrict) return 0;
        let o = this.futBooks[e];
        if (!o) return 0;
        let a = 0, l = false, u = /* @__PURE__ */ __name((d, y, f) => {
          a += 1, h(d.ownerId) && (l = true), typeof o.onOrderCanceled == "function" && o.onOrderCanceled(d, y, f);
        }, "u");
        if (s.isDeliveryDay) {
          for (let d of [o.bids, o.asks, o.pendingMarketOrders]) if (Array.isArray(d)) for (let y = d.length - 1; y >= 0; y--) {
            let f = d[y];
            if (!f || f.positionAction === "close") continue;
            d.splice(y, 1);
            let g = f.remaining;
            f.remaining = 0, f.status = "CANCELED", g > 0 && u(f, "DELIVERY_FREEZE", g);
          }
          if (Array.isArray(o.stopOrders)) for (let d = o.stopOrders.length - 1; d >= 0; d--) {
            let y = o.stopOrders[d];
            !y || y.positionAction === "close" || (o.stopOrders.splice(d, 1), y.status = "CANCELED", u(y, "DELIVERY_FREEZE", y.remaining || y.quantity || 0));
          }
        } else {
          let d = /* @__PURE__ */ new Map();
          for (let b = 0; b < this.agents.length; b++) {
            let P = this.agents[b], C = P?.futPositions?.[e];
            C && C.side === "short" && C.qty > 0 && d.set(P.agentId, (d.get(P.agentId) || 0) + Math.floor(C.qty));
          }
          let y = this._getAllPlayerPositionsForProduct(e);
          for (let b = 0; b < y.length; b++) {
            let P = y[b].ownerId || "PLAYER", C = y[b].pos || y[b];
            C && C.side === "short" && C.contracts > 0 && d.set(P, (d.get(P) || 0) + Math.floor(C.contracts));
          }
          let f = /* @__PURE__ */ __name((b) => {
            if (h(b)) return Math.floor(this.game?.getPlayerDeliverableShortStock?.(e, null, b) ?? this.game?.getWarehouseItemCount?.(e, true) ?? 0);
            let P = this.agentMap.get(b);
            return P ? Math.floor(P.availInventory(e)) : 0;
          }, "f"), g = /* @__PURE__ */ __name((b, P) => {
            if (b.side === "buy") return (Number(b.marginRate) || 0) >= 1 ? null : "DELIVERY_MARGIN_RULE";
            let C = f(b.ownerId), v = d.get(b.ownerId) || 0;
            return C - v < P ? "DELIVERY_STOCK_RULE" : (d.set(b.ownerId, v + P), null);
          }, "g");
          for (let b of [o.bids, o.asks, o.pendingMarketOrders]) if (Array.isArray(b)) for (let P = 0; P < b.length; ) {
            let C = b[P];
            if (!C || C.positionAction === "close") {
              P++;
              continue;
            }
            let v = C.remaining;
            if (v <= 0) {
              P++;
              continue;
            }
            let m = g(C, v);
            m ? (b.splice(P, 1), C.remaining = 0, C.status = "CANCELED", u(C, m, v)) : P++;
          }
          if (Array.isArray(o.stopOrders)) for (let b = 0; b < o.stopOrders.length; ) {
            let P = o.stopOrders[b];
            if (!P || P.positionAction === "close") {
              b++;
              continue;
            }
            let C = P.remaining || P.quantity || 0, v = g(P, C);
            v ? (o.stopOrders.splice(b, 1), P.status = "CANCELED", u(P, v, C)) : b++;
          }
        }
        return l && (this.playerFutOrders = this.playerFutOrders.filter((d) => d.remaining > 0), this.game?._syncFuturesOrdersState?.(), this.game?.markDirty?.("cash", "futures")), a;
      }
      _enforceDeliveryOpenFreeze(e) {
        return this._enforcePreDeliveryOpenRules(e);
      }
      _getSortedCheapestSpotMarkets(e) {
        if (this.isProductMarketClosed(e)) return [];
        let s = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], o = t.spot.taker, a = [];
        for (let l = 0; l < s.length; l++) {
          let u = s[l], d = this.spotBooks[this._bookKey(u.id, e)];
          if (!d) continue;
          let y = u.transportCostRate || 0, f = d.bestAsk(), g = f != null && f > 0, b = g ? f : d.lastTradePrice || 10, P = b * (1 + y + o);
          a.push({ market: u, book: d, transportRate: y, bestAsk: g ? f : null, hasAsk: g, refPrice: b, effAsk: P });
        }
        return a.sort((l, u) => l.hasAsk !== u.hasAsk ? l.hasAsk ? -1 : 1 : l.effAsk - u.effAsk), a;
      }
      _calcMaxAffordableSpotQty(e, s, o, a, l) {
        let u = Math.floor(Number(o) || 0), d = Math.max(0, Number(a) || 0);
        if (!e || u <= 0 || d <= 0) return { qty: 0, estCost: 0 };
        let y = 1 + this._getTransportRate(s) + t.spot.taker, f = 0, g = 0;
        for (let b = 0; b < e.asks.length && f < u; b++) {
          let P = e.asks[b];
          if (!P || P.remaining <= 0 || l && P.ownerId === l) continue;
          let C = Math.max(0.01, P.price * y), v = d - g;
          if (v < C && Math.ceil(g + C) > d) break;
          let m = Math.min(u - f, P.remaining);
          if (Math.ceil(g + m * C) <= d) f += m, g += m * C;
          else {
            let S = Math.floor(Math.max(0, v) / C), E = Math.min(m, S);
            for (; E > 0 && Math.ceil(g + E * C) > d; ) E--;
            E > 0 && (f += E, g += E * C);
            break;
          }
        }
        return { qty: f, estCost: g };
      }
      _countAgentPendingSpotBuyQty(e, s) {
        let o = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], a = 0;
        for (let l = 0; l < o.length; l++) {
          let u = this.spotBooks[this._bookKey(o[l].id, s)];
          if (u) {
            for (let d = 0; d < u.bids.length; d++) {
              let y = u.bids[d];
              y && y.ownerId === e && y.side === "buy" && y.remaining > 0 && (a += y.remaining);
            }
            for (let d = 0; d < (u.pendingMarketOrders || []).length; d++) {
              let y = u.pendingMarketOrders[d];
              y && y.ownerId === e && y.side === "buy" && y.remaining > 0 && (a += y.remaining);
            }
          }
        }
        return Math.floor(a);
      }
      _cancelAgentSpotDeliveryPreps(e, s) {
        let o = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [];
        for (let a = 0; a < o.length; a++) {
          let l = this.spotBooks[this._bookKey(o[a].id, s)];
          l && l.cancelByOwner(e, "buy", (u) => !!u.isDeliveryPrep, "DELIVERY_SETTLE");
        }
      }
      _cancelAgentSpotSellsForDelivery(e, s) {
        let o = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [];
        for (let a = 0; a < o.length; a++) {
          let l = this.spotBooks[this._bookKey(o[a].id, s)];
          l && l.cancelByOwner(e, "sell", null, "DELIVERY_PREP");
        }
      }
      _buyCheapestSpotForAgent(e, s, o, a = true) {
        let l = Math.max(0, Math.floor(Number(o) || 0)), u = 0, d = 0;
        if (!e || l <= 0 || e.cash <= 0 || this.isProductMarketClosed(s)) return { bought: 0, placedPending: 0 };
        let y = this._getSortedCheapestSpotMarkets(s);
        if (!y.length) return { bought: 0, placedPending: 0 };
        let f = false;
        for (let g = 0; g < y.length && l > 0 && e.cash > 0; g++) {
          let b = y[g];
          if (!b.hasAsk) continue;
          f = true;
          let { qty: P } = this._calcMaxAffordableSpotQty(b.book, b.market.id, l, e.cash, e.agentId);
          if (P <= 0) continue;
          let v = this._submitAgentSpotOrder(e, b.market.id, s, { side: "buy", type: "MARKET", tif: "IOC", qty: P, isDeliveryPrep: true })?.filled || 0;
          u += v, l = Math.max(0, l - v), v > 0 && (e.lastAction = `\u4E34\u671F\u5907\u8D27 \u6700\u4FBF\u5B9C(${b.market.shortName || b.market.id})\u4E70${s} ${v}kg`);
        }
        if (l > 0 && a && !f && y.length > 0) {
          let g = y[0];
          if (!(g.book.bids.some((P) => P.ownerId === e.agentId && P.isDeliveryPrep && P.remaining > 0) || (g.book.pendingMarketOrders || []).some((P) => P.ownerId === e.agentId && P.side === "buy" && P.isDeliveryPrep && P.remaining > 0)) && e.cash >= g.effAsk) {
            let P = Math.min(l, Math.floor(e.cash / Math.max(0.05, g.effAsk)));
            P > 0 && (d = this._submitAgentSpotOrder(e, g.market.id, s, { side: "buy", type: "MARKET", tif: "GTC", qty: P, isDeliveryPrep: true })?.remaining || 0, d > 0 && (e.lastAction = `\u4E34\u671F\u6302\u5355\u5907\u8D27 ${g.market.shortName || g.market.id}\u4E70${s} ${d}kg`));
          }
        }
        return { bought: u, placedPending: d };
      }
      _forceCloseAgentDeliveryExcess(e, s, o, a, l) {
        let u = t.futures.deliveryLiquidation || 0.05, d = o.side === "long" ? "sell" : "buy", y = Math.max(0, Math.min(o.qty - (o.lockedQty || 0), Math.floor(a)));
        if (y <= 0) return null;
        let f = this.futBooks[s], g = A(f?.lastTradePrice || this.futuresState[s]?.price || o.entryPrice), b = this._submitAgentFutOrder(e, s, { side: d, type: "MARKET", tif: "GTC", qty: y, positionAction: "close", isLiquidation: true, isDeliveryLiquidation: true, feeRateOverride: u });
        if (!b) return null;
        let P = b.filled || 0, C = b.remaining || 0, v = P > 0 ? A(b.avgPrice) : g, m = Math.round(v * y * u);
        o.qty > 0 && (o.lockedQty || 0) >= o.qty && (o.liquidating = true), e.lastAction = `\u26A0\uFE0F \u4E34\u671F\u5F3A\u5E73\u591A\u4F59 ${s} ${y}kg (\u4F59${Math.max(0, o.qty)}kg)`;
        let S = C > 0 ? `${l}\uFF1A\u5DF2\u5E73 ${P}kg\uFF0C\u4F59 ${C}kg \u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\u6301\u7EED\u8FFD\u4EF7\uFF085%\u8D39\uFF09` : `${l}\uFF1A\u5DF2\u5E73\u591A\u4F59\u4ED3\u4F4D ${y}kg @ \xA5${v.toFixed(2)}\uFF085%\u8D39 \xA5${m}\uFF09`, E = { ts: Date.now(), agentId: e.agentId, name: e.name, type: te[e.type] || e.type, prodId: s, side: o.side, qty: y, spotIndex: g, detail: S, kind: "PRE_DELIVERY_REDUCE" };
        return this.liquidationFeed.unshift(E), this.liquidationFeed.length > 80 && this.liquidationFeed.pop(), this.game.onAgentDelivery?.(E), E;
      }
      runEveryTickDeliveryGuard(e = null) {
        let s = Array.isArray(e) ? e : Object.keys(this.futBooks), o = 0, a = 0, l = /* @__PURE__ */ new Map();
        for (let u = 0; u < s.length; u++) {
          let d = s[u];
          if (!this.futBooks[d]) continue;
          let y = this.getContractDeliveryInfo(d);
          if ((y.isOpenFrozen || y.isPreDeliveryStrict) && this._enforcePreDeliveryOpenRules(d), y.isDeliveryDay) {
            let b = this._settleExpiredFuturesContract(d);
            a += b.settledLegs;
            continue;
          }
          if (y.daysLeft > 3 || y.daysLeft < 1) continue;
          for (let b = 0; b < this.agents.length; b++) {
            let P = this.agents[b];
            if (!P) continue;
            let C = P.futPositions?.[d];
            if (!C || C.qty <= 0) continue;
            let m = (C.deliveryDay || y.deliveryDay) - y.today;
            if (!(m > 3 || m < 1)) if (C.side === "long") {
              let S = l.has(P.agentId) ? l.get(P.agentId) : Math.max(0, P.cash), E = C.margin / Math.max(1, C.qty), D = Math.max(0, C.entryPrice - E);
              if (D > 0 && Math.floor(S / D) < C.qty && P.frozenCash > 0) {
                let W = P.cash;
                Object.values(this.spotBooks).forEach((O) => {
                  O && O.cancelByOwner(P.agentId, "buy", (k) => !k.isDeliveryPrep, "DELIVERY_CASH_RELEASE");
                }), Object.entries(this.futBooks).forEach(([O, k]) => {
                  k && O !== d && k.cancelByOwner(P.agentId, null, (w) => w.positionAction !== "close", "DELIVERY_CASH_RELEASE");
                }), S += Math.max(0, P.cash - W);
              }
              let $ = D <= 0 ? C.qty : Math.min(C.qty, Math.floor(S / D));
              l.set(P.agentId, Math.max(0, S - $ * D));
              let z = Math.max(0, C.qty - $), L = this._getAgentDeliveryLiqLockedQty(P.agentId, d), B = Math.max(0, z - L);
              B > 0 && (C.qty - (C.lockedQty || 0) < B && this.futBooks[d] && this.futBooks[d].cancelByOwner(P.agentId, null, (O) => O.positionAction === "close" && !O.isDeliveryLiquidation, "DELIVERY_FORCE_CLOSE"), this._forceCloseAgentDeliveryExcess(P, d, C, B, `\u4EA4\u5272\u524DD-${m}\u8D44\u91D1\u4E0D\u8DB3`) && (o += 1));
            } else {
              let S = this._getAgentDeliveryLiqLockedQty(P.agentId, d), E = Math.max(0, C.qty - S);
              if (E <= 0) continue;
              Math.floor(P.availInventory(d)) < E && ((P.frozenInventory[d] || 0) > 0 && this._cancelAgentSpotSellsForDelivery(P.agentId, d), this._cancelAgentSpotDeliveryPreps(P.agentId, d));
              let D = Math.floor(P.availInventory(d)), $ = Math.max(0, E - D);
              if ($ > 0) {
                this._buyCheapestSpotForAgent(P, d, $, false), D = Math.floor(P.availInventory(d));
                let z = Math.max(0, E - D);
                z > 0 && (C.qty - (C.lockedQty || 0) < z && this.futBooks[d] && this.futBooks[d].cancelByOwner(P.agentId, null, (B) => B.positionAction === "close" && !B.isDeliveryLiquidation, "DELIVERY_FORCE_CLOSE"), this._forceCloseAgentDeliveryExcess(P, d, C, z, `\u4EA4\u5272\u524DD-${m}\u73B0\u8D27\u53CA\u8D2D\u8D27\u8D44\u91D1\u4E0D\u8DB3`) && (o += 1));
              }
            }
          }
          let f = Number(this.game?.enforcePlayerPreDelivery?.(d, y) || 0);
          o += f;
          let g = this.futBooks[d];
          g && (g.pendingMarketOrders && g.pendingMarketOrders.length > 0 || g.hasOpp1Orders()) && g.sweepPendingMarketOrders();
        }
        return { preDeliveryReduceCount: o, settledCount: a };
      }
      _unwindPreDeliveryLiquidations(e = null) {
        let s = Array.isArray(e) ? e : Object.keys(this.futBooks), o = 0;
        for (let a = 0; a < s.length; a++) {
          let l = s[a], u = this.futBooks[l];
          if (!u || !this.isPreDeliveryStrict(l)) continue;
          let d = [...(u.bids || []).filter((f) => f && f.isDeliveryLiquidation && f.remaining > 0), ...(u.pendingMarketOrders || []).filter((f) => f && f.side === "buy" && f.isDeliveryLiquidation && f.remaining > 0)];
          for (let f = 0; f < d.length; f++) {
            let g = d[f];
            if (g.remaining <= 0) continue;
            let b = g.price || u.bestBid() || u.lastTradePrice || 10, P = [];
            for (let C = 0; C < this.agents.length; C++) {
              let v = this.agents[C];
              if (!v || v.agentId === g.ownerId) continue;
              let m = v.futPositions?.[l];
              if (!m || m.side !== "long" || m.qty <= 0) continue;
              let S = Math.max(0, m.qty - (m.lockedQty || 0));
              S > 0 && P.push({ ag: v, pos: m, avail: S, score: b - m.entryPrice });
            }
            P.sort((C, v) => v.score - C.score);
            for (let C = 0; C < P.length && g.remaining > 0; C++) {
              let { ag: v, avail: m } = P[C], S = Math.min(m, g.remaining), E = Math.max(0.05, A(b)), D = this._submitAgentFutOrder(v, l, { side: "sell", type: "LIMIT", tif: "IOC", price: E, qty: S, positionAction: "close", isDeliveryUnwind: true });
              D && D.filled > 0 && (o += D.filled);
            }
          }
          let y = [...(u.asks || []).filter((f) => f && f.isDeliveryLiquidation && f.remaining > 0), ...(u.pendingMarketOrders || []).filter((f) => f && f.side === "sell" && f.isDeliveryLiquidation && f.remaining > 0)];
          for (let f = 0; f < y.length; f++) {
            let g = y[f];
            if (g.remaining <= 0) continue;
            let b = g.price || u.bestAsk() || u.lastTradePrice || 10, P = [];
            for (let C = 0; C < this.agents.length; C++) {
              let v = this.agents[C];
              if (!v || v.agentId === g.ownerId) continue;
              let m = v.futPositions?.[l];
              if (!m || m.side !== "short" || m.qty <= 0) continue;
              let S = Math.max(0, m.qty - (m.lockedQty || 0));
              S > 0 && P.push({ ag: v, pos: m, avail: S, score: m.entryPrice - b });
            }
            P.sort((C, v) => v.score - C.score);
            for (let C = 0; C < P.length && g.remaining > 0; C++) {
              let { ag: v, avail: m } = P[C], S = Math.min(m, g.remaining), E = A(b), D = this._submitAgentFutOrder(v, l, { side: "buy", type: "LIMIT", tif: "IOC", price: E, qty: S, positionAction: "close", isDeliveryUnwind: true });
              D && D.filled > 0 && (o += D.filled);
            }
          }
          (u.pendingMarketOrders && u.pendingMarketOrders.length > 0 || u.hasOpp1Orders()) && u.sweepPendingMarketOrders();
        }
        return o;
      }
      _settleExpiredFuturesContract(e) {
        let s = this._getToday(), o = this.futBooks[e], a = t.futures.deliveryLiquidation || 0.05, l = Math.max(0.05, A(o?.lastTradePrice || this.futuresState[e]?.price || 10));
        if (o) {
          for (let O of [o.bids, o.asks, o.pendingMarketOrders]) if (Array.isArray(O)) for (let k = O.length - 1; k >= 0; k--) {
            let w = O[k];
            O.splice(k, 1);
            let F = w.remaining;
            w.remaining = 0, w.status = "CANCELED", F > 0 && typeof o.onOrderCanceled == "function" && o.onOrderCanceled(w, "DELIVERY_SETTLE", F);
          }
          if (Array.isArray(o.stopOrders)) for (let O = o.stopOrders.length - 1; O >= 0; O--) {
            let k = o.stopOrders[O];
            o.stopOrders.splice(O, 1), k.status = "CANCELED", typeof o.onOrderCanceled == "function" && o.onOrderCanceled(k, "DELIVERY_SETTLE", k.remaining || k.quantity || 0);
          }
        }
        this.playerFutOrders = this.playerFutOrders.filter((O) => O.productId !== e && O.remaining > 0);
        let u = [], d = [], y = /* @__PURE__ */ new Set(), f = R(s);
        for (let O = 0; O < this.agents.length; O++) {
          let k = this.agents[O];
          if (!k) continue;
          let w = k.futPositions?.[e];
          if (!w || w.qty <= 0 || (w.deliveryDay || f) > s) continue;
          w.lockedQty = 0, w.liquidating = false;
          let N = Math.floor(w.qty);
          if (N <= 0) {
            delete k.futPositions[e];
            continue;
          }
          let Y = { isPlayer: false, ownerId: k.agentId, ag: k, pos: w, side: w.side, qty: N, origQty: N, entryPrice: w.entryPrice, deliverableRem: 0, excessRem: 0, hadPhysical: false, hadDefault: false, deliveredQty: 0, defaultQty: 0, cashSettleQty: 0, selfOffsetQty: 0 };
          w.side === "long" ? u.push(Y) : d.push(Y);
        }
        let g = typeof this.game?.getPlayerExpiredFuturesPositions == "function" ? this.game.getPlayerExpiredFuturesPositions(e, s) : (this.game?.state?.futures?.positions || []).filter((O) => O && O.productId === e && O.contracts > 0 && (O.deliveryDay || f) <= s);
        for (let O = 0; O < g.length; O++) {
          let k = g[O], w = k?.pos ? k.ownerId || "PLAYER" : k?.__ownerId || "PLAYER", F = k?.pos || k;
          if (!F) continue;
          F.lockedContracts = 0, F.liquidating = false;
          let N = Math.floor(F.contracts);
          if (N <= 0) continue;
          y.add(w);
          let Y = { isPlayer: true, ownerId: w, ag: null, pos: F, side: F.side, qty: N, origQty: N, entryPrice: F.entryPrice, deliverableRem: 0, excessRem: 0, hadPhysical: false, hadDefault: false, deliveredQty: 0, defaultQty: 0, cashSettleQty: 0, selfOffsetQty: 0 };
          F.side === "long" ? u.push(Y) : d.push(Y);
        }
        if (!u.length && !d.length) return this.futuresState[e] && (this.futuresState[e].oi = this.getFuturesPositionTotals(e).oi), y.size > 0 && (typeof this.game?.onPlayerDeliverySettled == "function" ? this.game.onPlayerDeliverySettled(Array.from(y)) : (this.game?._syncFuturesOrdersState?.(), this.game?.markDirty?.("cash", "futures", "warehouse"))), { physicalCount: 0, defaultCount: 0, preDeliveryReduceCount: 0, deliveredQty: 0, settledLegs: 0 };
        for (let O = 0; O < d.length; O++) {
          let k = d[O];
          if (k.isPlayer) {
            let w = typeof this.game?.getPlayerDeliverableShortStock == "function" ? Math.floor(this.game.getPlayerDeliverableShortStock(e, k.pos, k.ownerId)) : 0, F = Math.max(0, k.qty - w);
            F > 0 && this.game?.buyCheapestSpotForPlayerShort?.(e, F, false, k.ownerId);
          } else {
            this._cancelAgentSpotSellsForDelivery(k.ownerId, e), this._cancelAgentSpotDeliveryPreps(k.ownerId, e);
            let w = Math.max(0, k.qty - Math.floor(k.ag.availInventory(e)));
            w > 0 && k.ag.cash > 0 && this._buyCheapestSpotForAgent(k.ag, e, w, false);
          }
        }
        let b = /* @__PURE__ */ new Map(), P = /* @__PURE__ */ new Map();
        for (let O = 0; O < u.length; O++) {
          let k = u[O];
          if (k.isPlayer) {
            let w = typeof this.game?.getPlayerCashForDelivery == "function" ? this.game.getPlayerCashForDelivery(k.ownerId) : Number(this.game?.state?.cash) || 0, F = P.has(k.ownerId) ? P.get(k.ownerId) : Math.max(0, Number(w) || 0), N = k.pos.margin / Math.max(1, k.pos.contracts), Y = Math.max(0, k.entryPrice - N), j = typeof this.game?.calcPlayerLongDeliverableQty == "function" ? this.game.calcPlayerLongDeliverableQty(k.pos, F) : Y <= 0 ? k.qty : Math.min(k.qty, Math.floor(F / Y));
            k.deliverableRem = Math.max(0, Math.min(k.qty, Math.floor(j))), k.excessRem = k.qty - k.deliverableRem, P.set(k.ownerId, Math.max(0, F - k.deliverableRem * Y));
          } else {
            let w = b.has(k.ownerId) ? b.get(k.ownerId) : Math.max(0, k.ag.cash), F = k.pos.margin / Math.max(1, k.pos.qty), N = Math.max(0, k.entryPrice - F), Y = N <= 0 ? k.qty : Math.min(k.qty, Math.floor(w / N));
            k.deliverableRem = Math.max(0, Math.min(k.qty, Y)), k.excessRem = k.qty - k.deliverableRem, b.set(k.ownerId, Math.max(0, w - k.deliverableRem * N));
          }
        }
        let C = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Map();
        for (let O = 0; O < d.length; O++) {
          let k = d[O];
          if (k.isPlayer) {
            let w = v.has(k.ownerId) ? v.get(k.ownerId) : Math.floor(this.game?.getPlayerDeliverableShortStock?.(e, k.pos, k.ownerId) || 0);
            k.deliverableRem = Math.max(0, Math.min(k.qty, w)), k.excessRem = k.qty - k.deliverableRem, v.set(k.ownerId, Math.max(0, w - k.deliverableRem));
          } else {
            let w = C.has(k.ownerId) ? C.get(k.ownerId) : Math.floor(k.ag.availInventory(e));
            k.deliverableRem = Math.max(0, Math.min(k.qty, w)), k.excessRem = k.qty - k.deliverableRem, C.set(k.ownerId, Math.max(0, w - k.deliverableRem));
          }
        }
        let m = 0, S = 0, E = 0, D = 0, $ = /* @__PURE__ */ __name((O, k, w, F, N, Y, j) => {
          let K = A(Y), J = { tradeId: j, key: o ? o.key : `FUT|${e}`, price: K, priceTicks: T(K), qty: w, side: "sell", takerSide: "sell", makerOrderId: j + "_L", takerOrderId: j + "_S", makerOwnerId: O, takerOwnerId: k, buyAgent: O, sellAgent: k, makerName: this.getParticipantName(O), takerName: this.getParticipantName(k), makerRole: this.getParticipantRoleLabel(O), takerRole: this.getParticipantRoleLabel(k), ts: Date.now(), isFutures: true, oiDelta: -w, positionActionTag: N, matchType: F };
          o && (o.dayVolume += w, o.dayTurnover += K * w, o.trades.push(J), o.trades.length > 100 && o.trades.shift()), this.deliveryLedger.unshift({ ...J, prodId: e, deliveryDay: s }), this.deliveryLedger.length > 200 && this.deliveryLedger.pop(), this.tradeTape.unshift({ kind: "futures", prodId: e, price: J.price, qty: J.qty, side: J.side, ts: J.ts, tag: J.positionActionTag, makerOwnerId: J.makerOwnerId, takerOwnerId: J.takerOwnerId, buyAgent: J.buyAgent, sellAgent: J.sellAgent, makerName: J.makerName, takerName: J.takerName, makerRole: J.makerRole, takerRole: J.takerRole, matchType: J.matchType }), this.tradeTape.length > 100 && this.tradeTape.pop(), D += 1;
        }, "$"), z = /* @__PURE__ */ __name((O, k, w) => {
          let F = O.pos, N = O.ag, Y = k / Math.max(1, F.qty), j = k >= F.qty ? F.margin : Math.round(F.margin * Y);
          if (w === "physical") {
            if (F.side === "long") {
              let K = Math.round(F.entryPrice * k), J = K - j;
              J >= 0 ? N.cash = Math.max(0, N.cash - J) : N.cash += Math.abs(J);
              let Q = N.inventory[e] || 0, X = N.avgCost[e] || F.entryPrice;
              N.inventory[e] = Q + k, N.avgCost[e] = (Q * X + K) / Math.max(1, N.inventory[e]), N.lastAction = `\u{1F4E6} \u4EA4\u5272\u5165\u5E93 ${e} ${k}kg`;
            } else {
              N.inventory[e] = Math.max(0, (N.inventory[e] || 0) - k);
              let K = Math.round(F.entryPrice * k), J = (N.avgCost[e] || F.entryPrice) * k;
              N.cash += K + j, N.realizedPnL += Math.round(K - J), N.lastAction = `\u{1F4E6} \u4EA4\u5272\u51FA\u5E93 ${e} ${k}kg`;
            }
            O.deliveredQty += k, O.hadPhysical || (O.hadPhysical = true, N.deliveryCount = (N.deliveryCount || 0) + 1, this.totalAgentDeliveries += 1, m += 1);
          } else if (w === "default_close") {
            let K = Math.round(l * k * a);
            K > 0 && this.macroMonetary && (this.macroMonetary.treasuryCash += K, this.macroMonetary.totalFeesCollected += K);
            let J = Math.round((l - F.entryPrice) * k * (F.side === "long" ? 1 : -1)), Q = j + J - K;
            if (Q < 0) {
              let X = Math.abs(Q), Z = Math.min(N.cash, X);
              N.cash -= Z;
              let re = X - Z;
              this.game.state?.futures && (re > 0 ? this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 5e5) - re) : this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 5e5) + K);
            } else N.cash += Q, this.game.state?.futures && (this.game.state.futures.insuranceFund = (this.game.state.futures.insuranceFund || 5e5) + K);
            N.realizedPnL += J - K, O.defaultQty += k, O.hadDefault || (O.hadDefault = true, N.liquidationCount = (N.liquidationCount || 0) + 1, N.defaultCount = (N.defaultCount || 0) + 1, this.totalAgentDefaults += 1, S += 1), N.lastAction = `\u26A0\uFE0F \u4EA4\u5272\u8FDD\u7EA6\u5F3A\u5E73 ${e} ${k}kg (\u8D39\xA5${K})`;
          } else {
            let K = Math.round((l - F.entryPrice) * k * (F.side === "long" ? 1 : -1)), J = j + K;
            if (J < 0) {
              let Q = Math.abs(J);
              this.game.state?.futures && (this.game.state.futures.insuranceFund = Math.max(0, (this.game.state.futures.insuranceFund || 5e5) - Q));
            } else N.cash += J;
            N.realizedPnL += K, w === "self_offset" ? O.selfOffsetQty += k : O.cashSettleQty += k, N.lastAction = `${w === "self_offset" ? "\u540C\u6237\u5BF9\u51B2\u7ED3\u7B97" : "\u5BF9\u624B\u8FDD\u7EA6\u73B0\u91D1\u7ED3\u7B97"} ${e} ${k}kg`;
          }
          N.tradeCount = (N.tradeCount || 0) + 1, F.margin = Math.max(0, F.margin - j), F.qty = Math.max(0, F.qty - k), F.qty <= 0 && delete N.futPositions[e];
        }, "z"), L = /* @__PURE__ */ __name((O, k, w, F, N, Y, j) => {
          let K = `${o ? o.key : "FUT|" + e}#DLV${this._deliverySeq++}`, J = F === "physical" && N === "physical" ? A((O.entryPrice + k.entryPrice) * 0.5) : l;
          F === "physical" && N === "physical" && (E += w);
          let Q = { id: k.ownerId, name: this.getParticipantName(k.ownerId), role: this.getParticipantRoleLabel(k.ownerId) }, X = { id: O.ownerId, name: this.getParticipantName(O.ownerId), role: this.getParticipantRoleLabel(O.ownerId) };
          O.isPlayer ? (this.game?.applyPlayerDeliverySettlement?.(O.pos, w, J, F, Q, K, Y, O.ownerId), F === "physical" ? (O.deliveredQty += w, O.hadPhysical || (O.hadPhysical = true, m += 1)) : F === "default_close" ? (O.defaultQty += w, O.hadDefault || (O.hadDefault = true, S += 1)) : F === "self_offset" ? O.selfOffsetQty += w : O.cashSettleQty += w) : z(O, w, F), k.isPlayer ? (this.game?.applyPlayerDeliverySettlement?.(k.pos, w, J, N, X, K, Y, k.ownerId), N === "physical" ? (k.deliveredQty += w, k.hadPhysical || (k.hadPhysical = true, m += 1)) : N === "default_close" ? (k.defaultQty += w, k.hadDefault || (k.hadDefault = true, S += 1)) : N === "self_offset" ? k.selfOffsetQty += w : k.cashSettleQty += w) : z(k, w, N), $(O.ownerId, k.ownerId, w, Y, j, J, K);
        }, "L"), B = /* @__PURE__ */ __name((O, k, w, F, N, Y, j, K) => {
          for (let J = 0; J < O.length; J++) {
            let Q = O[J];
            for (; Q[k] > 0; ) {
              let X = w.findIndex((fe) => fe[F] > 0 && fe.ownerId !== Q.ownerId), Z = false;
              if (X < 0 && (X = w.findIndex((fe) => fe[F] > 0), Z = X >= 0), X < 0) break;
              let re = w[X], ae = Math.min(Q[k], re[F]);
              Q[k] -= ae, re[F] -= ae, Q.qty -= ae, re.qty -= ae, L(Q, re, ae, Z ? "self_offset" : N, Z ? "self_offset" : Y, Z ? "DELIVERY_SELF_OFFSET" : j, Z ? "\u540C\u6237\u5BF9\u51B2\u7ED3\u7B97" : K);
            }
          }
        }, "B");
        B(u, "deliverableRem", d, "deliverableRem", "physical", "physical", "DELIVERY_PHYSICAL", "\u5B9E\u7269\u4EA4\u5272"), B(u, "excessRem", d, "excessRem", "default_close", "default_close", "DELIVERY_DEFAULT_CLOSE", "\u4EA4\u5272\u8FDD\u7EA6\u5F3A\u5E73"), B(u, "deliverableRem", d, "excessRem", "cash_settle", "default_close", "DELIVERY_DEFAULT_CLOSE", "\u7A7A\u5934\u8FDD\u7EA6\u7ED3\u7B97"), B(u, "excessRem", d, "deliverableRem", "default_close", "cash_settle", "DELIVERY_DEFAULT_CLOSE", "\u591A\u5934\u8FDD\u7EA6\u7ED3\u7B97");
        let W = /* @__PURE__ */ __name((O, k) => {
          let w = { id: "INSURANCE_FUND", name: this.getParticipantName("INSURANCE_FUND"), role: this.getParticipantRoleLabel("INSURANCE_FUND") };
          for (let F = 0; F < O.length; F++) {
            let N = O[F];
            for (let Y of ["deliverableRem", "excessRem"]) for (; N[Y] > 0; ) {
              let j = N[Y];
              N[Y] = 0, N.qty -= j;
              let K = Y === "deliverableRem", J = K ? "physical" : "default_close", Q = `${o ? o.key : "FUT|" + e}#DLV${this._deliverySeq++}`, X = K ? "DELIVERY_PHYSICAL" : "DELIVERY_DEFAULT_CLOSE", Z = K ? "\u51C6\u5907\u91D1\u4EA4\u5272\u63A5\u7BA1" : "\u51C6\u5907\u91D1\u8FDD\u7EA6\u5F3A\u5E73";
              N.isPlayer ? (this.game?.applyPlayerDeliverySettlement?.(N.pos, j, l, J, w, Q, X, N.ownerId), K ? (E += j, N.deliveredQty += j, N.hadPhysical || (N.hadPhysical = true, m += 1)) : (N.defaultQty += j, N.hadDefault || (N.hadDefault = true, S += 1))) : (z(N, j, J), K && (E += j)), $(k ? N.ownerId : "INSURANCE_FUND", k ? "INSURANCE_FUND" : N.ownerId, j, X, Z, l, Q);
            }
          }
        }, "W");
        W(u, true), W(d, false);
        for (let O of u.concat(d)) {
          if (O.isPlayer) continue;
          let k = [];
          O.deliveredQty > 0 && k.push(`${O.side === "long" ? "\u591A\u5934" : "\u7A7A\u5934"}\u5B9E\u7269\u4EA4\u5272 ${O.deliveredQty}kg`), O.defaultQty > 0 && k.push(`${O.side === "long" ? "\u591A\u5934" : "\u7A7A\u5934"}\u8FDD\u7EA6\u5F3A\u5E73 ${O.defaultQty}kg\uFF085%\u8D39\uFF09`), O.cashSettleQty > 0 && k.push(`\u5BF9\u624B\u8FDD\u7EA6\u73B0\u91D1\u7ED3\u7B97 ${O.cashSettleQty}kg`), O.selfOffsetQty > 0 && k.push(`\u540C\u6237\u5BF9\u51B2\u7ED3\u7B97 ${O.selfOffsetQty}kg`);
          let w = { ts: Date.now(), agentId: O.ownerId, name: O.ag.name, type: te[O.ag.type] || O.ag.type, prodId: e, side: O.side, qty: O.origQty, spotIndex: l, detail: k.join("\uFF1B"), kind: O.hadDefault ? "DELIVERY_DEFAULT" : "DELIVERY_PHYSICAL" };
          this.liquidationFeed.unshift(w), this.liquidationFeed.length > 80 && this.liquidationFeed.pop(), this.game.onAgentDelivery?.(w);
        }
        return this.futuresState[e] && (this.futuresState[e].oi = this.getFuturesPositionTotals(e).oi), D > 0 && o && (o.lastTradePrice = l), y.size > 0 && (typeof this.game?.onPlayerDeliverySettled == "function" ? this.game.onPlayerDeliverySettled(Array.from(y)) : (this.game?._syncFuturesOrdersState?.(), this.game?.markDirty?.("cash", "futures", "warehouse", "finance", "news"))), this._syncAllPricesToGame(), { physicalCount: m, defaultCount: S, preDeliveryReduceCount: 0, deliveredQty: E, settledLegs: D };
      }
      processAgentFuturesDelivery() {
        let e = 0, s = 0, o = 0, a = 0, l = 0, u = Object.keys(this.futBooks);
        for (let d = 0; d < u.length; d++) {
          let y = u[d], f = this.getContractDeliveryInfo(y);
          if (f.isDeliveryDay) {
            let g = this._settleExpiredFuturesContract(y);
            e += g.physicalCount, s += g.defaultCount, a += g.deliveredQty, l += g.settledLegs;
          } else if (f.daysLeft >= 1 && f.daysLeft <= 3) {
            let g = this.runEveryTickDeliveryGuard([y]);
            o += g.preDeliveryReduceCount, l += g.settledCount;
          }
        }
        return { physicalCount: e, defaultCount: s, preDeliveryReduceCount: o, deliveredQty: a, settledLegs: l };
      }
      _checkAgentLiquidationsAndBankruptcy() {
        let e = false;
        this.agents.forEach((s) => {
          if (s.status === "BANKRUPT") return;
          Object.entries({ ...s.futPositions }).forEach(([l, u]) => {
            if (!u || u.qty <= 0 || u.liquidating) return;
            let d = this.futBooks[l];
            if (!d) return;
            let y = d.lastTradePrice || this.futuresState[l]?.price || u.entryPrice, f = (y - u.entryPrice) * u.qty * (u.side === "long" ? 1 : -1), g = u.margin + f, b = y * u.qty * u.maintRate;
            if (g <= b) {
              d.cancelByOwner(s.agentId, null, null, "LIQ_CANCEL"), u.lockedQty = 0, u.liquidating = true;
              let P = u.side === "long" ? "sell" : "buy", C = this._submitAgentFutOrder(s, l, { side: P, type: "MARKET", tif: "GTC", qty: u.qty, positionAction: "close", isLiquidation: true });
              if (C) {
                s.liquidationCount += 1;
                let v = { ts: Date.now(), agentId: s.agentId, name: s.name, type: te[s.type] || s.type, prodId: l, side: u.side, qty: C.filled || u.qty, remaining: C.remaining || 0, price: C.avgPrice || y, markPrice: y, remainingCash: Math.round(s.cash), kind: "LIQUIDATION" };
                this.liquidationFeed.unshift(v), this.liquidationFeed.length > 80 && this.liquidationFeed.pop(), this.game.onAgentLiquidation?.(v);
              }
            }
          });
          let o = s.computeEquity((l, u) => this._getSpotRefPrice(l, u), (l) => this._getMarkPrice(l)), a = Object.keys(s.futPositions).length > 0;
          if (o < 20 && !a) {
            Object.values(this.spotBooks).forEach((u) => u.cancelByOwner(s.agentId, null, null, "BANKRUPT")), Object.values(this.futBooks).forEach((u) => u.cancelByOwner(s.agentId, null, null, "BANKRUPT")), s.status = "BANKRUPT", s.bankruptAt = Date.now(), s.lastAction = "\u8D44\u91D1\u67AF\u7AED \xB7 \u5DF2\u7834\u4EA7\u9000\u51FA", e = true;
            let l = { ts: Date.now(), agentId: s.agentId, name: s.name, type: te[s.type] || s.type, equity: Math.round(o), kind: "BANKRUPT" };
            this.liquidationFeed.unshift(l), this.liquidationFeed.length > 80 && this.liquidationFeed.pop(), this.game.onAgentBankrupt?.(l);
          }
        }), e && this._rebuildIndexes();
      }
      _multiMarketSpotAnchor(e) {
        let s = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [], o = 0, a = 0;
        return s.forEach((l) => {
          let u = this.spotBooks[this._bookKey(l.id, e)];
          if (!u || u.lastTradePrice == null) return;
          let d = 1 + Math.log10(1 + (u.dayVolume || 0)), y = l.id === "port" ? 1.35 : l.id === "city" ? 1.2 : l.id === "factory" ? 1.1 : 1;
          o += u.lastTradePrice * d * y, a += d * y;
        }), a > 0 ? o / a : null;
      }
      _updateAllMarkPrices() {
        Object.keys(this.futBooks).forEach((e) => {
          let s = this.futBooks[e], o = this.futuresState[e];
          if (!s || !o) return;
          let a = A(s.lastTradePrice || o.price || 15);
          o.price = a, o.markPrice = a, o.indexPrice = null, o.basis = 0, o.basisEMA = 0, s.updateMarkPrice(a, null);
        });
      }
      simulateSpotOrder(e, s, o, a, l = {}, u = "PLAYER") {
        let d = this.spotBooks[this._bookKey(e, s)];
        return d ? d.simulateOrder(o, a, { ...l, ownerId: u }) : null;
      }
      simulateMarketOrder(e, s, o, a, l = "PLAYER") {
        return this.simulateSpotOrder(e, s, o, a, { type: "MARKET" }, l);
      }
      submitPlayerSpotOrder(e, s, o, a = "PLAYER") {
        if (this.isProductMarketClosed(s)) return { ok: false, status: "REJECTED_MARKET_CLOSED", reason: "\u8BE5\u5546\u54C1\u5E02\u573A\u4EA4\u6613\u5DF2\u6682\u65F6\u5173\u95ED", filled: 0, remaining: o?.qty || 0, fills: [] };
        let l = this.spotBooks[this._bookKey(e, s)];
        if (!l) return { ok: false, reason: "\u65E0\u5BF9\u5E94\u73B0\u8D27\u8BA2\u5355\u7C3F" };
        let u = a || "PLAYER", d = l.submitOrder({ ...o, ownerId: u, agentId: u, marketId: e, productId: s, isPlayer: true, ts: this.simTimeMs, realTs: this._currentRealTs || Date.now() });
        return d.order && d.order.remaining > 0 && d.order.tif !== "IOC" && !this.playerOrders.some((y) => y.orderId === d.order.orderId) && this.playerOrders.push(d.order), this.playerOrders = this.playerOrders.filter((y) => y.remaining > 0), this._updateAllMarkPrices(), this._checkAgentLiquidationsAndBankruptcy(), this._syncAllPricesToGame(), d;
      }
      submitPlayerSpotStopOrder(e, s, o, a = "PLAYER") {
        if (this.isProductMarketClosed(s)) return { ok: false, status: "REJECTED_MARKET_CLOSED", reason: "\u8BE5\u5546\u54C1\u5E02\u573A\u4EA4\u6613\u5DF2\u6682\u65F6\u5173\u95ED", filled: 0, remaining: o?.qty || 0, fills: [] };
        let l = this.spotBooks[this._bookKey(e, s)], u = a || "PLAYER";
        return l ? l.placeStopOrder({ ...o, ownerId: u, marketId: e, productId: s, isPlayer: true, ts: this.simTimeMs }) : { ok: false, reason: "\u65E0\u5BF9\u5E94\u73B0\u8D27\u8BA2\u5355\u7C3F" };
      }
      cancelPlayerSpotOrder(e, s = null) {
        let o = null;
        return Object.values(this.spotBooks).forEach((a) => {
          if (!o) {
            if (s) {
              let l = [...a.bids, ...a.asks, ...a.pendingMarketOrders].find((u) => u && u.orderId === e);
              if (l && l.ownerId !== s) return;
            }
            o = a.cancelOrder(e, "USER");
          }
        }), this.playerOrders = this.playerOrders.filter((a) => a.remaining > 0 && a.orderId !== e), o;
      }
      cancelPlayerOrder(e, s = null) {
        return this.cancelPlayerSpotOrder(e, s);
      }
      cancelPlayerSpotStopOrder(e, s = null) {
        let o = null;
        return Object.values(this.spotBooks).forEach((a) => {
          if (!o) {
            if (s) {
              let l = a.stopOrders.find((u) => u && u.orderId === e);
              if (l && l.ownerId !== s) return;
            }
            o = a.cancelStopOrder(e, "USER");
          }
        }), o;
      }
      simulateFuturesOrder(e, s, o, a = {}, l = "PLAYER") {
        let u = this.futBooks[e];
        return u ? u.simulateOrder(s, o, { ...a, ownerId: l }) : null;
      }
      submitPlayerFuturesOrder(e, s, o = "PLAYER") {
        if (this.isProductMarketClosed(e)) return { ok: false, status: "REJECTED_MARKET_CLOSED", reason: "\u8BE5\u5546\u54C1\u5E02\u573A\u4EA4\u6613\u5DF2\u6682\u65F6\u5173\u95ED", filled: 0, remaining: s?.qty || 0, fills: [] };
        let a = o || "PLAYER";
        if ((s?.positionAction || "open") !== "close") {
          let d = this.getContractDeliveryInfo(e);
          if (d.isDeliveryDay) return { ok: false, status: "REJECTED_DELIVERY_FREEZE", reason: "\u4EA4\u5272\u65E5\u7ED3\u7B97\u671F\u95F4\u7981\u6B62\u5F00\u65B0\u4ED3\uFF08\u4EC5\u5141\u8BB8\u5E73\u4ED3\uFF09", filled: 0, remaining: s?.qty || 0, fills: [] };
          if (d.isPreDeliveryStrict) {
            if (s?.side === "sell") {
              let y = Math.floor(Number(s?.qty) || 0);
              if (this.getPlayerFreeSpotForShortOpen(e, a) < y) return { ok: false, status: "REJECTED_PRE_DELIVERY_STOCK", reason: "\u8DDD\u79BB\u4EA4\u5272\u65E5\u4E0D\u8DB33\u5929\uFF0C\u505A\u7A7A\u5F00\u4ED3\u9700\u6301\u6709\u5BF9\u5E94\u6570\u91CF\u73B0\u8D27\uFF08\u53EF\u7528\u73B0\u8D27\u4E0D\u8DB3\uFF09", filled: 0, remaining: y, fills: [] };
            } else if ((Number(s?.marginRate) || 0) < 1) return { ok: false, status: "REJECTED_PRE_DELIVERY_MARGIN", reason: "\u8DDD\u79BB\u4EA4\u5272\u65E5\u4E0D\u8DB33\u5929\uFF0C\u505A\u591A\u5F00\u4ED3\u4FDD\u8BC1\u91D1\u7387\u5FC5\u987B\u5927\u4E8E\u6216\u7B49\u4E8E 100%", filled: 0, remaining: s?.qty || 0, fills: [] };
          }
        }
        let l = this.futBooks[e];
        if (!l) return { ok: false, reason: "\u65E0\u5BF9\u5E94\u671F\u8D27\u8BA2\u5355\u7C3F" };
        let u = l.submitOrder({ ...s, ownerId: a, agentId: a, productId: e, isPlayer: true, ts: this.simTimeMs, realTs: this._currentRealTs || Date.now() });
        return u.order && u.order.remaining > 0 && u.order.tif !== "IOC" && !this.playerFutOrders.some((d) => d.orderId === u.order.orderId) && this.playerFutOrders.push(u.order), this.playerFutOrders = this.playerFutOrders.filter((d) => d.remaining > 0), this._updateAllMarkPrices(), this._checkAgentLiquidationsAndBankruptcy(), this._syncAllPricesToGame(), u;
      }
      submitPlayerFuturesStopOrder(e, s, o = "PLAYER") {
        if (this.isProductMarketClosed(e)) return { ok: false, status: "REJECTED_MARKET_CLOSED", reason: "\u8BE5\u5546\u54C1\u5E02\u573A\u4EA4\u6613\u5DF2\u6682\u65F6\u5173\u95ED", filled: 0, remaining: s?.qty || 0, fills: [] };
        let a = o || "PLAYER";
        if ((s?.positionAction || "open") !== "close") {
          let u = this.getContractDeliveryInfo(e);
          if (u.isDeliveryDay) return { ok: false, status: "REJECTED_DELIVERY_FREEZE", reason: "\u4EA4\u5272\u65E5\u7ED3\u7B97\u671F\u95F4\u7981\u6B62\u5F00\u65B0\u4ED3\uFF08\u4EC5\u5141\u8BB8\u5E73\u4ED3\uFF09", filled: 0, remaining: s?.qty || 0, fills: [] };
          if (u.isPreDeliveryStrict) {
            if (s?.side === "sell") {
              let d = Math.floor(Number(s?.qty) || 0);
              if (this.getPlayerFreeSpotForShortOpen(e, a) < d) return { ok: false, status: "REJECTED_PRE_DELIVERY_STOCK", reason: "\u8DDD\u79BB\u4EA4\u5272\u65E5\u4E0D\u8DB33\u5929\uFF0C\u505A\u7A7A\u5F00\u4ED3\u9700\u6301\u6709\u5BF9\u5E94\u6570\u91CF\u73B0\u8D27\uFF08\u53EF\u7528\u73B0\u8D27\u4E0D\u8DB3\uFF09", filled: 0, remaining: d, fills: [] };
            } else if ((Number(s?.marginRate) || 0) < 1) return { ok: false, status: "REJECTED_PRE_DELIVERY_MARGIN", reason: "\u8DDD\u79BB\u4EA4\u5272\u65E5\u4E0D\u8DB33\u5929\uFF0C\u505A\u591A\u5F00\u4ED3\u4FDD\u8BC1\u91D1\u7387\u5FC5\u987B\u5927\u4E8E\u6216\u7B49\u4E8E 100%", filled: 0, remaining: s?.qty || 0, fills: [] };
          }
        }
        let l = this.futBooks[e];
        return l ? l.placeStopOrder({ ...s, ownerId: a, productId: e, isPlayer: true, ts: this.simTimeMs }) : { ok: false, reason: "\u65E0\u5BF9\u5E94\u671F\u8D27\u8BA2\u5355\u7C3F" };
      }
      cancelPlayerFuturesOrder(e, s = null) {
        let o = null;
        return Object.values(this.futBooks).forEach((a) => {
          if (!o) {
            if (s) {
              let l = [...a.bids, ...a.asks, ...a.pendingMarketOrders].find((u) => u && u.orderId === e);
              if (l && l.ownerId !== s) return;
            }
            o = a.cancelOrder(e, "USER");
          }
        }), o && (this.playerFutOrders = this.playerFutOrders.filter((a) => a.remaining > 0 && a.orderId !== e)), o;
      }
      cancelPlayerFuturesStopOrder(e, s = null) {
        let o = null;
        return Object.values(this.futBooks).forEach((a) => {
          if (!o) {
            if (s) {
              let l = a.stopOrders.find((u) => u && u.orderId === e);
              if (l && l.ownerId !== s) return;
            }
            o = a.cancelStopOrder(e, "USER");
          }
        }), o;
      }
      executeLiquidationOrder(e, s, o, a = "PLAYER", l = {}) {
        let u = this.futBooks[e];
        if (!u) return { ok: false, filled: 0, avgPrice: 0, remaining: o, fills: [] };
        let d = h(a), y = d && !l.usePlayerCallback, f = u.submitOrder({ ...l, ownerId: a, agentId: a, side: s, type: "MARKET", tif: "GTC", qty: o, productId: e, positionAction: "close", isLiquidation: true, _skipPlayerFillCallback: y, ts: this.simTimeMs, realTs: this._currentRealTs || Date.now() });
        return d && f.order && f.order.remaining > 0 && !this.playerFutOrders.some((g) => g.orderId === f.order.orderId) && this.playerFutOrders.push(f.order), this.playerFutOrders = this.playerFutOrders.filter((g) => g.remaining > 0), this._updateAllMarkPrices(), this._checkAgentLiquidationsAndBankruptcy(), this._syncAllPricesToGame(), f;
      }
      getAllSpotStopOrders(e = "PLAYER") {
        let s = [];
        return Object.values(this.spotBooks).forEach((o) => o.stopOrders.forEach((a) => {
          a.ownerId === e && s.push(a);
        })), s;
      }
      getAllFutStopOrders(e = "PLAYER") {
        let s = [];
        return Object.values(this.futBooks).forEach((o) => o.stopOrders.forEach((a) => {
          a.ownerId === e && s.push(a);
        })), s;
      }
      _getProdBaseCost(e) {
        let s = typeof CROPS_CONFIG < "u" ? CROPS_CONFIG[e] : null;
        if (s && s.basePrice > 0) return s.basePrice;
        let o = this.game?.getRawMarketPrice?.(e);
        return o > 0 ? o : 15;
      }
      _getSeasonPhase() {
        let s = (this._getToday() - 1) % 120 + 1;
        return s <= 20 ? "PLANTING" : s <= 70 ? "GROWING" : s <= 95 ? "HARVEST" : "OFF_SEASON";
      }
      computeElasticDemandMultiplier(e, s) {
        let o = Math.max(0.1, Number(s) || 15), a = x((Number(e) || o) / o, 0.1, 6), u = 0.25 + 0.75 * (1 / (1 + Math.exp(x(6.5 * (a - 2), -30, 30)))), y = 1 + 0.48 * (1 / (1 + Math.exp(x(11 * (a - 0.8), -30, 30))));
        return x(u * y, 0.25, 1.48);
      }
      computeCostOfCarryFairPrice(e, s, o = 5) {
        let a = Math.max(0.05, Number(s) || 15), l = Math.max(0, Number(o) || 0), u = a * 35e-5, d = a * 5e-4 * l, y = a * 1e-4 * l;
        return A(a + u * l + d + y);
      }
      _collectToTreasury(e, s, o) {
        if (!e || !this.macroMonetary || !Number.isFinite(s) || s <= 0) return 0;
        let a = Math.min(e.cash, s);
        return a <= 0 ? 0 : (e.cash = Math.max(0, e.cash - a), this.macroMonetary.treasuryCash += a, o === "fee" ? this.macroMonetary.totalFeesCollected += a : o === "storage" ? this.macroMonetary.totalStorageFees += a : o === "interest" ? this.macroMonetary.totalInterestCollected += a : o === "tax" ? this.macroMonetary.totalTaxesCollected += a : o === "whale" && (this.macroMonetary.whaleExtractions += 1, this.macroMonetary.totalWhaleExtractedCash += a), a);
      }
      _disburseFromTreasury(e, s) {
        if (!e || !this.macroMonetary || !Number.isFinite(s) || s <= 0) return 0;
        let o = Math.min(this.macroMonetary.treasuryCash, s);
        return o <= 0 ? 0 : (this.macroMonetary.treasuryCash -= o, e.cash += o, o);
      }
      _updateStockToUseDays(e = "wheat") {
        let s = 0;
        for (let l = 0; l < this.agents.length; l++) {
          let u = this.agents[l];
          u.status === "ACTIVE" && (s += u.inventory[e] || 0);
        }
        let o = Math.max(20, this.macroEnv?.dailyConsumption || 80), a = x(s / o, 1, 999);
        return this.macroEnv && (this.macroEnv.stockToUseDays = a), a;
      }
      _updateMacroEnvironmentOnDailyReset() {
        let e = this.macroEnv;
        if (!e) return;
        let s = this._macroPrng, o = this._getSeasonPhase();
        if (o === "PLANTING") e.rainfallIndex = x(0.52 + s.nextGaussian(0, 0.05), 0.15, 0.9), e.droughtIndex = x(0.1 + s.nextGaussian(0, 0.04), 0, 0.45), e.pestIndex = x(0.05 + s.nextGaussian(0, 0.02), 0, 0.25);
        else if (o === "GROWING") {
          e.rainfallIndex = x(e.rainfallIndex + 0.04 * (0.5 - e.rainfallIndex) + s.nextGaussian(0, 0.045), 0.05, 0.98);
          let u = x(0.65 - e.rainfallIndex, 0, 0.95);
          if (e.droughtIndex = x(e.droughtIndex * 0.85 + u * 0.15 + s.nextGaussian(0, 0.03), 0, 0.95), e.pestIndex = x(e.pestIndex * 0.88 + s.nextGaussian(6e-3, 0.02), 0, 0.85), s.next() < 0.18) {
            let d = s.next(), y = "";
            if (d < 0.38) {
              let f = 0.08 + s.next() * 0.16;
              e.droughtIndex = x(e.droughtIndex + f, 0, 0.95), y = f > 0.16 ? "\u4E3B\u4EA7\u533A\u906D\u9047\u9636\u6BB5\u6027\u65F1\u60C5\u9884\u8B66" : "\u4E3B\u4EA7\u533A\u964D\u96E8\u504F\u5C11\uFF0C\u5892\u60C5\u504F\u5E72";
            } else if (d < 0.72) {
              let f = 0.08 + s.next() * 0.14;
              e.rainfallIndex = x(e.rainfallIndex + f, 0.1, 0.95), e.droughtIndex = x(e.droughtIndex - f * 0.65, 0, 0.95), y = "\u4E3B\u4EA7\u533A\u8FCE\u6765\u5145\u6C9B\u964D\u96E8\uFF0C\u5355\u4EA7\u9884\u671F\u6539\u5584";
            } else {
              let f = 0.06 + s.next() * 0.14;
              e.pestIndex = x(e.pestIndex + f, 0, 0.85), y = "\u5C40\u90E8\u4EA7\u533A\u51FA\u73B0\u75C5\u866B\u5BB3\u9632\u6CBB\u901A\u62A5";
            }
            e.newsSeq += 1, e.macroNews.push({ newsId: e.newsSeq, day: this._getToday(), publishedTick: this.simTimeMs, season: o, trueYieldEstimate: e.trueYieldMultiplier, headline: y }), e.macroNews.length > 40 && e.macroNews.shift();
            try {
              this.game.addNews?.(`\u{1F326} \u6C14\u5019\u5B8F\u89C2\xB7${y}`, `\u5355\u4EA7\u9884\u671F ${(e.trueYieldMultiplier * 100).toFixed(1)}%`);
            } catch {
            }
          }
        }
        let a = Math.abs(e.rainfallIndex - 0.52) * 0.42;
        e.trueYieldMultiplier = +x(1.24 - a - e.droughtIndex * 0.34 - e.pestIndex * 0.25, 0.7, 1.25).toFixed(3), this.game.getAllFuturesProductIds().forEach((u) => {
          let d = this._getProdBaseCost(u), y = d * 1.18, f = e.intlRefPrices[u] || y, g = f * (1 + 0.03 * ((y - f) / y) + s.nextGaussian(0, 0.012));
          e.intlRefPrices[u] = A(x(g, d * 0.82, d * 1.85));
        });
      }
      _runTradeParityAndStateReserve(e) {
        if (this.isProductMarketClosed(e)) return;
        let s = this.macroEnv, o = this.macroMonetary;
        if (!s || !o) return;
        let a = this.spotBooks[this._bookKey("port", e)] || this.spotBooks[this._bookKey("local", e)];
        if (!a) return;
        let l = a.key.split("|")[0], u = a.lastTradePrice || this._getProdBaseCost(e), d = this._getProdBaseCost(e), y = s.intlRefPrices[e] || d * 1.18, f = d * 0.12, g = d * 0.16, b = y + f + g, P = Math.max(0.5, y - f);
        if (u > b && a.bestBid() != null) {
          let E = Math.max(a.limitDown || 0.05, A(u * 0.99)), D = Math.min(28, Math.max(4, Math.round((u - b) / Math.max(1, d) * 120))), $ = a.submitOrder({ ownerId: "EXTERNAL_TRADE", agentId: "EXTERNAL_TRADE", marketId: l, productId: e, side: "sell", type: "LIMIT", tif: "IOC", price: E, qty: D, ts: this.simTimeMs, realTs: Date.now() });
          $ && $.filled > 0 && (s.totalImports = (s.totalImports || 0) + $.filled);
        } else if (u < P && a.bestAsk() != null && o.treasuryCash > u * 20) {
          let E = Math.min(a.limitUp || 999999, A(u * 1.01)), D = Math.min(24, Math.max(4, Math.round((P - u) / Math.max(1, d) * 100))), $ = a.submitOrder({ ownerId: "EXTERNAL_TRADE", agentId: "EXTERNAL_TRADE", marketId: l, productId: e, side: "buy", type: "LIMIT", tif: "IOC", price: E, qty: D, ts: this.simTimeMs, realTs: Date.now() });
          $ && $.filled > 0 && (s.totalExports = (s.totalExports || 0) + $.filled);
        }
        let C = d * 0.85, v = d * 2.5, m = this._updateStockToUseDays(e), S = s.stateReserveStock[e] || 0;
        if (u < C && o.reserveCash >= u * 10 && a.bestAsk() != null) {
          let E = Math.min(40, Math.floor(o.reserveCash / Math.max(0.1, u * 1.05)));
          if (E >= 4) {
            let D = a.submitOrder({ ownerId: "STATE_RESERVE", agentId: "STATE_RESERVE", marketId: l, productId: e, side: "buy", type: "LIMIT", tif: "IOC", price: Math.min(a.limitUp || 999999, A(C * 1.04)), qty: E, ts: this.simTimeMs, realTs: Date.now() });
            if (D && D.filled > 0) {
              o.stateReserveBuys += 1;
              try {
                this.game.addNews?.("\u{1F3DB} \u56FD\u50A8\u5C40\u6536\u50A8\u6258\u5E95", `${e} \u8DCC\u7834\u4FDD\u62A4\u7EBF\uFF0C\u6536\u50A8 ${D.filled}kg`);
              } catch {
              }
            }
          }
        } else if (u > v && m < 22 && S >= 5 && a.bestBid() != null) {
          let E = Math.min(40, Math.floor(S)), D = a.submitOrder({ ownerId: "STATE_RESERVE", agentId: "STATE_RESERVE", marketId: l, productId: e, side: "sell", type: "LIMIT", tif: "IOC", price: Math.max(a.limitDown || 0.05, A(v * 0.96)), qty: E, ts: this.simTimeMs, realTs: Date.now() });
          if (D && D.filled > 0) {
            o.stateReserveSells += 1;
            try {
              this.game.addNews?.("\u{1F3DB} \u56FD\u50A8\u5C40\u629B\u50A8\u5E73\u6291", `${e} \u9AD8\u4F4D\u7D27\u7F3A\uFF0C\u629B\u50A8\u9648\u7CAE ${D.filled}kg`);
            } catch {
            }
          }
        }
      }
      _updateSteppedMarginBrake(e, s, o) {
        let a = this.futuresState[e];
        if (!a || !(o > 0)) return;
        let l = [0.1, 0.2, 0.3], u = (s - o) / o;
        if (u >= 0.07 ? (a.consecutiveBigUpDays = (a.consecutiveBigUpDays || 0) + 1, a.consecutiveBigDownDays = 0, a.calmDays = 0) : u <= -0.07 ? (a.consecutiveBigDownDays = (a.consecutiveBigDownDays || 0) + 1, a.consecutiveBigUpDays = 0, a.calmDays = 0) : (a.consecutiveBigUpDays = 0, a.consecutiveBigDownDays = 0, a.calmDays = (a.calmDays || 0) + 1), (a.consecutiveBigUpDays >= 2 || a.consecutiveBigDownDays >= 2) && (a.marginStepIndex || 0) < l.length - 1) {
          a.marginStepIndex = (a.marginStepIndex || 0) + 1, a.dynamicMarginRate = l[a.marginStepIndex], a.consecutiveBigUpDays = 0, a.consecutiveBigDownDays = 0, this.macroMonetary && (this.macroMonetary.marginBrakeTriggers += 1);
          try {
            this.game.addNews?.("\u26A0\uFE0F \u9636\u68AF\u63D0\u4FDD\u5239\u8F66", `${e} \u8FDE\u7EED\u5F02\u52A8\uFF0C\u6700\u4F4E\u4FDD\u8BC1\u91D1\u63D0\u81F3 ${Math.round(a.dynamicMarginRate * 100)}%`);
          } catch {
          }
        } else (a.marginStepIndex || 0) > 0 && a.calmDays >= 3 && (a.marginStepIndex -= 1, a.dynamicMarginRate = l[a.marginStepIndex], a.calmDays = 0);
      }
      _extractWhaleProfits() {
        let e = /* @__PURE__ */ __name((l, u) => this._getSpotRefPrice(l, u), "e"), s = /* @__PURE__ */ __name((l) => this._getMarkPrice(l), "s"), o = 0, a = /* @__PURE__ */ new Set(["fund", "retail", "cta", "hedge_fund", "hft", "market_maker"]);
        for (let l = 0; l < this.agents.length; l++) {
          let u = this.agents[l];
          if (u.status !== "ACTIVE" || !a.has(u.type)) continue;
          let d = u.computeEquity(e, s);
          if (d > u.initialCapital * 2) {
            let y = (d - u.initialCapital) * 0.25, f = this._collectToTreasury(u, y, "whale");
            f > 0 && (u.lastAction = `\u76C8\u5229\u5927\u6237\u5F3A\u5236\u63D0\u73B0 \xA5${Math.round(f)}`, o += 1);
          }
        }
        return o;
      }
      _spawnEvolutionarySpeculators() {
        let e = this.macroMonetary;
        if (!e) return 0;
        let s = /* @__PURE__ */ new Set(["fund", "retail", "cta", "hedge_fund", "hft"]), o = this.agents.filter((v) => v.status === "BANKRUPT").length, a = this.agents.filter((v) => v.status === "ACTIVE" && s.has(v.type));
        if (o === 0 && a.length >= 88) return 0;
        let l = Math.min(3, Math.max(o > 0 ? 1 : 0, Math.floor(o * 0.35)));
        if (l <= 0) return 0;
        let u = /* @__PURE__ */ __name((v, m) => this._getSpotRefPrice(v, m), "u"), d = /* @__PURE__ */ __name((v) => this._getMarkPrice(v), "d"), y = a.map((v) => ({ ag: v, score: (v.computeSharpe ? v.computeSharpe() : 0) * 0.6 + (v.computeEquity(u, d) - v.initialCapital) / Math.max(1, v.initialCapital) * 0.4 })).sort((v, m) => m.score - v.score), f = y.slice(0, Math.max(1, Math.ceil(y.length * 0.2))).map((v) => v.ag), g = typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : [{ id: "local" }], b = ["fundamental", "trend", "mean_reversion", "noise"], P = this._macroPrng, C = 0;
        for (let v = 0; v < l; v++) {
          let m = c;
          if (e.treasuryCash < m * 2) break;
          let S = g[Math.floor(P.next() * g.length)] || { id: "local" }, E = this._entrantSeq++, D = f.length > 0 && P.next() < 0.5, $ = D ? f[Math.floor(P.next() * f.length)] : null, z = $ ? $.specSubtype : b[Math.floor(P.next() * b.length)], L = Math.min(m, e.treasuryCash * 0.1);
          e.treasuryCash -= L;
          let B = new he(`evo_spec_${E}`, P.next() < 0.4 ? "fund" : "retail", D ? `\u8FDB\u5316\u4EA4\u6613\u8005#${E}` : `\u65B0\u9510\u6295\u673A\u8005#${E}`, L, S.id, { style: z, specSubtype: z, newsDelayTicks: $ ? Math.max(200, Math.round($.newsDelayTicks + P.nextGaussian(0, 600))) : Math.round(400 + P.next() * 3500), estimationNoiseStd: $ ? x($.estimationNoiseStd + P.nextGaussian(0, 0.015), 0.01, 0.14) : 0.02 + P.next() * 0.07, specParams: $ && $.specParams ? { fomoThreshold: x($.specParams.fomoThreshold + P.nextGaussian(0, 5e-3), 0.015, 0.06), herdSusceptibility: x($.specParams.herdSusceptibility + P.nextGaussian(0, 0.06), 0.05, 0.7), riskScale: x($.specParams.riskScale + P.nextGaussian(0, 0.06), 0.5, 1.5) } : { fomoThreshold: 0.02 + P.next() * 0.03, herdSusceptibility: 0.15 + P.next() * 0.45, riskScale: 0.8 + P.next() * 0.4 } });
          this._registerAgent(B, false), e.specSpawns += 1, C += 1;
        }
        return C > 0 && this._rebuildIndexes(), C;
      }
      onDailyReset() {
        let e = this._getToday(), s = this.game.state?.weather?.growthMod || this.game.state?.weather?.growthBonus || 1, o = typeof SEASONS < "u" && this.game.state?.time ? SEASONS[this.game.state.time.seasonIndex] : "\u6625", a = /* @__PURE__ */ __name((m, S) => this._getSpotRefPrice(m, S), "a"), l = /* @__PURE__ */ __name((m) => this._getMarkPrice(m), "l");
        this._updateMacroEnvironmentOnDailyReset();
        let u = this.macroEnv?.trueYieldMultiplier || 1;
        this.processAgentFuturesDelivery(), this._unwindPreDeliveryLiquidations(), this._checkAgentLiquidationsAndBankruptcy();
        let d = this.game.currentFutureProductId || "wheat", y = this.game.state?.weather || {}, f = y.waterLoss != null ? y.waterLoss : 12, g = y.rain || 0, b = y.pestRisk != null ? y.pestRisk : 0.1, P = typeof CROPS_CONFIG < "u";
        this.agents.forEach((m) => {
          if (m.status !== "ACTIVE") return;
          let S = Array.isArray(m.plots) ? m.plots : [], E = S.some((k) => !!k.crop);
          if (!m.canPlant && !E) return;
          if (m.loanBalance > 0) {
            let k = m.loanBalance * 25e-5, w = this._collectToTreasury(m, k, "interest");
            w < k && (m.loanBalance += k - w);
          }
          let D = 0, $ = 0, z = 0, L = 0, B = 0;
          for (let k = 0; k < S.length; k++) {
            let w = S[k];
            if (w.soilWater = x(Math.round(w.soilWater - f + g), 0, 100), Math.random() < 0.22 && (w.weeds = Math.min(100, (w.weeds || 0) + 5 + Math.floor(Math.random() * 15))), Math.random() < b && (w.pests = Math.min(100, (w.pests || 0) + 8 + Math.floor(Math.random() * 20))), w.crop) {
              let F = this._calcCropDeathProb(w, y);
              if (F > 0 && Math.random() < F) {
                w.crop = null, m.cropsDied = (m.cropsDied || 0) + 1, z += 1;
                continue;
              }
              let N = P ? CROPS_CONFIG[w.crop.cropId] : null, Y = N?.waterNeed || 40, j = N?.fertilizerNeed || 40, K = N?.baseGrowthRate || 20, J = N?.baseYield || 45, Q = N?.suitableSeasons ? N.suitableSeasons.includes(o) : true, X = w.soilWater >= Y ? 1.2 : w.soilWater < 20 ? 0.75 : 0.9, Z = w.soilFertility >= j ? 1.15 : w.soilFertility < 30 ? 0.8 : 0.95, re = w.weeds > 40 ? 0.85 : 1, ae = w.pests > 30 ? 0.8 : 1, fe = Q ? 1.1 : 0.7;
              if (w.crop.stage !== "mature") {
                let H = K * X * Z * re * ae * s * fe;
                w.crop.growth = Math.min(100, +(w.crop.growth + H).toFixed(1)), w.crop.growth >= 100 ? w.crop.stage = "mature" : w.crop.growth > 60 ? w.crop.stage = "fruiting" : w.crop.growth > 25 ? w.crop.stage = "sprout" : w.crop.stage = "seed";
              } else w.crop.harvestWaitDays = (w.crop.harvestWaitDays || 0) + 1, w.crop.harvestWaitDays > 3 && (w.crop.careScore = Math.max(10, w.crop.careScore - 4));
              if (w.soilWater >= Y && w.weeds === 0 && w.pests === 0 ? w.crop.careScore = Math.min(100, (w.crop.careScore || 80) + 4) : (w.pests > 40 || w.soilWater < 15) && (w.crop.careScore = Math.max(20, (w.crop.careScore || 80) - 5)), w.soilFertility = Math.max(10, w.soilFertility - 2), w.crop.stage === "mature") {
                let H = Math.max(1, Math.round(J * (0.7 + w.soilFertility / 100 * 0.5) * (0.8 + w.crop.careScore / 100 * 0.4) * u * (0.95 + Math.random() * 0.1))), de = w.crop.cropId, Se = ((w.crop.seedCostPaid || N?.seedCost || 15) + (w.crop.careCostPaid || 0)) / Math.max(1, H), me = m.inventory[de] || 0, le = m.avgCost[de] || Se;
                m.inventory[de] = me + H, m.avgCost[de] = (me * le + H * Se) / Math.max(1, m.inventory[de]), m.harvestedTotal = (m.harvestedTotal || 0) + H;
                let ue = this._rollHarvestSeedDrop();
                if (ue > 0) {
                  let pe = "seed_" + de;
                  m.inventory[pe] = (m.inventory[pe] || 0) + ue, m.seedsHarvested = (m.seedsHarvested || 0) + ue, $ += ue;
                }
                D += H, L += 1, w.crop = null;
              } else B += 1;
            } else w.soilFertility < 95 && (w.soilFertility = Math.min(95, w.soilFertility + 1));
          }
          let W = m.canPlant ? this._farmerPlantAndCare(m, o, true) : { bought: 0, planted: 0 };
          B = S.filter((k) => !!k.crop).length;
          let O = Math.max(0, m.cash - this._getAgentDeliveryReservedCash(m));
          if (m.loanBalance > 0 && O > m.initialCapital * 0.5) {
            let k = Math.min(m.loanBalance, O - m.initialCapital * 0.4), w = this._collectToTreasury(m, k, "interest");
            m.loanBalance = Math.max(0, m.loanBalance - w);
          }
          m.lastAction = `\u8D2D\u79CD${W.bought}\xB7\u5728\u7530${B}/${S.length}\xB7\u719F\u6536${D}kg(${L}\u5757)\xB7\u8FD4\u79CD${$}${z ? `\xB7\u67AF\u6B7B${z}` : ""}`;
        });
        let C = 0;
        this.activeMerchants.concat(this.activeProcessors || []).forEach((m) => {
          if (m.status !== "ACTIVE") return;
          let S = this._getSpotRefPrice(d, m.homeMarket), E = this._getProdBaseCost(d), D = this.computeElasticDemandMultiplier(S, E), $ = Math.max(0, m.availInventory(d) - this._getAgentDeliveryReservedSpot(m, d)), z = m.type === "processor" ? 6 : 4, L = Math.max(1, Math.round(z * D)), B = Math.min($, L);
          if (B > 0) {
            m.inventory[d] = Math.max(0, (m.inventory[d] || 0) - B);
            let W = E * 1.48 + Math.max(0, (S - E) * 0.42), O = B * W;
            this._disburseFromTreasury(m, O);
            let k = B * E * 0.16;
            this._collectToTreasury(m, k, "fee");
            let w = O - k - B * S;
            w > 0 && this._collectToTreasury(m, w * 0.1, "tax"), C += B, m.type === "processor" && (m.lastAction = `\u52A0\u5DE5\u6D88\u8017 ${d} ${B}kg`);
          }
        }), this.macroEnv && C > 0 && (this.macroEnv.dailyConsumption = this.macroEnv.dailyConsumption * 0.8 + C * 0.2), this._updateStockToUseDays(d), this.agents.forEach((m) => {
          if (m.status === "ACTIVE") {
            let S = m.computeEquity(a, l), E = m.lastEquity || m.initialCapital || S;
            m.roiHistory || (m.roiHistory = []), m.roiHistory.push(x((S - E) / Math.max(1, E), -0.9, 3)), m.roiHistory.length > 40 && m.roiHistory.shift(), m.lastEquity = S;
          }
        }), e % 10 === 0 && this._extractWhaleProfits(), this._spawnEvolutionarySpeculators(), Object.values(this.spotBooks).forEach((m) => {
          let S = m.lastTradePrice || m.prevClose || 15;
          m.setPriceLimits(S, null, null), m.dayVolume = 0, m.dayTurnover = 0, m.dayHigh = S, m.dayLow = S;
        }), Object.entries(this.futBooks).forEach(([m, S]) => {
          let E = S.lastTradePrice || S.prevClose || 15, D = this.futuresState[m]?.previousPrice || E;
          this._updateSteppedMarginBrake(m, E, D), S.setPriceLimits(E, null, null), S.dayVolume = 0, S.dayTurnover = 0, S.dayHigh = E, S.dayLow = E, this.futuresState[m] && (this.futuresState[m].previousPrice = E);
        }), this._runTradeParityAndStateReserve(d), this.ensureFutBookDepth(d, Math.max(50, this.activeFutLevels || 50)), this._syncAllPricesToGame();
      }
      getMarketEcologySnapshot() {
        let e = this._getToday(), s = /* @__PURE__ */ __name((g, b) => this._getSpotRefPrice(g, b), "s"), o = /* @__PURE__ */ __name((g) => this._getMarkPrice(g), "o"), a = 0, l = 0, u = 0, d = 0, y = 0, f = this.agents.map((g) => {
          let b = g.computeEquity(s, o), P = b - g.initialCapital, C = g.initialCapital > 0 ? P / g.initialCapital * 100 : 0;
          g.status === "BANKRUPT" ? l += 1 : a += 1, u += g.liquidationCount, d += g.cash + g.frozenCash, y += b;
          let v = Object.entries(g.inventory).filter(([, $]) => $ > 0).sort(($, z) => z[1] - $[1]).slice(0, 3).map(([$, z]) => ({ prodId: $, qty: z })), m = Object.entries(g.futPositions).map(([$, z]) => {
            let L = o($), B = (L - z.entryPrice) * z.qty * (z.side === "long" ? 1 : -1), W = Math.max(0, (z.deliveryDay || e + 5) - e);
            return { prodId: $, side: z.side, qty: z.qty, entryPrice: z.entryPrice, markPrice: L, liqPrice: z.liqPrice, margin: z.margin, upnl: Math.round(B), deliveryDay: z.deliveryDay, daysLeft: W };
          }), S = Array.isArray(g.plots) ? g.plots : [], E = S.filter(($) => !!$.crop).length, D = S.filter(($) => $.crop && $.crop.stage === "mature").length;
          return { agentId: g.agentId, name: g.name, type: g.type, style: g.style, typeLabel: te[g.type] || g.type, homeMarket: g.homeMarket, status: g.status, initialCapital: g.initialCapital, cash: Math.round(g.cash), frozenCash: Math.round(g.frozenCash), equity: Math.round(b), pnl: Math.round(P), roiPct: +C.toFixed(1), realizedPnL: Math.round(g.realizedPnL), liquidationCount: g.liquidationCount, deliveryCount: g.deliveryCount || 0, defaultCount: g.defaultCount || 0, tradeCount: g.tradeCount, canPlant: !!g.canPlant, farmPlots: g.farmPlots, plantedPlots: E, maturePlots: D, seedPurchases: g.seedPurchases || 0, seedsHarvested: g.seedsHarvested || 0, cropsDied: g.cropsDied || 0, harvestedTotal: g.harvestedTotal || 0, topInv: v, futPositions: m, lastAction: g.lastAction };
        });
        return { activeCount: a, bankruptCount: l, totalLiquidations: u, totalDeliveries: this.totalAgentDeliveries, totalDefaults: this.totalAgentDefaults, totalCash: Math.round(d), totalEquity: Math.round(y), insuranceFund: Math.round(this.game.state?.futures?.insuranceFund || 5e5), participants: f, liquidationFeed: this.liquidationFeed.slice(0, 30) };
      }
      _maybeSpawnRegionNews() {
        (typeof MARKETS_CONFIG < "u" ? MARKETS_CONFIG : []).forEach((s) => {
          let o = this.regionEvents[s.id];
          if (o && this.simTimeMs < o.expireAt || Math.random() > 9e-3) return;
          let a = ee[s.id] || ee.local, l = a[Math.floor(Math.random() * a.length)];
          this.regionEvents[s.id] = { title: l.title, bias: l.bias, vol: l.vol, desc: l.desc, expireAt: this.simTimeMs + 15e3 + Math.random() * 18e3 };
          try {
            this.game.addNews?.(`\u{1F3DB} ${s.name}\xB7${l.title}`, l.desc);
          } catch {
          }
        });
      }
      _syncAllPricesToGame() {
        let e = this.game;
        e?.state?.markets && (Object.entries(this.spotBooks).forEach(([s, o]) => {
          if (o.lastTradePrice == null) return;
          let [a, l] = s.split("|"), u = e.state.markets[a];
          if (!u?.currentPrices) return;
          u.currentPrices[l] = o.lastTradePrice;
          let d = o.totalQty("buy"), y = o.totalQty("sell");
          u.status[l] = o.isLimitUpLocked() ? "limit_up" : o.isLimitDownLocked() ? "limit_down" : d > y * 1.25 ? "hot" : y > d * 1.25 ? "weak" : "normal";
        }), e.state.futures || (e.state.futures = { quotes: {}, available: [], positions: [], holdings: [], cashSettlement: 0 }), e.state.futures.quotes || (e.state.futures.quotes = {}), Object.keys(this.futBooks).forEach((s) => {
          let o = this.futuresState[s], a = this.futBooks[s];
          if (!o || a.lastTradePrice == null) return;
          let l = e.state.futures.quotes[s];
          if (l) {
            let u = this.getContractDeliveryInfo(s);
            l.price = a.lastTradePrice, l.markPrice = a.lastTradePrice, l.indexPrice = null, l.limitUp = a.limitUp, l.limitDown = a.limitDown, l.volume = o.volume || a.dayVolume || l.volume || 0, l.openInterest = o.oi, l.basis = 0, l.dynamicMarginRate = o.dynamicMarginRate || 0.1, l.marginStepIndex = o.marginStepIndex || 0, l.deliveryDay = u.deliveryDay, l.daysLeft = u.daysLeft, l.openFrozen = u.isOpenFrozen, l.preDeliveryStrict = u.isPreDeliveryStrict;
          }
        }), e.state.futures.available = Object.values(e.state.futures.quotes), this.playerOrders = this.playerOrders.filter((s) => s.remaining > 0), this.playerFutOrders = this.playerFutOrders.filter((s) => s.remaining > 0));
      }
      _recordTradeKline(e, s, o) {
        this.tickKlines[e] || (this.tickKlines[e] = { "1s": [], "5s": [], "10s": [] });
        let a = this._currentRealTs || Date.now(), l = e.startsWith("FUT|") ? e : `SPOT|${e}`;
        [{ name: "1s", ms: 1e3, max: 600 }, { name: "5s", ms: 5e3, max: 600 }, { name: "10s", ms: 1e4, max: 600 }].forEach(({ name: u, ms: d, max: y }) => {
          let f = this.tickKlines[e][u], g = Math.floor(a / d) * d, b = f.length ? f[f.length - 1] : null;
          if (!b || b.ts !== g) {
            let P = b ? b.close : s;
            b = { open: P, high: Math.max(P, s), low: Math.min(P, s), close: s, volume: o, ts: g }, f.push(b), f.length > y && f.shift();
          } else b.high = Math.max(b.high, s), b.low = Math.min(b.low, s), b.close = s, b.volume += o;
          this.game?.onKlineBarUpdated?.(l, u, b);
        });
      }
      importTickKlines(e) {
        if (!(!e || typeof e != "object")) for (let [s, o] of Object.entries(e)) {
          let a = s.startsWith("SPOT|") ? s.slice(5) : s;
          if (this.tickKlines[a] || (this.tickKlines[a] = { "1s": [], "5s": [], "10s": [] }), !(!o || typeof o != "object")) for (let l of ["1s", "5s", "10s"]) {
            let u = o[l];
            Array.isArray(u) && u.length > 0 && (this.tickKlines[a][l] = u.slice(-600));
          }
        }
      }
      getTickKlines(e, s, o) {
        let a = this.tickKlines[this._bookKey(e, s)];
        return a ? a[o] || a["1s"] || [] : [];
      }
      getFutTickKlines(e, s) {
        let o = this.tickKlines["FUT|" + e];
        return o ? o[s] || o["1s"] || [] : [];
      }
      getOrderBookSnapshot(e, s, o = 50, a = "PLAYER") {
        let l = this.spotBooks[this._bookKey(e, s)], u = Math.max(1, Math.min(r, Number(o) || 50)), d = this.isProductMarketClosed(s);
        if (!l) return { bids: [], asks: [], maxLevels: r, bidLevels: 0, askLevels: 0, last: null, bidQty: 0, askQty: 0, trades: [], imbalance: 0.5, limitUp: null, limitDown: null, isLimitUpLocked: false, isLimitDownLocked: false, marketClosed: d, spread: null };
        let y = a || "PLAYER", f = l.depth("buy", u, y), g = l.depth("sell", u, y);
        return { bids: f, asks: g, maxLevels: r, bidLevels: l.countDistinctLevels("buy", r), askLevels: l.countDistinctLevels("sell", r), last: l.lastTradePrice, lastQty: l.lastTradeQty, bestBid: l.bestBid(), bestAsk: l.bestAsk(), spread: l.spread(), bidQty: l.totalQty("buy"), askQty: l.totalQty("sell"), imbalance: l.imbalance(5), limitUp: l.limitUp, limitDown: l.limitDown, prevClose: l.prevClose, isLimitUpLocked: l.isLimitUpLocked(), isLimitDownLocked: l.isLimitDownLocked(), marketClosed: d, trades: l.trades.slice(-14).reverse() };
      }
      getFuturesBookSnapshot(e, s = 50, o = "PLAYER") {
        let a = this.futBooks[e], l = this.futuresState[e] || {}, u = Math.max(1, Math.min(r, Number(s) || 50)), d = this.isProductMarketClosed(e), y = this.getContractDeliveryInfo(e);
        if (!a) return { bids: [], asks: [], maxLevels: r, bidLevels: 0, askLevels: 0, last: null, bidQty: 0, askQty: 0, trades: [], basis: 0, markPrice: null, indexPrice: null, imbalance: 0.5, limitUp: null, limitDown: null, isLimitUpLocked: false, isLimitDownLocked: false, marketClosed: d, openFrozen: y.isOpenFrozen, preDeliveryStrict: y.isPreDeliveryStrict, deliveryDay: y.deliveryDay, daysLeft: y.daysLeft, oi: 0 };
        let f = o || "PLAYER", g = a.depth("buy", u, f), b = a.depth("sell", u, f);
        return { bids: g, asks: b, maxLevels: r, bidLevels: a.countDistinctLevels("buy", r), askLevels: a.countDistinctLevels("sell", r), last: a.lastTradePrice, lastQty: a.lastTradeQty, bestBid: a.bestBid(), bestAsk: a.bestAsk(), spread: a.spread(), bidQty: a.totalQty("buy"), askQty: a.totalQty("sell"), imbalance: a.imbalance(5), markPrice: a.lastTradePrice, indexPrice: null, limitUp: a.limitUp, limitDown: a.limitDown, prevClose: a.prevClose, oi: l.oi || 0, isLimitUpLocked: a.isLimitUpLocked(), isLimitDownLocked: a.isLimitDownLocked(), marketClosed: d, openFrozen: y.isOpenFrozen, preDeliveryStrict: y.isPreDeliveryStrict, deliveryDay: y.deliveryDay, daysLeft: y.daysLeft, trades: a.trades.slice(-14).reverse(), basis: 0, dynamicMarginRate: l.dynamicMarginRate || 0.1, marginStepIndex: l.marginStepIndex || 0 };
      }
      getMacroSnapshot(e = "wheat") {
        let s = this.macroEnv || {}, o = this.macroMonetary || {}, a = this.futuresState[e] || {}, l = this._multiMarketSpotAnchor(e) || this.game?.getRawMarketPrice?.(e) || 15, u = this._getProdBaseCost(e), d = Math.round(s.stateReserveStock && s.stateReserveStock[e] || 0);
        return { seasonPhase: this._getSeasonPhase(), yieldMult: +(s.trueYieldMultiplier ?? 1).toFixed(3), rainfallIndex: +(s.rainfallIndex ?? 0.52).toFixed(2), droughtIndex: +(s.droughtIndex ?? 0.1).toFixed(2), pestIndex: +(s.pestIndex ?? 0.05).toFixed(2), elasticDemandMult: +this.computeElasticDemandMultiplier(l, u).toFixed(3), stockToUseDays: +(s.stockToUseDays ?? 60).toFixed(1), intlRefPrice: A(s.intlRefPrices && s.intlRefPrices[e] || l * 1.15), treasuryCash: Math.round(o.treasuryCash || 0), reserveCash: Math.round(o.reserveCash || 0), reserveStock: d, totalFeesCollected: Math.round(o.totalFeesCollected || 0), totalStorageFees: Math.round(o.totalStorageFees || 0), totalInterestCollected: Math.round(o.totalInterestCollected || 0), totalTaxesCollected: Math.round(o.totalTaxesCollected || 0), whaleExtractions: o.whaleExtractions || 0, totalWhaleExtractedCash: Math.round(o.totalWhaleExtractedCash || 0), marginBrakeTriggers: o.marginBrakeTriggers || 0, stateReserveBuys: o.stateReserveBuys || 0, stateReserveSells: o.stateReserveSells || 0, specSpawns: o.specSpawns || 0, totalImports: Math.round(s.totalImports || 0), totalExports: Math.round(s.totalExports || 0), dynamicMarginRate: a.dynamicMarginRate || 0.1, marginStepIndex: a.marginStepIndex || 0 };
      }
      getRegionEvent(e) {
        let s = this.regionEvents[e];
        return !s || this.simTimeMs > s.expireAt ? null : s;
      }
      updateAgentAdmin(e, s = {}) {
        let o = this.agentMap.get(e);
        if (!o) return { ok: false, error: "\u672A\u627E\u5230\u6307\u5B9A\u6A21\u62DF\u8D26\u6237" };
        if (s.name !== void 0 && String(s.name).trim() && (o.name = String(s.name).trim().slice(0, 48)), s.homeMarket !== void 0 && ["local", "city", "port", "factory"].includes(String(s.homeMarket)) && (o.homeMarket = String(s.homeMarket)), (s.status === "ACTIVE" || s.status === "BANKRUPT") && (o.status = s.status, s.status === "BANKRUPT" ? (Object.values(this.spotBooks).forEach((a) => a.cancelByOwner(o.agentId, null, null, "ADMIN")), Object.values(this.futBooks).forEach((a) => a.cancelByOwner(o.agentId, null, null, "ADMIN")), o.bankruptAt = Date.now()) : o.bankruptAt = null), s.cash !== void 0 && Number.isFinite(Number(s.cash)) && (o.cash = Math.max(0, A(Number(s.cash)))), s.initialCapital !== void 0 && Number.isFinite(Number(s.initialCapital)) && (o.initialCapital = Math.max(0, A(Number(s.initialCapital)))), s.loanBalance !== void 0 && Number.isFinite(Number(s.loanBalance)) && (o.loanBalance = Math.max(0, A(Number(s.loanBalance)))), s.riskAppetite !== void 0 && Number.isFinite(Number(s.riskAppetite)) && (o.riskAppetite = x(Number(s.riskAppetite), 0.01, 1)), Array.isArray(s.leverageRange) && s.leverageRange.length === 2) {
          let a = x(Number(s.leverageRange[0]) || 0.05, 0.02, 0.9), l = x(Number(s.leverageRange[1]) || a, a, 0.95);
          o.leverageRange = [a, l];
        }
        if (s.reactionMs !== void 0 && Number.isFinite(Number(s.reactionMs)) && (o.reactionMs = x(Math.floor(Number(s.reactionMs)), 50, 1e4)), s.specSubtype !== void 0 && String(s.specSubtype).trim() && (o.specSubtype = String(s.specSubtype).trim()), s.sentiment !== void 0 && Number.isFinite(Number(s.sentiment)) && (o.sentiment = x(Number(s.sentiment), -1, 1)), Array.isArray(s.specialtyCrops) && (o.specialtyCrops = s.specialtyCrops.map((a) => String(a)).filter(Boolean)), s.canPlant !== void 0 && (o.canPlant = !!s.canPlant, o.canPlant && (!Array.isArray(o.plots) || o.plots.length === 0))) {
          let a = Math.max(10, Math.floor(Number(s.farmPlots) || o.farmPlots || 12));
          o.farmPlots = a, o.plots = Array.from({ length: a }, (l, u) => ({ id: u, soilWater: 80, soilFertility: 85, weeds: 0, pests: 0, crop: null }));
        }
        if (s.farmPlots !== void 0 && Number.isFinite(Number(s.farmPlots))) {
          let a = x(Math.floor(Number(s.farmPlots)), 0, 500);
          if (o.farmPlots = a, Array.isArray(o.plots) || (o.plots = []), o.plots.length > a) o.plots = o.plots.slice(0, a);
          else for (; o.plots.length < a; ) o.plots.push({ id: o.plots.length, soilWater: 80, soilFertility: 85, weeds: 0, pests: 0, crop: null });
        }
        return s.clearPlots && Array.isArray(o.plots) && o.plots.forEach((a) => {
          a.crop = null;
        }), s.clearFutPositions && (Object.values(this.futBooks).forEach((a) => a.cancelByOwner(o.agentId, null, null, "ADMIN")), o.futPositions = {}), s.clearInventory && (Object.values(this.spotBooks).forEach((a) => a.cancelByOwner(o.agentId, "sell", null, "ADMIN")), o.inventory = {}, o.frozenInventory = {}), s.inventorySet && typeof s.inventorySet == "object" && Object.entries(s.inventorySet).forEach(([a, l]) => {
          let u = Math.floor(Number(l));
          !Number.isFinite(u) || u < 0 || (u === 0 ? (delete o.inventory[a], o.frozenInventory[a] && (o.frozenInventory[a] = 0)) : (o.inventory[a] = u, (o.frozenInventory[a] || 0) > u && (o.frozenInventory[a] = u), o.avgCost[a] || (o.avgCost[a] = this._getSpotRefPrice(a, o.homeMarket) || 10)));
        }), o.lastAction = "\u7BA1\u7406\u5458\u5DF2\u66F4\u65B0\u8D26\u6237", this._rebuildIndexes(), { ok: true, agent: o };
      }
      exportAgentsState() {
        return this.agents.map((e) => ({ agentId: e.agentId, name: e.name, type: e.type, style: e.style, homeMarket: e.homeMarket, status: e.status, initialCapital: e.initialCapital, cash: A(e.cash), frozenCash: 0, inventory: { ...e.inventory }, avgCost: { ...e.avgCost }, futPositions: JSON.parse(JSON.stringify(e.futPositions || {})), realizedPnL: A(e.realizedPnL || 0), liquidationCount: e.liquidationCount || 0, deliveryCount: e.deliveryCount || 0, defaultCount: e.defaultCount || 0, tradeCount: e.tradeCount || 0, canPlant: !!e.canPlant, farmPlots: e.farmPlots || 0, specialtyCrops: [...e.specialtyCrops || []], plots: JSON.parse(JSON.stringify(e.plots || [])), seedPurchases: e.seedPurchases || 0, seedsHarvested: e.seedsHarvested || 0, cropsDied: e.cropsDied || 0, plantedTotal: e.plantedTotal || 0, harvestedTotal: e.harvestedTotal || 0, loanBalance: A(e.loanBalance || 0), riskAppetite: e.riskAppetite, leverageRange: [...e.leverageRange || [0.1, 0.2]], reactionMs: e.reactionMs, specSubtype: e.specSubtype, sentiment: e.sentiment || 0, lastAction: e.lastAction || "" }));
      }
      importAgentsState(e) {
        if (!Array.isArray(e) || !e.length) return 0;
        let s = 0;
        for (let o = 0; o < e.length; o++) {
          let a = e[o];
          if (!a || !a.agentId) continue;
          let l = this.agentMap.get(a.agentId);
          l || (l = new he(a.agentId, a.type || "retail", a.name || a.agentId, a.initialCapital ?? c, a.homeMarket || "local", { canPlant: !!a.canPlant, farmPlots: a.farmPlots || 0, specialtyCrops: a.specialtyCrops || [], style: a.style, riskAppetite: a.riskAppetite, leverageRange: a.leverageRange, reactionMs: a.reactionMs, specSubtype: a.specSubtype }), this._registerAgent(l, false)), l.name = a.name || l.name, l.homeMarket = a.homeMarket || l.homeMarket, l.status = a.status === "BANKRUPT" ? "BANKRUPT" : "ACTIVE", l.initialCapital = Math.max(0, A(Number(a.initialCapital ?? l.initialCapital))), l.cash = Math.max(0, A(Number(a.cash ?? l.cash))), l.frozenCash = 0, l.inventory = a.inventory && typeof a.inventory == "object" ? { ...a.inventory } : {}, l.frozenInventory = {}, l.avgCost = a.avgCost && typeof a.avgCost == "object" ? { ...a.avgCost } : {}, l.futPositions = a.futPositions && typeof a.futPositions == "object" ? JSON.parse(JSON.stringify(a.futPositions)) : {}, l.realizedPnL = A(Number(a.realizedPnL || 0)), l.liquidationCount = Number(a.liquidationCount || 0), l.deliveryCount = Number(a.deliveryCount || 0), l.defaultCount = Number(a.defaultCount || 0), l.tradeCount = Number(a.tradeCount || 0), l.canPlant = !!a.canPlant, l.farmPlots = Number(a.farmPlots || 0), l.specialtyCrops = Array.isArray(a.specialtyCrops) ? [...a.specialtyCrops] : l.specialtyCrops, l.plots = Array.isArray(a.plots) ? JSON.parse(JSON.stringify(a.plots)) : l.plots, l.seedPurchases = Number(a.seedPurchases || 0), l.seedsHarvested = Number(a.seedsHarvested || 0), l.cropsDied = Number(a.cropsDied || 0), l.plantedTotal = Number(a.plantedTotal || 0), l.harvestedTotal = Number(a.harvestedTotal || 0), l.loanBalance = A(Number(a.loanBalance || 0)), a.riskAppetite != null && (l.riskAppetite = x(Number(a.riskAppetite), 0.01, 1)), Array.isArray(a.leverageRange) && a.leverageRange.length === 2 && (l.leverageRange = [...a.leverageRange]), a.reactionMs != null && (l.reactionMs = x(Math.floor(Number(a.reactionMs)), 50, 1e4)), a.specSubtype && (l.specSubtype = a.specSubtype), a.sentiment != null && (l.sentiment = x(Number(a.sentiment), -1, 1)), a.lastAction && (l.lastAction = a.lastAction), s += 1;
        }
        return this._rebuildIndexes(), s;
      }
    }
    let ve = { EXCHANGE_FEES: t, PRICE_LIMIT_BAND: n, MAX_BOOK_LEVELS: r, FUTURES_DELIVERY_CYCLE_DAYS: i, INITIAL_AGENT_CAPITAL: c, ALL_SEED_PRODUCT_IDS: p, DEFAULT_SIM_CONFIG: M, getNextUnifiedDeliveryDay: R, TYPE_LABELS: te, CLOBOrderBook: se, MarketParticipant: he, MultiAgentMarket: Ge, REGION_NEWS_POOL: ee, toTicks: T, fromTicks: I, round2: A, formatClock: ie };
    typeof nt < "u" && nt.exports && (nt.exports = ve), typeof q < "u" && Object.assign(q, ve);
  })(typeof window < "u" ? window : globalThis);
});
var St = "nymy_session";
var Wt = /^[a-zA-Z0-9_\u4e00-\u9fa5-]{2,24}$/;
function at(q) {
  let t = "";
  for (let n = 0; n < q.length; n++) t += q[n].toString(16).padStart(2, "0");
  return t;
}
__name(at, "at");
function zt(q) {
  if (!q || q.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(q)) return new Uint8Array(0);
  let t = new Uint8Array(q.length / 2);
  for (let n = 0; n < t.length; n++) t[n] = parseInt(q.slice(n * 2, n * 2 + 2), 16);
  return t;
}
__name(zt, "zt");
function et(q = 16) {
  let t = new Uint8Array(q);
  return crypto.getRandomValues(t), at(t);
}
__name(et, "et");
function Kt(q, t) {
  if (typeof q != "string" || typeof t != "string" || q.length !== t.length || q.length === 0) return false;
  let n = 0;
  for (let r = 0; r < q.length; r++) n |= q.charCodeAt(r) ^ t.charCodeAt(r);
  return n === 0;
}
__name(Kt, "Kt");
function ot(q) {
  let t = typeof q == "string" ? q.trim() : "";
  return t ? Wt.test(t) ? { ok: true, username: t, usernameLower: t.toLowerCase() } : { ok: false, error: "\u7528\u6237\u540D\u9700\u4E3A 2~24 \u4F4D\u4E2D\u82F1\u6587\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u6216\u77ED\u6A2A\u7EBF" } : { ok: false, error: "\u8BF7\u8F93\u5165\u7528\u6237\u540D" };
}
__name(ot, "ot");
function lt(q) {
  let t = typeof q == "string" ? q : "";
  return t.length < 4 ? { ok: false, error: "\u5BC6\u7801\u957F\u5EA6\u81F3\u5C11\u4E3A 4 \u4F4D" } : t.length > 64 ? { ok: false, error: "\u5BC6\u7801\u957F\u5EA6\u4E0D\u80FD\u8D85\u8FC7 64 \u4F4D" } : { ok: true, password: t };
}
__name(lt, "lt");
async function Ue(q) {
  let t = new TextEncoder().encode(q), n = await crypto.subtle.digest("SHA-256", t);
  return at(new Uint8Array(n));
}
__name(Ue, "Ue");
async function ct(q, t, n = 1e5) {
  let r = new TextEncoder(), i = await crypto.subtle.importKey("raw", r.encode(q), "PBKDF2", false, ["deriveBits"]), c = zt(t), h = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: c.buffer, iterations: n, hash: "SHA-256" }, i, 256);
  return at(new Uint8Array(h));
}
__name(ct, "ct");
async function _t(q, t, n, r = 1e5) {
  let i = await ct(q, t, r);
  return Kt(i, n);
}
__name(_t, "_t");
async function At(q) {
  return `u_${(await Ue(`nymy-farm:${q}`)).slice(0, 14)}`;
}
__name(At, "At");
function Qt(q, t) {
  if (!q) return null;
  let n = q.split(";");
  for (let r of n) {
    let i = r.indexOf("=");
    if (i <= 0) continue;
    if (r.slice(0, i).trim() === t) {
      let h = r.slice(i + 1).trim();
      try {
        return decodeURIComponent(h);
      } catch {
        return h;
      }
    }
  }
  return null;
}
__name(Qt, "Qt");
function We(q, t, n) {
  let r = [`${St}=${encodeURIComponent(q)}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${Math.max(0, Math.floor(t))}`];
  return n && r.push("Secure"), r.join("; ");
}
__name(We, "We");
function ut(q, t, n) {
  if (q && /^Bearer\s+/i.test(q)) {
    let i = q.replace(/^Bearer\s+/i, "").trim();
    if (i.length >= 16) return i;
  }
  let r = Qt(t, St);
  return r && r.length >= 16 ? r : n && n.trim().length >= 16 ? n.trim() : null;
}
__name(ut, "ut");
function tt(q) {
  return q ? 2592e6 : 864e5;
}
__name(tt, "tt");
var Ye = ["\u6625", "\u590F", "\u79CB", "\u51AC"];
var Be = [{ name: "\u6674\u6717", icon: "\u2600\uFE0F", waterLoss: 18, growthMod: 1.05, rain: 0, pestRisk: 0.12 }, { name: "\u591A\u4E91", icon: "\u26C5", waterLoss: 10, growthMod: 1, rain: 0, pestRisk: 0.08 }, { name: "\u9634\u96E8", icon: "\u{1F327}\uFE0F", waterLoss: 0, growthMod: 0.95, rain: 25, pestRisk: 0.05 }, { name: "\u66B4\u96E8", icon: "\u26C8\uFE0F", waterLoss: 0, growthMod: 0.85, rain: 60, pestRisk: 0.02 }, { name: "\u5E72\u65F1", icon: "\u{1F3DC}\uFE0F", waterLoss: 30, growthMod: 0.7, rain: 0, pestRisk: 0.25 }];
var be = { wheat: { id: "wheat", name: "\u5C0F\u9EA6", icon: "\u{1F33E}", seedCost: 15, baseGrowthRate: 20, baseYield: 45, basePrice: 14, suitableSeasons: ["\u6625", "\u79CB"], waterNeed: 40, fertilizerNeed: 40, spoilDays: 45, color: "#d08770" }, corn: { id: "corn", name: "\u7389\u7C73", icon: "\u{1F33D}", seedCost: 25, baseGrowthRate: 16, baseYield: 60, basePrice: 18, suitableSeasons: ["\u590F", "\u79CB"], waterNeed: 50, fertilizerNeed: 50, spoilDays: 35, color: "#ebcb8b" }, tomato: { id: "tomato", name: "\u756A\u8304", icon: "\u{1F345}", seedCost: 35, baseGrowthRate: 22, baseYield: 35, basePrice: 24, suitableSeasons: ["\u6625", "\u590F"], waterNeed: 65, fertilizerNeed: 45, spoilDays: 14, color: "#bf616a" }, strawberry: { id: "strawberry", name: "\u8349\u8393", icon: "\u{1F353}", seedCost: 60, baseGrowthRate: 14, baseYield: 22, basePrice: 52, suitableSeasons: ["\u6625", "\u51AC"], waterNeed: 60, fertilizerNeed: 70, spoilDays: 8, color: "#b48ead" }, potato: { id: "potato", name: "\u571F\u8C46", icon: "\u{1F954}", seedCost: 18, baseGrowthRate: 18, baseYield: 70, basePrice: 11, suitableSeasons: ["\u6625", "\u79CB", "\u51AC"], waterNeed: 35, fertilizerNeed: 30, spoilDays: 60, color: "#d8dee9" }, rice: { id: "rice", name: "\u6C34\u7A3B", icon: "\u{1F35A}", seedCost: 20, baseGrowthRate: 15, baseYield: 75, basePrice: 16, suitableSeasons: ["\u590F", "\u79CB"], waterNeed: 70, fertilizerNeed: 55, spoilDays: 50, color: "#a3be8c" }, soybean: { id: "soybean", name: "\u5927\u8C46", icon: "\u{1FAD8}", seedCost: 22, baseGrowthRate: 17, baseYield: 55, basePrice: 20, suitableSeasons: ["\u590F", "\u79CB"], waterNeed: 45, fertilizerNeed: 50, spoilDays: 70, color: "#d8dee9" }, carrot: { id: "carrot", name: "\u80E1\u841D\u535C", icon: "\u{1F955}", seedCost: 16, baseGrowthRate: 21, baseYield: 50, basePrice: 19, suitableSeasons: ["\u6625", "\u79CB", "\u51AC"], waterNeed: 45, fertilizerNeed: 35, spoilDays: 35, color: "#d08770" }, cucumber: { id: "cucumber", name: "\u9EC4\u74DC", icon: "\u{1F952}", seedCost: 24, baseGrowthRate: 23, baseYield: 42, basePrice: 23, suitableSeasons: ["\u6625", "\u590F"], waterNeed: 65, fertilizerNeed: 45, spoilDays: 12, color: "#a3be8c" }, onion: { id: "onion", name: "\u6D0B\u8471", icon: "\u{1F9C5}", seedCost: 17, baseGrowthRate: 18, baseYield: 58, basePrice: 18, suitableSeasons: ["\u6625", "\u79CB"], waterNeed: 40, fertilizerNeed: 40, spoilDays: 55, color: "#b48ead" }, cabbage: { id: "cabbage", name: "\u5377\u5FC3\u83DC", icon: "\u{1F96C}", seedCost: 21, baseGrowthRate: 16, baseYield: 65, basePrice: 21, suitableSeasons: ["\u6625", "\u79CB", "\u51AC"], waterNeed: 55, fertilizerNeed: 45, spoilDays: 30, color: "#8fbcbb" }, pumpkin: { id: "pumpkin", name: "\u5357\u74DC", icon: "\u{1F383}", seedCost: 28, baseGrowthRate: 13, baseYield: 90, basePrice: 26, suitableSeasons: ["\u590F", "\u79CB"], waterNeed: 50, fertilizerNeed: 55, spoilDays: 90, color: "#d08770" }, apple: { id: "apple", name: "\u82F9\u679C", icon: "\u{1F34E}", seedCost: 75, baseGrowthRate: 10, baseYield: 38, basePrice: 65, suitableSeasons: ["\u6625", "\u79CB"], waterNeed: 50, fertilizerNeed: 60, spoilDays: 25, color: "#bf616a" }, grape: { id: "grape", name: "\u8461\u8404", icon: "\u{1F347}", seedCost: 70, baseGrowthRate: 12, baseYield: 34, basePrice: 72, suitableSeasons: ["\u590F", "\u79CB"], waterNeed: 55, fertilizerNeed: 60, spoilDays: 18, color: "#5e548e" }, cotton: { id: "cotton", name: "\u68C9\u82B1", icon: "\u{1F33F}", seedCost: 30, baseGrowthRate: 14, baseYield: 48, basePrice: 38, suitableSeasons: ["\u590F", "\u79CB"], waterNeed: 45, fertilizerNeed: 50, spoilDays: 180, color: "#eceff4" }, chili: { id: "chili", name: "\u8FA3\u6912", icon: "\u{1F336}\uFE0F", seedCost: 32, baseGrowthRate: 20, baseYield: 30, basePrice: 46, suitableSeasons: ["\u590F", "\u79CB"], waterNeed: 60, fertilizerNeed: 50, spoilDays: 20, color: "#bf616a" }, tea: { id: "tea", name: "\u8336\u53F6", icon: "\u{1F343}", seedCost: 85, baseGrowthRate: 9, baseYield: 25, basePrice: 95, suitableSeasons: ["\u6625", "\u79CB"], waterNeed: 55, fertilizerNeed: 65, spoilDays: 120, color: "#a3be8c" } };
var xe = { flour: { id: "flour", name: "\u4F18\u8D28\u9762\u7C89", icon: "\u{1F961}", input: { wheat: 20 }, processDays: 1, outputYield: 18, basePrice: 28, spoilDays: 90 }, bread: { id: "bread", name: "\u70D8\u7119\u9762\u5305", icon: "\u{1F35E}", input: { flour: 15 }, processDays: 1, outputYield: 15, basePrice: 48, spoilDays: 10 }, ketchup: { id: "ketchup", name: "\u6D53\u7F29\u756A\u8304\u9171", icon: "\u{1F96B}", input: { tomato: 25 }, processDays: 2, outputYield: 20, basePrice: 55, spoilDays: 120 }, jam: { id: "jam", name: "\u624B\u5DE5\u8349\u8393\u679C\u9171", icon: "\u{1F36F}", input: { strawberry: 15 }, processDays: 2, outputYield: 12, basePrice: 120, spoilDays: 120 }, rice_flour: { id: "rice_flour", name: "\u7CBE\u7C73\u7C89", icon: "\u{1F963}", input: { rice: 22 }, processDays: 1, outputYield: 19, basePrice: 40, spoilDays: 120 }, tofu: { id: "tofu", name: "\u9C9C\u8C46\u8150", icon: "\u{1F9C8}", input: { soybean: 18 }, processDays: 1, outputYield: 16, basePrice: 58, spoilDays: 7 }, soy_oil: { id: "soy_oil", name: "\u5927\u8C46\u6CB9", icon: "\u{1FAD7}", input: { soybean: 28 }, processDays: 2, outputYield: 10, basePrice: 110, spoilDays: 180 }, cornmeal: { id: "cornmeal", name: "\u7389\u7C73\u7C89", icon: "\u{1F33D}", input: { corn: 25 }, processDays: 1, outputYield: 22, basePrice: 42, spoilDays: 120 }, chips: { id: "chips", name: "\u9999\u8106\u85AF\u7247", icon: "\u{1F954}", input: { potato: 30 }, processDays: 2, outputYield: 20, basePrice: 72, spoilDays: 60 }, pickle: { id: "pickle", name: "\u9178\u9EC4\u74DC\u7F50\u5934", icon: "\u{1F952}", input: { cucumber: 24 }, processDays: 2, outputYield: 18, basePrice: 68, spoilDays: 150 }, onion_powder: { id: "onion_powder", name: "\u6D0B\u8471\u7C89", icon: "\u{1F9C5}", input: { onion: 30 }, processDays: 2, outputYield: 12, basePrice: 88, spoilDays: 240 }, canned_veg: { id: "canned_veg", name: "\u7CBE\u54C1\u4EC0\u9526\u852C\u83DC\u7F50\u5934", icon: "\u{1F96B}", input: { cabbage: 20, carrot: 15, onion: 10 }, processDays: 3, outputYield: 35, basePrice: 135, spoilDays: 240 }, pumpkin_puree: { id: "pumpkin_puree", name: "\u5357\u74DC\u6CE5", icon: "\u{1F963}", input: { pumpkin: 30 }, processDays: 2, outputYield: 24, basePrice: 82, spoilDays: 120 }, apple_juice: { id: "apple_juice", name: "\u9C9C\u69A8\u82F9\u679C\u6C41", icon: "\u{1F9C3}", input: { apple: 25 }, processDays: 2, outputYield: 20, basePrice: 145, spoilDays: 30 }, grape_juice: { id: "grape_juice", name: "\u8461\u8404\u6C41", icon: "\u{1F347}", input: { grape: 24 }, processDays: 2, outputYield: 18, basePrice: 165, spoilDays: 30 }, chili_sauce: { id: "chili_sauce", name: "\u8FA3\u6912\u9171", icon: "\u{1F336}\uFE0F", input: { chili: 22 }, processDays: 2, outputYield: 16, basePrice: 125, spoilDays: 180 }, cotton_fabric: { id: "cotton_fabric", name: "\u7CBE\u7EBA\u68C9\u5E03", icon: "\u{1F9F5}", input: { cotton: 28 }, processDays: 3, outputYield: 20, basePrice: 190, spoilDays: 365 }, tea_pack: { id: "tea_pack", name: "\u7CBE\u54C1\u8336\u53F6\u793C\u76D2", icon: "\u{1F375}", input: { tea: 20 }, processDays: 3, outputYield: 12, basePrice: 260, spoilDays: 365 }, veggie_crate: { id: "veggie_crate", name: "\u7CBE\u54C1\u852C\u83DC\u793C\u76D2", icon: "\u{1F957}", input: { cabbage: 12, carrot: 10, cucumber: 8 }, processDays: 2, outputYield: 24, basePrice: 120, spoilDays: 20 } };
var Te = { tools: [{ id: "water_bucket", name: "\u9AD8\u80FD\u704C\u6E89\u6C34\u5242", icon: "\u{1FAA3}", price: 6, desc: "\u7528\u4E8E\u704C\u6E89\u5730\u5757 (+40%\u571F\u58E4\u6C34\u5206)", itemType: "tool" }, { id: "fertilizer_pack", name: "\u6709\u673A\u590D\u5408\u8425\u517B\u80A5", icon: "\u{1F9EA}", price: 25, desc: "\u7528\u4E8E\u5730\u5757\u8FFD\u80A5 (+35\u571F\u58E4\u80A5\u529B)", itemType: "tool" }, { id: "weed_tool", name: "\u5F3A\u6548\u9664\u8349\u5236\u5242", icon: "\u{1F33F}", price: 10, desc: "\u62D4\u9664\u6742\u8349\u6D88\u9664\u4E89\u517B\u60E9\u7F5A", itemType: "tool" }, { id: "pest_spray", name: "\u751F\u7269\u5E7F\u8C31\u690D\u4FDD\u6DB2", icon: "\u{1F9F4}", price: 18, desc: "\u6251\u706D\u866B\u5BB3\u907F\u514D\u54C1\u8D28\u51CF\u4EA7", itemType: "tool" }], seeds: [{ id: "seed_wheat", cropId: "wheat", name: "\u5C0F\u9EA6\u826F\u79CD", icon: "\u{1F33E}", price: 15, desc: "\u6625\u79CB\u5B63\u9002\u5B9C\uFF0C\u751F\u957F\u7A33\u5065", itemType: "seed" }, { id: "seed_corn", cropId: "corn", name: "\u7389\u7C73\u826F\u79CD", icon: "\u{1F33D}", price: 25, desc: "\u590F\u79CB\u9002\u5B9C\uFF0C\u5355\u5B63\u4EA7\u91CF\u6781\u9AD8", itemType: "seed" }, { id: "seed_tomato", cropId: "tomato", name: "\u756A\u8304\u826F\u79CD", icon: "\u{1F345}", price: 35, desc: "\u6C34\u80A5\u8981\u6C42\u9AD8\uFF0C\u5468\u671F\u77ED\u6EA2\u4EF7\u4F73", itemType: "seed" }, { id: "seed_strawberry", cropId: "strawberry", name: "\u7EA2\u989C\u8349\u8393\u826F\u79CD", icon: "\u{1F353}", price: 60, desc: "\u9AD8\u9644\u52A0\u503C\u7CBE\u54C1\u4F5C\u7269", itemType: "seed" }, { id: "seed_potato", cropId: "potato", name: "\u8131\u6BD2\u571F\u8C46\u79CD\u85AF", icon: "\u{1F954}", price: 18, desc: "\u8010\u5BD2\u8010\u65F1\uFF0C\u957F\u4E45\u50A8\u85CF\u9996\u9009", itemType: "seed" }, { id: "seed_rice", cropId: "rice", name: "\u6C34\u7A3B\u826F\u79CD", icon: "\u{1F35A}", price: 20, desc: "\u590F\u79CB\u9002\u5B9C\uFF0C\u9AD8\u4EA7\u4E3B\u7CAE\u54C1\u79CD", itemType: "seed" }, { id: "seed_soybean", cropId: "soybean", name: "\u5927\u8C46\u826F\u79CD", icon: "\u{1FAD8}", price: 22, desc: "\u590F\u79CB\u9002\u5B9C\uFF0C\u53EF\u52A0\u5DE5\u8C46\u8150\u4E0E\u8C46\u6CB9", itemType: "seed" }, { id: "seed_carrot", cropId: "carrot", name: "\u80E1\u841D\u535C\u826F\u79CD", icon: "\u{1F955}", price: 16, desc: "\u4E09\u5B63\u9002\u5B9C\uFF0C\u77ED\u5468\u671F\u7A33\u5065\u852C\u83DC", itemType: "seed" }, { id: "seed_cucumber", cropId: "cucumber", name: "\u9EC4\u74DC\u826F\u79CD", icon: "\u{1F952}", price: 24, desc: "\u6625\u590F\u9002\u5B9C\uFF0C\u53EF\u5236\u4F5C\u9178\u9EC4\u74DC\u7F50\u5934", itemType: "seed" }, { id: "seed_onion", cropId: "onion", name: "\u6D0B\u8471\u826F\u79CD", icon: "\u{1F9C5}", price: 17, desc: "\u6625\u79CB\u9002\u5B9C\uFF0C\u8010\u50A8\u85CF\u8C03\u5473\u852C\u83DC", itemType: "seed" }, { id: "seed_cabbage", cropId: "cabbage", name: "\u5377\u5FC3\u83DC\u826F\u79CD", icon: "\u{1F96C}", price: 21, desc: "\u4E09\u5B63\u9002\u5B9C\uFF0C\u793C\u76D2\u4E0E\u7F50\u5934\u6838\u5FC3\u539F\u6599", itemType: "seed" }, { id: "seed_pumpkin", cropId: "pumpkin", name: "\u5357\u74DC\u826F\u79CD", icon: "\u{1F383}", price: 28, desc: "\u590F\u79CB\u9002\u5B9C\uFF0C\u5355\u4EA7\u6781\u9AD8\u8010\u50A8\u85CF", itemType: "seed" }, { id: "seed_apple", cropId: "apple", name: "\u82F9\u679C\u826F\u79CD", icon: "\u{1F34E}", price: 75, desc: "\u9AD8\u4EF7\u503C\u679C\u6811\u826F\u79CD\uFF0C\u53EF\u69A8\u53D6\u82F9\u679C\u6C41", itemType: "seed" }, { id: "seed_grape", cropId: "grape", name: "\u8461\u8404\u826F\u79CD", icon: "\u{1F347}", price: 70, desc: "\u9AD8\u9644\u52A0\u503C\u6C34\u679C\uFF0C\u53EF\u917F\u9020\u8461\u8404\u6C41", itemType: "seed" }, { id: "seed_cotton", cropId: "cotton", name: "\u68C9\u82B1\u826F\u79CD", icon: "\u{1F33F}", price: 30, desc: "\u590F\u79CB\u7ECF\u6D4E\u4F5C\u7269\uFF0C\u53EF\u7EBA\u7EC7\u7CBE\u7EBA\u68C9\u5E03", itemType: "seed" }, { id: "seed_chili", cropId: "chili", name: "\u8FA3\u6912\u826F\u79CD", icon: "\u{1F336}\uFE0F", price: 32, desc: "\u9AD8\u6EA2\u4EF7\u8C03\u5473\u4F5C\u7269\uFF0C\u53EF\u52A0\u5DE5\u8FA3\u6912\u9171", itemType: "seed" }, { id: "seed_tea", cropId: "tea", name: "\u8336\u53F6\u826F\u79CD", icon: "\u{1F343}", price: 85, desc: "\u9876\u7EA7\u7ECF\u6D4E\u4F5C\u7269\uFF0C\u53EF\u5236\u7CBE\u54C1\u8336\u53F6\u793C\u76D2", itemType: "seed" }] };
var ye = [{ id: "local", name: "\u672C\u5730\u519C\u8D38\u96C6\u5E02", shortName: "\u672C\u5730\u96C6\u5E02", description: "\u96F6\u8FD0\u8D39\uFF0C\u4EF7\u683C\u5E73\u7A33\uFF0C\u76D8\u53E3\u6DF1\u5EA6\u9002\u4E2D", volatility: 0.08, transportCostRate: 0, bookLevels: 50, depthScale: 0.65, spreadScale: 1.05, crossImpact: 0.35 }, { id: "city", name: "\u7701\u57CE\u5927\u5B97\u6279\u53D1\u5927\u5E02\u573A", shortName: "\u7701\u57CE\u6279\u53D1", description: "\u6D41\u52A8\u6027\u6DF1\u539A\uFF0C\u541E\u5410\u91CF\u5927\uFF0C\u6536\u53D65%\u7269\u6D41\u8FD0\u8D39", volatility: 0.15, transportCostRate: 0.05, bookLevels: 50, depthScale: 1.45, spreadScale: 0.85, crossImpact: 0.7 }, { id: "port", name: "\u8FDC\u6D0B\u56FD\u9645\u5546\u8D38\u7269\u4EA7\u6E2F", shortName: "\u8FDC\u6D0B\u5546\u6E2F", description: "\u56FD\u9645\u884C\u60C5\u9A71\u52A8\uFF0C\u6CE2\u52A8\u5267\u70C8\u6EA2\u4EF7\u9AD8\uFF0C\u6536\u53D615%\u8FDC\u6D0B\u8FD0\u8D39", volatility: 0.26, transportCostRate: 0.15, bookLevels: 50, depthScale: 1.1, spreadScale: 1.25, crossImpact: 0.85 }, { id: "factory", name: "\u7EFF\u8272\u6DF1\u52A0\u5DE5\u4EA7\u4E1A\u56ED", shortName: "\u52A0\u5DE5\u56ED\u533A", description: "\u52A0\u5DE5\u539F\u6599\u4E0E\u6210\u54C1\u96C6\u6563\u4E2D\u5FC3\uFF0C\u6536\u53D64%\u56ED\u533A\u4E13\u7EBF\u8FD0\u8D39", volatility: 0.11, transportCostRate: 0.04, bookLevels: 50, depthScale: 0.95, spreadScale: 0.95, crossImpact: 0.5 }];
var je = [{ id: "land_expand_1", category: "land", name: "\u7B2C\u4E8C\u671F\u826F\u7530\u5EFA\u8BBE (+40\u5730\u5757)", cost: 2500, value: 40, unlocked: false }, { id: "land_expand_2", category: "land", name: "\u7B2C\u4E09\u671F\u89C4\u6A21\u5316\u519C\u573A (+40\u5730\u5757)", cost: 6500, value: 40, unlocked: false }, { id: "land_expand_3", category: "land", name: "\u6807\u51C6\u5316\u519C\u4E1A\u56ED\u533A (+40\u5730\u5757)", cost: 12e3, value: 40, unlocked: false }, { id: "land_expand_4", category: "land", name: "\u673A\u68B0\u5316\u519C\u573A\u4E00\u671F (+40\u5730\u5757)", cost: 22e3, value: 40, unlocked: false }, { id: "land_expand_5", category: "land", name: "\u673A\u68B0\u5316\u519C\u573A\u4E8C\u671F (+40\u5730\u5757)", cost: 38e3, value: 40, unlocked: false }, { id: "land_expand_6", category: "land", name: "\u667A\u6167\u519C\u4E1A\u57FA\u5730 (+40\u5730\u5757)", cost: 6e4, value: 40, unlocked: false }, { id: "land_expand_7", category: "land", name: "\u533A\u57DF\u519C\u4E1A\u7EFC\u5408\u4F53 (+100\u5730\u5757)", cost: 1e5, value: 100, unlocked: false }, { id: "land_expand_8", category: "land", name: "\u73B0\u4EE3\u519C\u4E1A\u793A\u8303\u533A (+100\u5730\u5757)", cost: 16e4, value: 100, unlocked: false }, { id: "land_expand_9", category: "land", name: "\u5927\u578B\u519C\u4E1A\u4EA7\u4E1A\u56ED (+100\u5730\u5757)", cost: 26e4, value: 100, unlocked: false }, { id: "land_expand_10", category: "land", name: "\u56FD\u5BB6\u73B0\u4EE3\u519C\u573A\u4E00\u671F (+100\u5730\u5757)", cost: 42e4, value: 100, unlocked: false }, { id: "land_expand_11", category: "land", name: "\u56FD\u5BB6\u73B0\u4EE3\u519C\u573A\u4E8C\u671F (+100\u5730\u5757)", cost: 68e4, value: 100, unlocked: false }, { id: "land_expand_12", category: "land", name: "\u8D85\u5927\u578B\u519C\u4E1A\u57FA\u5730 (+100\u5730\u5757)", cost: 11e5, value: 100, unlocked: false }, { id: "land_expand_13", category: "land", name: "\u5168\u56FD\u519C\u4E1A\u4F9B\u5E94\u4E2D\u5FC3 (+100\u5730\u5757)", cost: 18e5, value: 100, unlocked: false }, { id: "land_expand_14", category: "land", name: "\u8D85\u7EA7\u519C\u4E1A\u96C6\u56E2\u6838\u5FC3\u519C\u573A (+28\u5730\u5757)", cost: 3e6, value: 28, unlocked: false }, { id: "workshop_level_2", category: "automation", name: "\u52A0\u5DE5\u5382 Lv.2\uFF08+1\u4EA7\u7EBF\u3001\u5355\u6279\xD72\u3001\u901F\u5EA6+10%\uFF09", cost: 9e3, workshopLevel: 2, unlocked: false }, { id: "workshop_level_3", category: "automation", name: "\u52A0\u5DE5\u5382 Lv.3\uFF08+1\u4EA7\u7EBF\u3001\u5355\u6279\xD73\u3001\u901F\u5EA6+15%\uFF09", cost: 18e3, workshopLevel: 3, unlocked: false }, { id: "workshop_level_4", category: "automation", name: "\u52A0\u5DE5\u5382 Lv.4\uFF08+1\u4EA7\u7EBF\u3001\u5355\u6279\xD74\u3001\u901F\u5EA6+20%\uFF09", cost: 35e3, workshopLevel: 4, unlocked: false }, { id: "workshop_level_5", category: "automation", name: "\u52A0\u5DE5\u5382 Lv.5\uFF08+1\u4EA7\u7EBF\u3001\u5355\u6279\xD76\u3001\u901F\u5EA6+25%\uFF09", cost: 7e4, workshopLevel: 5, unlocked: false }, { id: "workshop_level_6", category: "automation", name: "\u52A0\u5DE5\u5382 Lv.6\uFF08+1\u4EA7\u7EBF\u3001\u5355\u6279\xD78\u3001\u901F\u5EA6+30%\uFF09", cost: 14e4, workshopLevel: 6, unlocked: false }, { id: "workshop_level_7", category: "automation", name: "\u52A0\u5DE5\u5382 Lv.7\uFF08+2\u4EA7\u7EBF\u3001\u5355\u6279\xD710\u3001\u901F\u5EA6+35%\uFF09", cost: 28e4, workshopLevel: 7, unlocked: false }, { id: "workshop_level_8", category: "automation", name: "\u52A0\u5DE5\u5382 Lv.8\uFF08+2\u4EA7\u7EBF\u3001\u5355\u6279\xD714\u3001\u901F\u5EA6+40%\uFF09", cost: 55e4, workshopLevel: 8, unlocked: false }, { id: "wh_expand_1", category: "warehouse", name: "\u4ED3\u50A8\u6269\u5BB9 I (+600kg, +6\u683C)", cost: 2e3, value: { weight: 600, slots: 6 }, unlocked: false }, { id: "wh_expand_2", category: "warehouse", name: "\u4ED3\u50A8\u6269\u5BB9 II (+1500kg, +12\u683C)", cost: 5500, value: { weight: 1500, slots: 12 }, unlocked: false }, { id: "wh_expand_3", category: "warehouse", name: "\u5927\u578B\u7EFC\u5408\u7ACB\u4F53\u5E93 (+4000kg, +20\u683C)", cost: 14e3, value: { weight: 4e3, slots: 20 }, unlocked: false }, { id: "wh_expand_4", category: "warehouse", name: "\u533A\u57DF\u914D\u9001\u4E2D\u5FC3 (+10000kg, +25\u683C)", cost: 3e4, value: { weight: 1e4, slots: 25 }, unlocked: false }, { id: "wh_expand_5", category: "warehouse", name: "\u73B0\u4EE3\u5316\u7CAE\u98DF\u4ED3\u50A8\u56ED (+25000kg, +35\u683C)", cost: 65e3, value: { weight: 25e3, slots: 35 }, unlocked: false }, { id: "wh_expand_6", category: "warehouse", name: "\u5927\u578B\u519C\u4EA7\u54C1\u7269\u6D41\u4ED3 (+50000kg, +45\u683C)", cost: 13e4, value: { weight: 5e4, slots: 45 }, unlocked: false }, { id: "wh_expand_7", category: "warehouse", name: "\u7701\u7EA7\u51B7\u94FE\u4ED3\u50A8\u57FA\u5730 (+100000kg, +60\u683C)", cost: 26e4, value: { weight: 1e5, slots: 60 }, unlocked: false }, { id: "wh_expand_8", category: "warehouse", name: "\u56FD\u5BB6\u7EA7\u7EFC\u5408\u4ED3\u50A8\u4E2D\u5FC3 (+180000kg, +80\u683C)", cost: 52e4, value: { weight: 18e4, slots: 80 }, unlocked: false }, { id: "wh_expand_9", category: "warehouse", name: "\u8D85\u5927\u578B\u519C\u4EA7\u7269\u6D41\u67A2\u7EBD (+300000kg, +100\u683C)", cost: 11e5, value: { weight: 3e5, slots: 100 }, unlocked: false }, { id: "wh_expand_10", category: "warehouse", name: "\u5168\u56FD\u519C\u4E1A\u4F9B\u5E94\u94FE\u603B\u4ED3 (+328300kg, +120\u683C)", cost: 22e5, value: { weight: 328300, slots: 120 }, unlocked: false }, { id: "cold_storage", category: "warehouse", name: "\u6052\u6E29\u4FDD\u9C9C\u51B7\u5E93 (\u51CF\u5C1170%\u54C1\u8D28\u8870\u53D8\u635F\u8017)", cost: 6e3, value: 0.7, unlocked: false }, { id: "auto_water", category: "automation", name: "\u667A\u80FD\u704C\u6E89\u5DE5\u4EBA (\u84DD\u8272\u5C0F\u4EBA\xB7\u6D88\u8017\u{1FAA3}\u6C34\u5242)", cost: 3500, workerType: "water", unlocked: false }, { id: "auto_weed", category: "automation", name: "\u5168\u81EA\u52A8\u9664\u8349\u5DE5\u4EBA (\u7EFF\u8272\u5C0F\u4EBA\xB7\u6D88\u8017\u{1F33F}\u9664\u8349\u5242)", cost: 3e3, workerType: "weed", unlocked: false }, { id: "auto_fertilize", category: "automation", name: "\u667A\u80FD\u914D\u65B9\u65BD\u80A5\u5DE5\u4EBA (\u6A59\u8272\u5C0F\u4EBA\xB7\u6D88\u8017\u{1F9EA}\u80A5\u6599)", cost: 5e3, workerType: "fertilize", unlocked: false }, { id: "auto_pest", category: "automation", name: "\u667A\u80FD\u690D\u4FDD\u9664\u866B\u5DE5\u4EBA (\u7EA2\u8272\u5C0F\u4EBA\xB7\u6D88\u8017\u{1F9F4}\u519C\u836F)", cost: 4500, workerType: "pest", unlocked: false }, { id: "planter_worker_1", category: "automation", name: "\u81EA\u52A8\u79CD\u690D\u5C0F\u4EBA #1 (\u7D2B\u8272\xB7\u7B56\u7565\u64AD\u79CD)", cost: 4e3, workerType: "planter", planterIndex: 1, unlocked: false }, { id: "planter_worker_2", category: "automation", name: "\u81EA\u52A8\u79CD\u690D\u5C0F\u4EBA #2 (\u7D2B\u8272\xB7\u7B56\u7565\u64AD\u79CD)", cost: 7e3, workerType: "planter", planterIndex: 2, unlocked: false }, { id: "planter_worker_3", category: "automation", name: "\u81EA\u52A8\u79CD\u690D\u5C0F\u4EBA #3 (\u7D2B\u8272\xB7\u7B56\u7565\u64AD\u79CD)", cost: 12e3, workerType: "planter", planterIndex: 3, unlocked: false }, { id: "planter_worker_4", category: "automation", name: "\u81EA\u52A8\u79CD\u690D\u5C0F\u4EBA #4 (\u7D2B\u8272\xB7\u7B56\u7565\u64AD\u79CD)", cost: 18e3, workerType: "planter", planterIndex: 4, unlocked: false }, { id: "planter_worker_5", category: "automation", name: "\u81EA\u52A8\u79CD\u690D\u5C0F\u4EBA #5 (\u7D2B\u8272\xB7\u7B56\u7565\u64AD\u79CD)", cost: 25e3, workerType: "planter", planterIndex: 5, unlocked: false }, { id: "harvester_worker_1", category: "automation", name: "\u81EA\u52A8\u6536\u5272\u5C0F\u4EBA #1 (\u91D1\u9EC4\xB7\u5DE1\u67E5\u6210\u719F\u91C7\u6536)", cost: 4500, workerType: "harvester", harvesterIndex: 1, unlocked: false }, { id: "harvester_worker_2", category: "automation", name: "\u81EA\u52A8\u6536\u5272\u5C0F\u4EBA #2 (\u91D1\u9EC4\xB7\u5DE1\u67E5\u6210\u719F\u91C7\u6536)", cost: 8e3, workerType: "harvester", harvesterIndex: 2, unlocked: false }, { id: "harvester_worker_3", category: "automation", name: "\u81EA\u52A8\u6536\u5272\u5C0F\u4EBA #3 (\u91D1\u9EC4\xB7\u5DE1\u67E5\u6210\u719F\u91C7\u6536)", cost: 13500, workerType: "harvester", harvesterIndex: 3, unlocked: false }, { id: "harvester_worker_4", category: "automation", name: "\u81EA\u52A8\u6536\u5272\u5C0F\u4EBA #4 (\u91D1\u9EC4\xB7\u5DE1\u67E5\u6210\u719F\u91C7\u6536)", cost: 2e4, workerType: "harvester", harvesterIndex: 4, unlocked: false }, { id: "harvester_worker_5", category: "automation", name: "\u81EA\u52A8\u6536\u5272\u5C0F\u4EBA #5 (\u91D1\u9EC4\xB7\u5DE1\u67E5\u6210\u719F\u91C7\u6536)", cost: 28e3, workerType: "harvester", harvesterIndex: 5, unlocked: false }, { id: "greenhouse", category: "automation", name: "\u667A\u80FD\u9AD8\u900F\u5149\u6E29\u5BA4\u7CFB\u7EDF (\u514D\u75AB\u53CD\u5B63\u8282\u8D1F\u4FEE\u6B63)", cost: 12e3, unlocked: false }, { id: "workshop_expand", category: "automation", name: "\u6DF1\u52A0\u5DE5\u751F\u4EA7\u7EBF\u6269\u5EFA (+1\u52A0\u5DE5\u69FD\u4F4D)", cost: 4500, unlocked: false }];
var ht = ["\u9633\u5149\u7EFF\u6E90\u5546\u8D38", "\u9999\u683C\u91CC\u62C9\u5927\u9152\u5E97", "\u4E2D\u519C\u9C9C\u98DF\u52A0\u5DE5\u90E8", "\u5927\u5B97\u8FDB\u51FA\u53E3\u7269\u4EA7", "\u9C9C\u8FBE\u51B7\u94FE\u7269\u6D41", "\u90FD\u5E02\u751F\u9C9C\u8FDE\u9501", "\u6821\u56ED\u4E2D\u592E\u98DF\u5802", "\u793E\u533A\u56E2\u8D2D\u8054\u76DF", "\u8DE8\u5883\u519C\u4EA7\u54C1\u8D38\u6613\u884C", "\u9AD8\u7AEF\u6709\u673A\u8D85\u5E02", "\u4E2D\u592E\u53A8\u623F\u914D\u4F9B\u4E2D\u5FC3", "\u9884\u5236\u83DC\u4EA7\u4E1A\u56ED"];
var wt = ["\u5929\u6C14", "\u5B63\u8282", "\u533A\u57DF\u4EA7\u91CF", "\u5168\u56FD\u5E93\u5B58", "\u4ED3\u50A8\u5E93\u5B58", "\u6D88\u8D39\u9700\u6C42", "\u9910\u996E\u9700\u6C42", "\u5DE5\u4E1A\u9700\u6C42", "\u51FA\u53E3\u8BA2\u5355", "\u8FDB\u53E3\u5230\u5CB8\u4EF7", "\u80FD\u6E90\u6210\u672C", "\u71C3\u6599\u6210\u672C", "\u4EBA\u5DE5\u6210\u672C", "\u5316\u80A5\u6210\u672C", "\u519C\u836F\u6210\u672C", "\u5305\u88C5\u6210\u672C", "\u51B7\u94FE\u6210\u672C", "\u7269\u6D41\u8FD0\u4EF7", "\u6C47\u7387", "\u5229\u7387", "\u653F\u7B56\u8865\u8D34", "\u5173\u7A0E\u653F\u7B56", "\u73AF\u4FDD\u653F\u7B56", "\u75C5\u866B\u5BB3", "\u75AB\u75C5\u98CE\u9669", "\u6C34\u8D44\u6E90", "\u6781\u7AEF\u6C14\u5019", "\u571F\u5730\u9762\u79EF", "\u64AD\u79CD\u9762\u79EF", "\u6536\u83B7\u9762\u79EF", "\u54C1\u8D28\u7ED3\u6784", "\u66FF\u4EE3\u54C1\u4EF7\u683C", "\u52A0\u5DE5\u5229\u6DA6", "\u5E93\u5B58\u5468\u671F", "\u6E20\u9053\u5E93\u5B58", "\u96F6\u552E\u4EF7\u683C", "\u8BA2\u5355\u79EF\u538B", "\u671F\u8D27\u57FA\u5DEE", "\u5E02\u573A\u60C5\u7EEA", "\u968F\u673A\u566A\u58F0"];
var dt = [{ title: "\u5168\u7403\u7CAE\u98DF\u4F9B\u5E94\u7D27\u5F20", bias: 0.018, vol: 1.5, desc: "\u56FD\u9645\u5E93\u5B58\u5904\u4E8E\u4F4E\u4F4D\uFF0C\u4E2D\u957F\u671F\u652F\u6491\u519C\u4EA7\u54C1\u91CD\u5FC3\u4E0A\u79FB" }, { title: "\u4E3B\u4EA7\u533A\u4E30\u6536\u9884\u671F\u5347\u6E29", bias: -0.014, vol: 1.35, desc: "\u79CD\u690D\u9762\u79EF\u6269\u5F20\u53E0\u52A0\u98CE\u8C03\u96E8\u987A\uFF0C\u4F9B\u7ED9\u9884\u671F\u5BBD\u677E" }, { title: "\u6781\u7AEF\u5E72\u65F1\u6301\u7EED\u8513\u5EF6", bias: 0.016, vol: 1.55, desc: "\u4E3B\u4EA7\u533A\u51CF\u4EA7\u62C5\u5FE7\u6301\u7EED\u53D1\u9175\uFF0C\u8FDC\u6708\u6EA2\u4EF7\u8D70\u9614" }, { title: "\u6D88\u8D39\u590D\u82CF\u9910\u996E\u653E\u91CF", bias: 0.012, vol: 1.25, desc: "\u9910\u996E\u4E0E\u98DF\u54C1\u6DF1\u52A0\u5DE5\u91C7\u8D2D\u79EF\u6781\uFF0C\u9700\u6C42\u7A33\u6B65\u56DE\u6696" }, { title: "\u8FDB\u51FA\u53E3\u8D38\u6613\u653F\u7B56\u8C03\u6574", bias: -0.01, vol: 1.45, desc: "\u8D38\u6613\u5173\u7A0E\u4E0E\u68C0\u75AB\u53D8\u5316\u653E\u5927\u8DE8\u5883\u62A5\u4EF7\u6CE2\u52A8" }, { title: "\u80FD\u6E90\u519C\u8D44\u6210\u672C\u4E0A\u6DA8", bias: 0.013, vol: 1.3, desc: "\u5316\u80A5\u51B7\u94FE\u4E0E\u5E72\u7EBF\u8FD0\u8D39\u4E0A\u5347\uFF0C\u63A8\u9AD8\u79CD\u690D\u6210\u672C\u5E95\u7EBF" }];
var ft = [{ title: "\u6C14\u8C61\u53F0\u53D1\u5E03\u519C\u4E1A\u6C14\u8C61\u5468\u62A5", text: "\u672C\u5468\u6574\u4F53\u5149\u6E29\u5339\u914D\u826F\u597D\uFF0C\u5EFA\u8BAE\u9002\u65F6\u6392\u704C\u9632\u8303\u5C40\u90E8\u75C5\u866B\u5BB3\u3002" }, { title: "\u7701\u57CE\u751F\u9C9C\u6279\u53D1\u6307\u6570\u5C0F\u5E45\u9707\u8361", text: "\u5546\u8D85\u5907\u8D27\u8282\u594F\u7A33\u5065\uFF0C\u4F18\u8D28\u7CBE\u54C1\u519C\u4EA7\u6EA2\u4EF7\u660E\u663E\u9AD8\u4E8E\u901A\u8D27\u3002" }, { title: "\u8FDC\u6D0B\u6E2F\u96C6\u88C5\u7BB1\u8FD0\u4EF7\u6307\u6570\u66F4\u65B0", text: "\u56FD\u9645\u822A\u7EBF\u8FD0\u529B\u7D27\u5F20\uFF0C\u51FA\u53E3\u578B\u519C\u4EA7\u54C1\u57FA\u5DEE\u6CE2\u52A8\u52A0\u5267\u3002" }, { title: "\u6DF1\u52A0\u5DE5\u4EA7\u4E1A\u56ED\u5F00\u5DE5\u7387\u521B\u65B0\u9AD8", text: "\u679C\u6C41\u3001\u9171\u6599\u4E0E\u793C\u76D2\u8BA2\u5355\u5145\u8DB3\uFF0C\u9AD8\u9636\u539F\u6599\u6536\u8D2D\u79EF\u6781\u3002" }, { title: "\u5927\u5B97\u671F\u8D27\u4EA4\u6613\u6240\u4FDD\u8BC1\u91D1\u63D0\u793A", text: "\u4E34\u8FD1\u4EA4\u5272\u65E5\u5408\u7EA6\u6CE2\u52A8\u52A0\u5927\uFF0C\u8BF7\u4EA4\u6613\u8005\u63D0\u524D\u505A\u597D\u5907\u8D27\u6216\u5E73\u4ED3\u3002" }, { title: "\u51B7\u94FE\u7269\u6D41\u9AA8\u5E72\u7F51\u63D0\u901F\u6269\u5BB9", text: "\u8DE8\u533A\u57DF\u8C03\u8FD0\u635F\u8017\u8FDB\u4E00\u6B65\u4E0B\u964D\uFF0C\u9C9C\u679C\u852C\u83DC\u6D41\u901A\u5468\u671F\u7F29\u77ED\u3002" }, { title: "\u7EFF\u8272\u519C\u4E1A\u79CD\u690D\u8865\u8D34\u6301\u7EED\u843D\u5730", text: "\u63A8\u884C\u8F6E\u4F5C\u4E0E\u6709\u673A\u80A5\u65BD\u7528\u7684\u5408\u89C4\u519C\u573A\u4EAB\u53D7\u54C1\u8D28\u4E0E\u4EA7\u91CF\u52A0\u6210\u3002" }, { title: "\u519C\u4EA7\u54C1\u671F\u73B0\u5957\u5229\u8D44\u91D1\u6D3B\u8DC3", text: "40\u4F4D\u4E13\u804C\u5957\u5229\u8005\u6301\u7EED\u626B\u63CF\u56DB\u5927\u5E02\u573A\u4EF7\u5DEE\uFF0C\u63A8\u52A8\u671F\u73B0\u6536\u655B\u3002" }];
var Ct = [{ id: "first_harvest", title: "\u7B2C\u4E00\u6876\u6536\u6210", desc: "\u7D2F\u8BA1\u6536\u83B7 1 kg \u519C\u4EA7\u54C1", metric: "harvested", target: 1, reward: 500 }, { id: "big_harvest", title: "\u4E30\u6536\u8FBE\u4EBA", desc: "\u7D2F\u8BA1\u6536\u83B7 1000 kg \u519C\u4EA7\u54C1", metric: "harvested", target: 1e3, reward: 3e3 }, { id: "trader", title: "\u5E02\u573A\u73A9\u5BB6", desc: "\u7D2F\u8BA1\u73B0\u8D27\u9500\u552E 1000 \u4EF6/kg", metric: "sold", target: 1e3, reward: 5e3 }, { id: "factory", title: "\u52A0\u5DE5\u5382\u4E3B", desc: "\u7D2F\u8BA1\u5B8C\u6210 10 \u6279\u6DF1\u52A0\u5DE5", metric: "processed", target: 10, reward: 6e3 }, { id: "contractor", title: "\u957F\u671F\u4F9B\u5E94\u5546", desc: "\u7D2F\u8BA1\u4EA4\u4ED8 5 \u7B14\u5546\u8D38\u8BA2\u5355", metric: "orders", target: 5, reward: 8e3 }, { id: "builder", title: "\u57FA\u5EFA\u8FBE\u4EBA", desc: "\u7D2F\u8BA1\u89E3\u9501 5 \u9879\u6269\u5EFA\u5347\u7EA7", metric: "upgrades", target: 5, reward: 1e4 }];
var It = [{ id: "harvested", title: "\u6536\u83B7\u519C\u4EA7\u54C1 (kg)", target: 120, reward: 350 }, { id: "sold", title: "\u5B8C\u6210\u73B0\u8D27\u9500\u552E (\u4EF6/kg)", target: 150, reward: 450 }, { id: "processed", title: "\u5B8C\u6210\u6DF1\u52A0\u5DE5\u751F\u4EA7 (\u6279)", target: 2, reward: 500 }, { id: "orders", title: "\u5B8C\u6210\u5546\u8D38\u76F4\u4F9B\u8BA2\u5355 (\u5355)", target: 1, reward: 650 }];
var De = "__REPLACE_WITH_ADMIN_PASSWORD__";
var ze = 48;
var Ae = 1e3;
var He = 32;
var Tt = 30;
var mt = { \u666E\u901A: 1, \u6807\u51C6: 2, \u4F18\u8D28: 2, \u7CBE\u54C1: 3, \u7279\u7EA7: 4 };
function Gt(q) {
  return Te.tools.some((t) => t.id === q);
}
__name(Gt, "Gt");
function Yt(q) {
  return Te.seeds.some((t) => t.id === q);
}
__name(Yt, "Yt");
function st(q) {
  return Gt(q) || Yt(q);
}
__name(st, "st");
function jt(q) {
  return Te.tools.find((t) => t.id === q) || Te.seeds.find((t) => t.id === q) || null;
}
__name(jt, "jt");
function Ve(q) {
  return be[q] || xe[q] || jt(q);
}
__name(Ve, "Ve");
function oe(q) {
  return Ve(q)?.name || q;
}
__name(oe, "oe");
function $e() {
  return [...Object.keys(be), ...Object.keys(xe), ...Te.tools.map((q) => q.id), ...Te.seeds.map((q) => q.id)];
}
__name($e, "$e");
function rt() {
  return [...Object.keys(be), ...Object.keys(xe)];
}
__name(rt, "rt");
function it(q) {
  return st(q) ? 0.2 : 1;
}
__name(it, "it");
function Dt(q) {
  return st(q) ? "\u4EF6" : "kg";
}
__name(Dt, "Dt");
function pt(q) {
  return q >= 90 ? { grade: "\u7279\u7EA7", cls: "quality-epic" } : q >= 75 ? { grade: "\u7CBE\u54C1", cls: "quality-rare" } : q >= 50 ? { grade: "\u4F18\u8D28", cls: "quality-good" } : { grade: "\u666E\u901A", cls: "quality-normal" };
}
__name(pt, "pt");
var us = Ut(Ot(), 1);
var Ce = globalThis;
Ce.MARKETS_CONFIG = ye;
Ce.CROPS_CONFIG = be;
Ce.SEASONS = Ye;
var yt = Ce.MultiAgentMarket;
var Oe = Ce.EXCHANGE_FEES;
var Fe = Number(Ce.FUTURES_DELIVERY_CYCLE_DAYS) || 30;
var Le = Array.isArray(Ce.ALL_SEED_PRODUCT_IDS) ? [...Ce.ALL_SEED_PRODUCT_IDS] : Te.seeds.map((q) => q.id);
var Ee = Ce.DEFAULT_SIM_CONFIG || { seedDropProb0: 0.35, seedDropProb1: 0.45, seedDropProb2: 0.2, cropDeathBaseProb: 0.03, cropDeathStressBonus: 0.06, cropDeathMaxProb: 0.35, futuresDeliveryCycleDays: Fe, closedProducts: [...Le] };
var Ht = typeof Ce.getNextUnifiedDeliveryDay == "function" ? Ce.getNextUnifiedDeliveryDay : (q) => (Math.floor(Math.max(1, Math.floor(Number(q) || 1)) / 30) + 1) * 30;
function ge(q, t, n) {
  return Math.max(t, Math.min(n, q));
}
__name(ge, "ge");
function U(q) {
  return Math.round((Number(q) || 0) * 100) / 100;
}
__name(U, "U");
function Pe(q, t) {
  return Math.floor(Math.random() * (t - q + 1)) + q;
}
__name(Pe, "Pe");
function Je(q) {
  let t = /* @__PURE__ */ __name((n) => n < 10 ? "0" + n : String(n), "t");
  return `${Ye[q.seasonIndex]} D${q.day} ${t(q.hour)}:${t(q.minute)}`;
}
__name(Je, "Je");
var Vt = /* @__PURE__ */ new Set(["time", "weather", "markets", "news", "marketFactors", "simConfig"]);
var Xe = class {
  static {
    __name(this, "Xe");
  }
  saveVersion = 7;
  dayDurationRealSec = Tt;
  timeSpeedMultiplier = 1;
  currentSpotMarketId = "local";
  currentSpotCategory = "agri";
  currentSpotProductId = "wheat";
  currentFutureProductId = "wheat";
  activeSpotLevels = 50;
  activeFutLevels = 50;
  rev = 1;
  state;
  multiAgentMarket = null;
  workers = [];
  workerCoords = /* @__PURE__ */ new Map();
  _minuteFrac = 0;
  _lastMarketTickAt = 0;
  _lastWorkerScanAt = 0;
  _lastSyncFlushAt = 0;
  worldState;
  worldFutures;
  players = /* @__PURE__ */ new Map();
  _activePlayerId = "PLAYER";
  _playerStack = [];
  worldStorageDirty = false;
  worldHeavyDirty = false;
  dirtyKlines = /* @__PURE__ */ new Map();
  klineQueryProvider;
  dirtySlices = /* @__PURE__ */ new Set();
  dirtyPlots = /* @__PURE__ */ new Set();
  dirtyWorkers = /* @__PURE__ */ new Set();
  pendingNotices = [];
  bookDirtyKeys = /* @__PURE__ */ new Set();
  storageDirty = false;
  heavyDirty = false;
  constructor(t, n) {
    let r = !t, i = t ? this.migrateState(t) : this.getInitialState();
    if (this.worldState = { time: i.time, simConfig: i.simConfig, weather: i.weather, weatherForecast: i.weatherForecast, markets: i.markets, news: i.news || [], marketFactors: i.marketFactors || {} }, this.worldFutures = { quotes: i.futures?.quotes || {}, available: i.futures?.available || [], insuranceFund: Number(i.futures?.insuranceFund ?? 5e5) }, i.timeSpeedMultiplier !== void 0) {
      let h = Number(i.timeSpeedMultiplier);
      [0, 1, 2, 4].includes(h) && (this.timeSpeedMultiplier = h);
    }
    let c = this._makePlayerFromState("PLAYER", "", i);
    if (this.players.set("PLAYER", c), this.state = {}, this._bindPlayer(c), this.ensureProgression(), this.state.orders?.length || this.generateDailyOrders(), (!this.worldFutures.quotes || Object.keys(this.worldFutures.quotes).length === 0) && this.generateDailyFuturesContracts(), this.rebuildWorkers(), Array.isArray(n?.playersState)) {
      for (let h of n.playersState) h?.playerId && this.importPlayerState(h.playerId, h.state, h.username || "");
      this._bindPlayer(this.players.get("PLAYER"));
    }
    r && this._seedInitialDailyKlinesToDirty(), !n?.skipMarketBootstrap && yt && this.initMarket(n?.agentsState || null);
  }
  normalizePlayerId(t) {
    let n = String(t || "").trim();
    return !n || n === "PLAYER" ? "PLAYER" : n.startsWith("PLAYER:") ? n : `PLAYER:${n}`;
  }
  getPlayerDisplayName(t) {
    if (t === "PLAYER") return "\u73A9\u5BB6(\u6211)";
    let n = this.normalizePlayerId(t), r = this.players.get(n);
    return r?.username ? r.username : `\u73A9\u5BB6 ${n.replace(/^PLAYER:/, "").slice(0, 8)}`;
  }
  _attachWorldFuturesProxy(t) {
    let n = this.worldFutures;
    return Object.defineProperty(t, "quotes", { enumerable: true, configurable: true, get: /* @__PURE__ */ __name(() => n.quotes, "get"), set: /* @__PURE__ */ __name((r) => {
      n.quotes = r || {};
    }, "set") }), Object.defineProperty(t, "available", { enumerable: true, configurable: true, get: /* @__PURE__ */ __name(() => n.available, "get"), set: /* @__PURE__ */ __name((r) => {
      n.available = Array.isArray(r) ? r : [];
    }, "set") }), Object.defineProperty(t, "insuranceFund", { enumerable: true, configurable: true, get: /* @__PURE__ */ __name(() => n.insuranceFund, "get"), set: /* @__PURE__ */ __name((r) => {
      n.insuranceFund = Number(r) || 0;
    }, "set") }), t;
  }
  _makePlayerFromState(t, n, r) {
    let i = this.getInitialPlayerDefaults(), c = r.futures || {}, h = { holdings: Array.isArray(c.holdings) ? c.holdings : [], positions: Array.isArray(c.positions) ? c.positions : [], openOrders: Array.isArray(c.openOrders) ? c.openOrders : [], stopOrders: Array.isArray(c.stopOrders) ? c.stopOrders : [], fills: Array.isArray(c.fills) ? c.fills : [], cashSettlement: Number(c.cashSettlement) || 0, marginMode: c.marginMode === "cross" ? "cross" : "isolated" };
    return this._attachWorldFuturesProxy(h), { playerId: t, username: n || "", cash: r.cash !== void 0 ? Number(r.cash) : i.cash, playerCanPlant: r.playerCanPlant !== false, plots: Array.isArray(r.plots) ? r.plots : i.plots, warehouse: r.warehouse || i.warehouse, spotLimitOrders: Array.isArray(r.spotLimitOrders) ? r.spotLimitOrders : [], spotStopOrders: Array.isArray(r.spotStopOrders) ? r.spotStopOrders : [], spotFills: Array.isArray(r.spotFills) ? r.spotFills : [], futures: h, orders: Array.isArray(r.orders) ? r.orders : [], workshop: r.workshop || i.workshop, upgrades: Array.isArray(r.upgrades) ? r.upgrades : i.upgrades, workerUpgrades: r.workerUpgrades || i.workerUpgrades, finance: r.finance || i.finance, logs: Array.isArray(r.logs) ? r.logs : [], progression: r.progression || i.progression, workers: [], workerCoords: /* @__PURE__ */ new Map(), dirtySlices: /* @__PURE__ */ new Set(), dirtyPlots: /* @__PURE__ */ new Set(), dirtyWorkers: /* @__PURE__ */ new Set(), pendingNotices: [], storageDirty: false, heavyDirty: false, rev: 1, lastSyncFlushAt: 0 };
  }
  getInitialPlayerDefaults() {
    return { cash: 500, playerCanPlant: true, plots: this.createInitialPlots(Ae, He), warehouse: { maxWeight: 600, maxSlots: 14, capacityUpgradeCap: 1e6, items: [{ id: "init_item_1", cropId: "water_bucket", quantity: 20, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_item_2", cropId: "fertilizer_pack", quantity: 10, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_item_3", cropId: "weed_tool", quantity: 15, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_item_4", cropId: "pest_spray", quantity: 10, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_seed_1", cropId: "seed_wheat", quantity: 16, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_seed_2", cropId: "seed_corn", quantity: 10, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }] }, spotLimitOrders: [], spotStopOrders: [], spotFills: [], futures: { holdings: [], positions: [], openOrders: [], stopOrders: [], fills: [], cashSettlement: 0, marginMode: "isolated" }, orders: [], workshop: { level: 1, maxSlots: 1, batchSize: 1, speedMultiplier: 1, efficiency: 1, runningLines: [] }, upgrades: JSON.parse(JSON.stringify(je)), workerUpgrades: { water: { level: 1 }, weed: { level: 1 }, fertilize: { level: 1 }, pest: { level: 1 }, planter_1: { level: 1, assignedCrop: "wheat", assignedRows: "all" }, planter_2: { level: 1, assignedCrop: "corn", assignedRows: "all" }, planter_3: { level: 1, assignedCrop: "tomato", assignedRows: "all" }, planter_4: { level: 1, assignedCrop: "strawberry", assignedRows: "all" }, planter_5: { level: 1, assignedCrop: "potato", assignedRows: "all" }, harvester_1: { level: 1, assignedRows: "all" }, harvester_2: { level: 1, assignedRows: "all" }, harvester_3: { level: 1, assignedRows: "all" }, harvester_4: { level: 1, assignedRows: "all" }, harvester_5: { level: 1, assignedRows: "all" } }, finance: { totalRevenue: 0, totalExpense: 0, yesterdayStorageCost: 0 }, logs: [], progression: { level: 1, xp: 0, xpToNext: 500, daily: { harvested: 0, sold: 0, processed: 0, orders: 0 }, lifetime: { harvested: 0, sold: 0, processed: 0, orders: 0, upgrades: 0 }, dailyTasks: [], achievements: [], event: null } };
  }
  _flushActivePlayer() {
    let t = this.players.get(this._activePlayerId);
    !t || !this.state || (this.worldState.time = this.state.time, this.worldState.simConfig = this.state.simConfig, this.worldState.weather = this.state.weather, this.worldState.weatherForecast = this.state.weatherForecast, this.worldState.markets = this.state.markets, this.worldState.news = this.state.news, this.worldState.marketFactors = this.state.marketFactors, t.cash = this.state.cash, t.playerCanPlant = this.state.playerCanPlant !== false, t.plots = this.state.plots, t.warehouse = this.state.warehouse, t.spotLimitOrders = this.state.spotLimitOrders, t.spotStopOrders = this.state.spotStopOrders, t.spotFills = this.state.spotFills, t.futures = this.state.futures, t.orders = this.state.orders, t.workshop = this.state.workshop, t.upgrades = this.state.upgrades, t.workerUpgrades = this.state.workerUpgrades, t.finance = this.state.finance, t.logs = this.state.logs, t.progression = this.state.progression, t.workers = this.workers, t.workerCoords = this.workerCoords, t.dirtySlices = this.dirtySlices, t.dirtyPlots = this.dirtyPlots, t.dirtyWorkers = this.dirtyWorkers, t.pendingNotices = this.pendingNotices, t.storageDirty = this.storageDirty, t.heavyDirty = this.heavyDirty, t.rev = this.rev, t.lastSyncFlushAt = this._lastSyncFlushAt);
  }
  _bindPlayer(t) {
    this._activePlayerId = t.playerId, this._attachWorldFuturesProxy(t.futures), this.state = { time: this.worldState.time, simConfig: this.worldState.simConfig, weather: this.worldState.weather, weatherForecast: this.worldState.weatherForecast, markets: this.worldState.markets, news: this.worldState.news, marketFactors: this.worldState.marketFactors, cash: t.cash, playerCanPlant: t.playerCanPlant, plots: t.plots, warehouse: t.warehouse, spotLimitOrders: t.spotLimitOrders, spotStopOrders: t.spotStopOrders, spotFills: t.spotFills, futures: t.futures, orders: t.orders, workshop: t.workshop, upgrades: t.upgrades, workerUpgrades: t.workerUpgrades, finance: t.finance, logs: t.logs, progression: t.progression }, this.workers = t.workers, this.workerCoords = t.workerCoords, this.dirtySlices = t.dirtySlices, this.dirtyPlots = t.dirtyPlots, this.dirtyWorkers = t.dirtyWorkers, this.pendingNotices = t.pendingNotices, this.storageDirty = t.storageDirty, this.heavyDirty = t.heavyDirty, this.rev = t.rev, this._lastSyncFlushAt = t.lastSyncFlushAt;
  }
  ensurePlayer(t, n) {
    let r = this.normalizePlayerId(t), i = this.players.get(r);
    if (i) n && !i.username && (i.username = n, i.storageDirty = true);
    else {
      let c = this.getInitialPlayerDefaults();
      i = this._makePlayerFromState(r, n || "", c), i.storageDirty = true, this.players.set(r, i), this.withPlayer(r, () => {
        this.ensureProgression(), this.generateDailyOrders(), this.rebuildWorkers();
      });
    }
    return i;
  }
  withPlayer(t, n, r) {
    let i = this.normalizePlayerId(t || this._activePlayerId);
    if (i === this._activePlayerId) {
      if (r) {
        let p = this.players.get(i);
        p && !p.username && (p.username = r);
      }
      return n();
    }
    let c = this.ensurePlayer(i, r);
    this._flushActivePlayer();
    let h = this._activePlayerId;
    this._playerStack.push(h), this._bindPlayer(c);
    try {
      return n();
    } finally {
      this._flushActivePlayer();
      let p = this._playerStack.pop() || "PLAYER", M = this.players.get(p) || this.players.get("PLAYER");
      this._bindPlayer(M);
    }
  }
  exportPlayerState(t) {
    let n = this.normalizePlayerId(t);
    n === this._activePlayerId && this._flushActivePlayer();
    let r = this.players.get(n);
    if (!r) return null;
    let i = r.plots.filter((h) => h.unlocked).length, c = r.plots.filter((h) => h.crop !== null || h.soilFertility !== 80 || h.soilWater !== 65 || h.weeds !== 0 || h.pests !== 0 || h.consecutiveCropsCount !== 0 || h.lastHarvestedCropId !== null || h.unlocked && h.id >= i || !h.unlocked && h.id < i);
    return { playerId: r.playerId, username: r.username, cash: U(r.cash), playerCanPlant: r.playerCanPlant, plotsCompact: { unlockedCount: i, customPlots: c }, warehouse: r.warehouse, spotLimitOrders: r.spotLimitOrders, spotStopOrders: r.spotStopOrders, spotFills: (r.spotFills || []).slice(0, 60), futures: { holdings: r.futures.holdings || [], positions: r.futures.positions || [], openOrders: r.futures.openOrders || [], stopOrders: r.futures.stopOrders || [], fills: (r.futures.fills || []).slice(0, 60), cashSettlement: r.futures.cashSettlement || 0, marginMode: r.futures.marginMode === "cross" ? "cross" : "isolated" }, orders: r.orders, workshop: r.workshop, upgrades: r.upgrades, workerUpgrades: r.workerUpgrades, finance: r.finance, logs: (r.logs || []).slice(0, 60), progression: r.progression };
  }
  importPlayerState(t, n, r) {
    let i = this.normalizePlayerId(t), c = this.getInitialPlayerDefaults(), h = n && typeof n == "object" ? n : {}, p;
    if (Array.isArray(h.plots) && h.plots.length >= Ae) p = h.plots;
    else if (h.plotsCompact && typeof h.plotsCompact == "object") {
      let I = ge(Number(h.plotsCompact.unlockedCount) || He, 0, Ae);
      if (p = this.createInitialPlots(Ae, I), Array.isArray(h.plotsCompact.customPlots)) for (let A of h.plotsCompact.customPlots) A && typeof A.id == "number" && A.id >= 0 && A.id < Ae && (p[A.id] = { ...p[A.id], ...A });
    } else p = c.plots;
    let M = new Map((Array.isArray(h.upgrades) ? h.upgrades : []).map((I) => [I.id, I])), _ = je.map((I) => {
      let A = M.get(I.id);
      return A ? { ...I, unlocked: !!A.unlocked } : { ...I };
    }), R = { ...c, ...h, plots: p, upgrades: _, warehouse: { ...c.warehouse, ...h.warehouse || {} }, workshop: { ...c.workshop, ...h.workshop || {} }, finance: { ...c.finance, ...h.finance || {} }, workerUpgrades: { ...c.workerUpgrades, ...h.workerUpgrades || {} }, progression: { ...c.progression, ...h.progression || {} } }, T = this._makePlayerFromState(i, r || h.username || "", R);
    return this.players.set(i, T), this.withPlayer(i, () => {
      this.ensureProgression(), this.state.orders?.length || this.generateDailyOrders(), this.rebuildWorkers();
    }), i === this._activePlayerId && this._bindPlayer(T), T;
  }
  getAllPlayerFuturesPositions(t) {
    this._flushActivePlayer();
    let n = [];
    for (let [r, i] of this.players.entries()) for (let c of i.futures?.positions || []) !c || c.contracts <= 0 || t && c.productId !== t || n.push({ ownerId: r, pos: c });
    return n;
  }
  getAllSavedPlayerOrders() {
    this._flushActivePlayer();
    let t = [], n = [], r = [], i = [];
    for (let [c, h] of this.players.entries()) {
      for (let p of h.spotLimitOrders || []) t.push({ ...p, ownerId: c });
      for (let p of h.spotStopOrders || []) n.push({ ...p, ownerId: c });
      for (let p of h.futures?.openOrders || []) r.push({ ...p, ownerId: c });
      for (let p of h.futures?.stopOrders || []) i.push({ ...p, ownerId: c });
    }
    return { spotLimitOrders: t, spotStopOrders: n, futOpenOrders: r, futStopOrders: i };
  }
  getPlayerCashForDelivery(t) {
    let n = this.normalizePlayerId(t || this._activePlayerId);
    return n === this._activePlayerId ? Math.max(0, Number(this.state.cash) || 0) : Math.max(0, Number(this.players.get(n)?.cash) || 0);
  }
  onPlayerDeliverySettled(t) {
    for (let n of t) this.withPlayer(n, () => {
      this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "warehouse", "finance", "news");
    });
  }
  _recordDirtyKline(t, n, r, i) {
    let c = Math.floor(Number(r) || 0);
    if (c <= 0 || !i) return;
    let h = { seriesKey: t, interval: n, bucketKey: c, bar: { open: U(i.open), high: U(i.high), low: U(i.low), close: U(i.close), volume: Math.max(0, Number(i.volume) || 0), day: i.day != null ? Number(i.day) : void 0, ts: i.ts != null ? Number(i.ts) : void 0 } };
    this.dirtyKlines.set(`${t}|${n}|${c}`, h);
  }
  _seedInitialDailyKlinesToDirty() {
    for (let t of ye) {
      let n = this.worldState.markets?.[t.id];
      if (n?.klineHistory) for (let [r, i] of Object.entries(n.klineHistory)) for (let c of i || []) c?.day != null && this._recordDirtyKline(`SPOT|${t.id}|${r}`, "day", c.day, c);
    }
    for (let [t, n] of Object.entries(this.worldFutures.quotes || {})) for (let r of n?.history || []) r?.day != null && this._recordDirtyKline(`FUT|${t}`, "day", r.day, r);
  }
  onKlineBarUpdated(t, n, r) {
    if (!r || r.ts == null || (this._recordDirtyKline(t, n, Number(r.ts), r), n !== "1s")) return;
    let i = Math.max(1, Math.floor(Number(this.worldState.time?.totalDaysPassed) || 1));
    if (t.startsWith("SPOT|")) {
      let c = t.split("|"), h = c[1], p = c[2], M = this.worldState.markets?.[h], _ = this.multiAgentMarket?.spotBooks?.[`${h}|${p}`];
      if (!M) return;
      M.klineHistory[p] || (M.klineHistory[p] = []);
      let R = M.klineHistory[p], T = R.length && R[R.length - 1].day === i ? R[R.length - 1] : null;
      if (T) T.high = U(Math.max(T.high, r.high)), T.low = U(Math.min(T.low, r.low)), T.close = U(r.close), T.volume = Math.max(T.volume || 0, Math.round(_?.dayVolume || 0));
      else {
        let I = R.length ? R[R.length - 1].close : r.open;
        T = { open: U(I), high: U(Math.max(I, r.high)), low: U(Math.min(I, r.low)), close: U(r.close), volume: Math.max(0, Math.round(_?.dayVolume || r.volume || 0)), day: i }, R.push(T);
      }
      this._recordDirtyKline(t, "day", i, T);
    } else if (t.startsWith("FUT|")) {
      let c = t.slice(4), h = this.worldFutures.quotes?.[c], p = this.multiAgentMarket?.futBooks?.[c];
      if (!h) return;
      Array.isArray(h.history) || (h.history = []);
      let M = h.history, _ = M.length && M[M.length - 1].day === i ? M[M.length - 1] : null;
      if (_) _.high = U(Math.max(_.high, r.high)), _.low = U(Math.min(_.low, r.low)), _.close = U(r.close), _.volume = Math.max(_.volume || 0, Math.round(p?.dayVolume || 0));
      else {
        let R = M.length ? M[M.length - 1].close : r.open;
        _ = { open: U(R), high: U(Math.max(R, r.high)), low: U(Math.min(R, r.low)), close: U(r.close), volume: Math.max(0, Math.round(p?.dayVolume || r.volume || 0)), day: i }, M.push(_);
      }
      this._recordDirtyKline(t, "day", i, _);
    }
  }
  initMarket(t) {
    if (yt) try {
      this.multiAgentMarket = new yt(this), this.multiAgentMarket.bootstrap(16), Array.isArray(t) && t.length > 0 && this.multiAgentMarket.importAgentsState?.(t), this.multiAgentMarket.enforceClosedProducts?.();
      for (let n of this.players.keys()) this.withPlayer(n, () => {
        this._syncSpotOrdersState(), this._syncFuturesOrdersState();
      });
      this.addLog(`\u4E91\u7AEF\u591A\u667A\u80FD\u4F53\u64AE\u5408\u5F15\u64CE\u5DF2\u542F\u52A8\uFF1A240 \u4F4D\u771F\u5B9E\u91D1\u878D\u4EA4\u6613\u8005\uFF0812\u7C7B\u89D2\u8272\uFF09\xB7 ${$e().length} \u79CD\u5546\u54C1 \xB7 4 \u5927\u533A\u57DF\u5E02\u573A \xB7 \u6700\u9AD8500\u6863\u6DF1\u5EA6\u3002`);
    } catch (n) {
      console.error("MultiAgentMarket init failed:", n);
    }
  }
  isProductMarketClosed(t) {
    if (!t) return false;
    let n = this.worldState?.simConfig?.closedProducts;
    return Array.isArray(n) ? n.includes(t) : Le.includes(t);
  }
  getNextUnifiedDeliveryDay(t) {
    return Ht(t ?? (this.state?.time?.totalDaysPassed || 1));
  }
  rollHarvestSeedDrop() {
    let t = this.state?.simConfig || Ee, n = Math.max(0, Number(t.seedDropProb0) || 0), r = Math.max(0, Number(t.seedDropProb1) || 0), i = Math.max(0, Number(t.seedDropProb2) || 0), c = n + r + i;
    if (c <= 0) return 0;
    let h = Math.random() * c;
    return h < n ? 0 : h < n + r ? 1 : 2;
  }
  calcDailyCropDeathProb(t, n) {
    let r = this.state?.simConfig || Ee, i = ge(Number(r.cropDeathBaseProb ?? 0.03), 0, 1), c = ge(Number(r.cropDeathStressBonus ?? 0.06), 0, 1), h = ge(Math.max(i, Number(r.cropDeathMaxProb ?? 0.35)), 0, 1);
    if (i <= 0 && c <= 0) return 0;
    let p = i;
    (t?.soilWater ?? 50) < 15 && (p += c), (t?.pests ?? 0) > 60 && (p += c);
    let M = String(n?.name || "");
    return (M.includes("\u5E72\u65F1") || M.includes("\u66B4\u96E8")) && (p += c * 0.5), ge(p, 0, h);
  }
  getAllMarketProductIds() {
    return $e();
  }
  getAllFuturesProductIds() {
    return rt();
  }
  isSupplyItem(t) {
    return st(t);
  }
  getRawMarketPrice(t) {
    let n = Ve(t);
    return n && typeof n.basePrice == "number" ? n.basePrice : n && typeof n.price == "number" ? n.price : 10;
  }
  getRecipeInputCost(t) {
    let n = xe[t];
    if (!n) return 0;
    let r = 0;
    for (let [i, c] of Object.entries(n.input)) r += this.getRawMarketPrice(i) * c;
    return r;
  }
  getProductEconomicBasePrice(t) {
    let n = xe[t];
    if (n) {
      let r = this.getRecipeInputCost(t);
      return U(Math.max(0.5, r / n.outputYield + Math.max(1, n.processDays * 1.8)) * 1.18);
    }
    return this.getRawMarketPrice(t);
  }
  onAgentLiquidation(t) {
    this.addNews("\u5F3A\u5E73\u5FEB\u8BAF", `${t.agentName || t.agentId} \u671F\u8D27 ${oe(t.productId)} \u89E6\u53D1\u7206\u4ED3\u5F3A\u5E73`), this.markDirty("news");
  }
  onAgentBankrupt(t) {
    this.addNews("\u7834\u4EA7\u516C\u544A", `${t.agentName || t.agentId} \u6743\u76CA\u8017\u5C3D\u7834\u4EA7\u6DD8\u6C70\uFF0C\u5168\u90E8\u6302\u5355\u5DF2\u64A4\u9500`), this.markDirty("news");
  }
  onAgentDelivery(t) {
    (t.type === "DEFAULT" || t.defaulted) && (this.addNews("\u4EA4\u5272\u8FDD\u7EA6", `${t.agentName || t.agentId} ${oe(t.productId)} \u5230\u671F\u8FDD\u7EA6\u5F3A\u5E73\uFF0C\u7F5A\u6536 5% \u5F3A\u5E73\u8D39`), this.markDirty("news"));
  }
  onPlayerSpotFill(t, n, r, i, c, h) {
    let p = i || t.takerOrder || {}, M = h || p.ownerId || this._activePlayerId;
    this.withPlayer(M, () => {
      let _ = n || p.marketId || t.marketId || this.currentSpotMarketId, R = r || p.productId || t.productId, T = ye.find((ve) => ve.id === _) || ye[0], I = p.side || t.side, A = Number(t.qty) || 0, x = Number(t.price) || 0;
      if (A <= 0) return;
      let G = x * A, ie = c === "maker" || !!t.isMaker, ee = ie ? Oe.spot.maker : Oe.spot.taker, se = G * ee, V = G * T.transportCostRate;
      if (I === "buy") {
        let ve = G + se + V, ne = Math.min(p.remainingFrozenCash || 0, ve);
        p.remainingFrozenCash = Math.max(0, (p.remainingFrozenCash || 0) - ne);
        let e = ve - ne;
        e > 0 && (this.state.cash = Math.max(0, this.state.cash - e)), this.state.finance.totalExpense += ve, this.addWarehouseItem(R, A, 80, "\u6807\u51C6", true), (p.remaining || 0) <= 0 && (p.remainingFrozenCash || 0) > 0 && (this.state.cash = U(this.state.cash + p.remainingFrozenCash), p.remainingFrozenCash = 0);
      } else {
        let ve = Math.min(A, Number(p.reservedStockQty) || 0);
        ve > 0 && (this._unreserveWarehouseItem(R, ve), p.reservedStockQty = Math.max(0, (Number(p.reservedStockQty) || 0) - ve));
        let ne = Math.max(0, G - se - V);
        this.consumeWarehouseItem(R, A, false), this.state.cash += ne, this.state.finance.totalRevenue += ne, this.recordProgress("sold", A);
      }
      let te = ie || t.makerOwnerId === this._activePlayerId, ce = te ? t.takerOwnerId : t.makerOwnerId, he = te ? t.takerName || this.multiAgentMarket?.getParticipantName?.(ce) || "\u5E02\u573A\u5BF9\u624B\u65B9" : t.makerName || this.multiAgentMarket?.getParticipantName?.(ce) || "\u5E02\u573A\u5BF9\u624B\u65B9", ke = te ? t.takerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(ce) || "" : t.makerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(ce) || "", Ne = { id: t.tradeId || `SF_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, marketId: _, productId: R, side: I, price: U(x), qty: A, fee: U(se + V), counterparty: he, counterpartyId: ce, counterpartyRole: ke, makerOrderId: t.makerOrderId || "", takerOrderId: t.takerOrderId || "", matchType: t.matchType || "CLOB", time: Je(this.state.time), ts: Date.now() };
      this.state.spotFills.unshift(Ne), this.state.spotFills.length > 80 && (this.state.spotFills.length = 80), this._syncSpotOrdersState(), this.markDirty("cash", "warehouse", "finance", "spotFills", "spotOrders", "progression");
      let Ge = (p.remaining || 0) > 0 && p.type === "MARKET" ? `\uFF08\u4F59 ${p.remaining} \u7EE7\u7EED\u5403\u5355\uFF09` : "";
      this.notify(`${I === "buy" ? "\u4E70\u5165" : "\u5356\u51FA"}\u6210\u4EA4\uFF1A${oe(R)} ${A}${Dt(R)} @ \xA5${x.toFixed(2)}\uFF08\u5BF9\u624B\uFF1A${he}\uFF09${Ge}`, "success", "coin");
    });
  }
  onPlayerSpotOrderDone(t, n, r, i, c) {
    let h = c || t?.ownerId || this._activePlayerId;
    this.withPlayer(h, () => {
      let p = Number(t.remainingFrozenCash) || 0;
      if (t.side === "buy" && p > 0) this.state.cash = U(this.state.cash + p), t.remainingFrozenCash = 0;
      else if (t.side === "sell") {
        let M = t.reservedStockQty != null ? Number(t.reservedStockQty) : Number(t.remaining) || 0;
        M > 0 && (this._unreserveWarehouseItem(t.productId, M), t.reservedStockQty = 0);
      }
      this._syncSpotOrdersState(), this.markDirty("cash", "warehouse", "spotOrders"), n === "STP" && this.notify(`\u81EA\u6210\u4EA4\u9632\u8303(STP)\uFF1A\u5DF2\u64A4\u56DE\u6302\u5355 ${t.orderId}`, "warn", "click");
    });
  }
  onPlayerStopTriggered(t, n, r, i) {
    let c = i || n?.ownerId || this._activePlayerId;
    this.withPlayer(c, () => {
      this.notify(`\u6761\u4EF6\u5355\u89E6\u53D1\uFF1A${oe(n.productId)} @ \xA5${Number(r).toFixed(2)}`, "warn", "click"), this._syncSpotOrdersState(), this._syncFuturesOrdersState(), this.markDirty("spotOrders", "futures");
    });
  }
  onPlayerFuturesFill(t, n, r, i, c) {
    let h = r || t.takerOrder || {}, p = c || h.ownerId || this._activePlayerId;
    this.withPlayer(p, () => {
      let M = n || h.productId || t.productId, _ = Number(t.qty) || 0, R = Number(t.price) || 0;
      if (_ <= 0) return;
      let T = i === "maker" || !!t.isMaker, I = !!h.isLiquidation, A = !!h.isDeliveryLiquidation, x = h.feeRateOverride != null ? Number(h.feeRateOverride) : I ? Oe.futures.liquidation : T ? Oe.futures.maker : Oe.futures.taker, G = R * _, ie = G * x, ee = ge(Number(h.marginRate) || 0.1, 0.03, 2), se = ee >= 1 ? 0.03 : Math.max(0.03, +(ee * 0.65).toFixed(4)), V = this.getNextUnifiedDeliveryDay(this.state.time.totalDaysPassed), te = Math.max(1, V - this.state.time.totalDaysPassed);
      if (h.positionAction === "close") this._applyFuturesCloseFill(M, h.side === "sell" ? "long" : "short", _, R, ie, h.targetPositionId, { isLiquidation: I, isDeliveryLiquidation: A, isCrossLiq: !!h.isCrossLiq });
      else {
        let ne = G * ee, e = Math.min(h.remainingFrozenCash || 0, ne + ie);
        h.remainingFrozenCash = Math.max(0, (h.remainingFrozenCash || 0) - e);
        let s = ne + ie - e;
        s > 0 && (this.state.cash = Math.max(0, this.state.cash - s)), this.state.finance.totalExpense += ie, (h.remaining || 0) <= 0 && (h.remainingFrozenCash || 0) > 0 && (this.state.cash = U(this.state.cash + h.remainingFrozenCash), h.remainingFrozenCash = 0);
        let o = h.side === "buy" ? "long" : "short", a = o === "short" ? Math.min(_, h.reservedStockQty || 0) : 0;
        a > 0 && (h.reservedStockQty = Math.max(0, (h.reservedStockQty || 0) - a));
        let l = this.state.futures.positions.find((u) => !u.liquidating && u.productId === M && u.side === o && u.deliveryDay === V && Math.abs(u.marginRate - ee) < 1e-4);
        if (l) {
          let u = l.contracts + _;
          l.entryPrice = U((l.entryPrice * l.contracts + R * _) / u), l.contracts = u, l.margin = U(l.margin + ne), l.reservedStockQty = (l.reservedStockQty || 0) + a, l.liqPrice = this.calculateLiquidationPrice(o, l.entryPrice, l.marginRate, l.maintenanceMarginRate);
        } else this.state.futures.positions.push({ id: `FP_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, contractId: `FUT_${M}`, productId: M, side: o, contracts: _, lockedContracts: 0, reservedStockQty: a, entryPrice: U(R), margin: U(ne), marginRate: ee, maintenanceMarginRate: se, deliveryDays: te, deliveryDay: V, status: "open", liqPrice: this.calculateLiquidationPrice(o, R, ee, se) });
      }
      let ce = T || t.makerOwnerId === this._activePlayerId, he = ce ? t.takerOwnerId : t.makerOwnerId, ke = ce ? t.takerName || this.multiAgentMarket?.getParticipantName?.(he) || "\u5E02\u573A\u5BF9\u624B\u65B9" : t.makerName || this.multiAgentMarket?.getParticipantName?.(he) || "\u5E02\u573A\u5BF9\u624B\u65B9", Ne = ce ? t.takerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(he) || "" : t.makerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(he) || "";
      this.state.futures.fills.unshift({ id: t.tradeId || `FF_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, productId: M, side: h.side, action: I ? "liquidation" : h.positionAction || "open", price: U(R), qty: _, fee: U(ie), tag: A ? "\u4EA4\u5272\u5F3A\u5E73" : I ? "\u5F3A\u5E73" : t.positionActionTag || "", counterparty: ke, counterpartyId: he, counterpartyRole: Ne, makerOrderId: t.makerOrderId || "", takerOrderId: t.takerOrderId || "", matchType: t.matchType || "CLOB", time: Je(this.state.time), ts: Date.now() }), this.state.futures.fills.length > 80 && (this.state.futures.fills.length = 80), this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "finance", "warehouse");
      let Ge = A ? "\u4EA4\u5272\u5F3A\u5E73" : I ? "\u5F3A\u5E73" : h.positionAction === "close" ? "\u5E73\u4ED3" : "\u5F00\u4ED3", ve = (h.remaining || 0) > 0 && h.type === "MARKET" ? `\uFF08\u4F59 ${h.remaining}kg \u7EE7\u7EED\u5403\u5355\uFF09` : "";
      this.notify(`\u671F\u8D27${Ge}\u6210\u4EA4\uFF1A${oe(M)} ${_}kg @ \xA5${R.toFixed(2)}\uFF08\u5BF9\u624B\uFF1A${ke}\uFF09${ve}`, I ? "warn" : "success", I ? "error" : "coin");
    });
  }
  onPlayerFuturesOrderDone(t, n, r, i, c) {
    let h = c || t?.ownerId || this._activePlayerId;
    this.withPlayer(h, () => {
      let p = Number(t.remainingFrozenCash) || 0;
      p > 0 && (this.state.cash = U(this.state.cash + p), t.remainingFrozenCash = 0);
      let M = Number(t.reservedStockQty) || 0;
      M > 0 && (this._unreserveWarehouseItem(t.productId, M), t.reservedStockQty = 0);
      let _ = r != null ? Number(r) : Number(t.remaining) || 0;
      if (t.positionAction === "close" && _ > 0 && t.targetPositionId) {
        let R = this.state.futures.positions.find((T) => T.id === t.targetPositionId);
        R && (R.lockedContracts = Math.max(0, (R.lockedContracts || 0) - _), n === "DELIVERY_SETTLE" && (R.liquidating = false));
      }
      this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "warehouse");
    });
  }
  _applyFuturesCloseFill(t, n, r, i, c, h, p = {}) {
    let M = r, _ = !!p.isCrossLiq || this.state.futures.marginMode === "cross", R = this.state.futures.positions, T = R.filter((A) => h ? A.id === h : A.productId === t && A.side === n), I = Math.min(r, T.reduce((A, x) => A + (Number(x.contracts) || 0), 0)) || r;
    for (let A of T) {
      if (M <= 0) break;
      let x = Math.min(M, A.contracts), G = x / Math.max(1, A.contracts), ie = A.margin * G, ee = c * (x / Math.max(1, I)), se = n === "long" ? (i - A.entryPrice) * x : (A.entryPrice - i) * x, V = ie + se - ee;
      if (p.isLiquidation) {
        let te = Math.round(ee);
        if (this.state.futures.insuranceFund = (this.state.futures.insuranceFund || 5e5) + te, p.isDeliveryLiquidation) if (V >= 0) this.state.cash = U(this.state.cash + V);
        else {
          let ce = Math.abs(V), he = Math.min(this.state.cash, ce);
          this.state.cash = U(Math.max(0, this.state.cash - he)), ce - he > 0 && (this.state.futures.insuranceFund = Math.max(0, this.state.futures.insuranceFund - (ce - he)));
        }
        else if (_) {
          let ce = this.state.cash + V;
          ce < 0 ? (this.state.cash = 0, this.state.futures.insuranceFund = Math.max(0, this.state.futures.insuranceFund - Math.abs(ce))) : this.state.cash = U(ce);
        } else V < 0 ? this.state.futures.insuranceFund = Math.max(0, this.state.futures.insuranceFund - Math.abs(V)) : this.state.cash = U(this.state.cash + V);
      } else _ ? this.state.cash = Math.max(0, U(this.state.cash + V)) : this.state.cash = U(this.state.cash + Math.max(0, V));
      if (se >= 0 ? this.state.finance.totalRevenue += se : this.state.finance.totalExpense += Math.abs(se), this.state.finance.totalExpense += ee, n === "short") {
        let te = Math.min(x, A.reservedStockQty || 0);
        te > 0 && (this._unreserveWarehouseItem(t, te), A.reservedStockQty = Math.max(0, (A.reservedStockQty || 0) - te));
      }
      A.contracts -= x, A.margin = Math.max(0, A.margin - ie), A.lockedContracts = Math.max(0, (A.lockedContracts || 0) - x), M -= x;
    }
    this.state.futures.positions = R.filter((A) => A.contracts > 0), this.markDirty("warehouse");
  }
  markDirty(...t) {
    let n = false, r = false;
    for (let i of t) if (Vt.has(i)) {
      n = true;
      for (let c of this.players.values()) c.dirtySlices.add(i);
    } else r = true, this.dirtySlices.add(i);
    n && (this.worldStorageDirty = true, this.worldHeavyDirty = true), r && (this.storageDirty = true, this.heavyDirty = true);
  }
  notify(t, n = "info", r, i) {
    this.pendingNotices.push({ msg: t, type: n, sfx: r, plotId: i }), this.pendingNotices.length > 16 && this.pendingNotices.shift();
  }
  getInitialState() {
    return { time: { year: 1, seasonIndex: 0, day: 1, hour: 8, minute: 0, totalDaysPassed: 1, lastRealTimestamp: Date.now() }, cash: 500, playerCanPlant: true, simConfig: { ...Ee, futuresDeliveryCycleDays: Fe, closedProducts: [...Le] }, weather: { ...Be[0] }, weatherForecast: [{ ...Be[0] }, { ...Be[1] }, { ...Be[2] }], plots: this.createInitialPlots(Ae, He), warehouse: { maxWeight: 600, maxSlots: 14, capacityUpgradeCap: 1e6, items: [{ id: "init_item_1", cropId: "water_bucket", quantity: 20, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_item_2", cropId: "fertilizer_pack", quantity: 10, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_item_3", cropId: "weed_tool", quantity: 15, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_item_4", cropId: "pest_spray", quantity: 10, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_seed_1", cropId: "seed_wheat", quantity: 16, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }, { id: "init_seed_2", cropId: "seed_corn", quantity: 10, qualityScore: 80, qualityGrade: "\u6807\u51C6", storedDay: 1, reservedForContract: 0 }] }, markets: this.createInitialMarkets(), spotLimitOrders: [], spotStopOrders: [], spotFills: [], futures: { available: [], holdings: [], quotes: {}, positions: [], openOrders: [], stopOrders: [], fills: [], insuranceFund: 5e5, cashSettlement: 0, marginMode: "isolated" }, orders: [], workshop: { level: 1, maxSlots: 1, batchSize: 1, speedMultiplier: 1, efficiency: 1, runningLines: [] }, upgrades: JSON.parse(JSON.stringify(je)), workerUpgrades: { water: { level: 1 }, weed: { level: 1 }, fertilize: { level: 1 }, pest: { level: 1 }, planter_1: { level: 1, assignedCrop: "wheat", assignedRows: "all" }, planter_2: { level: 1, assignedCrop: "corn", assignedRows: "all" }, planter_3: { level: 1, assignedCrop: "tomato", assignedRows: "all" }, planter_4: { level: 1, assignedCrop: "strawberry", assignedRows: "all" }, planter_5: { level: 1, assignedCrop: "potato", assignedRows: "all" }, harvester_1: { level: 1, assignedRows: "all" }, harvester_2: { level: 1, assignedRows: "all" }, harvester_3: { level: 1, assignedRows: "all" }, harvester_4: { level: 1, assignedRows: "all" }, harvester_5: { level: 1, assignedRows: "all" } }, finance: { totalRevenue: 0, totalExpense: 0, yesterdayStorageCost: 0 }, logs: [], news: [], marketFactors: {}, progression: { level: 1, xp: 0, xpToNext: 500, daily: { harvested: 0, sold: 0, processed: 0, orders: 0 }, lifetime: { harvested: 0, sold: 0, processed: 0, orders: 0, upgrades: 0 }, dailyTasks: [], achievements: [], event: null } };
  }
  createInitialPlots(t, n) {
    let r = [];
    for (let i = 0; i < t; i++) r.push({ id: i, unlocked: i < n, crop: null, soilFertility: 80, soilWater: 65, weeds: 0, pests: 0, consecutiveCropsCount: 0, lastHarvestedCropId: null });
    return r;
  }
  createInitialMarkets() {
    let t = {}, n = $e();
    for (let r of ye) {
      let i = { klineHistory: {}, currentPrices: {}, yesterdayPrices: {}, quotasLeft: {}, status: {}, demandPressure: {}, supplyPressure: {}, dailyBuyVolume: {}, dailySellVolume: {}, rejectReason: {}, trendBias: {}, volatilityBoost: {}, marketCategory: {} };
      for (let c of n) {
        let h = Ve(c), p = h?.basePrice || h?.price || 10, M = r.id === "port" ? 1.04 : r.id === "city" ? 1.02 : r.id === "factory" ? 1.01 : 0.99, _ = [], R = U(p * M);
        for (let T = 60; T >= 1; T--) {
          let I = R, A = (Math.random() - 0.492) * (r.volatility * 1.35), x = U(Math.max(1, I * (1 + A))), G = U(Math.max(I, x) + Math.random() * I * 0.04), ie = U(Math.max(0.5, Math.min(I, x) - Math.random() * I * 0.04));
          _.push({ open: I, high: G, low: ie, close: x, volume: Math.floor(150 + Math.random() * 850), day: 61 - T }), R = x;
        }
        i.klineHistory[c] = _, i.currentPrices[c] = R, i.marketCategory[c] = be[c] ? "agri" : "goods", i.yesterdayPrices[c] = _[_.length - 2].close, i.quotasLeft[c] = null, i.demandPressure[c] = 0, i.supplyPressure[c] = 0, i.dailyBuyVolume[c] = 0, i.dailySellVolume[c] = 0, i.status[c] = "normal", i.rejectReason[c] = "\u6B63\u5E38\u6D41\u901A\u6536\u8D2D\u4E2D", i.trendBias[c] = 0, i.volatilityBoost[c] = 1;
      }
      t[r.id] = i;
    }
    return t;
  }
  migrateState(t) {
    let n = this.getInitialState(), r = { ...n, ...t };
    r.time = { ...n.time, ...t.time || {} }, r.warehouse = { ...n.warehouse, ...t.warehouse || {} }, r.futures = { ...n.futures, ...t.futures || {} }, r.futures.marginMode = r.futures.marginMode === "cross" ? "cross" : "isolated", r.workshop = { ...n.workshop, ...t.workshop || {} }, r.finance = { ...n.finance, ...t.finance || {} }, r.progression = { ...n.progression, ...t.progression || {} }, r.workerUpgrades = { ...n.workerUpgrades, ...t.workerUpgrades || {} };
    let i = t.simConfig?.closedProducts, c = Array.isArray(i) ? Array.from(new Set(i.map((p) => String(p || "")).filter(Boolean))) : [...Le];
    if (r.simConfig = { ...n.simConfig, ...t.simConfig || {}, futuresDeliveryCycleDays: Fe, closedProducts: c }, r.playerCanPlant = t.playerCanPlant !== false, !Array.isArray(r.plots) || r.plots.length < Ae) {
      let p = Array.isArray(r.plots) ? [...r.plots] : [];
      for (let M = p.length; M < Ae; M++) p.push({ id: M, unlocked: M < He, crop: null, soilFertility: 80, soilWater: 60, weeds: 0, pests: 0, consecutiveCropsCount: 0, lastHarvestedCropId: null });
      r.plots = p;
    }
    let h = new Map((r.upgrades || []).map((p) => [p.id, p]));
    return r.upgrades = je.map((p) => {
      let M = h.get(p.id);
      return M ? { ...p, unlocked: !!M.unlocked } : { ...p };
    }), r;
  }
  addLog(t) {
    this.state.logs.unshift({ time: Je(this.state.time), text: t }), this.state.logs.length > 80 && (this.state.logs.length = 80), this.dirtySlices.add("logs");
  }
  addNews(t, n) {
    this.worldState.news.unshift({ time: Je(this.worldState.time), title: t, text: n }), this.worldState.news.length > 200 && (this.worldState.news.length = 200), this.markDirty("news");
  }
  ensureProgression() {
    let t = this.state.progression;
    t.daily || (t.daily = { harvested: 0, sold: 0, processed: 0, orders: 0 }), t.lifetime || (t.lifetime = { harvested: 0, sold: 0, processed: 0, orders: 0, upgrades: 0 }), (!Array.isArray(t.dailyTasks) || t.dailyTasks.length === 0) && this.generateDailyTasks(), Array.isArray(t.achievements) || (t.achievements = []);
  }
  generateDailyTasks() {
    let t = [...It].sort(() => Math.random() - 0.5).slice(0, 3);
    this.state.progression.dailyTasks = t.map((n) => ({ id: n.id, title: n.title, target: n.target, progress: 0, reward: n.reward, completed: false }));
  }
  recordProgress(t, n) {
    let r = this.state.progression;
    if (t !== "upgrades") {
      r.daily[t] = (r.daily[t] || 0) + n;
      for (let i of r.dailyTasks) !i.completed && i.id === t && (i.progress = Math.min(i.target, (i.progress || 0) + n), i.progress >= i.target && (i.completed = true, this.state.cash += i.reward, this.state.finance.totalRevenue += i.reward, this.notify(`\u6BCF\u65E5\u4EFB\u52A1\u8FBE\u6210\uFF1A${i.title}\uFF0C\u5956\u52B1 \xA5${i.reward}`, "success", "coin"), this.addLog(`\u5B8C\u6210\u6BCF\u65E5\u4EFB\u52A1\u300C${i.title}\u300D\uFF0C\u83B7\u8D4F \xA5${i.reward}`)));
    }
    r.lifetime[t] = (r.lifetime[t] || 0) + n, this.checkAchievements(), this.markDirty("progression", "cash", "finance");
  }
  gainXP(t) {
    let n = this.state.progression;
    for (n.xp += Math.round(t); n.xp >= n.xpToNext; ) {
      n.xp -= n.xpToNext, n.level += 1, n.xpToNext = Math.round(n.xpToNext * 1.22);
      let r = n.level * 800;
      this.state.cash += r, this.state.finance.totalRevenue += r, this.notify(`\u5347\u7EA7\u5230 Lv.${n.level}\uFF01\u83B7\u5F97\u664B\u5347\u5956\u91D1 \xA5${r}`, "success", "coin"), this.addLog(`\u519C\u573A\u7B49\u7EA7\u63D0\u5347\u81F3 Lv.${n.level}\uFF0C\u83B7\u5956\u91D1 \xA5${r}`);
    }
    this.markDirty("progression", "cash", "finance");
  }
  checkAchievements() {
    let t = this.state.progression;
    for (let n of Ct) t.achievements.includes(n.id) || (t.lifetime[n.metric] || 0) >= n.target && (t.achievements.push(n.id), this.state.cash += n.reward, this.state.finance.totalRevenue += n.reward, this.notify(`\u6210\u5C31\u89E3\u9501\uFF1A${n.title}\uFF01\u5956\u52B1 \xA5${n.reward}`, "success", "coin"), this.addLog(`\u89E3\u9501\u6210\u5C31\u300C${n.title}\u300D\uFF0C\u83B7\u5956\u52B1 \xA5${n.reward}`));
  }
  tick(t, n = Date.now()) {
    let r = this.worldState.time;
    if (this.timeSpeedMultiplier > 0) {
      let i = t * this.timeSpeedMultiplier, c = 1440 / this.dayDurationRealSec;
      this._minuteFrac += i * c;
      let h = Math.floor(this._minuteFrac);
      if (h > 0 && (r.minute += h, this._minuteFrac -= h, this.markDirty("time")), r.minute >= 60 && (r.hour += Math.floor(r.minute / 60), r.minute %= 60), r.hour >= 24 && (r.hour = 0, this.progressNewDay()), r.lastRealTimestamp = n, n - this._lastWorkerScanAt >= 250) {
        this._lastWorkerScanAt = n;
        for (let p of this.players.keys()) this.withPlayer(p, () => this.tickWorkers(n));
      }
    }
    if (this.multiAgentMarket && n - this._lastMarketTickAt >= 450) {
      let i = Math.min(2, (n - (this._lastMarketTickAt || n - 500)) / 1e3);
      this._lastMarketTickAt = n, this.multiAgentMarket.tick(i, n);
      for (let c of this.players.keys()) this.withPlayer(c, () => this.checkIntradayFuturesRisk());
      this.bookDirtyKeys.add(`${this.currentSpotMarketId}|${this.currentSpotProductId}`), this.bookDirtyKeys.add(`FUT|${this.currentFutureProductId}`);
    }
  }
  checkOfflineProgress(t = Date.now()) {
    let n = this.worldState.time, r = (t - (n.lastRealTimestamp || t)) / 1e3;
    if (n.lastRealTimestamp = t, r > 60) {
      let i = Math.min(5, Math.floor(r / this.dayDurationRealSec));
      if (i > 0) {
        for (let c = 0; c < i; c++) this.progressNewDay(true);
        this.addNews("\u4E16\u754C\u79BB\u7EBF\u63A8\u8FDB", `\u670D\u52A1\u5668\u65E0\u4EBA\u671F\u95F4\u63A8\u8FDB\u4E86 ${i} \u4E2A\u6E38\u620F\u65E5`), this.worldStorageDirty = true;
      }
      return i;
    }
    return 0;
  }
  rebuildWorkers() {
    let t = new Set(this.state.upgrades.filter((i) => i.unlocked).map((i) => i.id)), n = [], r = /* @__PURE__ */ __name((i, c, h) => {
      let p = this.state.workerUpgrades[i] || { level: 1 }, M = this.workers.find((R) => R.key === i), _ = c === "planter" ? 2e3 : c === "harvester" ? 1800 : 1900;
      n.push({ id: `worker_${i}`, key: i, type: c, level: p.level || 1, status: M?.status || "idle", targetPlotId: M?.targetPlotId ?? null, homePos: [h % 7 * 2.2 - 6, -4.5], actionStartedAt: M?.actionStartedAt || 0, workDurationMs: Math.max(450, Math.round(_ / (1 + ((p.level || 1) - 1) * 0.35))) });
    }, "r");
    t.has("auto_water") && r("water", "water", 0), t.has("auto_weed") && r("weed", "weed", 1), t.has("auto_fertilize") && r("fertilize", "fertilize", 2), t.has("auto_pest") && r("pest", "pest", 3);
    for (let i = 1; i <= 5; i++) t.has(`planter_worker_${i}`) && r(`planter_${i}`, "planter", 3 + i);
    for (let i = 1; i <= 5; i++) t.has(`harvester_worker_${i}`) && r(`harvester_${i}`, "harvester", 8 + i);
    this.workers = n, this.dirtyWorkers = new Set(n.map((i) => i.key));
  }
  isPlotInAssignedRows(t, n = "all") {
    if (!n || n === "all") return true;
    let r = Math.floor(t % ze / 4);
    return n === "row_1_3" ? r >= 0 && r <= 2 : n === "row_4_6" ? r >= 3 && r <= 5 : n === "row_7_9" ? r >= 6 && r <= 8 : n === "row_10_12" ? r >= 9 && r <= 11 : n === "row_1_2" ? r <= 1 : n === "row_3_4" ? r >= 2 && r <= 3 : n === "row_5_6" ? r >= 4 && r <= 5 : n === "row_7_8" ? r >= 6 && r <= 7 : true;
  }
  _findWorkerTargetPlot(t, n) {
    let r = this.state.workerUpgrades[t.key] || {}, i = /* @__PURE__ */ __name((c) => this.getWarehouseItemCount(c) > 0, "i");
    if (t.type === "water" && !i("water_bucket") || t.type === "weed" && !i("weed_tool") || t.type === "fertilize" && !i("fertilizer_pack") || t.type === "pest" && !i("pest_spray") || t.type === "planter" && !i(`seed_${r.assignedCrop || "wheat"}`) || t.type === "harvester" && this.getWarehouseTotalWeight() >= this.state.warehouse.maxWeight) return null;
    for (let c = 0; c < this.state.plots.length; c++) {
      let h = this.state.plots[c];
      if (!(!h.unlocked || n.has(h.id)) && (t.type === "water" && h.soilWater < 55 || t.type === "weed" && h.weeds > 0 || t.type === "fertilize" && h.soilFertility < 65 || t.type === "pest" && h.pests > 0 || t.type === "planter" && !h.crop && this.isPlotInAssignedRows(h.id, r.assignedRows) || t.type === "harvester" && h.crop?.stage === "mature" && this.isPlotInAssignedRows(h.id, r.assignedRows))) return h.id;
    }
    return null;
  }
  tickWorkers(t) {
    let n = Math.min(2.5, Math.max(0.5, this.timeSpeedMultiplier)), r = /* @__PURE__ */ new Set();
    for (let i of this.workers) i.targetPlotId != null && r.add(i.targetPlotId);
    for (let i of this.workers) if (i.status === "idle") {
      let c = this._findWorkerTargetPlot(i, r);
      c != null && (i.targetPlotId = c, i.status = "moving", i.actionStartedAt = t, r.add(c), this.dirtyWorkers.add(i.key));
    } else if (i.status === "moving") {
      let c = Math.max(700, Math.round(1400 / n / (1 + (i.level - 1) * 0.25)));
      t - i.actionStartedAt >= c && (i.status = "working", i.actionStartedAt = t, this.dirtyWorkers.add(i.key));
    } else if (i.status === "working") {
      let c = Math.max(350, Math.round(i.workDurationMs / n));
      if (t - i.actionStartedAt >= c) {
        let h = i.targetPlotId;
        h != null && (i.type === "water" ? this.waterPlot(h, true) : i.type === "weed" ? this.weedPlot(h, true) : i.type === "fertilize" ? this.fertilizePlot(h, true) : i.type === "pest" ? this.pestControlPlot(h, true) : i.type === "planter" ? this.plantCropInternal(h, this.state.workerUpgrades[i.key]?.assignedCrop || "wheat", true) : i.type === "harvester" && this.harvestPlot(h, true), r.delete(h)), i.targetPlotId = null, i.status = "idle", this.dirtyWorkers.add(i.key);
      }
    }
  }
  progressNewDay(t = false) {
    let n = this.worldState.time;
    n.hour = 8, n.minute = 0, n.day += 1, n.totalDaysPassed += 1, n.day > 30 && (n.day = 1, n.seasonIndex = (n.seasonIndex + 1) % 4, n.seasonIndex === 0 && (n.year += 1)), this.worldState.weather = { ...this.worldState.weatherForecast.shift() }, this.worldState.weatherForecast.push({ ...Be[Pe(0, Be.length - 1)] });
    for (let r of this.players.keys()) this.withPlayer(r, () => {
      this.processPlotsDailyGrowth(), this.processWarehouseDaily(), this.processWorkshopDaily(), this.processOrdersDailyCheck(), this.processDailyEvent(), this.state.progression.daily = { harvested: 0, sold: 0, processed: 0, orders: 0 }, this.generateDailyTasks(), t || this.notify(`\u65B0\u7684\u4E00\u5929\uFF1A\u7B2C${n.year}\u5E74 ${Ye[n.seasonIndex]} \u7B2C${n.day}\u5929 \xB7 ${this.worldState.weather.icon} ${this.worldState.weather.name}`, "info", "click"), this.markDirty("warehouse", "workshop", "orders", "finance", "progression", "logs");
    });
    if (this.processMarketDailyPrices(), this.multiAgentMarket) {
      this.multiAgentMarket.onDailyReset();
      for (let r of this.players.keys()) this.withPlayer(r, () => {
        this._syncSpotOrdersState(), this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "warehouse", "finance");
      });
    } else for (let r of this.players.keys()) this.withPlayer(r, () => this.processFuturesDailyCheck());
    this.markDirty("time", "weather", "markets", "news", "marketFactors");
  }
  processPlotsDailyGrowth() {
    let t = this.state.weather, n = Ye[this.state.time.seasonIndex], r = this.state.upgrades.some((c) => c.id === "greenhouse" && c.unlocked), i = 0;
    for (let c of this.state.plots) {
      if (!c.unlocked) continue;
      let h = false, p = ge(Math.round(c.soilWater - t.waterLoss + t.rain), 0, 100);
      if (p !== c.soilWater && (c.soilWater = p, h = true), Math.random() < 0.22 && (c.weeds = Math.min(100, c.weeds + Pe(5, 19)), h = true), Math.random() < t.pestRisk && (c.pests = Math.min(100, c.pests + Pe(8, 27)), h = true), c.crop) {
        let M = this.calcDailyCropDeathProb(c, t);
        if (M > 0 && Math.random() < M) {
          c.crop = null, i += 1, this.dirtyPlots.add(c.id);
          continue;
        }
        let _ = be[c.crop.cropId];
        if (_) {
          let R = c.soilWater >= _.waterNeed ? 1.2 : c.soilWater < 20 ? 0.75 : 0.9, T = c.soilFertility >= _.fertilizerNeed ? 1.15 : c.soilFertility < 30 ? 0.8 : 0.95, I = c.weeds > 40 ? 0.85 : 1, A = c.pests > 30 ? 0.8 : 1, x = _.suitableSeasons.includes(n) ? 1.1 : r ? 1 : 0.7;
          if (c.crop.stage !== "mature") {
            let G = _.baseGrowthRate * R * T * I * A * t.growthMod * x;
            c.crop.growth = Math.min(100, +(c.crop.growth + G).toFixed(1)), c.crop.growth >= 100 ? c.crop.stage = "mature" : c.crop.growth > 60 ? c.crop.stage = "fruiting" : c.crop.growth > 25 ? c.crop.stage = "sprout" : c.crop.stage = "seed";
          } else c.crop.harvestWaitDays = (c.crop.harvestWaitDays || 0) + 1, c.crop.harvestWaitDays > 3 && (c.crop.careScore = Math.max(10, c.crop.careScore - 4));
          c.soilWater >= _.waterNeed && c.weeds === 0 && c.pests === 0 ? c.crop.careScore = Math.min(100, c.crop.careScore + 4) : (c.pests > 40 || c.soilWater < 15) && (c.crop.careScore = Math.max(20, c.crop.careScore - 5));
        }
        c.soilFertility = Math.max(10, c.soilFertility - 2), h = true;
      } else c.soilFertility < 95 && (c.soilFertility = Math.min(95, c.soilFertility + 1), h = true);
      h && this.dirtyPlots.add(c.id);
    }
    i > 0 && (this.addLog(`\u4ECA\u65E5\u519C\u7530\u6709 ${i} \u5757\u4F5C\u7269\u67AF\u840E\u6B7B\u4EA1\uFF08\u53EF\u901A\u8FC7\u7BA1\u7406\u5458\u540E\u53F0\u8C03\u6574\u6B7B\u4EA1\u6982\u7387\uFF09`), this.notify(`\u4ECA\u65E5\u6709 ${i} \u5757\u4F5C\u7269\u67AF\u840E\u6B7B\u4EA1\uFF0C\u8BF7\u53CA\u65F6\u7167\u6599\u6216\u8865\u79CD`, "warn", "error"));
  }
  processDailyEvent() {
    if (Math.random() > 0.3) {
      this.state.progression.event = null;
      return;
    }
    let t = [{ title: "\u{1F327}\uFE0F \u5145\u6C9B\u6625\u96E8\u8FC7\u5883", desc: "\u5168\u519C\u573A\u5DF2\u89E3\u9501\u5730\u5757\u571F\u58E4\u6C34\u5206 +20", run: /* @__PURE__ */ __name(() => {
      for (let r of this.state.plots) r.unlocked && (r.soilWater = Math.min(100, r.soilWater + 20), this.dirtyPlots.add(r.id));
    }, "run") }, { title: "\u{1F4C8} \u57CE\u5E02\u9910\u996E\u65FA\u5B63", desc: "\u56DB\u5927\u5E02\u573A\u519C\u4EA7\u54C1\u9700\u6C42\u538B\u529B\u63D0\u5347", run: /* @__PURE__ */ __name(() => {
      for (let r of ye) for (let i of Object.keys(be)) {
        let c = this.state.markets[r.id];
        c.demandPressure[i] = Math.min(0.25, (c.demandPressure[i] || 0) + 0.05);
      }
    }, "run") }, { title: "\u{1F69A} \u5E72\u7EBF\u7269\u6D41\u8865\u8D34", desc: "\u533A\u57DF\u6D41\u901A\u6D3B\u8DC3\u5EA6\u63D0\u9AD8\uFF0C\u5546\u8D38\u76F4\u4F9B\u66F4\u987A\u7545", run: /* @__PURE__ */ __name(() => {
    }, "run") }, { title: "\u{1F331} \u60E0\u519C\u4E13\u9879\u8865\u8D34", desc: "\u83B7\u53D1\u79CD\u690D\u8865\u8D34 +\xA53,000", run: /* @__PURE__ */ __name(() => {
      this.state.cash += 3e3, this.state.finance.totalRevenue += 3e3;
    }, "run") }, { title: "\u{1F41B} \u5B63\u8282\u6027\u866B\u5BB3\u9884\u8B66", desc: "\u5168\u519C\u573A\u5DF2\u89E3\u9501\u5730\u5757\u866B\u5BB3 +10\uFF0C\u8BF7\u53CA\u65F6\u690D\u4FDD", run: /* @__PURE__ */ __name(() => {
      for (let r of this.state.plots) r.unlocked && (r.pests = Math.min(40, r.pests + 10), this.dirtyPlots.add(r.id));
    }, "run") }], n = t[Pe(0, t.length - 1)];
    n.run(), this.state.progression.event = { title: n.title, desc: n.desc, day: this.state.time.totalDaysPassed }, this.addNews(n.title, n.desc), this.addLog(`${n.title}\uFF1A${n.desc}`);
  }
  _getPlot(t) {
    return this.state.plots[t] || null;
  }
  plantCropInternal(t, n, r = false) {
    if (this.state.playerCanPlant === false) return r || this.notify("\u5F53\u524D\u8D26\u6237\u5DF2\u88AB\u7BA1\u7406\u5458\u5173\u95ED\u79CD\u690D\u6743\u9650", "error", "error"), { ok: false, error: "\u5F53\u524D\u8D26\u6237\u5DF2\u88AB\u7BA1\u7406\u5458\u5173\u95ED\u79CD\u690D\u6743\u9650" };
    let i = this._getPlot(t);
    if (!i || !i.unlocked) return { ok: false, error: "\u8BE5\u5730\u5757\u5C1A\u672A\u89E3\u9501" };
    if (i.crop) return { ok: false, error: "\u8BE5\u5730\u5757\u5DF2\u6709\u4F5C\u7269" };
    let c = be[n];
    if (!c) return { ok: false, error: "\u65E0\u6548\u4F5C\u7269\u54C1\u79CD" };
    let h = `seed_${n}`;
    return this.consumeWarehouseItem(h, 1, true) ? (i.lastHarvestedCropId === n ? (i.consecutiveCropsCount += 1, i.soilFertility = Math.max(10, i.soilFertility - 10)) : (i.consecutiveCropsCount = 0, i.soilFertility = Math.min(100, i.soilFertility + 5)), i.crop = { cropId: n, growth: 0, stage: "seed", plantedDay: this.state.time.totalDaysPassed, careScore: 72, harvestWaitDays: 0 }, this.dirtyPlots.add(i.id), this.markDirty("warehouse"), r || this.notify(`\u5DF2\u5728 #${i.id + 1} \u64AD\u79CD ${c.name}`, "success", "plant", i.id), { ok: true }) : (r || this.notify(`\u7F3A\u5C11 ${c.name}\u826F\u79CD`, "error", "error"), { ok: false, error: `\u7F3A\u5C11 ${c.name}\u826F\u79CD` });
  }
  waterPlot(t, n = false) {
    let r = this._getPlot(t);
    return !r || !r.unlocked ? { ok: false, error: "\u5730\u5757\u672A\u89E3\u9501" } : this.consumeWarehouseItem("water_bucket", 1, true) ? (r.soilWater = Math.min(100, r.soilWater + 40), this.dirtyPlots.add(r.id), this.markDirty("warehouse"), n || this.notify(`\u5DF2\u704C\u6E89 #${r.id + 1} (+40%\u6C34\u5206)`, "success", "water", r.id), { ok: true }) : (n || this.notify("\u7F3A\u5C11\u9AD8\u80FD\u704C\u6E89\u6C34\u5242", "error", "error"), { ok: false, error: "\u7F3A\u5C11\u9AD8\u80FD\u704C\u6E89\u6C34\u5242" });
  }
  fertilizePlot(t, n = false) {
    let r = this._getPlot(t);
    return !r || !r.unlocked ? { ok: false, error: "\u5730\u5757\u672A\u89E3\u9501" } : this.consumeWarehouseItem("fertilizer_pack", 1, true) ? (r.soilFertility = Math.min(100, r.soilFertility + 35), this.dirtyPlots.add(r.id), this.markDirty("warehouse"), n || this.notify(`\u5DF2\u8FFD\u80A5 #${r.id + 1} (+35\u80A5\u529B)`, "success", "plant", r.id), { ok: true }) : (n || this.notify("\u7F3A\u5C11\u6709\u673A\u590D\u5408\u8425\u517B\u80A5", "error", "error"), { ok: false, error: "\u7F3A\u5C11\u6709\u673A\u590D\u5408\u8425\u517B\u80A5" });
  }
  weedPlot(t, n = false) {
    let r = this._getPlot(t);
    return !r || !r.unlocked ? { ok: false, error: "\u5730\u5757\u672A\u89E3\u9501" } : r.weeds <= 0 ? { ok: false, error: "\u8BE5\u5730\u5757\u6682\u65E0\u6742\u8349" } : this.consumeWarehouseItem("weed_tool", 1, true) ? (r.weeds = 0, this.dirtyPlots.add(r.id), this.markDirty("warehouse"), n || this.notify(`\u5DF2\u9664\u8349 #${r.id + 1}`, "success", "weed", r.id), { ok: true }) : (n || this.notify("\u7F3A\u5C11\u5F3A\u6548\u9664\u8349\u5236\u5242", "error", "error"), { ok: false, error: "\u7F3A\u5C11\u5F3A\u6548\u9664\u8349\u5236\u5242" });
  }
  pestControlPlot(t, n = false) {
    let r = this._getPlot(t);
    return !r || !r.unlocked ? { ok: false, error: "\u5730\u5757\u672A\u89E3\u9501" } : r.pests <= 0 ? { ok: false, error: "\u8BE5\u5730\u5757\u6682\u65E0\u866B\u5BB3" } : this.consumeWarehouseItem("pest_spray", 1, true) ? (r.pests = 0, this.dirtyPlots.add(r.id), this.markDirty("warehouse"), n || this.notify(`\u5DF2\u9664\u866B #${r.id + 1}`, "success", "pest", r.id), { ok: true }) : (n || this.notify("\u7F3A\u5C11\u751F\u7269\u5E7F\u8C31\u690D\u4FDD\u6DB2", "error", "error"), { ok: false, error: "\u7F3A\u5C11\u751F\u7269\u5E7F\u8C31\u690D\u4FDD\u6DB2" });
  }
  harvestPlot(t, n = false) {
    let r = this._getPlot(t);
    if (!r || !r.unlocked || !r.crop) return { ok: false, error: "\u65E0\u53EF\u91C7\u6536\u4F5C\u7269" };
    if (r.crop.stage !== "mature") return { ok: false, error: "\u4F5C\u7269\u5C1A\u672A\u6210\u719F" };
    let i = r.crop.cropId, c = be[i], h = Math.max(1, Math.round(c.baseYield * (0.7 + r.soilFertility / 100 * 0.5) * (0.8 + r.crop.careScore / 100 * 0.4) * (0.95 + Math.random() * 0.1))), { grade: p } = pt(r.crop.careScore);
    if (!this.canAddWarehouseItem(i, h, p)) return n || this.notify("\u4ED3\u5E93\u5BB9\u91CF\u4E0D\u8DB3\uFF0C\u8BF7\u6269\u5BB9\u6216\u5148\u51FA\u552E\u5E93\u5B58", "error", "error"), { ok: false, error: "\u4ED3\u5E93\u5BB9\u91CF\u4E0D\u8DB3" };
    this.addWarehouseItem(i, h, Math.round(r.crop.careScore), p);
    let M = this.rollHarvestSeedDrop();
    if (M > 0 && this.addWarehouseItem(`seed_${i}`, M, 80, "\u6807\u51C6", true), r.lastHarvestedCropId = i, r.crop = null, this.dirtyPlots.add(r.id), this.recordProgress("harvested", h), this.gainXP(Math.round(h * 0.8)), this.markDirty("warehouse"), !n) {
      let _ = M > 0 ? ` \xB7 \u83B7\u5F97\u826F\u79CD \xD7${M}` : "";
      this.notify(`\u6536\u83B7 ${c.name} ${h}kg (${p})${_}`, "success", "harvest", r.id);
    }
    return { ok: true, yield: h, seedDropped: M };
  }
  batchPageAction(t, n) {
    let r = Math.max(0, t) * ze, i = Math.min(Ae, r + ze), c = 0;
    for (let M = r; M < i; M++) {
      let _ = this.state.plots[M];
      _?.unlocked && (n === "water" && _.soilWater < 85 && this.waterPlot(M, true).ok || n === "fertilize" && _.soilFertility < 85 && this.fertilizePlot(M, true).ok || n === "weed" && _.weeds > 0 && this.weedPlot(M, true).ok || n === "pest" && _.pests > 0 && this.pestControlPlot(M, true).ok || n === "harvest" && _.crop?.stage === "mature" && this.harvestPlot(M, true).ok) && c++;
    }
    let h = { water: "\u704C\u6E89", fertilize: "\u65BD\u80A5", weed: "\u9664\u8349", pest: "\u9664\u866B", harvest: "\u6536\u5272" }, p = { water: "water", fertilize: "plant", weed: "weed", pest: "pest", harvest: "harvest" };
    return c > 0 ? this.notify(`\u672C\u533A\u6279\u91CF${h[n]}\u5B8C\u6210\uFF1A${c} \u5757`, "success", p[n]) : this.notify(`\u5F53\u524D\u5206\u533A\u65E0\u9700\u6216\u7F3A\u5C11\u519C\u8D44\u8FDB\u884C\u6279\u91CF${h[n]}`, "warn", "error"), { ok: c > 0, count: c };
  }
  batchPlantPage(t, n) {
    let r = Math.max(0, t) * ze, i = Math.min(Ae, r + ze), c = 0;
    for (let h = r; h < i; h++) {
      let p = this.state.plots[h];
      if (!(!p?.unlocked || p.crop)) if (this.plantCropInternal(h, n, true).ok) c++;
      else break;
    }
    return c > 0 ? this.notify(`\u672C\u533A\u6279\u91CF\u64AD\u79CD ${oe(n)}\uFF1A${c} \u5757`, "success", "plant") : this.notify(`\u65E0\u7A7A\u5730\u6216\u7F3A\u5C11 ${oe(n)}\u826F\u79CD`, "warn", "error"), { ok: c > 0, count: c };
  }
  getWarehouseTotalWeight() {
    return this.state.warehouse.items.reduce((t, n) => t + n.quantity * it(n.cropId), 0);
  }
  getWarehouseItemCount(t, n = true) {
    return this.state.warehouse.items.filter((r) => r.cropId === t).reduce((r, i) => r + Math.max(0, i.quantity - (n && i.reservedForContract || 0)), 0);
  }
  canAddWarehouseItem(t, n, r = "\u6807\u51C6") {
    let i = this.state.warehouse;
    return this.getWarehouseTotalWeight() + n * it(t) > i.maxWeight + 1e-6 ? false : i.items.some((h) => h.cropId === t && h.qualityGrade === r) || i.items.length < i.maxSlots;
  }
  addWarehouseItem(t, n, r = 80, i = "\u6807\u51C6", c = false) {
    if (n <= 0) return false;
    let h = this.state.warehouse, p = h.items.find((M) => M.cropId === t && M.qualityGrade === i);
    return p ? !c && this.getWarehouseTotalWeight() + n * it(t) > h.maxWeight + 1e-6 ? false : (p.qualityScore = Math.round((p.qualityScore + r) / 2), p.quantity += n, this.dirtySlices.add("warehouse"), true) : !c && !this.canAddWarehouseItem(t, n, i) ? false : (h.items.push({ id: `it_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, cropId: t, quantity: n, qualityScore: r, qualityGrade: i, storedDay: this.state.time.totalDaysPassed, reservedForContract: 0 }), this.dirtySlices.add("warehouse"), true);
  }
  consumeWarehouseItem(t, n, r = true) {
    if (this.getWarehouseItemCount(t, r) < n) return false;
    let i = n, c = this.state.warehouse;
    for (let h of c.items) {
      if (h.cropId !== t || i <= 0) continue;
      let p = Math.max(0, h.quantity - (r && h.reservedForContract || 0)), M = Math.min(i, p);
      h.quantity -= M, !r && h.reservedForContract && (h.reservedForContract = Math.min(h.quantity, h.reservedForContract)), i -= M;
    }
    return c.items = c.items.filter((h) => h.quantity > 0), this.dirtySlices.add("warehouse"), true;
  }
  _reserveWarehouseItem(t, n) {
    if (this.getWarehouseItemCount(t, true) < n) return false;
    let r = n;
    for (let i of this.state.warehouse.items) {
      if (i.cropId !== t || r <= 0) continue;
      let c = Math.max(0, i.quantity - (i.reservedForContract || 0)), h = Math.min(r, c);
      i.reservedForContract = (i.reservedForContract || 0) + h, r -= h;
    }
    return this.dirtySlices.add("warehouse"), true;
  }
  _unreserveWarehouseItem(t, n) {
    let r = n;
    for (let i of this.state.warehouse.items) {
      if (i.cropId !== t || r <= 0) continue;
      let c = i.reservedForContract || 0, h = Math.min(r, c);
      i.reservedForContract = c - h, r -= h;
    }
    this.dirtySlices.add("warehouse");
  }
  processWarehouseDaily() {
    let n = this.state.upgrades.some((c) => c.id === "cold_storage" && c.unlocked) ? 1 : 4, r = this.state.time.totalDaysPassed;
    for (let c of this.state.warehouse.items) {
      let h = Ve(c.cropId);
      h?.spoilDays && r - c.storedDay > h.spoilDays && (c.qualityScore = Math.max(5, c.qualityScore - n), c.qualityGrade = pt(c.qualityScore).grade);
    }
    let i = Math.ceil(this.getWarehouseTotalWeight() / 100 * 3);
    this.state.finance.yesterdayStorageCost = i, i > 0 && (this.state.cash = Math.max(0, this.state.cash - i), this.state.finance.totalExpense += i);
  }
  startProcessing(t, n = 1) {
    let r = xe[t];
    if (!r) return { ok: false, error: "\u65E0\u6548\u914D\u65B9" };
    let i = this.state.workshop, c = Math.max(1, Math.min(i.batchSize || 1, Math.floor(Number(n) || 1)));
    if (i.runningLines.length >= i.maxSlots) return this.notify("\u52A0\u5DE5\u4EA7\u7EBF\u5DF2\u6EE1\uFF0C\u8BF7\u7B49\u5F85\u5B8C\u6210\u6216\u5347\u7EA7\u52A0\u5DE5\u5382", "error", "error"), { ok: false, error: "\u52A0\u5DE5\u4EA7\u7EBF\u5DF2\u6EE1" };
    for (let [p, M] of Object.entries(r.input)) if (this.getWarehouseItemCount(p, true) < M * c) {
      let _ = `\u539F\u6599\u4E0D\u8DB3\uFF1A\u9700\u8981 ${oe(p)} ${M * c}kg`;
      return this.notify(_, "error", "error"), { ok: false, error: _ };
    }
    for (let [p, M] of Object.entries(r.input)) this.consumeWarehouseItem(p, M * c, true);
    let h = Math.max(1, Math.ceil(r.processDays / Math.max(0.5, i.speedMultiplier || 1)));
    return i.runningLines.push({ id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, recipeId: t, targetItemId: t, outputYield: Math.round(r.outputYield * c * (i.efficiency || 1)), remainingDays: h, batchCount: c }), this.gainXP(80 * c), this.recordProgress("processed", c), this.markDirty("workshop", "warehouse"), this.notify(`\u5DF2\u5F00\u5DE5\uFF1A${r.name} \xD7${c}\u6279\uFF08\u9884\u8BA1 ${h} \u5929\uFF09`, "success", "click"), { ok: true };
  }
  processWorkshopDaily() {
    let t = this.state.workshop, n = [];
    for (let r of t.runningLines) r.remainingDays = Math.max(0, r.remainingDays - 1), r.remainingDays === 0 ? this.canAddWarehouseItem(r.targetItemId, r.outputYield, "\u4F18\u8D28") ? (this.addWarehouseItem(r.targetItemId, r.outputYield, 85, "\u4F18\u8D28"), this.addLog(`\u6DF1\u52A0\u5DE5\u5B8C\u6210\uFF1A\u5165\u5E93 ${oe(r.targetItemId)} ${r.outputYield}kg (\u4F18\u8D28)`), this.notify(`\u52A0\u5DE5\u5B8C\u6210\uFF1A${oe(r.targetItemId)} ${r.outputYield}kg \u5DF2\u5165\u5E93`, "success", "harvest")) : (n.push(r), this.notify(`\u4ED3\u5E93\u5DF2\u6EE1\uFF1A${oe(r.targetItemId)} \u6682\u7559\u4EA7\u7EBF\u5F85\u5165\u5E93`, "warn", "error")) : n.push(r);
    t.runningLines = n;
  }
  generateDailyOrders() {
    let t = [...Object.keys(be), ...Object.keys(xe)], n = [{ q: "\u666E\u901A", m: 1.18 }, { q: "\u4F18\u8D28", m: 1.38 }, { q: "\u4F18\u8D28", m: 1.38 }, { q: "\u7CBE\u54C1", m: 1.58 }, { q: "\u7279\u7EA7", m: 1.88 }];
    for (; this.state.orders.length < 8; ) {
      let r = t[Pe(0, t.length - 1)], i = Pe(6, 30) * 20, c = n[Pe(0, n.length - 1)], h = i >= 400 ? 1.12 : i >= 200 ? 1.06 : 1, p = this.getProductEconomicBasePrice(r);
      this.state.orders.push({ id: `ORD_${Date.now()}_${Pe(100, 999)}`, client: ht[Pe(0, ht.length - 1)], productId: r, quantity: i, minQuality: c.q, rewardCash: Math.round(i * p * c.m * h), deadlineDay: this.state.time.totalDaysPassed + Pe(5, 12) });
    }
    this.dirtySlices.add("orders");
  }
  deliverOrder(t) {
    let n = this.state.orders.findIndex((M) => M.id === t);
    if (n < 0) return { ok: false, error: "\u8BA2\u5355\u4E0D\u5B58\u5728\u6216\u5DF2\u8FC7\u671F" };
    let r = this.state.orders[n], i = mt[r.minQuality] || 1, c = this.state.warehouse.items.filter((M) => M.cropId === r.productId && (mt[M.qualityGrade] || 1) >= i), h = c.reduce((M, _) => M + Math.max(0, _.quantity - (_.reservedForContract || 0)), 0);
    if (h < r.quantity) {
      let M = `\u6EE1\u8DB3\u54C1\u8D28[${r.minQuality}]\u7684 ${oe(r.productId)} \u4E0D\u8DB3\uFF08\u5F53\u524D ${h}/${r.quantity}kg\uFF09`;
      return this.notify(M, "error", "error"), { ok: false, error: M };
    }
    let p = r.quantity;
    for (let M of c) {
      if (p <= 0) break;
      let _ = Math.max(0, M.quantity - (M.reservedForContract || 0)), R = Math.min(p, _);
      M.quantity -= R, p -= R;
    }
    return this.state.warehouse.items = this.state.warehouse.items.filter((M) => M.quantity > 0), this.state.orders.splice(n, 1), this.state.cash += r.rewardCash, this.state.finance.totalRevenue += r.rewardCash, this.gainXP(180), this.recordProgress("orders", 1), this.addLog(`\u4EA4\u4ED8\u76F4\u4F9B\u8BA2\u5355\uFF1A${r.client} ${oe(r.productId)} ${r.quantity}kg\uFF0C\u8425\u6536 \xA5${r.rewardCash}`), this.markDirty("orders", "warehouse", "cash", "finance"), this.notify(`\u8BA2\u5355\u4EA4\u4ED8\u6210\u529F\uFF01\u6536\u5165 \xA5${r.rewardCash}`, "success", "coin"), { ok: true };
  }
  processOrdersDailyCheck() {
    let t = this.state.time.totalDaysPassed;
    this.state.orders = this.state.orders.filter((n) => n.deadlineDay >= t), this.state.orders.length < 6 && this.generateDailyOrders();
  }
  buyUpgrade(t) {
    let n = this.state.upgrades.find((r) => r.id === t);
    if (!n || n.unlocked) return { ok: false, error: "\u5347\u7EA7\u5DF2\u89E3\u9501\u6216\u4E0D\u5B58\u5728" };
    if (this.state.cash < n.cost) return this.notify(`\u73B0\u91D1\u4E0D\u8DB3\uFF0C\u9700\u8981 \xA5${n.cost}`, "error", "error"), { ok: false, error: "\u73B0\u91D1\u4E0D\u8DB3" };
    if (this.state.cash -= n.cost, this.state.finance.totalExpense += n.cost, n.unlocked = true, n.category === "land" && typeof n.value == "number") {
      let r = n.value;
      for (let i of this.state.plots) !i.unlocked && r > 0 && (i.unlocked = true, this.dirtyPlots.add(i.id), r--);
    } else if (n.id !== "cold_storage") if (n.category === "warehouse" && n.value && typeof n.value == "object") this.state.warehouse.maxWeight += n.value.weight, this.state.warehouse.maxSlots += n.value.slots;
    else if (n.id === "workshop_expand") this.state.workshop.maxSlots += 1;
    else if (n.workshopLevel) {
      let r = n.workshopLevel;
      this.state.workshop.level = Math.max(this.state.workshop.level, r);
      let i = r <= 6 ? r : r + 2;
      this.state.workshop.maxSlots = Math.max(this.state.workshop.maxSlots + 1, i), this.state.workshop.batchSize = r <= 1 ? 1 : r <= 3 ? r : r <= 5 ? 6 : r === 6 ? 8 : r === 7 ? 10 : 14, this.state.workshop.speedMultiplier = +(1 + Math.min(0.45, (r - 1) * 0.06)).toFixed(2), this.state.workshop.efficiency = +(1 + Math.min(0.25, (r - 1) * 0.035)).toFixed(3);
    } else n.workerType && this.rebuildWorkers();
    return this.recordProgress("upgrades", 1), this.addLog(`\u5B8C\u6210\u6269\u5EFA\u5347\u7EA7\uFF1A${n.name} (-\xA5${n.cost})`), this.markDirty("upgrades", "cash", "warehouse", "workshop", "finance"), this.notify(`\u5DF2\u89E3\u9501\uFF1A${n.name}`, "success", "coin"), { ok: true };
  }
  upgradeWorker(t) {
    let n = this.state.workerUpgrades[t];
    if (!n) return { ok: false, error: "\u672A\u77E5\u5DE5\u4EBA" };
    if (n.level >= 5) return { ok: false, error: "\u5DF2\u8FBE\u6700\u9AD8\u7B49\u7EA7 Lv.5" };
    let r = n.level * 2500;
    return this.state.cash < r ? (this.notify(`\u73B0\u91D1\u4E0D\u8DB3\uFF0C\u5347\u7EA7\u9700\u8981 \xA5${r}`, "error", "error"), { ok: false, error: "\u73B0\u91D1\u4E0D\u8DB3" }) : (this.state.cash -= r, this.state.finance.totalExpense += r, n.level += 1, this.rebuildWorkers(), this.markDirty("workerUpgrades", "cash", "finance"), this.notify(`\u5DE5\u4EBA ${t} \u5DF2\u5347\u7EA7\u81F3 Lv.${n.level}`, "success", "coin"), { ok: true });
  }
  configureWorker(t, n, r) {
    let i = this.state.workerUpgrades[t];
    return i ? (n && be[n] && (i.assignedCrop = n), r && (i.assignedRows = r), this.markDirty("workerUpgrades"), this.notify(`\u5DF2\u4FDD\u5B58\u5DE5\u4EBA ${t} \u7B56\u7565`, "success", "click"), { ok: true }) : { ok: false, error: "\u672A\u77E5\u5DE5\u4EBA" };
  }
  processMarketDailyPrices() {
    let t = this.state.time.totalDaysPassed;
    if (!this.state.markets.local.macroEvent && Math.random() < 0.1) {
      let r = Object.keys(be)[Pe(0, Object.keys(be).length - 1)], i = dt[Pe(0, dt.length - 1)], c = Pe(22, 35), h = { title: i.title, desc: i.desc, cropId: r, bias: i.bias, vol: i.vol, endDay: t + c };
      for (let p of ye) this.state.markets[p.id].macroEvent = h;
      this.addNews(`\u5B8F\u89C2\u4E8B\u4EF6\uFF1A${i.title}`, `${oe(r)} \u2014 ${i.desc}\uFF08\u9884\u8BA1\u6301\u7EED ${c} \u5929\uFF09`);
    } else if (this.state.markets.local.macroEvent && this.state.markets.local.macroEvent.endDay <= t) for (let r of ye) this.state.markets[r.id].macroEvent = null;
    for (let r of Object.keys(be)) {
      this.state.marketFactors[r] || (this.state.marketFactors[r] = {});
      let i = this.state.marketFactors[r];
      for (let c of wt) {
        let h = Number(i[c]) || 0;
        i[c] = +ge(h * 0.72 + (Math.random() - 0.5) * 0.8, -3, 3).toFixed(2);
      }
    }
    for (let r of ye) {
      let i = this.worldState.markets[r.id];
      for (let c of $e()) {
        let h = i.currentPrices[c] || this.getRawMarketPrice(c);
        i.yesterdayPrices[c] = h;
        let p = i.klineHistory[c] || [], M = p.length && p[p.length - 1].day === t ? p[p.length - 1] : null;
        if (M) M.high = Math.max(M.high, h), M.low = Math.min(M.low, h), M.close = h, M.volume = Math.max(M.volume || 0, Math.floor(120 + (i.dailyBuyVolume[c] || 0) + (i.dailySellVolume[c] || 0)));
        else {
          let _ = p.length ? p[p.length - 1].close : h;
          M = { open: _, high: Math.max(_, h), low: Math.min(_, h), close: h, volume: Math.floor(120 + (i.dailyBuyVolume[c] || 0) + (i.dailySellVolume[c] || 0) + Math.random() * 450), day: t }, p.push(M);
        }
        p.length > 2e3 && p.shift(), i.klineHistory[c] = p, this._recordDirtyKline(`SPOT|${r.id}|${c}`, "day", t, M), i.dailyBuyVolume[c] = 0, i.dailySellVolume[c] = 0;
      }
    }
    for (let r of rt()) {
      let i = this.worldFutures.quotes?.[r];
      if (!i) continue;
      let c = this.multiAgentMarket?.futBooks?.[r], h = i.price ?? c?.lastTradePrice ?? this.getProductEconomicBasePrice(r), p = Array.isArray(i.history) ? i.history : [], M = p.length && p[p.length - 1].day === t ? p[p.length - 1] : null;
      if (M) M.high = U(Math.max(M.high, h, c?.dayHigh || h)), M.low = U(Math.min(M.low, h, c?.dayLow || h)), M.close = U(h), M.volume = Math.max(M.volume || 0, Math.floor((c?.dayVolume || 0) + (i.volume || 0) * 0.05));
      else {
        let _ = p.length ? p[p.length - 1].close : h, R = Math.max(_, h, c?.dayHigh || h), T = Math.min(_, h, c?.dayLow || h), I = Math.floor((c?.dayVolume || 0) + (i.volume || 0) * 0.05 + 120 + Math.random() * 280);
        M = { open: U(_), high: U(R), low: U(T), close: U(h), volume: I, day: t }, p.push(M);
      }
      p.length > 2e3 && p.shift(), i.history = p, this._recordDirtyKline(`FUT|${r}`, "day", t, M);
    }
    let n = ft[Pe(0, ft.length - 1)];
    this.addNews(n.title, n.text);
  }
  _syncSpotOrdersState() {
    if (!this.multiAgentMarket) return;
    let t = this._activePlayerId;
    this.state.spotLimitOrders = this.multiAgentMarket.playerOrders.filter((n) => n && (n.ownerId || "PLAYER") === t && n.remaining > 0).map((n) => ({ orderId: n.orderId, marketId: n.marketId, productId: n.productId, side: n.side, type: n.type || "LIMIT", originalType: n.originalType || n.type || "LIMIT", pegMode: n.pegMode || null, isLiquidation: !!n.isLiquidation, tif: n.tif, price: n.price, quantity: n.quantity, remaining: n.remaining, frozenCash: n.remainingFrozenCash || 0, reservedStockQty: n.reservedStockQty || 0 })), this.state.spotStopOrders = this.multiAgentMarket.getAllSpotStopOrders(t).map((n) => ({ orderId: n.orderId, marketId: n.marketId, productId: n.productId, side: n.side, type: n.type, triggerPrice: n.triggerPrice, triggerDirection: n.triggerDirection, triggerSource: n.triggerSource, limitPrice: n.limitPrice, quantity: n.quantity, status: n.status }));
  }
  submitSpotOrder(t) {
    if (!this.multiAgentMarket) return { ok: false, error: "\u64AE\u5408\u5F15\u64CE\u5C1A\u672A\u5C31\u7EEA" };
    let n = t.marketId || this.currentSpotMarketId, r = t.productId || this.currentSpotProductId;
    if (this.isProductMarketClosed(r)) {
      let A = `${oe(r)} \u5E02\u573A\u4EA4\u6613\u5DF2\u6682\u65F6\u5173\u95ED`;
      return this.notify(A, "error", "error"), { ok: false, error: A };
    }
    let i = t.side === "sell" ? "sell" : "buy", c = String(t.type || "MARKET").toUpperCase(), h = c === "MARKET" ? t.tif ? String(t.tif).toUpperCase() : "GTC" : String(t.tif || "GTC").toUpperCase(), p = Math.floor(Number(t.qty) || 0), M = c === "LIMIT" ? U(t.price) : void 0;
    if (p <= 0) return { ok: false, error: "\u6570\u91CF\u5FC5\u987B\u5927\u4E8E 0" };
    let _ = ye.find((A) => A.id === n) || ye[0], R = 0, T = 0;
    if (i === "buy") {
      let A = c === "LIMIT" ? M || 0 : this.multiAgentMarket.spotBooks[`${n}|${r}`]?.bestAsk() || this.state.markets[n]?.currentPrices[r] || 10;
      if (A <= 0) return { ok: false, error: "\u65E0\u6548\u4EF7\u683C" };
      let x = U(A * p * (1 + Oe.spot.taker + _.transportCostRate));
      if (this.state.cash < x) {
        let G = `\u53EF\u7528\u73B0\u91D1\u4E0D\u8DB3\uFF0C\u9884\u8BA1\u9700\u8981 \xA5${x.toFixed(2)}`;
        return this.notify(G, "error", "error"), { ok: false, error: G };
      }
      (c === "LIMIT" || c === "MARKET") && (this.state.cash = U(this.state.cash - x), R = x);
    } else {
      if (this.getWarehouseItemCount(r, true) < p) {
        let A = `\u53EF\u7528\u5E93\u5B58\u4E0D\u8DB3\uFF08${oe(r)}\uFF09`;
        return this.notify(A, "error", "error"), { ok: false, error: A };
      }
      (c === "LIMIT" || c === "MARKET") && (this._reserveWarehouseItem(r, p), T = p);
    }
    if (c === "STOP_MARKET" || c === "STOP_LIMIT") {
      if (i === "buy" && R === 0) {
        let x = Number(t.limitPrice || t.triggerPrice || 10), G = U(x * p * (1 + Oe.spot.taker + _.transportCostRate));
        if (this.state.cash < G) return { ok: false, error: "\u53EF\u7528\u73B0\u91D1\u4E0D\u8DB3\u4EE5\u6302\u6761\u4EF6\u4E70\u5355" };
        this.state.cash = U(this.state.cash - G), R = G;
      } else i === "sell" && T === 0 && (this._reserveWarehouseItem(r, p), T = p);
      let A = this.multiAgentMarket.submitPlayerSpotStopOrder(n, r, { side: i, type: c, triggerPrice: Number(t.triggerPrice), triggerDirection: t.triggerDirection || (i === "buy" ? "gte" : "lte"), triggerSource: t.triggerSource || "last", limitPrice: t.limitPrice ? Number(t.limitPrice) : null, qty: p, frozenCash: R, remainingFrozenCash: R, reservedStockQty: T }, this._activePlayerId);
      return A?.ok ? (this._syncSpotOrdersState(), this.markDirty("cash", "warehouse", "spotOrders"), this.notify(`\u5DF2\u6302\u73B0\u8D27\u6761\u4EF6\u5355 ${A.orderId}`, "success", "click"), { ok: true, data: A }) : (R > 0 && (this.state.cash = U(this.state.cash + R)), T > 0 && this._unreserveWarehouseItem(r, T), this.notify(A?.reason || "\u6761\u4EF6\u5355\u88AB\u62D2\u7EDD", "error", "error"), { ok: false, error: A?.reason });
    }
    let I = this.multiAgentMarket.submitPlayerSpotOrder(n, r, { side: i, type: c, tif: h, price: M, qty: p, frozenCash: R, remainingFrozenCash: R, reservedStockQty: T, isDeliveryPrep: !!t.isDeliveryPrep }, this._activePlayerId);
    if (!I?.ok && (I?.filled || 0) === 0) {
      R > 0 && (this.state.cash = U(this.state.cash + R));
      let A = I?.order ? Number(I.order.reservedStockQty) || 0 : T;
      A > 0 && (this._unreserveWarehouseItem(r, A), I?.order && (I.order.reservedStockQty = 0)), this.notify(I?.reason || "\u59D4\u6258\u672A\u6210\u4EA4/\u88AB\u62D2", "warn", "error");
    } else if (c === "MARKET" && (I?.remaining || 0) > 0 && I?.order?.tif !== "IOC") {
      let A = I?.order?.price != null ? `\xA5${Number(I.order.price).toFixed(2)}` : "\u6700\u8FDC\u5BF9\u624B\u4EF7";
      this.notify(I.filled > 0 ? `\u5E02\u4EF7\u5355\u5DF2\u6210\u4EA4 ${I.filled}\uFF0C\u4F59 ${I.remaining} \u5DF2\u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\uFF08${A}\uFF09\u6302\u5355\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u6210\u4EA4` : `\u5E02\u4EF7\u5355 ${I.orderId} \u5DF2\u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\uFF08${A}\uFF09\u6302\u5355\uFF0C\u968F\u76D8\u53E3\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u6210\u4EA4`, "info", "click");
    }
    return this._syncSpotOrdersState(), this.bookDirtyKeys.add(`${n}|${r}`), this.markDirty("cash", "warehouse", "spotOrders", "spotFills"), { ok: !!I?.ok, data: I, error: I?.ok ? void 0 : I?.reason };
  }
  cancelSpotOrder(t, n = false) {
    if (!this.multiAgentMarket) return { ok: false };
    let r = this._activePlayerId;
    return n ? this.multiAgentMarket.cancelPlayerSpotStopOrder(t, r) : this.multiAgentMarket.cancelPlayerSpotOrder(t, r), this._syncSpotOrdersState(), this.markDirty("cash", "warehouse", "spotOrders"), this.notify(`\u5DF2\u64A4\u5355 ${t}`, "info", "click"), { ok: true };
  }
  cancelAllSpotOrders() {
    if (!this.multiAgentMarket) return { ok: false, count: 0 };
    let t = this._activePlayerId, n = this.multiAgentMarket.playerOrders.filter((i) => (i.ownerId || "PLAYER") === t), r = this.multiAgentMarket.getAllSpotStopOrders(t);
    for (let i of n) this.multiAgentMarket.cancelPlayerSpotOrder(i.orderId, t);
    for (let i of r) this.multiAgentMarket.cancelPlayerSpotStopOrder(i.orderId, t);
    return this._syncSpotOrdersState(), this.markDirty("cash", "warehouse", "spotOrders"), { ok: true, count: n.length + r.length };
  }
  generateDailyFuturesContracts() {
    let t = this.state.futures, n = rt();
    for (let r of n) {
      if (t.quotes[r]) continue;
      let i = this.state.markets?.local?.currentPrices?.[r] || this.getProductEconomicBasePrice(r), c = [], h = U(i);
      for (let M = 60; M >= 1; M--) {
        let _ = h, R = U(Math.max(0.8, _ * (1 + (Math.random() - 0.5) * 0.06))), T = Math.max(0.05, _ * 0.015);
        c.push({ open: _, high: U(Math.max(_, R) + Math.random() * T), low: U(Math.max(0.5, Math.min(_, R) - Math.random() * T)), close: R, volume: Pe(200, 900), day: 61 - M }), h = R;
      }
      let p = this.state.markets?.local?.currentPrices?.[r] || h;
      c[c.length - 1].close = U(p), t.quotes[r] = { id: `FUT_${r}`, productId: r, contractSize: 100, price: U(p), previousPrice: c[c.length - 2].close, dayOpenPrice: U(p), deliveryDay: this.getNextUnifiedDeliveryDay(this.state.time.totalDaysPassed), marginRate: 0.1, maintenanceMarginRate: 0.065, volume: 0, openInterest: 0, tick: 0.01, history: c, markPrice: U(p), indexPrice: null, limitUp: null, limitDown: null, basis: 0 };
    }
    t.available = n.map((r) => t.quotes[r]);
  }
  calculateLiquidationPrice(t, n, r, i) {
    let c = Math.max(0.01, r - i);
    return U(t === "long" ? Math.max(0.01, n * (1 - c)) : n * (1 + c));
  }
  getCrossFuturesAccountMetrics() {
    let t = this.state.futures, n = t.marginMode === "cross" ? "cross" : "isolated", r = Number(this.state.cash) || 0, i = (t.openOrders || []).reduce((R, T) => R + (Number(T.frozenMargin) || 0), 0), c = 0, h = 0, p = 0;
    for (let R of t.positions || []) {
      let T = t.quotes?.[R.productId], I = Number(this.multiAgentMarket?.futBooks?.[R.productId]?.lastTradePrice ?? T?.price) || R.entryPrice, A = R.side === "long" ? (I - R.entryPrice) * R.contracts : (R.entryPrice - I) * R.contracts;
      c += Number(R.margin) || 0, h += A, p += I * R.contracts;
    }
    let M = r + i + c + h, _ = M > 0 ? U(p / M * 100) : p > 0 ? 9999 : 0;
    return { marginMode: n, cash: U(r), frozenMargin: U(i), totalPosMargin: U(c), totalUnrealizedPnl: U(h), crossEquity: U(M), totalNotional: U(p), riskRatioPct: _ };
  }
  setFuturesMarginMode(t) {
    let n = t === "cross" ? "cross" : "isolated";
    return this.state.futures.marginMode = n, this.markDirty("futures", "cash"), this.notify(n === "cross" ? "\u5DF2\u5F00\u542F\u5168\u4ED3\u4FDD\u8BC1\u91D1\uFF1A\u5168\u90E8\u8D26\u6237\u8D44\u91D1\u5171\u62C5\u6D6E\u76C8\u4E8F\uFF0C\u8D44\u91D1\u4E8F\u5B8C\u624D\u4F1A\u5F3A\u5E73\uFF01" : "\u5DF2\u5207\u6362\u4E3A\u9010\u4ED3\u4FDD\u8BC1\u91D1\uFF1A\u5404\u4ED3\u4F4D\u4FDD\u8BC1\u91D1\u72EC\u7ACB\u6838\u7B97\u98CE\u9669\u3002", n === "cross" ? "warn" : "info", "click"), { ok: true, data: { marginMode: n } };
  }
  _syncFuturesOrdersState() {
    if (!this.multiAgentMarket) return;
    let t = this._activePlayerId;
    this.state.futures.openOrders = this.multiAgentMarket.playerFutOrders.filter((n) => n && (n.ownerId || "PLAYER") === t && n.remaining > 0).map((n) => ({ orderId: n.orderId, productId: n.productId, side: n.side, positionAction: n.positionAction, type: n.type || "LIMIT", originalType: n.originalType || n.type || "LIMIT", pegMode: n.pegMode || null, isLiquidation: !!n.isLiquidation, tif: n.tif, price: n.price, quantity: n.quantity, remaining: n.remaining, frozenMargin: n.remainingFrozenCash || 0, reservedStockQty: n.reservedStockQty || 0, marginRate: n.marginRate, deliveryDays: n.deliveryDays })), this.state.futures.stopOrders = this.multiAgentMarket.getAllFutStopOrders(t).map((n) => ({ orderId: n.orderId, productId: n.productId, side: n.side, positionAction: n.positionAction, type: n.type, triggerPrice: n.triggerPrice, triggerDirection: n.triggerDirection, triggerSource: n.triggerSource, limitPrice: n.limitPrice, quantity: n.quantity, reservedStockQty: n.reservedStockQty || 0 }));
  }
  submitFuturesOrder(t) {
    if (!this.multiAgentMarket) return { ok: false, error: "\u671F\u8D27\u5F15\u64CE\u672A\u5C31\u7EEA" };
    let n = this._activePlayerId, r = t.productId || this.currentFutureProductId;
    if (this.isProductMarketClosed(r)) {
      let V = `${oe(r)} \u5E02\u573A\u4EA4\u6613\u5DF2\u6682\u65F6\u5173\u95ED`;
      return this.notify(V, "error", "error"), { ok: false, error: V };
    }
    let i = t.side === "sell" ? "sell" : "buy", c = String(t.type || "MARKET").toUpperCase(), h = c === "MARKET" ? t.tif ? String(t.tif).toUpperCase() : "GTC" : String(t.tif || "GTC").toUpperCase(), p = t.positionAction === "close" ? "close" : "open", M = Math.floor(Number(t.qty) || 0);
    if (M <= 0) return { ok: false, error: "\u6570\u91CF\u5FC5\u987B\u5927\u4E8E 0" };
    if (p === "open" && this.isFuturesOpenFrozen(r)) {
      let V = `\u4EA4\u5272\u65E5\u7ED3\u7B97\u671F\u95F4\uFF0C${oe(r)} \u671F\u8D27\u7981\u6B62\u5F00\u65B0\u4ED3\uFF08\u4EC5\u5141\u8BB8\u5E73\u4ED3\uFF09`;
      return this.notify(V, "error", "error"), { ok: false, error: V };
    }
    let _ = ge(Number(t.marginRate) || 0.1, 0.03, 2);
    if (p === "open" && this.isPreDeliveryStrict(r)) {
      if (i === "buy" && _ < 1) {
        let V = "\u8DDD\u79BB\u4EA4\u5272\u65E5\u4E0D\u8DB33\u5929\uFF0C\u505A\u591A\u5F00\u4ED3\u4FDD\u8BC1\u91D1\u7387\u5FC5\u987B\u5927\u4E8E\u6216\u7B49\u4E8E 100%";
        return this.notify(V, "error", "error"), { ok: false, error: V };
      }
      if (i === "sell") {
        let V = this.getPlayerFreeSpotForShortOpen(r, n);
        if (V < M) {
          let te = `\u8DDD\u79BB\u4EA4\u5272\u65E5\u4E0D\u8DB33\u5929\uFF0C\u505A\u7A7A\u5F00\u4ED3\u9700\u6301\u6709\u5BF9\u5E94\u6570\u91CF\u73B0\u8D27\uFF08\u5F53\u524D\u53EF\u7528 ${V}kg\uFF0C\u4E0D\u8DB3 ${M}kg\uFF09`;
          return this.notify(te, "error", "error"), { ok: false, error: te };
        }
      }
    }
    let R = Number(this.state.futures.quotes?.[r]?.dynamicMarginRate || this.multiAgentMarket.futuresState?.[r]?.dynamicMarginRate || 0), T = p === "open" && R > _ ? R : _, I = T >= 1 ? 0.03 : Math.max(0.03, +(T * 0.65).toFixed(4)), A = this.getNextUnifiedDeliveryDay(this.state.time.totalDaysPassed), x = Math.max(1, A - this.state.time.totalDaysPassed), G = 0, ie = 0, ee = this.state.futures.marginMode === "cross";
    if (p === "open") {
      let V = c === "LIMIT" ? U(t.price) : this.multiAgentMarket.futBooks[r]?.bestAsk() || this.multiAgentMarket.futBooks[r]?.bestBid() || this.multiAgentMarket.futBooks[r]?.lastTradePrice || this.state.futures.quotes[r]?.price || 10, te = U(V * M * (T + Oe.futures.taker)), ce = ee ? this.getCrossFuturesAccountMetrics() : null;
      if ((ee && ce ? Math.min(this.state.cash, this.state.cash + Math.min(0, ce.totalUnrealizedPnl)) : this.state.cash) < te) {
        let ke = ee ? `\u5168\u4ED3\u53EF\u7528\u8D44\u91D1\u4E0D\u8DB3\uFF08\u5DF2\u6263\u9664\u6301\u4ED3\u6D6E\u4E8F\uFF09\uFF0C\u9884\u8BA1\u9700 \xA5${te.toFixed(2)}` : `\u53EF\u7528\u73B0\u91D1\u4E0D\u8DB3\uFF0C\u9884\u8BA1\u9700\u8981\u4FDD\u8BC1\u91D1+\u624B\u7EED\u8D39 \xA5${te.toFixed(2)}`;
        return this.notify(ke, "error", "error"), { ok: false, error: ke };
      }
      (c === "LIMIT" || c === "MARKET" || c === "STOP_MARKET" || c === "STOP_LIMIT") && (this.state.cash = U(this.state.cash - te), G = te);
    } else if (t.targetPositionId) {
      let V = this.state.futures.positions.find((ce) => ce.id === t.targetPositionId);
      if (!V) return { ok: false, error: "\u76EE\u6807\u6301\u4ED3\u4E0D\u5B58\u5728" };
      if (V.liquidating) return { ok: false, error: "\u8BE5\u6301\u4ED3\u6B63\u5728\u5F3A\u5236\u5E73\u4ED3\u5403\u5355\u4E2D\uFF0C\u65E0\u6CD5\u91CD\u590D\u64CD\u4F5C" };
      let te = V.contracts - (V.lockedContracts || 0);
      if (te < M) return { ok: false, error: `\u53EF\u5E73\u4ED3\u6570\u91CF\u4E0D\u8DB3 (${te})` };
      (c === "LIMIT" || c === "MARKET") && (V.lockedContracts = (V.lockedContracts || 0) + M);
    } else {
      let V = i === "sell" ? "long" : "short", ce = this.state.futures.positions.filter((he) => he.productId === r && he.side === V && !he.liquidating).reduce((he, ke) => he + Math.max(0, ke.contracts - (ke.lockedContracts || 0)), 0);
      if (ce < M) return { ok: false, error: `\u53EF\u5E73\u4ED3\u6570\u91CF\u4E0D\u8DB3 (${ce})` };
    }
    if (c === "STOP_MARKET" || c === "STOP_LIMIT") {
      let V = this.multiAgentMarket.submitPlayerFuturesStopOrder(r, { side: i, type: c, triggerPrice: Number(t.triggerPrice), triggerDirection: t.triggerDirection || (i === "buy" ? "gte" : "lte"), triggerSource: t.triggerSource || "last", limitPrice: t.limitPrice ? Number(t.limitPrice) : null, qty: M, positionAction: p, targetPositionId: t.targetPositionId || null, marginRate: T, maintRate: I, marginMode: this.state.futures.marginMode, deliveryDays: x, frozenCash: G, remainingFrozenCash: G, reservedStockQty: ie }, n);
      return V?.ok ? (this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "warehouse"), this.notify(`\u5DF2\u6302\u671F\u8D27\u6761\u4EF6\u5355 ${V.orderId}`, "success", "click"), { ok: true, data: V }) : (G > 0 && (this.state.cash = U(this.state.cash + G)), ie > 0 && this._unreserveWarehouseItem(r, ie), this.notify(V?.reason || "\u671F\u8D27\u6761\u4EF6\u5355\u88AB\u62D2", "error", "error"), { ok: false, error: V?.reason });
    }
    let se = this.multiAgentMarket.submitPlayerFuturesOrder(r, { side: i, type: c, tif: h, price: c === "LIMIT" ? U(t.price) : void 0, qty: M, positionAction: p, targetPositionId: t.targetPositionId || null, marginRate: T, maintRate: I, marginMode: this.state.futures.marginMode, deliveryDays: x, frozenCash: G, remainingFrozenCash: G, reservedStockQty: ie }, n);
    if (!se?.ok && (se?.filled || 0) === 0) {
      G > 0 && (this.state.cash = U(this.state.cash + G));
      let V = se?.order ? Number(se.order.reservedStockQty) || 0 : ie;
      if (V > 0 && (this._unreserveWarehouseItem(r, V), se?.order && (se.order.reservedStockQty = 0)), p === "close" && t.targetPositionId && (c === "LIMIT" || c === "MARKET")) {
        let te = this.state.futures.positions.find((ce) => ce.id === t.targetPositionId);
        te && (te.lockedContracts = Math.max(0, (te.lockedContracts || 0) - M));
      }
      this.notify(se?.reason || "\u671F\u8D27\u59D4\u6258\u672A\u6210\u4EA4", "warn", "error");
    } else if (c === "MARKET" && (se?.remaining || 0) > 0 && se?.order?.tif !== "IOC") {
      let V = se?.order?.price != null ? `\xA5${Number(se.order.price).toFixed(2)}` : "\u6700\u8FDC\u5BF9\u624B\u4EF7";
      this.notify(se.filled > 0 ? `\u671F\u8D27\u5E02\u4EF7\u5355\u5DF2\u6210\u4EA4 ${se.filled}kg\uFF0C\u4F59 ${se.remaining}kg \u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\uFF08${V}\uFF09\u6301\u7EED\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u6210\u4EA4` : `\u671F\u8D27\u5E02\u4EF7\u5355 ${se.orderId} \u5DF2\u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\uFF08${V}\uFF09\u6302\u5355\uFF0C\u968F\u76D8\u53E3\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u6210\u4EA4`, "info", "click");
    }
    return this._syncFuturesOrdersState(), this.bookDirtyKeys.add(`FUT|${r}`), this.markDirty("cash", "futures", "warehouse"), { ok: !!se?.ok, data: se, error: se?.ok ? void 0 : se?.reason };
  }
  closeAllFuturesPositions() {
    let t = [...this.state.futures.positions], n = 0;
    for (let r of t) {
      if (r.liquidating) continue;
      let i = r.contracts - (r.lockedContracts || 0);
      if (i <= 0) continue;
      let c = r.side === "long" ? "sell" : "buy";
      this.submitFuturesOrder({ productId: r.productId, side: c, type: "MARKET", qty: i, positionAction: "close", targetPositionId: r.id }).ok && n++;
    }
    return { ok: n > 0, count: n };
  }
  cancelFuturesOrder(t, n = false) {
    if (!this.multiAgentMarket) return { ok: false, error: "\u671F\u8D27\u5F15\u64CE\u672A\u5C31\u7EEA" };
    let r = this._activePlayerId;
    if (n) this.multiAgentMarket.cancelPlayerFuturesStopOrder(t, r);
    else {
      if (this.multiAgentMarket.playerFutOrders.find((c) => c.orderId === t && (c.ownerId || "PLAYER") === r)?.isLiquidation) {
        let c = "\u5F3A\u5E73\u5355\u6B63\u5728\u6301\u7EED\u5403\u5355\uFF0C\u7981\u6B62\u624B\u52A8\u64A4\u9500";
        return this.notify(c, "error", "error"), { ok: false, error: c };
      }
      this.multiAgentMarket.cancelPlayerFuturesOrder(t, r);
    }
    return this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "warehouse"), { ok: true };
  }
  cancelAllFuturesOrders() {
    if (!this.multiAgentMarket) return { ok: false, count: 0 };
    let t = this._activePlayerId, n = this.multiAgentMarket.playerFutOrders.filter((i) => (i.ownerId || "PLAYER") === t && !i.isLiquidation), r = this.multiAgentMarket.getAllFutStopOrders(t);
    for (let i of n) this.multiAgentMarket.cancelPlayerFuturesOrder(i.orderId, t);
    for (let i of r) this.multiAgentMarket.cancelPlayerFuturesStopOrder(i.orderId, t);
    return this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "warehouse"), { ok: true, count: n.length + r.length };
  }
  checkIntradayFuturesRisk() {
    let t = this.state.futures, n = this._activePlayerId;
    if (!t.positions?.length) return;
    if (t.marginMode === "cross") {
      if (this.getCrossFuturesAccountMetrics().crossEquity > 0) return;
      let c = t.positions.filter((h) => !h.liquidating);
      if (!c.length) return;
      this.cancelAllFuturesOrders();
      for (let h of c) {
        let p = h.side === "long" ? "sell" : "buy";
        h.liquidating = true, h.lockedContracts = h.contracts, h.side === "short" && (h.reservedStockQty || 0) > 0 && (this._unreserveWarehouseItem(h.productId, h.reservedStockQty), h.reservedStockQty = 0), this.multiAgentMarket?.executeLiquidationOrder?.(h.productId, p, h.contracts, n, { usePlayerCallback: true, targetPositionId: h.id, isCrossLiq: true }) || this._applyFuturesCloseFill(h.productId, h.side, h.contracts, h.entryPrice, 0, h.id, { isLiquidation: true, isCrossLiq: true });
      }
      this._syncFuturesOrdersState(), this.addNews("\u5168\u4ED3\u5F3A\u5E73", `${this.getPlayerDisplayName(n)} \u5168\u4ED3\u8D26\u6237\u603B\u6743\u76CA\u5F52\u96F6\uFF0C\u5168\u90E8\u671F\u8D27\u6301\u4ED3\u5DF2\u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u6302\u9650\u4EF7\u5355\u6301\u7EED\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u5E73\u4ED3`), this.notify("\u5168\u4ED3\u5F3A\u5E73\uFF1A\u5168\u90E8\u8D44\u91D1\u5DF2\u4E8F\u5B8C\uFF0C\u5F3A\u5E73\u5355\u5DF2\u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\u6302\u5355\u6301\u7EED\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u5E73\u4ED3", "error", "error"), this.markDirty("cash", "futures", "warehouse", "news");
      return;
    }
    let r = [...t.positions];
    for (let i of r) {
      if (i.liquidating) continue;
      let c = t.quotes[i.productId], h = Number(this.multiAgentMarket?.futBooks?.[i.productId]?.lastTradePrice ?? c?.price) || i.entryPrice, p = i.side === "long" ? (h - i.entryPrice) * i.contracts : (i.entryPrice - h) * i.contracts;
      if (i.margin + p <= h * i.contracts * i.maintenanceMarginRate) {
        let M = i.side === "long" ? "sell" : "buy", _ = (this.multiAgentMarket?.playerFutOrders || []).filter((I) => (I.ownerId || "PLAYER") === n && !I.isLiquidation && I.targetPositionId === i.id).map((I) => I.orderId);
        for (let I of _) this.multiAgentMarket?.cancelPlayerFuturesOrder(I, n);
        i.liquidating = true, i.lockedContracts = i.contracts, i.side === "short" && (i.reservedStockQty || 0) > 0 && (this._unreserveWarehouseItem(i.productId, i.reservedStockQty), i.reservedStockQty = 0);
        let R = this.multiAgentMarket?.executeLiquidationOrder?.(i.productId, M, i.contracts, n, { usePlayerCallback: true, targetPositionId: i.id });
        this._syncFuturesOrdersState();
        let T = (R?.remaining || 0) > 0 ? `\u5DF2\u6210\u4EA4 ${R.filled}kg\uFF0C\u4F59 ${R.remaining}kg \u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\uFF08\xA5${Number(R?.order?.price || h).toFixed(2)}\uFF09\u6301\u7EED\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u5E73\u4ED3` : `\u5DF2\u6309\u5747\u4EF7 \xA5${(R?.avgPrice || h).toFixed(2)} \u5168\u90E8\u6E05\u7B97`;
        this.addNews("\u7206\u4ED3\u5F3A\u5E73", `${this.getPlayerDisplayName(n)} \u7684 ${oe(i.productId)} ${i.side === "long" ? "\u591A" : "\u7A7A"}\u5934\u89E6\u53D1\u5F3A\u5E73\uFF1A${T}`), this.notify(`\u671F\u8D27\u5F3A\u5E73\uFF1A${oe(i.productId)} ${T}`, "error", "error"), this.markDirty("cash", "futures", "warehouse", "news");
      }
    }
  }
  isFuturesOpenFrozen(t) {
    if (this.multiAgentMarket?.isFuturesOpenFrozen) return !!this.multiAgentMarket.isFuturesOpenFrozen(t);
    let n = this.state.time.totalDaysPassed;
    return this.getNextUnifiedDeliveryDay(n) - n <= 0;
  }
  isPreDeliveryStrict(t) {
    if (this.multiAgentMarket?.isPreDeliveryStrict) return !!this.multiAgentMarket.isPreDeliveryStrict(t);
    let n = this.state.time.totalDaysPassed, i = this.getNextUnifiedDeliveryDay(n) - n;
    return i >= 1 && i <= 3;
  }
  getPlayerFreeSpotForShortOpen(t, n) {
    let r = n ? this.normalizePlayerId(n) : this._activePlayerId;
    return this.withPlayer(r, () => {
      let i = this.getPlayerDeliverableShortStock(t, void 0, r), c = (this.state.futures.positions || []).filter((p) => p && p.productId === t && p.side === "short" && p.contracts > 0).reduce((p, M) => p + Math.floor(M.contracts), 0), h = this.multiAgentMarket?._getAgentPendingOpenShortQty?.(r, t) || 0;
      return Math.max(0, Math.floor(i - c - h));
    });
  }
  getPlayerExpiredFuturesPositions(t, n) {
    let r = n ?? this.state.time.totalDaysPassed, i = this.getNextUnifiedDeliveryDay(r);
    this._flushActivePlayer();
    let c = [];
    for (let [h, p] of this.players.entries()) {
      let M = p.futures?.positions || [];
      for (let _ of M) _ && _.productId === t && _.contracts > 0 && (_.deliveryDay || i) <= r && c.push({ ownerId: h, pos: _ });
    }
    return c;
  }
  getPlayerDeliverableShortStock(t, n, r) {
    let i = r ? this.normalizePlayerId(r) : this._activePlayerId;
    return this.withPlayer(i, () => {
      let c = Number(n?.reservedStockQty) || 0;
      return Math.max(0, Math.floor(this.getWarehouseItemCount(t, true) + c));
    });
  }
  calcPlayerLongDeliverableQty(t, n) {
    if (!t || t.contracts <= 0) return 0;
    let r = n != null ? Math.max(0, n) : Math.max(0, this.state.cash), i = t.margin / Math.max(1, t.contracts), c = Math.max(0, t.entryPrice - i), h = c <= 0 ? t.contracts : Math.min(t.contracts, Math.floor(r / c));
    if (h > 0 && !this.canAddWarehouseItem(t.productId, h, "\u4F18\u8D28")) {
      let p = 0, M = h;
      for (; p < M; ) {
        let _ = p + M + 1 >>> 1;
        this.canAddWarehouseItem(t.productId, _, "\u4F18\u8D28") ? p = _ : M = _ - 1;
      }
      h = p;
    }
    return h;
  }
  _calcPlayerDeliverableQty(t) {
    return !t || t.contracts <= 0 ? 0 : t.side === "long" ? this.calcPlayerLongDeliverableQty(t) : Math.min(t.contracts, this.getPlayerDeliverableShortStock(t.productId, t, this._activePlayerId));
  }
  buyCheapestSpotForPlayerShort(t, n, r = true, i) {
    if (!this.multiAgentMarket) return { bought: 0, placedPending: 0 };
    let c = i ? this.normalizePlayerId(i) : this._activePlayerId;
    return this.withPlayer(c, () => {
      if (!r) {
        let I = (this.multiAgentMarket.playerOrders || []).filter((A) => (A.ownerId || "PLAYER") === c && A.productId === t && A.side === "buy" && A.isDeliveryPrep && A.remaining > 0).map((A) => A.orderId);
        for (let A of I) this.multiAgentMarket.cancelPlayerSpotOrder(A, c);
        I.length > 0 && this._syncSpotOrdersState();
      }
      let h = Math.max(0, Math.floor(Number(n) || 0)), p = 0, M = 0;
      if (h <= 0 || this.state.cash <= 0 || this.isProductMarketClosed(t)) return { bought: 0, placedPending: 0 };
      let _ = /* @__PURE__ */ __name((I) => {
        if (I <= 0) return 0;
        if (this.canAddWarehouseItem(t, I, "\u6807\u51C6")) return I;
        let A = 0, x = I;
        for (; A < x; ) {
          let G = A + x + 1 >>> 1;
          this.canAddWarehouseItem(t, G, "\u6807\u51C6") ? A = G : x = G - 1;
        }
        return A;
      }, "_"), R = this.multiAgentMarket._getSortedCheapestSpotMarkets?.(t) || [], T = false;
      for (let I = 0; I < R.length && h > 0 && this.state.cash > 0; I++) {
        let A = R[I];
        if (!A.hasAsk) continue;
        T = true;
        let x = this.multiAgentMarket._calcMaxAffordableSpotQty(A.book, A.market.id, h, this.state.cash, c), G = _(x.qty);
        if (G <= 0) continue;
        let ie = this.submitSpotOrder({ marketId: A.market.id, productId: t, side: "buy", type: "MARKET", tif: "IOC", qty: G, isDeliveryPrep: true }), ee = Number(ie.data?.filled || 0);
        p += ee, h = Math.max(0, h - ee), ee > 0 && this.addLog(`\u7A7A\u5934\u4E34\u671F\u5907\u8D27\uFF1A\u5728\u6700\u4FBF\u5B9C\u5E02\u573A ${A.market.name || A.market.id} \u5E02\u4EF7\u4E70\u5165 ${oe(t)} ${ee}kg`);
      }
      if (h > 0 && r && !T && R.length > 0) {
        let I = R[0];
        if (!(this.multiAgentMarket.playerOrders || []).some((x) => (x.ownerId || "PLAYER") === c && x.productId === t && x.side === "buy" && x.isDeliveryPrep && x.remaining > 0) && this.state.cash >= I.effAsk) {
          let x = _(Math.min(h, Math.floor(this.state.cash / Math.max(0.05, I.effAsk))));
          if (x > 0) {
            let G = this.submitSpotOrder({ marketId: I.market.id, productId: t, side: "buy", type: "MARKET", tif: "GTC", qty: x, isDeliveryPrep: true });
            M = Number(G.data?.remaining || 0);
          }
        }
      }
      return { bought: p, placedPending: M };
    });
  }
  _enforceActivePlayerPreDelivery(t, n) {
    let r = this.state.futures, i = this.state.time.totalDaysPassed, c = this._activePlayerId, h = (r.positions || []).filter((R) => R && R.productId === t && R.contracts > 0);
    if (!h.length) return 0;
    let p = 0, M = Math.max(0, this.state.cash), _ = Math.max(0, Math.floor(this.getWarehouseItemCount(t, true)));
    for (let R of h) {
      let I = (R.deliveryDay || n.deliveryDay || this.getNextUnifiedDeliveryDay(i)) - i;
      if (!(I > 3 || I < 1)) if (R.side === "long") {
        let A = this.calcPlayerLongDeliverableQty(R, M), x = R.margin / Math.max(1, R.contracts), G = Math.max(0, R.entryPrice - x);
        M = Math.max(0, M - A * G);
        let ie = Math.max(0, R.contracts - A), ee = Math.max(0, ie - (R.lockedContracts || 0));
        ee > 0 && (this._deliveryForceCloseQty(R, ee, `\u4EA4\u5272\u524DD-${I}\u8D44\u91D1\u4E0D\u8DB3\u5F3A\u5236\u5E73\u4ED3`, true), p += 1);
      } else {
        let A = Math.max(0, R.contracts - (R.lockedContracts || 0));
        if (A <= 0) continue;
        let x = Math.min(A, _ + (Number(R.reservedStockQty) || 0)), G = Math.max(0, A - x);
        if (G > 0) {
          this.buyCheapestSpotForPlayerShort(t, G, false, c), _ = Math.max(0, Math.floor(this.getWarehouseItemCount(t, true)));
          let ie = Math.min(A, _ + (Number(R.reservedStockQty) || 0)), ee = Math.max(0, A - ie);
          _ = Math.max(0, _ - Math.max(0, ie - (Number(R.reservedStockQty) || 0))), ee > 0 && (this._deliveryForceCloseQty(R, ee, `\u4EA4\u5272\u524DD-${I}\u73B0\u8D27\u53CA\u8D2D\u8D27\u8D44\u91D1\u4E0D\u8DB3\u5F3A\u5236\u5E73\u4ED3`, true), p += 1);
        } else _ = Math.max(0, _ - Math.max(0, x - (Number(R.reservedStockQty) || 0)));
      }
    }
    return p;
  }
  enforcePlayerPreDelivery(t, n) {
    this._flushActivePlayer();
    let r = 0, i = Array.from(this.players.keys());
    for (let c of i) r += this.withPlayer(c, () => this._enforceActivePlayerPreDelivery(t, n));
    return r;
  }
  applyPlayerDeliverySettlement(t, n, r, i, c, h, p, M) {
    let _ = M ? this.normalizePlayerId(M) : this._activePlayerId;
    this.withPlayer(_, () => {
      let R = this.state.futures;
      if (!t || n <= 0) return;
      let T = Math.min(n, Math.floor(t.contracts));
      if (T <= 0) return;
      let I = "delivery", A = t.side === "long" ? "sell" : "buy", x = 0, G = "\u5B9E\u7269\u4EA4\u5272";
      if (i === "physical") {
        let ie = T / Math.max(1, t.contracts), ee = T >= t.contracts ? t.margin : U(t.margin * ie), se = t.entryPrice * T;
        if (t.side === "long") {
          A = "buy";
          let V = U(se - ee);
          V >= 0 ? this.state.cash = Math.max(0, U(this.state.cash - V)) : this.state.cash = U(this.state.cash + Math.abs(V)), this.addWarehouseItem(t.productId, T, 85, "\u4F18\u8D28", true);
          let te = V >= 0 ? `\u8865\u7F34\u5C3E\u6B3E \xA5${V.toFixed(2)}` : `\u9000\u56DE\u8D85\u989D\u4FDD\u8BC1\u91D1 \xA5${Math.abs(V).toFixed(2)}`;
          this.addLog(`\u671F\u8D27\u591A\u5934\u5B9E\u7269\u4EA4\u5272\u6210\u529F\uFF1A${oe(t.productId)} ${T}kg \u5165\u5E93\uFF0C${te}\uFF08\u5BF9\u624B\uFF1A${c.name}\uFF09`), this.notify(`\u4EA4\u5272\u6210\u529F\uFF1A\u6536\u5230 ${oe(t.productId)} ${T}kg\uFF08\u5BF9\u624B\uFF1A${c.name}\uFF09`, "success", "coin");
        } else {
          A = "sell";
          let V = Number(t.reservedStockQty) || 0;
          if (V > 0) {
            let te = Math.min(V, T);
            this._unreserveWarehouseItem(t.productId, te), t.reservedStockQty = Math.max(0, V - te);
          }
          this.consumeWarehouseItem(t.productId, T, true), this.state.cash = U(this.state.cash + se + ee), this.state.finance.totalRevenue += se, this.addLog(`\u671F\u8D27\u7A7A\u5934\u5B9E\u7269\u4EA4\u5272\u6210\u529F\uFF1A\u4EA4\u4ED8 ${oe(t.productId)} ${T}kg\uFF0C\u6536\u56DE \xA5${U(se + ee).toFixed(2)}\uFF08\u5BF9\u624B\uFF1A${c.name}\uFF09`), this.notify(`\u4EA4\u5272\u6210\u529F\uFF1A\u4EA4\u4ED8 ${oe(t.productId)} ${T}kg\uFF08\u5BF9\u624B\uFF1A${c.name}\uFF09`, "success", "coin");
        }
        t.contracts -= T, t.margin = Math.max(0, U(t.margin - ee)), t.contracts <= 0 && (R.positions = R.positions.filter((V) => V.id !== t.id));
      } else i === "default_close" ? (I = "liquidation", G = "\u4EA4\u5272\u8FDD\u7EA6\u5F3A\u5E73", x = U(r * T * Oe.futures.deliveryLiquidation), this._applyFuturesCloseFill(t.productId, t.side, T, r, x, t.id, { isLiquidation: true, isDeliveryLiquidation: true }), this.addNews("\u4EA4\u5272\u8FDD\u7EA6\u5F3A\u5E73", `${this.getPlayerDisplayName(_)} ${oe(t.productId)} \u4EA4\u5272\u65E5\u8D85\u989D\u5F3A\u5E73 ${T}kg @ \xA5${r.toFixed(2)}\uFF08\u6263 5% \u8D39 \xA5${x.toFixed(2)}\uFF0C\u5BF9\u624B\uFF1A${c.name}\uFF09`), this.notify(`\u4EA4\u5272\u8FDD\u7EA6\u5F3A\u5E73\uFF1A${oe(t.productId)} ${T}kg @ \xA5${r.toFixed(2)}\uFF08\u8D39 \xA5${x.toFixed(2)}\uFF09`, "error", "error")) : (G = i === "self_offset" ? "\u540C\u6237\u5BF9\u51B2\u7ED3\u7B97" : "\u5BF9\u624B\u8FDD\u7EA6\u73B0\u91D1\u7ED3\u7B97", this._applyFuturesCloseFill(t.productId, t.side, T, r, 0, t.id, { isLiquidation: false }), this.addLog(`\u671F\u8D27\u4EA4\u5272${G}\uFF1A${oe(t.productId)} ${T}kg @ \xA5${r.toFixed(2)}\uFF08\u5BF9\u624B\uFF1A${c.name}\uFF09`), this.notify(`\u4EA4\u5272${G}\uFF1A${oe(t.productId)} ${T}kg`, "info", "coin"));
      R.fills.unshift({ id: h, productId: t.productId, side: A, action: I, price: U(r), qty: T, fee: U(x), tag: G, counterparty: c.name, counterpartyId: c.id, counterpartyRole: c.role, makerOrderId: h + "_L", takerOrderId: h + "_S", matchType: p, time: Je(this.state.time), ts: Date.now() }), R.fills.length > 80 && (R.fills.length = 80), this.markDirty("cash", "futures", "warehouse", "finance", "news");
    });
  }
  _deliveryForceCloseQty(t, n, r, i) {
    let c = this.state.futures, h = this._activePlayerId, p = Number(this.multiAgentMarket?.futBooks?.[t.productId]?.lastTradePrice ?? c.quotes[t.productId]?.price) || t.entryPrice, M = t.side === "long" ? "sell" : "buy", _ = Math.max(0, Math.min(t.contracts - (i && t.lockedContracts || 0), Math.floor(n)));
    if (_ <= 0) return;
    if (i) t.lockedContracts = Math.min(t.contracts, (t.lockedContracts || 0) + _), t.lockedContracts >= t.contracts && (t.liquidating = true);
    else {
      let I = (this.multiAgentMarket?.playerFutOrders || []).filter((A) => (A.ownerId || "PLAYER") === h && !A.isLiquidation && A.targetPositionId === t.id).map((A) => A.orderId);
      for (let A of I) this.multiAgentMarket?.cancelPlayerFuturesOrder(A, h);
      t.liquidating = true, t.lockedContracts = t.contracts;
    }
    let R = this.multiAgentMarket?.executeLiquidationOrder?.(t.productId, M, _, h, { usePlayerCallback: true, targetPositionId: t.id, isDeliveryLiquidation: true, feeRateOverride: Oe.futures.deliveryLiquidation });
    this._syncFuturesOrdersState();
    let T = (R?.remaining || 0) > 0 ? `\u5DF2\u6210\u4EA4 ${R.filled}kg\uFF0C\u4F59 ${R.remaining}kg \u6309\u5E02\u573A\u6700\u8FDC\u5BF9\u624B\u4EF7\u9650\u4EF7\uFF08\xA5${Number(R?.order?.price || p).toFixed(2)}\uFF09\u6301\u7EED\u8FFD\u4EF7\u76F4\u81F3\u5168\u90E8\u5E73\u4ED3\uFF08\u6263 5% \u5F3A\u5E73\u8D39\uFF09` : `\u5F3A\u5E73 ${_}kg @ \xA5${(R?.avgPrice || p).toFixed(2)}\uFF08\u6263 5% \u5F3A\u5E73\u8D39\uFF09`;
    this.addNews(i ? "\u4EA4\u5272\u524D\u5F3A\u5236\u51CF\u4ED3" : "\u4EA4\u5272\u8FDD\u7EA6\u5F3A\u5E73", `${this.getPlayerDisplayName(h)} ${oe(t.productId)} ${r}\uFF1A${T}`), this.notify(`${r}\uFF1A${oe(t.productId)} ${T}`, "error", "error"), this.markDirty("cash", "futures", "warehouse", "news");
  }
  processFuturesDailyCheck() {
    if (this.multiAgentMarket?.processAgentFuturesDelivery) {
      this.multiAgentMarket.processAgentFuturesDelivery(), this._syncFuturesOrdersState(), this.markDirty("cash", "futures", "warehouse", "finance", "news");
      return;
    }
    let t = this.state.futures, n = this.state.time.totalDaysPassed, r = [...t.positions];
    for (let i of r) {
      if (!i || i.contracts <= 0) continue;
      let c = i.deliveryDay || this.getNextUnifiedDeliveryDay(n), h = c - n;
      if (h >= 1 && h <= 3) this.enforcePlayerPreDelivery(i.productId, { daysLeft: h, deliveryDay: c });
      else if (h <= 0) {
        let p = Number(this.multiAgentMarket?.futBooks?.[i.productId]?.lastTradePrice ?? t.quotes[i.productId]?.price) || i.entryPrice, M = this._calcPlayerDeliverableQty(i), _ = { id: "INSURANCE_FUND", name: "\u4EA4\u6613\u6240\u98CE\u9669\u51C6\u5907\u91D1\u5E2D\u4F4D", role: "\u6E05\u7B97\u98CE\u9669\u51C6\u5907\u91D1" };
        M > 0 && this.applyPlayerDeliverySettlement(i, M, p, "physical", _, `DLV_FALLBACK_${Date.now()}`, "DELIVERY_PHYSICAL"), i.contracts > 0 && this.applyPlayerDeliverySettlement(i, i.contracts, p, "default_close", _, `DLV_DEF_${Date.now()}`, "DELIVERY_DEFAULT_CLOSE");
      }
    }
  }
  _deliveryDefaultForceClose(t) {
    this._deliveryForceCloseQty(t, t.contracts, "\u4EA4\u5272\u8FDD\u7EA6\u5F3A\u5E73", false);
  }
  adminAction(t, n, r) {
    if (String(t) !== De) return this.notify("\u7BA1\u7406\u5BC6\u7801\u9519\u8BEF", "error", "error"), { ok: false, error: "\u7BA1\u7406\u5BC6\u7801\u9519\u8BEF" };
    if (n === "unlock") return { ok: true };
    if (n === "next_day") {
      let i = ge(Math.floor(Number(r?.days || 1)), 1, 30);
      for (let c = 0; c < i; c++) this.progressNewDay();
      return this.addLog(`\u7BA1\u7406\u5458\u63A8\u8FDB\u4E16\u754C\u65E5\u671F +${i} \u5929\uFF08\u5F53\u524D\u7B2C ${this.worldState.time.totalDaysPassed} \u5929\uFF09`), this.notify(`\u7BA1\u7406\u5458\u5DF2\u5C06\u5168\u670D\u63A8\u8FDB +${i} \u5929`, "success", "click"), { ok: true, data: { days: i, totalDaysPassed: this.worldState.time.totalDaysPassed } };
    }
    if (n === "set_speed") {
      let i = Number(r?.speed), c = [0, 1, 2, 4].includes(i) ? i : 1;
      return this.timeSpeedMultiplier = c, this.worldStorageDirty = true, this.markDirty("time"), this.addLog(`\u7BA1\u7406\u5458\u5C06\u5168\u670D\u65F6\u95F4\u6D41\u901F\u8BBE\u4E3A ${c === 0 ? "\u6682\u505C" : c + "x"}`), this.notify(`\u5168\u670D\u65F6\u95F4\u6D41\u901F\uFF1A${c === 0 ? "\u6682\u505C" : c + "x"}`, "info", "click"), { ok: true, data: { speed: c } };
    }
    if (n === "set_cash") {
      let i = r?.amount;
      if (i === "" || i == null) return this.notify("\u8BF7\u8F93\u5165\u6709\u6548\u7684\u8D26\u6237\u91D1\u989D", "error", "error"), { ok: false, error: "\u8BF7\u8F93\u5165\u6709\u6548\u7684\u8D26\u6237\u91D1\u989D" };
      let c = Number(i);
      if (!Number.isFinite(c) || c < 0 || c > 1e12) return this.notify("\u8D26\u6237\u91D1\u989D\u9700\u5728 \xA50 ~ \xA51,000,000,000,000 \u4E4B\u95F4", "error", "error"), { ok: false, error: "\u8D26\u6237\u91D1\u989D\u9700\u5728 0 ~ 1,000,000,000,000 \u4E4B\u95F4" };
      let h = U(c);
      return this.state.cash = h, this.markDirty("cash", "finance"), this.addLog(`\u7BA1\u7406\u5458\u5C06\u8D26\u6237\u73B0\u91D1\u4FEE\u6539\u4E3A \xA5${h.toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`), this.notify(`\u5DF2\u5C06\u8D26\u6237\u91D1\u989D\u4FEE\u6539\u4E3A \xA5${h.toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`, "success", "coin"), { ok: true, data: { cash: h } };
    }
    if (n === "update_sim_config") {
      let i = r?.config || r || {}, c = { ...Ee, ...this.state.simConfig || {} }, h = /* @__PURE__ */ __name((R, T) => R !== void 0 && R !== "" && Number.isFinite(Number(R)) ? ge(Number(R), 0, 1) : T, "h"), p = new Set($e()), M = Array.isArray(c.closedProducts) ? c.closedProducts.map((R) => String(R)) : [...Le], _ = Array.isArray(i.closedProducts) ? Array.from(new Set(i.closedProducts.map((R) => String(R || "")).filter((R) => p.has(R)))) : M;
      if (this.state.simConfig = { seedDropProb0: h(i.seedDropProb0, c.seedDropProb0), seedDropProb1: h(i.seedDropProb1, c.seedDropProb1), seedDropProb2: h(i.seedDropProb2, c.seedDropProb2), cropDeathBaseProb: h(i.cropDeathBaseProb, c.cropDeathBaseProb), cropDeathStressBonus: h(i.cropDeathStressBonus, c.cropDeathStressBonus), cropDeathMaxProb: h(i.cropDeathMaxProb, c.cropDeathMaxProb), futuresDeliveryCycleDays: Fe, closedProducts: _ }, this.worldState.simConfig = this.state.simConfig, Array.isArray(i.closedProducts)) {
        let R = new Set(_), T = M.filter((I) => !R.has(I));
        this.multiAgentMarket?.enforceClosedProducts?.(), T.length > 0 && this.multiAgentMarket?.reopenProductMarkets?.(T), this._syncSpotOrdersState(), this._syncFuturesOrdersState(), this.markDirty("markets", "futures", "spotOrders", "cash", "warehouse");
      }
      return this.markDirty("simConfig"), this.addLog(`\u7BA1\u7406\u5458\u66F4\u65B0\u79CD\u690D\u6982\u7387\u914D\u7F6E\uFF1A\u8FD4\u79CD0/1/2=[${Math.round(this.state.simConfig.seedDropProb0 * 100)}%/${Math.round(this.state.simConfig.seedDropProb1 * 100)}%/${Math.round(this.state.simConfig.seedDropProb2 * 100)}%]\uFF0C\u57FA\u7840\u6B7B\u4EA1\u7387=${(this.state.simConfig.cropDeathBaseProb * 100).toFixed(1)}%\uFF0C\u505C\u5E02\u5546\u54C1=${_.length}\u79CD`), this.notify("\u5DF2\u4FDD\u5B58\u79CD\u690D\u4E0E\u79CD\u5B50\u6389\u843D\u6982\u7387\u914D\u7F6E", "success", "click"), { ok: true, data: { simConfig: this.state.simConfig } };
    }
    if (n === "update_closed_products") {
      let i = $e(), c = new Set(i), h = { ...Ee, ...this.state.simConfig || {} }, p = Array.isArray(h.closedProducts) ? h.closedProducts.map((x) => String(x)) : [...Le], M = new Set(p.filter((x) => c.has(x))), _ = String(r?.preset || "");
      if (_ === "close_all_seeds") Le.forEach((x) => {
        c.has(x) && M.add(x);
      });
      else if (_ === "open_all_seeds") Le.forEach((x) => M.delete(x));
      else if (_ === "close_all") i.forEach((x) => M.add(x));
      else if (_ === "open_all") M = /* @__PURE__ */ new Set();
      else if (Array.isArray(r?.closedProducts)) M = new Set(r.closedProducts.map((x) => String(x || "")).filter((x) => c.has(x)));
      else if (r?.productId !== void 0) {
        let x = String(r.productId || "");
        if (!c.has(x)) return { ok: false, error: `\u672A\u77E5\u5546\u54C1ID: ${x}` };
        r.closed ? M.add(x) : M.delete(x);
      } else return { ok: false, error: "\u8BF7\u63D0\u4F9B closedProducts\u3001productId+closed \u6216 preset \u53C2\u6570" };
      let R = Array.from(M), T = p.filter((x) => !M.has(x)), I = R.filter((x) => !p.includes(x));
      this.state.simConfig = { ...h, futuresDeliveryCycleDays: Fe, closedProducts: R }, this.worldState.simConfig = this.state.simConfig, this.multiAgentMarket?.enforceClosedProducts?.(), T.length > 0 && this.multiAgentMarket?.reopenProductMarkets?.(T), this._syncSpotOrdersState(), this._syncFuturesOrdersState(), this.markDirty("simConfig", "markets", "futures", "spotOrders", "cash", "warehouse");
      let A = _ ? `\u9884\u8BBE ${_}` : r?.productId ? `${oe(String(r.productId))} ${r.closed ? "\u5DF2\u505C\u5E02" : "\u5DF2\u6062\u590D\u4EA4\u6613"}` : `\u505C\u5E02 ${I.length} / \u6062\u590D ${T.length}`;
      return this.addLog(`\u7BA1\u7406\u5458\u66F4\u65B0\u5E02\u573A\u4EA4\u6613\u5F00\u5173\uFF08${A}\uFF09\uFF0C\u5F53\u524D\u505C\u5E02 ${R.length}/${i.length} \u79CD\u5546\u54C1`), this.notify(`\u5DF2\u66F4\u65B0\u5E02\u573A\u4EA4\u6613\u5F00\u5173\uFF08\u5F53\u524D\u505C\u5E02 ${R.length} \u79CD\uFF09`, "success", "click"), { ok: true, data: { closedProducts: R, newlyClosed: I, reopened: T } };
    }
    if (n === "update_player") {
      let i = r?.patch || r || {};
      if (i.cash !== void 0 && i.cash !== "" && Number.isFinite(Number(i.cash)) && (this.state.cash = Math.max(0, Math.min(1e12, U(Number(i.cash))))), i.playerCanPlant !== void 0 && (this.state.playerCanPlant = !!i.playerCanPlant), i.unlockedPlots !== void 0 && Number.isFinite(Number(i.unlockedPlots))) {
        let c = ge(Math.floor(Number(i.unlockedPlots)), 1, Ae);
        for (let h = 0; h < this.state.plots.length; h++) {
          let p = h < c;
          this.state.plots[h].unlocked !== p && (this.state.plots[h].unlocked = p, this.dirtyPlots.add(h));
        }
      }
      if (i.clearPlots) for (let c = 0; c < this.state.plots.length; c++) this.state.plots[c].crop && (this.state.plots[c].crop = null, this.dirtyPlots.add(c));
      if (i.clearInventory && (this.state.warehouse.items = []), i.inventorySet && typeof i.inventorySet == "object") for (let [c, h] of Object.entries(i.inventorySet)) {
        let p = Math.floor(Number(h));
        if (!Number.isFinite(p) || p < 0) continue;
        let M = this.state.warehouse.items || [], _ = M.findIndex((R) => R.cropId === c);
        p === 0 ? this.state.warehouse.items = M.filter((R) => R.cropId !== c) : _ >= 0 ? (M[_].quantity = p, this.state.warehouse.items = [M[_], ...M.filter((R, T) => T !== _ && R.cropId !== c)]) : M.push({ id: `adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, cropId: c, quantity: p, qualityScore: 85, qualityGrade: "\u6807\u51C6", storedDay: this.state.time.totalDaysPassed, reservedForContract: 0 });
      }
      return this.markDirty("cash", "warehouse", "finance", "simConfig"), this.notify("\u5DF2\u66F4\u65B0\u771F\u5B9E\u73A9\u5BB6\u8D26\u6237\u914D\u7F6E", "success", "coin"), { ok: true, data: { cash: this.state.cash, playerCanPlant: this.state.playerCanPlant } };
    }
    if (n === "update_agent") {
      if (!this.multiAgentMarket?.updateAgentAdmin) return { ok: false, error: "\u64AE\u5408\u5F15\u64CE\u672A\u5C31\u7EEA" };
      let i = String(r?.agentId || ""), c = this.multiAgentMarket.updateAgentAdmin(i, r?.patch || r || {});
      return c?.ok ? (this.markDirty("markets", "futures", "finance"), this.notify(`\u5DF2\u66F4\u65B0\u6A21\u62DF\u8D26\u6237 ${c.agent.name}`, "success", "click"), { ok: true, data: this._formatAdminAgentDetail(c.agent) }) : { ok: false, error: c?.error || "\u4FEE\u6539\u6A21\u62DF\u8D26\u6237\u5931\u8D25" };
    }
    if (n === "batch_update_agents") {
      if (!this.multiAgentMarket?.agents) return { ok: false, error: "\u64AE\u5408\u5F15\u64CE\u672A\u5C31\u7EEA" };
      let i = String(r?.role || "all"), c = r?.patch || {}, h = 0;
      for (let p of this.multiAgentMarket.agents) {
        if (i === "bankrupt" && p.status !== "BANKRUPT" || i !== "all" && i !== "bankrupt" && p.type !== i) continue;
        this.multiAgentMarket.updateAgentAdmin(p.agentId, c)?.ok && h++;
      }
      return this.markDirty("markets", "futures", "finance"), this.notify(`\u5DF2\u6279\u91CF\u66F4\u65B0 ${h} \u4E2A\u6A21\u62DF\u8D26\u6237`, "success", "click"), { ok: true, data: { updated: h } };
    }
    if (n === "reset_all_funds_500") {
      let i = 0;
      for (let h of Array.from(this.players.keys())) this.withPlayer(h, () => {
        this.state.cash = 500, this.markDirty("cash", "finance"), i++;
      });
      let c = 0;
      for (let h of this.multiAgentMarket?.agents || []) h.cash = 500, h.initialCapital = 500, h.frozenCash = 0, h.lastAction = "\u5168\u670D\u91CD\u7F6E\u8D44\u91D1 \xA5500", c++;
      return this.multiAgentMarket?._rebuildIndexes?.(), this.markDirty("cash", "finance", "markets", "futures"), this.notify(`\u5DF2\u5C06\u5168\u670D ${i} \u540D\u771F\u5B9E\u73A9\u5BB6\u4E0E ${c} \u4E2A\u6A21\u62DF\u73A9\u5BB6\u8D44\u91D1\u91CD\u7F6E\u4E3A \xA5500`, "warn", "coin"), { ok: true, data: { cash: 500, playersReset: i, agentsReset: c } };
    }
    if (n === "cash") this.state.cash += 1e5, this.state.finance.totalRevenue += 1e5, this.markDirty("cash", "finance"), this.notify("\u5DF2\u6CE8\u5165\u6D4B\u8BD5\u8D44\u91D1 +\xA5100,000", "success", "coin");
    else if (n === "items") {
      for (let i of Te.tools) this.addWarehouseItem(i.id, 50, 80, "\u6807\u51C6", true);
      for (let i of Te.seeds) this.addWarehouseItem(i.id, 50, 80, "\u6807\u51C6", true);
      this.markDirty("warehouse"), this.notify("\u5DF2\u8865\u5145\u5168\u5957\u519C\u8D44\u4E0E\u826F\u79CD\u5404 +50", "success", "coin");
    } else if (n === "mature") {
      let i = 0;
      for (let c of this.state.plots) c.crop && c.crop.stage !== "mature" && (c.crop.growth = 100, c.crop.stage = "mature", this.dirtyPlots.add(c.id), i++);
      this.notify(`\u5DF2\u50AC\u719F ${i} \u5757\u4F5C\u7269`, "success", "harvest");
    } else if (n === "spoil") {
      for (let i of this.state.plots) i.unlocked && (i.soilWater = 5, i.weeds = 85, i.pests = 80, this.dirtyPlots.add(i.id));
      this.notify("\u5DF2\u89E6\u53D1\u5168\u7530\u5E72\u65F1\u866B\u8349\u707E\u96BE\u6D4B\u8BD5", "warn", "error");
    }
    return { ok: true };
  }
  _formatAdminAgentDetail(t) {
    let n = /* @__PURE__ */ __name((c, h) => this.multiAgentMarket?._getSpotRefPrice?.(c, h) ?? this.state.markets[h]?.currentPrices?.[c] ?? this.getRawMarketPrice(c), "n"), r = /* @__PURE__ */ __name((c) => Number(this.multiAgentMarket?.futBooks?.[c]?.lastTradePrice ?? this.state.futures.quotes[c]?.price) || this.getRawMarketPrice(c), "r"), i = Array.isArray(t.plots) ? t.plots : [];
    return { agentId: t.agentId, name: t.name, type: t.type, typeLabel: this.multiAgentMarket?.getParticipantRoleLabel?.(t.agentId) || t.type, homeMarket: t.homeMarket, status: t.status, cash: U(t.cash), frozenCash: U(t.frozenCash || 0), initialCapital: U(t.initialCapital ?? 500), equity: U(t.computeEquity ? t.computeEquity(n, r) : t.cash), loanBalance: U(t.loanBalance || 0), canPlant: !!t.canPlant, farmPlots: Number(t.farmPlots || i.length || 0), plantedPlots: i.filter((c) => !!c.crop).length, specialtyCrops: [...t.specialtyCrops || []], seedPurchases: t.seedPurchases || 0, seedsHarvested: t.seedsHarvested || 0, cropsDied: t.cropsDied || 0, harvestedTotal: t.harvestedTotal || 0, riskAppetite: t.riskAppetite, leverageRange: [...t.leverageRange || [0.1, 0.2]], reactionMs: t.reactionMs, specSubtype: t.specSubtype, sentiment: t.sentiment || 0, inventory: { ...t.inventory || {} }, frozenInventory: { ...t.frozenInventory || {} }, futPositions: JSON.parse(JSON.stringify(t.futPositions || {})), liquidationCount: t.liquidationCount || 0, deliveryCount: t.deliveryCount || 0, defaultCount: t.defaultCount || 0, lastAction: t.lastAction || "" };
  }
  calculateTotalNetWorth() {
    let t = 0;
    for (let r of this.state.spotLimitOrders || []) r.side === "buy" && (t += Number(r.frozenCash) || 0);
    let n = this.state.markets?.local?.currentPrices || {};
    for (let r of this.state.warehouse.items || []) t += r.quantity * (n[r.cropId] || this.getRawMarketPrice(r.cropId));
    if (this.state.futures.marginMode === "cross") {
      let r = this.getCrossFuturesAccountMetrics();
      t += Math.max(0, r.crossEquity);
    } else {
      t += Number(this.state.cash) || 0;
      for (let r of this.state.futures.openOrders || []) t += Number(r.frozenMargin) || 0;
      for (let r of this.state.futures.positions || []) {
        let i = Number(this.multiAgentMarket?.futBooks?.[r.productId]?.lastTradePrice ?? this.state.futures.quotes[r.productId]?.price) || r.entryPrice, c = r.side === "long" ? (i - r.entryPrice) * r.contracts : (r.entryPrice - i) * r.contracts;
        t += Math.max(0, r.margin + c);
      }
    }
    return U(t);
  }
  getEcoSummary() {
    if (!this.multiAgentMarket) return { active: 0, bankrupt: 0, liquidations: 0, deliveries: 0, totalCash: 0 };
    let t = this.multiAgentMarket.getMarketEcologySnapshot?.() || {}, n = this.multiAgentMarket.agents || [], r = 0, i = 0, c = 0, h = 0, p = 0;
    for (let M of n) M.status === "ACTIVE" ? r++ : i++, c += M.liquidationCount || 0, h += M.deliveryCount || 0, p += M.cash || 0;
    return { active: t.activeCount ?? r, bankrupt: t.bankruptCount ?? i, liquidations: t.totalLiquidations ?? c, deliveries: t.totalDeliveries ?? h, totalCash: U(t.totalCash ?? p), macro: this.multiAgentMarket.getMacroSnapshot?.(this.currentFutureProductId || "wheat") };
  }
  getMarketEcologyPage(t) {
    if (!this.multiAgentMarket) return { summary: this.getEcoSummary(), total: 0, page: 0, pageSize: 24, items: [], feed: [] };
    let n = t.filter || "all", r = (t.search || "").trim().toLowerCase(), i = t.sort || "equity", c = Math.min(48, Math.max(12, Number(t.pageSize) || 24)), h = Math.max(0, Number(t.page) || 0), p = /* @__PURE__ */ __name((I, A) => this.multiAgentMarket._getSpotRefPrice?.(I, A) ?? this.state.markets[A]?.currentPrices?.[I] ?? this.getRawMarketPrice(I), "p"), M = /* @__PURE__ */ __name((I) => Number(this.multiAgentMarket?.futBooks?.[I]?.lastTradePrice ?? this.state.futures.quotes[I]?.price) || this.getRawMarketPrice(I), "M"), _ = (this.multiAgentMarket.agents || []).map((I) => {
      let A = U(I.computeEquity ? I.computeEquity(p, M) : I.cash), x = this.multiAgentMarket?.getParticipantRoleLabel?.(I.agentId) || I.type;
      return { agentId: I.agentId, name: I.name, type: I.type, typeLabel: x, homeMarket: I.homeMarket, status: I.status, cash: U(I.cash), frozenCash: U(I.frozenCash || 0), equity: A, pnl: U(A - (I.initialCapital || A)), liquidationCount: I.liquidationCount || 0, deliveryCount: I.deliveryCount || 0, defaultCount: I.defaultCount || 0, lastAction: I.lastAction || "" };
    });
    n === "bankrupt" ? _ = _.filter((I) => I.status === "BANKRUPT") : n !== "all" && (_ = _.filter((I) => I.type === n)), r && (_ = _.filter((I) => I.name.toLowerCase().includes(r) || I.type.toLowerCase().includes(r) || String(I.typeLabel || "").toLowerCase().includes(r) || I.homeMarket.toLowerCase().includes(r))), _.sort((I, A) => i === "pnl" ? A.pnl - I.pnl : i === "liq" ? A.liquidationCount - I.liquidationCount : i === "delivery" ? A.deliveryCount - I.deliveryCount : A.equity - I.equity);
    let R = _.length, T = (this.multiAgentMarket.liquidationFeed || []).slice(0, 20);
    return { summary: this.getEcoSummary(), total: R, page: h, pageSize: c, items: _.slice(h * c, (h + 1) * c), feed: T };
  }
  _enrichBook(t, n) {
    let r = /* @__PURE__ */ __name((i) => ({ tradeId: i.tradeId, price: i.price, qty: i.qty, side: i.side, ts: i.ts, makerName: this.multiAgentMarket?.getParticipantName?.(i.makerOwnerId) || i.makerName, takerName: this.multiAgentMarket?.getParticipantName?.(i.takerOwnerId) || i.takerName, makerRole: i.makerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(i.makerOwnerId) || "", takerRole: i.takerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(i.takerOwnerId) || "", buyAgent: i.buyAgent || (i.side === "buy" ? i.takerOwnerId : i.makerOwnerId), sellAgent: i.sellAgent || (i.side === "sell" ? i.takerOwnerId : i.makerOwnerId), matchType: i.matchType || "CLOB", positionActionTag: i.positionActionTag }), "r");
    return { ...t, key: n, trades: (t.trades || []).slice(0, 8).map(r) };
  }
  _loadKlineSlice(t, n, r, i, c, h, p = 500) {
    if (!h) return { bars: (n ? c === "day" ? this.worldFutures.quotes[i]?.history || [] : this.multiAgentMarket?.getFutTickKlines(i, c) || [] : c === "day" ? this.worldState.markets[r]?.klineHistory?.[i] || [] : this.multiAgentMarket?.getTickKlines(r, i, c) || []).slice(-4) };
    if (this.klineQueryProvider) {
      let I = this.klineQueryProvider(t, c, { limit: p });
      return { bars: I.klines, meta: { totalCount: I.totalCount, hasMore: I.hasMore, oldestBucket: I.oldestBucket } };
    }
    let M = n ? c === "day" ? this.worldFutures.quotes[i]?.history || [] : this.multiAgentMarket?.getFutTickKlines(i, c) || [] : c === "day" ? this.worldState.markets[r]?.klineHistory?.[i] || [] : this.multiAgentMarket?.getTickKlines(r, i, c) || [], _ = M.slice(-p), R = _[0], T = R ? Number(c === "day" ? R.day : R.ts) : null;
    return { bars: _, meta: { totalCount: M.length, hasMore: M.length > _.length, oldestBucket: Number.isFinite(T) ? T : null } };
  }
  buildSubscribedMarketData(t, n = false) {
    if (!this.multiAgentMarket || !t.terminalOpen) return;
    let r = {}, i = this._activePlayerId, c = ge(Number(t.spotLevels) || 50, 1, 500), h = ge(Number(t.futLevels) || 50, 1, 500);
    if (this.activeSpotLevels = c, this.activeFutLevels = h, this.multiAgentMarket.activeSpotLevels = c, this.multiAgentMarket.activeFutLevels = h, t.activeTab === "tab-market") {
      let p = this.multiAgentMarket.spotBooks[`${t.spotMarketId}|${t.spotProductId}`];
      c > 50 && p && (p.countDistinctLevels?.("buy", c) < c || p.countDistinctLevels?.("sell", c) < Math.min(c, 50)) && this.multiAgentMarket.ensureBookDepth?.(t.spotMarketId, t.spotProductId, c);
      let M = this.multiAgentMarket.getOrderBookSnapshot(t.spotMarketId, t.spotProductId, c, i);
      r.spotBook = this._enrichBook(M, `${t.spotMarketId}|${t.spotProductId}`);
      let _ = this._loadKlineSlice(`SPOT|${t.spotMarketId}|${t.spotProductId}`, false, t.spotMarketId, t.spotProductId, t.spotKlineInterval, n, 500);
      r.spotKlines = _.bars, r.spotKlinesFull = n, _.meta && (r.spotKlinesMeta = _.meta);
      let R = {};
      for (let T of ye) {
        let I = this.multiAgentMarket.spotBooks[`${T.id}|${t.spotProductId}`];
        R[T.id] = { bid: I?.bestBid() ?? null, ask: I?.bestAsk() ?? null, last: I?.lastTradePrice ?? null };
      }
      r.spotArb = R;
    } else if (t.activeTab === "tab-futures") {
      let p = this.multiAgentMarket.futBooks[t.futProductId];
      h > 50 && p && (p.countDistinctLevels?.("buy", h) < h || p.countDistinctLevels?.("sell", h) < h) && this.multiAgentMarket.ensureFutBookDepth?.(t.futProductId, h);
      let M = this.multiAgentMarket.getFuturesBookSnapshot(t.futProductId, h, i);
      r.futBook = this._enrichBook(M, `FUT|${t.futProductId}`);
      let _ = this._loadKlineSlice(`FUT|${t.futProductId}`, true, "local", t.futProductId, t.futKlineInterval, n, 500);
      r.futKlines = _.bars, r.futKlinesFull = n, _.meta && (r.futKlinesMeta = _.meta);
      let R = {};
      for (let T of ye) {
        let I = this.multiAgentMarket.spotBooks[`${T.id}|${t.futProductId}`];
        R[T.id] = { bid: I?.bestBid() ?? null, ask: I?.bestAsk() ?? null, last: I?.lastTradePrice ?? null };
      }
      r.spotArb = R;
    }
    return Object.keys(r).length ? r : void 0;
  }
  buildCompactTicker(t) {
    if (!this.multiAgentMarket) return;
    let n = {}, r = {};
    for (let p of ye) {
      let M = this.multiAgentMarket.spotBooks[`${p.id}|${t.spotProductId}`];
      n[p.id] = M?.lastTradePrice ?? this.state.markets[p.id]?.currentPrices?.[t.spotProductId] ?? 0, r[p.id] = { b: M?.bestBid() ?? null, a: M?.bestAsk() ?? null, v: M?.dayVolume ?? 0 };
    }
    let i = this.state.futures.quotes[t.futProductId] || {}, h = this.multiAgentMarket.futBooks[t.futProductId]?.lastTradePrice ?? i.price ?? null;
    return { spotPrices: n, spotBest: r, futLast: h, futMark: h, futIndex: null, futOi: i.openInterest ?? 0, futBasis: 0, regionEvent: this.multiAgentMarket.getRegionEvent(t.spotMarketId) || null };
  }
  buildClientSnapshotState() {
    let t = {};
    for (let r of ye) t[r.id] = { ...this.state.markets[r.id]?.currentPrices || {} };
    let n = {};
    for (let [r, i] of Object.entries(this.worldFutures.quotes || {})) n[r] = { id: i.id, productId: i.productId, price: i.price, previousPrice: i.previousPrice, markPrice: i.price, indexPrice: null, openInterest: i.openInterest, volume: i.volume, basis: 0, deliveryDay: i.deliveryDay, daysLeft: i.daysLeft, openFrozen: i.openFrozen, preDeliveryStrict: i.preDeliveryStrict };
    return { time: this.state.time, timeSpeedMultiplier: this.timeSpeedMultiplier, cash: U(this.state.cash), netWorth: this.calculateTotalNetWorth(), weather: this.state.weather, weatherForecast: this.state.weatherForecast, plots: this.state.plots, warehouse: this.state.warehouse, marketPrices: t, macroEvent: this.state.markets.local?.macroEvent || null, spotLimitOrders: this.state.spotLimitOrders, spotStopOrders: this.state.spotStopOrders, spotFills: this.state.spotFills.slice(0, 30), futures: { quotes: n, positions: this.state.futures.positions, openOrders: this.state.futures.openOrders, stopOrders: this.state.futures.stopOrders, fills: this.state.futures.fills.slice(0, 30), insuranceFund: this.state.futures.insuranceFund, marginMode: this.state.futures.marginMode === "cross" ? "cross" : "isolated" }, orders: this.state.orders, workshop: this.state.workshop, upgrades: this.state.upgrades, workerUpgrades: this.state.workerUpgrades, finance: this.state.finance, playerCanPlant: this.state.playerCanPlant !== false, simConfig: { ...Ee, ...this.state.simConfig || {}, futuresDeliveryCycleDays: Fe }, logs: this.state.logs.slice(0, 40), news: this.state.news.slice(0, 40), progression: this.state.progression };
  }
  harvestDelta(t, n = Date.now(), r = false) {
    let i = {};
    if (this.dirtySlices.has("time") && (i.time = this.state.time, i.timeSpeedMultiplier = this.timeSpeedMultiplier), this.dirtySlices.has("cash") && (i.cash = U(this.state.cash), i.netWorth = this.calculateTotalNetWorth()), this.dirtySlices.has("weather") && (i.weather = this.state.weather, i.weatherForecast = this.state.weatherForecast), this.dirtySlices.has("warehouse") && (i.warehouse = this.state.warehouse), this.dirtySlices.has("orders") && (i.orders = this.state.orders), this.dirtySlices.has("workshop") && (i.workshop = this.state.workshop), this.dirtySlices.has("upgrades") && (i.upgrades = this.state.upgrades), this.dirtySlices.has("workerUpgrades") && (i.workerUpgrades = this.state.workerUpgrades), this.dirtySlices.has("finance") && (i.finance = this.state.finance), (this.dirtySlices.has("simConfig") || this.dirtySlices.has("finance")) && (i.playerCanPlant = this.state.playerCanPlant !== false, i.simConfig = { ...Ee, ...this.state.simConfig || {}, futuresDeliveryCycleDays: Fe }), this.dirtySlices.has("logs") && (i.logs = this.state.logs.slice(0, 40)), this.dirtySlices.has("news") && (i.news = this.state.news.slice(0, 40)), this.dirtySlices.has("progression") && (i.progression = this.state.progression), this.dirtySlices.has("spotOrders") && (i.spotLimitOrders = this.state.spotLimitOrders, i.spotStopOrders = this.state.spotStopOrders), this.dirtySlices.has("spotFills") && (i.spotFills = this.state.spotFills.slice(0, 30)), this.dirtySlices.has("futures") || this.dirtySlices.has("markets")) {
      let ee = {};
      this.dirtySlices.has("futures") && (ee.positions = this.state.futures.positions, ee.openOrders = this.state.futures.openOrders, ee.stopOrders = this.state.futures.stopOrders, ee.fills = this.state.futures.fills.slice(0, 30), ee.insuranceFund = this.state.futures.insuranceFund, ee.marginMode = this.state.futures.marginMode === "cross" ? "cross" : "isolated");
      let se = {};
      for (let [V, te] of Object.entries(this.worldFutures.quotes || {})) se[V] = { id: te.id, productId: te.productId, price: te.price, previousPrice: te.previousPrice, markPrice: te.price, indexPrice: null, openInterest: te.openInterest, volume: te.volume, basis: 0, deliveryDay: te.deliveryDay, daysLeft: te.daysLeft, openFrozen: te.openFrozen, preDeliveryStrict: te.preDeliveryStrict };
      ee.quotes = se, i.futures = ee;
    }
    if (this.dirtySlices.has("markets")) {
      let ee = {};
      for (let se of ye) ee[se.id] = { ...this.state.markets[se.id]?.currentPrices || {} };
      i.marketPrices = ee, i.macroEvent = this.state.markets.local?.macroEvent || null;
    }
    let c = [];
    for (let ee of this.dirtyPlots) this.state.plots[ee] && c.push(this.state.plots[ee]);
    let h = [];
    for (let ee of this.dirtyWorkers) {
      let se = this.workers.find((V) => V.key === ee);
      se && h.push(se);
    }
    let p = t.terminalOpen && (t.activeTab === "tab-market" || t.activeTab === "tab-futures") ? this.buildSubscribedMarketData(t, false) : void 0, M = r || t.terminalOpen ? this.buildCompactTicker(t) : void 0, _ = this.pendingNotices.length ? [...this.pendingNotices] : void 0;
    if (!(Object.keys(i).length > 0 || c.length > 0 || h.length > 0 || !!p || !!M || !!_)) return null;
    this.rev += 1;
    let T = this._lastSyncFlushAt ? n - this._lastSyncFlushAt : 1e3;
    this._lastSyncFlushAt = n, this.dirtySlices.clear(), this.dirtyPlots.clear(), this.dirtyWorkers.clear(), this.pendingNotices.length = 0, this.bookDirtyKeys.clear();
    let I = t.terminalOpen || r ? this.getEcoSummary() : void 0, A = { type: "delta", rev: this.rev, patches: i, plotPatches: c.length ? c : void 0, workerPatches: h.length ? h : void 0, ticker: M, subscribed: p, notices: _, ecoSummary: I }, x = JSON.stringify(A).length, G = 24e4, ie = Math.max(0, Math.min(99.9, +((1 - x / G) * 100).toFixed(1)));
    return { ...A, telemetry: { rev: this.rev, serverTimeMs: n, savedEstPct: ie, deltaBytes: x, fullBytesEst: G, ecoActiveCount: I?.active ?? 240, lastIntervalMs: T, totalPlayers: this.players.size } };
  }
  executeAction(t, n = {}) {
    switch (t) {
      case "plant":
        return this.plantCropInternal(Number(n.plotId), String(n.cropId));
      case "water":
        return this.waterPlot(Number(n.plotId));
      case "fertilize":
        return this.fertilizePlot(Number(n.plotId));
      case "weed":
        return this.weedPlot(Number(n.plotId));
      case "pest":
        return this.pestControlPlot(Number(n.plotId));
      case "harvest":
        return this.harvestPlot(Number(n.plotId));
      case "batch_action":
        return this.batchPageAction(Number(n.page || 0), n.op);
      case "batch_plant":
        return this.batchPlantPage(Number(n.page || 0), String(n.cropId));
      case "speed_toggle": {
        if (String(n?.password || "") !== De) return { ok: false, error: "\u5168\u7403\u540C\u670D\u6A21\u5F0F\u4E0B\u4EC5\u7BA1\u7406\u5458\u53EF\u8C03\u6574\u4E16\u754C\u65F6\u95F4\u6D41\u901F" };
        let r = [1, 2, 4, 0], i = r.indexOf(this.timeSpeedMultiplier), c = n.speed !== void 0 ? Number(n.speed) : r[(i + 1) % r.length];
        return this.timeSpeedMultiplier = [0, 1, 2, 4].includes(c) ? c : 1, this.worldStorageDirty = true, this.markDirty("time"), this.notify(`\u65F6\u95F4\u6D41\u901F\uFF1A${this.timeSpeedMultiplier === 0 ? "\u6682\u505C" : this.timeSpeedMultiplier + "x"}`, "info", "click"), { ok: true, data: { speed: this.timeSpeedMultiplier } };
      }
      case "next_day":
        return String(n?.password || "") !== De ? { ok: false, error: "\u4EC5\u7BA1\u7406\u5458\u53EF\u6267\u884C\u8DF3\u5230\u4E0B\u4E00\u5929\u64CD\u4F5C" } : (this.progressNewDay(), { ok: true, data: { totalDaysPassed: this.worldState.time.totalDaysPassed } });
      case "spot_order":
        return this.submitSpotOrder(n);
      case "spot_cancel":
        return this.cancelSpotOrder(String(n.orderId), !!n.isStop);
      case "spot_cancel_all":
        return this.cancelAllSpotOrders();
      case "fut_order":
        return this.submitFuturesOrder(n);
      case "fut_cancel":
        return this.cancelFuturesOrder(String(n.orderId), !!n.isStop);
      case "fut_cancel_all":
        return this.cancelAllFuturesOrders();
      case "fut_close_all":
        return this.closeAllFuturesPositions();
      case "fut_set_margin_mode":
        return this.setFuturesMarginMode(String(n.mode || "isolated"));
      case "deliver_order":
        return this.deliverOrder(String(n.orderId));
      case "process_start":
        return this.startProcessing(String(n.recipeId), Number(n.batchCount || 1));
      case "buy_upgrade":
        return this.buyUpgrade(String(n.upgradeId));
      case "upgrade_worker":
        return this.upgradeWorker(String(n.workerKey));
      case "config_worker":
        return this.configureWorker(String(n.workerKey), n.assignedCrop, n.assignedRows);
      case "admin":
        return this.adminAction(String(n.password || ""), String(n.op || ""), n);
      case "reset_game": {
        if ((this.state.futures.positions || []).some((h) => h && h.contracts > 0)) return { ok: false, error: "\u8BF7\u5148\u5E73\u6389\u5168\u90E8\u671F\u8D27\u6301\u4ED3\u540E\u518D\u91CD\u7F6E\u4E2A\u4EBA\u8D26\u6237\uFF08\u4EE5\u4FDD\u8BC1\u5168\u670D\u6301\u4ED3\u5B88\u6052\uFF09" };
        this.cancelAllSpotOrders(), this.cancelAllFuturesOrders();
        let r = this._activePlayerId, i = this.players.get(r), c = this._makePlayerFromState(r, i?.username || "", this.getInitialPlayerDefaults());
        return c.rev = (i?.rev || 1) + 1, this.players.set(r, c), this._bindPlayer(c), this.generateDailyOrders(), this.rebuildWorkers(), this._syncSpotOrdersState(), this._syncFuturesOrdersState(), this.notify("\u4E2A\u4EBA\u519C\u573A\u4E0E\u8D26\u6237\u5DF2\u91CD\u7F6E\u4E3A\u521D\u59CB \xA5500\uFF08\u5168\u670D\u884C\u60C5\u4E0D\u53D7\u5F71\u54CD\uFF09", "warn", "click"), this.markDirty("cash", "plots", "warehouse", "spotOrders", "spotFills", "futures", "orders", "workshop", "upgrades", "workerUpgrades", "finance", "logs", "progression"), { ok: true, data: { fullReset: true } };
      }
      case "import_save": {
        if (String(n?.password || "") !== De) return { ok: false, error: "\u5168\u7403\u540C\u670D\u6A21\u5F0F\u4E0B\u4EC5\u7BA1\u7406\u5458\u53EF\u5BFC\u5165\u5B58\u6863" };
        if (!n.state || typeof n.state != "object") return { ok: false, error: "\u65E0\u6548\u5B58\u6863 JSON" };
        let r = this.migrateState(n.state), i = this._activePlayerId, c = this.players.get(i), h = this._makePlayerFromState(i, c?.username || "", r);
        return h.rev = (c?.rev || 1) + 1, this.players.set(i, h), this._bindPlayer(h), this.ensureProgression(), this.rebuildWorkers(), this._syncSpotOrdersState(), this._syncFuturesOrdersState(), this.notify("\u7BA1\u7406\u5458\u5DF2\u4ECE JSON \u5907\u4EFD\u6062\u590D\u5F53\u524D\u73A9\u5BB6\u8D26\u6237", "success", "harvest"), this.markDirty("cash", "plots", "warehouse", "spotOrders", "spotFills", "futures", "orders", "workshop", "upgrades", "workerUpgrades", "finance", "logs", "progression"), { ok: true, data: { fullReset: true } };
      }
      default:
        return { ok: false, error: `\u672A\u77E5\u64CD\u4F5C: ${t}` };
    }
  }
  executeQuery(t, n = {}) {
    switch (t) {
      case "ecology":
        return { ok: true, data: this.getMarketEcologyPage(n) };
      case "factors": {
        let r = String(n.productId || "wheat"), i = this.state.marketFactors[r] || {}, c = Object.entries(i).sort((h, p) => Math.abs(Number(p[1])) - Math.abs(Number(h[1]))).slice(0, 6).map(([h, p]) => ({ name: h, val: Number(p) }));
        return { ok: true, data: { productId: r, factors: c } };
      }
      case "logs_news":
        return { ok: true, data: { logs: this.state.logs, news: this.state.news } };
      case "export_save":
        return { ok: true, data: this.exportPlayerState(this._activePlayerId) };
      case "kline_history": {
        let r = !!n.isFutures, i = String(n.productId || "wheat"), c = String(n.interval || "1s"), h = String(n.marketId || "local"), p = r ? `FUT|${i}` : `SPOT|${h}|${i}`, M = n.beforeBucket != null && Number.isFinite(Number(n.beforeBucket)) ? Number(n.beforeBucket) : void 0, _ = !!n.all, R = _ ? 5e4 : ge(Number(n.limit) || 1e3, 50, 5e3);
        if (this.klineQueryProvider) {
          let ee = this.klineQueryProvider(p, c, { beforeBucket: M, limit: R, all: _ });
          return { ok: true, data: { klines: ee.klines, full: !M, totalCount: ee.totalCount, hasMore: ee.hasMore, oldestBucket: ee.oldestBucket } };
        }
        let T = [];
        r ? T = c === "day" ? this.worldFutures.quotes[i]?.history || [] : this.multiAgentMarket?.getFutTickKlines(i, c) || [] : T = c === "day" ? this.worldState.markets[h]?.klineHistory?.[i] || [] : this.multiAgentMarket?.getTickKlines(h, i, c) || [];
        let I = T.length, A = M != null ? T.filter((ee) => Number(c === "day" ? ee.day : ee.ts) < M) : T, x = _ ? A : A.slice(-R), G = x[0], ie = G ? Number(c === "day" ? G.day : G.ts) : null;
        return { ok: true, data: { klines: x, full: !M, totalCount: I, hasMore: A.length > x.length, oldestBucket: Number.isFinite(ie) ? ie : null } };
      }
      case "book_snapshot": {
        let r = ge(Number(n.levels) || 50, 1, 500), i = this._activePlayerId;
        if (n.isFutures) {
          let M = String(n.productId || "wheat");
          this.multiAgentMarket?.ensureFutBookDepth?.(M, r);
          let _ = this.multiAgentMarket?.getFuturesBookSnapshot(M, r, i);
          return { ok: true, data: _ ? this._enrichBook(_, `FUT|${M}`) : null };
        }
        let c = String(n.marketId || "local"), h = String(n.productId || "wheat");
        this.multiAgentMarket?.ensureBookDepth?.(c, h, r);
        let p = this.multiAgentMarket?.getOrderBookSnapshot(c, h, r, i);
        return { ok: true, data: p ? this._enrichBook(p, `${c}|${h}`) : null };
      }
      case "admin_get_config": {
        if (String(n.password || "") !== De) return { ok: false, error: "\u7BA1\u7406\u5BC6\u7801\u9519\u8BEF" };
        let r = (this.state.plots || []).filter((i) => i.unlocked).length;
        return { ok: true, data: { simConfig: { ...Ee, ...this.state.simConfig || {}, futuresDeliveryCycleDays: Fe }, player: { cash: U(this.state.cash), playerCanPlant: this.state.playerCanPlant !== false, unlockedPlots: r, warehouseItems: this.state.warehouse.items || [] }, totalAgents: this.multiAgentMarket?.agents?.length || 0 } };
      }
      case "admin_list_agents": {
        if (String(n.password || "") !== De) return { ok: false, error: "\u7BA1\u7406\u5BC6\u7801\u9519\u8BEF" };
        if (!this.multiAgentMarket?.agents) return { ok: true, data: { total: 0, page: 0, pageSize: 20, items: [] } };
        let r = String(n.role || n.filter || "all"), i = String(n.search || "").trim().toLowerCase(), c = ge(Number(n.pageSize) || 20, 5, 100), h = Math.max(0, Math.floor(Number(n.page) || 0)), p = /* @__PURE__ */ __name((T, I) => this.multiAgentMarket._getSpotRefPrice?.(T, I) ?? this.state.markets[I]?.currentPrices?.[T] ?? this.getRawMarketPrice(T), "p"), M = /* @__PURE__ */ __name((T) => Number(this.multiAgentMarket?.futBooks?.[T]?.lastTradePrice ?? this.state.futures.quotes[T]?.price) || this.getRawMarketPrice(T), "M"), _ = this.multiAgentMarket.agents.map((T) => {
          let I = Array.isArray(T.plots) ? T.plots : [], A = Object.entries(T.inventory || {}).filter(([, x]) => Number(x) > 0);
          return { agentId: T.agentId, name: T.name, type: T.type, typeLabel: this.multiAgentMarket.getParticipantRoleLabel?.(T.agentId) || T.type, homeMarket: T.homeMarket, status: T.status, cash: U(T.cash), initialCapital: U(T.initialCapital ?? 500), equity: U(T.computeEquity ? T.computeEquity(p, M) : T.cash), loanBalance: U(T.loanBalance || 0), canPlant: !!T.canPlant, farmPlots: Number(T.farmPlots || I.length || 0), plantedPlots: I.filter((x) => !!x.crop).length, invCount: A.length, invQtyTotal: A.reduce((x, [, G]) => x + Number(G || 0), 0), futPosCount: Object.keys(T.futPositions || {}).length, riskAppetite: T.riskAppetite, lastAction: T.lastAction || "" };
        });
        return r === "bankrupt" ? _ = _.filter((T) => T.status === "BANKRUPT") : r !== "all" && (_ = _.filter((T) => T.type === r)), i && (_ = _.filter((T) => T.name.toLowerCase().includes(i) || T.agentId.toLowerCase().includes(i) || String(T.typeLabel || "").toLowerCase().includes(i) || T.homeMarket.toLowerCase().includes(i))), { ok: true, data: { total: _.length, page: h, pageSize: c, items: _.slice(h * c, h * c + c) } };
      }
      case "admin_get_agent": {
        if (String(n.password || "") !== De) return { ok: false, error: "\u7BA1\u7406\u5BC6\u7801\u9519\u8BEF" };
        let r = this.multiAgentMarket?.agentMap?.get(String(n.agentId || ""));
        return r ? { ok: true, data: this._formatAdminAgentDetail(r) } : { ok: false, error: "\u672A\u627E\u5230\u6307\u5B9A\u6A21\u62DF\u8D26\u6237" };
      }
      default:
        return { ok: false, error: `\u672A\u77E5\u67E5\u8BE2: ${t}` };
    }
  }
};
var Ze = 3;
var Ke = "global-world-v1";
var Qe = 5e3;
var kt = 3e4;
var Rt = 12e3;
var Xt = 15e3;
var Mt = { terminalOpen: true, spotMarketId: "local", spotProductId: "wheat", spotLevels: 50, spotKlineInterval: "1s", futProductId: "wheat", futLevels: 50, futKlineInterval: "1s", activeTab: "tab-farm" };
var bt = class extends Jt {
  static {
    __name(this, "bt");
  }
  core = null;
  sessions = /* @__PURE__ */ new Map();
  loopTimer = null;
  lastPersistAt = 0;
  lastTickerAt = 0;
  lastTimePushAt = 0;
  bgTicks = 0;
  lastTickWallMs = 0;
  alarmScheduled = false;
  constructor(t, n) {
    super(t, n), this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS farm_kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_users (
          username_lower TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          salt TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          iterations INTEGER NOT NULL,
          farm_id TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_sessions (
          token_hash TEXT PRIMARY KEY,
          username_lower TEXT NOT NULL,
          remember INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS world_players (
          player_id TEXT PRIMARY KEY,
          username TEXT NOT NULL DEFAULT '',
          state_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS kline_bars (
          series_key TEXT NOT NULL,
          interval TEXT NOT NULL,
          bucket_key INTEGER NOT NULL,
          open REAL NOT NULL,
          high REAL NOT NULL,
          low REAL NOT NULL,
          close REAL NOT NULL,
          volume REAL NOT NULL,
          day INTEGER,
          PRIMARY KEY (series_key, interval, bucket_key)
        );
        CREATE INDEX IF NOT EXISTS idx_kline_lookup
          ON kline_bars (series_key, interval, bucket_key DESC);
      `);
      for (let r of this.ctx.getWebSockets()) {
        let i = r.deserializeAttachment();
        i?.sessionId && this.sessions.set(r, { sessionId: i.sessionId, playerId: i.playerId || "PLAYER:default-farm", username: i.username || "", sub: { ...Mt, ...i.sub || {}, terminalOpen: i.sub?.terminalOpen !== false }, lastPushedAt: i.lastPushedAt || Date.now() });
      }
    }), this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  _isWorldRole() {
    let t = this.ctx.storage.sql.exec("SELECT v FROM farm_kv WHERE k = ?", "__do_role").toArray();
    return t.length > 0 && t[0].v === "world";
  }
  _markWorldRole() {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO farm_kv (k, v, updated_at) VALUES (?, ?, ?)", "__do_role", "world", Date.now());
  }
  _ensureAlarm(t) {
    let n = t ?? (this.sessions.size > 0 ? kt : Qe);
    this.alarmScheduled = true, this.ctx.storage.setAlarm(Date.now() + n).catch((r) => {
      this.alarmScheduled = false, console.error(JSON.stringify({ event: "alarm_schedule_error", error: String(r) }));
    });
  }
  _ensureCore() {
    if (this.core) return this.core;
    this._markWorldRole();
    let t = this._loadWorldFromSql();
    return this.core = new Xe(t?.worldState || null, { agentsState: t?.agentsState || null, playersState: t?.playersState || [] }), this.core.klineQueryProvider = (r, i, c) => this._queryKlineBars(r, i, c), t ? (this.bgTicks = t.bgTicks, this.lastTickWallMs = t.lastTickWallMs, this._hydrateTickKlines(this.core)) : (this.bgTicks = 0, this.lastTickWallMs = Date.now()), this._flushDirtyKlines(), this.core.checkOfflineProgress(Date.now()) > 0 || !t ? this._persistState(true) : this.lastPersistAt = Date.now(), this._ensureAlarm(), this.core;
  }
  _loadWorldFromSql() {
    let t = this.ctx.storage.sql.exec("SELECT k, v FROM farm_kv").toArray(), n = new Map(t.map((i) => [i.k, i.v])), r = n.get("world_meta");
    if (!r) return null;
    try {
      let i = JSON.parse(r);
      if (Number(i.resetEpoch || 0) < Ze) return this.ctx.storage.sql.exec("DELETE FROM farm_kv WHERE k != '__do_role'"), this.ctx.storage.sql.exec("DELETE FROM world_players"), this.ctx.storage.sql.exec("DELETE FROM kline_bars"), null;
      let c = { time: i.time, timeSpeedMultiplier: i.timeSpeedMultiplier, simConfig: i.simConfig, weather: i.weather, weatherForecast: i.weatherForecast, marketFactors: i.marketFactors || {} }, h = n.get("world_markets");
      h && (c.markets = JSON.parse(h));
      let p = n.get("world_futures");
      p && (c.futures = JSON.parse(p));
      let M = n.get("world_news");
      M && (c.news = JSON.parse(M));
      let _ = null, R = n.get("world_agents");
      if (R) try {
        _ = JSON.parse(R);
      } catch {
      }
      let T = this.ctx.storage.sql.exec("SELECT player_id, username, state_json FROM world_players").toArray(), I = [];
      for (let A of T) try {
        I.push({ playerId: A.player_id, username: A.username || "", state: JSON.parse(A.state_json) });
      } catch {
      }
      return { worldState: c, agentsState: _, playersState: I, bgTicks: Number(i.bgTicks) || 0, lastTickWallMs: Number(i.lastTickWallMs) || Date.now() };
    } catch (i) {
      return console.error(JSON.stringify({ event: "sql_load_error", error: String(i) })), null;
    }
  }
  _hydrateTickKlines(t) {
    try {
      let n = this.ctx.storage.sql.exec("SELECT DISTINCT series_key, interval FROM kline_bars WHERE interval IN ('1s', '5s', '10s')").toArray();
      if (!n.length) return;
      let r = {};
      for (let { series_key: i, interval: c } of n) {
        let h = this.ctx.storage.sql.exec("SELECT bucket_key, open, high, low, close, volume FROM kline_bars WHERE series_key = ? AND interval = ? ORDER BY bucket_key DESC LIMIT 240", i, c).toArray().reverse().map((p) => ({ open: Number(p.open), high: Number(p.high), low: Number(p.low), close: Number(p.close), volume: Number(p.volume), ts: Number(p.bucket_key) }));
        h.length && (r[i] || (r[i] = {}), r[i][c] = h);
      }
      t.multiAgentMarket?.importTickKlines?.(r);
    } catch (n) {
      console.error(JSON.stringify({ event: "kline_hydrate_error", error: String(n) }));
    }
  }
  _flushDirtyKlines() {
    if (!this.core || this.core.dirtyKlines.size === 0) return;
    let t = "INSERT OR REPLACE INTO kline_bars (series_key, interval, bucket_key, open, high, low, close, volume, day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
    for (let n of this.core.dirtyKlines.values()) {
      let r = n.bar, i = n.interval === "day" ? Number(r.day ?? n.bucketKey) : r.day != null ? Number(r.day) : null;
      this.ctx.storage.sql.exec(t, n.seriesKey, n.interval, n.bucketKey, Number(r.open) || 0, Number(r.high) || 0, Number(r.low) || 0, Number(r.close) || 0, Number(r.volume) || 0, i);
    }
    this.core.dirtyKlines.clear();
  }
  _queryKlineBars(t, n, r) {
    let i = this.ctx.storage.sql.exec("SELECT COUNT(*) AS cnt FROM kline_bars WHERE series_key = ? AND interval = ?", t, n).toArray(), c = Number(i[0]?.cnt) || 0, h = r.all ? Math.max(c + 1, 5e4) : Math.max(1, Math.min(5e3, Number(r.limit) || 500)), p = r.all ? h : h + 1, _ = r.beforeBucket != null && Number.isFinite(Number(r.beforeBucket)) ? this.ctx.storage.sql.exec("SELECT bucket_key, open, high, low, close, volume, day FROM kline_bars WHERE series_key = ? AND interval = ? AND bucket_key < ? ORDER BY bucket_key DESC LIMIT ?", t, n, Math.floor(Number(r.beforeBucket)), p).toArray() : this.ctx.storage.sql.exec("SELECT bucket_key, open, high, low, close, volume, day FROM kline_bars WHERE series_key = ? AND interval = ? ORDER BY bucket_key DESC LIMIT ?", t, n, p).toArray(), R = false, T = _;
    !r.all && _.length > h && (R = true, T = _.slice(0, h)), T.reverse();
    let I = T.map((G) => n === "day" ? { open: Number(G.open), high: Number(G.high), low: Number(G.low), close: Number(G.close), volume: Number(G.volume), day: Number(G.day ?? G.bucket_key) } : { open: Number(G.open), high: Number(G.high), low: Number(G.low), close: Number(G.close), volume: Number(G.volume), ts: Number(G.bucket_key) }), A = I[0], x = A ? Number(n === "day" ? A.day : A.ts) : null;
    return { klines: I, totalCount: c, hasMore: R, oldestBucket: Number.isFinite(x) ? x : null };
  }
  _persistState(t = false) {
    if (!this.core) return;
    this._flushDirtyKlines();
    let n = Date.now();
    if (t || this.core.worldStorageDirty || n - this.lastPersistAt >= Rt) {
      let c = this.core.worldState, h = this.core.worldFutures, p = { resetEpoch: Ze, time: c.time, timeSpeedMultiplier: this.core.timeSpeedMultiplier, simConfig: c.simConfig, weather: c.weather, weatherForecast: c.weatherForecast, marketFactors: c.marketFactors, bgTicks: this.bgTicks, lastTickWallMs: this.lastTickWallMs }, M = "INSERT OR REPLACE INTO farm_kv (k, v, updated_at) VALUES (?, ?, ?)";
      this.ctx.storage.sql.exec(M, "__do_role", "world", n), this.ctx.storage.sql.exec(M, "world_meta", JSON.stringify(p), n), this.ctx.storage.sql.exec(M, "world_markets", JSON.stringify(c.markets || {}), n), this.ctx.storage.sql.exec(M, "world_futures", JSON.stringify({ quotes: h.quotes || {}, available: h.available || [], insuranceFund: Number(h.insuranceFund ?? 5e5) }), n), this.ctx.storage.sql.exec(M, "world_news", JSON.stringify((c.news || []).slice(0, 200)), n);
      let _ = this.core.multiAgentMarket?.exportAgentsState?.();
      Array.isArray(_) && _.length > 0 && this.ctx.storage.sql.exec(M, "world_agents", JSON.stringify(_), n), this.core.worldStorageDirty = false, this.lastPersistAt = n;
    }
    let i = "INSERT OR REPLACE INTO world_players (player_id, username, state_json, updated_at) VALUES (?, ?, ?, ?)";
    for (let [c, h] of this.core.players.entries()) {
      if (!t && !h.storageDirty || c === "PLAYER" && !t && !h.storageDirty && !this.core.storageDirty) continue;
      let p = this.core.exportPlayerState(c);
      p && this.ctx.storage.sql.exec(i, c, h.username || "", JSON.stringify(p), n), h.storageDirty = false, h.heavyDirty = false;
    }
    t && (this.core.storageDirty = false, this.core.heavyDirty = false);
  }
  _onlinePlayerCount() {
    let t = /* @__PURE__ */ new Set();
    for (let n of this.sessions.values()) t.add(n.playerId);
    return t.size;
  }
  _ensureLoop() {
    if (this.sessions.size === 0) {
      this.loopTimer && (clearInterval(this.loopTimer), this.loopTimer = null);
      return;
    }
    this.loopTimer || (this.loopTimer = setInterval(() => {
      try {
        this._onCoalescedTick();
      } catch (t) {
        console.error(JSON.stringify({ event: "tick_error", error: String(t) }));
      }
    }, 1e3));
  }
  _onCoalescedTick() {
    if (this.sessions.size === 0) {
      this._ensureLoop(), this._ensureAlarm(Qe);
      return;
    }
    let t = this._ensureCore(), n = Date.now();
    for (let h of this.sessions.values()) if (h.sub.terminalOpen) {
      t.currentSpotMarketId = h.sub.spotMarketId || "local", t.currentSpotProductId = h.sub.spotProductId || "wheat", t.currentFutureProductId = h.sub.futProductId || "wheat";
      break;
    }
    t.tick(1, n), this.lastTickWallMs = n, this._flushDirtyKlines();
    let r = false;
    for (let h of this.sessions.values()) {
      let p = t.players.get(h.playerId);
      if (p && (p.dirtyPlots.size > 0 || p.dirtyWorkers.size > 0 || p.pendingNotices.length > 0 || p.dirtySlices.has("cash") || p.dirtySlices.has("warehouse") || p.dirtySlices.has("upgrades") || p.dirtySlices.has("orders") || p.dirtySlices.has("workshop") || p.dirtySlices.has("futures") || p.dirtySlices.has("spotOrders"))) {
        r = true;
        break;
      }
    }
    let i = n - this.lastTimePushAt >= 2e3, c = n - this.lastTickerAt >= 1100;
    (r || i || c) && (i && (this.lastTimePushAt = n), c && (this.lastTickerAt = n), this._broadcastFilteredDeltas(n, c)), (t.worldStorageDirty || n - this.lastPersistAt >= Rt) && this._persistState(false);
  }
  _broadcastFilteredDeltas(t, n) {
    let r = this._ensureCore();
    if (!this.sessions.size) return;
    let i = this._onlinePlayerCount(), c = r.players.size, h = /* @__PURE__ */ new Map();
    for (let p of this.sessions.entries()) {
      let M = p[1].playerId;
      h.has(M) || h.set(M, []), h.get(M).push(p);
    }
    for (let [p, M] of h.entries()) {
      let _ = M[0][1], R = r.withPlayer(p, () => r.harvestDelta(_.sub, t, n), _.username);
      if (!R) continue;
      let T = { ...R.telemetry, onlinePlayers: i, totalPlayers: c }, I = { ...R, telemetry: T }, A = JSON.stringify(I);
      for (let [x, G] of M) try {
        if (G === _) x.send(A);
        else {
          let ie = r.withPlayer(p, () => ({ ...I, subscribed: G.sub.terminalOpen ? r.buildSubscribedMarketData(G.sub, false) : void 0, ticker: G.sub.terminalOpen || n ? r.buildCompactTicker(G.sub) : void 0 }), G.username);
          x.send(JSON.stringify(ie));
        }
        G.lastPushedAt = t;
      } catch {
        this.sessions.delete(x);
      }
    }
  }
  _sendSnapshot(t, n) {
    let r = this._ensureCore(), i = Date.now(), c = this._onlinePlayerCount(), h = r.withPlayer(n.playerId, () => {
      let p = r.getEcoSummary();
      return { type: "snapshot", rev: r.rev, state: r.buildClientSnapshotState(), workers: r.workers, ecoSummary: p, subscribed: n.sub.terminalOpen ? r.buildSubscribedMarketData(n.sub, true) : void 0, telemetry: { rev: r.rev, serverTimeMs: i, savedEstPct: 0, deltaBytes: 0, fullBytesEst: 24e4, ecoActiveCount: p.active, lastIntervalMs: 0, onlinePlayers: c, totalPlayers: r.players.size } };
    }, n.username);
    t.send(JSON.stringify(h));
  }
  _authJson(t, n = 200, r) {
    let i = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    if (r) for (let [c, h] of Object.entries(r)) i.set(c, h);
    return new Response(JSON.stringify(t), { status: n, headers: i });
  }
  async _handleAuthRequest(t, n) {
    let r = Date.now(), i = t.headers.get("x-forwarded-proto") === "https" || n.protocol === "https:";
    if (this.ctx.storage.sql.exec("DELETE FROM auth_sessions WHERE expires_at <= ?", r), n.pathname === "/api/auth/register" && t.method === "POST") {
      let c = {};
      try {
        c = await t.json();
      } catch {
      }
      let h = ot(c.username);
      if (!h.ok) return this._authJson({ ok: false, error: h.error }, 400);
      let p = lt(c.password);
      if (!p.ok) return this._authJson({ ok: false, error: p.error }, 400);
      if (this.ctx.storage.sql.exec("SELECT username_lower FROM auth_users WHERE username_lower = ?", h.usernameLower).toArray().length > 0) return this._authJson({ ok: false, error: "\u8BE5\u7528\u6237\u540D\u5DF2\u88AB\u6CE8\u518C\uFF0C\u8BF7\u76F4\u63A5\u767B\u5F55" }, 409);
      let _ = et(16), R = await ct(p.password, _, 1e5), T = await At(h.usernameLower), I = c.remember !== false, A = tt(I), x = r + A;
      this.ctx.storage.sql.exec("INSERT INTO auth_users (username_lower, username, salt, password_hash, iterations, farm_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", h.usernameLower, h.username, _, R, 1e5, T, r);
      let G = et(32), ie = await Ue(G);
      return this.ctx.storage.sql.exec("INSERT INTO auth_sessions (token_hash, username_lower, remember, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)", ie, h.usernameLower, I ? 1 : 0, r, r, x), this._authJson({ ok: true, user: { username: h.username, farmId: T, createdAt: r }, token: G, expiresAt: x, remember: I }, 200, { "Set-Cookie": We(G, A / 1e3, i) });
    }
    if (n.pathname === "/api/auth/login" && t.method === "POST") {
      let c = {};
      try {
        c = await t.json();
      } catch {
      }
      let h = ot(c.username);
      if (!h.ok) return this._authJson({ ok: false, error: h.error }, 400);
      let p = lt(c.password);
      if (!p.ok) return this._authJson({ ok: false, error: p.error }, 400);
      let M = this.ctx.storage.sql.exec("SELECT username_lower, username, salt, password_hash, iterations, farm_id, created_at FROM auth_users WHERE username_lower = ?", h.usernameLower).toArray();
      if (!M.length) return this._authJson({ ok: false, error: "\u7528\u6237\u540D\u6216\u5BC6\u7801\u9519\u8BEF" }, 401);
      let _ = M[0];
      if (!await _t(p.password, _.salt, _.password_hash, _.iterations || 1e5)) return this._authJson({ ok: false, error: "\u7528\u6237\u540D\u6216\u5BC6\u7801\u9519\u8BEF" }, 401);
      let T = c.remember !== false, I = tt(T), A = r + I, x = et(32), G = await Ue(x);
      return this.ctx.storage.sql.exec("INSERT INTO auth_sessions (token_hash, username_lower, remember, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)", G, _.username_lower, T ? 1 : 0, r, r, A), this._authJson({ ok: true, user: { username: _.username, farmId: _.farm_id, createdAt: _.created_at }, token: x, expiresAt: A, remember: T }, 200, { "Set-Cookie": We(x, I / 1e3, i) });
    }
    if (n.pathname === "/api/auth/me" && t.method === "GET") {
      let c = ut(t.headers.get("Authorization"), t.headers.get("Cookie"), n.searchParams.get("token"));
      if (!c) return this._authJson({ ok: true, authenticated: false });
      let h = await Ue(c), p = this.ctx.storage.sql.exec(`SELECT s.remember, s.last_seen_at, s.expires_at, u.username, u.farm_id, u.created_at
           FROM auth_sessions s
           JOIN auth_users u ON u.username_lower = s.username_lower
           WHERE s.token_hash = ?`, h).toArray();
      if (!p.length || p[0].expires_at <= r) return this.ctx.storage.sql.exec("DELETE FROM auth_sessions WHERE token_hash = ?", h), this._authJson({ ok: true, authenticated: false }, 200, { "Set-Cookie": We("", 0, i) });
      let M = p[0], _ = M.remember === 1, R = tt(_), T = M.expires_at, I = {};
      return r - M.last_seen_at >= 6e4 && (T = r + R, this.ctx.storage.sql.exec("UPDATE auth_sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?", r, T, h), I["Set-Cookie"] = We(c, R / 1e3, i)), this._authJson({ ok: true, authenticated: true, user: { username: M.username, farmId: M.farm_id, createdAt: M.created_at }, expiresAt: T, remember: _ }, 200, I);
    }
    if (n.pathname === "/api/auth/logout" && t.method === "POST") {
      let c = ut(t.headers.get("Authorization"), t.headers.get("Cookie"), n.searchParams.get("token"));
      if (c) {
        let h = await Ue(c);
        this.ctx.storage.sql.exec("DELETE FROM auth_sessions WHERE token_hash = ?", h);
      }
      return this._authJson({ ok: true }, 200, { "Set-Cookie": We("", 0, i) });
    }
    return this._authJson({ ok: false, error: "\u672A\u77E5\u8BA4\u8BC1\u63A5\u53E3" }, 404);
  }
  async fetch(t) {
    let n = new URL(t.url);
    if (n.pathname.startsWith("/api/auth/")) return this._handleAuthRequest(t, n);
    if (n.pathname === "/api/admin/reset-all" && t.method === "POST") {
      let p = {};
      try {
        p = await t.json();
      } catch {
      }
      if (String(p.password || "") !== De) return this._authJson({ ok: false, error: "\u7BA1\u7406\u5BC6\u7801\u9519\u8BEF" }, 403);
      let _ = await this.env.FARM_DO.getByName(Ke).fetch(new Request("https://internal/__internal/reset-world", { method: "POST" }));
      return this._authJson({ ok: _.ok, resetCount: _.ok ? 1 : 0, totalTargets: 1, worldId: Ke, targetCash: 500, resetEpoch: Ze });
    }
    if (n.pathname === "/__internal/reset-world" && t.method === "POST") {
      this.ctx.storage.sql.exec("DELETE FROM farm_kv"), this.ctx.storage.sql.exec("DELETE FROM world_players"), this.ctx.storage.sql.exec("DELETE FROM kline_bars"), this._markWorldRole(), this.bgTicks = 0, this.lastTickWallMs = Date.now(), this.core = new Xe(null), this.core.klineQueryProvider = (p, M, _) => this._queryKlineBars(p, M, _), this._flushDirtyKlines(), this._persistState(true), this._ensureAlarm(Qe);
      for (let [p, M] of this.sessions.entries()) try {
        this._sendSnapshot(p, M);
      } catch {
        this.sessions.delete(p);
      }
      return Response.json({ ok: true, worldId: Ke, cash: 500, resetEpoch: Ze });
    }
    if (n.pathname === "/api/world/status") {
      let p = this._ensureCore();
      this._ensureAlarm(this.sessions.size > 0 ? kt : Qe);
      let M = this.ctx.storage.sql.exec("SELECT COUNT(*) AS cnt FROM kline_bars").toArray(), _ = Number(M[0]?.cnt) || 0;
      return this._authJson({ ok: true, worldId: Ke, day: p.worldState.time?.totalDaysPassed ?? 1, time: p.worldState.time, timeSpeedMultiplier: p.timeSpeedMultiplier, onlinePlayers: this._onlinePlayerCount(), totalPlayers: p.players.size, klineBars: _, bgTicks: this.bgTicks, lastTickWallMs: this.lastTickWallMs, alarmScheduled: this.alarmScheduled, wheatSpotLocal: p.worldState.markets?.local?.currentPrices?.wheat ?? null, wheatFutures: p.worldFutures.quotes?.wheat?.price ?? null, resetEpoch: Ze });
    }
    let r = this._ensureCore(), i = n.searchParams.get("farmId") || "default-farm", c = r.normalizePlayerId(i), h = (n.searchParams.get("username") || "").trim().slice(0, 32);
    if (t.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      r.ensurePlayer(c, h);
      let p = new WebSocketPair(), [M, _] = Object.values(p), T = { sessionId: crypto.randomUUID(), playerId: c, username: h, sub: { ...Mt }, lastPushedAt: Date.now() };
      return this.ctx.acceptWebSocket(_), _.serializeAttachment(T), this.sessions.set(_, T), this._ensureLoop(), this._sendSnapshot(_, T), new Response(null, { status: 101, webSocket: M });
    }
    if (n.pathname.endsWith("/snapshot")) return r.withPlayer(c, () => {
      let p = { ok: true, worldId: Ke, playerId: c, rev: r.rev, state: r.buildClientSnapshotState(), workers: r.workers, ecoSummary: r.getEcoSummary() };
      return this._authJson(p);
    }, h);
    if (n.pathname.endsWith("/action") && t.method === "POST") {
      let p = await t.json(), M = r.withPlayer(c, () => ({ ...r.executeAction(p.action, p.payload || {}), rev: r.rev, cash: r.state.cash, netWorth: r.calculateTotalNetWorth() }), h);
      return this._persistState(true), this._broadcastFilteredDeltas(Date.now(), false), this._authJson(M);
    }
    if (n.pathname.endsWith("/query") && t.method === "POST") {
      let p = await t.json(), M = r.withPlayer(c, () => r.executeQuery(p.query, p.params || {}), h);
      return this._authJson(M);
    }
    return this._authJson({ ok: true, worldId: Ke, onlinePlayers: this._onlinePlayerCount(), totalPlayers: r.players.size, bgTicks: this.bgTicks });
  }
  async webSocketMessage(t, n) {
    if (typeof n != "string") return;
    if (n === "ping") {
      t.send("pong");
      return;
    }
    let r;
    try {
      r = JSON.parse(n);
    } catch {
      return;
    }
    let i = this._ensureCore(), c = this.sessions.get(t);
    if (c || (c = { sessionId: crypto.randomUUID(), playerId: "PLAYER:default-farm", username: "", sub: { ...Mt }, lastPushedAt: Date.now() }, this.sessions.set(t, c)), r.type === "ping") {
      t.send(JSON.stringify({ type: "pong", ts: r.ts }));
      return;
    }
    if (r.type === "hello") {
      r.sub && (c.sub = { ...c.sub, ...r.sub, terminalOpen: r.sub.terminalOpen !== false }), t.serializeAttachment(c), this._ensureLoop();
      let h = i.withPlayer(c.playerId, () => i.rev, c.username);
      r.lastRev !== h && this._sendSnapshot(t, c);
      return;
    }
    if (r.type === "subscribe") {
      if (c.sub = { ...c.sub, ...r.sub, terminalOpen: r.sub?.terminalOpen !== false }, t.serializeAttachment(c), c.sub.terminalOpen) {
        c.sub.spotLevels = Math.max(1, Math.min(500, Number(c.sub.spotLevels) || 50)), c.sub.futLevels = Math.max(1, Math.min(500, Number(c.sub.futLevels) || 50)), i.currentSpotMarketId = c.sub.spotMarketId || "local", i.currentSpotProductId = c.sub.spotProductId || "wheat", i.currentFutureProductId = c.sub.futProductId || "wheat", i.activeSpotLevels = c.sub.spotLevels, i.activeFutLevels = c.sub.futLevels, i.multiAgentMarket && (i.multiAgentMarket.activeSpotLevels = c.sub.spotLevels, i.multiAgentMarket.activeFutLevels = c.sub.futLevels, i.multiAgentMarket.ensureBookDepth(i.currentSpotMarketId, i.currentSpotProductId, c.sub.spotLevels), i.multiAgentMarket.ensureFutBookDepth(i.currentFutureProductId, c.sub.futLevels));
        let h = i.withPlayer(c.playerId, () => {
          let p = i.buildSubscribedMarketData(c.sub, true), M = i.buildCompactTicker(c.sub), _ = i.getEcoSummary();
          return { type: "delta", rev: i.rev, patches: {}, subscribed: p, ticker: M, ecoSummary: _, telemetry: { rev: i.rev, serverTimeMs: Date.now(), savedEstPct: 90, deltaBytes: JSON.stringify(p || {}).length, fullBytesEst: 24e4, ecoActiveCount: _.active, lastIntervalMs: 0, onlinePlayers: this._onlinePlayerCount(), totalPlayers: i.players.size } };
        }, c.username);
        t.send(JSON.stringify(h));
      }
      return;
    }
    if (r.type === "query") {
      let h = i.withPlayer(c.playerId, () => i.executeQuery(r.query, r.params || {}), c.username);
      t.send(JSON.stringify({ type: "rpc_result", reqId: r.reqId, ok: h.ok, data: h.data, error: h.error }));
      return;
    }
    if (r.type === "action") {
      let h = i.withPlayer(c.playerId, () => i.executeAction(r.action, r.payload || {}), c.username), p = i.withPlayer(c.playerId, () => i.storageDirty, c.username);
      (h.ok || p || i.worldStorageDirty || i.dirtyKlines.size > 0) && this._persistState(true), t.send(JSON.stringify({ type: "rpc_result", reqId: r.reqId, ok: h.ok, data: h.data, error: h.error })), h.data?.fullReset ? this._sendSnapshot(t, c) : this._broadcastFilteredDeltas(Date.now(), false);
    }
  }
  async webSocketClose(t) {
    this.sessions.delete(t), this.sessions.size === 0 && (this._persistState(true), this.loopTimer && (clearInterval(this.loopTimer), this.loopTimer = null), this.alarmScheduled = true, await this.ctx.storage.setAlarm(Date.now() + Qe));
  }
  async webSocketError(t) {
    await this.webSocketClose(t);
  }
  async alarm() {
    if (this._isWorldRole()) {
      if (this.sessions.size > 0) {
        this._ensureLoop(), this.alarmScheduled = true, await this.ctx.storage.setAlarm(Date.now() + kt);
        return;
      }
      try {
        let t = this._ensureCore(), n = Date.now(), r = this.lastTickWallMs || n, i = Math.max(0, n - r), c = Math.floor(i / 1e3);
        c > 60 && t.checkOfflineProgress(n);
        let h = Math.max(1, Math.min(6, c || 5)), p = n - (h - 1) * 1e3;
        for (let M = 0; M < h; M++) t.tick(1, p + M * 1e3);
        this.bgTicks += h, this.lastTickWallMs = n, this._flushDirtyKlines(), (t.worldStorageDirty || n - this.lastPersistAt >= Xt) && this._persistState(false);
      } catch (t) {
        console.error(JSON.stringify({ event: "bg_alarm_error", error: String(t) }));
      } finally {
        this.alarmScheduled = true, await this.ctx.storage.setAlarm(Date.now() + Qe);
      }
    }
  }
};
var Pt = "global-world-v1";
var Zt = "https://raw.githubusercontent.com/q19875664804-jpg/nymy/main/dist";
function xt(q) {
  let t = (q || "default-farm").trim();
  return /^[a-zA-Z0-9_-]{3,48}$/.test(t) ? t : "default-farm";
}
__name(xt, "xt");
function es(q) {
  return q.endsWith(".html") ? "text/html; charset=utf-8" : q.endsWith(".js") || q.endsWith(".mjs") ? "application/javascript; charset=utf-8" : q.endsWith(".css") ? "text/css; charset=utf-8" : q.endsWith(".json") ? "application/json; charset=utf-8" : q.endsWith(".svg") ? "image/svg+xml" : q.endsWith(".png") ? "image/png" : "application/octet-stream";
}
__name(es, "es");
async function ts(q, t, n) {
  let r = t.pathname;
  if ((r === "/" || !r.includes(".")) && (r = "/index.html"), r.includes("..") || !/^\/(index\.html|assets\/[a-zA-Z0-9_./-]+)$/.test(r)) return new Response("Not Found", { status: 404 });
  let i = /-[a-zA-Z0-9_-]{8}\.(js|css)$/.test(r), c = i ? "public, max-age=31536000, immutable" : "public, max-age=300", h = new Request(t.origin + r, { method: "GET" }), p = caches.default, M = await p.match(h);
  if (M) return M;
  let _ = await fetch(`${Zt}${r}`, { cf: { cacheEverything: true, cacheTtl: i ? 31536e3 : 300 } });
  if (!_.ok) return new Response("Asset Not Found", { status: _.status });
  let R = new Headers();
  R.set("Content-Type", es(r)), R.set("Cache-Control", c), R.set("Access-Control-Allow-Origin", "*");
  let T = new Response(_.body, { status: 200, headers: R });
  return q.method === "GET" && n.waitUntil(p.put(h, T.clone())), T;
}
__name(ts, "ts");
var ks = { async fetch(q, t, n) {
  let r = new URL(q.url);
  if ((r.pathname.startsWith("/api/") || r.pathname === "/ws") && console.log(JSON.stringify({ event: "request", path: r.pathname, method: q.method, ts: Date.now() })), r.pathname === "/api/health") return Response.json({ ok: true, service: "nymy-2d-cloud", version: "7.0.0", syncMode: "shared-world-do-sqlite-ws-delta", mode: "2d-shared-world", ts: Date.now() });
  if (r.pathname === "/api/world/status") return t.FARM_DO.getByName(Pt).fetch(q);
  if (r.pathname === "/ws") {
    if (q.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected WebSocket upgrade", { status: 426 });
    let c = xt(r.searchParams.get("farmId")), h = (r.searchParams.get("username") || "").trim().slice(0, 32), p = t.FARM_DO.getByName(Pt), M = new URL(q.url);
    return M.searchParams.set("farmId", c), h && M.searchParams.set("username", h), p.fetch(new Request(M.toString(), q));
  }
  if (r.pathname.startsWith("/__internal/")) return new Response("Not Found", { status: 404 });
  if (r.pathname === "/api/admin/reset-all" && q.method === "POST" || /^\/api\/auth\/(register|login|me|logout)$/.test(r.pathname)) return t.FARM_DO.getByName("__auth_registry__").fetch(q);
  let i = r.pathname.match(/^\/api\/farm\/([a-zA-Z0-9_-]{3,48})\/(snapshot|action|query)$/);
  if (i) {
    let c = xt(i[1]), h = t.FARM_DO.getByName(Pt), p = new URL(q.url);
    return p.searchParams.set("farmId", c), h.fetch(new Request(p.toString(), q));
  }
  if (t.ASSETS) {
    let c = await t.ASSETS.fetch(q);
    if (c.ok) return c;
  }
  return ts(q, r, n);
} };
export {
  bt as FarmRoomDO,
  ks as default
};
// source map omitted in repo copy (contained embedded sources)

