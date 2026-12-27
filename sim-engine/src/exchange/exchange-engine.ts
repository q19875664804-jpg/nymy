import {
  DeliveryRecord,
  FuturesContractSpec,
  OrderRequest,
  OrderSide,
  OrderType,
  SimulationConfig,
  SubmitResult,
  Trade,
} from '../types/index.js';
import { OrderBook } from './order-book.js';
import { BaseAgent } from '../agents/base-agent.js';
import { MonetarySystem } from '../economy/monetary-system.js';
import { clamp, round2, safeDiv } from '../prng/seeded-prng.js';

/**
 * Layer 2: Multi-Market Exchange & Risk Engine.
 * Owns 1 independent Spot CLOB and N rolling multi-month Futures CLOBs.
 * ZERO hardcoded spot-futures pricing formulas — linkage arises strictly from
 * physical delivery, arbitrageurs, and hedgers interacting on real order books.
 */
export class ExchangeEngine {
  readonly cfg: SimulationConfig;
  readonly monetary: MonetarySystem;
  readonly agentsById: Map<string, BaseAgent>;

  readonly spotBook: OrderBook;
  readonly futBooks = new Map<string, OrderBook>();
  readonly contracts = new Map<string, FuturesContractSpec>();
  private contractOrder: string[] = []; // sorted by expiry ascending

  // External trade & State Reserve System accounts (strictly closed-loop via monetary pools)
  readonly reserveAgent: BaseAgent;
  readonly externalAgent: BaseAgent;

  // Spot price rolling history for delivery VWAP/TWAP settlement
  private readonly spotDailyCloses: number[] = [];
  private readonly spotDailyVwaps: number[] = [];

  // Risk & audit counters
  totalLiquidations = 0;
  marginBrakeTriggers = 0;
  stateReserveBuys = 0;
  stateReserveSells = 0;
  totalImports = 0;
  totalExports = 0;
  readonly deliveryRecords: DeliveryRecord[] = [];
  readonly tradeListenerHooks: ((trade: Trade) => void)[] = [];

  private contractSeq = 1;
  private currentDay = 1;
  private currentTick = 0;

  constructor(
    cfg: SimulationConfig,
    monetary: MonetarySystem,
    agentsById: Map<string, BaseAgent>
  ) {
    this.cfg = cfg;
    this.monetary = monetary;
    this.agentsById = agentsById;

    this.reserveAgent = new BaseAgent('STATE_RESERVE', 'STATE_RESERVE', 0, cfg.stateReserveInitialStock, 1);
    this.externalAgent = new BaseAgent('EXTERNAL_TRADE', 'EXTERNAL_TRADE', 0, 0, 1);
    this.agentsById.set(this.reserveAgent.id, this.reserveAgent);
    this.agentsById.set(this.externalAgent.id, this.externalAgent);

    this.spotBook = new OrderBook(
      'SPOT',
      cfg.tickSize,
      cfg.initialSpotPrice,
      (trade, maker, taker) => this.handleSpotTrade(trade, maker, taker),
      (order, canceledQty) => this.handleSpotCancel(order, canceledQty)
    );
    this.spotBook.setPriceLimits(cfg.initialSpotPrice, 0.12);

    // List 3 rolling futures contracts (e.g., D60, D120, D180)
    for (let i = 1; i <= cfg.activeContractCount; i++) {
      this.listNewContract(1, i * cfg.contractCycleDays, cfg.initialSpotPrice);
    }
  }

  private listNewContract(listingDay: number, expiryDay: number, refPrice: number): FuturesContractSpec {
    const sym = `F_D${expiryDay}_${this.contractSeq++}`;
    const spec: FuturesContractSpec = {
      symbol: sym,
      listingDay,
      expiryDay,
      initialMarginRate: this.cfg.baseInitialMarginRate,
      maintMarginRate: this.cfg.baseInitialMarginRate * this.cfg.maintMarginRatio,
      marginStepIndex: 0,
      consecutiveLimitUpDays: 0,
      consecutiveLimitDownDays: 0,
      normalDaysSinceBrake: 0,
      prevSettlement: round2(refPrice),
      settlementPrice: round2(refPrice),
      openInterest: 0,
      active: true,
    };
    const book = new OrderBook(
      sym,
      this.cfg.tickSize,
      refPrice,
      (trade, maker, taker) => this.handleFuturesTrade(sym, trade, maker, taker),
      (order, canceledQty) => this.handleFuturesCancel(sym, order, canceledQty)
    );
    book.setPriceLimits(refPrice, this.cfg.dailyPriceLimitPct);
    this.contracts.set(sym, spec);
    this.futBooks.set(sym, book);
    this.contractOrder.push(sym);
    this.sortActiveContracts();
    return spec;
  }

