import { CROPS_CONFIG, SEASONS, getProductIcon, getProductName } from '../shared/config.js';
import type { PlotState, SyncTelemetry, ToastNotice, WorkerRuntimeState } from '../shared/protocol.js';
import { soundEngine } from './audio.js';
import { CloudNetClient } from './net-client.js';
import { TerminalUI } from './ui-terminal.js';
import { FarmWorld3D, type RayTarget } from './world-3d.js';

interface HotbarSlot {
  key: number;
  kind: 'hand' | 'tool' | 'seed';
  itemId: string;
  label: string;
  icon: string;
}

class GameApp {
  private state: Record<string, any> | null = null;
  private workers: WorkerRuntimeState[] = [];
  private zone = 0;
  private selectedSlot = 0;
  private hotbar: HotbarSlot[] = [
    { key: 1, kind: 'hand', itemId: 'apple', label: '智能采收', icon: '🧺' },
    { key: 2, kind: 'tool', itemId: 'water_bucket', label: '灌溉水剂', icon: '🪣' },
    { key: 3, kind: 'tool', itemId: 'fertilizer_pack', label: '复合肥', icon: '🧪' },
    { key: 4, kind: 'tool', itemId: 'weed_tool', label: '除草剂', icon: '🌿' },
    { key: 5, kind: 'tool', itemId: 'pest_spray', label: '植保液', icon: '🧴' },
    { key: 6, kind: 'seed', itemId: 'seed_wheat', label: '小麦种', icon: '🌾' },
    { key: 7, kind: 'seed', itemId: 'seed_corn', label: '玉米种', icon: '🌽' },
    { key: 8, kind: 'seed', itemId: 'seed_tomato', label: '番茄种', icon: '🍅' },
    { key: 9, kind: 'seed', itemId: 'seed_strawberry', label: '草莓种', icon: '🍓' }
  ];

  private world: FarmWorld3D;
  private net: CloudNetClient;
  private ui: TerminalUI;
  private connStatus = 'connecting';
  private lastTelemetry: SyncTelemetry | null = null;

  constructor() {
    const canvas = document.getElementById('game-3d-canvas') as HTMLCanvasElement;
    this.world = new FarmWorld3D(canvas);
    this.world.controller.onMoveStep = sprint => soundEngine.playFootstep(sprint);
    this.world.onTargetChange = t => this._updateReticlePrompt(t);

    this.net = new CloudNetClient({
      onConnectionChange: st => {
        this.connStatus = st;
        this._renderSyncBadge();
      },
      onSnapshot: (state, workers, eco, sub, tel) => {
        this.state = state;
        this.workers = workers;
        this.ui.ecoSummary = eco;
        this.lastTelemetry = tel;
        if (sub?.spotBook) this.ui.spotBook = sub.spotBook;
        if (sub?.spotKlines) this.ui.spotKlines = sub.spotKlines;
        if (sub?.futBook) this.ui.futBook = sub.futBook;
        if (sub?.futKlines) this.ui.futKlines = sub.futKlines;
        if (sub?.spotArb) this.ui.spotArb = sub.spotArb;
        this.world.syncState(this.state, this.workers);
        this._renderHud();
        this._renderHotbar();
        this.ui.render();
      },
      onDelta: (patches, plotPatches, workerPatches, ticker, sub, notices, eco, tel) => {
        if (!this.state) return;
        this.lastTelemetry = tel;
        Object.assign(this.state, patches);
        if (patches.futures && this.state.futures) {
          this.state.futures = { ...this.state.futures, ...patches.futures };
        }
        if (plotPatches?.length) {
          for (const p of plotPatches) this.state.plots[p.id] = p;
          this.world.patchPlots(plotPatches);
        }
        if (workerPatches?.length) {
          for (const w of workerPatches) {
            const idx = this.workers.findIndex(x => x.key === w.key);
            if (idx >= 0) this.workers[idx] = w; else this.workers.push(w);
          }
          this.world.syncWorkers(this.workers);
        }
        if (ticker) {
          this.ui.regionEvent = ticker.regionEvent;
          if (this.state.marketPrices && ticker.spotPrices) {
            for (const [mId, px] of Object.entries(ticker.spotPrices)) {
              if (!this.state.marketPrices[mId]) this.state.marketPrices[mId] = {};
              this.state.marketPrices[mId][this.ui.spotProductId] = px;
            }
          }
        }
        if (sub?.spotBook) this.ui.spotBook = sub.spotBook;
        if (sub?.spotKlines) this.ui.spotKlines = sub.spotKlines;
        if (sub?.futBook) this.ui.futBook = sub.futBook;
        if (sub?.futKlines) this.ui.futKlines = sub.futKlines;
        if (sub?.spotArb) this.ui.spotArb = sub.spotArb;
        if (eco) this.ui.ecoSummary = eco;
        if (notices?.length) notices.forEach(n => this._showToast(n));

        this.world.syncState(this.state);
        this._renderHud();
        this._renderHotbar();
        if (this.ui.isOpen) {
          const heavyChange = Object.keys(patches).some(k =>
            ['warehouse', 'orders', 'workshop', 'upgrades', 'workerUpgrades', 'finance', 'progression', 'spotLimitOrders', 'spotStopOrders', 'spotFills', 'futures'].includes(k)
          );
          if (heavyChange || (plotPatches?.length && this.ui.activeTab === 'tab-farm')) {
            this.ui.render();
          } else {
            this.ui.refreshLiveMarket();
          }
        }
      }
    });

    this.ui = new TerminalUI({
      net: this.net,
      getState: () => this.state,
      getZone: () => this.zone,
      setZone: z => this.setZone(z),
      onHotbarAssign: (slotIdx, cropId) => {
        const c = CROPS_CONFIG[cropId];
        if (!c) return;
        this.hotbar[slotIdx] = { key: slotIdx + 1, kind: 'seed', itemId: `seed_${cropId}`, label: c.name, icon: c.icon };
        this._selectSlot(slotIdx);
      },
      onOpenChange: open => {
        this.world.controller.enabled = !open;
        if (open) this.world.controller.unlock();
      }
    });

    this._bindGlobalControls();
    this._renderHotbar();
    this.world.initAssets().then(() => {
      this._selectSlot(1); // Start holding gleaming galvanized watering can GLB!
    });
    this.net.connect();
  }

