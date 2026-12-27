import {
  ACHIEVEMENTS_DEF,
  CROPS_CONFIG,
  FARM_PAGE_SIZE,
  MARKETS_CONFIG,
  PROCESSED_GOODS_CONFIG,
  SEASONS,
  SUPPLIES_CONFIG,
  TOTAL_PLOTS,
  getAllFuturesProductIds,
  getAllMarketProductIds,
  getItemUnitWeight,
  getMarketUnit,
  getProductConfig,
  getProductIcon,
  getProductName,
  isSeedItem,
  isToolItem
} from '../shared/config.js';
import type { MacroTelemetry, OrderBookSnapshot, PlotState, WarehouseItem } from '../shared/protocol.js';
import { soundEngine } from './audio.js';
import { KlineChartRenderer, type KlineViewportState } from './kline-chart.js';
import { ModelInspectorModal, modelLoader } from './model-loader.js';
import type { CloudNetClient } from './net-client.js';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function fmtMoney(n: number): string {
  return `¥${Math.round(Number(n) || 0).toLocaleString()}`;
}

export class TerminalUI {
  private net: CloudNetClient;
  private getState: () => Record<string, any> | null;
  private getZone: () => number;
  private setZone: (z: number) => void;
  private isMobile: () => boolean;
  private onHotbarAssign?: (slotIdx: number, seedCropId: string) => void;
  private onOpenChange?: (open: boolean) => void;
  private onModalChange?: (open: boolean) => void;
  private getAuthUser?: () => { username: string; farmId: string; expiresAt?: number; remember?: boolean } | null;
  private onLogout?: () => void;
  private _modalOpen = false;

  public isOpen = false;
  public isModalOpen(): boolean {
    return this._modalOpen;
  }
  public activeTab = 'tab-farm';
  public spotCategory: 'agri' | 'processed' | 'seeds' | 'tools' = 'agri';
  public spotMarketId = 'local';
  public spotProductId = 'wheat';
  public spotLevels = 50;
  public spotKlineInterval: '1s' | '5s' | '10s' | 'day' = '1s';
  public spotOrderType: 'MARKET' | 'LIMIT' | 'STOP_MARKET' | 'STOP_LIMIT' = 'MARKET';
  public spotLedgerTab: 'orders' | 'holdings' | 'stops' | 'fills' = 'orders';
  public spotMobilePane: 'trade' | 'chart' | 'ledger' = 'trade';

  public futProductId = 'wheat';
  public futLevels = 50;
  public futKlineInterval: '1s' | '5s' | '10s' | 'day' = '1s';
  public futOrderType: 'MARKET' | 'LIMIT' | 'STOP_MARKET' | 'STOP_LIMIT' = 'MARKET';
  public futLedgerTab: 'positions' | 'orders' | 'stops' | 'fills' = 'positions';
  public futPosFilter: 'all' | 'cur' = 'all';
  public futMobilePane: 'trade' | 'chart' | 'ledger' = 'trade';

  public expansionSubTab: 'land' | 'warehouse' | 'automation' = 'land';
  public spotBook: OrderBookSnapshot | null = null;
  public spotKlines: any[] = [];
  public futBook: OrderBookSnapshot | null = null;
  public futKlines: any[] = [];
  public spotArb: Record<string, { bid: number | null; ask: number | null; last: number | null }> = {};
  public regionEvent: any = null;
  public ecoSummary: { active: number; bankrupt: number; liquidations: number; deliveries: number; totalCash: number; macro?: MacroTelemetry } = { active: 240, bankrupt: 0, liquidations: 0, deliveries: 0, totalCash: 0 };
  private _pendingScrollBottom = { spot: false, fut: false };
  private spotDraft: { price?: string; qty?: string; trigger?: string; tif?: string; trigDir?: string } = {};
  private futDraft: { price?: string; lots?: string; trigger?: string; margin?: string; days?: string; trigSrc?: string } = {};
  private _renderedTab: string | null = null;
  private _deferredRender = false;

  private spotChart: KlineChartRenderer | null = null;
  private futChart: KlineChartRenderer | null = null;
  private spotChartCanvas: HTMLCanvasElement | null = null;
  private futChartCanvas: HTMLCanvasElement | null = null;
  private spotViewState: KlineViewportState = { visibleCount: 56, rightOffset: 0 };
  private futViewState: KlineViewportState = { visibleCount: 56, rightOffset: 0 };
  private modelInspector = new ModelInspectorModal();

  private adminUnlocked = false;
  private adminPass = '';
  private adminSubTab: 'player' | 'probs' | 'markets' | 'agents' = 'player';
  private adminMarketCat: 'all' | 'seed' | 'crop' | 'processed' | 'tool' = 'all';
  private adminMarketSearch = '';
  private adminRoleFilter = 'all';
  private adminSearch = '';
  private adminPage = 0;
  private adminAgentsData: { total: number; items: any[] } = { total: 0, items: [] };
  private adminAgentsLoading = false;
  private modalRoot: HTMLElement;
  private bodyEl: HTMLElement;
  private backdropEl: HTMLElement;
  private _lastFactors: Array<{ name: string; val: number }> = [];
  private _lastFactorsProd = '';
  private ecoFilter = 'all';
  private ecoSearch = '';
  private ecoSort = 'equity';
  private ecoPage = 0;

