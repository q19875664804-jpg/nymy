export interface TouchControlsCallbacks {
  onMove: (x: number, z: number, sprint: boolean) => void;
  onAction: () => void;
  onJump: () => void;
  onDetails: () => void;
  onSeedOrInspect: () => void;
  onOverview: () => void;
}

export type PrimaryActionTone = 'default' | 'harvest' | 'enter' | 'tool' | 'plant';

export class TouchControls {
  private callbacks: TouchControlsCallbacks;
  private zoneEl: HTMLElement;
  private baseEl: HTMLElement;
  private knobEl: HTMLElement;
  private actionBtn: HTMLButtonElement;
  private actionIco: HTMLElement;
  private actionLbl: HTMLElement;
  private detailsBtn: HTMLButtonElement;
  private seedBtn: HTMLButtonElement;
  private overviewBtn: HTMLButtonElement;
  private jumpBtn: HTMLButtonElement;

  private joyPointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private readonly maxRadius = 46;
  private readonly deadzone = 0.12;
  private readonly sprintThreshold = 0.82;

  constructor(callbacks: TouchControlsCallbacks) {
    this.callbacks = callbacks;
    this.zoneEl = document.getElementById('touch-joystick-zone')!;
    this.baseEl = document.getElementById('joystick-base')!;
    this.knobEl = document.getElementById('joystick-knob')!;
    this.actionBtn = document.getElementById('btn-touch-action') as HTMLButtonElement;
    this.actionIco = this.actionBtn.querySelector('.act-ico')!;
    this.actionLbl = this.actionBtn.querySelector('.act-lbl')!;
    this.detailsBtn = document.getElementById('btn-touch-details') as HTMLButtonElement;
    this.seedBtn = document.getElementById('btn-touch-seed') as HTMLButtonElement;
    this.overviewBtn = document.getElementById('btn-touch-overview') as HTMLButtonElement;
    this.jumpBtn = document.getElementById('btn-touch-jump') as HTMLButtonElement;

    this._bindJoystick();
    this._bindButtons();
  }

  private _bindJoystick(): void {
    this.zoneEl.addEventListener('pointerdown', e => {
      if (this.joyPointerId !== null) return;
      e.stopPropagation();
      e.preventDefault();
      this.joyPointerId = e.pointerId;
      this.zoneEl.setPointerCapture?.(e.pointerId);

      const rect = this.zoneEl.getBoundingClientRect();
      const pad = 54;
      const localX = Math.max(pad, Math.min(rect.width - pad, e.clientX - rect.left));
      const localY = Math.max(pad, Math.min(rect.height - pad, e.clientY - rect.top));
      this.originX = rect.left + localX;
      this.originY = rect.top + localY;

      this.baseEl.style.left = `${localX}px`;
      this.baseEl.style.top = `${localY}px`;
      this.baseEl.style.right = 'auto';
      this.baseEl.style.bottom = 'auto';
      this.baseEl.style.transform = 'translate(-50%, -50%)';
      this.baseEl.classList.add('active');
      this._updateStick(e.clientX, e.clientY);
    });

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      e.preventDefault();
      this._updateStick(e.clientX, e.clientY);
    };

    const onEnd = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      this.reset();
    };

    this.zoneEl.addEventListener('pointermove', onMove);
    this.zoneEl.addEventListener('pointerup', onEnd);
    this.zoneEl.addEventListener('pointercancel', onEnd);
  }

  private _updateStick(clientX: number, clientY: number): void {
    const dx = clientX - this.originX;
    const dy = clientY - this.originY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    this.knobEl.style.transform = `translate(${kx}px, ${ky}px)`;

    const normLen = dist / this.maxRadius;
    if (normLen < this.deadzone) {
      this.baseEl.classList.remove('sprinting');
      this.callbacks.onMove(0, 0, false);
      return;
    }
    const scaled = Math.min(1, (normLen - this.deadzone) / (1 - this.deadzone));
    const nx = Math.cos(angle) * scaled;
    const ny = Math.sin(angle) * scaled;
    const isSprint = normLen >= this.sprintThreshold;
    this.baseEl.classList.toggle('sprinting', isSprint);
    this.callbacks.onMove(nx, ny, isSprint);
  }

  private _bindButtons(): void {
    const wire = (btn: HTMLButtonElement, fn: () => void) => {
      btn.addEventListener('pointerdown', e => {
        e.stopPropagation();
        e.preventDefault();
        btn.classList.add('pressed');
        fn();
      });
      const release = (e: PointerEvent) => {
        e.stopPropagation();
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', () => btn.classList.remove('pressed'));
    };

    wire(this.actionBtn, () => this.callbacks.onAction());
    wire(this.jumpBtn, () => this.callbacks.onJump());
    wire(this.detailsBtn, () => this.callbacks.onDetails());
    wire(this.seedBtn, () => this.callbacks.onSeedOrInspect());
    wire(this.overviewBtn, () => this.callbacks.onOverview());
  }

  setPrimaryAction(icon: string, label: string, tone: PrimaryActionTone = 'default'): void {
    this.actionIco.textContent = icon;
    this.actionLbl.textContent = label;
    this.actionBtn.classList.remove('tone-default', 'tone-harvest', 'tone-enter', 'tone-tool', 'tone-plant');
    this.actionBtn.classList.add(`tone-${tone}`);
  }

  setDetailsEnabled(enabled: boolean): void {
    this.detailsBtn.classList.toggle('dim', !enabled);
    this.detailsBtn.disabled = !enabled;
  }

  setAuxMode(mode: 'seed' | 'inspect'): void {
    if (mode === 'seed') {
      this.seedBtn.innerHTML = '🌱<span>换种</span>';
      this.seedBtn.title = '更换种子';
    } else {
      this.seedBtn.innerHTML = '🔍<span>3D</span>';
      this.seedBtn.title = '检视手持3D模型';
    }
  }

  setOverviewActive(active: boolean): void {
    this.overviewBtn.classList.toggle('active', active);
    this.overviewBtn.innerHTML = active ? '🚶<span>第一</span>' : '🦅<span>鸟瞰</span>';
  }

  reset(): void {
    if (this.joyPointerId !== null) {
      try { this.zoneEl.releasePointerCapture?.(this.joyPointerId); } catch {}
    }
    this.joyPointerId = null;
    this.knobEl.style.transform = 'translate(0px, 0px)';
    this.baseEl.classList.remove('active', 'sprinting');
    this.baseEl.style.left = '';
    this.baseEl.style.top = '';
    this.baseEl.style.right = '';
    this.baseEl.style.bottom = '';
    this.baseEl.style.transform = '';
    this.callbacks.onMove(0, 0, false);
  }
}