  private _selectSlot(idx: number): void {
    this.selectedSlot = (idx + this.hotbar.length) % this.hotbar.length;
    const slot = this.hotbar[this.selectedSlot];
    this.world.setHeldItem(slot.kind === 'hand' ? null : slot.itemId);
    this._renderHotbar();
  }

  setZone(z: number): void {
    this.zone = Math.max(0, Math.min(20, z));
    this.world.setZone(this.zone);
    const start = this.zone * 48 + 1;
    document.getElementById('zone-label')!.textContent = `第 ${this.zone + 1} 分区 (地块 #${start}~#${Math.min(1000, start + 47)})`;
  }

  private _interactWithTarget(target: RayTarget | null): void {
    if (!target) return;
    if (target.kind === 'building') {
      soundEngine.playClick();
      if (target.buildingId === 'warehouse') this.ui.open('tab-warehouse');
      else if (target.buildingId === 'workshop') this.ui.open('tab-workshop');
      else if (target.buildingId === 'market') this.ui.open('tab-market');
      else if (target.buildingId === 'orders') this.ui.open('tab-orders');
      else if (target.buildingId === 'expansion') this.ui.open('tab-expansion');
      else if (target.buildingId === 'cabin') this.ui.open('tab-finance');
      return;
    }
    const plotId = target.plotId!;
    const p: PlotState | undefined = this.state?.plots?.[plotId];
    if (!p) return;
    if (!p.unlocked) {
      this.ui.expansionSubTab = 'land';
      this.ui.open('tab-expansion');
      return;
    }
    // Smart context interaction with held hotbar item!
    if (p.crop?.stage === 'mature') {
      this.world.triggerToolSwing('harvest', plotId);
      this.net.action('harvest', { plotId }).catch(() => {});
      return;
    }
    const slot = this.hotbar[this.selectedSlot];
    if (slot.kind === 'tool') {
      const opMap: Record<string, 'water' | 'fertilize' | 'weed' | 'pest'> = {
        water_bucket: 'water', fertilizer_pack: 'fertilize', weed_tool: 'weed', pest_spray: 'pest'
      };
      const op = opMap[slot.itemId];
      if (op) {
        this.world.triggerToolSwing(op, plotId);
        this.net.action(op, { plotId }).catch(() => {});
      }
    } else if (slot.kind === 'seed') {
      if (!p.crop) {
        this.world.triggerToolSwing('plant', plotId);
        this.net.action('plant', { plotId, cropId: slot.itemId.replace(/^seed_/, '') }).catch(() => {});
      } else {
        this.ui.openPlotModal(plotId);
      }
    } else {
      this.ui.openPlotModal(plotId);
    }
  }