  private sortActiveContracts(): void {
    this.contractOrder = this.contractOrder
      .filter(s => this.contracts.get(s)?.active)
      .sort((a, b) => (this.contracts.get(a)!.expiryDay - this.contracts.get(b)!.expiryDay));
  }

  getActiveContracts(): FuturesContractSpec[] {
    return this.contractOrder.map(s => this.contracts.get(s)!).filter(Boolean);
  }

  getFrontContract(): FuturesContractSpec {
    return this.contracts.get(this.contractOrder[0])!;
  }

  getFuturesMarks(): Map<string, number> {
    const map = new Map<string, number>();
    for (const sym of this.contractOrder) {
      const b = this.futBooks.get(sym);
      if (b) map.set(sym, b.lastPrice);
    }
    return map;
  }

  onDayStart(day: number, tick: number): void {
    this.currentDay = day;
    this.currentTick = tick;

    this.spotBook.cancelByOwner(this.reserveAgent.id);
    this.spotBook.cancelByOwner(this.externalAgent.id);
    this.spotBook.setPriceLimits(this.spotBook.lastPrice, 0.05);
    this.spotBook.resetDayStats();

    for (const sym of this.contractOrder) {
      const spec = this.contracts.get(sym)!;
      const book = this.futBooks.get(sym)!;
      book.setPriceLimits(spec.prevSettlement, this.cfg.dailyPriceLimitPct);
      book.resetDayStats();
    }
  }

  setCurrentTick(tick: number): void {
    this.currentTick = tick;
  }

