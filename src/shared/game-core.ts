// Authoritative, DOM-free Game Core for 《农业模拟 PRO 3D 云端版》
// Runs inside Cloudflare Durable Objects AND Node.js tests.
// Preserves 100% of v5.1.0 gameplay mechanics + adds granular Dirty Delta Tracking.

import {
  ACHIEVEMENTS_DEF,
  ADMIN_PASSWORD,
  CROPS_CONFIG,
  DAILY_HEADLINES,
  DAILY_TASKS_POOL,
  DAY_DURATION_REAL_SEC,
  FARM_PAGE_SIZE,
  INITIAL_UNLOCKED_PLOTS,
  MACRO_EVENTS,
  MARKETS_CONFIG,
  ORDER_CLIENTS,
  PRICING_FACTORS,
  PROCESSED_GOODS_CONFIG,
  QUALITY_RANKS,
  SEASONS,
  SUPPLIES_CONFIG,
  TOTAL_PLOTS,
  UPGRADES_CONFIG,
  WEATHERS,
  getAllFuturesProductIds,
  getAllMarketProductIds,
  getItemUnitWeight,
  getMarketUnit,
  getProductConfig,
  getProductName,
  getQualityGrade,
  getSupplyDef,
  isSeedItem,
  isSupplyItem,
  isToolItem,
  type UpgradeConfig,
  type WeatherDef
} from './config.js';
import type {
  CompactMarketTick,
  OrderBookSnapshot,
  PlotState,
  SubscriptionState,
  ToastNotice,
  WarehouseItem,
  WorkerRuntimeState
} from './protocol.js';
import '../../js/matching-engine.js';

// Ensure globals expected by js/matching-engine.js exist in Worker / Node runtime
const g = globalThis as Record<string, any>;
g.MARKETS_CONFIG = MARKETS_CONFIG;
g.CROPS_CONFIG = CROPS_CONFIG;
g.SEASONS = SEASONS;

const MultiAgentMarketCtor = g.MultiAgentMarket;
const EXCHANGE_FEES = g.EXCHANGE_FEES;
const FUTURES_DELIVERY_CYCLE_DAYS: number = Number(g.FUTURES_DELIVERY_CYCLE_DAYS) || 30;
const ALL_SEED_PRODUCT_IDS: string[] = Array.isArray(g.ALL_SEED_PRODUCT_IDS)
  ? [...g.ALL_SEED_PRODUCT_IDS]
  : SUPPLIES_CONFIG.seeds.map(s => s.id);
const DEFAULT_SIM_CONFIG = g.DEFAULT_SIM_CONFIG || {
  seedDropProb0: 0.35,
  seedDropProb1: 0.45,
  seedDropProb2: 0.20,
  cropDeathBaseProb: 0.03,
  cropDeathStressBonus: 0.06,
  cropDeathMaxProb: 0.35,
  futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS,
  closedProducts: [...ALL_SEED_PRODUCT_IDS]
};
const getNextUnifiedDeliveryDayFn: (today: number) => number =
  typeof g.getNextUnifiedDeliveryDay === 'function'
    ? g.getNextUnifiedDeliveryDay
    : (today: number) => (Math.floor(Math.max(1, Math.floor(Number(today) || 1)) / 30) + 1) * 30;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function formatGameTime(t: { year: number; seasonIndex: number; day: number; hour: number; minute: number }): string {
  const pad = (x: number) => (x < 10 ? '0' + x : String(x));
  return `${SEASONS[t.seasonIndex]} D${t.day} ${pad(t.hour)}:${pad(t.minute)}`;
}

export class AuthoritativeGameCore {
  saveVersion = 6.0;
  dayDurationRealSec = DAY_DURATION_REAL_SEC;
  timeSpeedMultiplier = 1; // 1 | 2 | 4 | 0
  currentSpotMarketId: 'local' | 'city' | 'port' | 'factory' = 'local';
  currentSpotCategory = 'agri';
  currentSpotProductId = 'wheat';
  currentFutureProductId = 'wheat';
  activeSpotLevels = 50;
  activeFutLevels = 50;
  rev = 1;

  state: Record<string, any>;
  multiAgentMarket: any = null;
  workers: WorkerRuntimeState[] = [];
  workerCoords = new Map<string, [number, number]>(); // server-side approximate pos for timing
  private _minuteFrac = 0;
  private _lastMarketTickAt = 0;
  private _lastWorkerScanAt = 0;
  private _lastSyncFlushAt = 0;

  // Delta-sync dirty trackers
  dirtySlices = new Set<string>();
  dirtyPlots = new Set<number>();
  dirtyWorkers = new Set<string>();
  pendingNotices: ToastNotice[] = [];
  bookDirtyKeys = new Set<string>();
  storageDirty = false;
  heavyDirty = false; // triggers SQLite full checkpoint

  constructor(savedState?: Record<string, any> | null, opts?: { skipMarketBootstrap?: boolean; agentsState?: any[] | null }) {
    this.state = savedState ? this.migrateState(savedState) : this.getInitialState();
    this.ensureProgression();
    if (!this.state.orders?.length) this.generateDailyOrders();
    if (!this.state.futures?.quotes || Object.keys(this.state.futures.quotes).length === 0) {
      this.generateDailyFuturesContracts();
    }
    this.rebuildWorkers();
    if (!opts?.skipMarketBootstrap && MultiAgentMarketCtor) {
      this.initMarket(opts?.agentsState || null);
    }
  }

  initMarket(agentsState?: any[] | null): void {
    if (!MultiAgentMarketCtor) return;
    try {
      this.multiAgentMarket = new MultiAgentMarketCtor(this);
      this.multiAgentMarket.bootstrap(16);
      if (Array.isArray(agentsState) && agentsState.length > 0) {
        this.multiAgentMarket.importAgentsState?.(agentsState);
      }
      this.multiAgentMarket.enforceClosedProducts?.();
      this._syncSpotOrdersState();
      this._syncFuturesOrdersState();
      this.addLog(`云端多智能体撮合引擎已启动：240 位真实金融交易者（12类角色）· ${getAllMarketProductIds().length} 种商品 · 4 大区域市场 · 最高500档深度。`);
    } catch (e) {
      console.error('MultiAgentMarket init failed:', e);
    }
  }

  isProductMarketClosed(prodId: string): boolean {
    if (!prodId) return false;
    const list = this.state?.simConfig?.closedProducts;
    if (!Array.isArray(list)) return ALL_SEED_PRODUCT_IDS.includes(prodId);
    return list.includes(prodId);
  }

  getNextUnifiedDeliveryDay(today?: number): number {
    return getNextUnifiedDeliveryDayFn(today != null ? today : (this.state?.time?.totalDaysPassed || 1));
  }

  rollHarvestSeedDrop(): number {
    const cfg = this.state?.simConfig || DEFAULT_SIM_CONFIG;
    const p0 = Math.max(0, Number(cfg.seedDropProb0) || 0);
    const p1 = Math.max(0, Number(cfg.seedDropProb1) || 0);
    const p2 = Math.max(0, Number(cfg.seedDropProb2) || 0);
    const sum = p0 + p1 + p2;
    if (sum <= 0) return 0;
    const r = Math.random() * sum;
    if (r < p0) return 0;
    if (r < p0 + p1) return 1;
    return 2;
  }

  calcDailyCropDeathProb(plot: PlotState, weather: WeatherDef): number {
    const cfg = this.state?.simConfig || DEFAULT_SIM_CONFIG;
    const base = clamp(Number(cfg.cropDeathBaseProb ?? 0.03), 0, 1);
    const stress = clamp(Number(cfg.cropDeathStressBonus ?? 0.06), 0, 1);
    const maxP = clamp(Math.max(base, Number(cfg.cropDeathMaxProb ?? 0.35)), 0, 1);
    if (base <= 0 && stress <= 0) return 0;
    let p = base;
    if ((plot?.soilWater ?? 50) < 15) p += stress;
    if ((plot?.pests ?? 0) > 60) p += stress;
    const wName = String(weather?.name || '');
    if (wName.includes('干旱') || wName.includes('暴雨')) p += stress * 0.5;
    return clamp(p, 0, maxP);
  }

  // Compatibility helpers called by js/matching-engine.js
  getAllMarketProductIds(): string[] { return getAllMarketProductIds(); }
  getAllFuturesProductIds(): string[] { return getAllFuturesProductIds(); }
  isSupplyItem(id: string): boolean { return isSupplyItem(id); }

  getRawMarketPrice(prodId: string): number {
    const cfg = getProductConfig(prodId) as any;
    if (cfg && typeof cfg.basePrice === 'number') return cfg.basePrice;
    if (cfg && typeof cfg.price === 'number') return cfg.price;
    return 10;
  }

  getRecipeInputCost(recipeId: string): number {
    const r = PROCESSED_GOODS_CONFIG[recipeId];
    if (!r) return 0;
    let total = 0;
    for (const [k, qty] of Object.entries(r.input)) {
      total += this.getRawMarketPrice(k) * qty;
    }
    return total;
  }

  getProductEconomicBasePrice(prodId: string): number {
    const r = PROCESSED_GOODS_CONFIG[prodId];
    if (r) {
      const inputCost = this.getRecipeInputCost(prodId);
      return round2(Math.max(0.5, inputCost / r.outputYield + Math.max(1, r.processDays * 1.8)) * 1.18);
    }
    return this.getRawMarketPrice(prodId);
  }

  // Callbacks invoked by MultiAgentMarket
  onAgentLiquidation(ev: any): void {
    this.addNews('强平快讯', `${ev.agentName || ev.agentId} 期货 ${getProductName(ev.productId)} 触发爆仓强平`);
    this.markDirty('news');
  }
  onAgentBankrupt(ev: any): void {
    this.addNews('破产公告', `${ev.agentName || ev.agentId} 权益耗尽破产淘汰，全部挂单已撤销`);
    this.markDirty('news');
  }
  onAgentDelivery(ev: any): void {
    if (ev.type === 'DEFAULT' || ev.defaulted) {
      this.addNews('交割违约', `${ev.agentName || ev.agentId} ${getProductName(ev.productId)} 到期违约强平，罚收 5% 强平费`);
      this.markDirty('news');
    }
  }

  onPlayerSpotFill(fill: any, marketIdArg?: string, prodIdArg?: string, orderArg?: any, role?: string): void {
    const order = orderArg || fill.takerOrder || {};
    const marketId = marketIdArg || order.marketId || fill.marketId || this.currentSpotMarketId;
    const prodId = prodIdArg || order.productId || fill.productId;
    const mCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];
    const side = order.side || fill.side;
    const qty = Number(fill.qty) || 0;
    const px = Number(fill.price) || 0;
    if (qty <= 0) return;

    const gross = px * qty;
    const isMaker = role === 'maker' || !!fill.isMaker;
    const feeRate = isMaker ? EXCHANGE_FEES.spot.maker : EXCHANGE_FEES.spot.taker;
    const fee = gross * feeRate;
    const transport = gross * mCfg.transportCostRate;

    if (side === 'buy') {
      const totalCost = gross + fee + transport;
      const usedFrozen = Math.min(order.remainingFrozenCash || 0, totalCost);
      order.remainingFrozenCash = Math.max(0, (order.remainingFrozenCash || 0) - usedFrozen);
      const extraCash = totalCost - usedFrozen;
      if (extraCash > 0) this.state.cash = Math.max(0, this.state.cash - extraCash);
      this.state.finance.totalExpense += totalCost;
      this.addWarehouseItem(prodId, qty, 80, '标准', true);
      if ((order.remaining || 0) <= 0 && (order.remainingFrozenCash || 0) > 0) {
        this.state.cash = round2(this.state.cash + order.remainingFrozenCash);
        order.remainingFrozenCash = 0;
      }
    } else {
      const relStock = Math.min(qty, Number(order.reservedStockQty) || 0);
      if (relStock > 0) {
        this._unreserveWarehouseItem(prodId, relStock);
        order.reservedStockQty = Math.max(0, (Number(order.reservedStockQty) || 0) - relStock);
      }
      const net = Math.max(0, gross - fee - transport);
      this.consumeWarehouseItem(prodId, qty, false);
      this.state.cash += net;
      this.state.finance.totalRevenue += net;
      this.recordProgress('sold', qty);
    }

