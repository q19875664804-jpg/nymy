import { SimulationConfig } from '../types/index.js';
import { BaseAgent } from './base-agent.js';
import { ExchangeEngine } from '../exchange/exchange-engine.js';
import { SeededPRNG, safeDiv } from '../prng/seeded-prng.js';

/**
 * Role 3: Trader / Cash-and-Carry Arbitrageur Agent.
 * Computes theoretical Cost-of-Carry futures fair value:
 *   F_fair(T) = S + C_storage(T) + C_spoilage(T) + C_interest(T)
 * Executes paired real CLOB orders (Buy Spot + Short Futures on premium;
 * Sell Spot + Long Futures on discount) and unwinds on basis convergence.
 */
export class ArbitrageurAgent extends BaseAgent {
  readonly cfg: SimulationConfig;
  private readonly prng: SeededPRNG;

  constructor(id: string, cfg: SimulationConfig, prng: SeededPRNG) {
    super(id, 'ARBITRAGEUR', cfg.arbitrageurInitCash, cfg.arbitrageurInitInventory, 1);
    this.cfg = cfg;
    this.prng = prng;
  }

  /** Theoretical Cost-of-Carry price without hardcoding book prices. */
  computeFairFuturesPrice(spotPrice: number, daysToExpiry: number): number {
    const t = Math.max(0, daysToExpiry);
    const storageCost = this.cfg.dailyStorageFeePerTon * t;
    const spoilCost = spotPrice * this.cfg.dailySpoilageRate * t;
    const carryInterest = spotPrice * (this.cfg.marginDailyInterest * 0.65) * t;
    return spotPrice + storageCost + spoilCost + carryInterest;
  }