  constructor(opts: {
    net: CloudNetClient;
    getState: () => Record<string, any> | null;
    getZone: () => number;
    setZone: (z: number) => void;
    isMobile: () => boolean;
    onHotbarAssign?: (slotIdx: number, seedCropId: string) => void;
    onOpenChange?: (open: boolean) => void;
    onModalChange?: (open: boolean) => void;
    getAuthUser?: () => { username: string; farmId: string; expiresAt?: number; remember?: boolean } | null;
    onLogout?: () => void;
  }) {
    this.net = opts.net;
    this.getState = opts.getState;
    this.getZone = opts.getZone;
    this.setZone = opts.setZone;
    this.isMobile = opts.isMobile;
    this.onHotbarAssign = opts.onHotbarAssign;
    this.onOpenChange = opts.onOpenChange;
    this.onModalChange = opts.onModalChange;
    this.getAuthUser = opts.getAuthUser;
    this.onLogout = opts.onLogout;
    this.backdropEl = document.getElementById('terminal-backdrop')!;
    this.bodyEl = document.getElementById('terminal-body')!;
    this.modalRoot = document.getElementById('modal-root')!;

    document.querySelectorAll<HTMLButtonElement>('#terminal-nav .nav-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        soundEngine.playClick();
        this.switchTab(btn.dataset.tab!);
      });
    });
    document.getElementById('btn-close-terminal')?.addEventListener('click', () => this.close());
    this.backdropEl.addEventListener('click', e => {
      if (e.target === this.backdropEl) this.close();
    });
    this.modalRoot.addEventListener('click', e => {
      if (e.target === this.modalRoot) this.closeModal();
    });
    // Single delegated listener avoids duplicating handlers across tab re-renders
    this.bodyEl.addEventListener('click', ev => {
      const t = ev.target as HTMLElement;
      const mktCard = t.closest('[data-switch-mkt]') as HTMLElement | null;
      if (mktCard) {
        this.spotMarketId = mktCard.dataset.switchMkt!;
        this.spotKlines = [];
        this.spotViewState = { visibleCount: 56, rightOffset: 0 };
        delete this.spotDraft.price;
        delete this.spotDraft.trigger;
        this._pushSubscription();
        this.render();
        return;
      }
      const fill = t.closest('[data-fill-px]') as HTMLElement | null;
      if (fill) {
        const pxStr = Number(fill.dataset.fillPx).toFixed(2);
        const isFut = fill.dataset.fillKind === 'fut';
        const inp = document.getElementById(isFut ? 'fut-price' : 'spot-price') as HTMLInputElement | null;
        if (inp) inp.value = pxStr;
        if (isFut) this.futDraft.price = pxStr;
        else this.spotDraft.price = pxStr;
        this._updateEstAmounts();
      }
    });
    const captureDraft = (ev: Event) => {
      const el = ev.target as HTMLInputElement | HTMLSelectElement | null;
      if (!el || !el.id) return;
      switch (el.id) {
        case 'spot-price': this.spotDraft.price = el.value; break;
        case 'spot-qty': this.spotDraft.qty = el.value; break;
        case 'spot-trigger': this.spotDraft.trigger = el.value; break;
        case 'spot-tif': this.spotDraft.tif = el.value; break;
        case 'spot-trig-dir': this.spotDraft.trigDir = el.value; break;
        case 'fut-price': this.futDraft.price = el.value; break;
        case 'fut-lots': this.futDraft.lots = el.value; break;
        case 'fut-trigger': this.futDraft.trigger = el.value; break;
        case 'fut-margin': this.futDraft.margin = el.value; break;
        case 'fut-days': this.futDraft.days = el.value; break;
        case 'fut-trig-src': this.futDraft.trigSrc = el.value; break;
      }
      this._updateEstAmounts();
    };
    this.bodyEl.addEventListener('input', captureDraft);
    this.bodyEl.addEventListener('change', captureDraft);
    this.bodyEl.addEventListener('focusout', () => {
      queueMicrotask(() => {
        if (this._deferredRender && !this.isEditingInput() && this.isOpen) {
          this._deferredRender = false;
          this.render();
        }
      });
    });
  }

  open(tab?: string): void {
    this.isOpen = true;
    if (tab) this.activeTab = tab;
    this.backdropEl.classList.remove('hidden');
    this._syncNavActive();
    this._pushSubscription();
    this.render();
    this.onOpenChange?.(true);
  }

  close(): void {
    this.isOpen = false;
    this.backdropEl.classList.add('hidden');
    this._pushSubscription();
    this.onOpenChange?.(false);
  }

  switchTab(tab: string): void {
    this.activeTab = tab;
    this._syncNavActive();
    this._pushSubscription();
    this.render();
    if (tab === 'tab-market') this._loadFactors(this.spotProductId);
  }

  private _syncNavActive(): void {
    document.querySelectorAll<HTMLButtonElement>('#terminal-nav .nav-tab').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === this.activeTab);
    });
  }

  private _pushSubscription(): void {
    this.net.updateSubscription({
      terminalOpen: this.isOpen,
      activeTab: this.activeTab,
      spotMarketId: this.spotMarketId,
      spotProductId: this.spotProductId,
      spotLevels: this.spotLevels,
      spotKlineInterval: this.spotKlineInterval,
      futProductId: this.futProductId,
      futLevels: this.futLevels,
      futKlineInterval: this.futKlineInterval
    });
  }

  private async _loadFactors(prodId: string): Promise<void> {
    if (prodId === this._lastFactorsProd) return;
    this._lastFactorsProd = prodId;
    try {
      const res = await this.net.query('factors', { productId: prodId });
      this._lastFactors = res.factors || [];
      const el = document.getElementById('spot-factors-box');
      if (el) el.innerHTML = this._renderFactorsHtml();
    } catch {}
  }

  private _renderFactorsHtml(): string {
    if (!this._lastFactors.length) return '<span class="muted">暂无因子波动诊断</span>';
    return this._lastFactors
      .map(f => `<span class="badge">${esc(f.name)} <b class="${f.val >= 0 ? 'red' : 'green'}">${f.val >= 0 ? '+' : ''}${f.val.toFixed(2)}</b></span>`)
      .join(' ');
  }

  private _updateEstAmounts(): void {
    const st = this.getState();
    if (!st) return;
    const spotEst = document.getElementById('spot-est-amount');
    if (spotEst) {
      const qty = Math.max(0, Math.floor(Number((document.getElementById('spot-qty') as HTMLInputElement | null)?.value ?? this.spotDraft.qty ?? 10) || 0));
      const pInp = document.getElementById('spot-price') as HTMLInputElement | null;
      const livePx = this.spotBook?.last ?? st.marketPrices?.[this.spotMarketId]?.[this.spotProductId] ?? 10;
      const px = (this.spotOrderType === 'LIMIT' || this.spotOrderType === 'STOP_LIMIT')
        ? (Number(pInp?.value ?? this.spotDraft.price ?? livePx) || livePx)
        : (this.spotBook?.bestAsk ?? this.spotBook?.last ?? livePx);
      spotEst.textContent = `预计金额 ${fmtMoney(px * qty)}（参考价 ¥${Number(px).toFixed(2)} × 数量 ${qty}）`;
    }
    const futEst = document.getElementById('fut-est-amount');
    if (futEst) {
      const lots = Math.max(0, Math.floor(Number((document.getElementById('fut-lots') as HTMLInputElement | null)?.value ?? this.futDraft.lots ?? 1) || 0));
      const qty = lots * 100;
      const pInp = document.getElementById('fut-price') as HTMLInputElement | null;
      const mSel = document.getElementById('fut-margin') as HTMLSelectElement | null;
      const livePx = this.futBook?.last ?? st.futures?.quotes?.[this.futProductId]?.price ?? 15;
      const px = (this.futOrderType === 'LIMIT' || this.futOrderType === 'STOP_LIMIT')
        ? (Number(pInp?.value ?? this.futDraft.price ?? livePx) || livePx)
        : (this.futBook?.bestAsk ?? this.futBook?.last ?? livePx);
      const mRate = Number(mSel?.value ?? this.futDraft.margin ?? 0.1) || 0.1;
      const notional = px * qty;
      futEst.textContent = `合约金额 ${fmtMoney(notional)} · 需保证金 ${fmtMoney(notional * mRate)}（数量 ${qty}kg）`;
    }
  }

  hasRenderedCurrentTab(): boolean {
    return this._renderedTab === this.activeTab;
  }

  isEditingInput(): boolean {
    if (typeof document === 'undefined') return false;
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    const isField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
    if (!isField) return false;
    return this.bodyEl.contains(el) || this.modalRoot.contains(el);
  }

  applyLivePatches(patches: Record<string, any>, plotPatches?: PlotState[], isFullSnapshot = false): void {
    if (!this.isOpen) return;
    const st = this.getState();
    if (!st) return;
    if (!this.hasRenderedCurrentTab()) {
      this.render();
      return;
    }

    if (this.activeTab === 'tab-market') {
      this.refreshLiveMarket();
      const stockEl = document.getElementById('spot-stock-val');
      if (stockEl) {
        const unit = getMarketUnit(this.spotProductId);
        const stock = (st.warehouse?.items || [])
          .filter((x: WarehouseItem) => x.cropId === this.spotProductId)
          .reduce((s: number, x: WarehouseItem) => s + Math.max(0, x.quantity - (x.reservedForContract || 0)), 0);
        stockEl.textContent = `${stock}${unit}`;
      }
      const ledgerDirty =
        isFullSnapshot ||
        'spotLimitOrders' in patches ||
        'spotStopOrders' in patches ||
        'spotFills' in patches ||
        'warehouse' in patches ||
        'cash' in patches;
      if (ledgerDirty) {
        const lp = document.getElementById('spot-ledger-panel');
        if (lp) {
          lp.innerHTML = this._renderSpotLedgerPanelHtml(st);
          this._bindSpotLedgerEvents();
        }
        const mCnt = document.getElementById('spot-mpane-cnt');
        if (mCnt) {
          mCnt.textContent = String((st.spotLimitOrders?.length || 0) + (st.spotStopOrders?.length || 0));
        }
      }
      return;
    }

    if (this.activeTab === 'tab-futures') {
      this.refreshLiveMarket();
      const stockEl = document.getElementById('fut-stock-val');
      if (stockEl) {
        const availStock = (st.warehouse?.items || [])
          .filter((x: WarehouseItem) => x.cropId === this.futProductId)
          .reduce((s: number, x: WarehouseItem) => s + Math.max(0, x.quantity - (x.reservedForContract || 0)), 0);
        stockEl.textContent = `${availStock}kg`;
      }
      const brakeSlot = document.getElementById('fut-brake-slot');
      if (brakeSlot) {
        const dynMarginRate = Number(this.futBook?.dynamicMarginRate ?? st.futures?.quotes?.[this.futProductId]?.dynamicMarginRate ?? 0.10);
        const marginStep = Number(this.futBook?.marginStepIndex ?? st.futures?.quotes?.[this.futProductId]?.marginStepIndex ?? 0);
        brakeSlot.innerHTML = marginStep > 0 ? `<span class="brake-badge">⚠️ 阶梯提保 ${Math.round(dynMarginRate * 100)}%</span>` : '';
      }
      const isCross = st.futures?.marginMode === 'cross';
      this.bodyEl.querySelectorAll<HTMLElement>('[data-fut-mm]').forEach(b => {
        const isBtnCross = b.dataset.futMm === 'cross';
        b.classList.toggle('active', !isBtnCross && !isCross);
        b.classList.toggle('cross-active', isBtnCross && isCross);
      });
      const ledgerDirty =
        isFullSnapshot ||
        'futures' in patches ||
        'cash' in patches ||
        'time' in patches;
      if (ledgerDirty) {
        const lp = document.getElementById('fut-ledger-panel');
        if (lp) {
          lp.innerHTML = this._renderFutLedgerPanelHtml(st);
          this._bindFutLedgerEvents();
        }
        const mCnt = document.getElementById('fut-mpane-cnt');
        if (mCnt) {
          mCnt.textContent = String((st.futures?.positions?.length || 0) + (st.futures?.openOrders?.length || 0));
        }
      }
      return;
    }

    const keys = Object.keys(patches || {});
    let shouldRender = isFullSnapshot;
    if (!shouldRender) {
      switch (this.activeTab) {
        case 'tab-farm':
          shouldRender = !!(plotPatches?.length || keys.some(k => k === 'progression' || k === 'weather'));
          break;
        case 'tab-orders':
          shouldRender = keys.some(k => k === 'orders' || k === 'warehouse');
          break;
        case 'tab-warehouse':
          shouldRender = keys.some(k => k === 'warehouse' || k === 'upgrades');
          break;
        case 'tab-workshop':
          shouldRender = keys.some(k => k === 'workshop' || k === 'warehouse');
          break;
        case 'tab-expansion':
          shouldRender = keys.some(k => k === 'upgrades' || k === 'workerUpgrades' || k === 'cash');
          break;
        case 'tab-finance':
          shouldRender = keys.some(k => k === 'finance' || k === 'cash' || k === 'logs');
          break;
      }
    }
    if (!shouldRender) return;
    if (this.isEditingInput()) {
      this._deferredRender = true;
      return;
    }
    this.render();
  }

  render(): void {
    if (!this.isOpen) return;
    const st = this.getState();
    if (!st) {
      this._renderedTab = null;
      this.bodyEl.innerHTML = '<div class="panel">正在连接云端农场 Durable Object 服务器...</div>';
      return;
    }
    this._renderedTab = this.activeTab;
    this._deferredRender = false;
    switch (this.activeTab) {
      case 'tab-farm': this._renderFarmTab(st); break;
      case 'tab-market': this._renderMarketTab(st); break;
      case 'tab-futures': this._renderFuturesTab(st); break;
      case 'tab-orders': this._renderOrdersTab(st); break;
      case 'tab-warehouse': this._renderWarehouseTab(st); break;
      case 'tab-workshop': this._renderWorkshopTab(st); break;
      case 'tab-expansion': this._renderExpansionTab(st); break;
      case 'tab-finance': this._renderFinanceTab(st); break;
    }
  }

  mergeSpotKlines(bars: any[], isFull = false): void {
    this.spotKlines = this._mergeKlineList(this.spotKlines, bars, isFull, this.spotKlineInterval);
  }

  mergeFutKlines(bars: any[], isFull = false): void {
    this.futKlines = this._mergeKlineList(this.futKlines, bars, isFull, this.futKlineInterval);
  }

  private _mergeKlineList(existing: any[], incoming: any[], isFull: boolean, interval: string): any[] {
    if (!Array.isArray(incoming) || !incoming.length) return isFull ? [] : existing;
    if (isFull || !existing.length) return incoming.slice(-300);
    const keyFn = (b: any) => (interval === 'day' || b?.ts == null ? `D${b?.day}` : `T${b.ts}`);
    const out = [...existing];
    const indexByKey = new Map<string, number>();
    out.forEach((b, i) => indexByKey.set(keyFn(b), i));
    for (const b of incoming) {
      const k = keyFn(b);
      const prevIdx = indexByKey.get(k);
      if (prevIdx != null) {
        out[prevIdx] = b;
      } else {
        indexByKey.set(k, out.length);
        out.push(b);
      }
    }
    if (out.length > 360) out.splice(0, out.length - 360);
    return out;
  }

  // Incremental refresh for subscribed market ticks without nuking user inputs!
  refreshLiveMarket(forceScrollBottom = false): void {
    if (!this.isOpen) return;
    if (this.activeTab === 'tab-market') {
      const ob = document.getElementById('spot-ob-body');
      if (ob) {
        const prev = ob.querySelector('.book-asks') as HTMLElement | null;
        const prevRows = prev ? prev.children.length : 0;
        const stickBottom = forceScrollBottom || this._pendingScrollBottom.spot || !prev || prev.scrollHeight - prev.scrollTop - prev.clientHeight < 24;
        ob.innerHTML = this._renderBookHtml(this.spotBook, 'spot');
        const next = ob.querySelector('.book-asks') as HTMLElement | null;
        if (next && (stickBottom || next.children.length !== prevRows && prevRows === 0)) {
          next.scrollTop = next.scrollHeight;
        }
        if (next && this.spotBook) this._pendingScrollBottom.spot = false;
      }
      const arb = document.getElementById('spot-arb-grid');
      if (arb) arb.innerHTML = this._renderArbCardsHtml(this.spotProductId);
      const mStrip = document.getElementById('spot-macro-strip');
      if (mStrip) mStrip.innerHTML = this._renderMacroStripHtml();
      const canvas = document.getElementById('spot-kline-canvas') as HTMLCanvasElement | null;
      if (canvas) {
        if (this.spotChartCanvas !== canvas) {
          if (this.spotChart) {
            this.spotViewState = this.spotChart.getViewport();
            this.spotChart.dispose();
          }
          this.spotChartCanvas = canvas;
          this.spotChart = new KlineChartRenderer(canvas, this.spotViewState);
        }
        this.spotChart?.setData(
          this.spotKlines,
          `${this.spotMarketId.toUpperCase()} · ${getProductName(this.spotProductId)}`,
          this.spotKlineInterval
        );
      }
      if (this.spotLedgerTab === 'holdings') {
        const st = this.getState();
        const lp = st ? document.getElementById('spot-ledger-panel') : null;
        if (lp && st) {
          lp.innerHTML = this._renderSpotLedgerPanelHtml(st);
          this._bindSpotLedgerEvents();
        }
      }
      this._updateEstAmounts();
    } else if (this.activeTab === 'tab-futures') {
      const ob = document.getElementById('fut-ob-body');
      if (ob) {
        const prev = ob.querySelector('.book-asks') as HTMLElement | null;
        const prevRows = prev ? prev.children.length : 0;
        const stickBottom = forceScrollBottom || this._pendingScrollBottom.fut || !prev || prev.scrollHeight - prev.scrollTop - prev.clientHeight < 24;
        ob.innerHTML = this._renderBookHtml(this.futBook, 'fut');
        const next = ob.querySelector('.book-asks') as HTMLElement | null;
        if (next && (stickBottom || next.children.length !== prevRows && prevRows === 0)) {
          next.scrollTop = next.scrollHeight;
        }
        if (next && this.futBook) this._pendingScrollBottom.fut = false;
      }
      const st = this.getState();
      if (st) {
        const kpi = document.getElementById('fut-kpi-strip');
        if (kpi) kpi.innerHTML = this._renderFutKpis(st);
        const banner = document.getElementById('fut-cross-banner');
        if (banner) banner.outerHTML = this._renderCrossBanner(st);
        if (this.futLedgerTab === 'positions' && (st.futures?.positions?.length || 0) > 0) {
          const lp = document.getElementById('fut-ledger-panel');
          if (lp) {
            lp.innerHTML = this._renderFutLedgerPanelHtml(st);
            this._bindFutLedgerEvents();
          }
        }
      }
      const canvas = document.getElementById('fut-kline-canvas') as HTMLCanvasElement | null;
      if (canvas) {
        if (this.futChartCanvas !== canvas) {
          if (this.futChart) {
            this.futViewState = this.futChart.getViewport();
            this.futChart.dispose();
          }
          this.futChartCanvas = canvas;
          this.futChart = new KlineChartRenderer(canvas, this.futViewState);
        }
        this.futChart?.setData(
          this.futKlines,
          `FUT · ${getProductName(this.futProductId)}`,
          this.futKlineInterval
        );
      }
      this._updateEstAmounts();
    }
  }

  // ==================== TAB 1: FARM ====================
  private _renderFarmTab(st: Record<string, any>): void {
    const z = this.getZone();
    const start = z * FARM_PAGE_SIZE;
    const end = Math.min(TOTAL_PLOTS, start + FARM_PAGE_SIZE);
    const slice: PlotState[] = st.plots.slice(start, end);
    const unlockedCount = st.plots.filter((p: PlotState) => p.unlocked).length;
    const p = st.progression;
    const pct = Math.min(100, Math.round((p.xp / Math.max(1, p.xpToNext)) * 100));

    this.bodyEl.innerHTML = `
      <div class="kpi-row">
        <div class="kpi-card"><small>已解锁良田</small><strong>${unlockedCount} / ${TOTAL_PLOTS}</strong></div>
        <div class="kpi-card"><small>农场等级</small><strong class="gold">Lv.${p.level} (${p.xp}/${p.xpToNext})</strong><div class="progress-bar" style="margin-top:4px"><div class="progress-fill" style="width:${pct}%"></div></div></div>
        <div class="kpi-card"><small>今日事件</small><strong>${p.event ? esc(p.event.title) : '风调雨顺'}</strong></div>
        <div class="kpi-card"><small>天气预报</small><strong>${(st.weatherForecast || []).map((w: any) => `${w.icon}${w.name}`).join(' → ')}</strong></div>
      </div>
      <div class="panel">
        <div class="row-between">
          <strong>当前 3D 分区 #${z + 1} (地块 ${start + 1}~${end})</strong>
          <div class="row">
            <button class="btn sm" data-farm-zone="${Math.max(0, z - 1)}">◀ 上一区</button>
            <select id="farm-zone-select">${Array.from({ length: 21 }, (_, i) => `<option value="${i}" ${i === z ? 'selected' : ''}>第 ${i + 1} 分区</option>`).join('')}</select>
            <button class="btn sm" data-farm-zone="${Math.min(20, z + 1)}">下一区 ▶</button>
            <button class="btn sm primary" id="btn-batch-plant">🌱 批量播种</button>
            <button class="btn sm" data-batch="water">💧 灌溉</button>
            <button class="btn sm" data-batch="fertilize">🧪 施肥</button>
            <button class="btn sm" data-batch="weed">🌿 除草</button>
            <button class="btn sm" data-batch="pest">🧴 除虫</button>
            <button class="btn sm accent" data-batch="harvest">🧺 收获</button>
          </div>
        </div>
        <div class="plot-mini-grid" style="margin-top:10px">
          ${slice.map(pl => {
            const cls = !pl.unlocked ? 'locked' : pl.crop?.stage === 'mature' ? 'mature' : '';
            const body = !pl.unlocked ? '🔒' : pl.crop ? `${getProductIcon(pl.crop.cropId)} ${Math.round(pl.crop.growth)}%` : '空';
            return `<div class="plot-mini ${cls}" data-inspect-plot="${pl.id}"><div>#${pl.id + 1}</div><b>${body}</b><div class="muted">水${pl.soilWater} 肥${pl.soilFertility}</div></div>`;
          }).join('')}
        </div>
      </div>
      <div class="farm-meta-grid">
        <div class="panel"><strong>🎯 今日任务 (3)</strong>${(p.dailyTasks || []).map((t: any) => `<div class="row-between" style="margin-top:6px"><span>${esc(t.title)} (${t.progress}/${t.target})</span><b class="${t.completed ? 'green' : 'gold'}">${t.completed ? '✅已领' : fmtMoney(t.reward)}</b></div>`).join('')}</div>
        <div class="panel"><strong>🏆 永久成就 (6)</strong>${ACHIEVEMENTS_DEF.map(a => {
          const done = (p.achievements || []).includes(a.id);
          return `<div class="row-between" style="margin-top:5px"><span>${done ? '✅' : '⬜'} ${a.title} <small class="muted">${a.desc}</small></span><b class="${done ? 'green' : 'muted'}">${fmtMoney(a.reward)}</b></div>`;
        }).join('')}</div>
      </div>
    `;

    this.bodyEl.querySelectorAll<HTMLElement>('[data-farm-zone]').forEach(b => b.onclick = () => {
      this.setZone(Number(b.dataset.farmZone));
      this.render();
    });
    (document.getElementById('farm-zone-select') as HTMLSelectElement).onchange = e => {
      this.setZone(Number((e.target as HTMLSelectElement).value));
      this.render();
    };
    this.bodyEl.querySelectorAll<HTMLElement>('[data-batch]').forEach(b => b.onclick = () => {
      this.net.action('batch_action', { page: this.getZone(), op: b.dataset.batch }).catch(() => {});
    });
    document.getElementById('btn-batch-plant')!.onclick = () => this.openSeedPicker('batch');
    this.bodyEl.querySelectorAll<HTMLElement>('[data-inspect-plot]').forEach(el => el.onclick = () => {
      this.openPlotModal(Number(el.dataset.inspectPlot));
    });
  }

  // ==================== TAB 2: SPOT 50-LEVEL CLOB ====================
  private _getSpotProdList(): string[] {
    if (this.spotCategory === 'agri') return Object.keys(CROPS_CONFIG);
    if (this.spotCategory === 'processed') return Object.keys(PROCESSED_GOODS_CONFIG);
    if (this.spotCategory === 'seeds') return SUPPLIES_CONFIG.seeds.map(s => s.id);
    return SUPPLIES_CONFIG.tools.map(t => t.id);
  }

  private _renderArbCardsHtml(prodId: string): string {
    return MARKETS_CONFIG.map(m => {
      const q = this.spotArb[m.id] || { bid: null, ask: null, last: null };
      const active = m.id === this.spotMarketId ? 'active' : '';
      return `<div class="arb-card ${active}" data-switch-mkt="${m.id}">
        <div class="row-between"><b>${m.shortName}</b><small class="muted">运费${Math.round(m.transportCostRate * 100)}%</small></div>
        <div class="mono">买1:${q.bid != null ? q.bid.toFixed(2) : '--'} / 卖1:${q.ask != null ? q.ask.toFixed(2) : '--'}</div>
        <small class="gold">最新: ${q.last != null ? '¥' + q.last.toFixed(2) : '--'}</small>
      </div>`;
    }).join('');
  }

  private _renderBookHtml(book: OrderBookSnapshot | null, kind: 'spot' | 'fut'): string {
    if (!book) return '<div class="muted" style="padding:12px;text-align:center">正在加载最高500档深度...</div>';
    if (book.marketClosed) {
      return `
        <div class="market-closed-banner" style="margin:12px 0;padding:14px 10px">
          <b>⛔ 市场已暂停交易（挂单已清空）</b><br/>
          <small>管理员已关闭该商品交易，玩家与模拟交易者均无法买卖或获取。</small>
        </div>
      `;
    }
    const asks = [...book.asks].reverse();
    const imb = Math.round((book.imbalance ?? 0.5) * 100);
    const band = book.limitUp != null && book.limitDown == null
      ? `涨停 ¥${book.limitUp.toFixed(2)} · 无跌停`
      : book.limitUp != null && book.limitDown != null
        ? `[¥${book.limitDown.toFixed(2)} ~ ¥${book.limitUp.toFixed(2)}]`
        : '无涨跌幅限制';
    return `
      <div class="row-between" style="font-size:11px;margin-bottom:4px">
        <span class="muted">${band}</span>
        <span>价差: <b>${book.spread != null ? book.spread.toFixed(2) : '--'}</b></span>
      </div>
      <div class="book-header"><span>方向/档位</span><span>价格</span><span>数量</span><span>金额</span></div>
      <div class="book-scroll book-asks">
        ${asks.map((r, i) => `<div class="book-row ask ${r.ownerQty > 0 ? 'own' : ''}" data-fill-px="${r.price}" data-fill-kind="${kind}"><span class="book-side ask">卖出·卖${asks.length - i}</span><span>¥${r.price.toFixed(2)}${r.ownerQty > 0 ? '·我' : ''}</span><span>数量 ${r.qty}</span><span>金额 ¥${(r.price * r.qty).toFixed(0)}</span></div>`).join('')}
      </div>
      <div class="row-between" style="padding:4px 6px;background:#0a1812;margin:3px 0;border-radius:6px">
        <strong class="gold mono">最新 ¥${book.last != null ? book.last.toFixed(2) : '--'}</strong>
        <span class="muted">${book.bidLevels}/${book.askLevels}档</span>
      </div>
      <div class="imbalance-bar"><div class="imbalance-fill" style="width:${imb}%"></div></div>
      <div class="book-scroll">
        ${book.bids.map((r, i) => `<div class="book-row bid ${r.ownerQty > 0 ? 'own' : ''}" data-fill-px="${r.price}" data-fill-kind="${kind}"><span class="book-side bid">买入·买${i + 1}</span><span>¥${r.price.toFixed(2)}${r.ownerQty > 0 ? '·我' : ''}</span><span>数量 ${r.qty}</span><span>金额 ¥${(r.price * r.qty).toFixed(0)}</span></div>`).join('')}
      </div>
      <div style="margin-top:6px;border-top:1px solid var(--border);padding-top:4px;font-size:10px" class="mono">
        ${(book.trades || []).slice(0, 6).map(t => `<div class="row-between" style="gap:4px"><span class="${t.side === 'buy' ? 'red' : 'green'}">${t.side === 'buy' ? '买入' : '卖出'} ¥${t.price.toFixed(2)}</span><span>数量${t.qty}</span><span class="muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:52%" title="${esc(t.takerRole || '')} ↔ ${esc(t.makerRole || '')}">${esc(t.takerName || '')} ↔ ${esc(t.makerName || '')}</span></div>`).join('')}
      </div>
    `;
  }

  private _renderMacroStripHtml(): string {
    const m = this.ecoSummary?.macro;
    if (!m) return '';
    const seasonMap: Record<string, string> = { PLANTING: '播种期', GROWING: '生长期', HARVEST: '收获期', OFF_SEASON: '淡季' };
    const phaseLabel = seasonMap[m.seasonPhase] || m.seasonPhase;
    return `
      <span class="macro-pill">🌾 ${esc(phaseLabel)} · 单产 <b>${(m.yieldMult * 100).toFixed(0)}%</b></span>
      <span class="macro-pill">📉 弹性需求 <b>${m.elasticDemandMult.toFixed(2)}x</b></span>
      <span class="macro-pill">📦 库存消费比 <b>${m.stockToUseDays.toFixed(0)}d</b></span>
      <span class="macro-pill">🌍 国际参考 <b>¥${m.intlRefPrice.toFixed(2)}</b></span>
      <span class="macro-pill">🏛 国储 <b>${m.reserveStock}kg</b></span>
    `;
  }

  private _renderMacroFinancePanel(): string {
    const m = this.ecoSummary?.macro;
    if (!m) return '';
    return `
      <div class="panel" id="finance-macro-panel">
        <div class="row-between">
          <strong>🏛 宏观闭环生态 & M2 资金池</strong>
          <span class="muted" style="font-size:11px">四层 ABM 驱动 · 零印钞 · 复式回流</span>
        </div>
        <div class="macro-grid">
          <div class="macro-cell"><small>宏观国库 (Treasury)</small><strong class="gold mono">${fmtMoney(m.treasuryCash)}</strong></div>
          <div class="macro-cell"><small>国储专款 / 库存</small><strong class="mono">${fmtMoney(m.reserveCash)} · ${m.reserveStock}kg</strong></div>
          <div class="macro-cell"><small>大户抽水 (累计)</small><strong class="mono">${m.whaleExtractions}次 · ${fmtMoney(m.totalWhaleExtractedCash)}</strong></div>
          <div class="macro-cell"><small>阶梯提保刹车</small><strong class="${m.marginStepIndex > 0 ? 'red' : 'green'} mono">${m.marginBrakeTriggers}次 · 当前 ${Math.round(m.dynamicMarginRate * 100)}%</strong></div>
          <div class="macro-cell"><small>国储收储 / 抛储</small><strong class="mono">${m.stateReserveBuys} / ${m.stateReserveSells} 次</strong></div>
          <div class="macro-cell"><small>投机进化新孵化</small><strong class="green mono">+${m.specSpawns} 人</strong></div>
          <div class="macro-cell"><small>进出口流量 (进口/出口)</small><strong class="mono">${m.totalImports} / ${m.totalExports} kg</strong></div>
          <div class="macro-cell"><small>手续/仓储/税费回流</small><strong class="mono">${fmtMoney(m.totalFeesCollected + m.totalStorageFees + m.totalTaxesCollected + m.totalInterestCollected)}</strong></div>
        </div>
      </div>
    `;
  }

  private _renderMarketTab(st: Record<string, any>): void {
    const prods = this._getSpotProdList();
    if (!prods.includes(this.spotProductId)) this.spotProductId = prods[0];
    const closedList: string[] = Array.isArray(st.simConfig?.closedProducts) ? st.simConfig.closedProducts : [];
    const isClosed = closedList.includes(this.spotProductId);
    const stock = (st.warehouse.items || []).filter((x: WarehouseItem) => x.cropId === this.spotProductId).reduce((s: number, x: WarehouseItem) => s + Math.max(0, x.quantity - (x.reservedForContract || 0)), 0);
    const unit = getMarketUnit(this.spotProductId);
    const myPrice = this.spotBook?.last ?? st.marketPrices?.[this.spotMarketId]?.[this.spotProductId] ?? 10;
    const mobile = this.isMobile();

    const headerHtml = `
      <div class="row-between" style="margin-bottom:${mobile ? 5 : 8}px">
        <div class="row">
          ${(['agri', 'processed', 'seeds', 'tools'] as const).map(c => `<button class="btn sm ${this.spotCategory === c ? 'active' : ''}" data-spot-cat="${c}">${{ agri: '原粮', processed: '加工品', seeds: '良种', tools: '农资' }[c]}</button>`).join('')}
          <select id="spot-prod-sel">${prods.map(id => `<option value="${id}" ${id === this.spotProductId ? 'selected' : ''}>${getProductIcon(id)} ${getProductName(id)}${closedList.includes(id) ? ' [已停市]' : ''}</option>`).join('')}</select>
          <button class="btn sm" id="btn-spot-preview-3d">🔍 3D模型</button>
        </div>
        <div class="row">
          <span class="badge">可用库存: <b id="spot-stock-val">${stock}${unit}</b></span>
          <span class="badge">档位: <select id="spot-lv-sel">${[10, 20, 50, 100, 200, 500].map(l => `<option value="${l}" ${l === this.spotLevels ? 'selected' : ''}>${l}档</option>`).join('')}</select></span>
        </div>
      </div>
      <div id="spot-macro-strip" class="macro-strip">${this._renderMacroStripHtml()}</div>
    `;

    const chartPanelHtml = `
      <div class="panel trade-chart-panel">
        <div class="row-between" style="margin-bottom:5px">
          <strong>K线行情 · ${getProductName(this.spotProductId)}</strong>
          <div class="row">
            ${(['1s', '5s', '10s', 'day'] as const).map(iv => `<button class="btn sm ${this.spotKlineInterval === iv ? 'active' : ''}" data-spot-iv="${iv}">${iv === 'day' ? '日K' : iv}</button>`).join('')}
            <span class="chart-zoom-bar">
              <button class="btn sm" id="btn-spot-zoom-in" title="放大">＋</button>
              <button class="btn sm" id="btn-spot-zoom-out" title="缩小">－</button>
              <button class="btn sm" id="btn-spot-zoom-reset" title="回到最新">↺</button>
            </span>
          </div>
        </div>
        <canvas id="spot-kline-canvas" class="kline-canvas"></canvas>
        <div style="margin-top:6px">
          <div class="muted" style="font-size:10.5px;margin-bottom:3px">区域快讯：${this.regionEvent ? `<b class="gold">${esc(this.regionEvent.title)}</b> — ${esc(this.regionEvent.desc)}` : '行情平稳'} · 滚轮/双指缩放，拖拽查看历史</div>
          <div id="spot-factors-box" class="row">${this._renderFactorsHtml()}</div>
        </div>
      </div>
    `;

    const bookPanelHtml = `<div class="panel trade-book-panel" id="spot-ob-body">${this._renderBookHtml(this.spotBook, 'spot')}</div>`;
    const spotPxVal = this.spotDraft.price ?? myPrice.toFixed(2);
    const spotTrigVal = this.spotDraft.trigger ?? myPrice.toFixed(2);
    const spotQtyVal = this.spotDraft.qty ?? '10';
    const spotTifVal = this.spotDraft.tif ?? 'GTC';
    const spotTrigDirVal = this.spotDraft.trigDir ?? 'gte';

    const orderPanelHtml = `
      <div class="panel trade-order-panel">
        <div class="row" style="margin-bottom:6px">
          ${(['MARKET', 'LIMIT', 'STOP_MARKET', 'STOP_LIMIT'] as const).map(t => `<button class="btn sm ${this.spotOrderType === t ? 'active' : ''}" data-spot-ot="${t}">${{ MARKET: '市价', LIMIT: '限价', STOP_MARKET: '条件市', STOP_LIMIT: '条件限' }[t]}</button>`).join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${isClosed ? '<div class="market-closed-banner">⛔ 该商品市场交易已暂时关闭，玩家与模拟交易者均无法买卖或获取</div>' : ''}
          ${this.spotOrderType === 'LIMIT' ? `<label class="row-between"><span>限价</span><input id="spot-price" type="number" step="0.01" value="${esc(spotPxVal)}"/></label>
          <label class="row-between"><span>TIF</span><select id="spot-tif">${(['GTC', 'IOC', 'FOK', 'POST_ONLY'] as const).map(tf => `<option value="${tf}" ${tf === spotTifVal ? 'selected' : ''}>${tf}</option>`).join('')}</select></label>` : ''}
          ${this.spotOrderType.startsWith('STOP') ? `<label class="row-between"><span>触发价</span><input id="spot-trigger" type="number" step="0.01" value="${esc(spotTrigVal)}"/></label>
          <label class="row-between"><span>方向</span><select id="spot-trig-dir"><option value="gte" ${spotTrigDirVal === 'gte' ? 'selected' : ''}>≥ 上穿</option><option value="lte" ${spotTrigDirVal === 'lte' ? 'selected' : ''}>≤ 下破</option></select></label>` : ''}
          ${this.spotOrderType === 'STOP_LIMIT' ? `<label class="row-between"><span>委托限价</span><input id="spot-price" type="number" step="0.01" value="${esc(spotPxVal)}"/></label>` : ''}
          <label class="row-between"><span>数量 (${unit})</span><input id="spot-qty" type="number" min="1" value="${esc(spotQtyVal)}"/></label>
          <div class="est-amount-line mono" id="spot-est-amount">预计金额 --</div>
          <div class="row">
            <button class="btn sm" data-sq="10">10</button><button class="btn sm" data-sq="50">50</button><button class="btn sm" data-sq="100">100</button>
            <button class="btn sm" data-sq="half">半仓买</button><button class="btn sm" data-sq="full">满仓买</button><button class="btn sm" data-sq="all">全仓卖</button>
          </div>
          <div class="row" style="margin-top:2px">
            <button class="btn up" style="flex:1" id="btn-spot-buy" ${isClosed ? 'disabled' : ''}>买入 ${getProductName(this.spotProductId)}</button>
            <button class="btn down" style="flex:1" id="btn-spot-sell" ${isClosed ? 'disabled' : ''}>卖出</button>
          </div>
          <div class="muted" style="font-size:10px">Maker 0.05% · Taker 0.10% + 区域运费 · 现货已取消涨跌幅限制 · 市价单与强平单均以市场最远对手单价挂限价单持续追价直至全部成交 · 最高 500 档</div>
        </div>
      </div>
    `;

    const ledgerPanelHtml = `<div class="panel" id="spot-ledger-panel">${this._renderSpotLedgerPanelHtml(st)}</div>`;

    // 桌面与手机统一组合展示：K线图表 + 买卖盘口 + 下单面板 + 挂单/持仓/成交列表
    this.bodyEl.innerHTML = `
      ${headerHtml}
      <div id="spot-arb-grid" class="arb-grid">${this._renderArbCardsHtml(this.spotProductId)}</div>
      <div class="trade-layout">${chartPanelHtml}${bookPanelHtml}${orderPanelHtml}</div>
      ${ledgerPanelHtml}
    `;

    this._bindMarketTabEvents(st, stock, myPrice);
    this._updateEstAmounts();
    this._loadFactors(this.spotProductId);
    this.refreshLiveMarket(true);
  }

  private _renderSpotLedgerPanelHtml(st: Record<string, any>): string {
    const holdCount = new Set((st.warehouse?.items || []).filter((x: WarehouseItem) => x.quantity > 0).map((x: WarehouseItem) => x.cropId)).size;
    return `
      <div class="row-between" style="margin-bottom:6px">
        <div class="row">
          ${(['orders', 'holdings', 'stops', 'fills'] as const).map(t => `<button class="btn sm ${this.spotLedgerTab === t ? 'active' : ''}" data-sl="${t}">${{ orders: `当前挂单 (${st.spotLimitOrders.length})`, holdings: `现货持仓 (${holdCount})`, stops: `条件单 (${st.spotStopOrders.length})`, fills: '成交记录' }[t]}</button>`).join('')}
        </div>
        <button class="btn sm danger" id="btn-spot-cancel-all">全部撤单</button>
      </div>
      ${this._renderSpotLedger(st)}
    `;
  }

  private _bindSpotLedgerEvents(): void {
    const lp = document.getElementById('spot-ledger-panel');
    if (!lp) return;
    lp.querySelectorAll<HTMLElement>('[data-sl]').forEach(b => b.onclick = () => {
      this.spotLedgerTab = b.dataset.sl as any;
      const curSt = this.getState();
      if (curSt) {
        lp.innerHTML = this._renderSpotLedgerPanelHtml(curSt);
        this._bindSpotLedgerEvents();
      }
    });
    const cancelAllBtn = lp.querySelector('#btn-spot-cancel-all') as HTMLElement | null;
    if (cancelAllBtn) cancelAllBtn.onclick = () => this.net.action('spot_cancel_all').catch(() => {});
    lp.querySelectorAll<HTMLElement>('[data-cancel-spot]').forEach(b => b.onclick = () => this.net.action('spot_cancel', { orderId: b.dataset.cancelSpot }).catch(() => {}));
    lp.querySelectorAll<HTMLElement>('[data-cancel-spot-stop]').forEach(b => b.onclick = () => this.net.action('spot_cancel', { orderId: b.dataset.cancelSpotStop, isStop: true }).catch(() => {}));
  }

  private _renderSpotLedger(st: Record<string, any>): string {
    if (this.spotLedgerTab === 'orders') {
      const rows = st.spotLimitOrders || [];
      if (!rows.length) return '<div class="muted">暂无挂单</div>';
      return `<div class="table-wrap"><table><tr><th>单号</th><th>市场与品种</th><th>买卖方向</th><th>委托价与方式</th><th>数量</th><th>金额</th><th>操作</th></tr>${rows.map((o: any) => {
        const unit = getMarketUnit(o.productId);
        const sideHtml = o.side === 'buy'
          ? '<span class="side-pill buy">买入</span>'
          : '<span class="side-pill sell">卖出</span>';
        const pxNum = Number(o.price ?? 0);
        const isOppFar = o.pegMode === 'OPP_FAR' || o.pegMode === 'OPP_1' || o.originalType === 'MARKET' || o.type === 'MARKET';
        const pxHtml = isOppFar
          ? (o.isLiquidation
            ? `<b class="red">强平·最远对手价限价</b> ${pxNum > 0 ? `¥${pxNum.toFixed(2)}` : ''}`
            : `<b class="gold">最远对手价限价</b> ${pxNum > 0 ? `¥${pxNum.toFixed(2)}` : ''}`)
          : `限价 ¥${pxNum.toFixed(2)}`;
        const amtRem = pxNum * Number(o.remaining || 0);
        const amtTot = pxNum * Number(o.quantity || 0);
        const amtHtml = pxNum > 0
          ? `金额 ${fmtMoney(amtRem)}${o.remaining !== o.quantity ? `<br/><small class="muted">总额 ${fmtMoney(amtTot)}</small>` : ''}`
          : (o.frozenCash > 0 ? `冻结 ${fmtMoney(o.frozenCash)}` : '--');
        const actHtml = o.isLiquidation
          ? '<span class="badge red">强平追价中</span>'
          : `<button class="btn sm danger" data-cancel-spot="${esc(o.orderId)}">撤单</button>`;
        return `<tr><td>${esc(o.orderId)}</td><td>${esc(o.marketId)} · ${getProductName(o.productId)}</td><td>${sideHtml}</td><td>${pxHtml}</td><td>数量 剩余 ${o.remaining}${unit} / 总 ${o.quantity}${unit}</td><td class="mono">${amtHtml}</td><td>${actHtml}</td></tr>`;
      }).join('')}</table></div>`;
    }
    if (this.spotLedgerTab === 'holdings') {
      const grouped = new Map<string, { total: number; avail: number }>();
      for (const it of (st.warehouse?.items || []) as WarehouseItem[]) {
        if (!it || it.quantity <= 0) continue;
        const cur = grouped.get(it.cropId) || { total: 0, avail: 0 };
        cur.total += it.quantity;
        cur.avail += Math.max(0, it.quantity - (it.reservedForContract || 0));
        grouped.set(it.cropId, cur);
      }
      if (!grouped.size) return '<div class="muted">暂无现货持仓</div>';
      const rows = [...grouped.entries()].map(([cid, q]) => {
        const unit = getMarketUnit(cid);
        const curPx = (cid === this.spotProductId ? this.spotBook?.last : null) ?? st.marketPrices?.[this.spotMarketId]?.[cid] ?? 0;
        const costPx = Number(CROPS_CONFIG[cid]?.basePrice ?? PROCESSED_GOODS_CONFIG[cid]?.basePrice ?? curPx) || curPx;
        const val = curPx * q.total;
        const pnl = (curPx - costPx) * q.total;
        const pnlPct = costPx > 0 ? ((curPx - costPx) / costPx) * 100 : 0;
        const pnlCls = pnl >= 0 ? 'red' : 'green';
        return `<tr><td>${getProductIcon(cid)} ${getProductName(cid)}</td><td>数量 可用 ${q.avail}${unit} / 总 ${q.total}${unit}</td><td class="mono">参考 ¥${costPx.toFixed(2)} / 现价 ¥${curPx.toFixed(2)}</td><td class="mono">金额 ${fmtMoney(val)}</td><td class="${pnlCls} mono"><b>${pnl >= 0 ? '+' : ''}${fmtMoney(pnl)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)</b></td></tr>`;
      }).join('');
      return `<div class="table-wrap"><table><tr><th>品种</th><th>数量</th><th>参考价 / 现价</th><th>市值金额</th><th>估算盈亏</th></tr>${rows}</table></div>`;
    }
    if (this.spotLedgerTab === 'stops') {
      const rows = st.spotStopOrders || [];
      if (!rows.length) return '<div class="muted">暂无条件单</div>';
      return `<div class="table-wrap"><table><tr><th>单号</th><th>品种</th><th>买卖方向</th><th>类型与触发价</th><th>数量</th><th>金额</th><th>操作</th></tr>${rows.map((o: any) => {
        const unit = getMarketUnit(o.productId);
        const sideHtml = o.side === 'buy'
          ? '<span class="side-pill buy">买入</span>'
          : '<span class="side-pill sell">卖出</span>';
        const px = Number(o.limitPrice || o.triggerPrice || 0);
        return `<tr><td>${esc(o.orderId)}</td><td>${getProductName(o.productId)}</td><td>${sideHtml}</td><td>${o.type} (${o.triggerDirection} ¥${Number(o.triggerPrice).toFixed(2)})</td><td>数量 ${o.quantity}${unit}</td><td class="mono">金额 ${fmtMoney(px * Number(o.quantity || 0))}</td><td><button class="btn sm danger" data-cancel-spot-stop="${esc(o.orderId)}">撤单</button></td></tr>`;
      }).join('')}</table></div>`;
    }
    const fills = st.spotFills || [];
    if (!fills.length) return '<div class="muted">暂无成交记录</div>';
    return `<div class="table-wrap"><table><tr><th>时间</th><th>品种</th><th>买卖方向</th><th>成交价</th><th>数量</th><th>金额 / 费用</th><th>对手方</th></tr>${fills.slice(0, 20).map((f: any) => {
      const sideHtml = f.side === 'buy'
        ? '<span class="side-pill buy">买入</span>'
        : '<span class="side-pill sell">卖出</span>';
      return `<tr><td>${esc(f.time)}</td><td>${getProductName(f.productId)}</td><td>${sideHtml}</td><td class="mono">¥${f.price.toFixed(2)}</td><td>数量 ${f.qty}</td><td class="mono">金额 ${fmtMoney(f.price * f.qty)}<br/><small class="muted">费 ¥${f.fee.toFixed(2)}</small></td><td>${esc(f.counterparty)}${f.counterpartyRole ? ` <small class="muted">(${esc(f.counterpartyRole)})</small>` : ''}</td></tr>`;
    }).join('')}</table></div>`;
  }

  private _bindMarketTabEvents(st: Record<string, any>, stock: number, myPrice: number): void {
    this.bodyEl.querySelectorAll<HTMLElement>('[data-spot-cat]').forEach(b => b.onclick = () => {
      this.spotCategory = b.dataset.spotCat as any;
      this.spotProductId = this._getSpotProdList()[0];
      this.spotKlines = [];
      this.spotViewState = { visibleCount: 56, rightOffset: 0 };
      delete this.spotDraft.price;
      delete this.spotDraft.trigger;
      this._pushSubscription(); this.render();
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-spot-mpane]').forEach(b => b.onclick = () => {
      this.spotMobilePane = b.dataset.spotMpane as any;
      this.render();
    });
    const prodSel = document.getElementById('spot-prod-sel') as HTMLSelectElement | null;
    if (prodSel) {
      prodSel.onchange = e => {
        this.spotProductId = (e.target as HTMLSelectElement).value;
        this.spotKlines = [];
        this.spotViewState = { visibleCount: 56, rightOffset: 0 };
        delete this.spotDraft.price;
        delete this.spotDraft.trigger;
        this._pushSubscription(); this.render();
      };
    }
    const lvSel = document.getElementById('spot-lv-sel') as HTMLSelectElement | null;
    if (lvSel) {
      lvSel.onchange = e => {
        this.spotLevels = Number((e.target as HTMLSelectElement).value);
        this._pendingScrollBottom.spot = true;
        this._pushSubscription();
      };
    }
    this.bodyEl.querySelectorAll<HTMLElement>('[data-spot-iv]').forEach(b => b.onclick = () => {
      this.spotKlineInterval = b.dataset.spotIv as any;
      this.spotKlines = [];
      this.spotViewState = { visibleCount: 56, rightOffset: 0 };
      this._pushSubscription(); this.render();
    });
    document.getElementById('btn-spot-zoom-in')?.addEventListener('click', () => this.spotChart?.zoomBy(0.75));
    document.getElementById('btn-spot-zoom-out')?.addEventListener('click', () => this.spotChart?.zoomBy(1.33));
    document.getElementById('btn-spot-zoom-reset')?.addEventListener('click', () => this.spotChart?.resetView());
    this.bodyEl.querySelectorAll<HTMLElement>('[data-spot-ot]').forEach(b => b.onclick = () => {
      this.spotOrderType = b.dataset.spotOt as any; this.render();
    });
    document.getElementById('btn-spot-preview-3d')?.addEventListener('click', () => this.openModelInspector(this.spotProductId));
    const qtyEl = document.getElementById('spot-qty') as HTMLInputElement | null;
    this.bodyEl.querySelectorAll<HTMLElement>('[data-sq]').forEach(b => b.onclick = () => {
      if (!qtyEl) return;
      const curSt = this.getState() || st;
      const curPx = this.spotBook?.last ?? curSt.marketPrices?.[this.spotMarketId]?.[this.spotProductId] ?? myPrice;
      const curStock = (curSt.warehouse?.items || [])
        .filter((x: WarehouseItem) => x.cropId === this.spotProductId)
        .reduce((s: number, x: WarehouseItem) => s + Math.max(0, x.quantity - (x.reservedForContract || 0)), 0);
      const v = b.dataset.sq!;
      if (v === 'half') qtyEl.value = String(Math.max(1, Math.floor((curSt.cash * 0.5) / Math.max(0.1, curPx * 1.16))));
      else if (v === 'full') qtyEl.value = String(Math.max(1, Math.floor((curSt.cash * 0.95) / Math.max(0.1, curPx * 1.16))));
      else if (v === 'all') qtyEl.value = String(Math.max(1, curStock || stock));
      else qtyEl.value = v;
      this.spotDraft.qty = qtyEl.value;
      this._updateEstAmounts();
    });
    const submit = (side: 'buy' | 'sell') => {
      const payload: Record<string, any> = {
        marketId: this.spotMarketId, productId: this.spotProductId, side,
        type: this.spotOrderType, qty: Number(qtyEl?.value || 1)
      };
      const pEl = document.getElementById('spot-price') as HTMLInputElement | null;
      if (pEl) payload.price = Number(pEl.value);
      const tifEl = document.getElementById('spot-tif') as HTMLSelectElement | null;
      if (tifEl) payload.tif = tifEl.value;
      const trEl = document.getElementById('spot-trigger') as HTMLInputElement | null;
      if (trEl) {
        payload.triggerPrice = Number(trEl.value);
        payload.triggerDirection = (document.getElementById('spot-trig-dir') as HTMLSelectElement)?.value || 'gte';
        payload.limitPrice = pEl ? Number(pEl.value) : undefined;
      }
      this.net.action('spot_order', payload).catch(() => {});
    };
    const buyBtn = document.getElementById('btn-spot-buy');
    if (buyBtn) buyBtn.onclick = () => submit('buy');
    const sellBtn = document.getElementById('btn-spot-sell');
    if (sellBtn) sellBtn.onclick = () => submit('sell');
    this._bindSpotLedgerEvents();
  }

  // ==================== TAB 3: FUTURES 50-LEVEL CLOB ====================
  private _computeCrossMetrics(st: Record<string, any>) {
    const f = st.futures || {};
    const isCross = f.marginMode === 'cross';
    const cash = Number(st.cash) || 0;
    const frozenMargin = (f.openOrders || []).reduce((s: number, o: any) => s + (Number(o.frozenMargin) || 0), 0);
    let totalPosMargin = 0;
    let totalUnreal = 0;
    for (const p of f.positions || []) {
      const q = f.quotes?.[p.productId];
      const mark = (p.productId === this.futProductId ? this.futBook?.markPrice : null) ?? q?.markPrice ?? q?.price ?? p.entryPrice;
      const unreal = p.side === 'long' ? (mark - p.entryPrice) * p.contracts : (p.entryPrice - mark) * p.contracts;
      totalPosMargin += Number(p.margin) || 0;
      totalUnreal += unreal;
    }
    const crossEquity = cash + frozenMargin + totalPosMargin + totalUnreal;
    return { isCross, cash, frozenMargin, totalPosMargin, totalUnreal, crossEquity };
  }

  private _renderCrossBanner(st: Record<string, any>): string {
    const m = this._computeCrossMetrics(st);
    if (!m.isCross) return '<div id="fut-cross-banner" class="hidden"></div>';
    const pnlCls = m.totalUnreal >= 0 ? 'red' : 'green';
    return `<div id="fut-cross-banner" class="cross-banner">
      <span>🔥 <b>全仓保证金已开启</b> · 全部账户资金共担浮盈亏，仅当总权益归零才会强平</span>
      <span class="mono">总权益 <b class="gold">${fmtMoney(m.crossEquity)}</b> · 浮盈亏 <b class="${pnlCls}">${m.totalUnreal >= 0 ? '+' : ''}${fmtMoney(m.totalUnreal)}</b></span>
    </div>`;
  }

  private _renderFutKpis(st: Record<string, any>): string {
    const q = st.futures?.quotes?.[this.futProductId] || {};
    const last = this.futBook?.last ?? q.price ?? 0;
    const mark = this.futBook?.markPrice ?? q.markPrice ?? last;
    const idx = this.futBook?.indexPrice ?? q.indexPrice ?? last;
    const oi = this.futBook?.oi ?? q.openInterest ?? 0;
    const basis = this.futBook?.basis ?? q.basis ?? 0;
    const m = this._computeCrossMetrics(st);
    return `
      <div class="kpi-card"><small>最新成交 (锚定现货)</small><strong class="gold mono">¥${Number(last).toFixed(2)}</strong></div>
      <div class="kpi-card"><small>标记价 / 现货指数</small><strong class="mono">¥${Number(mark).toFixed(2)} / ¥${Number(idx).toFixed(2)}</strong></div>
      <div class="kpi-card"><small>基差 / 未平仓(OI)</small><strong class="mono">${basis >= 0 ? '+' : ''}${(Number(basis) * 100).toFixed(2)}% / ${Math.round(oi)}kg</strong></div>
      <div class="kpi-card"><small>${m.isCross ? '全仓总权益 / 风险准备金' : '交易所风险准备金'}</small><strong class="${m.isCross ? 'gold' : 'green'} mono">${m.isCross ? fmtMoney(m.crossEquity) : fmtMoney(st.futures?.insuranceFund || 500000)}</strong></div>
    `;
  }

  private _renderFuturesTab(st: Record<string, any>): void {
    const prods = getAllFuturesProductIds();
    const closedList: string[] = Array.isArray(st.simConfig?.closedProducts) ? st.simConfig.closedProducts : [];
    const isClosed = closedList.includes(this.futProductId);
    const myPrice = this.futBook?.last ?? st.futures?.quotes?.[this.futProductId]?.price ?? 15;
    const mobile = this.isMobile();
    const isCross = st.futures?.marginMode === 'cross';
    const availStock = (st.warehouse?.items || [])
      .filter((x: WarehouseItem) => x.cropId === this.futProductId)
      .reduce((s: number, x: WarehouseItem) => s + Math.max(0, x.quantity - (x.reservedForContract || 0)), 0);

    const dynMarginRate = Number(this.futBook?.dynamicMarginRate ?? st.futures?.quotes?.[this.futProductId]?.dynamicMarginRate ?? 0.10);
    const marginStep = Number(this.futBook?.marginStepIndex ?? st.futures?.quotes?.[this.futProductId]?.marginStepIndex ?? 0);
    const brakeHtml = marginStep > 0 ? `<span class="brake-badge">⚠️ 阶梯提保 ${Math.round(dynMarginRate * 100)}%</span>` : '';

    const headerHtml = `
      <div class="row-between" style="margin-bottom:${mobile ? 6 : 8}px">
        <div class="row">
          <select id="fut-prod-sel">${prods.map(id => `<option value="${id}" ${id === this.futProductId ? 'selected' : ''}>${getProductIcon(id)} ${getProductName(id)} 期货 (100kg/手)${closedList.includes(id) ? ' [已停市]' : ''}</option>`).join('')}</select>
          <span class="badge">档位: <select id="fut-lv-sel">${[10, 20, 50, 100, 200, 500].map(l => `<option value="${l}" ${l === this.futLevels ? 'selected' : ''}>${l}档</option>`).join('')}</select></span>
          <div class="margin-mode-toggle" title="全仓模式使用账户全部资金共担浮盈亏，亏完才会强平">
            <button class="btn sm ${!isCross ? 'active' : ''}" data-fut-mm="isolated">逐仓</button>
            <button class="btn sm ${isCross ? 'cross-active' : ''}" data-fut-mm="cross">全仓</button>
          </div>
          <span id="fut-brake-slot">${brakeHtml}</span>
        </div>
        ${mobile ? '' : '<span class="muted">强平费 0.50% · 违约费 <b class="red">5.00%</b> · 双向自由做空（无需持现货）· 最高 500 档 · Cost-of-Carry 套利锚定</span>'}
      </div>
      ${this._renderCrossBanner(st)}
    `;

    const chartPanelHtml = `
      <div class="panel trade-chart-panel">
        <div class="row-between" style="margin-bottom:5px">
          <strong>期货 K线 · ${getProductName(this.futProductId)}</strong>
          <div class="row">
            ${(['1s', '5s', '10s', 'day'] as const).map(iv => `<button class="btn sm ${this.futKlineInterval === iv ? 'active' : ''}" data-fut-iv="${iv}">${iv === 'day' ? '日K' : iv}</button>`).join('')}
            <span class="chart-zoom-bar">
              <button class="btn sm" id="btn-fut-zoom-in" title="放大">＋</button>
              <button class="btn sm" id="btn-fut-zoom-out" title="缩小">－</button>
              <button class="btn sm" id="btn-fut-zoom-reset" title="回到最新">↺</button>
            </span>
          </div>
        </div>
        <canvas id="fut-kline-canvas" class="kline-canvas"></canvas>
        <div class="muted" style="font-size:10px;margin-top:5px">滚轮/双指缩放，拖拽查看历史 · 固定 30 天统一实物交割 · 交割前 3 天检测资金/现货不足强制减仓 · 交割日超额强平费 <b class="red">5.00%</b> · 市价单与强平单以市场最远对手单价挂限价单持续追价直至全部成交</div>
      </div>
    `;

    const bookPanelHtml = `<div class="panel trade-book-panel" id="fut-ob-body">${this._renderBookHtml(this.futBook, 'fut')}</div>`;
    const futPxVal = this.futDraft.price ?? myPrice.toFixed(2);
    const futTrigVal = this.futDraft.trigger ?? myPrice.toFixed(2);
    const futLotsVal = this.futDraft.lots ?? '1';
    const futMarginVal = this.futDraft.margin ?? '0.1';
    const futTrigSrcVal = this.futDraft.trigSrc ?? 'mark';
    const todayDay = Math.max(1, Math.floor(Number(st.time?.totalDaysPassed) || 1));
    const nextDelivDay = (Math.floor(todayDay / 30) + 1) * 30;
    const delivLeft = Math.max(1, nextDelivDay - todayDay);

    const orderPanelHtml = `
      <div class="panel trade-order-panel">
        <div class="row" style="margin-bottom:6px">
          ${(['MARKET', 'LIMIT', 'STOP_MARKET', 'STOP_LIMIT'] as const).map(t => `<button class="btn sm ${this.futOrderType === t ? 'active' : ''}" data-fut-ot="${t}">${{ MARKET: '市价', LIMIT: '限价', STOP_MARKET: '条件市', STOP_LIMIT: '条件限' }[t]}</button>`).join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${isClosed ? '<div class="market-closed-banner">⛔ 该商品市场交易已暂时关闭，玩家与模拟交易者均无法买卖或获取</div>' : ''}
          <div class="short-stock-hint">🔓 双向自由交易：开空无需预先持有现货，但到期必须实物交割（当前仓库 <b id="fut-stock-val">${availStock}kg</b>）</div>
          <label class="row-between"><span>杠杆保证金</span><select id="fut-margin"><option value="0.5" ${futMarginVal === '0.5' ? 'selected' : ''}>50% (2x)</option><option value="0.2" ${futMarginVal === '0.2' ? 'selected' : ''}>20% (5x)</option><option value="0.1" ${futMarginVal === '0.1' ? 'selected' : ''}>10% (10x)</option><option value="0.05" ${futMarginVal === '0.05' ? 'selected' : ''}>5% (20x)</option><option value="0.03" ${futMarginVal === '0.03' ? 'selected' : ''}>3% (33x)</option></select></label>
          <div class="row-between"><span>统一交割日</span><span class="fixed-delivery-pill mono">固定 30 天 · 下次 D${nextDelivDay} (剩 ${delivLeft} 天)</span></div>
          ${this.futOrderType === 'LIMIT' || this.futOrderType === 'STOP_LIMIT' ? `<label class="row-between"><span>限价</span><input id="fut-price" type="number" step="0.01" value="${esc(futPxVal)}"/></label>` : ''}
          ${this.futOrderType.startsWith('STOP') ? `<label class="row-between"><span>触发价</span><input id="fut-trigger" type="number" step="0.01" value="${esc(futTrigVal)}"/></label>
          <label class="row-between"><span>触发源</span><select id="fut-trig-src"><option value="mark" ${futTrigSrcVal === 'mark' ? 'selected' : ''}>标记价</option><option value="last" ${futTrigSrcVal === 'last' ? 'selected' : ''}>最新价</option></select></label>` : ''}
          <label class="row-between"><span>数量 (手=100kg)</span><input id="fut-lots" type="number" min="1" value="${esc(futLotsVal)}"/></label>
          <div class="est-amount-line mono" id="fut-est-amount">合约金额 --</div>
          <div class="row">
            <button class="btn sm" data-fl="1">1手</button><button class="btn sm" data-fl="5">5手</button><button class="btn sm" data-fl="10">10手</button><button class="btn sm" data-fl="50">50手</button>
          </div>
          <div class="row">
            <button class="btn up" style="flex:1" id="btn-fut-long" ${isClosed ? 'disabled' : ''}>买入开多</button>
            <button class="btn down" style="flex:1" id="btn-fut-short" ${isClosed ? 'disabled' : ''}>卖出开空</button>
          </div>
        </div>
      </div>
    `;

    const ledgerPanelHtml = `<div class="panel" id="fut-ledger-panel">${this._renderFutLedgerPanelHtml(st)}</div>`;

    // 桌面与手机统一组合展示：指标 + K线图表 + 买卖盘口 + 下单面板 + 持仓/挂单/成交列表
    this.bodyEl.innerHTML = `
      ${headerHtml}
      <div id="fut-kpi-strip" class="kpi-row">${this._renderFutKpis(st)}</div>
      <div class="trade-layout">${chartPanelHtml}${bookPanelHtml}${orderPanelHtml}</div>
      ${ledgerPanelHtml}
    `;
    this._bindFuturesEvents();
    this._updateEstAmounts();
    this.refreshLiveMarket(true);
  }

  private _renderFutLedgerPanelHtml(st: Record<string, any>): string {
    return `
      <div class="row-between" style="margin-bottom:6px">
        <div class="row">
          ${(['positions', 'orders', 'stops', 'fills'] as const).map(t => `<button class="btn sm ${this.futLedgerTab === t ? 'active' : ''}" data-fl-tab="${t}">${{ positions: `持仓 (${st.futures.positions.length})`, orders: `挂单 (${st.futures.openOrders.length})`, stops: `条件单 (${st.futures.stopOrders.length})`, fills: '成交' }[t]}</button>`).join('')}
        </div>
        <div class="row">
          <button class="btn sm danger" id="btn-fut-close-all">一键全平</button>
          <button class="btn sm danger" id="btn-fut-cancel-all">全部撤单</button>
        </div>
      </div>
      ${this._renderFutLedger(st)}
    `;
  }

  private _bindFutLedgerEvents(): void {
    const lp = document.getElementById('fut-ledger-panel');
    if (!lp) return;
    lp.querySelectorAll<HTMLElement>('[data-fl-tab]').forEach(b => b.onclick = () => {
      this.futLedgerTab = b.dataset.flTab as any;
      const curSt = this.getState();
      if (curSt) {
        lp.innerHTML = this._renderFutLedgerPanelHtml(curSt);
        this._bindFutLedgerEvents();
      }
    });
    const closeAllBtn = lp.querySelector('#btn-fut-close-all') as HTMLElement | null;
    if (closeAllBtn) closeAllBtn.onclick = () => this.net.action('fut_close_all').catch(() => {});
    const cancelAllBtn = lp.querySelector('#btn-fut-cancel-all') as HTMLElement | null;
    if (cancelAllBtn) cancelAllBtn.onclick = () => this.net.action('fut_cancel_all').catch(() => {});
    lp.querySelectorAll<HTMLElement>('[data-close-pos]').forEach(b => b.onclick = () => {
      this.net.action('fut_order', {
        productId: b.dataset.posProd, side: b.dataset.posSide === 'long' ? 'sell' : 'buy',
        type: 'MARKET', positionAction: 'close', targetPositionId: b.dataset.closePos,
        qty: Number(b.dataset.posQty || 0)
      }).catch(() => {});
    });
    lp.querySelectorAll<HTMLElement>('[data-cancel-fut]').forEach(b => b.onclick = () => this.net.action('fut_cancel', { orderId: b.dataset.cancelFut }).catch(() => {}));
    lp.querySelectorAll<HTMLElement>('[data-cancel-fut-stop]').forEach(b => b.onclick = () => this.net.action('fut_cancel', { orderId: b.dataset.cancelFutStop, isStop: true }).catch(() => {}));
  }

  private _renderFutLedger(st: Record<string, any>): string {
    const f = st.futures;
    const m = this._computeCrossMetrics(st);
    const fmtFutDir = (side: string, action: string) => {
      const isBuy = side === 'buy';
      const label = action === 'close' ? (isBuy ? '买入平空' : '卖出平多') : (isBuy ? '买入开多' : '卖出开空');
      return `<span class="side-pill ${isBuy ? 'buy' : 'sell'}">${label}</span>`;
    };
    if (this.futLedgerTab === 'positions') {
      const list = f.positions || [];
      if (!list.length) return '<div class="muted">暂无持仓</div>';
      return `<div class="table-wrap"><table><tr><th>品种</th><th>模式</th><th>方向</th><th>数量与市值</th><th>开仓价 / 现价</th><th>浮动盈亏</th><th>保证金 / 强平价</th><th>交割日</th><th>操作</th></tr>${list.map((p: any) => {
        const left = p.deliveryDay - st.time.totalDaysPassed;
        const q = f.quotes?.[p.productId];
        const mark = (p.productId === this.futProductId ? this.futBook?.markPrice : null) ?? q?.markPrice ?? q?.price ?? p.entryPrice;
        const curPx = (p.productId === this.futProductId ? this.futBook?.last : null) ?? q?.price ?? q?.markPrice ?? p.entryPrice;
        const unreal = p.side === 'long' ? (curPx - p.entryPrice) * p.contracts : (p.entryPrice - curPx) * p.contracts;
        const roePct = p.margin > 0 ? (unreal / p.margin) * 100 : 0;
        const pnlCls = unreal >= 0 ? 'red' : 'green';
        let liqText = `¥${p.liqPrice.toFixed(2)}`;
        if (m.isCross) {
          const buf = Math.max(0, m.crossEquity);
          const est = p.side === 'long' ? mark - buf / Math.max(1, p.contracts) : mark + buf / Math.max(1, p.contracts);
          liqText = p.side === 'long' && est <= 0.01 ? '安全(全仓)' : `≈¥${Math.max(0.01, est).toFixed(2)}`;
        }
        const stockTag = p.side === 'short' && (p.reservedStockQty || 0) > 0 ? ` <small class="blue">旧锁货${p.reservedStockQty}kg</small>` : '';
        const dirHtml = p.side === 'long' ? '<span class="side-pill buy">买入持多</span>' : '<span class="side-pill sell">卖出持空</span>';
        const actHtml = p.liquidating
          ? '<span class="badge red">强平追价中</span>'
          : `<button class="btn sm danger" data-close-pos="${p.id}" data-pos-prod="${p.productId}" data-pos-side="${p.side}" data-pos-qty="${p.contracts - (p.lockedContracts || 0)}">平仓</button>`;
        return `<tr><td>${getProductName(p.productId)}</td><td><span class="badge">${m.isCross ? '全仓' : '逐仓'}</span></td><td>${dirHtml}</td><td class="mono">数量 ${p.contracts}kg${stockTag}<br/><small class="muted">市值 ${fmtMoney(curPx * p.contracts)}</small></td><td class="mono">¥${p.entryPrice.toFixed(2)}<br/><small class="muted">现价 ¥${curPx.toFixed(2)}</small></td><td class="${pnlCls} mono"><b>${unreal >= 0 ? '+' : ''}${fmtMoney(unreal)}</b><br/><small>(${roePct >= 0 ? '+' : ''}${roePct.toFixed(1)}%)</small></td><td class="mono">${fmtMoney(p.margin)}<br/><small class="gold">强平 ${liqText}</small></td><td>剩 ${left} 天</td><td>${actHtml}</td></tr>`;
      }).join('')}</table></div>`;
    }
    if (this.futLedgerTab === 'orders') {
      const rows = f.openOrders || [];
      if (!rows.length) return '<div class="muted">暂无挂单</div>';
      return `<div class="table-wrap"><table><tr><th>单号</th><th>品种</th><th>买卖方向</th><th>委托价与方式</th><th>数量</th><th>金额与保证金</th><th>操作</th></tr>${rows.map((o: any) => {
        const pxNum = Number(o.price ?? 0);
        const isOppFar = o.pegMode === 'OPP_FAR' || o.pegMode === 'OPP_1' || o.originalType === 'MARKET' || o.type === 'MARKET';
        const pxHtml = isOppFar
          ? (o.isLiquidation
            ? `<b class="red">强平·最远对手价限价</b> ${pxNum > 0 ? `¥${pxNum.toFixed(2)}` : ''}`
            : `<b class="gold">市价·最远对手价限价</b> ${pxNum > 0 ? `¥${pxNum.toFixed(2)}` : ''}`)
          : `限价 ¥${pxNum.toFixed(2)}`;
        const amtRem = pxNum * Number(o.remaining || 0);
        const amtHtml = pxNum > 0
          ? `金额 ${fmtMoney(amtRem)}${o.frozenMargin > 0 ? `<br/><small class="muted">保证金 ${fmtMoney(o.frozenMargin)}</small>` : ''}`
          : (o.frozenMargin > 0 ? `保证金 ${fmtMoney(o.frozenMargin)}` : '--');
        const actHtml = o.isLiquidation
          ? '<span class="badge red">强平追价中</span>'
          : `<button class="btn sm danger" data-cancel-fut="${esc(o.orderId)}">撤单</button>`;
        return `<tr><td>${esc(o.orderId)}</td><td>${getProductName(o.productId)}</td><td>${fmtFutDir(o.side, o.positionAction)}</td><td>${pxHtml}</td><td>数量 剩余 ${o.remaining}kg / 总 ${o.quantity}kg</td><td class="mono">${amtHtml}</td><td>${actHtml}</td></tr>`;
      }).join('')}</table></div>`;
    }
    if (this.futLedgerTab === 'stops') {
      const rows = f.stopOrders || [];
      if (!rows.length) return '<div class="muted">暂无条件单</div>';
      return `<div class="table-wrap"><table><tr><th>单号</th><th>品种</th><th>买卖方向</th><th>类型与触发价</th><th>数量</th><th>金额</th><th>操作</th></tr>${rows.map((o: any) => {
        const px = Number(o.limitPrice || o.triggerPrice || 0);
        return `<tr><td>${esc(o.orderId)}</td><td>${getProductName(o.productId)}</td><td>${fmtFutDir(o.side, o.positionAction)}</td><td>${o.type} (${o.triggerSource} ¥${Number(o.triggerPrice).toFixed(2)})</td><td>数量 ${o.quantity}kg</td><td class="mono">金额 ${fmtMoney(px * Number(o.quantity || 0))}</td><td><button class="btn sm danger" data-cancel-fut-stop="${esc(o.orderId)}">撤单</button></td></tr>`;
      }).join('')}</table></div>`;
    }
    const fills = f.fills || [];
    if (!fills.length) return '<div class="muted">暂无成交</div>';
    return `<div class="table-wrap"><table><tr><th>时间</th><th>品种</th><th>买卖方向</th><th>成交价</th><th>数量</th><th>金额 / 费用</th><th>对手方</th><th>OI标签</th></tr>${fills.slice(0, 20).map((x: any) => {
      const dirHtml = x.action === 'liquidation'
        ? `<span class="side-pill ${x.side === 'buy' ? 'buy' : 'sell'}">${x.side === 'buy' ? '买入强平' : '卖出强平'}</span>`
        : fmtFutDir(x.side, x.action);
      return `<tr><td>${esc(x.time)}</td><td>${getProductName(x.productId)}</td><td>${dirHtml}</td><td class="mono">¥${x.price.toFixed(2)}</td><td>数量 ${x.qty}kg</td><td class="mono">金额 ${fmtMoney(x.price * x.qty)}<br/><small class="muted">费 ¥${x.fee.toFixed(2)}</small></td><td>${esc(x.counterparty || '')}${x.counterpartyRole ? ` <small class="muted">(${esc(x.counterpartyRole)})</small>` : ''}</td><td>${esc(x.tag || '')}</td></tr>`;
    }).join('')}</table></div>`;
  }

  private _bindFuturesEvents(): void {
    const prodSel = document.getElementById('fut-prod-sel') as HTMLSelectElement | null;
    if (prodSel) {
      prodSel.onchange = e => {
        this.futProductId = (e.target as HTMLSelectElement).value;
        this.futKlines = [];
        this.futViewState = { visibleCount: 56, rightOffset: 0 };
        delete this.futDraft.price;
        delete this.futDraft.trigger;
        this._pushSubscription(); this.render();
      };
    }
    const lvSel = document.getElementById('fut-lv-sel') as HTMLSelectElement | null;
    if (lvSel) {
      lvSel.onchange = e => {
        this.futLevels = Number((e.target as HTMLSelectElement).value);
        this._pendingScrollBottom.fut = true;
        this._pushSubscription();
      };
    }
    this.bodyEl.querySelectorAll<HTMLElement>('[data-fut-mm]').forEach(b => b.onclick = () => {
      this.net.action('fut_set_margin_mode', { mode: b.dataset.futMm }).catch(() => {});
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-fut-mpane]').forEach(b => b.onclick = () => {
      this.futMobilePane = b.dataset.futMpane as any; this.render();
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-fut-iv]').forEach(b => b.onclick = () => {
      this.futKlineInterval = b.dataset.futIv as any;
      this.futKlines = [];
      this.futViewState = { visibleCount: 56, rightOffset: 0 };
      this._pushSubscription(); this.render();
    });
    document.getElementById('btn-fut-zoom-in')?.addEventListener('click', () => this.futChart?.zoomBy(0.75));
    document.getElementById('btn-fut-zoom-out')?.addEventListener('click', () => this.futChart?.zoomBy(1.33));
    document.getElementById('btn-fut-zoom-reset')?.addEventListener('click', () => this.futChart?.resetView());
    this.bodyEl.querySelectorAll<HTMLElement>('[data-fut-ot]').forEach(b => b.onclick = () => { this.futOrderType = b.dataset.futOt as any; this.render(); });
    const lotsEl = document.getElementById('fut-lots') as HTMLInputElement | null;
    this.bodyEl.querySelectorAll<HTMLElement>('[data-fl]').forEach(b => b.onclick = () => {
      if (lotsEl) {
        lotsEl.value = b.dataset.fl!;
        this.futDraft.lots = lotsEl.value;
        this._updateEstAmounts();
      }
    });
    const send = (side: 'buy' | 'sell') => {
      const marginEl = document.getElementById('fut-margin') as HTMLSelectElement | null;
      const payload: Record<string, any> = {
        productId: this.futProductId, side, type: this.futOrderType, positionAction: 'open',
        qty: Math.max(1, Number(lotsEl?.value || 1)) * 100,
        marginRate: Number(marginEl?.value || 0.1)
      };
      const pEl = document.getElementById('fut-price') as HTMLInputElement | null;
      if (pEl) payload.price = Number(pEl.value);
      const tEl = document.getElementById('fut-trigger') as HTMLInputElement | null;
      if (tEl) {
        payload.triggerPrice = Number(tEl.value);
        payload.triggerSource = (document.getElementById('fut-trig-src') as HTMLSelectElement)?.value || 'mark';
        payload.triggerDirection = side === 'buy' ? 'gte' : 'lte';
        payload.limitPrice = pEl ? Number(pEl.value) : undefined;
      }
      this.net.action('fut_order', payload).catch(() => {});
    };
    const longBtn = document.getElementById('btn-fut-long');
    if (longBtn) longBtn.onclick = () => send('buy');
    const shortBtn = document.getElementById('btn-fut-short');
    if (shortBtn) shortBtn.onclick = () => send('sell');
    this._bindFutLedgerEvents();
  }

  // ==================== TAB 4: DIRECT ORDERS ====================
  private _renderOrdersTab(st: Record<string, any>): void {
    const today = st.time.totalDaysPassed;
    this.bodyEl.innerHTML = `
      <div class="card-grid">${(st.orders || []).map((o: any) => {
        const stock = (st.warehouse.items || []).filter((x: WarehouseItem) => x.cropId === o.productId).reduce((s: number, x: WarehouseItem) => s + Math.max(0, x.quantity - (x.reservedForContract || 0)), 0);
        return `<div class="card">
          <div class="card-title"><span>${getProductIcon(o.productId)} ${getProductName(o.productId)}</span><span class="gold">${fmtMoney(o.rewardCash)}</span></div>
          <div class="card-sub">客户：${esc(o.client)}</div>
          <div>数量：<b>${o.quantity}kg</b> · 最低品质：<b class="blue">${esc(o.minQuality)}</b></div>
          <div class="card-sub">当前库存：${stock}kg · 剩余期限：<b>${Math.max(0, o.deadlineDay - today)} 天</b></div>
          <button class="btn primary sm" data-deliver="${esc(o.id)}">立即交付 (+180 XP)</button>
        </div>`;
      }).join('')}</div>
    `;
    this.bodyEl.querySelectorAll<HTMLElement>('[data-deliver]').forEach(b => b.onclick = () => this.net.action('deliver_order', { orderId: b.dataset.deliver }).catch(() => {}));
  }

  // ==================== TAB 5: WAREHOUSE ====================
  private _renderWarehouseTab(st: Record<string, any>): void {
    const w = st.warehouse;
    const totalW = (w.items || []).reduce((s: number, it: WarehouseItem) => s + it.quantity * getItemUnitWeight(it.cropId), 0);
    const hasCold = st.upgrades.some((u: any) => u.id === 'cold_storage' && u.unlocked);
    const fee = Math.ceil((totalW / 100) * 3);
    this.bodyEl.innerHTML = `
      <div class="kpi-row">
        <div class="kpi-card"><small>总载重</small><strong>${totalW.toFixed(1)} / ${w.maxWeight.toLocaleString()} kg</strong></div>
        <div class="kpi-card"><small>槽位占用</small><strong>${w.items.length} / ${w.maxSlots} 格</strong></div>
        <div class="kpi-card"><small>每日仓储费</small><strong class="gold">¥${fee}/天</strong></div>
        <div class="kpi-card"><small>保鲜冷库</small><strong class="${hasCold ? 'green' : 'muted'}">${hasCold ? '❄️ 已启用 (-75%衰变)' : '未建造'}</strong></div>
      </div>
      <div class="card-grid">
        ${(w.items || []).map((it: WarehouseItem) => `<div class="card">
          <div class="card-title"><span>${getProductIcon(it.cropId)} ${getProductName(it.cropId)}</span><b>${it.quantity}${getMarketUnit(it.cropId)}</b></div>
          <div class="card-sub">品质：<b>${esc(it.qualityGrade)}</b> (${it.qualityScore}) · 预留 ${it.reservedForContract || 0}</div>
          <div class="row">
            <button class="btn sm" data-wh-3d="${it.cropId}">🔍 3D模型</button>
            <button class="btn sm primary" data-wh-trade="${it.cropId}">去交易</button>
          </div>
        </div>`).join('')}
      </div>
    `;
    this.bodyEl.querySelectorAll<HTMLElement>('[data-wh-3d]').forEach(b => b.onclick = () => this.openModelInspector(b.dataset.wh3d!));
    this.bodyEl.querySelectorAll<HTMLElement>('[data-wh-trade]').forEach(b => b.onclick = () => {
      const id = b.dataset.whTrade!;
      this.spotCategory = CROPS_CONFIG[id] ? 'agri' : PROCESSED_GOODS_CONFIG[id] ? 'processed' : isSeedItem(id) ? 'seeds' : isToolItem(id) ? 'tools' : 'agri';
      this.spotProductId = id;
      this.switchTab('tab-market');
    });
  }

  // ==================== TAB 6: WORKSHOP ====================
  private _renderWorkshopTab(st: Record<string, any>): void {
    const ws = st.workshop;
    this.bodyEl.innerHTML = `
      <div class="kpi-row">
        <div class="kpi-card"><small>加工厂等级</small><strong class="gold">Lv.${ws.level}</strong></div>
        <div class="kpi-card"><small>运行产线</small><strong>${ws.runningLines.length} / ${ws.maxSlots}</strong></div>
        <div class="kpi-card"><small>单批上限</small><strong>×${ws.batchSize}</strong></div>
        <div class="kpi-card"><small>速度 / 产率</small><strong>${ws.speedMultiplier}x / ${Math.round(ws.efficiency * 100)}%</strong></div>
      </div>
      ${ws.runningLines.length ? `<div class="panel"><strong>运行中产线</strong>${ws.runningLines.map((l: any) => `<div class="row-between" style="margin-top:4px"><span>${getProductIcon(l.targetItemId)} ${getProductName(l.targetItemId)} ×${l.batchCount} (产出 ${l.outputYield}kg)</span><b class="gold">${l.remainingDays === 0 ? '⚠️ 仓库满等待入库' : `剩 ${l.remainingDays} 天`}</b></div>`).join('')}</div>` : ''}
      <div class="card-grid">
        ${Object.values(PROCESSED_GOODS_CONFIG).map(r => {
          const inputs = Object.entries(r.input).map(([k, q]) => {
            const have = (st.warehouse.items || []).filter((x: WarehouseItem) => x.cropId === k).reduce((s: number, x: WarehouseItem) => s + Math.max(0, x.quantity - (x.reservedForContract || 0)), 0);
            return `${getProductName(k)} ${q}kg (<b class="${have >= q ? 'green' : 'red'}">${have}</b>)`;
          }).join(' + ');
          return `<div class="card">
            <div class="card-title"><span>${r.icon} ${r.name}</span><span class="gold">¥${r.basePrice}/kg</span></div>
            <div class="card-sub">配方：${inputs}</div>
            <div class="card-sub">周期 ${r.processDays}天 · 产出 ${r.outputYield}kg/批</div>
            <div class="row">
              <input type="number" min="1" max="${ws.batchSize}" value="1" id="ws-q-${r.id}" style="width:62px"/>
              <button class="btn sm primary" data-proc="${r.id}">开工</button>
              <button class="btn sm" data-proc-3d="${r.id}">🔍 3D</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    `;
    this.bodyEl.querySelectorAll<HTMLElement>('[data-proc]').forEach(b => b.onclick = () => {
      const id = b.dataset.proc!;
      const q = Number((document.getElementById(`ws-q-${id}`) as HTMLInputElement)?.value || 1);
      this.net.action('process_start', { recipeId: id, batchCount: q }).catch(() => {});
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-proc-3d]').forEach(b => b.onclick = () => this.openModelInspector(b.dataset.proc3d!));
  }

  // ==================== TAB 7: EXPANSION & WORKERS ====================
  private _renderExpansionTab(st: Record<string, any>): void {
    const items = (st.upgrades || []).filter((u: any) => u.category === this.expansionSubTab);
    this.bodyEl.innerHTML = `
      <div class="row" style="margin-bottom:10px">
        <button class="btn sm ${this.expansionSubTab === 'land' ? 'active' : ''}" data-ex="land">🌾 农田扩建 (14)</button>
        <button class="btn sm ${this.expansionSubTab === 'warehouse' ? 'active' : ''}" data-ex="warehouse">🏚 仓储与冷库 (11)</button>
        <button class="btn sm ${this.expansionSubTab === 'automation' ? 'active' : ''}" data-ex="automation">🤖 自动化与设施 (23)</button>
      </div>
      <div class="card-grid">
        ${items.map((u: any) => {
          const wKey = u.workerType === 'planter' ? `planter_${u.planterIndex}` : u.workerType === 'harvester' ? `harvester_${u.harvesterIndex}` : u.workerType || null;
          const wCfg = wKey ? st.workerUpgrades?.[wKey] : null;
          return `<div class="card">
            <div class="card-title"><span>${esc(u.name)}</span><span class="${u.unlocked ? 'green' : 'gold'}">${u.unlocked ? '已解锁' : fmtMoney(u.cost)}</span></div>
            ${!u.unlocked
              ? `<button class="btn sm primary" data-buy-up="${esc(u.id)}">购买解锁</button>`
              : wKey && wCfg
                ? `<div class="row"><span class="badge">Lv.${wCfg.level}/5</span>${wCfg.level < 5 ? `<button class="btn sm accent" data-up-w="${wKey}">升级 (${fmtMoney(wCfg.level * 2500)})</button>` : ''}${u.workerType === 'planter' || u.workerType === 'harvester' ? `<button class="btn sm" data-cfg-w="${wKey}">配置策略</button>` : ''}</div>`
                : '<span class="muted">已生效</span>'}
          </div>`;
        }).join('')}
      </div>
    `;
    this.bodyEl.querySelectorAll<HTMLElement>('[data-ex]').forEach(b => b.onclick = () => { this.expansionSubTab = b.dataset.ex as any; this.render(); });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-buy-up]').forEach(b => b.onclick = () => this.net.action('buy_upgrade', { upgradeId: b.dataset.buyUp }).catch(() => {}));
    this.bodyEl.querySelectorAll<HTMLElement>('[data-up-w]').forEach(b => b.onclick = () => this.net.action('upgrade_worker', { workerKey: b.dataset.upW }).catch(() => {}));
    this.bodyEl.querySelectorAll<HTMLElement>('[data-cfg-w]').forEach(b => b.onclick = () => this.openWorkerConfigModal(b.dataset.cfgW!));
  }

  // ==================== TAB 8: FINANCE, CLOUD SAVE & ADMIN ====================
  private _renderFinanceTab(st: Record<string, any>): void {
    const fin = st.finance;
    const authUser = this.getAuthUser?.() || null;
    const expireHint = authUser?.expiresAt
      ? `${authUser.remember ? '免登录有效至' : '会话有效至'} ${new Date(authUser.expiresAt).toLocaleDateString('zh-CN')}`
      : '免登录会话已激活';
    this.bodyEl.innerHTML = `
      <div class="kpi-row">
        <div class="kpi-card"><small>累计营收</small><strong class="green">${fmtMoney(fin.totalRevenue)}</strong></div>
        <div class="kpi-card"><small>累计支出</small><strong class="red">${fmtMoney(fin.totalExpense)}</strong></div>
        <div class="kpi-card"><small>净利润</small><strong class="gold">${fmtMoney(fin.totalRevenue - fin.totalExpense)}</strong></div>
        <div class="kpi-card"><small>昨日仓储费</small><strong>${fmtMoney(fin.yesterdayStorageCost)}</strong></div>
      </div>
      ${authUser ? `
      <div class="panel">
        <div class="row-between">
          <div>
            <strong>👤 当前账号：${esc(authUser.username)}</strong>
            <div class="card-sub">绑定云农场 <code class="gold">${esc(authUser.farmId)}</code> · ${esc(expireHint)}（访问自动续期）</div>
          </div>
          <button class="btn sm danger" id="btn-auth-logout" type="button">🚪 退出登录</button>
        </div>
      </div>` : ''}
      ${this._renderMacroFinancePanel()}
      <div class="panel">
        <div class="row-between">
          <div><strong>☁️ 云端存档 (Cloudflare Durable Object SQLite)</strong><div class="card-sub">当前 Farm ID: <code class="gold">${esc(this.net.farmId)}</code> · 流量节省估算 ~92%+</div></div>
          <div class="row">
            <input id="inp-farm-id" value="${esc(this.net.farmId)}" style="width:160px"/>
            <button class="btn sm" id="btn-switch-farm">切换云农场</button>
            <button class="btn sm primary" id="btn-export-save">导出 JSON</button>
            <label class="btn sm" style="cursor:pointer">导入 JSON<input id="inp-import-save" type="file" accept=".json" style="display:none"/></label>
            <button class="btn sm danger" id="btn-reset-save">重置存档</button>
          </div>
        </div>
      </div>
      <div class="panel">
        <div class="row-between">
          <strong>🔐 管理员后台</strong>
          ${this.adminUnlocked ? `<button class="btn sm" id="btn-admin-lock" type="button">锁定退出</button>` : ''}
        </div>
        ${!this.adminUnlocked
          ? `<div class="row" style="margin-top:6px"><input id="inp-admin-pw" type="password" placeholder="输入管理密码"/><button class="btn sm accent" id="btn-admin-unlock">解锁后台</button></div>`
          : this._renderAdminBackendPanel(st)}
      </div>
      <div class="panel"><strong>📜 最近操作日志</strong><div style="max-height:200px;overflow-y:auto;margin-top:6px;font-size:11px">${(st.logs || []).slice(0, 30).map((l: any) => `<div><span class="muted">[${esc(l.time)}]</span> ${esc(l.text)}</div>`).join('')}</div></div>
    `;
    document.getElementById('btn-auth-logout')?.addEventListener('click', () => {
      this.adminUnlocked = false;
      this.adminPass = '';
      this.onLogout?.();
    });
    document.getElementById('btn-switch-farm')!.onclick = () => {
      try {
        this.net.switchFarm((document.getElementById('inp-farm-id') as HTMLInputElement).value);
      } catch (e: any) { alert(e.message); }
    };
    document.getElementById('btn-export-save')!.onclick = async () => {
      const data = await this.net.query('export_save');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `nymy-3d-save-${Date.now()}.json`;
      a.click();
    };
    (document.getElementById('inp-import-save') as HTMLInputElement).onchange = async e => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      const obj = JSON.parse(await f.text());
      await this.net.action('import_save', { state: obj });
    };
    document.getElementById('btn-reset-save')!.onclick = () => {
      if (confirm('确定重置当前云端存档吗？')) this.net.action('reset_game').catch(() => {});
    };
    document.getElementById('btn-admin-unlock')?.addEventListener('click', async () => {
      const pw = (document.getElementById('inp-admin-pw') as HTMLInputElement).value;
      try {
        await this.net.action('admin', { password: pw, op: 'unlock' });
        this.adminUnlocked = true;
        this.adminPass = pw;
        this.render();
        if (this.adminSubTab === 'agents') this._loadAdminAgents();
      } catch {}
    });
    if (this.adminUnlocked) {
      this._bindAdminBackendEvents(st);
    }
  }

  private _renderAdminBackendPanel(st: Record<string, any>): string {
    const sc = st.simConfig || {
      seedDropProb0: 0.35, seedDropProb1: 0.45, seedDropProb2: 0.20,
      cropDeathBaseProb: 0.03, cropDeathStressBonus: 0.06, cropDeathMaxProb: 0.35,
      closedProducts: []
    };
    const closedList: string[] = Array.isArray(sc.closedProducts) ? sc.closedProducts : [];
    const closedSet = new Set(closedList);
    const allProds = getAllMarketProductIds();
    const unlockedCount = (st.plots || []).filter((p: PlotState) => p.unlocked).length || 32;
    const canPlant = st.playerCanPlant !== false;
    const roles: Array<[string, string]> = [
      ['all', '全部角色'], ['farmer', '农场主'], ['market_maker', '合规做市商'],
      ['merchant', '区域粮商'], ['arbitrageur', '市场套利者'], ['processor', '食品加工厂'],
      ['fund', '期货基金'], ['retail', '散户游资'], ['hft', '高频量化机构'],
      ['cta', 'CTA趋势基金'], ['hedge_fund', '宏观对冲基金'], ['bank_desk', '投行大宗柜台'],
      ['pension', '养老/指数基金'], ['bankrupt', '已破产账户']
    ];

    const tabsHtml = `
      <div class="admin-tabs">
        <button class="btn sm ${this.adminSubTab === 'player' ? 'active' : ''}" data-adm-tab="player" type="button">玩家与全服</button>
        <button class="btn sm ${this.adminSubTab === 'probs' ? 'active' : ''}" data-adm-tab="probs" type="button">种植概率配置</button>
        <button class="btn sm ${this.adminSubTab === 'markets' ? 'active' : ''}" data-adm-tab="markets" type="button">市场交易开关 (已关 ${closedList.length})</button>
        <button class="btn sm ${this.adminSubTab === 'agents' ? 'active' : ''}" data-adm-tab="agents" type="button">模拟账户与做市商</button>
      </div>
    `;

    if (this.adminSubTab === 'player') {
      return `
        ${tabsHtml}
        <div class="row" style="margin-bottom:8px">
          <button class="btn sm accent" data-adm="cash">+¥100,000</button>
          <button class="btn sm primary" data-adm="items">全农资+50</button>
          <button class="btn sm" data-adm="mature">一键催熟</button>
          <button class="btn sm danger" data-adm="spoil">灾情测试</button>
        </div>
        <div class="admin-grid">
          <label class="admin-field"><span>真实玩家资金 (¥)</span><input id="inp-adm-p-cash" type="number" min="0" max="1000000000000" step="any" value="${Math.round(Number(st.cash) || 0)}"/></label>
          <label class="admin-field"><span>已解锁地块数 (1~1000)</span><input id="inp-adm-p-plots" type="number" min="1" max="1000" value="${unlockedCount}"/></label>
          <label class="admin-field"><span>是否允许玩家种植</span>
            <select id="sel-adm-p-plant">
              <option value="1" ${canPlant ? 'selected' : ''}>允许种植</option>
              <option value="0" ${!canPlant ? 'selected' : ''}>禁止种植</option>
            </select>
          </label>
        </div>
        <div class="row" style="margin-top:8px">
          <button class="btn sm accent" id="btn-adm-save-player" type="button">保存玩家设置</button>
        </div>
        <div class="admin-cash-row">
          <span class="muted" style="font-size:12px">修改玩家任意货物数量:</span>
          <select id="sel-adm-p-prod" style="max-width:170px">${allProds.map(pid => `<option value="${pid}">${esc(getProductName(pid))} (${pid})</option>`).join('')}</select>
          <input id="inp-adm-p-qty" type="number" min="0" value="100" style="width:90px"/>
          <button class="btn sm primary" id="btn-adm-set-p-inv" type="button">设为该数量</button>
        </div>
        <div class="admin-danger-zone">
          <div>
            <b class="red">⚠️ 全服资金重置 (¥500)</b>
            <div class="muted" style="font-size:11px">将所有已注册真实玩家及全部模拟玩家/做市商资金重置为 ¥500（立即清除旧存档并生效）</div>
          </div>
          <button class="btn sm danger" id="btn-adm-reset-all-500" type="button">重置全服为 ¥500</button>
        </div>
      `;
    }

    if (this.adminSubTab === 'probs') {
      return `
        ${tabsHtml}
        <div class="muted" style="font-size:11.5px;margin-bottom:6px">
          修改后对<b>真实玩家</b>与<b>所有模拟农户/开启种植的模拟账户</b>同步生效。收获种子按三项权重归一化抽样（0~2 粒）。
        </div>
        <div class="admin-grid">
          <label class="admin-field"><span>收获 0 粒种子权重 (%)</span><input id="inp-prob-s0" type="number" min="0" max="100" step="1" value="${Math.round((sc.seedDropProb0 ?? 0.35) * 100)}"/></label>
          <label class="admin-field"><span>收获 1 粒种子权重 (%)</span><input id="inp-prob-s1" type="number" min="0" max="100" step="1" value="${Math.round((sc.seedDropProb1 ?? 0.45) * 100)}"/></label>
          <label class="admin-field"><span>收获 2 粒种子权重 (%)</span><input id="inp-prob-s2" type="number" min="0" max="100" step="1" value="${Math.round((sc.seedDropProb2 ?? 0.20) * 100)}"/></label>
          <label class="admin-field"><span>作物每日基础死亡率 (%)</span><input id="inp-prob-dbase" type="number" min="0" max="100" step="0.5" value="${+((sc.cropDeathBaseProb ?? 0.03) * 100).toFixed(1)}"/></label>
          <label class="admin-field"><span>缺水/虫害/恶劣天气加成 (%)</span><input id="inp-prob-dstress" type="number" min="0" max="100" step="0.5" value="${+((sc.cropDeathStressBonus ?? 0.06) * 100).toFixed(1)}"/></label>
          <label class="admin-field"><span>单日死亡率上限 (%)</span><input id="inp-prob-dmax" type="number" min="0" max="100" step="1" value="${Math.round((sc.cropDeathMaxProb ?? 0.35) * 100)}"/></label>
        </div>
        <div class="row" style="margin-top:8px">
          <button class="btn sm accent" id="btn-adm-save-probs" type="button">保存概率配置</button>
        </div>
      `;
    }

    if (this.adminSubTab === 'markets') {
      const catOf = (pid: string): 'seed' | 'crop' | 'processed' | 'tool' => {
        if (isSeedItem(pid)) return 'seed';
        if (isToolItem(pid)) return 'tool';
        if (CROPS_CONFIG[pid]) return 'crop';
        if (PROCESSED_GOODS_CONFIG[pid]) return 'processed';
        return 'crop';
      };
      const kw = this.adminMarketSearch.trim().toLowerCase();
      const filtered = allProds.filter(pid => {
        if (this.adminMarketCat !== 'all' && catOf(pid) !== this.adminMarketCat) return false;
        if (kw) {
          const name = getProductName(pid).toLowerCase();
          if (!name.includes(kw) && !pid.toLowerCase().includes(kw)) return false;
        }
        return true;
      });
      const catLabels: Array<['all' | 'seed' | 'crop' | 'processed' | 'tool', string]> = [
        ['all', '全部'], ['seed', '良种 (17)'], ['crop', '原粮'], ['processed', '加工品'], ['tool', '农资']
      ];
      return `
        ${tabsHtml}
        <div class="muted" style="font-size:11.5px;margin-bottom:6px">
          关闭某个商品交易后，会立即撤销该商品现货与期货盘口所有挂单（退回冻结资金/库存），玩家与所有模拟交易者（含种子站兜底、进出口平价与国储）均无法参与交易或获取。当前已停市 <b>${closedList.length}/${allProds.length}</b> 种商品。
        </div>
        <div class="admin-batch-bar">
          <button class="btn sm danger" data-adm-mpreset="close_all_seeds" type="button">关闭全部种子市场</button>
          <button class="btn sm primary" data-adm-mpreset="open_all_seeds" type="button">开启全部种子市场</button>
          <button class="btn sm" data-adm-mpreset="open_all" type="button">全部开启</button>
          <button class="btn sm danger" data-adm-mpreset="close_all" type="button">全部关闭</button>
        </div>
        <div class="row" style="margin:6px 0">
          ${catLabels.map(([c, lbl]) => `<button class="btn sm ${this.adminMarketCat === c ? 'active' : ''}" data-adm-mcat="${c}" type="button">${lbl}</button>`).join('')}
          <input id="inp-adm-msearch" type="text" value="${esc(this.adminMarketSearch)}" placeholder="搜索商品名称 / ID" style="flex:1;min-width:120px"/>
          <button class="btn sm primary" id="btn-adm-mfilter" type="button">筛选</button>
        </div>
        <div class="admin-market-grid">
          ${filtered.map(pid => {
            const isC = closedSet.has(pid);
            return `
              <div class="admin-market-card ${isC ? 'closed' : ''}">
                <div class="adm-mc-meta">
                  <b>${getProductIcon(pid)} ${esc(getProductName(pid))}</b>
                  <small class="muted">${esc(pid)} · ${isC ? '<span class="red">🔴 已停市</span>' : '<span class="green">🟢 交易中</span>'}</small>
                </div>
                <button class="btn sm ${isC ? 'primary' : 'danger'}" data-adm-mtoggle="${esc(pid)}" data-adm-mclosed="${isC ? '0' : '1'}" type="button">${isC ? '恢复' : '关闭'}</button>
              </div>
            `;
          }).join('') || '<div class="muted">无匹配商品</div>'}
        </div>
      `;
    }

    const totalPages = Math.max(1, Math.ceil((this.adminAgentsData.total || 0) / 15));
    const items = this.adminAgentsData.items || [];
    return `
      ${tabsHtml}
      <div class="row" style="margin-bottom:6px">
        <select id="sel-adm-role">${roles.map(([v, l]) => `<option value="${v}" ${this.adminRoleFilter === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <input id="inp-adm-search" type="text" value="${esc(this.adminSearch)}" placeholder="搜索名称 / ID / 角色" style="flex:1;min-width:130px"/>
        <button class="btn sm primary" id="btn-adm-refresh-agents" type="button">查询</button>
      </div>
      <div class="admin-batch-bar">
        <span class="muted" style="font-size:11px">对当前筛选角色批量修改:</span>
        <input id="inp-adm-batch-cash" type="number" min="0" placeholder="资金¥" style="width:86px"/>
        <button class="btn sm accent" id="btn-adm-batch-cash" type="button">设资金</button>
        <button class="btn sm" id="btn-adm-batch-plant-on" type="button">全开种植</button>
        <button class="btn sm danger" id="btn-adm-batch-plant-off" type="button">全关种植</button>
        <button class="btn sm danger" id="btn-adm-batch-clear-plots" type="button">清在田作物</button>
        <button class="btn sm danger" id="btn-adm-batch-clear-inv" type="button">清现货库存</button>
        <button class="btn sm primary" id="btn-adm-batch-revive" type="button">全复活</button>
      </div>
      ${this.adminAgentsLoading
        ? '<div class="muted" style="padding:10px">正在读取模拟账户列表...</div>'
        : `<div class="table-wrap"><table>
            <tr><th>账户 / 角色 / 市场</th><th>状态</th><th>资金 / 权益</th><th>可种植 / 地块</th><th>库存 / 持仓</th><th>操作</th></tr>
            ${items.length ? items.map(a => `
              <tr>
                <td><b>${esc(a.name)}</b><br/><small class="muted">${esc(a.typeLabel)} · ${esc(a.homeMarket)} · ${esc(a.agentId)}</small></td>
                <td>${a.status === 'ACTIVE' ? '<span class="badge green">活跃</span>' : '<span class="badge red">破产</span>'}</td>
                <td class="mono">${fmtMoney(a.cash)}<br/><small class="muted">权益 ${fmtMoney(a.equity)}</small></td>
                <td>${a.canPlant ? `<span class="green">✅ 可种</span> (${a.plantedPlots}/${a.farmPlots})` : `<span class="muted">⛔ 不可种</span> (${a.farmPlots})`}</td>
                <td class="mono">${a.invCount}种 / ${a.invQtyTotal}<br/><small class="muted">期仓 ${a.futPosCount}</small></td>
                <td><button class="btn sm accent" data-adm-edit="${esc(a.agentId)}" type="button">编辑</button></td>
              </tr>
            `).join('') : '<tr><td colspan="6" class="muted">暂无匹配账户，点击「查询」加载</td></tr>'}
          </table></div>
          <div class="row-between" style="margin-top:6px">
            <span class="muted" style="font-size:11px">共 ${this.adminAgentsData.total || 0} 个账户 · 第 ${this.adminPage + 1}/${totalPages} 页</span>
            <div class="row">
              <button class="btn sm" id="btn-adm-prev" ${this.adminPage <= 0 ? 'disabled' : ''} type="button">上一页</button>
              <button class="btn sm" id="btn-adm-next" ${this.adminPage + 1 >= totalPages ? 'disabled' : ''} type="button">下一页</button>
            </div>
          </div>`}
    `;
  }

  private _bindAdminBackendEvents(_st: Record<string, any>): void {
    document.getElementById('btn-admin-lock')?.addEventListener('click', () => {
      this.adminUnlocked = false;
      this.adminPass = '';
      this.render();
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-adm-tab]').forEach(b => b.onclick = () => {
      this.adminSubTab = b.dataset.admTab as any;
      this.render();
      if (this.adminSubTab === 'agents') this._loadAdminAgents();
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-adm]').forEach(b => b.onclick = () => {
      this.net.action('admin', { password: this.adminPass, op: b.dataset.adm }).catch(() => {});
    });

    document.getElementById('btn-adm-save-player')?.addEventListener('click', () => {
      const cash = Number((document.getElementById('inp-adm-p-cash') as HTMLInputElement)?.value);
      const unlockedPlots = Number((document.getElementById('inp-adm-p-plots') as HTMLInputElement)?.value);
      const playerCanPlant = (document.getElementById('sel-adm-p-plant') as HTMLSelectElement)?.value === '1';
      this.net.action('admin', {
        password: this.adminPass,
        op: 'update_player',
        patch: { cash, unlockedPlots, playerCanPlant }
      }).catch(() => {});
    });
    document.getElementById('btn-adm-set-p-inv')?.addEventListener('click', () => {
      const pid = (document.getElementById('sel-adm-p-prod') as HTMLSelectElement)?.value;
      const qty = Math.max(0, Math.floor(Number((document.getElementById('inp-adm-p-qty') as HTMLInputElement)?.value || 0)));
      if (!pid) return;
      this.net.action('admin', {
        password: this.adminPass,
        op: 'update_player',
        patch: { inventorySet: { [pid]: qty } }
      }).catch(() => {});
    });
    document.getElementById('btn-adm-reset-all-500')?.addEventListener('click', async () => {
      if (!confirm('确认重置全服？所有真实玩家和所有模拟玩家/做市商资金都将重置为 ¥500，旧存档将被清空！')) return;
      try {
        const res = await fetch('/api/admin/reset-all', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: this.adminPass, extraFarmIds: [this.net.farmId] })
        });
        const data = await res.json() as any;
        if (!res.ok || !data.ok) {
          alert(data.error || '全服重置失败');
          return;
        }
        alert(`全服重置完成：已重置 ${data.resetCount} 个农场空间，所有账户初始资金已设为 ¥500。即将刷新页面。`);
        location.reload();
      } catch (e: any) {
        alert(e?.message || '网络请求失败');
      }
    });

    document.getElementById('btn-adm-save-probs')?.addEventListener('click', () => {
      const pct = (id: string) => Math.max(0, Math.min(100, Number((document.getElementById(id) as HTMLInputElement)?.value || 0))) / 100;
      this.net.action('admin', {
        password: this.adminPass,
        op: 'update_sim_config',
        config: {
          seedDropProb0: pct('inp-prob-s0'),
          seedDropProb1: pct('inp-prob-s1'),
          seedDropProb2: pct('inp-prob-s2'),
          cropDeathBaseProb: pct('inp-prob-dbase'),
          cropDeathStressBonus: pct('inp-prob-dstress'),
          cropDeathMaxProb: pct('inp-prob-dmax')
        }
      }).catch(() => {});
    });

    this.bodyEl.querySelectorAll<HTMLElement>('[data-adm-mpreset]').forEach(b => b.onclick = async () => {
      const preset = b.dataset.admMpreset;
      if (preset === 'close_all' && !confirm('确认关闭全部商品市场交易？所有现货与期货挂单将被撤销！')) return;
      try {
        await this.net.action('admin', { password: this.adminPass, op: 'update_closed_products', preset });
        this.render();
      } catch {}
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-adm-mcat]').forEach(b => b.onclick = () => {
      this.adminMarketCat = b.dataset.admMcat as any;
      this.render();
    });
    document.getElementById('btn-adm-mfilter')?.addEventListener('click', () => {
      this.adminMarketSearch = (document.getElementById('inp-adm-msearch') as HTMLInputElement)?.value || '';
      this.render();
    });
    document.getElementById('inp-adm-msearch')?.addEventListener('keydown', e => {
      if ((e as KeyboardEvent).key === 'Enter') {
        this.adminMarketSearch = (document.getElementById('inp-adm-msearch') as HTMLInputElement)?.value || '';
        this.render();
      }
    });
    this.bodyEl.querySelectorAll<HTMLElement>('[data-adm-mtoggle]').forEach(b => b.onclick = async () => {
      const productId = b.dataset.admMtoggle;
      const closed = b.dataset.admMclosed === '1';
      try {
        await this.net.action('admin', { password: this.adminPass, op: 'update_closed_products', productId, closed });
        this.render();
      } catch {}
    });

    document.getElementById('sel-adm-role')?.addEventListener('change', e => {
      this.adminRoleFilter = (e.target as HTMLSelectElement).value;
      this.adminPage = 0;
      this._loadAdminAgents();
    });
    document.getElementById('btn-adm-refresh-agents')?.addEventListener('click', () => {
      this.adminSearch = (document.getElementById('inp-adm-search') as HTMLInputElement)?.value || '';
      this.adminPage = 0;
      this._loadAdminAgents();
    });
    document.getElementById('inp-adm-search')?.addEventListener('keydown', e => {
      if ((e as KeyboardEvent).key === 'Enter') {
        this.adminSearch = (document.getElementById('inp-adm-search') as HTMLInputElement)?.value || '';
        this.adminPage = 0;
        this._loadAdminAgents();
      }
    });
    document.getElementById('btn-adm-prev')?.addEventListener('click', () => {
      if (this.adminPage > 0) { this.adminPage--; this._loadAdminAgents(); }
    });
    document.getElementById('btn-adm-next')?.addEventListener('click', () => {
      this.adminPage++;
      this._loadAdminAgents();
    });

    const batchApply = async (patch: Record<string, any>) => {
      try {
        await this.net.action('admin', {
          password: this.adminPass,
          op: 'batch_update_agents',
          role: this.adminRoleFilter,
          patch
        });
        this._loadAdminAgents();
      } catch {}
    };
    document.getElementById('btn-adm-batch-cash')?.addEventListener('click', () => {
      const raw = (document.getElementById('inp-adm-batch-cash') as HTMLInputElement)?.value ?? '';
      if (raw.trim() === '' || !Number.isFinite(Number(raw)) || Number(raw) < 0) return;
      batchApply({ cash: Number(raw) });
    });
    document.getElementById('btn-adm-batch-plant-on')?.addEventListener('click', () => batchApply({ canPlant: true }));
    document.getElementById('btn-adm-batch-plant-off')?.addEventListener('click', () => batchApply({ canPlant: false }));
    document.getElementById('btn-adm-batch-clear-plots')?.addEventListener('click', () => {
      if (confirm('确认清空当前筛选角色的所有在田作物？')) batchApply({ clearPlots: true });
    });
    document.getElementById('btn-adm-batch-clear-inv')?.addEventListener('click', () => {
      if (confirm('确认清空当前筛选角色的所有现货库存并撤回卖单？')) batchApply({ clearInventory: true });
    });
    document.getElementById('btn-adm-batch-revive')?.addEventListener('click', () => batchApply({ status: 'ACTIVE' }));

    this.bodyEl.querySelectorAll<HTMLElement>('[data-adm-edit]').forEach(b => b.onclick = async () => {
      try {
        const detail = await this.net.query('admin_get_agent', { password: this.adminPass, agentId: b.dataset.admEdit });
        if (detail) this._openAdminAgentModal(detail);
      } catch {}
    });
  }

  private async _loadAdminAgents(): Promise<void> {
    if (!this.adminUnlocked || this.adminSubTab !== 'agents') return;
    this.adminAgentsLoading = true;
    this.render();
    try {
      const data = await this.net.query('admin_list_agents', {
        password: this.adminPass,
        role: this.adminRoleFilter,
        search: this.adminSearch,
        page: this.adminPage,
        pageSize: 15
      });
      this.adminAgentsData = data || { total: 0, items: [] };
    } catch {}
    this.adminAgentsLoading = false;
    if (this.isOpen && this.activeTab === 'tab-finance' && this.adminSubTab === 'agents') this.render();
  }

  private _openAdminAgentModal(a: Record<string, any>): void {
    const allProds = getAllMarketProductIds();
    const invEntries = Object.entries(a.inventory || {}).sort((x, y) => Number(y[1]) - Number(x[1]));
    const lev = Array.isArray(a.leverageRange) ? a.leverageRange : [0.1, 0.2];
    const cropsStr = Array.isArray(a.specialtyCrops) ? a.specialtyCrops.join(',') : '';

    this._showModal(`
      <div class="row-between">
        <h3>编辑模拟账户 · ${esc(a.name)} <small class="muted">(${esc(a.typeLabel)} / ${esc(a.agentId)})</small></h3>
        <button class="btn sm" data-close-modal type="button">关闭</button>
      </div>
      <div class="admin-grid">
        <label class="admin-field"><span>账户名称</span><input id="adm-ed-name" value="${esc(a.name)}"/></label>
        <label class="admin-field"><span>状态</span>
          <select id="adm-ed-status">
            <option value="ACTIVE" ${a.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE (活跃)</option>
            <option value="BANKRUPT" ${a.status === 'BANKRUPT' ? 'selected' : ''}>BANKRUPT (破产)</option>
          </select>
        </label>
        <label class="admin-field"><span>所在市场</span>
          <select id="adm-ed-market">
            ${['local', 'city', 'port', 'factory'].map(m => `<option value="${m}" ${a.homeMarket === m ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </label>
        <label class="admin-field"><span>可用资金 (¥)</span><input id="adm-ed-cash" type="number" min="0" step="any" value="${a.cash}"/></label>
        <label class="admin-field"><span>初始本金基准 (¥)</span><input id="adm-ed-initcap" type="number" min="0" step="any" value="${a.initialCapital}"/></label>
        <label class="admin-field"><span>贷款余额 (¥)</span><input id="adm-ed-loan" type="number" min="0" step="any" value="${a.loanBalance || 0}"/></label>
        <label class="admin-field"><span>是否允许种植</span>
          <select id="adm-ed-canplant">
            <option value="1" ${a.canPlant ? 'selected' : ''}>允许种植</option>
            <option value="0" ${!a.canPlant ? 'selected' : ''}>禁止种植</option>
          </select>
        </label>
        <label class="admin-field"><span>地块数量 (0~500)</span><input id="adm-ed-plots" type="number" min="0" max="500" value="${a.farmPlots || 0}"/></label>
        <label class="admin-field"><span>主种作物 (逗号分隔ID)</span><input id="adm-ed-crops" value="${esc(cropsStr)}" placeholder="wheat,corn"/></label>
        <label class="admin-field"><span>风险偏好 (0.01~1)</span><input id="adm-ed-risk" type="number" min="0.01" max="1" step="0.01" value="${a.riskAppetite ?? 0.3}"/></label>
        <label class="admin-field"><span>杠杆保证金下限/上限</span>
          <div class="row">
            <input id="adm-ed-lev0" type="number" min="0.02" max="0.9" step="0.01" value="${lev[0]}"/>
            <input id="adm-ed-lev1" type="number" min="0.02" max="0.95" step="0.01" value="${lev[1]}"/>
          </div>
        </label>
        <label class="admin-field"><span>决策延迟 (ms) / 策略流派</span>
          <div class="row">
            <input id="adm-ed-react" type="number" min="50" max="10000" value="${a.reactionMs ?? 400}"/>
            <select id="adm-ed-sub">
              ${['fundamental', 'trend', 'mean_reversion', 'noise'].map(s => `<option value="${s}" ${a.specSubtype === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        </label>
      </div>
      <div style="margin-top:10px">
        <div class="row-between">
          <strong>现货库存（设为 0 删除该商品）</strong>
          <div class="row">
            <select id="adm-ed-add-prod" style="max-width:155px">${allProds.map(pid => `<option value="${pid}">${esc(getProductName(pid))} (${pid})</option>`).join('')}</select>
            <input id="adm-ed-add-qty" type="number" min="0" value="50" style="width:70px"/>
            <button class="btn sm primary" id="btn-adm-ed-add-inv" type="button">加入修改</button>
          </div>
        </div>
        <div class="admin-inv-list" id="adm-ed-inv-list">
          ${invEntries.map(([pid, q]) => `<label class="admin-inv-item"><span>${esc(getProductName(pid))} <small class="muted">${esc(pid)}</small></span><input type="number" min="0" data-adm-inv="${esc(pid)}" value="${q}"/></label>`).join('') || '<span class="muted">当前无库存</span>'}
        </div>
      </div>
      <div class="row-between" style="margin-top:10px">
        <div class="row">
          <label class="muted" style="font-size:11px"><input type="checkbox" id="adm-ed-clear-plots"/> 清空在田作物</label>
          <label class="muted" style="font-size:11px"><input type="checkbox" id="adm-ed-clear-fut"/> 清空期货持仓</label>
        </div>
        <button class="btn accent" id="btn-adm-ed-save" type="button">保存全部修改</button>
      </div>
    `, false, 'admin-modal-wide');

    document.getElementById('btn-adm-ed-add-inv')?.addEventListener('click', () => {
      const pid = (document.getElementById('adm-ed-add-prod') as HTMLSelectElement)?.value;
      const qty = Math.max(0, Math.floor(Number((document.getElementById('adm-ed-add-qty') as HTMLInputElement)?.value || 0)));
      const listEl = document.getElementById('adm-ed-inv-list');
      if (!pid || !listEl) return;
      const existing = listEl.querySelector(`[data-adm-inv="${pid}"]`) as HTMLInputElement | null;
      if (existing) {
        existing.value = String(qty);
      } else {
        if (listEl.querySelector('.muted') && !listEl.querySelector('label')) listEl.innerHTML = '';
        const lbl = document.createElement('label');
        lbl.className = 'admin-inv-item';
        lbl.innerHTML = `<span>${esc(getProductName(pid))} <small class="muted">${esc(pid)}</small></span><input type="number" min="0" data-adm-inv="${esc(pid)}" value="${qty}"/>`;
        listEl.prepend(lbl);
      }
    });

    document.getElementById('btn-adm-ed-save')?.addEventListener('click', async () => {
      const inventorySet: Record<string, number> = {};
      document.querySelectorAll<HTMLInputElement>('[data-adm-inv]').forEach(inp => {
        const pid = inp.dataset.admInv!;
        const q = Math.floor(Number(inp.value));
        if (Number.isFinite(q) && q >= 0) inventorySet[pid] = q;
      });
      const cropsRaw = (document.getElementById('adm-ed-crops') as HTMLInputElement)?.value || '';
      const patch: Record<string, any> = {
        name: (document.getElementById('adm-ed-name') as HTMLInputElement)?.value,
        status: (document.getElementById('adm-ed-status') as HTMLSelectElement)?.value,
        homeMarket: (document.getElementById('adm-ed-market') as HTMLSelectElement)?.value,
        cash: Number((document.getElementById('adm-ed-cash') as HTMLInputElement)?.value),
        initialCapital: Number((document.getElementById('adm-ed-initcap') as HTMLInputElement)?.value),
        loanBalance: Number((document.getElementById('adm-ed-loan') as HTMLInputElement)?.value),
        canPlant: (document.getElementById('adm-ed-canplant') as HTMLSelectElement)?.value === '1',
        farmPlots: Number((document.getElementById('adm-ed-plots') as HTMLInputElement)?.value),
        specialtyCrops: cropsRaw.split(',').map(s => s.trim()).filter(Boolean),
        riskAppetite: Number((document.getElementById('adm-ed-risk') as HTMLInputElement)?.value),
        leverageRange: [
          Number((document.getElementById('adm-ed-lev0') as HTMLInputElement)?.value),
          Number((document.getElementById('adm-ed-lev1') as HTMLInputElement)?.value)
        ],
        reactionMs: Number((document.getElementById('adm-ed-react') as HTMLInputElement)?.value),
        specSubtype: (document.getElementById('adm-ed-sub') as HTMLSelectElement)?.value,
        clearPlots: !!(document.getElementById('adm-ed-clear-plots') as HTMLInputElement)?.checked,
        clearFutPositions: !!(document.getElementById('adm-ed-clear-fut') as HTMLInputElement)?.checked,
        inventorySet
      };
      try {
        await this.net.action('admin', {
          password: this.adminPass,
          op: 'update_agent',
          agentId: a.agentId,
          patch
        });
        this.closeModal();
        this._loadAdminAgents();
      } catch {}
    });
  }

  // ==================== MODALS ====================
  closeModal(): void {
    this.modalRoot.classList.add('hidden');
    this.modalRoot.innerHTML = '';
    this.modelInspector.dispose();
    if (this._modalOpen) {
      this._modalOpen = false;
      this.onModalChange?.(false);
    }
  }

  private _showModal(html: string, narrow = false, extraClass = ''): void {
    this.modalRoot.innerHTML = `<div class="modal-box ${narrow ? 'narrow' : ''} ${extraClass}">${html}</div>`;
    this.modalRoot.classList.remove('hidden');
    this.modalRoot.querySelector('[data-close-modal]')?.addEventListener('click', () => this.closeModal());
    if (!this._modalOpen) {
      this._modalOpen = true;
      this.onModalChange?.(true);
    }
  }

  openModelInspector(itemId: string): void {
    const url = modelLoader.resolveItemUrl(itemId);
    if (!url) return;
    const name = getProductName(itemId);
    this._showModal(`
      <div class="inspector-layout">
        <canvas id="modal-3d-canvas" class="model-preview-canvas"></canvas>
        <div class="inspector-meta">
          <div class="row-between">
            <strong>🔍 3D GLB 模型检视</strong>
            <button class="btn sm" data-close-modal>关闭</button>
          </div>
          <div style="font-size:15px;font-weight:700">${getProductIcon(itemId)} ${esc(name)}</div>
          <div class="card-sub">拖拽旋转 360° 检视材质与网格</div>
          <div class="card-sub">文件：<code>${esc(url)}</code></div>
        </div>
      </div>
    `, true, 'inspector-box');
    const canvas = document.getElementById('modal-3d-canvas') as HTMLCanvasElement;
    this.modelInspector.showOnCanvas(canvas, url);
  }

  openPlotModal(plotId: number): void {
    const st = this.getState();
    const p: PlotState | undefined = st?.plots?.[plotId];
    if (!p) return;
    const crop = p.crop ? CROPS_CONFIG[p.crop.cropId] : null;
    this._showModal(`
      <div class="row-between" style="margin-bottom:8px">
        <strong>地块 #${plotId + 1} ${p.unlocked ? (crop ? `· ${crop.icon} ${crop.name}` : '· 空置良田') : '· 未解锁'}</strong>
        <button class="btn sm" data-close-modal>关闭</button>
      </div>
      ${!p.unlocked
        ? `<div class="muted" style="margin-bottom:10px">请在「扩建 → 农田扩建」解锁更多良田。</div><button class="btn primary" id="pm-expand">打开扩建</button>`
        : `<div class="kpi-row">
            <div class="kpi-card"><small>土壤水分</small><strong>${p.soilWater}%</strong></div>
            <div class="kpi-card"><small>土壤肥力</small><strong>${p.soilFertility}%</strong></div>
            <div class="kpi-card"><small>杂草 / 虫害</small><strong>${p.weeds} / ${p.pests}</strong></div>
            <div class="kpi-card"><small>生长 / 护理分</small><strong>${p.crop ? `${Math.round(p.crop.growth)}% / ${p.crop.careScore}` : '空地'}</strong></div>
          </div>
          <div class="row">
            ${!p.crop ? `<button class="btn primary" id="pm-plant">🌱 选择播种</button>` : ''}
            ${p.crop?.stage === 'mature' ? `<button class="btn accent" id="pm-harvest">🧺 立即收获</button>` : ''}
            <button class="btn" id="pm-water">💧 灌溉 (+40%)</button>
            <button class="btn" id="pm-fert">🧪 追肥 (+35)</button>
            <button class="btn" id="pm-weed">🌿 除草</button>
            <button class="btn" id="pm-pest">🧴 除虫</button>
            ${crop ? `<button class="btn" id="pm-3d">🔍 3D查看</button>` : ''}
          </div>`
      }
    `);
    document.getElementById('pm-expand')?.addEventListener('click', () => { this.closeModal(); this.expansionSubTab = 'land'; this.open('tab-expansion'); });
    document.getElementById('pm-plant')?.addEventListener('click', () => this.openSeedPicker('plot', plotId));
    document.getElementById('pm-harvest')?.addEventListener('click', () => { this.net.action('harvest', { plotId }); this.closeModal(); });
    document.getElementById('pm-water')?.addEventListener('click', () => { this.net.action('water', { plotId }); this.closeModal(); });
    document.getElementById('pm-fert')?.addEventListener('click', () => { this.net.action('fertilize', { plotId }); this.closeModal(); });
    document.getElementById('pm-weed')?.addEventListener('click', () => { this.net.action('weed', { plotId }); this.closeModal(); });
    document.getElementById('pm-pest')?.addEventListener('click', () => { this.net.action('pest', { plotId }); this.closeModal(); });
    document.getElementById('pm-3d')?.addEventListener('click', () => crop && this.openModelInspector(crop.id));
  }

  openSeedPicker(mode: 'plot' | 'batch' | 'hotbar', target = 0): void {
    const st = this.getState();
    const season = st ? SEASONS[st.time.seasonIndex] : '春';
    this._showModal(`
      <div class="row-between" style="margin-bottom:8px">
        <strong>🌱 ${mode === 'batch' ? '当前分区批量播种' : mode === 'hotbar' ? `分配快捷栏 #${target + 1}` : `地块 #${target + 1} 选择种子`}</strong>
        <button class="btn sm" data-close-modal>关闭</button>
      </div>
      <div class="card-grid">${Object.values(CROPS_CONFIG).map(c => {
        const cnt = (st?.warehouse?.items || []).filter((x: WarehouseItem) => x.cropId === `seed_${c.id}`).reduce((s: number, x: WarehouseItem) => s + x.quantity, 0);
        const inSeason = c.suitableSeasons.includes(season as any);
        return `<div class="card"><div class="card-title"><span>${c.icon} ${c.name}</span><span class="${cnt > 0 ? 'green' : 'muted'}">×${cnt}</span></div><div class="card-sub">${inSeason ? '✅ 当季适宜' : '⚠️ 反季节'} · 周期${Math.round(100 / c.baseGrowthRate)}天</div><button class="btn sm primary" data-pick-seed="${c.id}">选择</button></div>`;
      }).join('')}</div>
    `);
    this.modalRoot.querySelectorAll<HTMLElement>('[data-pick-seed]').forEach(b => b.onclick = () => {
      const cid = b.dataset.pickSeed!;
      if (mode === 'plot') this.net.action('plant', { plotId: target, cropId: cid });
      else if (mode === 'batch') this.net.action('batch_plant', { page: this.getZone(), cropId: cid });
      else this.onHotbarAssign?.(target, cid);
      this.closeModal();
    });
  }

  openWorkerConfigModal(workerKey: string): void {
    const st = this.getState();
    const cfg = st?.workerUpgrades?.[workerKey] || {};
    const isPlanter = workerKey.startsWith('planter');
    this._showModal(`
      <div class="row-between" style="margin-bottom:8px"><strong>⚙️ 配置工人：${esc(workerKey)}</strong><button class="btn sm" data-close-modal>关闭</button></div>
      <div style="display:flex;flex-direction:column;gap:10px">
        ${isPlanter ? `<label class="row-between"><span>负责作物</span><select id="wc-crop">${Object.values(CROPS_CONFIG).map(c => `<option value="${c.id}" ${cfg.assignedCrop === c.id ? 'selected' : ''}>${c.icon} ${c.name}</option>`).join('')}</select></label>` : ''}
        <label class="row-between"><span>负责行区 (48格/页)</span><select id="wc-rows">
          <option value="all" ${cfg.assignedRows === 'all' ? 'selected' : ''}>全部行 (1-12)</option>
          <option value="row_1_3" ${cfg.assignedRows === 'row_1_3' ? 'selected' : ''}>1-3 行</option>
          <option value="row_4_6" ${cfg.assignedRows === 'row_4_6' ? 'selected' : ''}>4-6 行</option>
          <option value="row_7_9" ${cfg.assignedRows === 'row_7_9' ? 'selected' : ''}>7-9 行</option>
          <option value="row_10_12" ${cfg.assignedRows === 'row_10_12' ? 'selected' : ''}>10-12 行</option>
        </select></label>
        <button class="btn primary" id="wc-save">保存配置</button>
      </div>
    `, true);
    document.getElementById('wc-save')!.onclick = () => {
      const assignedCrop = isPlanter ? (document.getElementById('wc-crop') as HTMLSelectElement).value : undefined;
      const assignedRows = (document.getElementById('wc-rows') as HTMLSelectElement).value;
      this.net.action('config_worker', { workerKey, assignedCrop, assignedRows }).catch(() => {});
      this.closeModal();
    };
  }

  openPendingContractsModal(): void {
    const st = this.getState();
    const list = st?.futures?.positions || [];
    this._showModal(`
      <div class="row-between" style="margin-bottom:8px"><strong>📑 待交割期货持仓 (${list.length})</strong><button class="btn sm" data-close-modal>关闭</button></div>
      ${list.length ? `<div class="table-wrap"><table><tr><th>品种</th><th>方向</th><th>数量</th><th>开仓价</th><th>强平价</th><th>交割倒计时</th></tr>${list.map((p: any) => `<tr><td>${getProductName(p.productId)}</td><td>${p.side === 'long' ? '多' : '空'}</td><td>${p.contracts}kg</td><td>¥${p.entryPrice.toFixed(2)}</td><td>¥${p.liqPrice.toFixed(2)}</td><td>${p.deliveryDay - (st?.time?.totalDaysPassed ?? 1)} 天</td></tr>`).join('')}</table></div>` : '<div class="muted">当前无待交割持仓</div>'}
    `);
  }

  async openNewsModal(): Promise<void> {
    this._showModal('<div class="muted">加载全部日报与日志...</div>');
    const data = await this.net.query('logs_news').catch(() => ({ logs: [], news: [] }));
    this._showModal(`
      <div class="row-between" style="margin-bottom:8px"><strong>📰 市场快讯与经营日志</strong><button class="btn sm" data-close-modal>关闭</button></div>
      <div class="trade-layout" style="grid-template-columns:1fr 1fr">
        <div class="panel" style="max-height:55vh;overflow-y:auto"><strong>市场快讯 (${data.news.length})</strong>${data.news.map((n: any) => `<div style="margin-top:6px"><small class="muted">[${esc(n.time)}]</small> <b class="gold">${esc(n.title)}</b><div class="card-sub">${esc(n.text)}</div></div>`).join('')}</div>
        <div class="panel" style="max-height:55vh;overflow-y:auto"><strong>经营日志 (${data.logs.length})</strong>${data.logs.map((l: any) => `<div style="margin-top:4px;font-size:11px"><span class="muted">[${esc(l.time)}]</span> ${esc(l.text)}</div>`).join('')}</div>
      </div>
    `);
  }

  async openEcologyModal(): Promise<void> {
    const load = async () => {
      const data = await this.net.query('ecology', { filter: this.ecoFilter, search: this.ecoSearch, sort: this.ecoSort, page: this.ecoPage, pageSize: 24 });
      const totalPages = Math.max(1, Math.ceil(data.total / 24));
      this._showModal(`
        <div class="row-between" style="margin-bottom:8px"><strong>👥 ${data.summary.active + data.summary.bankrupt} 位实时市场生态（12 类真实金融角色 · 按需查询）</strong><button class="btn sm" data-close-modal>关闭</button></div>
        <div class="kpi-row">
          <div class="kpi-card"><small>活跃交易者</small><strong class="green">${data.summary.active}</strong></div>
          <div class="kpi-card"><small>破产淘汰</small><strong class="red">${data.summary.bankrupt}</strong></div>
          <div class="kpi-card"><small>累计爆仓</small><strong class="gold">${data.summary.liquidations}</strong></div>
          <div class="kpi-card"><small>累计交割</small><strong>${data.summary.deliveries}</strong></div>
          <div class="kpi-card"><small>生态总现金</small><strong>${fmtMoney(data.summary.totalCash)}</strong></div>
        </div>
        <div class="row" style="margin-bottom:8px">
          <input id="eco-search" placeholder="搜索姓名/角色/区域..." value="${esc(this.ecoSearch)}"/>
          <select id="eco-sort">
            <option value="equity" ${this.ecoSort === 'equity' ? 'selected' : ''}>净资产</option>
            <option value="pnl" ${this.ecoSort === 'pnl' ? 'selected' : ''}>盈亏</option>
            <option value="liq" ${this.ecoSort === 'liq' ? 'selected' : ''}>爆仓次数</option>
            <option value="delivery" ${this.ecoSort === 'delivery' ? 'selected' : ''}>交割次数</option>
          </select>
          ${(['all', 'arbitrageur', 'farmer', 'merchant', 'processor', 'market_maker', 'hft', 'cta', 'hedge_fund', 'bank_desk', 'pension', 'fund', 'retail', 'bankrupt'] as const).map(f => `<button class="btn sm ${this.ecoFilter === f ? 'active' : ''}" data-eco-f="${f}">${({ all: '全部', arbitrageur: '⚖️套利(40)', farmer: '农户', merchant: '粮商', processor: '加工厂', market_maker: '做市商', hft: '高频量化', cta: 'CTA趋势', hedge_fund: '宏观对冲', bank_desk: '投行柜台', pension: '养老指数', fund: '期货基金', retail: '散户', bankrupt: '破产' } as Record<string, string>)[f]}</button>`).join('')}
        </div>
        <div class="table-wrap"><table><tr><th>名称</th><th>角色</th><th>市场</th><th>现金</th><th>净权益</th><th>盈亏</th><th>爆仓/交割</th><th>动态</th></tr>
          ${data.items.map((a: any) => `<tr><td>${esc(a.name)}</td><td>${esc(a.typeLabel || a.type)}</td><td>${a.homeMarket}</td><td>${fmtMoney(a.cash)}</td><td>${fmtMoney(a.equity)}</td><td class="${a.pnl >= 0 ? 'red' : 'green'}">${fmtMoney(a.pnl)}</td><td>${a.liquidationCount}/${a.deliveryCount}</td><td class="muted">${esc(a.lastAction)}</td></tr>`).join('')}
        </table></div>
        <div class="row-between" style="margin-top:8px"><span class="muted">共 ${data.total} 位 · 第 ${this.ecoPage + 1}/${totalPages} 页</span><div class="row"><button class="btn sm" id="eco-prev">上一页</button><button class="btn sm" id="eco-next">下一页</button></div></div>
      `);
      document.getElementById('eco-search')!.addEventListener('change', e => { this.ecoSearch = (e.target as HTMLInputElement).value; this.ecoPage = 0; load(); });
      document.getElementById('eco-sort')!.addEventListener('change', e => { this.ecoSort = (e.target as HTMLSelectElement).value; load(); });
      this.modalRoot.querySelectorAll<HTMLElement>('[data-eco-f]').forEach(b => b.onclick = () => { this.ecoFilter = b.dataset.ecoF!; this.ecoPage = 0; load(); });
      document.getElementById('eco-prev')!.onclick = () => { if (this.ecoPage > 0) { this.ecoPage--; load(); } };
      document.getElementById('eco-next')!.onclick = () => { if (this.ecoPage < totalPages - 1) { this.ecoPage++; load(); } };
    };
    load();
  }
}