  /** Submits a real spot order (strict full-cash buy, physical inventory sell; zero shorting/leverage). */
  submitSpotOrder(ownerId: string, side: OrderSide, type: OrderType, qty: number, price?: number, isSystem = false): SubmitResult {
    const ag = this.agentsById.get(ownerId);
    if (!ag || (!ag.alive && !isSystem)) {
      return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'AGENT_INACTIVE' };
    }
    let cleanQty = Math.floor(qty);
    if (cleanQty <= 0) {
      return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'ZERO_QTY' };
    }

    let frozenCash = 0;
    let frozenInv = 0;

    if (side === 'BUY') {
      const feeRate = ownerId === 'STATE_RESERVE' || ownerId === 'EXTERNAL_TRADE' ? 0 : this.cfg.spotFeeRate;
      const worstPx = type === 'LIMIT' && price != null
        ? price
        : (this.spotBook.limitUpTicks != null ? this.spotBook.fromTicks(this.spotBook.limitUpTicks) : this.spotBook.lastPrice * 1.12);
      const unitCost = worstPx * (1 + feeRate);

      if (ownerId === 'STATE_RESERVE') {
        const maxQty = Math.floor(this.monetary.reserveCash / Math.max(0.1, unitCost));
        cleanQty = Math.min(cleanQty, maxQty);
        if (cleanQty <= 0) return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'RESERVE_NO_CASH' };
        frozenCash = cleanQty * unitCost;
        this.monetary.reserveCash -= frozenCash;
        ag.frozenCash += frozenCash;
      } else if (ownerId === 'EXTERNAL_TRADE') {
        const maxQty = Math.floor(this.monetary.treasuryCash / Math.max(0.1, unitCost));
        cleanQty = Math.min(cleanQty, maxQty);
        if (cleanQty <= 0) return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'TREASURY_NO_CASH' };
        frozenCash = cleanQty * unitCost;
        this.monetary.treasuryCash -= frozenCash;
        ag.frozenCash += frozenCash;
      } else {
        const maxQty = Math.floor(ag.cash / Math.max(0.1, unitCost));
        cleanQty = Math.min(cleanQty, maxQty);
        if (cleanQty <= 0) return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'INSUFFICIENT_CASH' };
        frozenCash = cleanQty * unitCost;
        ag.cash -= frozenCash;
        ag.frozenCash += frozenCash;
      }
    } else {
      if (ownerId === 'EXTERNAL_TRADE') {
        // Exogenous import supply comes from international pool
        ag.inventory += cleanQty;
        frozenInv = cleanQty;
        ag.frozenInventory += frozenInv;
      } else {
        cleanQty = Math.min(cleanQty, Math.floor(ag.availableInventory));
        if (cleanQty <= 0) return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'INSUFFICIENT_STOCK' };
        frozenInv = cleanQty;
        ag.frozenInventory += frozenInv;
      }
    }

    const req: OrderRequest = {
      ownerId,
      ownerRole: ag.role,
      marketId: 'SPOT',
      side,
      type,
      price,
      qty: cleanQty,
      isSystem,
      tick: this.currentTick,
    };
    const res = this.spotBook.submitOrder(req, this.currentDay, frozenCash, frozenInv);
    if (!res.ok) {
      if (side === 'BUY' && frozenCash > 0) {
        ag.frozenCash = Math.max(0, ag.frozenCash - frozenCash);
        if (ownerId === 'STATE_RESERVE') this.monetary.reserveCash += frozenCash;
        else if (ownerId === 'EXTERNAL_TRADE') this.monetary.treasuryCash += frozenCash;
        else ag.cash += frozenCash;
      } else if (side === 'SELL' && frozenInv > 0) {
        ag.frozenInventory = Math.max(0, ag.frozenInventory - frozenInv);
        if (ownerId === 'EXTERNAL_TRADE') ag.inventory = Math.max(0, ag.inventory - frozenInv);
      }
    }
    return res;
  }

  /** Submits a real futures order with margin reservation and optional reduceOnly / liquidation flags. */
  submitFuturesOrder(
    ownerId: string,
    symbol: string,
    side: OrderSide,
    type: OrderType,
    qty: number,
    price?: number,
    opts?: { reduceOnly?: boolean; isLiquidation?: boolean }
  ): SubmitResult {
    const ag = this.agentsById.get(ownerId);
    const spec = this.contracts.get(symbol);
    const book = this.futBooks.get(symbol);
    if (!ag || (!ag.alive && !opts?.isLiquidation) || !spec || !spec.active || !book) {
      return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'INVALID_TARGET' };
    }

    let cleanQty = Math.floor(qty);
    if (cleanQty <= 0) {
      return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'ZERO_QTY' };
    }

    const curPos = ag.futPositions.get(symbol)?.qty ?? 0;
    const isClosing = (curPos > 0 && side === 'SELL') || (curPos < 0 && side === 'BUY');
    if (opts?.reduceOnly) {
      if (!isClosing) return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'NOT_REDUCING' };
      cleanQty = Math.min(cleanQty, Math.abs(curPos));
      if (cleanQty <= 0) return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'ZERO_REDUCE' };
    }

    // Reserve margin only for the portion that opens or expands risk
    const closeable = isClosing ? Math.min(cleanQty, Math.abs(curPos)) : 0;
    const openingQty = Math.max(0, cleanQty - closeable);
    let frozenCash = 0;

    if (openingQty > 0 && !opts?.isLiquidation) {
      const refPx = type === 'LIMIT' && price != null
        ? price
        : (side === 'BUY'
          ? (book.bestAsk() ?? book.lastPrice)
          : (book.bestBid() ?? book.lastPrice));
      const unitMargin = refPx * (spec.initialMarginRate + this.cfg.futuresFeeRate);
      const maxOpenQty = Math.floor(ag.cash / Math.max(0.1, unitMargin));
      if (maxOpenQty <= 0 && closeable === 0) {
        return { ok: false, status: 'REJECTED', trades: [], filledQty: 0, avgPrice: 0, reason: 'INSUFFICIENT_MARGIN' };
      }
      const allowedOpen = Math.min(openingQty, maxOpenQty);
      cleanQty = closeable + allowedOpen;
      if (allowedOpen > 0) {
        frozenCash = allowedOpen * unitMargin;
        ag.cash -= frozenCash;
        ag.frozenCash += frozenCash;
      }
    }

    const req: OrderRequest = {
      ownerId,
      ownerRole: ag.role,
      marketId: symbol,
      side,
      type,
      price,
      qty: cleanQty,
      reduceOnly: Boolean(opts?.reduceOnly),
      isLiquidation: Boolean(opts?.isLiquidation),
      tick: this.currentTick,
    };

    const res = book.submitOrder(req, this.currentDay, frozenCash, 0);
    if (!res.ok && frozenCash > 0) {
      ag.frozenCash = Math.max(0, ag.frozenCash - frozenCash);
      ag.cash += frozenCash;
    }
    return res;
  }

  private handleSpotTrade(trade: Trade, maker: any, taker: any): void {
    const settleSide = (order: any, isBuyer: boolean) => {
      const ag = this.agentsById.get(order.ownerId);
      if (!ag) return;
      const notional = trade.price * trade.qty;
      const isSpecial = order.ownerId === 'STATE_RESERVE' || order.ownerId === 'EXTERNAL_TRADE';
      const fee = isSpecial ? 0 : notional * this.cfg.spotFeeRate;

      if (isBuyer) {
        const prevRem = trade.qty + order.remaining;
        const alloc = order.remaining === 0
          ? order.frozenCash
          : Math.min(order.frozenCash, order.frozenCash * safeDiv(trade.qty, prevRem, 1));
        order.frozenCash = Math.max(0, order.frozenCash - alloc);
        ag.frozenCash = Math.max(0, ag.frozenCash - alloc);

        const actualCost = notional + fee;
        const refund = alloc - actualCost;
        if (order.ownerId === 'STATE_RESERVE') {
          this.monetary.reserveCash += refund;
          ag.inventory += trade.qty;
        } else if (order.ownerId === 'EXTERNAL_TRADE') {
          this.monetary.treasuryCash += refund;
          // Exported grain leaves the domestic physical economy
        } else {
          ag.cash += refund;
          if (ag.cash < 0) {
            // Safeguard against infinitesimal rounding overhang
            this.monetary.treasuryCash += ag.cash;
            ag.cash = 0;
          }
          ag.inventory += trade.qty;
          this.monetary.treasuryCash += fee;
          this.monetary.totalFeesCollected += fee;
        }
      } else {
        order.frozenInventory = Math.max(0, order.frozenInventory - trade.qty);
        ag.frozenInventory = Math.max(0, ag.frozenInventory - trade.qty);
        ag.inventory = Math.max(0, ag.inventory - trade.qty);
        const proceeds = notional - fee;

        if (order.ownerId === 'STATE_RESERVE') {
          this.monetary.reserveCash += proceeds;
        } else if (order.ownerId === 'EXTERNAL_TRADE') {
          this.monetary.treasuryCash += proceeds;
        } else {
          ag.cash += proceeds;
          this.monetary.treasuryCash += fee;
          this.monetary.totalFeesCollected += fee;
        }
      }
    };

    const buyer = maker.side === 'BUY' ? maker : taker;
    const seller = maker.side === 'SELL' ? maker : taker;
    settleSide(buyer, true);
    settleSide(seller, false);
    for (const fn of this.tradeListenerHooks) fn(trade);
  }

  private handleSpotCancel(order: any, canceledQty: number): void {
    const ag = this.agentsById.get(order.ownerId);
    if (!ag || canceledQty <= 0) return;
    if (order.side === 'BUY') {
      const refund = order.frozenCash;
      order.frozenCash = 0;
      ag.frozenCash = Math.max(0, ag.frozenCash - refund);
      if (order.ownerId === 'STATE_RESERVE') this.monetary.reserveCash += refund;
      else if (order.ownerId === 'EXTERNAL_TRADE') this.monetary.treasuryCash += refund;
      else ag.cash += refund;
    } else {
      const rel = Math.min(order.frozenInventory, canceledQty);
      order.frozenInventory = Math.max(0, order.frozenInventory - rel);
      ag.frozenInventory = Math.max(0, ag.frozenInventory - rel);
      if (order.ownerId === 'EXTERNAL_TRADE') ag.inventory = Math.max(0, ag.inventory - rel);
    }
  }

  private handleFuturesTrade(symbol: string, trade: Trade, maker: any, taker: any): void {
    const spec = this.contracts.get(symbol);
    if (!spec) return;

    let oiDelta = 0;
    const applyLeg = (order: any, isBuyer: boolean) => {
      const ag = this.agentsById.get(order.ownerId);
      if (!ag) return;
      const qtyDelta = isBuyer ? trade.qty : -trade.qty;
      const notional = trade.price * trade.qty;
      const fee = notional * this.cfg.futuresFeeRate;

      // Release proportional frozen cash from the order back to ag.cash first
      if (order.frozenCash > 0) {
        const prevRem = trade.qty + order.remaining;
        const alloc = order.remaining === 0
          ? order.frozenCash
          : Math.min(order.frozenCash, order.frozenCash * safeDiv(trade.qty, prevRem, 1));
        order.frozenCash = Math.max(0, order.frozenCash - alloc);
        ag.frozenCash = Math.max(0, ag.frozenCash - alloc);
        ag.cash += alloc;
      }

      let pos = ag.futPositions.get(symbol);
      if (!pos) {
        pos = { symbol, qty: 0, avgEntryPrice: 0, margin: 0, realizedPnL: 0 };
        ag.futPositions.set(symbol, pos);
      }

      const oldQty = pos.qty;
      const sameDir = oldQty === 0 || (oldQty > 0 && qtyDelta > 0) || (oldQty < 0 && qtyDelta < 0);

      if (sameDir) {
        const absOld = Math.abs(oldQty);
        const absAdd = Math.abs(qtyDelta);
        const newAbs = absOld + absAdd;
        pos.avgEntryPrice = safeDiv(pos.avgEntryPrice * absOld + trade.price * absAdd, newAbs, trade.price);
        pos.qty = oldQty + qtyDelta;

        const needMargin = Math.min(ag.cash, trade.price * absAdd * spec.initialMarginRate);
        ag.cash -= needMargin;
        pos.margin += needMargin;
        this.monetary.collectToTreasury(ag, fee, 'fee');
        oiDelta += absAdd;
      } else {
        const absOld = Math.abs(oldQty);
        const closeQty = Math.min(absOld, trade.qty);
        const remOpen = trade.qty - closeQty;
        const sign = oldQty > 0 ? 1 : -1;
        const releasedMargin = closeQty === absOld ? pos.margin : pos.margin * safeDiv(closeQty, absOld, 0);
        const pnl = (trade.price - pos.avgEntryPrice) * closeQty * sign;
        const closeFee = fee * safeDiv(closeQty, trade.qty, 1);

        pos.margin = Math.max(0, pos.margin - releasedMargin);
        pos.qty = oldQty + (isBuyer ? closeQty : -closeQty);
        pos.realizedPnL += (pnl - closeFee);
        ag.realizedPnL += (pnl - closeFee);
        this.monetary.settleRealizedFuturesPnLExact(ag, releasedMargin, pnl, closeFee);
        oiDelta -= closeQty;

        if (remOpen > 0) {
          const openFee = fee - closeFee;
          const newMargin = Math.min(ag.cash, trade.price * remOpen * spec.initialMarginRate);
          ag.cash -= newMargin;
          pos.qty = isBuyer ? remOpen : -remOpen;
          pos.avgEntryPrice = trade.price;
          pos.margin = newMargin;
          this.monetary.collectToTreasury(ag, openFee, 'fee');
          oiDelta += remOpen;
        }
      }

      if (pos.qty === 0) {
        if (pos.margin > 0) {
          ag.cash += pos.margin;
          pos.margin = 0;
        }
        ag.futPositions.delete(symbol);
      }
    };

    const buyer = maker.side === 'BUY' ? maker : taker;
    const seller = maker.side === 'SELL' ? maker : taker;
    applyLeg(buyer, true);
    applyLeg(seller, false);
    // Double-sided open/close changes OI by half the sum of absolute individual leg deltas
    spec.openInterest = Math.max(0, spec.openInterest + oiDelta * 0.5);
    for (const fn of this.tradeListenerHooks) fn(trade);
  }

  private handleFuturesCancel(symbol: string, order: any, canceledQty: number): void {
    void symbol;
    const ag = this.agentsById.get(order.ownerId);
    if (!ag || canceledQty <= 0) return;
    if (order.frozenCash > 0) {
      const refund = order.frozenCash;
      order.frozenCash = 0;
      ag.frozenCash = Math.max(0, ag.frozenCash - refund);
      ag.cash += refund;
    }
  }

  /**
   * Intraday & EOD Mark-to-Market Liquidation Engine.
   * Liquidates any futures account whose equity falls below maintenance margin.
   */
  runRiskAndLiquidations(agents: readonly BaseAgent[]): number {
    const marks = this.getFuturesMarks();
    let count = 0;
    for (const ag of agents) {
      if (!ag.alive || ag.futPositions.size === 0) continue;
      let totalMaint = 0;
      for (const [sym, pos] of ag.futPositions) {
        const spec = this.contracts.get(sym);
        const m = marks.get(sym) ?? pos.avgEntryPrice;
        totalMaint += Math.abs(pos.qty) * m * (spec?.maintMarginRate ?? this.cfg.baseInitialMarginRate * this.cfg.maintMarginRatio);
      }
      const futEq = ag.getFuturesEquity(marks);
      if (futEq <= totalMaint || futEq <= 0) {
        // Cancel resting orders first to unlock frozen margin
        for (const sym of this.contractOrder) {
          this.futBooks.get(sym)?.cancelByOwner(ag.id);
        }
        const symbols = Array.from(ag.futPositions.keys());
        for (const sym of symbols) {
          const pos = ag.futPositions.get(sym);
          if (!pos || pos.qty === 0) continue;
          const closeSide: OrderSide = pos.qty > 0 ? 'SELL' : 'BUY';
          const res = this.submitFuturesOrder(ag.id, sym, closeSide, 'MARKET', Math.abs(pos.qty), undefined, {
            reduceOnly: true,
            isLiquidation: true,
          });
          // If orderbook hit limit-lock or emptied, settle remaining at current mark price with insurance backstop
          const remPos = ag.futPositions.get(sym);
          if (remPos && remPos.qty !== 0) {
            const book = this.futBooks.get(sym)!;
            const px = book.lastPrice;
            const absQ = Math.abs(remPos.qty);
            const sign = remPos.qty > 0 ? 1 : -1;
            const pnl = (px - remPos.avgEntryPrice) * absQ * sign;
            const liqFee = px * absQ * this.cfg.futuresFeeRate * 2;
            const margin = remPos.margin;
            remPos.margin = 0;
            remPos.qty = 0;
            ag.futPositions.delete(sym);
            ag.realizedPnL += (pnl - liqFee);
            this.monetary.settleRealizedFuturesPnLExact(ag, margin, pnl, liqFee);
            const spec = this.contracts.get(sym);
            if (spec) spec.openInterest = Math.max(0, spec.openInterest - absQ * 0.5);
          }
          if (res.filledQty > 0 || !ag.futPositions.has(sym)) {
            this.totalLiquidations++;
            count++;
          }
        }
      }
    }
    return count;
  }

  /** State Reserve Bureau interventions at policy floor (<0.85x) and tight ceiling (>2.50x). */
  runStateReserveIntervention(stockToUseDays: number): 'BUY' | 'SELL' | null {
    const s = this.spotBook.lastPrice;
    const floorPx = this.cfg.basePlantingCost * this.cfg.stateReserveFloorMult;
    const ceilPx = this.cfg.basePlantingCost * this.cfg.stateReserveCeilMult;

    if (s < floorPx && this.monetary.reserveCash >= floorPx * 5) {
      const qty = Math.min(
        this.cfg.stateReserveMaxDailyTrade,
        Math.floor(this.monetary.reserveCash / Math.max(1, s * 1.05))
      );
      if (qty >= 2) {
        const res = this.submitSpotOrder(this.reserveAgent.id, 'BUY', 'LIMIT', qty, round2(floorPx * 1.04), true);
        if (res.filledQty > 0) {
          this.stateReserveBuys++;
          return 'BUY';
        }
      }
    } else if (
      s > ceilPx &&
      stockToUseDays <= this.cfg.stateReserveTightStuDays &&
      this.reserveAgent.availableInventory >= 2
    ) {
      const qty = Math.min(this.cfg.stateReserveMaxDailyTrade, Math.floor(this.reserveAgent.availableInventory));
      const res = this.submitSpotOrder(this.reserveAgent.id, 'SELL', 'LIMIT', qty, round2(ceilPx * 0.96), true);
      if (res.filledQty > 0) {
        this.stateReserveSells++;
        return 'SELL';
      }
    }
    return null;
  }

  /** Executes daily import/export parity trades against macro treasury (closed-loop). */
  runExternalTradeValve(importQty: number, exportQty: number): { imported: number; exported: number } {
    let imported = 0;
    let exported = 0;
    const s = this.spotBook.lastPrice;
    const downLim = this.spotBook.limitDownTicks != null ? this.spotBook.fromTicks(this.spotBook.limitDownTicks) : s * 0.95;
    const upLim = this.spotBook.limitUpTicks != null ? this.spotBook.fromTicks(this.spotBook.limitUpTicks) : s * 1.05;
    if (importQty > 0) {
      const px = Math.max(downLim, round2(s * 0.98));
      const res = this.submitSpotOrder(this.externalAgent.id, 'SELL', 'LIMIT', importQty, px, true);
      imported = res.filledQty;
      this.totalImports += imported;
    }
    if (exportQty > 0) {
      const px = Math.min(upLim, round2(s * 1.02));
      const res = this.submitSpotOrder(this.externalAgent.id, 'BUY', 'LIMIT', exportQty, px, true);
      exported = res.filledQty;
      this.totalExports += exported;
    }
    return { imported, exported };
  }

  /**
   * End-of-day exchange duties:
   * 1) Record spot history
   * 2) Update settlement prices & stepped margin brakes
   * 3) Process expiring contracts (physical delivery + cash settlement) & roll new contracts
   */
  onDayEnd(day: number, agents: readonly BaseAgent[]): DeliveryRecord[] {
    this.spotDailyCloses.push(this.spotBook.lastPrice);
    this.spotDailyVwaps.push(this.spotBook.vwap());
    if (this.spotDailyCloses.length > 30) this.spotDailyCloses.shift();
    if (this.spotDailyVwaps.length > 30) this.spotDailyVwaps.shift();

    const expired: DeliveryRecord[] = [];
    const activeCopy = [...this.contractOrder];

    for (const sym of activeCopy) {
      const spec = this.contracts.get(sym)!;
      const book = this.futBooks.get(sym)!;
      const close = book.lastPrice;
      spec.settlementPrice = round2(book.dayVolume > 0 ? book.vwap() : close);
      spec.prevSettlement = spec.settlementPrice;

      // Stepped Margin Brake on consecutive same-direction limit hits
      const upLimit = book.isAtLimitUp();
      const dnLimit = book.isAtLimitDown();
      if (upLimit) {
        spec.consecutiveLimitUpDays++;
        spec.consecutiveLimitDownDays = 0;
        spec.normalDaysSinceBrake = 0;
      } else if (dnLimit) {
        spec.consecutiveLimitDownDays++;
        spec.consecutiveLimitUpDays = 0;
        spec.normalDaysSinceBrake = 0;
      } else {
        spec.consecutiveLimitUpDays = 0;
        spec.consecutiveLimitDownDays = 0;
        spec.normalDaysSinceBrake++;
      }

      if (spec.consecutiveLimitUpDays >= 2 || spec.consecutiveLimitDownDays >= 2) {
        if (spec.marginStepIndex < this.cfg.steppedMarginRates.length - 1) {
          spec.marginStepIndex++;
          spec.initialMarginRate = this.cfg.steppedMarginRates[spec.marginStepIndex];
          spec.maintMarginRate = spec.initialMarginRate * this.cfg.maintMarginRatio;
          this.marginBrakeTriggers++;
        }
        spec.consecutiveLimitUpDays = 0;
        spec.consecutiveLimitDownDays = 0;
      } else if (spec.marginStepIndex > 0 && spec.normalDaysSinceBrake >= 3) {
        spec.marginStepIndex--;
        spec.initialMarginRate = this.cfg.steppedMarginRates[spec.marginStepIndex];
        spec.maintMarginRate = spec.initialMarginRate * this.cfg.maintMarginRatio;
        spec.normalDaysSinceBrake = 0;
      }

      // Expiration & Delivery
      if (day >= spec.expiryDay) {
        expired.push(this.settleExpiredContract(day, spec, book, agents));
        const maxExpiry = Math.max(...this.getActiveContracts().map(c => c.expiryDay), day);
        this.listNewContract(day, maxExpiry + this.cfg.contractCycleDays, this.spotBook.lastPrice);
      }
    }

    this.sortActiveContracts();
    return expired;
  }

  private settleExpiredContract(
    day: number,
    spec: FuturesContractSpec,
    book: OrderBook,
    agents: readonly BaseAgent[]
  ): DeliveryRecord {
    // Cancel all resting orders on expiring contract
    for (const ag of agents) {
      book.cancelByOwner(ag.id);
    }

    // Delivery price = recent N-day average spot price (ensures basis converges to ~0)
    const n = Math.min(this.cfg.deliveryAvgDays, this.spotDailyCloses.length);
    let sum = 0;
    for (let i = this.spotDailyCloses.length - n; i < this.spotDailyCloses.length; i++) {
      sum += this.spotDailyVwaps[i] || this.spotDailyCloses[i];
    }
    const settlePx = round2(n > 0 ? sum / n : this.spotBook.lastPrice);
    const spotClose = this.spotBook.lastPrice;
    const lastFutPx = book.lastPrice;
    const basisErrorPct = safeDiv(Math.abs(lastFutPx - spotClose), Math.max(0.01, spotClose), 0) * 100;

    // Pair physical deliveries (short sellers with actual grain deliver directly to longs)
    const longs: { ag: BaseAgent; qty: number }[] = [];
    const shorts: { ag: BaseAgent; qty: number }[] = [];
    for (const ag of agents) {
      const pos = ag.futPositions.get(spec.symbol);
      if (!pos || pos.qty === 0) continue;
      if (pos.qty > 0) longs.push({ ag, qty: pos.qty });
      else shorts.push({ ag, qty: Math.abs(pos.qty) });
    }

    let physicalDeliveredQty = 0;
    let lIdx = 0;
    for (const s of shorts) {
      const deliverable = Math.min(s.qty, Math.floor(s.ag.availableInventory));
      let rem = deliverable;
      while (rem > 0 && lIdx < longs.length) {
        const l = longs[lIdx];
        const payCap = Math.floor(l.ag.cash / Math.max(0.1, settlePx * 0.99));
        const take = Math.min(rem, l.qty, Math.max(0, payCap));
        if (take <= 0) {
          lIdx++;
          continue;
        }
        // Physical grain moves short -> long; settlePx payment moves long -> short
        s.ag.inventory = Math.max(0, s.ag.inventory - take);
        l.ag.inventory += take;
        const cashVal = take * settlePx;
        l.ag.cash -= cashVal;
        s.ag.cash += cashVal;
        physicalDeliveredQty += take;
        rem -= take;
        l.qty -= take;
        if (l.qty === 0) lIdx++;
      }
    }

    // Settle all remaining futures positions cleanly in cash at delivery settlement price
    let cashSettledQty = 0;
    for (const ag of agents) {
      const pos = ag.futPositions.get(spec.symbol);
      if (!pos || pos.qty === 0) continue;
      const absQ = Math.abs(pos.qty);
      const sign = pos.qty > 0 ? 1 : -1;
      const pnl = (settlePx - pos.avgEntryPrice) * absQ * sign;
      const margin = pos.margin;
      pos.margin = 0;
      pos.qty = 0;
      ag.futPositions.delete(spec.symbol);
      ag.realizedPnL += pnl;
      this.monetary.settleRealizedFuturesPnLExact(ag, margin, pnl, 0);
      cashSettledQty += absQ;
    }

    spec.active = false;
    spec.openInterest = 0;
    spec.lastExpiredBasisErr = basisErrorPct;
    const rec: DeliveryRecord = {
      day,
      symbol: spec.symbol,
      lastFutPrice: lastFutPx,
      settlementPrice: settlePx,
      spotClose,
      basisErrorPct: Math.round(basisErrorPct * 1000) / 1000,
      physicalDeliveredQty,
      cashSettledQty: Math.round(cashSettledQty * 0.5),
    };
    this.deliveryRecords.push(rec);
    return rec;
  }
}
