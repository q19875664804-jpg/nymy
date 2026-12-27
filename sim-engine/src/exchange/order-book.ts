import {
  BookLevel,
  BookSnapshot,
  Order,
  OrderRequest,
  OrderSide,
  SubmitResult,
  Trade,
} from '../types/index.js';
import { clamp, safeDiv } from '../prng/seeded-prng.js';

interface PriceBucket {
  priceTicks: number;
  queue: Order[];
  head: number;
  totalQty: number;
}

/**
 * Pure Integer-Tick Central Limit Order Book (CLOB).
 * Strict Price-Time Priority (FIFO per price level).
 * Zero floating-point price key drift; zero phantom liquidity.
 */
export class OrderBook {
  readonly marketId: string;
  readonly tickSize: number;
  readonly tickScale: number;

  private readonly bids = new Map<number, PriceBucket>();
  private readonly asks = new Map<number, PriceBucket>();
  private readonly bidPrices: number[] = []; // sorted descending
  private readonly askPrices: number[] = []; // sorted ascending
  private readonly ordersById = new Map<string, Order>();
  private readonly ordersByOwner = new Map<string, Set<string>>();

  private orderSeq = 1;
  private tradeSeq = 1;

  limitUpTicks: number | null = null;
  limitDownTicks: number | null = null;

  lastPriceTicks: number;
  dayOpenTicks: number;
  dayHighTicks: number;
  dayLowTicks: number;
  dayVolume = 0;
  dayTurnover = 0;
  prevCloseTicks: number;

  private onTrade: ((trade: Trade, maker: Order, taker: Order) => void) | null = null;
  private onCancel: ((order: Order, canceledQty: number) => void) | null = null;

  constructor(
    marketId: string,
    tickSize: number,
    initialPrice: number,
    onTrade?: (trade: Trade, maker: Order, taker: Order) => void,
    onCancel?: (order: Order, canceledQty: number) => void
  ) {
    this.marketId = marketId;
    this.tickSize = tickSize;
    this.tickScale = Math.round(1 / tickSize);
    const initTicks = Math.max(1, this.toTicks(initialPrice));
    this.lastPriceTicks = initTicks;
    this.prevCloseTicks = initTicks;
    this.dayOpenTicks = initTicks;
    this.dayHighTicks = initTicks;
    this.dayLowTicks = initTicks;
    this.onTrade = onTrade ?? null;
    this.onCancel = onCancel ?? null;
  }

  toTicks(price: number): number {
    if (!Number.isFinite(price) || price <= 0) return 1;
    return Math.max(1, Math.round(price * this.tickScale));
  }

  fromTicks(ticks: number): number {
    return Math.round((ticks / this.tickScale) * 1000) / 1000;
  }

  get lastPrice(): number {
    return this.fromTicks(this.lastPriceTicks);
  }

  get prevClose(): number {
    return this.fromTicks(this.prevCloseTicks);
  }

  setPriceLimits(refPrice: number, limitPct: number | null): void {
    const refTicks = Math.max(1, this.toTicks(refPrice));
    this.prevCloseTicks = refTicks;
    if (limitPct == null || limitPct <= 0) {
      this.limitUpTicks = null;
      this.limitDownTicks = null;
    } else {
      this.limitUpTicks = Math.max(refTicks + 1, Math.floor(refTicks * (1 + limitPct)));
      this.limitDownTicks = Math.max(1, Math.ceil(refTicks * (1 - limitPct)));
    }
  }

  resetDayStats(): void {
    this.dayOpenTicks = this.lastPriceTicks;
    this.dayHighTicks = this.lastPriceTicks;
    this.dayLowTicks = this.lastPriceTicks;
    this.dayVolume = 0;
    this.dayTurnover = 0;
  }

  bestBidTicks(): number | null {
    this.pruneTop(this.bids, this.bidPrices);
    return this.bidPrices.length > 0 ? this.bidPrices[0] : null;
  }

  bestAskTicks(): number | null {
    this.pruneTop(this.asks, this.askPrices);
    return this.askPrices.length > 0 ? this.askPrices[0] : null;
  }

  bestBid(): number | null {
    const t = this.bestBidTicks();
    return t == null ? null : this.fromTicks(t);
  }

  bestAsk(): number | null {
    const t = this.bestAskTicks();
    return t == null ? null : this.fromTicks(t);
  }