  onTick(day: number, exchange: ExchangeEngine): void {
    if (!this.alive) return;
    const spotBook = exchange.spotBook;
    const sBid = spotBook.bestBid() ?? spotBook.lastPrice;
    const sAsk = spotBook.bestAsk() ?? spotBook.lastPrice;
    const sMid = spotBook.midPrice();
    if (sMid <= 0) return;

    const contracts = exchange.getActiveContracts();
    for (const spec of contracts) {
      if (!this.prng.chance(0.68)) continue;
      const fBook = exchange.futBooks.get(spec.symbol)!;
      const fBid = fBook.bestBid() ?? fBook.lastPrice;
      const fAsk = fBook.bestAsk() ?? fBook.lastPrice;
      const daysLeft = Math.max(0, spec.expiryDay - day);
      const fairFromAsk = this.computeFairFuturesPrice(sAsk, daysLeft);
      const fairFromBid = this.computeFairFuturesPrice(sBid, daysLeft);
      const fairMid = this.computeFairFuturesPrice(sMid, daysLeft);

      // Tighter arb band as expiration approaches to naturally pull basis toward 0
      const entryBand = daysLeft <= 6 ? this.cfg.arbitrageurEntryEdgePct * 0.40 : this.cfg.arbitrageurEntryEdgePct;
      const curPos = this.futPositions.get(spec.symbol)?.qty ?? 0;

      // 1. Cash-and-Carry: Futures bid overpriced relative to executable spot ask + carry
      const carryEdge = safeDiv(fBid - fairFromAsk, Math.max(1, fairFromAsk), 0);
      const carryCostPct = this.cfg.spotFeeRate + this.cfg.futuresFeeRate;
      if (carryEdge > entryBand + carryCostPct && this.cash > sAsk * 4) {
        const maxBudget = this.cash * 0.20;
        const unitNeed = sAsk * (1 + spec.initialMarginRate * 1.15);
        const qty = Math.min(14, Math.floor(maxBudget / Math.max(1, unitNeed)));
        if (qty >= 2) {
          const maxSpotBuy = Math.min(sAsk * 1.003, fBid / (1 + carryCostPct + 0.002));
          const sRes = exchange.submitSpotOrder(this.id, 'BUY', 'LIMIT', qty, maxSpotBuy);
          if (sRes.filledQty >= 1) {
            exchange.submitFuturesOrder(this.id, spec.symbol, 'SELL', 'LIMIT', sRes.filledQty, Math.max(fairFromAsk * 1.001, fBid * 0.996));
          } else if (carryEdge > entryBand * 1.5 && this.cash > fBid * spec.initialMarginRate * 3) {
            exchange.submitFuturesOrder(this.id, spec.symbol, 'SELL', 'LIMIT', Math.min(10, qty), Math.max(fairMid * 1.002, fBid * 0.995));
          }
        }
        continue;
      }

      // 2. Reverse Cash-and-Carry: Futures ask underpriced relative to executable spot bid + carry
      const revEdge = safeDiv(fairFromBid - fAsk, Math.max(1, fairFromBid), 0);
      if (revEdge > entryBand + carryCostPct) {
        const avail = Math.floor(this.availableInventory);
        if (avail >= 2) {
          const qty = Math.min(14, avail);
          const minSpotSell = Math.max(sBid * 0.997, fAsk * (1 + carryCostPct + 0.002));
          const sRes = exchange.submitSpotOrder(this.id, 'SELL', 'LIMIT', qty, minSpotSell);
          if (sRes.filledQty >= 1) {
            exchange.submitFuturesOrder(this.id, spec.symbol, 'BUY', 'LIMIT', sRes.filledQty, Math.min(fairFromBid * 0.999, fAsk * 1.004));
          }
        } else if (revEdge > entryBand * 1.5 && this.cash > fAsk * spec.initialMarginRate * 3) {
          exchange.submitFuturesOrder(this.id, spec.symbol, 'BUY', 'LIMIT', 10, Math.min(fairMid * 0.998, fAsk * 1.005));
        }
        continue;
      }

      // 3. Passive arbitrageur quotes when the book is hollow / gapped far from fair value
      const curOpenArb = fBook.getOwnerOpenOrders(this.id);
      if (curOpenArb.length >= 2) fBook.cancelByOwner(this.id);
      const bestAskNow = fBook.bestAsk();
      const bestBidNow = fBook.bestBid();
      if ((bestAskNow == null || bestAskNow > fairFromAsk * (1 + entryBand * 1.6)) && this.cash > fairFromAsk * spec.initialMarginRate * 6) {
        const askPx = bestBidNow != null
          ? Math.max(bestBidNow + this.cfg.tickSize, fairFromAsk * (1 + entryBand))
          : fairFromAsk * (1 + entryBand);
        exchange.submitFuturesOrder(this.id, spec.symbol, 'SELL', 'LIMIT', 10, askPx);
      } else if ((bestBidNow == null || bestBidNow < fairFromBid * (1 - entryBand * 1.6)) && this.cash > fairFromBid * spec.initialMarginRate * 6) {
        const bidPx = bestAskNow != null
          ? Math.min(bestAskNow - this.cfg.tickSize, fairFromBid * (1 - entryBand))
          : fairFromBid * (1 - entryBand);
        exchange.submitFuturesOrder(this.id, spec.symbol, 'BUY', 'LIMIT', 10, bidPx);
      }

      // 4. Unwind converged arbitrage leg prior to expiry
      if (Math.abs(curPos) >= 2 && daysLeft > 3 && Math.abs(safeDiv(fBook.lastPrice - fairMid, fairMid, 0)) < this.cfg.arbitrageurUnwindEdgePct) {
        const take = Math.min(8, Math.abs(curPos));
        if (curPos < 0) {
          exchange.submitFuturesOrder(this.id, spec.symbol, 'BUY', 'LIMIT', take, fAsk, { reduceOnly: true });
          if (this.availableInventory >= take && sBid > 0) {
            exchange.submitSpotOrder(this.id, 'SELL', 'LIMIT', take, sBid);
          }
        } else {
          exchange.submitFuturesOrder(this.id, spec.symbol, 'SELL', 'LIMIT', take, fBid, { reduceOnly: true });
          if (this.cash > sAsk * take) {
            exchange.submitSpotOrder(this.id, 'BUY', 'LIMIT', take, sAsk);
          }
        }
      }
    }
  }
}