    const isMakerFill = fill.makerOwnerId === 'PLAYER';
    const cpId = isMakerFill ? fill.takerOwnerId : fill.makerOwnerId;
    const cpName = isMakerFill
      ? (fill.takerName || this.multiAgentMarket?.getParticipantName?.(cpId) || '市场对手方')
      : (fill.makerName || this.multiAgentMarket?.getParticipantName?.(cpId) || '市场对手方');
    const cpRole = isMakerFill
      ? (fill.takerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(cpId) || '')
      : (fill.makerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(cpId) || '');
    const fillRec = {
      id: fill.tradeId || `SF_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      marketId,
      productId: prodId,
      side,
      price: round2(px),
      qty,
      fee: round2(fee + transport),
      counterparty: cpName,
      counterpartyId: cpId,
      counterpartyRole: cpRole,
      makerOrderId: fill.makerOrderId || '',
      takerOrderId: fill.takerOrderId || '',
      matchType: fill.matchType || 'CLOB',
      time: formatGameTime(this.state.time),
      ts: Date.now()
    };
    this.state.spotFills.unshift(fillRec);
    if (this.state.spotFills.length > 80) this.state.spotFills.length = 80;

    this._syncSpotOrdersState();
    this.markDirty('cash', 'warehouse', 'finance', 'spotFills', 'spotOrders', 'progression');
    const remHint = (order.remaining || 0) > 0 && order.type === 'MARKET' ? `（余 ${order.remaining} 继续吃单）` : '';
    this.notify(
      `${side === 'buy' ? '买入' : '卖出'}成交：${getProductName(prodId)} ${qty}${getMarketUnit(prodId)} @ ¥${px.toFixed(2)}（对手：${cpName}）${remHint}`,
      'success',
      'coin'
    );
  }

  onPlayerSpotOrderDone(order: any, reason?: string): void {
    const refund = Number(order.remainingFrozenCash) || 0;
    if (order.side === 'buy' && refund > 0) {
      this.state.cash = round2(this.state.cash + refund);
      order.remainingFrozenCash = 0;
    } else if (order.side === 'sell') {
      const rel = order.reservedStockQty != null ? Number(order.reservedStockQty) : (Number(order.remaining) || 0);
      if (rel > 0) {
        this._unreserveWarehouseItem(order.productId, rel);
        order.reservedStockQty = 0;
      }
    }
    this._syncSpotOrdersState();
    this.markDirty('cash', 'warehouse', 'spotOrders');
    if (reason === 'STP') {
      this.notify(`自成交防范(STP)：已撤回挂单 ${order.orderId}`, 'warn', 'click');
    }
  }

  onPlayerStopTriggered(_kind: string, st: any, refPx: number): void {
    this.notify(`条件单触发：${getProductName(st.productId)} @ ¥${Number(refPx).toFixed(2)}`, 'warn', 'click');
    this._syncSpotOrdersState();
    this._syncFuturesOrdersState();
    this.markDirty('spotOrders', 'futures');
  }

  onPlayerFuturesFill(fill: any, prodIdArg?: string, orderArg?: any, role?: string): void {
    const order = orderArg || fill.takerOrder || {};
    const prodId = prodIdArg || order.productId || fill.productId;
    const qty = Number(fill.qty) || 0;
    const px = Number(fill.price) || 0;
    if (qty <= 0) return;

    const isMaker = role === 'maker' || !!fill.isMaker;
    const isLiq = !!order.isLiquidation;
    const isDeliveryLiq = !!order.isDeliveryLiquidation;
    const feeRate = order.feeRateOverride != null
      ? Number(order.feeRateOverride)
      : (isLiq ? EXCHANGE_FEES.futures.liquidation : (isMaker ? EXCHANGE_FEES.futures.maker : EXCHANGE_FEES.futures.taker));
    const notional = px * qty;
    const fee = notional * feeRate;
    const marginRate = clamp(Number(order.marginRate) || 0.1, 0.03, 0.5);
    const maintRate = Math.max(0.03, +(marginRate * 0.65).toFixed(4));
    const deliveryDay = this.getNextUnifiedDeliveryDay(this.state.time.totalDaysPassed);
    const deliveryDays = Math.max(1, deliveryDay - this.state.time.totalDaysPassed);

    if (order.positionAction === 'close') {
      this._applyFuturesCloseFill(
        prodId,
        order.side === 'sell' ? 'long' : 'short',
        qty,
        px,
        fee,
        order.targetPositionId,
        { isLiquidation: isLiq, isDeliveryLiquidation: isDeliveryLiq, isCrossLiq: !!order.isCrossLiq }
      );
    } else {
      const needMargin = notional * marginRate;
      const usedFrozen = Math.min(order.remainingFrozenCash || 0, needMargin + fee);
      order.remainingFrozenCash = Math.max(0, (order.remainingFrozenCash || 0) - usedFrozen);
      const extra = needMargin + fee - usedFrozen;
      if (extra > 0) this.state.cash = Math.max(0, this.state.cash - extra);
      this.state.finance.totalExpense += fee;
      if ((order.remaining || 0) <= 0 && (order.remainingFrozenCash || 0) > 0) {
        this.state.cash = round2(this.state.cash + order.remainingFrozenCash);
        order.remainingFrozenCash = 0;
      }

      const side: 'long' | 'short' = order.side === 'buy' ? 'long' : 'short';
      const transferStock = side === 'short' ? Math.min(qty, order.reservedStockQty || 0) : 0;
      if (transferStock > 0) {
        order.reservedStockQty = Math.max(0, (order.reservedStockQty || 0) - transferStock);
      }
      const existing = this.state.futures.positions.find(
        (p: any) => !p.liquidating && p.productId === prodId && p.side === side && p.deliveryDay === deliveryDay && Math.abs(p.marginRate - marginRate) < 0.0001
      );
      if (existing) {
        const total = existing.contracts + qty;
        existing.entryPrice = round2((existing.entryPrice * existing.contracts + px * qty) / total);
        existing.contracts = total;
        existing.margin = round2(existing.margin + needMargin);
        existing.reservedStockQty = (existing.reservedStockQty || 0) + transferStock;
        existing.liqPrice = this.calculateLiquidationPrice(side, existing.entryPrice, existing.marginRate, existing.maintenanceMarginRate);
      } else {
        this.state.futures.positions.push({
          id: `FP_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          contractId: `FUT_${prodId}`,
          productId: prodId,
          side,
          contracts: qty,
          lockedContracts: 0,
          reservedStockQty: transferStock,
          entryPrice: round2(px),
          margin: round2(needMargin),
          marginRate,
          maintenanceMarginRate: maintRate,
          deliveryDays,
          deliveryDay,
          status: 'open',
          liqPrice: this.calculateLiquidationPrice(side, px, marginRate, maintRate)
        });
      }
    }

    const isMakerFill = fill.makerOwnerId === 'PLAYER';
    const cpId = isMakerFill ? fill.takerOwnerId : fill.makerOwnerId;
    const cpName = isMakerFill
      ? (fill.takerName || this.multiAgentMarket?.getParticipantName?.(cpId) || '市场对手方')
      : (fill.makerName || this.multiAgentMarket?.getParticipantName?.(cpId) || '市场对手方');
    const cpRole = isMakerFill
      ? (fill.takerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(cpId) || '')
      : (fill.makerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(cpId) || '');
    this.state.futures.fills.unshift({
      id: fill.tradeId || `FF_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: prodId,
      side: order.side,
      action: isLiq ? 'liquidation' : (order.positionAction || 'open'),
      price: round2(px),
      qty,
      fee: round2(fee),
      tag: isDeliveryLiq ? '交割强平' : (isLiq ? '强平' : (fill.positionActionTag || '')),
      counterparty: cpName,
      counterpartyId: cpId,
      counterpartyRole: cpRole,
      makerOrderId: fill.makerOrderId || '',
      takerOrderId: fill.takerOrderId || '',
      matchType: fill.matchType || 'CLOB',
      time: formatGameTime(this.state.time),
      ts: Date.now()
    });
    if (this.state.futures.fills.length > 80) this.state.futures.fills.length = 80;

    this._syncFuturesOrdersState();
    this.markDirty('cash', 'futures', 'finance', 'warehouse');
    const label = isDeliveryLiq ? '交割强平' : (isLiq ? '强平' : (order.positionAction === 'close' ? '平仓' : '开仓'));
    const remHint = (order.remaining || 0) > 0 && order.type === 'MARKET' ? `（余 ${order.remaining}kg 继续吃单）` : '';
    this.notify(
      `期货${label}成交：${getProductName(prodId)} ${qty}kg @ ¥${px.toFixed(2)}（对手：${cpName}）${remHint}`,
      isLiq ? 'warn' : 'success',
      isLiq ? 'error' : 'coin'
    );
  }

  onPlayerFuturesOrderDone(order: any): void {
    const refund = Number(order.remainingFrozenCash) || 0;
    if (refund > 0) {
      this.state.cash = round2(this.state.cash + refund);
      order.remainingFrozenCash = 0;
    }
    const remStock = Number(order.reservedStockQty) || 0;
    if (remStock > 0) {
      this._unreserveWarehouseItem(order.productId, remStock);
      order.reservedStockQty = 0;
    }
    if (order.positionAction === 'close' && order.remaining > 0 && order.targetPositionId) {
      const pos = this.state.futures.positions.find((p: any) => p.id === order.targetPositionId);
      if (pos) pos.lockedContracts = Math.max(0, (pos.lockedContracts || 0) - order.remaining);
    }
    this._syncFuturesOrdersState();
    this.markDirty('cash', 'futures', 'warehouse');
  }

  private _applyFuturesCloseFill(
    prodId: string,
    posSide: 'long' | 'short',
    qty: number,
    closePx: number,
    fee: number,
    targetId?: string,
    opts: { isLiquidation?: boolean; isDeliveryLiquidation?: boolean; isCrossLiq?: boolean } = {}
  ): void {
    let rem = qty;
    const isCross = !!opts.isCrossLiq || this.state.futures.marginMode === 'cross';
    const positions = this.state.futures.positions;
    const candidates = positions.filter((p: any) => (targetId ? p.id === targetId : p.productId === prodId && p.side === posSide));
    const totalClose = Math.min(qty, candidates.reduce((s: number, p: any) => s + (Number(p.contracts) || 0), 0)) || qty;
    for (const pos of candidates) {
      if (rem <= 0) break;
      const take = Math.min(rem, pos.contracts);
      const frac = take / Math.max(1, pos.contracts);
      const relMargin = pos.margin * frac;
      const sliceFee = fee * (take / Math.max(1, totalClose));
      const pnl = posSide === 'long' ? (closePx - pos.entryPrice) * take : (pos.entryPrice - closePx) * take;
      const netDelta = relMargin + pnl - sliceFee;

      if (opts.isLiquidation) {
        const feeInt = Math.round(sliceFee);
        this.state.futures.insuranceFund = (this.state.futures.insuranceFund || 500000) + feeInt;
        if (opts.isDeliveryLiquidation) {
          if (netDelta >= 0) {
            this.state.cash = round2(this.state.cash + netDelta);
          } else {
            const shortfall = Math.abs(netDelta);
            const fromCash = Math.min(this.state.cash, shortfall);
            this.state.cash = round2(Math.max(0, this.state.cash - fromCash));
            if (shortfall - fromCash > 0) {
              this.state.futures.insuranceFund = Math.max(0, this.state.futures.insuranceFund - (shortfall - fromCash));
            }
          }
        } else if (isCross) {
          const nextCash = this.state.cash + netDelta;
          if (nextCash < 0) {
            this.state.cash = 0;
            this.state.futures.insuranceFund = Math.max(0, this.state.futures.insuranceFund - Math.abs(nextCash));
          } else {
            this.state.cash = round2(nextCash);
          }
        } else {
          if (netDelta < 0) {
            this.state.futures.insuranceFund = Math.max(0, this.state.futures.insuranceFund - Math.abs(netDelta));
          } else {
            this.state.cash = round2(this.state.cash + netDelta);
          }
        }
      } else if (isCross) {
        this.state.cash = Math.max(0, round2(this.state.cash + netDelta));
      } else {
        this.state.cash = round2(this.state.cash + Math.max(0, netDelta));
      }

      if (pnl >= 0) this.state.finance.totalRevenue += pnl;
      else this.state.finance.totalExpense += Math.abs(pnl);
      this.state.finance.totalExpense += sliceFee;
      if (posSide === 'short') {
        const relStock = Math.min(take, pos.reservedStockQty || 0);
        if (relStock > 0) {
          this._unreserveWarehouseItem(prodId, relStock);
          pos.reservedStockQty = Math.max(0, (pos.reservedStockQty || 0) - relStock);
        }
      }
      pos.contracts -= take;
      pos.margin = Math.max(0, pos.margin - relMargin);
      pos.lockedContracts = Math.max(0, (pos.lockedContracts || 0) - take);
      rem -= take;
    }
    this.state.futures.positions = positions.filter((p: any) => p.contracts > 0);
    this.markDirty('warehouse');
  }

  // Dirty helpers
  markDirty(...slices: string[]): void {
    for (const s of slices) this.dirtySlices.add(s);
    this.storageDirty = true;
    this.heavyDirty = true;
  }

  notify(msg: string, type: ToastNotice['type'] = 'info', sfx?: ToastNotice['sfx'], plotId?: number): void {
    this.pendingNotices.push({ msg, type, sfx, plotId });
    if (this.pendingNotices.length > 16) this.pendingNotices.shift();
  }

  getInitialState(): Record<string, any> {
    return {
      time: { year: 1, seasonIndex: 0, day: 1, hour: 8, minute: 0, totalDaysPassed: 1, lastRealTimestamp: Date.now() },
      cash: 500,
      playerCanPlant: true,
      simConfig: { ...DEFAULT_SIM_CONFIG, futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS, closedProducts: [...ALL_SEED_PRODUCT_IDS] },
      weather: { ...WEATHERS[0] },
      weatherForecast: [{ ...WEATHERS[0] }, { ...WEATHERS[1] }, { ...WEATHERS[2] }],
      plots: this.createInitialPlots(TOTAL_PLOTS, INITIAL_UNLOCKED_PLOTS),
      warehouse: {
        maxWeight: 600,
        maxSlots: 14,
        capacityUpgradeCap: 1000000,
        items: [
          { id: 'init_item_1', cropId: 'water_bucket', quantity: 20, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
          { id: 'init_item_2', cropId: 'fertilizer_pack', quantity: 10, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
          { id: 'init_item_3', cropId: 'weed_tool', quantity: 15, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
          { id: 'init_item_4', cropId: 'pest_spray', quantity: 10, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
          { id: 'init_seed_1', cropId: 'seed_wheat', quantity: 16, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
          { id: 'init_seed_2', cropId: 'seed_corn', quantity: 10, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 }
        ]
      },
      markets: this.createInitialMarkets(),
      spotLimitOrders: [],
      spotStopOrders: [],
      spotFills: [],
      futures: {
        available: [],
        holdings: [],
        quotes: {},
        positions: [],
        openOrders: [],
        stopOrders: [],
        fills: [],
        insuranceFund: 500000,
        cashSettlement: 0,
        marginMode: 'isolated'
      },
      orders: [],
      workshop: { level: 1, maxSlots: 1, batchSize: 1, speedMultiplier: 1, efficiency: 1, runningLines: [] },
      upgrades: JSON.parse(JSON.stringify(UPGRADES_CONFIG)),
      workerUpgrades: {
        water: { level: 1 },
        weed: { level: 1 },
        fertilize: { level: 1 },
        pest: { level: 1 },
        planter_1: { level: 1, assignedCrop: 'wheat', assignedRows: 'all' },
        planter_2: { level: 1, assignedCrop: 'corn', assignedRows: 'all' },
        planter_3: { level: 1, assignedCrop: 'tomato', assignedRows: 'all' },
        planter_4: { level: 1, assignedCrop: 'strawberry', assignedRows: 'all' },
        planter_5: { level: 1, assignedCrop: 'potato', assignedRows: 'all' },
        harvester_1: { level: 1, assignedRows: 'all' },
        harvester_2: { level: 1, assignedRows: 'all' },
        harvester_3: { level: 1, assignedRows: 'all' },
        harvester_4: { level: 1, assignedRows: 'all' },
        harvester_5: { level: 1, assignedRows: 'all' }
      },
      finance: { totalRevenue: 0, totalExpense: 0, yesterdayStorageCost: 0 },
      logs: [],
      news: [],
      marketFactors: {},
      progression: {
        level: 1,
        xp: 0,
        xpToNext: 500,
        daily: { harvested: 0, sold: 0, processed: 0, orders: 0 },
        lifetime: { harvested: 0, sold: 0, processed: 0, orders: 0, upgrades: 0 },
        dailyTasks: [],
        achievements: [],
        event: null
      }
    };
  }

  createInitialPlots(total: number, initialUnlocked: number): PlotState[] {
    const plots: PlotState[] = [];
    for (let i = 0; i < total; i++) {
      plots.push({
        id: i,
        unlocked: i < initialUnlocked,
        crop: null,
        soilFertility: 80,
        soilWater: 65,
        weeds: 0,
        pests: 0,
        consecutiveCropsCount: 0,
        lastHarvestedCropId: null
      });
    }
    return plots;
  }

  createInitialMarkets(): Record<string, any> {
    const data: Record<string, any> = {};
    const allProducts = getAllMarketProductIds();
    for (const m of MARKETS_CONFIG) {
      const mData: Record<string, any> = {
        klineHistory: {}, currentPrices: {}, yesterdayPrices: {}, quotasLeft: {},
        status: {}, demandPressure: {}, supplyPressure: {}, dailyBuyVolume: {},
        dailySellVolume: {}, rejectReason: {}, trendBias: {}, volatilityBoost: {},
        marketCategory: {}
      };
      for (const prodId of allProducts) {
        const cfg = getProductConfig(prodId) as any;
        const base = cfg?.basePrice || cfg?.price || 10;
        const regionBias = m.id === 'port' ? 1.04 : m.id === 'city' ? 1.02 : m.id === 'factory' ? 1.01 : 0.99;
        const klines = [];
        let prevClose = round2(base * regionBias);
        for (let d = 60; d >= 1; d--) {
          const open = prevClose;
          const pct = (Math.random() - 0.492) * (m.volatility * 1.35);
          const close = round2(Math.max(1.0, open * (1 + pct)));
          const high = round2(Math.max(open, close) + Math.random() * open * 0.04);
          const low = round2(Math.max(0.5, Math.min(open, close) - Math.random() * open * 0.04));
          klines.push({ open, high, low, close, volume: Math.floor(150 + Math.random() * 850), day: 61 - d });
          prevClose = close;
        }
        mData.klineHistory[prodId] = klines;
        mData.currentPrices[prodId] = prevClose;
        mData.marketCategory[prodId] = CROPS_CONFIG[prodId] ? 'agri' : 'goods';
        mData.yesterdayPrices[prodId] = klines[klines.length - 2].close;
        mData.quotasLeft[prodId] = null;
        mData.demandPressure[prodId] = 0;
        mData.supplyPressure[prodId] = 0;
        mData.dailyBuyVolume[prodId] = 0;
        mData.dailySellVolume[prodId] = 0;
        mData.status[prodId] = 'normal';
        mData.rejectReason[prodId] = '正常流通收购中';
        mData.trendBias[prodId] = 0;
        mData.volatilityBoost[prodId] = 1;
      }
      data[m.id] = mData;
    }
    return data;
  }

  migrateState(raw: Record<string, any>): Record<string, any> {
    const base = this.getInitialState();
    const s = { ...base, ...raw };
    s.time = { ...base.time, ...(raw.time || {}) };
    s.warehouse = { ...base.warehouse, ...(raw.warehouse || {}) };
    s.futures = { ...base.futures, ...(raw.futures || {}) };
    s.futures.marginMode = s.futures.marginMode === 'cross' ? 'cross' : 'isolated';
    s.workshop = { ...base.workshop, ...(raw.workshop || {}) };
    s.finance = { ...base.finance, ...(raw.finance || {}) };
    s.progression = { ...base.progression, ...(raw.progression || {}) };
    s.workerUpgrades = { ...base.workerUpgrades, ...(raw.workerUpgrades || {}) };
    const rawClosed = raw.simConfig?.closedProducts;
    const closedProducts = Array.isArray(rawClosed)
      ? Array.from(new Set(rawClosed.map((x: any) => String(x || '')).filter(Boolean)))
      : [...ALL_SEED_PRODUCT_IDS];
    s.simConfig = { ...base.simConfig, ...(raw.simConfig || {}), futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS, closedProducts };
    s.playerCanPlant = raw.playerCanPlant !== false;
    if (!Array.isArray(s.plots) || s.plots.length < TOTAL_PLOTS) {
      const plots = Array.isArray(s.plots) ? [...s.plots] : [];
      for (let i = plots.length; i < TOTAL_PLOTS; i++) {
        plots.push({
          id: i, unlocked: i < INITIAL_UNLOCKED_PLOTS, crop: null,
          soilFertility: 80, soilWater: 60, weeds: 0, pests: 0,
          consecutiveCropsCount: 0, lastHarvestedCropId: null
        });
      }
      s.plots = plots;
    }
    // Reconcile upgrades list with any newly added config entries
    const byId = new Map((s.upgrades || []).map((u: UpgradeConfig) => [u.id, u]));
    s.upgrades = UPGRADES_CONFIG.map(cfg => {
      const old = byId.get(cfg.id) as UpgradeConfig | undefined;
      return old ? { ...cfg, unlocked: !!old.unlocked } : { ...cfg };
    });
    return s;
  }

  addLog(text: string): void {
    this.state.logs.unshift({ time: formatGameTime(this.state.time), text });
    if (this.state.logs.length > 80) this.state.logs.length = 80;
    this.dirtySlices.add('logs');
  }

  addNews(title: string, text: string): void {
    this.state.news.unshift({ time: formatGameTime(this.state.time), title, text });
    if (this.state.news.length > 200) this.state.news.length = 200;
    this.dirtySlices.add('news');
  }

  // ==========================================
  // Progression, Daily Tasks & Achievements
  // ==========================================
  ensureProgression(): void {
    const p = this.state.progression;
    if (!p.daily) p.daily = { harvested: 0, sold: 0, processed: 0, orders: 0 };
    if (!p.lifetime) p.lifetime = { harvested: 0, sold: 0, processed: 0, orders: 0, upgrades: 0 };
    if (!Array.isArray(p.dailyTasks) || p.dailyTasks.length === 0) this.generateDailyTasks();
    if (!Array.isArray(p.achievements)) p.achievements = [];
  }

  generateDailyTasks(): void {
    const pool = [...DAILY_TASKS_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
    this.state.progression.dailyTasks = pool.map(t => ({
      id: t.id, title: t.title, target: t.target, progress: 0, reward: t.reward, completed: false
    }));
  }

  recordProgress(metric: 'harvested' | 'sold' | 'processed' | 'orders' | 'upgrades', amount: number): void {
    const p = this.state.progression;
    if (metric !== 'upgrades') {
      p.daily[metric] = (p.daily[metric] || 0) + amount;
      for (const task of p.dailyTasks) {
        if (!task.completed && task.id === metric) {
          task.progress = Math.min(task.target, (task.progress || 0) + amount);
          if (task.progress >= task.target) {
            task.completed = true;
            this.state.cash += task.reward;
            this.state.finance.totalRevenue += task.reward;
            this.notify(`每日任务达成：${task.title}，奖励 ¥${task.reward}`, 'success', 'coin');
            this.addLog(`完成每日任务「${task.title}」，获赏 ¥${task.reward}`);
          }
        }
      }
    }
    p.lifetime[metric] = (p.lifetime[metric] || 0) + amount;
    this.checkAchievements();
    this.markDirty('progression', 'cash', 'finance');
  }

  gainXP(xp: number): void {
    const p = this.state.progression;
    p.xp += Math.round(xp);
    while (p.xp >= p.xpToNext) {
      p.xp -= p.xpToNext;
      p.level += 1;
      p.xpToNext = Math.round(p.xpToNext * 1.22);
      const bonus = p.level * 800;
      this.state.cash += bonus;
      this.state.finance.totalRevenue += bonus;
      this.notify(`升级到 Lv.${p.level}！获得晋升奖金 ¥${bonus}`, 'success', 'coin');
      this.addLog(`农场等级提升至 Lv.${p.level}，获奖金 ¥${bonus}`);
    }
    this.markDirty('progression', 'cash', 'finance');
  }

  checkAchievements(): void {
    const p = this.state.progression;
    for (const def of ACHIEVEMENTS_DEF) {
      if (p.achievements.includes(def.id)) continue;
      if ((p.lifetime[def.metric] || 0) >= def.target) {
        p.achievements.push(def.id);
        this.state.cash += def.reward;
        this.state.finance.totalRevenue += def.reward;
        this.notify(`成就解锁：${def.title}！奖励 ¥${def.reward}`, 'success', 'coin');
        this.addLog(`解锁成就「${def.title}」，获奖励 ¥${def.reward}`);
      }
    }
  }

  // ==========================================
  // Main Server Tick (called periodically by DO)
  // ==========================================
  tick(secondsElapsed: number, nowMs = Date.now()): void {
    if (this.timeSpeedMultiplier > 0) {
      const effectiveSec = secondsElapsed * this.timeSpeedMultiplier;
      const minutesPerSecond = (24 * 60) / this.dayDurationRealSec;
      this._minuteFrac += effectiveSec * minutesPerSecond;
      const wholeMin = Math.floor(this._minuteFrac);
      if (wholeMin > 0) {
        this.state.time.minute += wholeMin;
        this._minuteFrac -= wholeMin;
        this.dirtySlices.add('time');
      }
      if (this.state.time.minute >= 60) {
        this.state.time.hour += Math.floor(this.state.time.minute / 60);
        this.state.time.minute %= 60;
      }
      if (this.state.time.hour >= 24) {
        this.state.time.hour = 0;
        this.progressNewDay();
      }
      this.state.time.lastRealTimestamp = nowMs;

      // Workers tick server-side (client smoothly animates walking between targets!)
      if (nowMs - this._lastWorkerScanAt >= 250) {
        this._lastWorkerScanAt = nowMs;
        this.tickWorkers(nowMs);
      }
    }

    // Multi-agent CLOB engine ticks even when farm time paused (matching original behavior)
    if (this.multiAgentMarket && nowMs - this._lastMarketTickAt >= 450) {
      const dt = Math.min(2.0, (nowMs - (this._lastMarketTickAt || nowMs - 500)) / 1000);
      this._lastMarketTickAt = nowMs;
      this.multiAgentMarket.tick(dt);
      this.checkIntradayFuturesRisk();
      this.bookDirtyKeys.add(`${this.currentSpotMarketId}|${this.currentSpotProductId}`);
      this.bookDirtyKeys.add(`FUT|${this.currentFutureProductId}`);
    }
  }

  checkOfflineProgress(nowMs = Date.now()): number {
    const elapsedSec = (nowMs - (this.state.time.lastRealTimestamp || nowMs)) / 1000;
    this.state.time.lastRealTimestamp = nowMs;
    if (elapsedSec > 60) {
      const days = Math.min(5, Math.floor(elapsedSec / this.dayDurationRealSec));
      if (days > 0) {
        for (let i = 0; i < days; i++) this.progressNewDay(true);
        this.addLog(`离线托管结算：推进 ${days} 天`);
        this.notify(`离线期间农场推进了 ${days} 天`, 'info');
      }
      return days;
    }
    return 0;
  }

  // ==========================================
  // Automated Workers (14 Total, Zero Salaries)
  // ==========================================
  rebuildWorkers(): void {
    const unlockedIds = new Set(this.state.upgrades.filter((u: UpgradeConfig) => u.unlocked).map((u: UpgradeConfig) => u.id));
    const list: WorkerRuntimeState[] = [];
    const add = (key: string, type: WorkerRuntimeState['type'], idx: number) => {
      const up = this.state.workerUpgrades[key] || { level: 1 };
      const prev = this.workers.find(w => w.key === key);
      const baseDur = type === 'planter' ? 2000 : type === 'harvester' ? 1800 : 1900;
      list.push({
        id: `worker_${key}`,
        key,
        type,
        level: up.level || 1,
        status: prev?.status || 'idle',
        targetPlotId: prev?.targetPlotId ?? null,
        homePos: [(idx % 7) * 2.2 - 6, -4.5],
        actionStartedAt: prev?.actionStartedAt || 0,
        workDurationMs: Math.max(450, Math.round(baseDur / (1 + ((up.level || 1) - 1) * 0.35)))
      });
    };
    if (unlockedIds.has('auto_water')) add('water', 'water', 0);
    if (unlockedIds.has('auto_weed')) add('weed', 'weed', 1);
    if (unlockedIds.has('auto_fertilize')) add('fertilize', 'fertilize', 2);
    if (unlockedIds.has('auto_pest')) add('pest', 'pest', 3);
    for (let i = 1; i <= 5; i++) if (unlockedIds.has(`planter_worker_${i}`)) add(`planter_${i}`, 'planter', 3 + i);
    for (let i = 1; i <= 5; i++) if (unlockedIds.has(`harvester_worker_${i}`)) add(`harvester_${i}`, 'harvester', 8 + i);
    this.workers = list;
    this.dirtyWorkers = new Set(list.map(w => w.key));
  }

  isPlotInAssignedRows(plotId: number, assignedRows = 'all'): boolean {
    if (!assignedRows || assignedRows === 'all') return true;
    const row = Math.floor((plotId % FARM_PAGE_SIZE) / 4); // 0..11
    if (assignedRows === 'row_1_3') return row >= 0 && row <= 2;
    if (assignedRows === 'row_4_6') return row >= 3 && row <= 5;
    if (assignedRows === 'row_7_9') return row >= 6 && row <= 8;
    if (assignedRows === 'row_10_12') return row >= 9 && row <= 11;
    if (assignedRows === 'row_1_2') return row <= 1;
    if (assignedRows === 'row_3_4') return row >= 2 && row <= 3;
    if (assignedRows === 'row_5_6') return row >= 4 && row <= 5;
    if (assignedRows === 'row_7_8') return row >= 6 && row <= 7;
    return true;
  }

  private _findWorkerTargetPlot(w: WorkerRuntimeState, reserved: Set<number>): number | null {
    const up = this.state.workerUpgrades[w.key] || {};
    const needSupply = (id: string) => this.getWarehouseItemCount(id) > 0;
    if (w.type === 'water' && !needSupply('water_bucket')) return null;
    if (w.type === 'weed' && !needSupply('weed_tool')) return null;
    if (w.type === 'fertilize' && !needSupply('fertilizer_pack')) return null;
    if (w.type === 'pest' && !needSupply('pest_spray')) return null;
    if (w.type === 'planter' && !needSupply(`seed_${up.assignedCrop || 'wheat'}`)) return null;
    if (w.type === 'harvester' && this.getWarehouseTotalWeight() >= this.state.warehouse.maxWeight) return null;

    for (let i = 0; i < this.state.plots.length; i++) {
      const p: PlotState = this.state.plots[i];
      if (!p.unlocked || reserved.has(p.id)) continue;
      if (w.type === 'water' && p.soilWater < 55) return p.id;
      if (w.type === 'weed' && p.weeds > 0) return p.id;
      if (w.type === 'fertilize' && p.soilFertility < 65) return p.id;
      if (w.type === 'pest' && p.pests > 0) return p.id;
      if (w.type === 'planter' && !p.crop && this.isPlotInAssignedRows(p.id, up.assignedRows)) return p.id;
      if (w.type === 'harvester' && p.crop?.stage === 'mature' && this.isPlotInAssignedRows(p.id, up.assignedRows)) return p.id;
    }
    return null;
  }

  tickWorkers(nowMs: number): void {
    const speedMult = Math.min(2.5, Math.max(0.5, this.timeSpeedMultiplier));
    const reserved = new Set<number>();
    for (const w of this.workers) if (w.targetPlotId != null) reserved.add(w.targetPlotId);

    for (const w of this.workers) {
      if (w.status === 'idle') {
        const target = this._findWorkerTargetPlot(w, reserved);
        if (target != null) {
          w.targetPlotId = target;
          w.status = 'moving';
          w.actionStartedAt = nowMs;
          reserved.add(target);
          this.dirtyWorkers.add(w.key);
        }
      } else if (w.status === 'moving') {
        const travelMs = Math.max(700, Math.round(1400 / speedMult / (1 + (w.level - 1) * 0.25)));
        if (nowMs - w.actionStartedAt >= travelMs) {
          w.status = 'working';
          w.actionStartedAt = nowMs;
          this.dirtyWorkers.add(w.key);
        }
      } else if (w.status === 'working') {
        const workMs = Math.max(350, Math.round(w.workDurationMs / speedMult));
        if (nowMs - w.actionStartedAt >= workMs) {
          const pid = w.targetPlotId;
          if (pid != null) {
            if (w.type === 'water') this.waterPlot(pid, true);
            else if (w.type === 'weed') this.weedPlot(pid, true);
            else if (w.type === 'fertilize') this.fertilizePlot(pid, true);
            else if (w.type === 'pest') this.pestControlPlot(pid, true);
            else if (w.type === 'planter') this.plantCropInternal(pid, this.state.workerUpgrades[w.key]?.assignedCrop || 'wheat', true);
            else if (w.type === 'harvester') this.harvestPlot(pid, true);
            reserved.delete(pid);
          }
          w.targetPlotId = null;
          w.status = 'idle';
          this.dirtyWorkers.add(w.key);
        }
      }
    }
  }

  // ==========================================
  // Day Progression & All Daily Loops
  // ==========================================
  progressNewDay(silent = false): void {
    const t = this.state.time;
    t.hour = 8;
    t.minute = 0;
    t.day += 1;
    t.totalDaysPassed += 1;
    if (t.day > 30) {
      t.day = 1;
      t.seasonIndex = (t.seasonIndex + 1) % 4;
      if (t.seasonIndex === 0) t.year += 1;
    }

    // Advance weather forecast
    this.state.weather = { ...this.state.weatherForecast.shift() };
    this.state.weatherForecast.push({ ...WEATHERS[randInt(0, WEATHERS.length - 1)] });

    this.processPlotsDailyGrowth();
    this.processWarehouseDaily();
    this.processWorkshopDaily();
    this.processOrdersDailyCheck();
    this.processDailyEvent();
    this.processMarketDailyPrices();
    if (this.multiAgentMarket) this.multiAgentMarket.onDailyReset();
    this.processFuturesDailyCheck();

    // Daily tasks refresh
    this.state.progression.daily = { harvested: 0, sold: 0, processed: 0, orders: 0 };
    this.generateDailyTasks();

    if (!silent) {
      this.notify(`新的一天：第${t.year}年 ${SEASONS[t.seasonIndex]} 第${t.day}天 · ${this.state.weather.icon} ${this.state.weather.name}`, 'info', 'click');
    }
    this.markDirty('time', 'weather', 'warehouse', 'workshop', 'orders', 'markets', 'futures', 'finance', 'progression', 'news', 'marketFactors', 'logs');
  }

  processPlotsDailyGrowth(): void {
    const weather: WeatherDef = this.state.weather;
    const season = SEASONS[this.state.time.seasonIndex];
    const hasGreenhouse = this.state.upgrades.some((u: UpgradeConfig) => u.id === 'greenhouse' && u.unlocked);
    let deadCount = 0;

    for (const p of this.state.plots as PlotState[]) {
      if (!p.unlocked) continue;
      let changed = false;
      const newWater = clamp(Math.round(p.soilWater - weather.waterLoss + weather.rain), 0, 100);
      if (newWater !== p.soilWater) { p.soilWater = newWater; changed = true; }
      if (Math.random() < 0.22) { p.weeds = Math.min(100, p.weeds + randInt(5, 19)); changed = true; }
      if (Math.random() < weather.pestRisk) { p.pests = Math.min(100, p.pests + randInt(8, 27)); changed = true; }

      if (p.crop) {
        const deathProb = this.calcDailyCropDeathProb(p, weather);
        if (deathProb > 0 && Math.random() < deathProb) {
          p.crop = null;
          deadCount += 1;
          this.dirtyPlots.add(p.id);
          continue;
        }
        const cfg = CROPS_CONFIG[p.crop.cropId];
        if (cfg) {
          const waterMod = p.soilWater >= cfg.waterNeed ? 1.2 : p.soilWater < 20 ? 0.75 : 0.9;
          const fertMod = p.soilFertility >= cfg.fertilizerNeed ? 1.15 : p.soilFertility < 30 ? 0.8 : 0.95;
          const weedMod = p.weeds > 40 ? 0.85 : 1.0;
          const pestMod = p.pests > 30 ? 0.8 : 1.0;
          const seasonMod = cfg.suitableSeasons.includes(season) ? 1.1 : hasGreenhouse ? 1.0 : 0.7;

          if (p.crop.stage !== 'mature') {
            const delta = cfg.baseGrowthRate * waterMod * fertMod * weedMod * pestMod * weather.growthMod * seasonMod;
            p.crop.growth = Math.min(100, +(p.crop.growth + delta).toFixed(1));
            if (p.crop.growth >= 100) p.crop.stage = 'mature';
            else if (p.crop.growth > 60) p.crop.stage = 'fruiting';
            else if (p.crop.growth > 25) p.crop.stage = 'sprout';
            else p.crop.stage = 'seed';
          } else {
            p.crop.harvestWaitDays = (p.crop.harvestWaitDays || 0) + 1;
            if (p.crop.harvestWaitDays > 3) p.crop.careScore = Math.max(10, p.crop.careScore - 4);
          }
          if (p.soilWater >= cfg.waterNeed && p.weeds === 0 && p.pests === 0) {
            p.crop.careScore = Math.min(100, p.crop.careScore + 4);
          } else if (p.pests > 40 || p.soilWater < 15) {
            p.crop.careScore = Math.max(20, p.crop.careScore - 5);
          }
        }
        p.soilFertility = Math.max(10, p.soilFertility - 2);
        changed = true;
      } else if (p.soilFertility < 95) {
        p.soilFertility = Math.min(95, p.soilFertility + 1);
        changed = true;
      }

      if (changed) this.dirtyPlots.add(p.id);
    }
    if (deadCount > 0) {
      this.addLog(`今日农田有 ${deadCount} 块作物枯萎死亡（可通过管理员后台调整死亡概率）`);
      this.notify(`今日有 ${deadCount} 块作物枯萎死亡，请及时照料或补种`, 'warn', 'error');
    }
  }

  processDailyEvent(): void {
    if (Math.random() > 0.30) {
      this.state.progression.event = null;
      return;
    }
    const events = [
      {
        title: '🌧️ 充沛春雨过境', desc: '全农场已解锁地块土壤水分 +20',
        run: () => {
          for (const p of this.state.plots as PlotState[]) {
            if (p.unlocked) { p.soilWater = Math.min(100, p.soilWater + 20); this.dirtyPlots.add(p.id); }
          }
        }
      },
      {
        title: '📈 城市餐饮旺季', desc: '四大市场农产品需求压力提升',
        run: () => {
          for (const m of MARKETS_CONFIG) {
            for (const cid of Object.keys(CROPS_CONFIG)) {
              const md = this.state.markets[m.id];
              md.demandPressure[cid] = Math.min(0.25, (md.demandPressure[cid] || 0) + 0.05);
            }
          }
        }
      },
      { title: '🚚 干线物流补贴', desc: '区域流通活跃度提高，商贸直供更顺畅', run: () => {} },
      {
        title: '🌱 惠农专项补贴', desc: '获发种植补贴 +¥3,000',
        run: () => { this.state.cash += 3000; this.state.finance.totalRevenue += 3000; }
      },
      {
        title: '🐛 季节性虫害预警', desc: '全农场已解锁地块虫害 +10，请及时植保',
        run: () => {
          for (const p of this.state.plots as PlotState[]) {
            if (p.unlocked) { p.pests = Math.min(40, p.pests + 10); this.dirtyPlots.add(p.id); }
          }
        }
      }
    ];
    const picked = events[randInt(0, events.length - 1)];
    picked.run();
    this.state.progression.event = { title: picked.title, desc: picked.desc, day: this.state.time.totalDaysPassed };
    this.addNews(picked.title, picked.desc);
    this.addLog(`${picked.title}：${picked.desc}`);
  }

  // ==========================================
  // Farming Actions (Single & Batch Page)
  // ==========================================
  private _getPlot(id: number): PlotState | null {
    const p = this.state.plots[id];
    return p || null;
  }

  plantCropInternal(plotId: number, cropId: string, silent = false): { ok: boolean; error?: string } {
    if (this.state.playerCanPlant === false) {
      if (!silent) this.notify('当前账户已被管理员关闭种植权限', 'error', 'error');
      return { ok: false, error: '当前账户已被管理员关闭种植权限' };
    }
    const p = this._getPlot(plotId);
    if (!p || !p.unlocked) return { ok: false, error: '该地块尚未解锁' };
    if (p.crop) return { ok: false, error: '该地块已有作物' };
    const cfg = CROPS_CONFIG[cropId];
    if (!cfg) return { ok: false, error: '无效作物品种' };
    const seedId = `seed_${cropId}`;
    if (!this.consumeWarehouseItem(seedId, 1, true)) {
      if (!silent) this.notify(`缺少 ${cfg.name}良种`, 'error', 'error');
      return { ok: false, error: `缺少 ${cfg.name}良种` };
    }
    if (p.lastHarvestedCropId === cropId) {
      p.consecutiveCropsCount += 1;
      p.soilFertility = Math.max(10, p.soilFertility - 10);
    } else {
      p.consecutiveCropsCount = 0;
      p.soilFertility = Math.min(100, p.soilFertility + 5);
    }
    p.crop = { cropId, growth: 0, stage: 'seed', plantedDay: this.state.time.totalDaysPassed, careScore: 72, harvestWaitDays: 0 };
    this.dirtyPlots.add(p.id);
    this.markDirty('warehouse');
    if (!silent) this.notify(`已在 #${p.id + 1} 播种 ${cfg.name}`, 'success', 'plant', p.id);
    return { ok: true };
  }

  waterPlot(plotId: number, silent = false): { ok: boolean; error?: string } {
    const p = this._getPlot(plotId);
    if (!p || !p.unlocked) return { ok: false, error: '地块未解锁' };
    if (!this.consumeWarehouseItem('water_bucket', 1, true)) {
      if (!silent) this.notify('缺少高能灌溉水剂', 'error', 'error');
      return { ok: false, error: '缺少高能灌溉水剂' };
    }
    p.soilWater = Math.min(100, p.soilWater + 40);
    this.dirtyPlots.add(p.id);
    this.markDirty('warehouse');
    if (!silent) this.notify(`已灌溉 #${p.id + 1} (+40%水分)`, 'success', 'water', p.id);
    return { ok: true };
  }

  fertilizePlot(plotId: number, silent = false): { ok: boolean; error?: string } {
    const p = this._getPlot(plotId);
    if (!p || !p.unlocked) return { ok: false, error: '地块未解锁' };
    if (!this.consumeWarehouseItem('fertilizer_pack', 1, true)) {
      if (!silent) this.notify('缺少有机复合营养肥', 'error', 'error');
      return { ok: false, error: '缺少有机复合营养肥' };
    }
    p.soilFertility = Math.min(100, p.soilFertility + 35);
    this.dirtyPlots.add(p.id);
    this.markDirty('warehouse');
    if (!silent) this.notify(`已追肥 #${p.id + 1} (+35肥力)`, 'success', 'plant', p.id);
    return { ok: true };
  }

  weedPlot(plotId: number, silent = false): { ok: boolean; error?: string } {
    const p = this._getPlot(plotId);
    if (!p || !p.unlocked) return { ok: false, error: '地块未解锁' };
    if (p.weeds <= 0) return { ok: false, error: '该地块暂无杂草' };
    if (!this.consumeWarehouseItem('weed_tool', 1, true)) {
      if (!silent) this.notify('缺少强效除草制剂', 'error', 'error');
      return { ok: false, error: '缺少强效除草制剂' };
    }
    p.weeds = 0;
    this.dirtyPlots.add(p.id);
    this.markDirty('warehouse');
    if (!silent) this.notify(`已除草 #${p.id + 1}`, 'success', 'weed', p.id);
    return { ok: true };
  }

  pestControlPlot(plotId: number, silent = false): { ok: boolean; error?: string } {
    const p = this._getPlot(plotId);
    if (!p || !p.unlocked) return { ok: false, error: '地块未解锁' };
    if (p.pests <= 0) return { ok: false, error: '该地块暂无虫害' };
    if (!this.consumeWarehouseItem('pest_spray', 1, true)) {
      if (!silent) this.notify('缺少生物广谱植保液', 'error', 'error');
      return { ok: false, error: '缺少生物广谱植保液' };
    }
    p.pests = 0;
    this.dirtyPlots.add(p.id);
    this.markDirty('warehouse');
    if (!silent) this.notify(`已除虫 #${p.id + 1}`, 'success', 'pest', p.id);
    return { ok: true };
  }

  harvestPlot(plotId: number, silent = false): { ok: boolean; error?: string; yield?: number; seedDropped?: number } {
    const p = this._getPlot(plotId);
    if (!p || !p.unlocked || !p.crop) return { ok: false, error: '无可采收作物' };
    if (p.crop.stage !== 'mature') return { ok: false, error: '作物尚未成熟' };
    const cropId = p.crop.cropId;
    const cfg = CROPS_CONFIG[cropId];
    const finalYield = Math.max(
      1,
      Math.round(cfg.baseYield * (0.7 + (p.soilFertility / 100) * 0.5) * (0.8 + (p.crop.careScore / 100) * 0.4) * (0.95 + Math.random() * 0.1))
    );
    const { grade } = getQualityGrade(p.crop.careScore);
    if (!this.canAddWarehouseItem(cropId, finalYield, grade)) {
      if (!silent) this.notify('仓库容量不足，请扩容或先出售库存', 'error', 'error');
      return { ok: false, error: '仓库容量不足' };
    }
    this.addWarehouseItem(cropId, finalYield, Math.round(p.crop.careScore), grade);
    const seedDropped = this.rollHarvestSeedDrop();
    if (seedDropped > 0) {
      this.addWarehouseItem(`seed_${cropId}`, seedDropped, 80, '标准', true);
    }
    p.lastHarvestedCropId = cropId;
    p.crop = null;
    this.dirtyPlots.add(p.id);
    this.recordProgress('harvested', finalYield);
    this.gainXP(Math.round(finalYield * 0.8));
    this.markDirty('warehouse');
    if (!silent) {
      const seedHint = seedDropped > 0 ? ` · 获得良种 ×${seedDropped}` : '';
      this.notify(`收获 ${cfg.name} ${finalYield}kg (${grade})${seedHint}`, 'success', 'harvest', p.id);
    }
    return { ok: true, yield: finalYield, seedDropped };
  }

  batchPageAction(page: number, action: 'water' | 'fertilize' | 'weed' | 'pest' | 'harvest'): { ok: boolean; count: number } {
    const start = Math.max(0, page) * FARM_PAGE_SIZE;
    const end = Math.min(TOTAL_PLOTS, start + FARM_PAGE_SIZE);
    let count = 0;
    for (let i = start; i < end; i++) {
      const p: PlotState = this.state.plots[i];
      if (!p?.unlocked) continue;
      if (action === 'water' && p.soilWater < 85 && this.waterPlot(i, true).ok) count++;
      else if (action === 'fertilize' && p.soilFertility < 85 && this.fertilizePlot(i, true).ok) count++;
      else if (action === 'weed' && p.weeds > 0 && this.weedPlot(i, true).ok) count++;
      else if (action === 'pest' && p.pests > 0 && this.pestControlPlot(i, true).ok) count++;
      else if (action === 'harvest' && p.crop?.stage === 'mature' && this.harvestPlot(i, true).ok) count++;
    }
    const labelMap = { water: '灌溉', fertilize: '施肥', weed: '除草', pest: '除虫', harvest: '收割' };
    const sfxMap = { water: 'water', fertilize: 'plant', weed: 'weed', pest: 'pest', harvest: 'harvest' } as const;
    if (count > 0) this.notify(`本区批量${labelMap[action]}完成：${count} 块`, 'success', sfxMap[action]);
    else this.notify(`当前分区无需或缺少农资进行批量${labelMap[action]}`, 'warn', 'error');
    return { ok: count > 0, count };
  }

  batchPlantPage(page: number, cropId: string): { ok: boolean; count: number } {
    const start = Math.max(0, page) * FARM_PAGE_SIZE;
    const end = Math.min(TOTAL_PLOTS, start + FARM_PAGE_SIZE);
    let count = 0;
    for (let i = start; i < end; i++) {
      const p: PlotState = this.state.plots[i];
      if (!p?.unlocked || p.crop) continue;
      if (this.plantCropInternal(i, cropId, true).ok) count++;
      else break;
    }
    if (count > 0) this.notify(`本区批量播种 ${getProductName(cropId)}：${count} 块`, 'success', 'plant');
    else this.notify(`无空地或缺少 ${getProductName(cropId)}良种`, 'warn', 'error');
    return { ok: count > 0, count };
  }

  // ==========================================
  // Warehouse Management & Daily Spoilage/Fee
  // ==========================================
  getWarehouseTotalWeight(): number {
    return this.state.warehouse.items.reduce((s: number, it: WarehouseItem) => s + it.quantity * getItemUnitWeight(it.cropId), 0);
  }

  getWarehouseItemCount(itemId: string, freeOnly = true): number {
    return this.state.warehouse.items
      .filter((it: WarehouseItem) => it.cropId === itemId)
      .reduce((s: number, it: WarehouseItem) => s + Math.max(0, it.quantity - (freeOnly ? (it.reservedForContract || 0) : 0)), 0);
  }

  canAddWarehouseItem(itemId: string, qty: number, qualityGrade = '标准'): boolean {
    const w = this.state.warehouse;
    if (this.getWarehouseTotalWeight() + qty * getItemUnitWeight(itemId) > w.maxWeight + 1e-6) return false;
    const exists = w.items.some((it: WarehouseItem) => it.cropId === itemId && it.qualityGrade === qualityGrade);
    return exists || w.items.length < w.maxSlots;
  }

  addWarehouseItem(itemId: string, qty: number, qualityScore = 80, qualityGrade = '标准', forceEmergency = false): boolean {
    if (qty <= 0) return false;
    const w = this.state.warehouse;
    const existing = w.items.find((it: WarehouseItem) => it.cropId === itemId && it.qualityGrade === qualityGrade);
    if (existing) {
      if (!forceEmergency && this.getWarehouseTotalWeight() + qty * getItemUnitWeight(itemId) > w.maxWeight + 1e-6) return false;
      existing.qualityScore = Math.round((existing.qualityScore + qualityScore) / 2);
      existing.quantity += qty;
      this.dirtySlices.add('warehouse');
      return true;
    }
    if (!forceEmergency && !this.canAddWarehouseItem(itemId, qty, qualityGrade)) return false;
    w.items.push({
      id: `it_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      cropId: itemId,
      quantity: qty,
      qualityScore,
      qualityGrade,
      storedDay: this.state.time.totalDaysPassed,
      reservedForContract: 0
    });
    this.dirtySlices.add('warehouse');
    return true;
  }

  consumeWarehouseItem(itemId: string, qty: number, freeOnly = true): boolean {
    if (this.getWarehouseItemCount(itemId, freeOnly) < qty) return false;
    let rem = qty;
    const w = this.state.warehouse;
    for (const it of w.items as WarehouseItem[]) {
      if (it.cropId !== itemId || rem <= 0) continue;
      const avail = Math.max(0, it.quantity - (freeOnly ? (it.reservedForContract || 0) : 0));
      const take = Math.min(rem, avail);
      it.quantity -= take;
      if (!freeOnly && it.reservedForContract) it.reservedForContract = Math.min(it.quantity, it.reservedForContract);
      rem -= take;
    }
    w.items = w.items.filter((it: WarehouseItem) => it.quantity > 0);
    this.dirtySlices.add('warehouse');
    return true;
  }

  private _reserveWarehouseItem(itemId: string, qty: number): boolean {
    if (this.getWarehouseItemCount(itemId, true) < qty) return false;
    let rem = qty;
    for (const it of this.state.warehouse.items as WarehouseItem[]) {
      if (it.cropId !== itemId || rem <= 0) continue;
      const avail = Math.max(0, it.quantity - (it.reservedForContract || 0));
      const take = Math.min(rem, avail);
      it.reservedForContract = (it.reservedForContract || 0) + take;
      rem -= take;
    }
    this.dirtySlices.add('warehouse');
    return true;
  }

  private _unreserveWarehouseItem(itemId: string, qty: number): void {
    let rem = qty;
    for (const it of this.state.warehouse.items as WarehouseItem[]) {
      if (it.cropId !== itemId || rem <= 0) continue;
      const res = it.reservedForContract || 0;
      const release = Math.min(rem, res);
      it.reservedForContract = res - release;
      rem -= release;
    }
    this.dirtySlices.add('warehouse');
  }

  processWarehouseDaily(): void {
    const hasCold = this.state.upgrades.some((u: UpgradeConfig) => u.id === 'cold_storage' && u.unlocked);
    const decay = hasCold ? 1 : 4;
    const today = this.state.time.totalDaysPassed;
    for (const it of this.state.warehouse.items as WarehouseItem[]) {
      const cfg = getProductConfig(it.cropId) as any;
      if (!cfg?.spoilDays) continue;
      if (today - it.storedDay > cfg.spoilDays) {
        it.qualityScore = Math.max(5, it.qualityScore - decay);
        it.qualityGrade = getQualityGrade(it.qualityScore).grade;
      }
    }
    const fee = Math.ceil((this.getWarehouseTotalWeight() / 100) * 3);
    this.state.finance.yesterdayStorageCost = fee;
    if (fee > 0) {
      this.state.cash = Math.max(0, this.state.cash - fee);
      this.state.finance.totalExpense += fee;
    }
  }

  // ==========================================
  // Workshop Deep Processing (19 Recipes, Lv.1–8)
  // ==========================================
  startProcessing(recipeId: string, batchCount = 1): { ok: boolean; error?: string } {
    const recipe = PROCESSED_GOODS_CONFIG[recipeId];
    if (!recipe) return { ok: false, error: '无效配方' };
    const ws = this.state.workshop;
    const qty = Math.max(1, Math.min(ws.batchSize || 1, Math.floor(Number(batchCount) || 1)));
    if (ws.runningLines.length >= ws.maxSlots) {
      this.notify('加工产线已满，请等待完成或升级加工厂', 'error', 'error');
      return { ok: false, error: '加工产线已满' };
    }
    for (const [inputId, need] of Object.entries(recipe.input)) {
      if (this.getWarehouseItemCount(inputId, true) < need * qty) {
        const msg = `原料不足：需要 ${getProductName(inputId)} ${need * qty}kg`;
        this.notify(msg, 'error', 'error');
        return { ok: false, error: msg };
      }
    }
    for (const [inputId, need] of Object.entries(recipe.input)) {
      this.consumeWarehouseItem(inputId, need * qty, true);
    }
    const duration = Math.max(1, Math.ceil(recipe.processDays / Math.max(0.5, ws.speedMultiplier || 1)));
    ws.runningLines.push({
      id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      recipeId,
      targetItemId: recipeId,
      outputYield: Math.round(recipe.outputYield * qty * (ws.efficiency || 1)),
      remainingDays: duration,
      batchCount: qty
    });
    this.gainXP(80 * qty);
    this.recordProgress('processed', qty);
    this.markDirty('workshop', 'warehouse');
    this.notify(`已开工：${recipe.name} ×${qty}批（预计 ${duration} 天）`, 'success', 'click');
    return { ok: true };
  }

  processWorkshopDaily(): void {
    const ws = this.state.workshop;
    const keep = [];
    for (const line of ws.runningLines) {
      line.remainingDays = Math.max(0, line.remainingDays - 1);
      if (line.remainingDays === 0) {
        if (this.canAddWarehouseItem(line.targetItemId, line.outputYield, '优质')) {
          this.addWarehouseItem(line.targetItemId, line.outputYield, 85, '优质');
          this.addLog(`深加工完成：入库 ${getProductName(line.targetItemId)} ${line.outputYield}kg (优质)`);
          this.notify(`加工完成：${getProductName(line.targetItemId)} ${line.outputYield}kg 已入库`, 'success', 'harvest');
        } else {
          keep.push(line);
          this.notify(`仓库已满：${getProductName(line.targetItemId)} 暂留产线待入库`, 'warn', 'error');
        }
      } else {
        keep.push(line);
      }
    }
    ws.runningLines = keep;
  }

  // ==========================================
  // Direct Supply Orders (8 Active, 12 Clients)
  // ==========================================
  generateDailyOrders(): void {
    const pool = [...Object.keys(CROPS_CONFIG), ...Object.keys(PROCESSED_GOODS_CONFIG)];
    const minQPool = [
      { q: '普通', m: 1.18 }, { q: '优质', m: 1.38 }, { q: '优质', m: 1.38 },
      { q: '精品', m: 1.58 }, { q: '特级', m: 1.88 }
    ];
    while (this.state.orders.length < 8) {
      const productId = pool[randInt(0, pool.length - 1)];
      const quantity = randInt(6, 30) * 20;
      const mq = minQPool[randInt(0, minQPool.length - 1)];
      const sizeBonus = quantity >= 400 ? 1.12 : quantity >= 200 ? 1.06 : 1.0;
      const base = this.getProductEconomicBasePrice(productId);
      this.state.orders.push({
        id: `ORD_${Date.now()}_${randInt(100, 999)}`,
        client: ORDER_CLIENTS[randInt(0, ORDER_CLIENTS.length - 1)],
        productId,
        quantity,
        minQuality: mq.q,
        rewardCash: Math.round(quantity * base * mq.m * sizeBonus),
        deadlineDay: this.state.time.totalDaysPassed + randInt(5, 12)
      });
    }
    this.dirtySlices.add('orders');
  }

  deliverOrder(orderId: string): { ok: boolean; error?: string } {
    const idx = this.state.orders.findIndex((o: any) => o.id === orderId);
    if (idx < 0) return { ok: false, error: '订单不存在或已过期' };
    const order = this.state.orders[idx];
    const minRank = QUALITY_RANKS[order.minQuality] || 1;
    const eligible = this.state.warehouse.items.filter(
      (it: WarehouseItem) => it.cropId === order.productId && (QUALITY_RANKS[it.qualityGrade] || 1) >= minRank
    );
    const totalAvail = eligible.reduce((s: number, it: WarehouseItem) => s + Math.max(0, it.quantity - (it.reservedForContract || 0)), 0);
    if (totalAvail < order.quantity) {
      const msg = `满足品质[${order.minQuality}]的 ${getProductName(order.productId)} 不足（当前 ${totalAvail}/${order.quantity}kg）`;
      this.notify(msg, 'error', 'error');
      return { ok: false, error: msg };
    }
    let rem = order.quantity;
    for (const it of eligible as WarehouseItem[]) {
      if (rem <= 0) break;
      const avail = Math.max(0, it.quantity - (it.reservedForContract || 0));
      const take = Math.min(rem, avail);
      it.quantity -= take;
      rem -= take;
    }
    this.state.warehouse.items = this.state.warehouse.items.filter((it: WarehouseItem) => it.quantity > 0);
    this.state.orders.splice(idx, 1);
    this.state.cash += order.rewardCash;
    this.state.finance.totalRevenue += order.rewardCash;
    this.gainXP(180);
    this.recordProgress('orders', 1);
    this.addLog(`交付直供订单：${order.client} ${getProductName(order.productId)} ${order.quantity}kg，营收 ¥${order.rewardCash}`);
    this.markDirty('orders', 'warehouse', 'cash', 'finance');
    this.notify(`订单交付成功！收入 ¥${order.rewardCash}`, 'success', 'coin');
    return { ok: true };
  }

  processOrdersDailyCheck(): void {
    const today = this.state.time.totalDaysPassed;
    this.state.orders = this.state.orders.filter((o: any) => o.deadlineDay >= today);
    if (this.state.orders.length < 6) this.generateDailyOrders();
  }

  // ==========================================
  // Upgrades & Workers Config
  // ==========================================
  buyUpgrade(upgradeId: string): { ok: boolean; error?: string } {
    const up = this.state.upgrades.find((u: UpgradeConfig) => u.id === upgradeId);
    if (!up || up.unlocked) return { ok: false, error: '升级已解锁或不存在' };
    if (this.state.cash < up.cost) {
      this.notify(`现金不足，需要 ¥${up.cost}`, 'error', 'error');
      return { ok: false, error: '现金不足' };
    }
    this.state.cash -= up.cost;
    this.state.finance.totalExpense += up.cost;
    up.unlocked = true;

    if (up.category === 'land' && typeof up.value === 'number') {
      let rem = up.value;
      for (const p of this.state.plots as PlotState[]) {
        if (!p.unlocked && rem > 0) {
          p.unlocked = true;
          this.dirtyPlots.add(p.id);
          rem--;
        }
      }
    } else if (up.id === 'cold_storage') {
      // handled dynamically
    } else if (up.category === 'warehouse' && up.value && typeof up.value === 'object') {
      this.state.warehouse.maxWeight += up.value.weight;
      this.state.warehouse.maxSlots += up.value.slots;
    } else if (up.id === 'workshop_expand') {
      this.state.workshop.maxSlots += 1;
    } else if (up.workshopLevel) {
      const lvl = up.workshopLevel;
      this.state.workshop.level = Math.max(this.state.workshop.level, lvl);
      const baseSlots = lvl <= 6 ? lvl : lvl + 2;
      this.state.workshop.maxSlots = Math.max(this.state.workshop.maxSlots + 1, baseSlots);
      this.state.workshop.batchSize = lvl <= 1 ? 1 : lvl <= 3 ? lvl : lvl <= 5 ? 6 : lvl === 6 ? 8 : lvl === 7 ? 10 : 14;
      this.state.workshop.speedMultiplier = +(1 + Math.min(0.45, (lvl - 1) * 0.06)).toFixed(2);
      this.state.workshop.efficiency = +(1 + Math.min(0.25, (lvl - 1) * 0.035)).toFixed(3);
    } else if (up.workerType) {
      this.rebuildWorkers();
    }

    this.recordProgress('upgrades', 1);
    this.addLog(`完成扩建升级：${up.name} (-¥${up.cost})`);
    this.markDirty('upgrades', 'cash', 'warehouse', 'workshop', 'finance');
    this.notify(`已解锁：${up.name}`, 'success', 'coin');
    return { ok: true };
  }

  upgradeWorker(workerKey: string): { ok: boolean; error?: string } {
    const cfg = this.state.workerUpgrades[workerKey];
    if (!cfg) return { ok: false, error: '未知工人' };
    if (cfg.level >= 5) return { ok: false, error: '已达最高等级 Lv.5' };
    const cost = cfg.level * 2500;
    if (this.state.cash < cost) {
      this.notify(`现金不足，升级需要 ¥${cost}`, 'error', 'error');
      return { ok: false, error: '现金不足' };
    }
    this.state.cash -= cost;
    this.state.finance.totalExpense += cost;
    cfg.level += 1;
    this.rebuildWorkers();
    this.markDirty('workerUpgrades', 'cash', 'finance');
    this.notify(`工人 ${workerKey} 已升级至 Lv.${cfg.level}`, 'success', 'coin');
    return { ok: true };
  }

  configureWorker(workerKey: string, assignedCrop?: string, assignedRows?: string): { ok: boolean; error?: string } {
    const cfg = this.state.workerUpgrades[workerKey];
    if (!cfg) return { ok: false, error: '未知工人' };
    if (assignedCrop && CROPS_CONFIG[assignedCrop]) cfg.assignedCrop = assignedCrop;
    if (assignedRows) cfg.assignedRows = assignedRows;
    this.markDirty('workerUpgrades');
    this.notify(`已保存工人 ${workerKey} 策略`, 'success', 'click');
    return { ok: true };
  }

  // ==========================================
  // Market Macro Events, 40 Factors & Daily Prices
  // ==========================================
  processMarketDailyPrices(): void {
    const today = this.state.time.totalDaysPassed;
    // Macro event (10% chance if none active)
    if (!this.state.markets.local.macroEvent && Math.random() < 0.1) {
      const target = Object.keys(CROPS_CONFIG)[randInt(0, Object.keys(CROPS_CONFIG).length - 1)];
      const tpl = MACRO_EVENTS[randInt(0, MACRO_EVENTS.length - 1)];
      const dur = randInt(22, 35);
      const ev = { title: tpl.title, desc: tpl.desc, cropId: target, bias: tpl.bias, vol: tpl.vol, endDay: today + dur };
      for (const m of MARKETS_CONFIG) this.state.markets[m.id].macroEvent = ev;
      this.addNews(`宏观事件：${tpl.title}`, `${getProductName(target)} — ${tpl.desc}（预计持续 ${dur} 天）`);
    } else if (this.state.markets.local.macroEvent && this.state.markets.local.macroEvent.endDay <= today) {
      for (const m of MARKETS_CONFIG) this.state.markets[m.id].macroEvent = null;
    }

    // 40 AR(1) Pricing Factors
    for (const prodId of Object.keys(CROPS_CONFIG)) {
      if (!this.state.marketFactors[prodId]) this.state.marketFactors[prodId] = {};
      const bag = this.state.marketFactors[prodId];
      for (const name of PRICING_FACTORS) {
        const old = Number(bag[name]) || 0;
        bag[name] = +clamp(old * 0.72 + (Math.random() - 0.5) * 0.8, -3, 3).toFixed(2);
      }
    }

    // Roll daily K-lines
    for (const m of MARKETS_CONFIG) {
      const md = this.state.markets[m.id];
      for (const prodId of getAllMarketProductIds()) {
        const cur = md.currentPrices[prodId] || this.getRawMarketPrice(prodId);
        const yest = cur;
        md.yesterdayPrices[prodId] = yest;
        const arr = md.klineHistory[prodId] || [];
        const open = arr.length ? arr[arr.length - 1].close : cur;
        arr.push({
          open, high: Math.max(open, cur), low: Math.min(open, cur), close: cur,
          volume: Math.floor(120 + (md.dailyBuyVolume[prodId] || 0) + (md.dailySellVolume[prodId] || 0) + Math.random() * 450),
          day: today
        });
        if (arr.length > 240) arr.shift();
        md.klineHistory[prodId] = arr;
        md.dailyBuyVolume[prodId] = 0;
        md.dailySellVolume[prodId] = 0;
      }
    }

    // Roll daily futures K-lines (up to 240 bars)
    for (const prodId of getAllFuturesProductIds()) {
      const fq = this.state.futures.quotes?.[prodId];
      if (!fq) continue;
      const book = this.multiAgentMarket?.futBooks?.[prodId];
      const cur = fq.price ?? book?.lastTradePrice ?? this.getProductEconomicBasePrice(prodId);
      const hist = Array.isArray(fq.history) ? fq.history : [];
      const open = hist.length ? hist[hist.length - 1].close : cur;
      const high = Math.max(open, cur, book?.dayHigh || cur);
      const low = Math.min(open, cur, book?.dayLow || cur);
      const vol = Math.floor((book?.dayVolume || 0) + (fq.volume || 0) * 0.05 + 120 + Math.random() * 280);
      hist.push({ open: round2(open), high: round2(high), low: round2(low), close: round2(cur), volume: vol, day: today });
      if (hist.length > 240) hist.shift();
      fq.history = hist;
    }

    // Daily headline
    const hl = DAILY_HEADLINES[randInt(0, DAILY_HEADLINES.length - 1)];
    this.addNews(hl.title, hl.text);
  }

  // ==========================================
  // Spot Trading (CLOB 50-level, all order types/TIF)
  // ==========================================
  private _syncSpotOrdersState(): void {
    if (!this.multiAgentMarket) return;
    this.state.spotLimitOrders = this.multiAgentMarket.playerOrders.map((o: any) => ({
      orderId: o.orderId, marketId: o.marketId, productId: o.productId, side: o.side,
      type: o.type || 'LIMIT', originalType: o.originalType || o.type || 'LIMIT',
      pegMode: o.pegMode || null, isLiquidation: !!o.isLiquidation,
      tif: o.tif, price: o.price, quantity: o.quantity, remaining: o.remaining,
      frozenCash: o.remainingFrozenCash || 0, reservedStockQty: o.reservedStockQty || 0
    }));
    this.state.spotStopOrders = this.multiAgentMarket.getAllSpotStopOrders('PLAYER').map((s: any) => ({
      orderId: s.orderId, marketId: s.marketId, productId: s.productId, side: s.side,
      type: s.type, triggerPrice: s.triggerPrice, triggerDirection: s.triggerDirection,
      triggerSource: s.triggerSource, limitPrice: s.limitPrice, quantity: s.quantity, status: s.status
    }));
  }

  submitSpotOrder(payload: Record<string, any>): { ok: boolean; data?: any; error?: string } {
    if (!this.multiAgentMarket) return { ok: false, error: '撮合引擎尚未就绪' };
    const marketId = payload.marketId || this.currentSpotMarketId;
    const prodId = payload.productId || this.currentSpotProductId;
    if (this.isProductMarketClosed(prodId)) {
      const msg = `${getProductName(prodId)} 市场交易已暂时关闭`;
      this.notify(msg, 'error', 'error');
      return { ok: false, error: msg };
    }
    const side: 'buy' | 'sell' = payload.side === 'sell' ? 'sell' : 'buy';
    const type = String(payload.type || 'MARKET').toUpperCase();
    const tif = type === 'MARKET'
      ? (payload.tif ? String(payload.tif).toUpperCase() : 'GTC')
      : String(payload.tif || 'GTC').toUpperCase();
    const qty = Math.floor(Number(payload.qty) || 0);
    const price = type === 'LIMIT' ? round2(payload.price) : undefined;
    if (qty <= 0) return { ok: false, error: '数量必须大于 0' };

    const mCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];
    let frozenCash = 0;
    let reservedStockQty = 0;
    if (side === 'buy') {
      const refPx = type === 'LIMIT'
        ? (price || 0)
        : (this.multiAgentMarket.spotBooks[`${marketId}|${prodId}`]?.bestAsk() || this.state.markets[marketId]?.currentPrices[prodId] || 10);
      if (refPx <= 0) return { ok: false, error: '无效价格' };
      const need = round2(refPx * qty * (1 + EXCHANGE_FEES.spot.taker + mCfg.transportCostRate));
      if (this.state.cash < need) {
        const msg = `可用现金不足，预计需要 ¥${need.toFixed(2)}`;
        this.notify(msg, 'error', 'error');
        return { ok: false, error: msg };
      }
      if (type === 'LIMIT' || type === 'MARKET') {
        this.state.cash = round2(this.state.cash - need);
        frozenCash = need;
      }
    } else {
      if (this.getWarehouseItemCount(prodId, true) < qty) {
        const msg = `可用库存不足（${getProductName(prodId)}）`;
        this.notify(msg, 'error', 'error');
        return { ok: false, error: msg };
      }
      if (type === 'LIMIT' || type === 'MARKET') {
        this._reserveWarehouseItem(prodId, qty);
        reservedStockQty = qty;
      }
    }

    if (type === 'STOP_MARKET' || type === 'STOP_LIMIT') {
      if (side === 'buy' && frozenCash === 0) {
        const estPx = Number(payload.limitPrice || payload.triggerPrice || 10);
        const need = round2(estPx * qty * (1 + EXCHANGE_FEES.spot.taker + mCfg.transportCostRate));
        if (this.state.cash < need) return { ok: false, error: '可用现金不足以挂条件买单' };
        this.state.cash = round2(this.state.cash - need);
        frozenCash = need;
      } else if (side === 'sell' && reservedStockQty === 0) {
        this._reserveWarehouseItem(prodId, qty);
        reservedStockQty = qty;
      }
      const res = this.multiAgentMarket.submitPlayerSpotStopOrder(marketId, prodId, {
        side, type, triggerPrice: Number(payload.triggerPrice), triggerDirection: payload.triggerDirection || (side === 'buy' ? 'gte' : 'lte'),
        triggerSource: payload.triggerSource || 'last', limitPrice: payload.limitPrice ? Number(payload.limitPrice) : null,
        qty, frozenCash, remainingFrozenCash: frozenCash, reservedStockQty
      });
      if (!res?.ok) {
        if (frozenCash > 0) this.state.cash = round2(this.state.cash + frozenCash);
        if (reservedStockQty > 0) this._unreserveWarehouseItem(prodId, reservedStockQty);
        this.notify(res?.reason || '条件单被拒绝', 'error', 'error');
        return { ok: false, error: res?.reason };
      }
      this._syncSpotOrdersState();
      this.markDirty('cash', 'warehouse', 'spotOrders');
      this.notify(`已挂现货条件单 ${res.orderId}`, 'success', 'click');
      return { ok: true, data: res };
    }

    const res = this.multiAgentMarket.submitPlayerSpotOrder(marketId, prodId, {
      side, type, tif, price, qty, frozenCash, remainingFrozenCash: frozenCash, reservedStockQty
    });
    if (!res?.ok && (res?.filled || 0) === 0) {
      if (frozenCash > 0) this.state.cash = round2(this.state.cash + frozenCash);
      const remStock = res?.order ? (Number(res.order.reservedStockQty) || 0) : reservedStockQty;
      if (remStock > 0) {
        this._unreserveWarehouseItem(prodId, remStock);
        if (res?.order) res.order.reservedStockQty = 0;
      }
      this.notify(res?.reason || '委托未成交/被拒', 'warn', 'error');
    } else if (type === 'MARKET' && (res?.remaining || 0) > 0 && res?.order?.tif !== 'IOC') {
      const oppPx = res?.order?.price != null ? `¥${Number(res.order.price).toFixed(2)}` : '最远对手价';
      this.notify(
        res.filled > 0
          ? `市价单已成交 ${res.filled}，余 ${res.remaining} 已按市场最远对手价限价（${oppPx}）挂单追价直至全部成交`
          : `市价单 ${res.orderId} 已按市场最远对手价限价（${oppPx}）挂单，随盘口追价直至全部成交`,
        'info',
        'click'
      );
    }
    this._syncSpotOrdersState();
    this.bookDirtyKeys.add(`${marketId}|${prodId}`);
    this.markDirty('cash', 'warehouse', 'spotOrders', 'spotFills');
    return { ok: !!res?.ok, data: res, error: res?.ok ? undefined : res?.reason };
  }

  cancelSpotOrder(orderId: string, isStop = false): { ok: boolean } {
    if (!this.multiAgentMarket) return { ok: false };
    if (isStop) this.multiAgentMarket.cancelPlayerSpotStopOrder(orderId);
    else this.multiAgentMarket.cancelPlayerSpotOrder(orderId);
    this._syncSpotOrdersState();
    this.markDirty('cash', 'warehouse', 'spotOrders');
    this.notify(`已撤单 ${orderId}`, 'info', 'click');
    return { ok: true };
  }

  cancelAllSpotOrders(): { ok: boolean; count: number } {
    if (!this.multiAgentMarket) return { ok: false, count: 0 };
    const orders = [...this.multiAgentMarket.playerOrders];
    const stops = this.multiAgentMarket.getAllSpotStopOrders('PLAYER');
    for (const o of orders) this.multiAgentMarket.cancelPlayerSpotOrder(o.orderId);
    for (const s of stops) this.multiAgentMarket.cancelPlayerSpotStopOrder(s.orderId);
    this._syncSpotOrdersState();
    this.markDirty('cash', 'warehouse', 'spotOrders');
    return { ok: true, count: orders.length + stops.length };
  }

  // ==========================================
  // Futures Trading (NO Daily Limit, 2x–33x, Delivery)
  // ==========================================
  generateDailyFuturesContracts(): void {
    const f = this.state.futures;
    const allIds = getAllFuturesProductIds();
    for (const prodId of allIds) {
      if (f.quotes[prodId]) continue;
      const base = this.state.markets?.local?.currentPrices?.[prodId] || this.getProductEconomicBasePrice(prodId);
      const history = [];
      let prev = round2(base);
      for (let i = 60; i >= 1; i--) {
        const open = prev;
        const close = round2(Math.max(0.8, open * (1 + (Math.random() - 0.5) * 0.06)));
        const pad = Math.max(0.05, open * 0.015);
        history.push({ open, high: round2(Math.max(open, close) + Math.random() * pad), low: round2(Math.max(0.5, Math.min(open, close) - Math.random() * pad)), close, volume: randInt(200, 900), day: 61 - i });
        prev = close;
      }
      const spotAnchor = this.state.markets?.local?.currentPrices?.[prodId] || prev;
      history[history.length - 1].close = round2(spotAnchor);
      f.quotes[prodId] = {
        id: `FUT_${prodId}`, productId: prodId, contractSize: 100, price: round2(spotAnchor), previousPrice: history[history.length - 2].close,
        dayOpenPrice: round2(spotAnchor), deliveryDay: this.getNextUnifiedDeliveryDay(this.state.time.totalDaysPassed), marginRate: 0.1, maintenanceMarginRate: 0.065,
        volume: 0, openInterest: 0, tick: 0.01, history, markPrice: round2(spotAnchor), indexPrice: round2(spotAnchor), limitUp: null, limitDown: null, basis: 0
      };
    }
    f.available = allIds.map(pid => f.quotes[pid]);
  }

  calculateLiquidationPrice(side: 'long' | 'short', entry: number, marginRate: number, maintRate: number): number {
    const cushion = Math.max(0.01, marginRate - maintRate);
    return round2(side === 'long' ? Math.max(0.01, entry * (1 - cushion)) : entry * (1 + cushion));
  }

  getCrossFuturesAccountMetrics() {
    const f = this.state.futures;
    const marginMode: 'isolated' | 'cross' = f.marginMode === 'cross' ? 'cross' : 'isolated';
    const cash = Number(this.state.cash) || 0;
    const frozenMargin = (f.openOrders || []).reduce((s: number, o: any) => s + (Number(o.frozenMargin) || 0), 0);
    let totalPosMargin = 0;
    let totalUnrealizedPnl = 0;
    let totalNotional = 0;
    for (const pos of f.positions || []) {
      const q = f.quotes?.[pos.productId];
      const mark = q?.markPrice || q?.price || pos.entryPrice;
      const unreal = pos.side === 'long' ? (mark - pos.entryPrice) * pos.contracts : (pos.entryPrice - mark) * pos.contracts;
      totalPosMargin += Number(pos.margin) || 0;
      totalUnrealizedPnl += unreal;
      totalNotional += mark * pos.contracts;
    }
    const crossEquity = cash + frozenMargin + totalPosMargin + totalUnrealizedPnl;
    const riskRatioPct = crossEquity > 0 ? round2((totalNotional / crossEquity) * 100) : (totalNotional > 0 ? 9999 : 0);
    return {
      marginMode,
      cash: round2(cash),
      frozenMargin: round2(frozenMargin),
      totalPosMargin: round2(totalPosMargin),
      totalUnrealizedPnl: round2(totalUnrealizedPnl),
      crossEquity: round2(crossEquity),
      totalNotional: round2(totalNotional),
      riskRatioPct
    };
  }

  setFuturesMarginMode(mode: string): { ok: boolean; data?: any; error?: string } {
    const next: 'isolated' | 'cross' = mode === 'cross' ? 'cross' : 'isolated';
    this.state.futures.marginMode = next;
    this.markDirty('futures', 'cash');
    this.notify(
      next === 'cross'
        ? '已开启全仓保证金：全部账户资金共担浮盈亏，资金亏完才会强平！'
        : '已切换为逐仓保证金：各仓位保证金独立核算风险。',
      next === 'cross' ? 'warn' : 'info',
      'click'
    );
    return { ok: true, data: { marginMode: next } };
  }

  private _syncFuturesOrdersState(): void {
    if (!this.multiAgentMarket) return;
    this.state.futures.openOrders = this.multiAgentMarket.playerFutOrders.map((o: any) => ({
      orderId: o.orderId, productId: o.productId, side: o.side, positionAction: o.positionAction,
      type: o.type || 'LIMIT', originalType: o.originalType || o.type || 'LIMIT',
      pegMode: o.pegMode || null, isLiquidation: !!o.isLiquidation,
      tif: o.tif, price: o.price, quantity: o.quantity, remaining: o.remaining,
      frozenMargin: o.remainingFrozenCash || 0, reservedStockQty: o.reservedStockQty || 0,
      marginRate: o.marginRate, deliveryDays: o.deliveryDays
    }));
    this.state.futures.stopOrders = this.multiAgentMarket.getAllFutStopOrders('PLAYER').map((s: any) => ({
      orderId: s.orderId, productId: s.productId, side: s.side, positionAction: s.positionAction,
      type: s.type, triggerPrice: s.triggerPrice, triggerDirection: s.triggerDirection,
      triggerSource: s.triggerSource, limitPrice: s.limitPrice, quantity: s.quantity,
      reservedStockQty: s.reservedStockQty || 0
    }));
  }

  submitFuturesOrder(payload: Record<string, any>): { ok: boolean; data?: any; error?: string } {
    if (!this.multiAgentMarket) return { ok: false, error: '期货引擎未就绪' };
    const prodId = payload.productId || this.currentFutureProductId;
    if (this.isProductMarketClosed(prodId)) {
      const msg = `${getProductName(prodId)} 市场交易已暂时关闭`;
      this.notify(msg, 'error', 'error');
      return { ok: false, error: msg };
    }
    const side: 'buy' | 'sell' = payload.side === 'sell' ? 'sell' : 'buy';
    const type = String(payload.type || 'MARKET').toUpperCase();
    const tif = type === 'MARKET'
      ? (payload.tif ? String(payload.tif).toUpperCase() : 'GTC')
      : String(payload.tif || 'GTC').toUpperCase();
    const action: 'open' | 'close' = payload.positionAction === 'close' ? 'close' : 'open';
    const qty = Math.floor(Number(payload.qty) || 0); // kg (lots * 100)
    const reqMarginRate = clamp(Number(payload.marginRate) || 0.1, 0.03, 0.5);
    const dynFloor = Number(this.state.futures.quotes?.[prodId]?.dynamicMarginRate || this.multiAgentMarket.futuresState?.[prodId]?.dynamicMarginRate || 0);
    const marginRate = action === 'open' && dynFloor > reqMarginRate ? dynFloor : reqMarginRate;
    const maintRate = Math.max(0.03, +(marginRate * 0.65).toFixed(4));
    const deliveryDay = this.getNextUnifiedDeliveryDay(this.state.time.totalDaysPassed);
    const deliveryDays = Math.max(1, deliveryDay - this.state.time.totalDaysPassed);
    if (qty <= 0) return { ok: false, error: '数量必须大于 0' };

    let frozenCash = 0;
    let reservedStockQty = 0;
    const isCross = this.state.futures.marginMode === 'cross';
    if (action === 'open') {
      const refPx = type === 'LIMIT'
        ? round2(payload.price)
        : (this.multiAgentMarket.futBooks[prodId]?.bestAsk() || this.multiAgentMarket.futBooks[prodId]?.bestBid() || this.multiAgentMarket.futBooks[prodId]?.lastTradePrice || this.state.futures.quotes[prodId]?.price || 10);
      const need = round2(refPx * qty * (marginRate + EXCHANGE_FEES.futures.taker));
      const metrics = isCross ? this.getCrossFuturesAccountMetrics() : null;
      const availCash = isCross && metrics
        ? Math.min(this.state.cash, this.state.cash + Math.min(0, metrics.totalUnrealizedPnl))
        : this.state.cash;
      if (availCash < need) {
        const msg = isCross
          ? `全仓可用资金不足（已扣除持仓浮亏），预计需 ¥${need.toFixed(2)}`
          : `可用现金不足，预计需要保证金+手续费 ¥${need.toFixed(2)}`;
        this.notify(msg, 'error', 'error');
        return { ok: false, error: msg };
      }
      if (type === 'LIMIT' || type === 'MARKET' || type === 'STOP_MARKET' || type === 'STOP_LIMIT') {
        this.state.cash = round2(this.state.cash - need);
        frozenCash = need;
      }
    } else if (payload.targetPositionId) {
      const pos = this.state.futures.positions.find((p: any) => p.id === payload.targetPositionId);
      if (!pos) return { ok: false, error: '目标持仓不存在' };
      if (pos.liquidating) return { ok: false, error: '该持仓正在强制平仓吃单中，无法重复操作' };
      const avail = pos.contracts - (pos.lockedContracts || 0);
      if (avail < qty) return { ok: false, error: `可平仓数量不足 (${avail})` };
      if (type === 'LIMIT' || type === 'MARKET') pos.lockedContracts = (pos.lockedContracts || 0) + qty;
    }

    if (type === 'STOP_MARKET' || type === 'STOP_LIMIT') {
      const res = this.multiAgentMarket.submitPlayerFuturesStopOrder(prodId, {
        side, type, triggerPrice: Number(payload.triggerPrice), triggerDirection: payload.triggerDirection || (side === 'buy' ? 'gte' : 'lte'),
        triggerSource: payload.triggerSource || 'mark', limitPrice: payload.limitPrice ? Number(payload.limitPrice) : null,
        qty, positionAction: action, targetPositionId: payload.targetPositionId || null,
        marginRate, maintRate, marginMode: this.state.futures.marginMode, deliveryDays,
        frozenCash, remainingFrozenCash: frozenCash, reservedStockQty
      });
      if (!res?.ok) {
        if (frozenCash > 0) this.state.cash = round2(this.state.cash + frozenCash);
        if (reservedStockQty > 0) this._unreserveWarehouseItem(prodId, reservedStockQty);
        this.notify(res?.reason || '期货条件单被拒', 'error', 'error');
        return { ok: false, error: res?.reason };
      }
      this._syncFuturesOrdersState();
      this.markDirty('cash', 'futures', 'warehouse');
      this.notify(`已挂期货条件单 ${res.orderId}`, 'success', 'click');
      return { ok: true, data: res };
    }

    const res = this.multiAgentMarket.submitPlayerFuturesOrder(prodId, {
      side, type, tif, price: type === 'LIMIT' ? round2(payload.price) : undefined,
      qty, positionAction: action, targetPositionId: payload.targetPositionId || null,
      marginRate, maintRate, marginMode: this.state.futures.marginMode, deliveryDays,
      frozenCash, remainingFrozenCash: frozenCash, reservedStockQty
    });
    if (!res?.ok && (res?.filled || 0) === 0) {
      if (frozenCash > 0) this.state.cash = round2(this.state.cash + frozenCash);
      const remStock = res?.order ? (Number(res.order.reservedStockQty) || 0) : reservedStockQty;
      if (remStock > 0) {
        this._unreserveWarehouseItem(prodId, remStock);
        if (res?.order) res.order.reservedStockQty = 0;
      }
      if (action === 'close' && payload.targetPositionId && (type === 'LIMIT' || type === 'MARKET')) {
        const pos = this.state.futures.positions.find((p: any) => p.id === payload.targetPositionId);
        if (pos) pos.lockedContracts = Math.max(0, (pos.lockedContracts || 0) - qty);
      }
      this.notify(res?.reason || '期货委托未成交', 'warn', 'error');
    } else if (type === 'MARKET' && (res?.remaining || 0) > 0 && res?.order?.tif !== 'IOC') {
      const oppPx = res?.order?.price != null ? `¥${Number(res.order.price).toFixed(2)}` : '最远对手价';
      this.notify(
        res.filled > 0
          ? `期货市价单已成交 ${res.filled}kg，余 ${res.remaining}kg 按市场最远对手价限价（${oppPx}）持续追价直至全部成交`
          : `期货市价单 ${res.orderId} 已按市场最远对手价限价（${oppPx}）挂单，随盘口追价直至全部成交`,
        'info',
        'click'
      );
    }
    this._syncFuturesOrdersState();
    this.bookDirtyKeys.add(`FUT|${prodId}`);
    this.markDirty('cash', 'futures', 'warehouse');
    return { ok: !!res?.ok, data: res, error: res?.ok ? undefined : res?.reason };
  }

  closeAllFuturesPositions(): { ok: boolean; count: number } {
    const list = [...this.state.futures.positions];
    let count = 0;
    for (const pos of list) {
      if (pos.liquidating) continue;
      const avail = pos.contracts - (pos.lockedContracts || 0);
      if (avail <= 0) continue;
      const side = pos.side === 'long' ? 'sell' : 'buy';
      const res = this.submitFuturesOrder({ productId: pos.productId, side, type: 'MARKET', qty: avail, positionAction: 'close', targetPositionId: pos.id });
      if (res.ok) count++;
    }
    return { ok: count > 0, count };
  }

  cancelFuturesOrder(orderId: string, isStop = false): { ok: boolean; error?: string } {
    if (!this.multiAgentMarket) return { ok: false, error: '期货引擎未就绪' };
    if (isStop) {
      this.multiAgentMarket.cancelPlayerFuturesStopOrder(orderId);
    } else {
      const target = this.multiAgentMarket.playerFutOrders.find((o: any) => o.orderId === orderId);
      if (target?.isLiquidation) {
        const msg = '强平单正在持续吃单，禁止手动撤销';
        this.notify(msg, 'error', 'error');
        return { ok: false, error: msg };
      }
      this.multiAgentMarket.cancelPlayerFuturesOrder(orderId);
    }
    this._syncFuturesOrdersState();
    this.markDirty('cash', 'futures', 'warehouse');
    return { ok: true };
  }

  cancelAllFuturesOrders(): { ok: boolean; count: number } {
    if (!this.multiAgentMarket) return { ok: false, count: 0 };
    const orders = this.multiAgentMarket.playerFutOrders.filter((o: any) => !o.isLiquidation);
    const stops = this.multiAgentMarket.getAllFutStopOrders('PLAYER');
    for (const o of orders) this.multiAgentMarket.cancelPlayerFuturesOrder(o.orderId);
    for (const s of stops) this.multiAgentMarket.cancelPlayerFuturesStopOrder(s.orderId);
    this._syncFuturesOrdersState();
    this.markDirty('cash', 'futures', 'warehouse');
    return { ok: true, count: orders.length + stops.length };
  }

  checkIntradayFuturesRisk(): void {
    const f = this.state.futures;
    if (!f.positions?.length) return;

    if (f.marginMode === 'cross') {
      const metrics = this.getCrossFuturesAccountMetrics();
      // Cross margin: NEVER liquidate while total account funds + position margins + unrealized PnL > 0!
      if (metrics.crossEquity > 0) return;

      const toLiq = f.positions.filter((p: any) => !p.liquidating);
      if (!toLiq.length) return;

      this.cancelAllFuturesOrders();
      for (const pos of toLiq) {
        const closeSide: 'buy' | 'sell' = pos.side === 'long' ? 'sell' : 'buy';
        pos.liquidating = true;
        pos.lockedContracts = pos.contracts;
        if (pos.side === 'short' && (pos.reservedStockQty || 0) > 0) {
          this._unreserveWarehouseItem(pos.productId, pos.reservedStockQty);
          pos.reservedStockQty = 0;
        }
        const res = this.multiAgentMarket?.executeLiquidationOrder?.(pos.productId, closeSide, pos.contracts, 'PLAYER', {
          usePlayerCallback: true,
          targetPositionId: pos.id,
          isCrossLiq: true
        });
        if (!res) {
          this._applyFuturesCloseFill(pos.productId, pos.side, pos.contracts, pos.entryPrice, 0, pos.id, { isLiquidation: true, isCrossLiq: true });
        }
      }
      this._syncFuturesOrdersState();
      this.addNews('全仓强平', `您的全仓账户总权益归零，全部期货持仓已按市场最远对手价挂限价单持续追价直至全部平仓`);
      this.notify('全仓强平：全部资金已亏完，强平单已按市场最远对手价限价挂单持续追价直至全部平仓', 'error', 'error');
      this.markDirty('cash', 'futures', 'warehouse', 'news');
      return;
    }

    const list = [...f.positions];
    for (const pos of list) {
      if (pos.liquidating) continue;
      const q = f.quotes[pos.productId];
      const mark = q?.markPrice || q?.price || pos.entryPrice;
      const unreal = pos.side === 'long' ? (mark - pos.entryPrice) * pos.contracts : (pos.entryPrice - mark) * pos.contracts;
      if (pos.margin + unreal <= mark * pos.contracts * pos.maintenanceMarginRate) {
        const closeSide: 'buy' | 'sell' = pos.side === 'long' ? 'sell' : 'buy';
        // Cancel existing non-liquidation close orders on this position first
        const cancelIds = (this.multiAgentMarket?.playerFutOrders || [])
          .filter((o: any) => !o.isLiquidation && o.targetPositionId === pos.id)
          .map((o: any) => o.orderId);
        for (const oid of cancelIds) this.multiAgentMarket?.cancelPlayerFuturesOrder(oid);
        pos.liquidating = true;
        pos.lockedContracts = pos.contracts;
        if (pos.side === 'short' && (pos.reservedStockQty || 0) > 0) {
          this._unreserveWarehouseItem(pos.productId, pos.reservedStockQty);
          pos.reservedStockQty = 0;
        }
        const res = this.multiAgentMarket?.executeLiquidationOrder?.(pos.productId, closeSide, pos.contracts, 'PLAYER', {
          usePlayerCallback: true,
          targetPositionId: pos.id
        });
        this._syncFuturesOrdersState();
        const statusDesc = (res?.remaining || 0) > 0
          ? `已成交 ${res.filled}kg，余 ${res.remaining}kg 按市场最远对手价限价（¥${Number(res?.order?.price || mark).toFixed(2)}）持续追价直至全部平仓`
          : `已按均价 ¥${(res?.avgPrice || mark).toFixed(2)} 全部清算`;
        this.addNews('爆仓强平', `您的 ${getProductName(pos.productId)} ${pos.side === 'long' ? '多' : '空'}头触发强平：${statusDesc}`);
        this.notify(`期货强平：${getProductName(pos.productId)} ${statusDesc}`, 'error', 'error');
        this.markDirty('cash', 'futures', 'warehouse', 'news');
      }
    }
  }

  private _calcPlayerDeliverableQty(pos: any): number {
    if (!pos || pos.contracts <= 0) return 0;
    if (pos.side === 'long') {
      const mPerUnit = pos.margin / Math.max(1, pos.contracts);
      const tailPerUnit = Math.max(0, pos.entryPrice - mPerUnit);
      let byCash = tailPerUnit <= 0 ? pos.contracts : Math.min(pos.contracts, Math.floor(Math.max(0, this.state.cash) / tailPerUnit));
      if (byCash > 0 && !this.canAddWarehouseItem(pos.productId, byCash, '优质')) {
        // Binary search max warehouse-fittable qty for partial physical delivery
        let lo = 0, hi = byCash;
        while (lo < hi) {
          const mid = (lo + hi + 1) >>> 1;
          if (this.canAddWarehouseItem(pos.productId, mid, '优质')) lo = mid;
          else hi = mid - 1;
        }
        byCash = lo;
      }
      return byCash;
    }
    const locked = Number(pos.reservedStockQty) || 0;
    return Math.min(pos.contracts, Math.floor(this.getWarehouseItemCount(pos.productId, true) + locked));
  }

  private _deliveryForceCloseQty(pos: any, closeQty: number, reasonPrefix: string, isPartial: boolean): void {
    const f = this.state.futures;
    const mark = f.quotes[pos.productId]?.markPrice || f.quotes[pos.productId]?.indexPrice || pos.entryPrice;
    const closeSide: 'buy' | 'sell' = pos.side === 'long' ? 'sell' : 'buy';
    const qtyToClose = Math.max(0, Math.min(pos.contracts - (isPartial ? (pos.lockedContracts || 0) : 0), Math.floor(closeQty)));
    if (qtyToClose <= 0) return;

    if (!isPartial) {
      const cancelIds = (this.multiAgentMarket?.playerFutOrders || [])
        .filter((o: any) => !o.isLiquidation && o.targetPositionId === pos.id)
        .map((o: any) => o.orderId);
      for (const oid of cancelIds) this.multiAgentMarket?.cancelPlayerFuturesOrder(oid);
      pos.liquidating = true;
      pos.lockedContracts = pos.contracts;
    } else {
      pos.lockedContracts = Math.min(pos.contracts, (pos.lockedContracts || 0) + qtyToClose);
      if (pos.lockedContracts >= pos.contracts) pos.liquidating = true;
    }

    const res = this.multiAgentMarket?.executeLiquidationOrder?.(pos.productId, closeSide, qtyToClose, 'PLAYER', {
      usePlayerCallback: true,
      targetPositionId: pos.id,
      isDeliveryLiquidation: true,
      feeRateOverride: EXCHANGE_FEES.futures.deliveryLiquidation
    });
    this._syncFuturesOrdersState();
    const statusDesc = (res?.remaining || 0) > 0
      ? `已成交 ${res.filled}kg，余 ${res.remaining}kg 按市场最远对手价限价（¥${Number(res?.order?.price || mark).toFixed(2)}）持续追价直至全部平仓（扣 5% 强平费）`
      : `强平 ${qtyToClose}kg @ ¥${(res?.avgPrice || mark).toFixed(2)}（扣 5% 强平费）`;
    this.addNews(isPartial ? '交割前强制减仓' : '交割违约强平', `${getProductName(pos.productId)} ${reasonPrefix}：${statusDesc}`);
    this.notify(`${reasonPrefix}：${getProductName(pos.productId)} ${statusDesc}`, 'error', 'error');
    this.markDirty('cash', 'futures', 'warehouse', 'news');
  }

  processFuturesDailyCheck(): void {
    const f = this.state.futures;
    const today = this.state.time.totalDaysPassed;
    const list = [...f.positions];
    for (const pos of list) {
      if (pos.liquidating) continue;
      const dDay = pos.deliveryDay || this.getNextUnifiedDeliveryDay(today);
      const left = dDay - today;

      // T-3 / T-2 / T-1：检测资金/库存是否足够实物交割，不足则提前强制减仓
      if (left === 3 || left === 2 || left === 1) {
        const maxDeliv = this._calcPlayerDeliverableQty(pos);
        const excess = pos.contracts - maxDeliv;
        if (excess > 0) {
          const ratio = left === 3 ? 0.35 : (left === 2 ? 0.50 : 0.75);
          const availClose = Math.max(0, pos.contracts - (pos.lockedContracts || 0));
          const reduceQty = Math.min(availClose, Math.max(1, Math.ceil(excess * ratio)));
          if (reduceQty > 0) {
            this._deliveryForceCloseQty(pos, reduceQty, `交割前D-${left}${pos.side === 'long' ? '资金' : '货物'}不足强制减仓`, true);
          }
        } else {
          this.notify(`交割提醒：${getProductName(pos.productId)} ${pos.contracts}kg 还剩 ${left} 天统一实物交割（当前资金/库存充足）`, 'warn');
        }
        continue;
      }
      if (left > 0) continue;

      // T-0 统一交割日：优先在自身交割能力内执行实物交割，超出部分强制平仓（5%违约费）
      const lockedForThis = Number(pos.reservedStockQty) || 0;
      const maxDeliv = this._calcPlayerDeliverableQty(pos);
      if (maxDeliv > 0) {
        const frac = maxDeliv / Math.max(1, pos.contracts);
        const relMargin = round2(pos.margin * frac);
        const notional = pos.entryPrice * maxDeliv;
        if (pos.side === 'long') {
          const tail = Math.max(0, notional - relMargin);
          this.state.cash = Math.max(0, round2(this.state.cash - tail));
          this.addWarehouseItem(pos.productId, maxDeliv, 85, '优质', true);
          this.addLog(`期货多头实物交割成功：${getProductName(pos.productId)} ${maxDeliv}kg 入库，补缴尾款 ¥${round2(tail)}`);
          this.notify(`交割成功：收到 ${getProductName(pos.productId)} ${maxDeliv}kg`, 'success', 'coin');
        } else {
          if (lockedForThis > 0) {
            const takeLock = Math.min(lockedForThis, maxDeliv);
            this._unreserveWarehouseItem(pos.productId, takeLock);
            pos.reservedStockQty = Math.max(0, lockedForThis - takeLock);
          }
          this.consumeWarehouseItem(pos.productId, maxDeliv, true);
          this.state.cash = round2(this.state.cash + notional + relMargin);
          this.state.finance.totalRevenue += notional;
          this.addLog(`期货空头实物交割成功：交付 ${getProductName(pos.productId)} ${maxDeliv}kg，收回 ¥${round2(notional + relMargin)}`);
          this.notify(`交割成功：交付 ${getProductName(pos.productId)} ${maxDeliv}kg`, 'success', 'coin');
        }
        pos.contracts -= maxDeliv;
        pos.margin = Math.max(0, round2(pos.margin - relMargin));
        if (pos.contracts <= 0) {
          f.positions = f.positions.filter((p: any) => p.id !== pos.id);
        }
        this.markDirty('cash', 'futures', 'warehouse', 'finance');
      }

      if (pos.contracts > 0) {
        if (pos.side === 'short' && (pos.reservedStockQty || 0) > 0) {
          this._unreserveWarehouseItem(pos.productId, pos.reservedStockQty);
          pos.reservedStockQty = 0;
        }
        this._deliveryForceCloseQty(pos, pos.contracts, '交割日超出交割能力强制平仓', false);
      }
    }
  }

  private _deliveryDefaultForceClose(pos: any): void {
    this._deliveryForceCloseQty(pos, pos.contracts, '交割违约强平', false);
  }

  // ==========================================
  // Admin Console & Full Backend (Password: 715202)
  // ==========================================
  adminAction(password: string, op: string, payload?: Record<string, any>): { ok: boolean; error?: string; data?: any } {
    if (String(password) !== ADMIN_PASSWORD) {
      this.notify('管理密码错误', 'error', 'error');
      return { ok: false, error: '管理密码错误' };
    }
    if (op === 'unlock') return { ok: true };
    if (op === 'set_cash') {
      const raw = payload?.amount;
      if (raw === '' || raw == null) {
        this.notify('请输入有效的账户金额', 'error', 'error');
        return { ok: false, error: '请输入有效的账户金额' };
      }
      const amount = Number(raw);
      if (!Number.isFinite(amount) || amount < 0 || amount > 1e12) {
        this.notify('账户金额需在 ¥0 ~ ¥1,000,000,000,000 之间', 'error', 'error');
        return { ok: false, error: '账户金额需在 0 ~ 1,000,000,000,000 之间' };
      }
      const target = round2(amount);
      this.state.cash = target;
      this.markDirty('cash', 'finance');
      this.addLog(`管理员将账户现金修改为 ¥${target.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`);
      this.notify(`已将账户金额修改为 ¥${target.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`, 'success', 'coin');
      return { ok: true, data: { cash: target } };
    }
    if (op === 'update_sim_config') {
      const src = payload?.config || payload || {};
      const cur = { ...DEFAULT_SIM_CONFIG, ...(this.state.simConfig || {}) };
      const numOr = (v: any, fallback: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? clamp(Number(v), 0, 1) : fallback);
      const validIds = new Set(getAllMarketProductIds());
      const prevClosed: string[] = Array.isArray(cur.closedProducts) ? cur.closedProducts.map((x: any) => String(x)) : [...ALL_SEED_PRODUCT_IDS];
      const nextClosed: string[] = Array.isArray(src.closedProducts)
        ? Array.from(new Set(src.closedProducts.map((x: any) => String(x || '')).filter((id: string) => validIds.has(id))))
        : prevClosed;
      this.state.simConfig = {
        seedDropProb0: numOr(src.seedDropProb0, cur.seedDropProb0),
        seedDropProb1: numOr(src.seedDropProb1, cur.seedDropProb1),
        seedDropProb2: numOr(src.seedDropProb2, cur.seedDropProb2),
        cropDeathBaseProb: numOr(src.cropDeathBaseProb, cur.cropDeathBaseProb),
        cropDeathStressBonus: numOr(src.cropDeathStressBonus, cur.cropDeathStressBonus),
        cropDeathMaxProb: numOr(src.cropDeathMaxProb, cur.cropDeathMaxProb),
        futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS,
        closedProducts: nextClosed
      };
      if (Array.isArray(src.closedProducts)) {
        const nextSet = new Set(nextClosed);
        const reopened = prevClosed.filter(id => !nextSet.has(id));
        this.multiAgentMarket?.enforceClosedProducts?.();
        if (reopened.length > 0) this.multiAgentMarket?.reopenProductMarkets?.(reopened);
        this._syncSpotOrdersState();
        this._syncFuturesOrdersState();
        this.markDirty('markets', 'futures', 'spotOrders', 'cash', 'warehouse');
      }
      this.markDirty('simConfig');
      this.addLog(`管理员更新种植概率配置：返种0/1/2=[${Math.round(this.state.simConfig.seedDropProb0 * 100)}%/${Math.round(this.state.simConfig.seedDropProb1 * 100)}%/${Math.round(this.state.simConfig.seedDropProb2 * 100)}%]，基础死亡率=${(this.state.simConfig.cropDeathBaseProb * 100).toFixed(1)}%，停市商品=${nextClosed.length}种`);
      this.notify('已保存种植与种子掉落概率配置', 'success', 'click');
      return { ok: true, data: { simConfig: this.state.simConfig } };
    }
    if (op === 'update_closed_products') {
      const allIds = getAllMarketProductIds();
      const validIds = new Set(allIds);
      const cur = { ...DEFAULT_SIM_CONFIG, ...(this.state.simConfig || {}) };
      const prevClosed: string[] = Array.isArray(cur.closedProducts) ? cur.closedProducts.map((x: any) => String(x)) : [...ALL_SEED_PRODUCT_IDS];
      let nextSet = new Set(prevClosed.filter(id => validIds.has(id)));
      const preset = String(payload?.preset || '');
      if (preset === 'close_all_seeds') {
        ALL_SEED_PRODUCT_IDS.forEach(id => { if (validIds.has(id)) nextSet.add(id); });
      } else if (preset === 'open_all_seeds') {
        ALL_SEED_PRODUCT_IDS.forEach(id => nextSet.delete(id));
      } else if (preset === 'close_all') {
        allIds.forEach(id => nextSet.add(id));
      } else if (preset === 'open_all') {
        nextSet = new Set();
      } else if (Array.isArray(payload?.closedProducts)) {
        nextSet = new Set(payload.closedProducts.map((x: any) => String(x || '')).filter((id: string) => validIds.has(id)));
      } else if (payload?.productId !== undefined) {
        const pid = String(payload.productId || '');
        if (!validIds.has(pid)) return { ok: false, error: `未知商品ID: ${pid}` };
        if (payload.closed) nextSet.add(pid);
        else nextSet.delete(pid);
      } else {
        return { ok: false, error: '请提供 closedProducts、productId+closed 或 preset 参数' };
      }
      const nextClosed = Array.from(nextSet);
      const reopened = prevClosed.filter(id => !nextSet.has(id));
      const newlyClosed = nextClosed.filter(id => !prevClosed.includes(id));
      this.state.simConfig = {
        ...cur,
        futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS,
        closedProducts: nextClosed
      };
      this.multiAgentMarket?.enforceClosedProducts?.();
      if (reopened.length > 0) this.multiAgentMarket?.reopenProductMarkets?.(reopened);
      this._syncSpotOrdersState();
      this._syncFuturesOrdersState();
      this.markDirty('simConfig', 'markets', 'futures', 'spotOrders', 'cash', 'warehouse');
      const desc = preset
        ? `预设 ${preset}`
        : payload?.productId
          ? `${getProductName(String(payload.productId))} ${payload.closed ? '已停市' : '已恢复交易'}`
          : `停市 ${newlyClosed.length} / 恢复 ${reopened.length}`;
      this.addLog(`管理员更新市场交易开关（${desc}），当前停市 ${nextClosed.length}/${allIds.length} 种商品`);
      this.notify(`已更新市场交易开关（当前停市 ${nextClosed.length} 种）`, 'success', 'click');
      return { ok: true, data: { closedProducts: nextClosed, newlyClosed, reopened } };
    }
    if (op === 'update_player') {
      const patch = payload?.patch || payload || {};
      if (patch.cash !== undefined && patch.cash !== '' && Number.isFinite(Number(patch.cash))) {
        this.state.cash = Math.max(0, Math.min(1e12, round2(Number(patch.cash))));
      }
      if (patch.playerCanPlant !== undefined) {
        this.state.playerCanPlant = !!patch.playerCanPlant;
      }
      if (patch.unlockedPlots !== undefined && Number.isFinite(Number(patch.unlockedPlots))) {
        const count = clamp(Math.floor(Number(patch.unlockedPlots)), 1, TOTAL_PLOTS);
        for (let i = 0; i < this.state.plots.length; i++) {
          const want = i < count;
          if (this.state.plots[i].unlocked !== want) {
            this.state.plots[i].unlocked = want;
            this.dirtyPlots.add(i);
          }
        }
      }
      if (patch.clearPlots) {
        for (let i = 0; i < this.state.plots.length; i++) {
          if (this.state.plots[i].crop) {
            this.state.plots[i].crop = null;
            this.dirtyPlots.add(i);
          }
        }
      }
      if (patch.clearInventory) {
        this.state.warehouse.items = [];
      }
      if (patch.inventorySet && typeof patch.inventorySet === 'object') {
        for (const [pid, rawQ] of Object.entries(patch.inventorySet)) {
          const q = Math.floor(Number(rawQ));
          if (!Number.isFinite(q) || q < 0) continue;
          const items: WarehouseItem[] = this.state.warehouse.items || [];
          const existingIdx = items.findIndex(x => x.cropId === pid);
          if (q === 0) {
            this.state.warehouse.items = items.filter(x => x.cropId !== pid);
          } else if (existingIdx >= 0) {
            items[existingIdx].quantity = q;
            this.state.warehouse.items = [items[existingIdx], ...items.filter((x, idx) => idx !== existingIdx && x.cropId !== pid)];
          } else {
            items.push({
              id: `adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              cropId: pid,
              quantity: q,
              qualityScore: 85,
              qualityGrade: '标准',
              storedDay: this.state.time.totalDaysPassed,
              reservedForContract: 0
            });
          }
        }
      }
      this.markDirty('cash', 'warehouse', 'finance', 'simConfig');
      this.notify('已更新真实玩家账户配置', 'success', 'coin');
      return { ok: true, data: { cash: this.state.cash, playerCanPlant: this.state.playerCanPlant } };
    }
    if (op === 'update_agent') {
      if (!this.multiAgentMarket?.updateAgentAdmin) return { ok: false, error: '撮合引擎未就绪' };
      const agentId = String(payload?.agentId || '');
      const res = this.multiAgentMarket.updateAgentAdmin(agentId, payload?.patch || payload || {});
      if (!res?.ok) return { ok: false, error: res?.error || '修改模拟账户失败' };
      this.markDirty('markets', 'futures', 'finance');
      this.notify(`已更新模拟账户 ${res.agent.name}`, 'success', 'click');
      return { ok: true, data: this._formatAdminAgentDetail(res.agent) };
    }
    if (op === 'batch_update_agents') {
      if (!this.multiAgentMarket?.agents) return { ok: false, error: '撮合引擎未就绪' };
      const role = String(payload?.role || 'all');
      const patch = payload?.patch || {};
      let updated = 0;
      for (const ag of this.multiAgentMarket.agents) {
        if (role === 'bankrupt' && ag.status !== 'BANKRUPT') continue;
        if (role !== 'all' && role !== 'bankrupt' && ag.type !== role) continue;
        const r = this.multiAgentMarket.updateAgentAdmin(ag.agentId, patch);
        if (r?.ok) updated++;
      }
      this.markDirty('markets', 'futures', 'finance');
      this.notify(`已批量更新 ${updated} 个模拟账户`, 'success', 'click');
      return { ok: true, data: { updated } };
    }
    if (op === 'reset_all_funds_500') {
      this.state.cash = 500;
      let count = 0;
      for (const ag of this.multiAgentMarket?.agents || []) {
        ag.cash = 500;
        ag.initialCapital = 500;
        ag.frozenCash = 0;
        ag.lastAction = '全服重置资金 ¥500';
        count++;
      }
      this.multiAgentMarket?._rebuildIndexes?.();
      this.markDirty('cash', 'finance', 'markets', 'futures');
      this.notify(`已将当前农场真实玩家与 ${count} 个模拟玩家资金重置为 ¥500`, 'warn', 'coin');
      return { ok: true, data: { cash: 500, agentsReset: count } };
    }
    if (op === 'cash') {
      this.state.cash += 100000;
      this.state.finance.totalRevenue += 100000;
      this.markDirty('cash', 'finance');
      this.notify('已注入测试资金 +¥100,000', 'success', 'coin');
    } else if (op === 'items') {
      for (const t of SUPPLIES_CONFIG.tools) this.addWarehouseItem(t.id, 50, 80, '标准', true);
      for (const s of SUPPLIES_CONFIG.seeds) this.addWarehouseItem(s.id, 50, 80, '标准', true);
      this.markDirty('warehouse');
      this.notify('已补充全套农资与良种各 +50', 'success', 'coin');
    } else if (op === 'mature') {
      let c = 0;
      for (const p of this.state.plots as PlotState[]) {
        if (p.crop && p.crop.stage !== 'mature') {
          p.crop.growth = 100; p.crop.stage = 'mature';
          this.dirtyPlots.add(p.id); c++;
        }
      }
      this.notify(`已催熟 ${c} 块作物`, 'success', 'harvest');
    } else if (op === 'spoil') {
      for (const p of this.state.plots as PlotState[]) {
        if (p.unlocked) { p.soilWater = 5; p.weeds = 85; p.pests = 80; this.dirtyPlots.add(p.id); }
      }
      this.notify('已触发全田干旱虫草灾难测试', 'warn', 'error');
    }
    return { ok: true };
  }

  private _formatAdminAgentDetail(a: any) {
    const getSpot = (pid: string, m: string) => this.multiAgentMarket?._getSpotRefPrice?.(pid, m) ?? this.state.markets[m]?.currentPrices?.[pid] ?? this.getRawMarketPrice(pid);
    const getMark = (pid: string) => this.multiAgentMarket?._getMarkPrice?.(pid) ?? this.state.futures.quotes[pid]?.markPrice ?? this.getRawMarketPrice(pid);
    const plots = Array.isArray(a.plots) ? a.plots : [];
    return {
      agentId: a.agentId,
      name: a.name,
      type: a.type,
      typeLabel: this.multiAgentMarket?.getParticipantRoleLabel?.(a.agentId) || a.type,
      homeMarket: a.homeMarket,
      status: a.status,
      cash: round2(a.cash),
      frozenCash: round2(a.frozenCash || 0),
      initialCapital: round2(a.initialCapital ?? 500),
      equity: round2(a.computeEquity ? a.computeEquity(getSpot, getMark) : a.cash),
      loanBalance: round2(a.loanBalance || 0),
      canPlant: !!a.canPlant,
      farmPlots: Number(a.farmPlots || plots.length || 0),
      plantedPlots: plots.filter((pl: any) => !!pl.crop).length,
      specialtyCrops: [...(a.specialtyCrops || [])],
      seedPurchases: a.seedPurchases || 0,
      seedsHarvested: a.seedsHarvested || 0,
      cropsDied: a.cropsDied || 0,
      harvestedTotal: a.harvestedTotal || 0,
      riskAppetite: a.riskAppetite,
      leverageRange: [...(a.leverageRange || [0.1, 0.2])],
      reactionMs: a.reactionMs,
      specSubtype: a.specSubtype,
      sentiment: a.sentiment || 0,
      inventory: { ...(a.inventory || {}) },
      frozenInventory: { ...(a.frozenInventory || {}) },
      futPositions: JSON.parse(JSON.stringify(a.futPositions || {})),
      liquidationCount: a.liquidationCount || 0,
      deliveryCount: a.deliveryCount || 0,
      defaultCount: a.defaultCount || 0,
      lastAction: a.lastAction || ''
    };
  }

  // ==========================================
  // Delta-Sync Snapshot & Coalesced Diff Builders
  // ==========================================
  calculateTotalNetWorth(): number {
    let total = 0;
    for (const o of this.state.spotLimitOrders || []) {
      if (o.side === 'buy') total += Number(o.frozenCash) || 0;
    }
    const localPrices = this.state.markets?.local?.currentPrices || {};
    for (const it of this.state.warehouse.items || []) {
      total += it.quantity * (localPrices[it.cropId] || this.getRawMarketPrice(it.cropId));
    }
    if (this.state.futures.marginMode === 'cross') {
      const metrics = this.getCrossFuturesAccountMetrics();
      total += Math.max(0, metrics.crossEquity);
    } else {
      total += Number(this.state.cash) || 0;
      for (const o of this.state.futures.openOrders || []) total += Number(o.frozenMargin) || 0;
      for (const pos of this.state.futures.positions || []) {
        const mark = this.state.futures.quotes[pos.productId]?.markPrice || pos.entryPrice;
        const unreal = pos.side === 'long' ? (mark - pos.entryPrice) * pos.contracts : (pos.entryPrice - mark) * pos.contracts;
        total += Math.max(0, pos.margin + unreal);
      }
    }
    return round2(total);
  }

  getEcoSummary() {
    if (!this.multiAgentMarket) return { active: 0, bankrupt: 0, liquidations: 0, deliveries: 0, totalCash: 0 };
    const snap = this.multiAgentMarket.getMarketEcologySnapshot?.() || {};
    const agents = this.multiAgentMarket.agents || [];
    let active = 0, bankrupt = 0, liquidations = 0, deliveries = 0, totalCash = 0;
    for (const a of agents) {
      if (a.status === 'ACTIVE') active++;
      else bankrupt++;
      liquidations += a.liquidationCount || 0;
      deliveries += a.deliveryCount || 0;
      totalCash += a.cash || 0;
    }
    return {
      active: snap.activeCount ?? active,
      bankrupt: snap.bankruptCount ?? bankrupt,
      liquidations: snap.totalLiquidations ?? liquidations,
      deliveries: snap.totalDeliveries ?? deliveries,
      totalCash: round2(snap.totalCash ?? totalCash),
      macro: this.multiAgentMarket.getMacroSnapshot?.(this.currentFutureProductId || 'wheat')
    };
  }

  getMarketEcologyPage(params: { filter?: string; search?: string; sort?: string; page?: number; pageSize?: number }) {
    if (!this.multiAgentMarket) return { summary: this.getEcoSummary(), total: 0, page: 0, pageSize: 24, items: [], feed: [] };
    const filter = params.filter || 'all';
    const search = (params.search || '').trim().toLowerCase();
    const sort = params.sort || 'equity';
    const pageSize = Math.min(48, Math.max(12, Number(params.pageSize) || 24));
    const page = Math.max(0, Number(params.page) || 0);

    const getSpot = (pid: string, m: string) => this.multiAgentMarket._getSpotRefPrice?.(pid, m) ?? this.state.markets[m]?.currentPrices?.[pid] ?? this.getRawMarketPrice(pid);
    const getMark = (pid: string) => this.multiAgentMarket._getMarkPrice?.(pid) ?? this.state.futures.quotes[pid]?.markPrice ?? this.getRawMarketPrice(pid);

    let list = (this.multiAgentMarket.agents || []).map((a: any) => {
      const equity = round2(a.computeEquity ? a.computeEquity(getSpot, getMark) : a.cash);
      const typeLabel = this.multiAgentMarket?.getParticipantRoleLabel?.(a.agentId) || a.type;
      return {
        agentId: a.agentId,
        name: a.name,
        type: a.type,
        typeLabel,
        homeMarket: a.homeMarket,
        status: a.status,
        cash: round2(a.cash),
        frozenCash: round2(a.frozenCash || 0),
        equity,
        pnl: round2(equity - (a.initialCapital || equity)),
        liquidationCount: a.liquidationCount || 0,
        deliveryCount: a.deliveryCount || 0,
        defaultCount: a.defaultCount || 0,
        lastAction: a.lastAction || ''
      };
    });
    if (filter === 'bankrupt') list = list.filter((x: any) => x.status === 'BANKRUPT');
    else if (filter !== 'all') list = list.filter((x: any) => x.type === filter);
    if (search) {
      list = list.filter((x: any) =>
        x.name.toLowerCase().includes(search) ||
        x.type.toLowerCase().includes(search) ||
        String(x.typeLabel || '').toLowerCase().includes(search) ||
        x.homeMarket.toLowerCase().includes(search)
      );
    }

    list.sort((a: any, b: any) => {
      if (sort === 'pnl') return b.pnl - a.pnl;
      if (sort === 'liq') return b.liquidationCount - a.liquidationCount;
      if (sort === 'delivery') return b.deliveryCount - a.deliveryCount;
      return b.equity - a.equity;
    });

    const total = list.length;
    const feed = (this.multiAgentMarket.liquidationFeed || []).slice(0, 20);
    return {
      summary: this.getEcoSummary(),
      total,
      page,
      pageSize,
      items: list.slice(page * pageSize, (page + 1) * pageSize),
      feed
    };
  }

  private _enrichBook(raw: any, key: string): OrderBookSnapshot {
    const mapTrade = (t: any) => ({
      tradeId: t.tradeId, price: t.price, qty: t.qty, side: t.side, ts: t.ts,
      makerName: this.multiAgentMarket?.getParticipantName?.(t.makerOwnerId) || t.makerName,
      takerName: this.multiAgentMarket?.getParticipantName?.(t.takerOwnerId) || t.takerName,
      makerRole: t.makerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(t.makerOwnerId) || '',
      takerRole: t.takerRole || this.multiAgentMarket?.getParticipantRoleLabel?.(t.takerOwnerId) || '',
      buyAgent: t.buyAgent || (t.side === 'buy' ? t.takerOwnerId : t.makerOwnerId),
      sellAgent: t.sellAgent || (t.side === 'sell' ? t.takerOwnerId : t.makerOwnerId),
      matchType: t.matchType || 'CLOB',
      positionActionTag: t.positionActionTag
    });
    return {
      ...raw, key,
      trades: (raw.trades || []).slice(0, 8).map(mapTrade)
    };
  }

  buildSubscribedMarketData(sub: SubscriptionState, fullKlines = false) {
    if (!this.multiAgentMarket || !sub.terminalOpen) return undefined;
    const out: Record<string, any> = {};
    const limit = fullKlines ? 240 : 4;
    const spotLv = clamp(Number(sub.spotLevels) || 50, 1, 500);
    const futLv = clamp(Number(sub.futLevels) || 50, 1, 500);
    this.activeSpotLevels = spotLv;
    this.activeFutLevels = futLv;
    this.multiAgentMarket.activeSpotLevels = spotLv;
    this.multiAgentMarket.activeFutLevels = futLv;
    if (sub.activeTab === 'tab-market') {
      const sb = this.multiAgentMarket.spotBooks[`${sub.spotMarketId}|${sub.spotProductId}`];
      if (spotLv > 50 && sb && (sb.countDistinctLevels?.('buy', spotLv) < spotLv || sb.countDistinctLevels?.('sell', spotLv) < Math.min(spotLv, 50))) {
        this.multiAgentMarket.ensureBookDepth?.(sub.spotMarketId, sub.spotProductId, spotLv);
      }
      const sRaw = this.multiAgentMarket.getOrderBookSnapshot(sub.spotMarketId, sub.spotProductId, spotLv);
      out.spotBook = this._enrichBook(sRaw, `${sub.spotMarketId}|${sub.spotProductId}`);
      out.spotKlines = sub.spotKlineInterval === 'day'
        ? (this.state.markets[sub.spotMarketId]?.klineHistory?.[sub.spotProductId] || []).slice(-limit)
        : (this.multiAgentMarket.getTickKlines(sub.spotMarketId, sub.spotProductId, sub.spotKlineInterval) || []).slice(-limit);
      out.spotKlinesFull = fullKlines;
      const arb: Record<string, { bid: number | null; ask: number | null; last: number | null }> = {};
      for (const m of MARKETS_CONFIG) {
        const b = this.multiAgentMarket.spotBooks[`${m.id}|${sub.spotProductId}`];
        arb[m.id] = { bid: b?.bestBid() ?? null, ask: b?.bestAsk() ?? null, last: b?.lastTradePrice ?? null };
      }
      out.spotArb = arb;
    } else if (sub.activeTab === 'tab-futures') {
      const fb = this.multiAgentMarket.futBooks[sub.futProductId];
      if (futLv > 50 && fb && (fb.countDistinctLevels?.('buy', futLv) < futLv || fb.countDistinctLevels?.('sell', futLv) < futLv)) {
        this.multiAgentMarket.ensureFutBookDepth?.(sub.futProductId, futLv);
      }
      const fRaw = this.multiAgentMarket.getFuturesBookSnapshot(sub.futProductId, futLv);
      out.futBook = this._enrichBook(fRaw, `FUT|${sub.futProductId}`);
      out.futKlines = sub.futKlineInterval === 'day'
        ? (this.state.futures.quotes[sub.futProductId]?.history || []).slice(-limit)
        : (this.multiAgentMarket.getFutTickKlines(sub.futProductId, sub.futKlineInterval) || []).slice(-limit);
      out.futKlinesFull = fullKlines;
      const arb: Record<string, { bid: number | null; ask: number | null; last: number | null }> = {};
      for (const m of MARKETS_CONFIG) {
        const b = this.multiAgentMarket.spotBooks[`${m.id}|${sub.futProductId}`];
        arb[m.id] = { bid: b?.bestBid() ?? null, ask: b?.bestAsk() ?? null, last: b?.lastTradePrice ?? null };
      }
      out.spotArb = arb;
    }
    return Object.keys(out).length ? out : undefined;
  }

  buildCompactTicker(sub: SubscriptionState): CompactMarketTick | undefined {
    if (!this.multiAgentMarket) return undefined;
    const spotPrices: Record<string, number> = {};
    const spotBest: Record<string, { b: number | null; a: number | null; v: number }> = {};
    for (const m of MARKETS_CONFIG) {
      const bk = this.multiAgentMarket.spotBooks[`${m.id}|${sub.spotProductId}`];
      spotPrices[m.id] = bk?.lastTradePrice ?? this.state.markets[m.id]?.currentPrices?.[sub.spotProductId] ?? 0;
      spotBest[m.id] = { b: bk?.bestBid() ?? null, a: bk?.bestAsk() ?? null, v: bk?.dayVolume ?? 0 };
    }
    const fq = this.state.futures.quotes[sub.futProductId] || {};
    const fb = this.multiAgentMarket.futBooks[sub.futProductId];
    return {
      spotPrices,
      spotBest,
      futLast: fb?.lastTradePrice ?? fq.price ?? null,
      futMark: fq.markPrice ?? null,
      futIndex: fq.indexPrice ?? null,
      futOi: fq.openInterest ?? 0,
      futBasis: fq.basis ?? 0,
      regionEvent: this.multiAgentMarket.getRegionEvent(sub.spotMarketId) || null
    };
  }

  // Build compact client-facing state snapshot (omits massive inactive 60-bar K-lines of 57 products across 4 markets!)
  buildClientSnapshotState(): Record<string, any> {
    const marketSummary: Record<string, Record<string, number>> = {};
    for (const m of MARKETS_CONFIG) {
      marketSummary[m.id] = { ...(this.state.markets[m.id]?.currentPrices || {}) };
    }
    const futSummary: Record<string, any> = {};
    for (const [k, q] of Object.entries(this.state.futures.quotes) as [string, any][]) {
      futSummary[k] = {
        id: q.id, productId: q.productId, price: q.price, previousPrice: q.previousPrice,
        markPrice: q.markPrice, indexPrice: q.indexPrice, openInterest: q.openInterest,
        volume: q.volume, basis: q.basis, deliveryDay: q.deliveryDay
      };
    }
    return {
      time: this.state.time,
      timeSpeedMultiplier: this.timeSpeedMultiplier,
      cash: round2(this.state.cash),
      netWorth: this.calculateTotalNetWorth(),
      weather: this.state.weather,
      weatherForecast: this.state.weatherForecast,
      plots: this.state.plots,
      warehouse: this.state.warehouse,
      marketPrices: marketSummary,
      macroEvent: this.state.markets.local?.macroEvent || null,
      spotLimitOrders: this.state.spotLimitOrders,
      spotStopOrders: this.state.spotStopOrders,
      spotFills: this.state.spotFills.slice(0, 30),
      futures: {
        quotes: futSummary,
        positions: this.state.futures.positions,
        openOrders: this.state.futures.openOrders,
        stopOrders: this.state.futures.stopOrders,
        fills: this.state.futures.fills.slice(0, 30),
        insuranceFund: this.state.futures.insuranceFund,
        marginMode: this.state.futures.marginMode === 'cross' ? 'cross' : 'isolated'
      },
      orders: this.state.orders,
      workshop: this.state.workshop,
      upgrades: this.state.upgrades,
      workerUpgrades: this.state.workerUpgrades,
      finance: this.state.finance,
      playerCanPlant: this.state.playerCanPlant !== false,
      simConfig: { ...DEFAULT_SIM_CONFIG, ...(this.state.simConfig || {}), futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS },
      logs: this.state.logs.slice(0, 40),
      news: this.state.news.slice(0, 40),
      progression: this.state.progression
    };
  }

  harvestDelta(sub: SubscriptionState, nowMs = Date.now(), forceTicker = false) {
    const patches: Record<string, any> = {};
    if (this.dirtySlices.has('time')) { patches.time = this.state.time; patches.timeSpeedMultiplier = this.timeSpeedMultiplier; }
    if (this.dirtySlices.has('cash')) { patches.cash = round2(this.state.cash); patches.netWorth = this.calculateTotalNetWorth(); }
    if (this.dirtySlices.has('weather')) { patches.weather = this.state.weather; patches.weatherForecast = this.state.weatherForecast; }
    if (this.dirtySlices.has('warehouse')) patches.warehouse = this.state.warehouse;
    if (this.dirtySlices.has('orders')) patches.orders = this.state.orders;
    if (this.dirtySlices.has('workshop')) patches.workshop = this.state.workshop;
    if (this.dirtySlices.has('upgrades')) patches.upgrades = this.state.upgrades;
    if (this.dirtySlices.has('workerUpgrades')) patches.workerUpgrades = this.state.workerUpgrades;
    if (this.dirtySlices.has('finance')) patches.finance = this.state.finance;
    if (this.dirtySlices.has('simConfig') || this.dirtySlices.has('finance')) {
      patches.playerCanPlant = this.state.playerCanPlant !== false;
      patches.simConfig = { ...DEFAULT_SIM_CONFIG, ...(this.state.simConfig || {}), futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS };
    }
    if (this.dirtySlices.has('logs')) patches.logs = this.state.logs.slice(0, 40);
    if (this.dirtySlices.has('news')) patches.news = this.state.news.slice(0, 40);
    if (this.dirtySlices.has('progression')) patches.progression = this.state.progression;
    if (this.dirtySlices.has('spotOrders')) {
      patches.spotLimitOrders = this.state.spotLimitOrders;
      patches.spotStopOrders = this.state.spotStopOrders;
    }
    if (this.dirtySlices.has('spotFills')) patches.spotFills = this.state.spotFills.slice(0, 30);
    if (this.dirtySlices.has('futures')) {
      patches.futures = {
        positions: this.state.futures.positions,
        openOrders: this.state.futures.openOrders,
        stopOrders: this.state.futures.stopOrders,
        fills: this.state.futures.fills.slice(0, 30),
        insuranceFund: this.state.futures.insuranceFund,
        marginMode: this.state.futures.marginMode === 'cross' ? 'cross' : 'isolated'
      };
    }
    if (this.dirtySlices.has('markets')) {
      const marketSummary: Record<string, Record<string, number>> = {};
      for (const m of MARKETS_CONFIG) marketSummary[m.id] = { ...(this.state.markets[m.id]?.currentPrices || {}) };
      patches.marketPrices = marketSummary;
      patches.macroEvent = this.state.markets.local?.macroEvent || null;
    }

    const plotPatches: PlotState[] = [];
    for (const id of this.dirtyPlots) {
      if (this.state.plots[id]) plotPatches.push(this.state.plots[id]);
    }
    const workerPatches: WorkerRuntimeState[] = [];
    for (const wk of this.dirtyWorkers) {
      const found = this.workers.find(w => w.key === wk);
      if (found) workerPatches.push(found);
    }

    const subscribed = (sub.terminalOpen && (sub.activeTab === 'tab-market' || sub.activeTab === 'tab-futures'))
      ? this.buildSubscribedMarketData(sub, false)
      : undefined;
    const ticker = (forceTicker || sub.terminalOpen) ? this.buildCompactTicker(sub) : undefined;
    const notices = this.pendingNotices.length ? [...this.pendingNotices] : undefined;

    const hasContent =
      Object.keys(patches).length > 0 || plotPatches.length > 0 || workerPatches.length > 0 ||
      !!subscribed || !!ticker || !!notices;

    if (!hasContent) return null;

    this.rev += 1;
    const intervalMs = this._lastSyncFlushAt ? nowMs - this._lastSyncFlushAt : 1000;
    this._lastSyncFlushAt = nowMs;

    this.dirtySlices.clear();
    this.dirtyPlots.clear();
    this.dirtyWorkers.clear();
    this.pendingNotices.length = 0;
    this.bookDirtyKeys.clear();

    const ecoSummary = (sub.terminalOpen || forceTicker) ? this.getEcoSummary() : undefined;
    const payload = {
      type: 'delta' as const,
      rev: this.rev,
      patches,
      plotPatches: plotPatches.length ? plotPatches : undefined,
      workerPatches: workerPatches.length ? workerPatches : undefined,
      ticker,
      subscribed,
      notices,
      ecoSummary
    };
    const deltaBytes = JSON.stringify(payload).length;
    const fullBytesEst = 240_000; // Full 1,000 plots + 57-item markets + 50-level books estimate
    const savedEstPct = Math.max(0, Math.min(99.9, +((1 - deltaBytes / fullBytesEst) * 100).toFixed(1)));
    return {
      ...payload,
      telemetry: {
        rev: this.rev,
        serverTimeMs: nowMs,
        savedEstPct,
        deltaBytes,
        fullBytesEst,
        ecoActiveCount: ecoSummary?.active ?? 240,
        lastIntervalMs: intervalMs
      }
    };
  }

  // Handle any gameplay RPC action uniformly
  executeAction(action: string, payload: Record<string, any> = {}): { ok: boolean; data?: any; error?: string } {
    switch (action) {
      case 'plant': return this.plantCropInternal(Number(payload.plotId), String(payload.cropId));
      case 'water': return this.waterPlot(Number(payload.plotId));
      case 'fertilize': return this.fertilizePlot(Number(payload.plotId));
      case 'weed': return this.weedPlot(Number(payload.plotId));
      case 'pest': return this.pestControlPlot(Number(payload.plotId));
      case 'harvest': return this.harvestPlot(Number(payload.plotId));
      case 'batch_action': return this.batchPageAction(Number(payload.page || 0), payload.op);
      case 'batch_plant': return this.batchPlantPage(Number(payload.page || 0), String(payload.cropId));
      case 'speed_toggle': {
        const order = [1, 2, 4, 0];
        const idx = order.indexOf(this.timeSpeedMultiplier);
        this.timeSpeedMultiplier = payload.speed !== undefined ? Number(payload.speed) : order[(idx + 1) % order.length];
        this.dirtySlices.add('time');
        this.notify(`时间流速：${this.timeSpeedMultiplier === 0 ? '暂停' : this.timeSpeedMultiplier + 'x'}`, 'info', 'click');
        return { ok: true, data: { speed: this.timeSpeedMultiplier } };
      }
      case 'next_day':
        this.progressNewDay();
        return { ok: true };
      case 'spot_order':
        return this.submitSpotOrder(payload);
      case 'spot_cancel':
        return this.cancelSpotOrder(String(payload.orderId), !!payload.isStop);
      case 'spot_cancel_all':
        return this.cancelAllSpotOrders();
      case 'fut_order':
        return this.submitFuturesOrder(payload);
      case 'fut_cancel':
        return this.cancelFuturesOrder(String(payload.orderId), !!payload.isStop);
      case 'fut_cancel_all':
        return this.cancelAllFuturesOrders();
      case 'fut_close_all':
        return this.closeAllFuturesPositions();
      case 'fut_set_margin_mode':
        return this.setFuturesMarginMode(String(payload.mode || 'isolated'));
      case 'deliver_order':
        return this.deliverOrder(String(payload.orderId));
      case 'process_start':
        return this.startProcessing(String(payload.recipeId), Number(payload.batchCount || 1));
      case 'buy_upgrade':
        return this.buyUpgrade(String(payload.upgradeId));
      case 'upgrade_worker':
        return this.upgradeWorker(String(payload.workerKey));
      case 'config_worker':
        return this.configureWorker(String(payload.workerKey), payload.assignedCrop, payload.assignedRows);
      case 'admin':
        return this.adminAction(String(payload.password || ''), String(payload.op || ''), payload);
      case 'reset_game':
        this.state = this.getInitialState();
        this.generateDailyOrders();
        this.generateDailyFuturesContracts();
        this.rebuildWorkers();
        this.initMarket();
        this.notify('云端存档已重置为初始农场', 'warn', 'click');
        this.markDirty(...Object.keys(this.state));
        return { ok: true, data: { fullReset: true } };
      case 'import_save':
        if (!payload.state || typeof payload.state !== 'object') return { ok: false, error: '无效存档 JSON' };
        this.state = this.migrateState(payload.state);
        this.ensureProgression();
        this.rebuildWorkers();
        this.initMarket();
        this.notify('已从 JSON 备份恢复云端存档', 'success', 'harvest');
        this.markDirty(...Object.keys(this.state));
        return { ok: true, data: { fullReset: true } };
      default:
        return { ok: false, error: `未知操作: ${action}` };
    }
  }

  executeQuery(query: string, params: Record<string, any> = {}): { ok: boolean; data?: any; error?: string } {
    switch (query) {
      case 'ecology':
        return { ok: true, data: this.getMarketEcologyPage(params) };
      case 'factors': {
        const pid = String(params.productId || 'wheat');
        const bag = this.state.marketFactors[pid] || {};
        const sorted = Object.entries(bag)
          .sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])))
          .slice(0, 6)
          .map(([name, val]) => ({ name, val: Number(val) }));
        return { ok: true, data: { productId: pid, factors: sorted } };
      }
      case 'logs_news':
        return { ok: true, data: { logs: this.state.logs, news: this.state.news } };
      case 'export_save':
        return { ok: true, data: this.state };
      case 'kline_history': {
        const isFut = !!params.isFutures;
        const pid = String(params.productId || 'wheat');
        const iv = String(params.interval || '1s');
        let arr: any[] = [];
        if (isFut) {
          arr = iv === 'day'
            ? (this.state.futures.quotes[pid]?.history || [])
            : (this.multiAgentMarket?.getFutTickKlines(pid, iv) || []);
        } else {
          const m = String(params.marketId || 'local');
          arr = iv === 'day'
            ? (this.state.markets[m]?.klineHistory?.[pid] || [])
            : (this.multiAgentMarket?.getTickKlines(m, pid, iv) || []);
        }
        return { ok: true, data: { klines: arr.slice(-300), full: true } };
      }
      case 'book_snapshot': {
        const lv = clamp(Number(params.levels) || 50, 1, 500);
        if (params.isFutures) {
          const pid = String(params.productId || 'wheat');
          this.multiAgentMarket?.ensureFutBookDepth?.(pid, lv);
          const raw = this.multiAgentMarket?.getFuturesBookSnapshot(pid, lv);
          return { ok: true, data: raw ? this._enrichBook(raw, `FUT|${pid}`) : null };
        }
        const m = String(params.marketId || 'local');
        const p = String(params.productId || 'wheat');
        this.multiAgentMarket?.ensureBookDepth?.(m, p, lv);
        const raw = this.multiAgentMarket?.getOrderBookSnapshot(m, p, lv);
        return { ok: true, data: raw ? this._enrichBook(raw, `${m}|${p}`) : null };
      }
      case 'admin_get_config': {
        if (String(params.password || '') !== ADMIN_PASSWORD) return { ok: false, error: '管理密码错误' };
        const unlockedPlots = (this.state.plots || []).filter((p: PlotState) => p.unlocked).length;
        return {
          ok: true,
          data: {
            simConfig: { ...DEFAULT_SIM_CONFIG, ...(this.state.simConfig || {}), futuresDeliveryCycleDays: FUTURES_DELIVERY_CYCLE_DAYS },
            player: {
              cash: round2(this.state.cash),
              playerCanPlant: this.state.playerCanPlant !== false,
              unlockedPlots,
              warehouseItems: this.state.warehouse.items || []
            },
            totalAgents: this.multiAgentMarket?.agents?.length || 0
          }
        };
      }
      case 'admin_list_agents': {
        if (String(params.password || '') !== ADMIN_PASSWORD) return { ok: false, error: '管理密码错误' };
        if (!this.multiAgentMarket?.agents) return { ok: true, data: { total: 0, page: 0, pageSize: 20, items: [] } };
        const role = String(params.role || params.filter || 'all');
        const search = String(params.search || '').trim().toLowerCase();
        const pageSize = clamp(Number(params.pageSize) || 20, 5, 100);
        const page = Math.max(0, Math.floor(Number(params.page) || 0));
        const getSpot = (pid: string, m: string) => this.multiAgentMarket._getSpotRefPrice?.(pid, m) ?? this.state.markets[m]?.currentPrices?.[pid] ?? this.getRawMarketPrice(pid);
        const getMark = (pid: string) => this.multiAgentMarket._getMarkPrice?.(pid) ?? this.state.futures.quotes[pid]?.markPrice ?? this.getRawMarketPrice(pid);
        let list = this.multiAgentMarket.agents.map((a: any) => {
          const plots = Array.isArray(a.plots) ? a.plots : [];
          const invEntries = Object.entries(a.inventory || {}).filter(([, q]) => Number(q) > 0);
          return {
            agentId: a.agentId,
            name: a.name,
            type: a.type,
            typeLabel: this.multiAgentMarket.getParticipantRoleLabel?.(a.agentId) || a.type,
            homeMarket: a.homeMarket,
            status: a.status,
            cash: round2(a.cash),
            initialCapital: round2(a.initialCapital ?? 500),
            equity: round2(a.computeEquity ? a.computeEquity(getSpot, getMark) : a.cash),
            loanBalance: round2(a.loanBalance || 0),
            canPlant: !!a.canPlant,
            farmPlots: Number(a.farmPlots || plots.length || 0),
            plantedPlots: plots.filter((pl: any) => !!pl.crop).length,
            invCount: invEntries.length,
            invQtyTotal: invEntries.reduce((s, [, q]) => s + Number(q || 0), 0),
            futPosCount: Object.keys(a.futPositions || {}).length,
            riskAppetite: a.riskAppetite,
            lastAction: a.lastAction || ''
          };
        });
        if (role === 'bankrupt') list = list.filter((x: any) => x.status === 'BANKRUPT');
        else if (role !== 'all') list = list.filter((x: any) => x.type === role);
        if (search) {
          list = list.filter((x: any) =>
            x.name.toLowerCase().includes(search) ||
            x.agentId.toLowerCase().includes(search) ||
            String(x.typeLabel || '').toLowerCase().includes(search) ||
            x.homeMarket.toLowerCase().includes(search)
          );
        }
        const total = list.length;
        return {
          ok: true,
          data: {
            total,
            page,
            pageSize,
            items: list.slice(page * pageSize, page * pageSize + pageSize)
          }
        };
      }
      case 'admin_get_agent': {
        if (String(params.password || '') !== ADMIN_PASSWORD) return { ok: false, error: '管理密码错误' };
        const ag = this.multiAgentMarket?.agentMap?.get(String(params.agentId || ''));
        if (!ag) return { ok: false, error: '未找到指定模拟账户' };
        return { ok: true, data: this._formatAdminAgentDetail(ag) };
      }
      default:
        return { ok: false, error: `未知查询: ${query}` };
    }
  }
}