  midPrice(): number {
    const bb = this.bestBidTicks();
    const ba = this.bestAskTicks();
    if (bb != null && ba != null) return this.fromTicks((bb + ba) * 0.5);
    if (bb != null) return this.fromTicks(bb);
    if (ba != null) return this.fromTicks(ba);
    return this.lastPrice;
  }

  spread(): number | null {
    const bb = this.bestBidTicks();
    const ba = this.bestAskTicks();
    if (bb == null || ba == null) return null;
    return this.fromTicks(Math.max(0, ba - bb));
  }

  vwap(): number {
    return this.dayVolume > 0 ? safeDiv(this.dayTurnover, this.dayVolume, this.lastPrice) : this.lastPrice;
  }

  isAtLimitUp(): boolean {
    return this.limitUpTicks != null && this.lastPriceTicks >= this.limitUpTicks;
  }

  isAtLimitDown(): boolean {
    return this.limitDownTicks != null && this.lastPriceTicks <= this.limitDownTicks;
  }

  isPriceWithinLimits(ticks: number): boolean {
    if (this.limitDownTicks != null && ticks < this.limitDownTicks) return false;
    if (this.limitUpTicks != null && ticks > this.limitUpTicks) return false;
    return ticks >= 1;
  }

  submitOrder(
    req: OrderRequest,
    day: number,
    frozenCash = 0,
    frozenInventory = 0
  ): SubmitResult {
    const qty = Math.floor(req.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'INVALID_QTY' };
    }

