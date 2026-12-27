export type DeviceKind = 'mobile' | 'desktop';
export type OrientationKind = 'landscape' | 'portrait';
export type ModePref = 'auto' | 'mobile' | 'desktop';

export interface DeviceEnvInput {
  width: number;
  height: number;
  coarsePointer: boolean;
  hoverNone: boolean;
  maxTouchPoints: number;
  userAgent: string;
  pref?: ModePref;
}

export interface DeviceState {
  device: DeviceKind;
  orientation: OrientationKind;
}

export function detectDeviceState(env: DeviceEnvInput): DeviceState {
  const orientation: OrientationKind = env.width >= env.height ? 'landscape' : 'portrait';
  if (env.pref === 'mobile' || env.pref === 'desktop') {
    return { device: env.pref, orientation };
  }
  const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(env.userAgent);
  const shortSide = Math.min(env.width, env.height);
  const isTouchSmall = (env.coarsePointer || env.hoverNone) && shortSide <= 900;
  const isCompactTouch = env.maxTouchPoints > 0 && shortSide <= 540;
  const device: DeviceKind = isMobileUA || isTouchSmall || isCompactTouch ? 'mobile' : 'desktop';
  return { device, orientation };
}

const STORAGE_KEY = 'nymy_ui_mode';

export class DeviceManager {
  private pref: ModePref = 'auto';
  private urlOverride = false;
  private state: DeviceState;
  private listeners = new Set<(s: DeviceState, pref: ModePref) => void>();
  private coarseMq: MediaQueryList | null = null;
  private hoverMq: MediaQueryList | null = null;

  constructor() {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    if (urlMode === 'mobile' || urlMode === 'desktop') {
      this.pref = urlMode;
      this.urlOverride = true;
    } else {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'auto' || saved === 'mobile' || saved === 'desktop') {
          this.pref = saved;
        }
      } catch {}
    }

    if (typeof window.matchMedia === 'function') {
      this.coarseMq = window.matchMedia('(pointer: coarse)');
      this.hoverMq = window.matchMedia('(hover: none)');
    }

    this.state = this._compute();
    this._applyDataset();

    const refresh = () => this._refresh();
    window.addEventListener('resize', refresh);
    window.addEventListener('orientationchange', refresh);
    this.coarseMq?.addEventListener?.('change', refresh);
    this.hoverMq?.addEventListener?.('change', refresh);
  }

  private _compute(): DeviceState {
    return detectDeviceState({
      width: window.innerWidth,
      height: window.innerHeight,
      coarsePointer: !!this.coarseMq?.matches,
      hoverNone: !!this.hoverMq?.matches,
      maxTouchPoints: navigator.maxTouchPoints || 0,
      userAgent: navigator.userAgent || '',
      pref: this.pref
    });
  }

  private _applyDataset(): void {
    const root = document.documentElement;
    root.dataset.device = this.state.device;
    root.dataset.orientation = this.state.orientation;
    root.dataset.modePref = this.pref;
  }

  private _isTextInputFocused(): boolean {
    if (typeof document === 'undefined') return false;
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
  }

  private _refresh(forceEmit = false): void {
    // Prevent mobile virtual keyboard height changes from flipping orientation and rebuilding active forms
    if (!forceEmit && this._isTextInputFocused()) return;
    const prev = this.state;
    const next = this._compute();
    this.state = next;
    this._applyDataset();
    if (forceEmit || prev.device !== next.device || prev.orientation !== next.orientation) {
      for (const fn of this.listeners) fn(next, this.pref);
    }
  }

  isMobile(): boolean {
    return this.state.device === 'mobile';
  }

  isPortrait(): boolean {
    return this.state.orientation === 'portrait';
  }

  getState(): DeviceState {
    return this.state;
  }

  getModePref(): ModePref {
    return this.pref;
  }

  getModeLabel(): string {
    if (this.pref === 'mobile') return '强制触屏';
    if (this.pref === 'desktop') return '强制键鼠';
    return this.state.device === 'mobile' ? '自动(手机)' : '自动(电脑)';
  }

  setModePref(pref: ModePref): void {
    this.pref = pref;
    this.urlOverride = false;
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {}
    this._refresh(true);
  }

  cycleMode(): ModePref {
    const order: ModePref[] = ['auto', 'mobile', 'desktop'];
    const next = order[(order.indexOf(this.pref) + 1) % order.length];
    this.setModePref(next);
    return next;
  }

  isUrlOverridden(): boolean {
    return this.urlOverride;
  }

  onChange(fn: (s: DeviceState, pref: ModePref) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async tryLockLandscape(): Promise<boolean> {
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      }
      const orient = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      if (orient?.lock) {
        await orient.lock('landscape');
        return true;
      }
    } catch {
      return false;
    }
    return this.state.orientation === 'landscape';
  }
}
