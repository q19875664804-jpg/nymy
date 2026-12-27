import { CROPS_CONFIG, SEASONS } from '../shared/config.js';
import type { PlotState, SyncTelemetry, ToastNotice, WorkerRuntimeState } from '../shared/protocol.js';
import { soundEngine } from './audio.js';
import { DeviceManager } from './device.js';
import { CloudNetClient } from './net-client.js';
import { TouchControls } from './touch-controls.js';
import { TerminalUI } from './ui-terminal.js';
import { FarmWorld3D, type RayTarget } from './world-3d.js';

interface HotbarSlot {
  key: number;
  kind: 'hand' | 'tool' | 'seed';
  itemId: string;
  label: string;
  icon: string;
}

interface AuthUser {
  username: string;
  farmId: string;
  createdAt?: number;
  expiresAt?: number;
  remember?: boolean;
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

  private device: DeviceManager;
  private world: FarmWorld3D;
  private net: CloudNetClient;
  private ui: TerminalUI;
  private touch: TouchControls;
  private connStatus = 'connecting';
  private lastTelemetry: SyncTelemetry | null = null;
  private portraitDismissed = false;
  private authOpen = true;
  private authMode: 'login' | 'register' = 'login';
  private authUser: AuthUser | null = null;
  private worldDirtyWhilePaused = false;
  private assetsInitialized = false;

