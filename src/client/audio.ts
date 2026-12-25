// Upgraded Web Audio API SoundEngine (retains all v5.1.0 pentatonic BGM & 8 SFX + soft footsteps)

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  public isMuted = false;
  private isBgmPlaying = false;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private lastFootstepAt = 0;

  private readonly scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
  private readonly melody = [0, 2, 3, 5, 4, 2, 3, 1, 0, 3, 2, 4, 3, 5, 4, 2];

  constructor() {
    try {
      this.isMuted = localStorage.getItem('agrisim_pro_muted') === '1';
    } catch {
      this.isMuted = false;
    }
    const unlock = () => {
      if (!this.ctx && !this.isMuted) this.init();
      else if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
  }

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.setValueAtTime(this.isMuted ? 0 : 0.08, this.ctx.currentTime);
      this.bgmGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(this.isMuted ? 0 : 0.22, this.ctx.currentTime);
      this.sfxGain.connect(this.ctx.destination);
      this.startBGM();
    } catch {
      // ignore
    }
  }

  toggleMute(): boolean {
    if (!this.ctx) this.init();
    this.isMuted = !this.isMuted;
    try { localStorage.setItem('agrisim_pro_muted', this.isMuted ? '1' : '0'); } catch {}
    if (this.bgmGain && this.ctx) this.bgmGain.gain.setValueAtTime(this.isMuted ? 0 : 0.08, this.ctx.currentTime);
    if (this.sfxGain && this.ctx) this.sfxGain.gain.setValueAtTime(this.isMuted ? 0 : 0.22, this.ctx.currentTime);
    return !this.isMuted;
  }

  private startBGM(): void {
    if (this.isBgmPlaying) return;
    this.isBgmPlaying = true;
    if (this.bgmTimer) clearInterval(this.bgmTimer);
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || !this.bgmGain || this.isMuted || this.ctx.state !== 'running') return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(this.scale[this.melody[this.step % this.melody.length]], now);
        this.step++;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        osc.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.95);
      } catch {}
    }, 420);
  }

  private ensure(): AudioContext | null {
    if (!this.ctx) this.init();
    if (!this.ctx || !this.sfxGain || this.isMuted) return null;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx.state === 'running' ? this.ctx : null;
  }

  play(name?: string): void {
    switch (name) {
      case 'coin': this.playCoin(); break;
      case 'harvest': this.playHarvest(); break;
      case 'water': this.playWater(); break;
      case 'weed': this.playWeed(); break;
      case 'pest': this.playPest(); break;
      case 'plant': this.playPlant(); break;
      case 'error': this.playError(); break;
      case 'click': this.playClick(); break;
      default: break;
    }
  }

  playFootstep(sprint = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastFootstepAt < (sprint ? 290 : 420)) return;
    this.lastFootstepAt = nowMs;
    const ctx = this.ensure();
    if (!ctx || !this.sfxGain) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110 + Math.random() * 25, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.045);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.055);
    } catch {}
  }

  playClick(): void { this._tone('sine', 800, 420, 0.035, 0.16); }
  playWater(): void { this._tone('sine', 350, 650, 0.14, 0.22); }
  playWeed(): void { this._tone('sawtooth', 220, 110, 0.09, 0.16); }
  playPest(): void { this._tone('square', 600, 200, 0.11, 0.13); }
  playPlant(): void { this._tone('sine', 240, 180, 0.09, 0.24); }
  playError(): void {
    const ctx = this.ensure();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.setValueAtTime(130, now + 0.09);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g); g.connect(this.sfxGain);
    osc.start(now); osc.stop(now + 0.21);
  }
  playCoin(): void { this._seq('sine', [987.77, 1318.51], 0.075, 0.2, 0.22); }
  playHarvest(): void { this._seq('triangle', [523.25, 659.25, 783.99, 1046.5], 0.055, 0.22, 0.24); }

  private _tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g); g.connect(this.sfxGain);
    osc.start(now); osc.stop(now + dur + 0.01);
  }

  private _seq(type: OscillatorType, freqs: number[], step: number, dur: number, vol: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    freqs.forEach((f, i) => {
      const t = now + i * step;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g); g.connect(this.sfxGain!);
      osc.start(t); osc.stop(t + dur + 0.01);
    });
  }
}

export const soundEngine = new SoundEngine();
