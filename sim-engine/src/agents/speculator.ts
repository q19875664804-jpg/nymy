import { MarketNewsEvent, SimulationConfig, SpeculatorParams, SpeculatorSubtype } from '../types/index.js';
import { BaseAgent } from './base-agent.js';
import { ExchangeEngine } from '../exchange/exchange-engine.js';
import { SeededPRNG, clamp, safeDiv } from '../prng/seeded-prng.js';

/**
 * Role 4: Heterogeneous Speculator Agent (Futures-Only).
 * Four subtypes:
 * - fundamental (~20%): values contract from stock-to-use ratio + delayed/noisy weather news.
 * - trend (~40%): dual moving-average crossover + price breakout momentum.
 * - mean_reversion (~20%): RSI + Bollinger z-score contrarian entries.
 * - noise (~20%): low-size random limit/market liquidity perturbations.
 *
 * Humanized features:
 * - Per-agent news delay (`newsDelayTicks`) & Gaussian estimation error.
 * - FOMO / Panic sentiment polarization inducing herding behavior during sharp moves.
 */
export class SpeculatorAgent extends BaseAgent {
  readonly cfg: SimulationConfig;
  readonly params: SpeculatorParams;
  private readonly prng: SeededPRNG;

  sentiment = 0; // [-1, 1] panic <-> FOMO
  private perceivedYield = 1.0;
  private lastSeenNewsId = 0;
  private preferredSlot = 0;

  constructor(
    id: string,
    cfg: SimulationConfig,
    prng: SeededPRNG,
    capital: number,
    params: SpeculatorParams,
    birthDay = 1
  ) {
    super(id, 'SPECULATOR', capital, 0, birthDay);
    this.cfg = cfg;
    this.params = params;
    this.prng = prng;
    this.preferredSlot = prng.next() < 0.72 ? 0 : prng.next() < 0.8 ? 1 : 2;
  }

  static sampleRandomParams(subtype: SpeculatorSubtype, prng: SeededPRNG): SpeculatorParams {
    const fast = prng.nextInt(3, 12);
    return {
      subtype,
      fastMaWindow: fast,
      slowMaWindow: Math.max(fast + 5, prng.nextInt(14, 42)),
      breakoutWindow: prng.nextInt(8, 28),
      rsiWindow: prng.nextInt(8, 18),
      bbWindow: prng.nextInt(12, 26),
      bbEntryZ: prng.nextRange(1.3, 2.3),
      fundamentalSens: prng.nextRange(0.7, 1.6),
      newsDelayTicks: prng.nextInt(2, 36),
      estimationNoiseStd: prng.nextRange(0.02, 0.09),
      riskFraction: prng.nextRange(0.24, 0.48),
      fomoThreshold: prng.nextRange(0.018, 0.044),
      herdSusceptibility: prng.nextRange(0.18, 0.60),
      noiseAggression: prng.nextRange(0.22, 0.58),
    };
  }

