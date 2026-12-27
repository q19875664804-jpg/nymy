import { SimulationConfig } from '../types/index.js';
import { BaseAgent } from './base-agent.js';
import { ExchangeEngine } from '../exchange/exchange-engine.js';
import { SeededPRNG, clamp } from '../prng/seeded-prng.js';

/**
 * Role 5: Finite-Capital Market Maker Agent with Inventory-Skewed Quoting.
 * - Quotes multi-level two-sided ladders on Spot CLOB and every active Futures CLOB.
 * - Shifts both bid & ask downward when net long > target (discouraging buys, encouraging sells)
 *   and upward when net short > target.
 * - Never acts as an infinite-capital or hardcoded anchor counterparty.
 */
export class MarketMakerAgent extends BaseAgent {
  readonly cfg: SimulationConfig;
  private readonly prng: SeededPRNG;

  constructor(id: string, cfg: SimulationConfig, prng: SeededPRNG) {
    super(id, 'MARKET_MAKER', cfg.marketMakerInitCash, cfg.marketMakerInitInventory, 1);
    this.cfg = cfg;
    this.prng = prng;
  }

  onTick(exchange: ExchangeEngine, recentSpotVol: number): void {
    if (!this.alive) return;

    // 1. Spot market two-sided inventory-skewed quotes
    this.quoteSpot(exchange, recentSpotVol);

    // 2. Active futures markets two-sided inventory-skewed quotes
    for (const spec of exchange.getActiveContracts()) {
      this.quoteFutures(exchange, spec.symbol, spec.initialMarginRate, recentSpotVol);
    }
  }

  private quoteSpot(exchange: ExchangeEngine, vol: number): void {
    const book = exchange.spotBook;
    book.cancelByOwner(this.id);

    const mid = book.midPrice();
    if (mid <= 0) return;

    // Inventory skew relative to target tons
    const invDelta = this.inventory - this.cfg.mmInventoryTargetTons;
    const skewPct = clamp(invDelta * this.cfg.mmSkewPerTon, -0.035, 0.035);
    const halfSpread = clamp(this.cfg.mmBaseSpreadPct * 0.5 + vol * 0.35, 0.0025, 0.025);
    const quoteCenter = mid * (1 - skewPct);

    const levels = 3;
    for (let lvl = 1; lvl <= levels; lvl++) {
      const step = halfSpread * lvl * 1.1;
      const bidPx = quoteCenter * (1 - step);
      const askPx = quoteCenter * (1 + step);
      const baseQty = Math.round((12 + lvl * 8) * this.prng.nextRange(0.85, 1.15));

      if (this.cash > bidPx * baseQty * 1.05 && this.inventory < this.cfg.mmInventoryTargetTons * 3.5) {
        exchange.submitSpotOrder(this.id, 'BUY', 'LIMIT', baseQty, bidPx);
      }
      if (this.availableInventory >= baseQty) {
        exchange.submitSpotOrder(this.id, 'SELL', 'LIMIT', baseQty, askPx);
      }
    }
  }

  private quoteFutures(exchange: ExchangeEngine, symbol: string, marginRate: number, vol: number): void {
    const book = exchange.futBooks.get(symbol);
    if (!book) return;
    book.cancelByOwner(this.id);

    const mid = book.midPrice();
    if (mid <= 0) return;

    const netPos = this.futPositions.get(symbol)?.qty ?? 0;
    const skewPct = clamp(netPos * this.cfg.mmSkewPerTon * 1.5, -0.04, 0.04);
    const halfSpread = clamp(this.cfg.mmBaseSpreadPct * 0.45 + vol * 0.32, 0.002, 0.022);
    const quoteCenter = mid * (1 - skewPct);

    const levels = 3;
    for (let lvl = 1; lvl <= levels; lvl++) {
      const step = halfSpread * lvl * 1.05;
      const bidPx = quoteCenter * (1 - step);
      const askPx = quoteCenter * (1 + step);
      const baseQty = Math.round((10 + lvl * 6) * this.prng.nextRange(0.85, 1.15));
      const unitMargin = mid * marginRate * 1.1;

      if (this.cash > unitMargin * baseQty && netPos < 320) {
        exchange.submitFuturesOrder(this.id, symbol, 'BUY', 'LIMIT', baseQty, bidPx);
      }
      if (this.cash > unitMargin * baseQty && netPos > -320) {
        exchange.submitFuturesOrder(this.id, symbol, 'SELL', 'LIMIT', baseQty, askPx);
      }
    }
  }
}