    let priceTicks = 0;
    if (req.type === 'LIMIT') {
      if (req.price == null || !Number.isFinite(req.price) || req.price <= 0) {
        return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'INVALID_PRICE' };
      }
      priceTicks = this.toTicks(req.price);
      if (!this.isPriceWithinLimits(priceTicks)) {
        return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'PRICE_LIMIT' };
      }
    } else {
      // Market order caps execution at exchange daily limit band when active
      priceTicks = req.side === 'BUY'
        ? (this.limitUpTicks ?? Number.MAX_SAFE_INTEGER)
        : (this.limitDownTicks ?? 1);
    }

    const seq = this.orderSeq++;
    const order: Order = {
      orderId: `${this.marketId}_O${seq}`,
      ownerId: req.ownerId,
      ownerRole: req.ownerRole,
      marketId: this.marketId,
      side: req.side,
      type: req.type,
      priceTicks,
      price: req.type === 'LIMIT' ? this.fromTicks(priceTicks) : 0,
      qty,
      remaining: qty,
      filled: 0,
      status: 'OPEN',
      frozenCash: Math.max(0, frozenCash),
      frozenInventory: Math.max(0, frozenInventory),
      reduceOnly: Boolean(req.reduceOnly),
      isLiquidation: Boolean(req.isLiquidation),
      isSystem: Boolean(req.isSystem),
      createdTick: req.tick,
      seq,
    };

    const oppMap = order.side === 'BUY' ? this.asks : this.bids;
    const oppPrices = order.side === 'BUY' ? this.askPrices : this.bidPrices;
    const trades: Trade[] = [];
    let notionalSum = 0;

    while (order.remaining > 0) {
      this.pruneTop(oppMap, oppPrices);
      if (oppPrices.length === 0) break;

      const topTicks = oppPrices[0];
      const crosses = order.side === 'BUY' ? topTicks <= order.priceTicks : topTicks >= order.priceTicks;
      if (!crosses) break;

      const bucket = oppMap.get(topTicks)!;
      while (bucket.head < bucket.queue.length && order.remaining > 0) {
        const maker = bucket.queue[bucket.head];
        if (maker.remaining <= 0 || maker.status === 'CANCELED' || maker.status === 'FILLED') {
          bucket.head++;
          continue;
        }

        // Self-trade prevention: cancel resting self order rather than matching self
        if (maker.ownerId === order.ownerId) {
          const canceled = maker.remaining;
          maker.remaining = 0;
          maker.status = 'CANCELED';
          bucket.totalQty = Math.max(0, bucket.totalQty - canceled);
          bucket.head++;
          this.untrackOrder(maker);
          this.onCancel?.(maker, canceled);
          continue;
        }

        const fillQty = Math.min(order.remaining, maker.remaining);
        const execPrice = this.fromTicks(topTicks);

        maker.remaining -= fillQty;
        maker.filled += fillQty;
        maker.status = maker.remaining === 0 ? 'FILLED' : 'PARTIAL';
        bucket.totalQty = Math.max(0, bucket.totalQty - fillQty);

        order.remaining -= fillQty;
        order.filled += fillQty;
        notionalSum += execPrice * fillQty;

        // Update market price stats
        this.lastPriceTicks = topTicks;
        if (topTicks > this.dayHighTicks) this.dayHighTicks = topTicks;
        if (topTicks < this.dayLowTicks) this.dayLowTicks = topTicks;
        this.dayVolume += fillQty;
        this.dayTurnover += execPrice * fillQty;

        const trade: Trade = {
          tradeId: `${this.marketId}_T${this.tradeSeq++}`,
          marketId: this.marketId,
          priceTicks: topTicks,
          price: execPrice,
          qty: fillQty,
          aggressorSide: order.side,
          makerOrderId: maker.orderId,
          takerOrderId: order.orderId,
          makerOwnerId: maker.ownerId,
          takerOwnerId: order.ownerId,
          makerRole: maker.ownerRole,
          takerRole: order.ownerRole,
          tick: req.tick,
          day,
        };
        trades.push(trade);
        this.onTrade?.(trade, maker, order);

        if (maker.remaining === 0) {
          bucket.head++;
          this.untrackOrder(maker);
        }
      }

      if (bucket.head >= bucket.queue.length || bucket.totalQty <= 0) {
        oppMap.delete(topTicks);
        oppPrices.shift();
      }
    }

    if (order.remaining === 0) {
      order.status = 'FILLED';
    } else if (order.type === 'LIMIT') {
      order.status = order.filled > 0 ? 'PARTIAL' : 'OPEN';
      this.restOrder(order);
    } else {
      // Unfilled market order remainder is immediately canceled (IOC)
      const canceledQty = order.remaining;
      order.remaining = 0;
      order.status = order.filled > 0 ? 'FILLED' : 'CANCELED';
      this.onCancel?.(order, canceledQty);
    }

    return {
      ok: true,
      status: order.status,
      order,
      trades,
      filledQty: order.filled,
      avgPrice: order.filled > 0 ? safeDiv(notionalSum, order.filled, this.lastPrice) : 0,
    };
  }

  cancelOrder(orderId: string): boolean {
    const order = this.ordersById.get(orderId);
    if (!order || order.remaining <= 0) return false;
    const canceledQty = order.remaining;
    order.remaining = 0;
    order.status = 'CANCELED';

    const map = order.side === 'BUY' ? this.bids : this.asks;
    const bucket = map.get(order.priceTicks);
    if (bucket) {
      bucket.totalQty = Math.max(0, bucket.totalQty - canceledQty);
    }
    this.untrackOrder(order);
    this.onCancel?.(order, canceledQty);
    return true;
  }

  cancelByOwner(ownerId: string, side?: OrderSide): number {
    const set = this.ordersByOwner.get(ownerId);
    if (!set || set.size === 0) return 0;
    const ids = Array.from(set);
    let count = 0;
    for (const id of ids) {
      const o = this.ordersById.get(id);
      if (!o) continue;
      if (side && o.side !== side) continue;
      if (this.cancelOrder(id)) count++;
    }
    return count;
  }

  getOwnerOpenOrders(ownerId: string): Order[] {
    const set = this.ordersByOwner.get(ownerId);
    if (!set || set.size === 0) return [];
    const out: Order[] = [];
    for (const id of set) {
      const o = this.ordersById.get(id);
      if (o && o.remaining > 0) out.push(o);
    }
    return out;
  }

  depth(side: OrderSide, maxLevels = 10): BookLevel[] {
    const map = side === 'BUY' ? this.bids : this.asks;
    const prices = side === 'BUY' ? this.bidPrices : this.askPrices;
    const out: BookLevel[] = [];
    for (let i = 0; i < prices.length && out.length < maxLevels; i++) {
      const pt = prices[i];
      const bucket = map.get(pt);
      if (!bucket || bucket.totalQty <= 0) continue;
      let orderCount = 0;
      for (let j = bucket.head; j < bucket.queue.length; j++) {
        if (bucket.queue[j].remaining > 0) orderCount++;
      }
      if (orderCount === 0) continue;
      out.push({
        priceTicks: pt,
        price: this.fromTicks(pt),
        qty: bucket.totalQty,
        orderCount,
      });
    }
    return out;
  }

  snapshot(maxLevels = 5): BookSnapshot {
    const bb = this.bestBid();
    const ba = this.bestAsk();
    const mid = bb != null && ba != null ? Math.round(((bb + ba) * 0.5) * 1000) / 1000 : null;
    const sp = bb != null && ba != null ? Math.max(0, Math.round((ba - bb) * 1000) / 1000) : null;
    return {
      marketId: this.marketId,
      bestBid: bb,
      bestAsk: ba,
      midPrice: mid,
      spread: sp,
      lastPrice: this.lastPrice,
      dayOpen: this.fromTicks(this.dayOpenTicks),
      dayHigh: this.fromTicks(this.dayHighTicks),
      dayLow: this.fromTicks(this.dayLowTicks),
      dayVolume: this.dayVolume,
      dayTurnover: Math.round(this.dayTurnover * 100) / 100,
      vwap: Math.round(this.vwap() * 1000) / 1000,
      limitUp: this.limitUpTicks == null ? null : this.fromTicks(this.limitUpTicks),
      limitDown: this.limitDownTicks == null ? null : this.fromTicks(this.limitDownTicks),
      bids: this.depth('BUY', maxLevels),
      asks: this.depth('SELL', maxLevels),
    };
  }

  private restOrder(order: Order): void {
    const map = order.side === 'BUY' ? this.bids : this.asks;
    const prices = order.side === 'BUY' ? this.bidPrices : this.askPrices;
    let bucket = map.get(order.priceTicks);
    if (!bucket) {
      bucket = { priceTicks: order.priceTicks, queue: [], head: 0, totalQty: 0 };
      map.set(order.priceTicks, bucket);
      this.insertSortedPrice(prices, order.priceTicks, order.side === 'BUY');
    }
    bucket.queue.push(order);
    bucket.totalQty += order.remaining;
    this.ordersById.set(order.orderId, order);
    let set = this.ordersByOwner.get(order.ownerId);
    if (!set) {
      set = new Set();
      this.ordersByOwner.set(order.ownerId, set);
    }
    set.add(order.orderId);
  }

  private untrackOrder(order: Order): void {
    this.ordersById.delete(order.orderId);
    const set = this.ordersByOwner.get(order.ownerId);
    if (set) {
      set.delete(order.orderId);
      if (set.size === 0) this.ordersByOwner.delete(order.ownerId);
    }
  }

  private insertSortedPrice(arr: number[], priceTicks: number, descending: boolean): void {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const cmp = descending ? arr[mid] > priceTicks : arr[mid] < priceTicks;
      if (cmp) lo = mid + 1;
      else hi = mid;
    }
    arr.splice(lo, 0, priceTicks);
  }

  private pruneTop(map: Map<number, PriceBucket>, prices: number[]): void {
    while (prices.length > 0) {
      const pt = prices[0];
      const bucket = map.get(pt);
      if (!bucket) {
        prices.shift();
        continue;
      }
      while (bucket.head < bucket.queue.length && bucket.queue[bucket.head].remaining <= 0) {
        bucket.head++;
      }
      if (bucket.head >= bucket.queue.length || bucket.totalQty <= 0) {
        map.delete(pt);
        prices.shift();
        continue;
      }
      // Compact long consumed queue heads to bound memory usage
      if (bucket.head > 64 && bucket.head * 2 > bucket.queue.length) {
        bucket.queue = bucket.queue.slice(bucket.head);
        bucket.head = 0;
      }
      break;
    }
  }

  estimateSlippageQty(side: OrderSide, maxWorstPrice?: number): number {
    const map = side === 'BUY' ? this.asks : this.bids;
    const prices = side === 'BUY' ? this.askPrices : this.bidPrices;
    const bound = maxWorstPrice != null ? this.toTicks(maxWorstPrice) : null;
    let total = 0;
    for (const pt of prices) {
      if (bound != null) {
        const ok = side === 'BUY' ? pt <= bound : pt >= bound;
        if (!ok) break;
      }
      const b = map.get(pt);
      if (b && b.totalQty > 0) total += b.totalQty;
    }
    return clamp(total, 0, 1e9);
  }
}