  onTick(
    tick: number,
    exchange: ExchangeEngine,
    newsLog: readonly MarketNewsEvent[],
    priceHistory: Map<string, number[]>,
    stockToUseDays: number
  ): void {
    if (!this.alive || this.cash < 500) return;

    // Update delayed & noisy news perception
    for (let i = newsLog.length - 1; i >= 0; i--) {
      const n = newsLog[i];
      if (n.newsId <= this.lastSeenNewsId) break;
      if (tick - n.publishedTick >= this.params.newsDelayTicks) {
        this.perceivedYield = clamp(
          n.trueYieldEstimate + this.prng.nextGaussian(0, this.params.estimationNoiseStd),
          this.cfg.yieldMin * 0.9,
          this.cfg.yieldMax * 1.1
        );
        this.lastSeenNewsId = n.newsId;
        break;
      }
    }

    const active = exchange.getActiveContracts();
    const spec = active[Math.min(this.preferredSlot, active.length - 1)];
    if (!spec) return;
    const book = exchange.futBooks.get(spec.symbol);
    if (!book) return;
    const hist = priceHistory.get(spec.symbol) ?? [];
    if (hist.length < 5) return;

    const px = book.lastPrice;
    const shortRet = safeDiv(px - hist[Math.max(0, hist.length - 8)], Math.max(1, hist[Math.max(0, hist.length - 8)]), 0);

    // Update FOMO/Panic sentiment state
    this.sentiment = clamp(this.sentiment * 0.92 + clamp(shortRet * 12, -0.5, 0.5), -1, 1);

    // Determine raw strategy signal in [-1, 1]
    let signal = 0;
    const absRet = Math.abs(shortRet);
    const herding =
      this.params.subtype !== 'trend' &&
      absRet > this.params.fomoThreshold &&
      Math.abs(this.sentiment) > 0.45 &&
      this.prng.chance(this.params.herdSusceptibility);

    if (herding) {
      signal = this.sentiment > 0 ? 0.85 : -0.85;
    } else if (this.params.subtype === 'fundamental') {
      const stuRatio = clamp(stockToUseDays / 95, 0.25, 2.5);
      const yieldFactor = safeDiv(1.0, this.perceivedYield, 1.0);
      const estFair = this.cfg.basePlantingCost * 1.18 * Math.pow(yieldFactor, 0.75) * clamp(1.38 - stuRatio * 0.35, 0.78, 1.75);
      const misprice = safeDiv(estFair - px, Math.max(1, estFair), 0);
      if (Math.abs(misprice) > 0.025) signal = clamp(misprice * this.params.fundamentalSens * 5, -1, 1);
    } else if (this.params.subtype === 'trend') {
      const fastMa = avgTail(hist, this.params.fastMaWindow);
      const slowMa = avgTail(hist, this.params.slowMaWindow);
      const maDiff = safeDiv(fastMa - slowMa, Math.max(1, slowMa), 0);
      const bo = breakoutSignal(hist, this.params.breakoutWindow, px);
      signal = clamp(maDiff * 18 + bo * 0.4, -1, 1);
    } else if (this.params.subtype === 'mean_reversion') {
      const rsi = computeRsi(hist, this.params.rsiWindow);
      const z = computeBollingerZ(hist, this.params.bbWindow, px);
      if (rsi > 68 || z > this.params.bbEntryZ) signal = -clamp((z - 0.5) * 0.55, 0.3, 1);
      else if (rsi < 32 || z < -this.params.bbEntryZ) signal = clamp((-z - 0.5) * 0.55, 0.3, 1);
    } else {
      // noise trader
      if (this.prng.chance(0.45)) signal = this.prng.nextRange(-0.7, 0.7);
    }

    if (Math.abs(signal) < 0.22) return;

    // Limit order count per speculator to prevent orderbook flooding
    if (book.getOwnerOpenOrders(this.id).length >= 2) {
      book.cancelByOwner(this.id);
    }

    const side = signal > 0 ? 'BUY' : 'SELL';
    const curPos = this.futPositions.get(spec.symbol)?.qty ?? 0;
    const isFlipping = (curPos > 0 && side === 'SELL') || (curPos < 0 && side === 'BUY');
    const unitMargin = px * spec.initialMarginRate;
    const maxContracts = Math.floor((this.cash * this.params.riskFraction) / Math.max(1, unitMargin));
    const maxSizeCap = this.params.subtype === 'noise' ? 6 : 24;
    let qty = Math.min(maxSizeCap, Math.max(1, Math.round(maxContracts * Math.abs(signal) * 0.40)));
    if (isFlipping) {
      qty = Math.min(Math.abs(curPos) + 2, qty);
    } else if (Math.abs(curPos) > maxSizeCap * 2) {
      return;
    }

    const aggressive = herding || (this.params.subtype === 'trend' && Math.abs(signal) > 0.65) || this.prng.chance(this.params.noiseAggression);
    if (aggressive) {
      exchange.submitFuturesOrder(this.id, spec.symbol, side, 'MARKET', qty);
    } else {
      const ref = side === 'BUY' ? (book.bestBid() ?? px) : (book.bestAsk() ?? px);
      const offset = (side === 'BUY' ? -1 : 1) * this.prng.nextRange(-0.001, 0.004) * px;
      exchange.submitFuturesOrder(this.id, spec.symbol, side, 'LIMIT', qty, ref + offset);
    }
  }
}

function avgTail(arr: readonly number[], window: number): number {
  const n = Math.min(arr.length, Math.max(1, window));
  let s = 0;
  for (let i = arr.length - n; i < arr.length; i++) s += arr[i];
  return s / n;
}

function breakoutSignal(arr: readonly number[], window: number, px: number): number {
  const n = Math.min(arr.length - 1, Math.max(3, window));
  if (n < 3) return 0;
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = arr.length - 1 - n; i < arr.length - 1; i++) {
    if (arr[i] > hi) hi = arr[i];
    if (arr[i] < lo) lo = arr[i];
  }
  if (px > hi) return 1;
  if (px < lo) return -1;
  return 0;
}

function computeRsi(arr: readonly number[], window: number): number {
  const n = Math.min(arr.length - 1, Math.max(4, window));
  if (n < 4) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = arr.length - n; i < arr.length; i++) {
    const d = arr[i] - arr[i - 1];
    if (d > 0) gains += d;
    else losses -= d;
  }
  if (losses < 1e-8) return gains > 0 ? 100 : 50;
  const rs = gains / losses;
  return 100 - 100 / (1 + rs);
}

function computeBollingerZ(arr: readonly number[], window: number, px: number): number {
  const n = Math.min(arr.length, Math.max(5, window));
  const mean = avgTail(arr, n);
  let varSum = 0;
  for (let i = arr.length - n; i < arr.length; i++) {
    const d = arr[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / n);
  if (std < 1e-6) return 0;
  return (px - mean) / std;
}
