import { AgentRole, FuturesPosition, SimulationConfig, SpeculatorParams } from '../types/index.js';
import { clamp, safeDiv } from '../prng/seeded-prng.js';

/**
 * Shared balance sheet & risk accounting base class for all five ecosystem agent types.
 */
export class BaseAgent {
  readonly id: string;
  readonly role: AgentRole;
  readonly initialCapital: number;

  cash: number;
  frozenCash = 0;
  inventory: number;
  frozenInventory = 0;
  loanBalance = 0;

  realizedPnL = 0;
  alive = true;
  birthDay = 1;
  deathDay: number | null = null;
  peakEquity: number;

  readonly futPositions = new Map<string, FuturesPosition>();
  readonly roiHistory: number[] = [];
  private lastEquity: number;

  constructor(
    id: string,
    role: AgentRole,
    initialCash: number,
    initialInventory = 0,
    birthDay = 1
  ) {
    this.id = id;
    this.role = role;
    this.initialCapital = Math.max(0, initialCash);
    this.cash = Math.max(0, initialCash);
    this.inventory = Math.max(0, initialInventory);
    this.birthDay = birthDay;
    this.peakEquity = this.initialCapital;
    this.lastEquity = this.initialCapital;
  }

  get availableCash(): number {
    return Math.max(0, this.cash);
  }

  get availableInventory(): number {
    return Math.max(0, this.inventory - this.frozenInventory);
  }

  getLockedFuturesMargin(): number {
    let total = 0;
    for (const pos of this.futPositions.values()) {
      if (pos.margin > 0) total += pos.margin;
    }
    return total;
  }

  getUnrealizedFuturesPnL(futMarks: Map<string, number>): number {
    let total = 0;
    for (const [sym, pos] of this.futPositions) {
      if (pos.qty === 0) continue;
      const mark = futMarks.get(sym) ?? pos.avgEntryPrice;
      total += (mark - pos.avgEntryPrice) * pos.qty;
    }
    return total;
  }

  getFuturesEquity(futMarks: Map<string, number>): number {
    return this.cash + this.frozenCash + this.getLockedFuturesMargin() + this.getUnrealizedFuturesPnL(futMarks);
  }

  getTotalEquity(spotPrice: number, futMarks: Map<string, number>): number {
    const invVal = this.inventory * Math.max(0, spotPrice);
    return this.getFuturesEquity(futMarks) + invVal - this.loanBalance;
  }

  getTotalCashAndMargin(): number {
    return this.cash + this.frozenCash + this.getLockedFuturesMargin();
  }

  recordDailyReturn(spotPrice: number, futMarks: Map<string, number>): void {
    const eq = this.getTotalEquity(spotPrice, futMarks);
    const ret = this.lastEquity > 1e-6 ? safeDiv(eq - this.lastEquity, this.lastEquity, 0) : 0;
    this.roiHistory.push(clamp(ret, -0.99, 5.0));
    if (this.roiHistory.length > 60) this.roiHistory.shift();
    if (eq > this.peakEquity) this.peakEquity = eq;
    this.lastEquity = Math.max(0, eq);
  }

  computeCumulativeROI(spotPrice: number, futMarks: Map<string, number>): number {
    const eq = this.getTotalEquity(spotPrice, futMarks);
    return safeDiv(eq - this.initialCapital, Math.max(1, this.initialCapital), 0);
  }

  computeSharpe(): number {
    const n = this.roiHistory.length;
    if (n < 5) return 0;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.roiHistory[i];
    const mean = sum / n;
    let varSum = 0;
    for (let i = 0; i < n; i++) {
      const d = this.roiHistory[i] - mean;
      varSum += d * d;
    }
    const std = Math.sqrt(varSum / n);
    if (std < 1e-6) return mean > 0 ? 1.0 : 0;
    return clamp((mean / std) * Math.sqrt(240), -10, 10);
  }

  getNetFuturesQty(symbol?: string): number {
    if (symbol) {
      return this.futPositions.get(symbol)?.qty ?? 0;
    }
    let total = 0;
    for (const pos of this.futPositions.values()) total += pos.qty;
    return total;
  }
}

export interface SpeculatorRecord {
  id: string;
  params: SpeculatorParams;
  sharpe: number;
  roi: number;
}

export function mutateSpeculatorParams(
  base: SpeculatorParams,
  randGauss: (m: number, s: number) => number,
  cfg: SimulationConfig
): SpeculatorParams {
  void cfg;
  return {
    subtype: base.subtype,
    fastMaWindow: Math.max(2, Math.min(20, Math.round(base.fastMaWindow + randGauss(0, 1.5)))),
    slowMaWindow: Math.max(8, Math.min(60, Math.round(base.slowMaWindow + randGauss(0, 3.0)))),
    breakoutWindow: Math.max(5, Math.min(40, Math.round(base.breakoutWindow + randGauss(0, 2.5)))),
    rsiWindow: Math.max(5, Math.min(24, Math.round(base.rsiWindow + randGauss(0, 1.5)))),
    bbWindow: Math.max(8, Math.min(32, Math.round(base.bbWindow + randGauss(0, 2.0)))),
    bbEntryZ: clamp(base.bbEntryZ + randGauss(0, 0.15), 1.1, 2.8),
    fundamentalSens: clamp(base.fundamentalSens + randGauss(0, 0.12), 0.3, 2.2),
    newsDelayTicks: Math.max(1, Math.min(48, Math.round(base.newsDelayTicks + randGauss(0, 3)))),
    estimationNoiseStd: clamp(base.estimationNoiseStd + randGauss(0, 0.015), 0.01, 0.14),
    riskFraction: clamp(base.riskFraction + randGauss(0, 0.03), 0.08, 0.42),
    fomoThreshold: clamp(base.fomoThreshold + randGauss(0, 0.004), 0.012, 0.065),
    herdSusceptibility: clamp(base.herdSusceptibility + randGauss(0, 0.06), 0.05, 0.70),
    noiseAggression: clamp(base.noiseAggression + randGauss(0, 0.06), 0.10, 0.70),
  };
}