  private _bindGlobalControls(): void {
    document.getElementById('btn-speed')!.onclick = () => this.net.action('speed_toggle').catch(() => {});
    document.getElementById('btn-next-day')!.onclick = () => this.net.action('next_day').catch(() => {});
    document.getElementById('btn-audio')!.onclick = e => {
      const on = soundEngine.toggleMute();
      (e.currentTarget as HTMLButtonElement).textContent = on ? '🔊' : '🔇';
    };
    document.getElementById('btn-eco')!.onclick = () => this.ui.openEcologyModal();
    document.getElementById('btn-contracts')!.onclick = () => this.ui.openPendingContractsModal();
    document.getElementById('btn-news')!.onclick = () => this.ui.openNewsModal();
    document.getElementById('btn-terminal')!.onclick = () => (this.ui.isOpen ? this.ui.close() : this.ui.open());
    document.getElementById('btn-overview')!.onclick = e => {
      const ov = this.world.controller.toggleOverview();
      (e.currentTarget as HTMLButtonElement).textContent = ov ? '🚶 第一人称' : '🦅 鸟瞰';
    };
    document.getElementById('btn-lock-fp')!.onclick = () => this.world.controller.requestLock();
    document.getElementById('btn-inspect-held')!.onclick = () => {
      const slot = this.hotbar[this.selectedSlot];
      this.ui.openModelInspector(slot.itemId);
    };
    document.getElementById('btn-zone-prev')!.onclick = () => this.setZone(this.zone - 1);
    document.getElementById('btn-zone-next')!.onclick = () => this.setZone(this.zone + 1);

    // Click in 3D canvas to interact when pointer is locked OR quick-click a plot in overview mode
    const canvas = document.getElementById('game-3d-canvas') as HTMLCanvasElement;
    let downX = 0, downY = 0;
    canvas.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; });
    canvas.addEventListener('pointerup', e => {
      if (this.ui.isOpen) return;
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (this.world.controller.isLocked) {
        if (e.button === 0) this._interactWithTarget(this.world.activeTarget);
        else if (e.button === 2 && this.world.activeTarget?.kind === 'plot') this.ui.openPlotModal(this.world.activeTarget.plotId!);
      } else if (moved < 6) {
        const picked = this.world.pickPlotByPointer(e.clientX, e.clientY);
        if (picked) {
          if (e.button === 2 && picked.kind === 'plot') this.ui.openPlotModal(picked.plotId!);
          else this._interactWithTarget(picked);
        }
      }
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    window.addEventListener('wheel', e => {
      if (this.ui.isOpen) return;
      this._selectSlot(this.selectedSlot + (e.deltaY > 0 ? 1 : -1));
    }, { passive: true });

    window.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        if (this.ui.isOpen) this.ui.close(); else this.ui.open();
      } else if (e.code === 'Escape' && this.ui.isOpen) {
        this.ui.close();
      } else if (e.code === 'KeyM' && !this.ui.isOpen) {
        const ov = this.world.controller.toggleOverview();
        document.getElementById('btn-overview')!.textContent = ov ? '🚶 第一人称' : '🦅 鸟瞰';
      } else if (e.code === 'KeyE' && !this.ui.isOpen) {
        this._interactWithTarget(this.world.activeTarget);
      } else if (e.code === 'KeyF' && !this.ui.isOpen && this.world.activeTarget?.kind === 'plot') {
        this.ui.openPlotModal(this.world.activeTarget.plotId!);
      } else if (e.code === 'KeyG' && !this.ui.isOpen && this.selectedSlot >= 5) {
        this.ui.openSeedPicker('hotbar', this.selectedSlot);
      } else if (e.code.startsWith('Digit') && !this.ui.isOpen) {
        const n = Number(e.code.replace('Digit', ''));
        if (n >= 1 && n <= 9) this._selectSlot(n - 1);
      }
    });
  }

  private _updateReticlePrompt(t: RayTarget | null): void {
    const el = document.getElementById('reticle-prompt')!;
    if (!t) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    document.getElementById('reticle-label')!.textContent = t.label;
    document.getElementById('reticle-hint')!.textContent = t.hint;
  }

  private _renderHotbar(): void {
    const hb = document.getElementById('hotbar')!;
    const items = this.state?.warehouse?.items || [];
    hb.innerHTML = this.hotbar.map((s, idx) => {
      const cnt = s.kind === 'hand' ? '' : items.filter((x: any) => x.cropId === s.itemId).reduce((a: number, x: any) => a + x.quantity, 0);
      return `<button class="hot-slot ${idx === this.selectedSlot ? 'selected' : ''}" data-slot="${idx}" title="${s.label}${s.kind === 'seed' ? ' ([G]更换种子)' : ''}">
        <span class="key">${s.key}</span>
        <span class="ico">${s.icon}</span>
        <span class="lbl">${s.label}</span>
        ${s.kind !== 'hand' ? `<span class="cnt">${cnt}</span>` : ''}
      </button>`;
    }).join('');
    hb.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(b => {
      b.onclick = () => this._selectSlot(Number(b.dataset.slot));
      b.ondblclick = () => {
        const idx = Number(b.dataset.slot);
        if (idx >= 5) this.ui.openSeedPicker('hotbar', idx);
      };
    });
  }

  private _renderHud(): void {
    const st = this.state;
    if (!st) return;
    const t = st.time;
    const pad = (x: number) => (x < 10 ? '0' + x : String(x));
    document.getElementById('hud-date')!.textContent = `第 ${t.year} 年 · ${SEASONS[t.seasonIndex]} · 第 ${t.day} 天`;
    document.getElementById('hud-clock')!.textContent = `${pad(t.hour)}:${pad(t.minute)}`;
    document.getElementById('hud-weather')!.textContent = `${st.weather.icon} ${st.weather.name}`;
    const spd = st.timeSpeedMultiplier ?? 1;
    document.getElementById('btn-speed')!.textContent = spd === 0 ? '⏸ 暂停' : `⏱ ${spd}x`;
    document.getElementById('hud-cash')!.textContent = `¥${Math.round(st.cash).toLocaleString()}`;
    document.getElementById('hud-networth')!.textContent = `¥${Math.round(st.netWorth ?? st.cash).toLocaleString()}`;
    document.getElementById('eco-badge')!.textContent = String(this.ui.ecoSummary.active);
    document.getElementById('contracts-badge')!.textContent = String((st.futures?.positions || []).length);
    document.getElementById('news-badge')!.textContent = String((st.news || []).length);
    this._renderSyncBadge();
  }

  private _renderSyncBadge(): void {
    const el = document.getElementById('hud-sync');
    if (!el) return;
    if (this.connStatus !== 'online') {
      el.textContent = this.connStatus === 'reconnecting' ? '☁️ 重连中...' : this.connStatus === 'offline' ? '☁️ REST回退' : '☁️ 连接中...';
      return;
    }
    const saved = this.lastTelemetry?.savedEstPct ?? 95;
    const bps = this.net.avgBytesPerSec;
    const rate = bps >= 1024 ? `${(bps / 1024).toFixed(1)}KB/s` : `${bps}B/s`;
    el.textContent = `☁️ Δ-Sync r${this.lastTelemetry?.rev ?? 1} · ${rate} · 省${saved}%`;
  }

  private _showToast(n: ToastNotice): void {
    if (n.sfx) soundEngine.play(n.sfx);
    if (n.plotId != null && (n.sfx === 'water' || n.sfx === 'weed' || n.sfx === 'pest' || n.sfx === 'plant' || n.sfx === 'harvest')) {
      this.world.triggerToolSwing(n.sfx, n.plotId);
    }
    const c = document.getElementById('toast-container')!;
    const el = document.createElement('div');
    el.className = `toast-item toast-${n.type}`;
    el.textContent = n.msg;
    c.appendChild(el);
    while (c.children.length > 4) c.removeChild(c.firstChild!);
    setTimeout(() => el.remove(), 3000);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  (window as any).__nymy3d = new GameApp();
});
