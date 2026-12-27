/**
 * Deterministic Seeded PRNG (Mulberry32) with Box-Muller Gaussian sampling.
 * Guarantees 100% reproducible simulations for any given integer seed.
 */
export class SeededPRNG {
  private state: number;
  private hasSpare = false;
  private spare = 0;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  /** Returns a uniform float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a uniform float in [min, max). */
  nextRange(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Returns a uniform integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    if (max <= min) return Math.floor(min);
    return Math.floor(min + this.next() * (max - min + 1));
  }

  /** Returns a Gaussian N(mean, std^2) sample via Box-Muller transform. */
  nextGaussian(mean = 0, std = 1): number {
    if (std <= 0) return mean;
    if (this.hasSpare) {
      this.hasSpare = false;
      return mean + std * this.spare;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = this.next();
    while (v <= 1e-12) v = this.next();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    this.spare = mag * Math.sin(2.0 * Math.PI * v);
    this.hasSpare = true;
    return mean + std * (mag * Math.cos(2.0 * Math.PI * v));
  }

  /** Returns true with probability p ∈ [0, 1]. */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.next() < p;
  }

  /** Picks one element uniformly from a non-empty array. */
  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) {
      throw new Error('SeededPRNG.pick called on empty array');
    }
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Fisher-Yates deterministic in-place shuffle. */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  clone(): SeededPRNG {
    const copy = new SeededPRNG(1);
    copy.state = this.state;
    copy.hasSpare = this.hasSpare;
    copy.spare = this.spare;
    return copy;
  }
}

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return val < min ? min : val > max ? max : val;
}

export function safeDiv(num: number, den: number, fallback = 0): number {
  if (!Number.isFinite(num) || !Number.isFinite(den) || Math.abs(den) < 1e-12) {
    return fallback;
  }
  const res = num / den;
  return Number.isFinite(res) ? res : fallback;
}

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}