  constructor() {
    this.device = new DeviceManager();
    const canvas = document.getElementById('game-3d-canvas') as HTMLCanvasElement;
    this.world = new FarmWorld3D(canvas, true); // Pause 3D immediately until auth succeeds
    this.world.setMobileMode(this.device.isMobile());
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
        if (sub?.spotKlines) this.ui.mergeSpotKlines(sub.spotKlines, sub.spotKlinesFull);
        if (sub?.futBook) this.ui.futBook = sub.futBook;
        if (sub?.futKlines) this.ui.mergeFutKlines(sub.futKlines, sub.futKlinesFull);
        if (sub?.spotArb) this.ui.spotArb = sub.spotArb;
        if (this.world.isPaused()) {
          this.worldDirtyWhilePaused = true;
        } else {
          this.world.syncState(this.state, this.workers);
          this.worldDirtyWhilePaused = false;
        }
        this._renderHud();
        this._renderHotbar();
        this._updateTouchActionButton();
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
          if (this.world.isPaused()) this.worldDirtyWhilePaused = true;
          else this.world.patchPlots(plotPatches);
        }
        if (workerPatches?.length) {
          for (const w of workerPatches) {
            const idx = this.workers.findIndex(x => x.key === w.key);
            if (idx >= 0) this.workers[idx] = w; else this.workers.push(w);
          }
          if (this.world.isPaused()) this.worldDirtyWhilePaused = true;
          else this.world.syncWorkers(this.workers);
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
        if (sub?.spotKlines) this.ui.mergeSpotKlines(sub.spotKlines, sub.spotKlinesFull);
        if (sub?.futBook) this.ui.futBook = sub.futBook;
        if (sub?.futKlines) this.ui.mergeFutKlines(sub.futKlines, sub.futKlinesFull);
        if (sub?.spotArb) this.ui.spotArb = sub.spotArb;
        if (eco) this.ui.ecoSummary = eco;
        if (notices?.length) notices.forEach(n => this._showToast(n));

        if (this.world.isPaused()) {
          this.worldDirtyWhilePaused = true;
        } else {
          this.world.syncState(this.state);
        }
        this._renderHud();
        this._renderHotbar();
        this._updateTouchActionButton();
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
      isMobile: () => this.device.isMobile(),
      onHotbarAssign: (slotIdx, cropId) => {
        const c = CROPS_CONFIG[cropId];
        if (!c) return;
        this.hotbar[slotIdx] = { key: slotIdx + 1, kind: 'seed', itemId: `seed_${cropId}`, label: c.name, icon: c.icon };
        this._selectSlot(slotIdx);
      },
      onOpenChange: open => {
        if (open) this.world.controller.unlock();
        this.world.controller.resetInputs();
        this.touch.reset();
        document.getElementById('mobile-controls')?.classList.toggle('hidden', open || this.authOpen);
        document.getElementById('mobile-more-popover')?.classList.add('hidden');
        this._syncRenderPauseState();
      },
      onModalChange: () => {
        this._syncRenderPauseState();
      },
      getAuthUser: () => this.authUser,
      onLogout: () => this._handleLogout()
    });

    this.touch = new TouchControls({
      onMove: (x, z, sprint) => {
        this.world.controller.setTouchVector(x, z);
        this.world.controller.setTouchSprint(sprint);
      },
      onAction: () => this._interactWithTarget(this.world.activeTarget),
      onJump: () => this.world.controller.triggerJump(),
      onDetails: () => {
        if (this.world.activeTarget?.kind === 'plot') {
          this.ui.openPlotModal(this.world.activeTarget.plotId!);
        } else {
          this._showToast({ msg: '请先对准一块农田', type: 'info' });
        }
      },
      onSeedOrInspect: () => {
        if (this.selectedSlot >= 5) {
          this.ui.openSeedPicker('hotbar', this.selectedSlot);
        } else {
          this.ui.openModelInspector(this.hotbar[this.selectedSlot].itemId);
        }
      },
      onOverview: () => this._toggleOverview()
    });

    this.device.onChange(() => this._onDeviceLayoutChange());
    document.addEventListener('visibilitychange', () => this._syncRenderPauseState());

    (window as any).__nymyRenderStats = () => this.world.getRenderStats();

    this._bindGlobalControls();
    this._bindAuthControls();
    this._onDeviceLayoutChange();
    this._renderHotbar();
    this._syncRenderPauseState();
    this._bootstrapAuth();
  }

  private _syncRenderPauseState(): void {
    const fullScreenUi = this.authOpen || this.ui.isOpen;
    const anyPause = fullScreenUi || this.ui.isModalOpen() || document.hidden;
    const wasPaused = this.world.isPaused();
    this.world.controller.enabled = !anyPause;
    this.world.setPaused(anyPause, fullScreenUi);
    if (wasPaused && !anyPause && this.worldDirtyWhilePaused && this.state) {
      this.worldDirtyWhilePaused = false;
      this.world.syncState(this.state, this.workers);
    }
    document.getElementById('mobile-controls')?.classList.toggle('hidden', fullScreenUi);
  }

  private _setAuthError(msg: string | null): void {
    const el = document.getElementById('auth-error');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
    } else {
      el.textContent = msg;
      el.classList.remove('hidden');
    }
  }

  private _setAuthMode(mode: 'login' | 'register'): void {
    this.authMode = mode;
    document.getElementById('auth-tab-login')?.classList.toggle('active', mode === 'login');
    document.getElementById('auth-tab-register')?.classList.toggle('active', mode === 'register');
    document.getElementById('auth-confirm-wrap')?.classList.toggle('hidden', mode !== 'register');
    const pwInput = document.getElementById('auth-password') as HTMLInputElement | null;
    if (pwInput) pwInput.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    const submitBtn = document.getElementById('btn-auth-submit');
    if (submitBtn) submitBtn.textContent = mode === 'register' ? '注册并进入农场' : '登录并进入农场';
    this._setAuthError(null);
  }

  private _showAuthForm(): void {
    this.authOpen = true;
    document.getElementById('auth-overlay')?.classList.remove('hidden');
    document.getElementById('auth-checking')?.classList.add('hidden');
    document.getElementById('auth-form-wrap')?.classList.remove('hidden');
    this._syncRenderPauseState();
  }

  private _enterAuthenticated(user: AuthUser, token: string | null): void {
    this.authUser = user;
    this.authOpen = false;
    document.getElementById('auth-overlay')?.classList.add('hidden');
    this._setAuthError(null);
    this.net.setAccountFarm(user.farmId, token);
    if (!this.assetsInitialized) {
      this.assetsInitialized = true;
      this.world.initAssets().then(() => {
        this._selectSlot(1);
      });
    }
    this._syncRenderPauseState();
    this._showToast({ msg: `欢迎回来，${user.username}`, type: 'success' });
  }

  private _bindAuthControls(): void {
    document.getElementById('auth-tab-login')?.addEventListener('click', () => this._setAuthMode('login'));
    document.getElementById('auth-tab-register')?.addEventListener('click', () => this._setAuthMode('register'));
    document.getElementById('auth-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const username = (document.getElementById('auth-username') as HTMLInputElement).value.trim();
      const password = (document.getElementById('auth-password') as HTMLInputElement).value;
      const confirmPw = (document.getElementById('auth-password-confirm') as HTMLInputElement).value;
      const remember = (document.getElementById('auth-remember') as HTMLInputElement).checked;
      if (this.authMode === 'register' && password !== confirmPw) {
        this._setAuthError('两次输入的密码不一致');
        return;
      }
      const btn = document.getElementById('btn-auth-submit') as HTMLButtonElement;
      btn.disabled = true;
      this._setAuthError(null);
      try {
        const endpoint = this.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
        const res = await fetch(endpoint, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, remember })
        });
        const rawText = await res.text();
        let data: any = null;
        try { data = JSON.parse(rawText); } catch {}
        if (!res.ok || !data?.ok || !data?.user) {
          this._setAuthError(data?.error || `请求失败 (HTTP ${res.status})`);
          return;
        }
        this._enterAuthenticated(
          { ...data.user, expiresAt: data.expiresAt, remember: data.remember },
          data.token || null
        );
      } catch {
        this._setAuthError('网络连接异常，请稍后重试');
      } finally {
        btn.disabled = false;
      }
    });
  }

  private async _bootstrapAuth(): Promise<void> {
    try {
      const savedToken = localStorage.getItem('nymy_auth_token');
      const headers: Record<string, string> = {};
      if (savedToken) headers.Authorization = `Bearer ${savedToken}`;
      const res = await fetch('/api/auth/me', { credentials: 'same-origin', headers });
      if (res.ok) {
        const data = (await res.json()) as any;
        if (data?.authenticated && data?.user?.farmId) {
          this._enterAuthenticated(
            { ...data.user, expiresAt: data.expiresAt, remember: data.remember },
            savedToken || null
          );
          return;
        }
      }
      try { localStorage.removeItem('nymy_auth_token'); } catch {}
    } catch {
      // Fall back to showing login form cleanly
    }
    this._setAuthMode('login');
    this._showAuthForm();
  }

  private async _handleLogout(): Promise<void> {
    try {
      const headers: Record<string, string> = {};
      if (this.net.authToken) headers.Authorization = `Bearer ${this.net.authToken}`;
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers });
    } catch {}
    this.net.clearAuthToken();
    this.authUser = null;
    this.state = null;
    this.workers = [];
    this.ui.close();
    this.ui.closeModal();
    (document.getElementById('auth-password') as HTMLInputElement).value = '';
    (document.getElementById('auth-password-confirm') as HTMLInputElement).value = '';
    this._setAuthMode('login');
    this._showAuthForm();
  }

  private _toggleOverview(): void {
    const ov = this.world.controller.toggleOverview();
    const btn = document.getElementById('btn-overview');
    if (btn) btn.textContent = ov ? '🚶 第一人称' : '🦅 鸟瞰';
    this.touch.setOverviewActive(ov);
  }

  private _toggleAudio(): void {
    const on = soundEngine.toggleMute();
    const desktopBtn = document.getElementById('btn-audio');
    if (desktopBtn) desktopBtn.textContent = on ? '🔊' : '🔇';
    const mobileBtn = document.getElementById('mm-audio-btn');
    if (mobileBtn) mobileBtn.innerHTML = `<span>${on ? '🔊' : '🔇'} 音效开关</span><span class="mm-sub">${on ? '开启' : '静音'}</span>`;
  }

  private _syncModeLabels(): void {
    const mobile = this.device.isMobile();
    const pref = this.device.getModePref();
    const shortLabel = pref === 'mobile' ? '触屏' : pref === 'desktop' ? '键鼠' : '自动';
    const label = this.device.getModeLabel();
    const deskToggle = document.getElementById('btn-mode-toggle');
    if (deskToggle) deskToggle.textContent = `${mobile ? '📱' : '💻'} ${shortLabel}`;
    const mmMode = document.getElementById('mm-mode-btn');
    if (mmMode) mmMode.innerHTML = `<span>${mobile ? '📱' : '💻'} 操作模式</span><span class="mm-sub">${label}</span>`;
  }

  private _syncPortraitOverlay(): void {
    const po = document.getElementById('portrait-overlay');
    if (!po) return;
    const show = this.device.isMobile() && this.device.isPortrait() && !this.portraitDismissed;
    po.classList.toggle('dismissed', !show);
    po.classList.toggle('hidden', !show);
  }

  private _onDeviceLayoutChange(): void {
    const mobile = this.device.isMobile();
    this.world.setMobileMode(mobile);
    this._syncModeLabels();
    this._syncPortraitOverlay();
    this._renderHud();
    this._renderHotbar();
    this._updateZoneLabel();
    this._updateTouchActionButton();
    if (this.ui.isOpen) this.ui.render();
  }

  private _selectSlot(idx: number): void {
    this.selectedSlot = (idx + this.hotbar.length) % this.hotbar.length;
    const slot = this.hotbar[this.selectedSlot];
    this.world.setHeldItem(slot.kind === 'hand' ? null : slot.itemId);
    this._renderHotbar();
    this._updateTouchActionButton();
  }

  private _updateZoneLabel(): void {
    const el = document.getElementById('zone-label');
    if (!el) return;
    const start = this.zone * 48 + 1;
    const end = Math.min(1000, start + 47);
    el.textContent = this.device.isMobile()
      ? `区 ${this.zone + 1}/21 (#${start}-${end})`
      : `第 ${this.zone + 1} 分区 (地块 #${start}~#${end})`;
  }

  setZone(z: number): void {
    this.zone = Math.max(0, Math.min(20, z));
    this.world.setZone(this.zone);
    this._updateZoneLabel();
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
    document.getElementById('btn-audio')!.onclick = () => this._toggleAudio();
    document.getElementById('btn-eco')!.onclick = () => this.ui.openEcologyModal();
    document.getElementById('btn-contracts')!.onclick = () => this.ui.openPendingContractsModal();
    document.getElementById('btn-news')!.onclick = () => this.ui.openNewsModal();
    document.getElementById('btn-terminal')!.onclick = () => (this.ui.isOpen ? this.ui.close() : this.ui.open());
    document.getElementById('btn-overview')!.onclick = () => this._toggleOverview();
    document.getElementById('btn-lock-fp')!.onclick = () => this.world.controller.requestLock();
    document.getElementById('btn-inspect-held')!.onclick = () => {
      const slot = this.hotbar[this.selectedSlot];
      this.ui.openModelInspector(slot.itemId);
    };
    document.getElementById('btn-mode-toggle')?.addEventListener('click', () => {
      this.device.cycleMode();
      this._showToast({ msg: `已切换操作模式：${this.device.getModeLabel()}`, type: 'info' });
    });
    document.getElementById('btn-zone-prev')!.onclick = () => this.setZone(this.zone - 1);
    document.getElementById('btn-zone-next')!.onclick = () => this.setZone(this.zone + 1);

    // Mobile quick popover menu
    const moreBtn = document.getElementById('btn-mobile-more');
    const popover = document.getElementById('mobile-more-popover');
    moreBtn?.addEventListener('click', e => {
      e.stopPropagation();
      popover?.classList.toggle('hidden');
    });
    popover?.addEventListener('click', e => e.stopPropagation());
    popover?.querySelectorAll<HTMLButtonElement>('[data-mm]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.mm;
        if (act !== 'audio' && act !== 'mode') popover.classList.add('hidden');
        if (act === 'eco') this.ui.openEcologyModal();
        else if (act === 'contracts') this.ui.openPendingContractsModal();
        else if (act === 'news') this.ui.openNewsModal();
        else if (act === 'audio') this._toggleAudio();
        else if (act === 'inspect') this.ui.openModelInspector(this.hotbar[this.selectedSlot].itemId);
        else if (act === 'fullscreen') this.device.tryLockLandscape();
        else if (act === 'mode') {
          this.device.cycleMode();
          this._showToast({ msg: `操作模式：${this.device.getModeLabel()}`, type: 'info' });
        }
      });
    });
    document.addEventListener('pointerdown', e => {
      if (!popover || popover.classList.contains('hidden')) return;
      const target = e.target as Node;
      if (!popover.contains(target) && !moreBtn?.contains(target)) {
        popover.classList.add('hidden');
      }
    });

    // Portrait rotate prompt buttons
    document.getElementById('btn-try-landscape')?.addEventListener('click', async () => {
      await this.device.tryLockLandscape();
      this._syncPortraitOverlay();
    });
    document.getElementById('btn-dismiss-portrait')?.addEventListener('click', () => {
      this.portraitDismissed = true;
      this._syncPortraitOverlay();
    });

    // Click/tap in 3D canvas to interact when pointer is locked OR quick-tap a plot
    const canvas = document.getElementById('game-3d-canvas') as HTMLCanvasElement;
    let tapPointerId: number | null = null;
    let downX = 0, downY = 0;
    canvas.addEventListener('pointerdown', e => {
      if (e.target !== canvas || tapPointerId !== null) return;
      tapPointerId = e.pointerId;
      downX = e.clientX;
      downY = e.clientY;
    });
    canvas.addEventListener('pointercancel', e => {
      if (e.pointerId === tapPointerId) tapPointerId = null;
    });
    canvas.addEventListener('pointerup', e => {
      if (e.pointerId !== tapPointerId) return;
      tapPointerId = null;
      if (this.authOpen || this.ui.isOpen || this.ui.isModalOpen()) return;
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      const tapThreshold = e.pointerType === 'touch' ? 10 : 6;
      if (this.world.controller.isLocked) {
        if (e.button === 0) this._interactWithTarget(this.world.activeTarget);
        else if (e.button === 2 && this.world.activeTarget?.kind === 'plot') this.ui.openPlotModal(this.world.activeTarget.plotId!);
      } else if (moved < tapThreshold) {
        const picked = this.world.pickPlotByPointer(e.clientX, e.clientY);
        if (picked) {
          if (e.button === 2 && picked.kind === 'plot') this.ui.openPlotModal(picked.plotId!);
          else this._interactWithTarget(picked);
        }
      }
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    window.addEventListener('wheel', e => {
      if (this.authOpen || this.ui.isOpen || this.ui.isModalOpen()) return;
      this._selectSlot(this.selectedSlot + (e.deltaY > 0 ? 1 : -1));
    }, { passive: true });

    window.addEventListener('keydown', e => {
      if (this.authOpen) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        if (this.ui.isOpen) this.ui.close(); else this.ui.open();
      } else if (e.code === 'Escape' && this.ui.isModalOpen()) {
        this.ui.closeModal();
      } else if (e.code === 'Escape' && this.ui.isOpen) {
        this.ui.close();
      } else if (e.code === 'KeyM' && !this.ui.isOpen) {
        this._toggleOverview();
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
    if (!t) {
      el.classList.add('hidden');
    } else {
      el.classList.remove('hidden');
      document.getElementById('reticle-label')!.textContent = t.label;
      document.getElementById('reticle-hint')!.textContent = t.hint;
    }
    this._updateTouchActionButton();
  }

  private _updateTouchActionButton(): void {
    const t = this.world.activeTarget;
    const slot = this.hotbar[this.selectedSlot];
    this.touch.setDetailsEnabled(t?.kind === 'plot');
    this.touch.setAuxMode(this.selectedSlot >= 5 ? 'seed' : 'inspect');

    if (t?.kind === 'building') {
      const labels: Record<string, string> = {
        warehouse: '进仓库', workshop: '加工厂', market: '交易所',
        orders: '交订单', expansion: '去扩建', cabin: '管理台'
      };
      this.touch.setPrimaryAction('🚪', labels[t.buildingId || ''] || '进入', 'enter');
      return;
    }
    if (t?.kind === 'plot') {
      const p: PlotState | undefined = this.state?.plots?.[t.plotId!];
      if (!p) {
        this.touch.setPrimaryAction('✋', '交互', 'default');
        return;
      }
      if (!p.unlocked) {
        this.touch.setPrimaryAction('🔓', '解锁', 'enter');
        return;
      }
      if (p.crop?.stage === 'mature') {
        this.touch.setPrimaryAction('🧺', '收获', 'harvest');
        return;
      }
      if (slot.kind === 'tool') {
        const map: Record<string, [string, string]> = {
          water_bucket: ['💧', '浇水'],
          fertilizer_pack: ['🧪', '施肥'],
          weed_tool: ['🌿', '除草'],
          pest_spray: ['🧴', '除虫']
        };
        const [ico, lbl] = map[slot.itemId] || [slot.icon, slot.label];
        this.touch.setPrimaryAction(ico, lbl, 'tool');
        return;
      }
      if (slot.kind === 'seed') {
        if (!p.crop) {
          this.touch.setPrimaryAction('🌱', '播种', 'plant');
        } else {
          this.touch.setPrimaryAction('📋', '详情', 'default');
        }
        return;
      }
      this.touch.setPrimaryAction('📋', '详情', 'default');
      return;
    }
    this.touch.setPrimaryAction(slot.kind === 'hand' ? '✋' : slot.icon, slot.kind === 'hand' ? '交互' : slot.label.slice(0, 2), 'default');
  }

  private _renderHotbar(): void {
    const hb = document.getElementById('hotbar')!;
    const items = this.state?.warehouse?.items || [];
    const mobile = this.device.isMobile();
    hb.innerHTML = this.hotbar.map((s, idx) => {
      const cnt = s.kind === 'hand' ? '' : items.filter((x: any) => x.cropId === s.itemId).reduce((a: number, x: any) => a + x.quantity, 0);
      return `<button class="hot-slot ${idx === this.selectedSlot ? 'selected' : ''}" data-slot="${idx}" title="${s.label}${s.kind === 'seed' ? (mobile ? ' (再点更换种子)' : ' ([G]更换种子)') : ''}">
        <span class="key">${s.key}</span>
        <span class="ico">${s.icon}</span>
        <span class="lbl">${s.label}</span>
        ${s.kind !== 'hand' ? `<span class="cnt">${cnt}</span>` : ''}
      </button>`;
    }).join('');
    hb.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.slot);
        if (this.device.isMobile() && idx >= 5 && idx === this.selectedSlot) {
          this.ui.openSeedPicker('hotbar', idx);
          return;
        }
        this._selectSlot(idx);
      };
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
    const mobile = this.device.isMobile();
    document.getElementById('hud-date')!.textContent = mobile
      ? `Y${t.year}${SEASONS[t.seasonIndex]} D${t.day}`
      : `第 ${t.year} 年 · ${SEASONS[t.seasonIndex]} · 第 ${t.day} 天`;
    document.getElementById('hud-clock')!.textContent = `${pad(t.hour)}:${pad(t.minute)}`;
    document.getElementById('hud-weather')!.textContent = `${st.weather.icon} ${st.weather.name}`;
    const spd = st.timeSpeedMultiplier ?? 1;
    document.getElementById('btn-speed')!.textContent = spd === 0 ? '⏸' : `⏱ ${spd}x`;
    document.getElementById('hud-cash')!.textContent = `¥${Math.round(st.cash).toLocaleString()}`;
    document.getElementById('hud-networth')!.textContent = `¥${Math.round(st.netWorth ?? st.cash).toLocaleString()}`;
    const ecoTxt = String(this.ui.ecoSummary.active);
    const contractTxt = String((st.futures?.positions || []).length);
    const newsTxt = String((st.news || []).length);
    document.getElementById('eco-badge')!.textContent = ecoTxt;
    document.getElementById('contracts-badge')!.textContent = contractTxt;
    document.getElementById('news-badge')!.textContent = newsTxt;
    const mmEco = document.getElementById('mm-eco-badge');
    if (mmEco) mmEco.textContent = ecoTxt;
    const mmContracts = document.getElementById('mm-contracts-badge');
    if (mmContracts) mmContracts.textContent = contractTxt;
    const mmNews = document.getElementById('mm-news-badge');
    if (mmNews) mmNews.textContent = newsTxt;
    this._renderSyncBadge();
  }

  private _renderSyncBadge(): void {
    const el = document.getElementById('hud-sync');
    if (!el) return;
    const mobile = this.device.isMobile();
    if (this.connStatus !== 'online') {
      el.textContent = mobile
        ? (this.connStatus === 'reconnecting' ? '☁️ 重连' : this.connStatus === 'offline' ? '☁️ REST' : '☁️ 连接')
        : (this.connStatus === 'reconnecting' ? '☁️ 重连中...' : this.connStatus === 'offline' ? '☁️ REST回退' : '☁️ 连接中...');
      return;
    }
    const saved = this.lastTelemetry?.savedEstPct ?? 95;
    if (mobile) {
      el.textContent = `☁️ 省${saved}%`;
      return;
    }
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
