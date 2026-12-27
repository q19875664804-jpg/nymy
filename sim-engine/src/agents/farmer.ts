import { MarketNewsEvent, SeasonPhase, SimulationConfig } from '../types/index.js';
import { BaseAgent } from './base-agent.js';
import { ExchangeEngine } from '../exchange/exchange-engine.js';
import { MonetarySystem } from '../economy/monetary-system.js';
import { SeededPRNG, clamp, safeDiv } from '../prng/seeded-prng.js';

/**
 * Role 1: Farmer / Producer Agent.
 * - Planting (D1–D40): adapts acreage from prior-season ROI; takes capped interest-bearing agricultural loan if short cash.
 * - Growing (D41–D140): establishes profit-tiered short hedge (20%–90%) on harvest-month futures; unwinds excess if weather cuts yield.
 * - Harvest (D141–D190): receives daily physical grain yield, sells batches on Spot CLOB, unwinds matching hedge, repays debt.
 * - Bankruptcy: insolvent farmers pause & leave land fallow until industry profitability recovers.
 */
export class FarmerAgent extends BaseAgent {
  readonly cfg: SimulationConfig;
  private readonly prng: SeededPRNG;

  acreage: number;
  plantedAcreage = 0;
  costPerTon: number;
  estimatedYield = 0;
  remainingHarvestToDeliver = 0;
  seasonCostOutlay = 0;
  seasonRevenue = 0;
  lastSeasonROI = 0.15;
  fallow = false;
  bankruptcyCount = 0;
  reentryCount = 0;

  private hedgeSymbol: string | null = null;
  private plantedThisYear = false;
  private harvestPerDay = 0;
  private perceivedYieldMult = 1.0;

  constructor(
    id: string,
    cfg: SimulationConfig,
    prng: SeededPRNG,
    initialInventory: number
  ) {
    super(id, 'FARMER', cfg.farmerInitCash, initialInventory, 1);
    this.cfg = cfg;
    this.prng = prng;
    this.acreage = cfg.farmerBaseAcreage * prng.nextRange(0.85, 1.15);
    this.costPerTon = cfg.basePlantingCost * prng.nextRange(0.95, 1.05);
  }

  onNewSeasonDay(
    day: number,
    dayOfYear: number,
    season: SeasonPhase,
    trueYieldMult: number,
    latestNews: MarketNewsEvent | null,
    avgIndustryROI: number,
    exchange: ExchangeEngine,
    monetary: MonetarySystem
  ): void {
    // Allow fallow/bankrupt farm land to be taken over by a new farmer when industry ROI recovers
    if (this.fallow) {
      if (dayOfYear === 1 && avgIndustryROI > 0.08) {
        const seedCap = monetary.allocateSpawnCapital([this], this.cfg.farmerInitCash * 0.7);
        if (seedCap > 0) {
          this.cash += seedCap;
          this.loanBalance = 0;
          this.fallow = false;
          this.alive = true;
          this.acreage = this.cfg.farmerBaseAcreage * this.prng.nextRange(0.8, 1.05);
          this.lastSeasonROI = avgIndustryROI;
          this.reentryCount++;
        }
      }
      return;
    }

    // Track perceived yield with idiosyncratic noise
    if (latestNews) {
      this.perceivedYieldMult = clamp(
        latestNews.trueYieldEstimate + this.prng.nextGaussian(0, 0.04),
        this.cfg.yieldMin,
        this.cfg.yieldMax
      );
    } else if (season === 'HARVEST') {
      this.perceivedYieldMult = trueYieldMult;
    }

    // Daily bank loan interest payment (closed-loop into treasury)
    if (this.loanBalance > 0) {
      const interest = this.loanBalance * this.cfg.bankLoanDailyInterest;
      const paid = monetary.collectToTreasury(this, interest, 'interest');
      if (paid < interest) this.loanBalance += (interest - paid);
    }

    // Planting Day 1 of agricultural year
    if (dayOfYear === 1) {
      if (this.plantedThisYear) {
        this.lastSeasonROI = clamp(safeDiv(this.seasonRevenue - this.seasonCostOutlay, Math.max(1, this.seasonCostOutlay), 0), -0.8, 2.5);
      }
      this.plantedThisYear = true;
      this.seasonRevenue = 0;

      // Adapt acreage based on previous season ROI
      const mult = clamp(1 + this.lastSeasonROI * 0.35, 0.65, 1.35);
      this.acreage = clamp(this.acreage * (0.65 + 0.35 * mult), this.cfg.farmerBaseAcreage * 0.55, this.cfg.farmerBaseAcreage * 1.45);
      this.plantedAcreage = this.acreage;

      const plannedOutput = this.plantedAcreage * this.cfg.farmerBaseYieldPerAcre;
      const requiredCash = plannedOutput * this.costPerTon;
      this.seasonCostOutlay = requiredCash;

      // Borrow from agricultural bank (strictly funded by macro treasury) if cash short
      if (this.cash < requiredCash) {
        const shortfall = requiredCash - this.cash;
        const maxLoan = Math.max(0, this.initialCapital * this.cfg.farmerMaxLoanRatio - this.loanBalance);
        const borrowAmt = Math.min(shortfall, maxLoan);
        if (borrowAmt > 0) {
          const disbursed = monetary.disburseFromTreasury(this, borrowAmt);
          this.loanBalance += disbursed;
        }
        // Scale down acreage if still short of cash
        if (this.cash < requiredCash) {
          const affordRatio = clamp(safeDiv(this.cash, requiredCash, 0), 0.15, 1.0);
          this.plantedAcreage *= affordRatio;
          this.seasonCostOutlay = this.plantedAcreage * this.cfg.farmerBaseYieldPerAcre * this.costPerTon;
        }
      }

      monetary.collectToTreasury(this, this.seasonCostOutlay, 'planting');
      this.estimatedYield = this.plantedAcreage * this.cfg.farmerBaseYieldPerAcre * this.perceivedYieldMult;
      this.remainingHarvestToDeliver = this.plantedAcreage * this.cfg.farmerBaseYieldPerAcre * trueYieldMult;
      this.harvestPerDay = this.remainingHarvestToDeliver / 50; // 50 harvest days (D141–D190)

      // Pick the futures contract expiring closest to harvest (around day + 180)
      const targetExpiry = day + 180;
      const active = exchange.getActiveContracts();
      this.hedgeSymbol = active.reduce((best, c) =>
        Math.abs(c.expiryDay - targetExpiry) < Math.abs(best.expiryDay - targetExpiry) ? c : best,
        active[active.length - 1]
      ).symbol;
    }

    // Growing season: keep estimated yield updated
    if (season === 'GROWING') {
      const actualTotal = this.plantedAcreage * this.cfg.farmerBaseYieldPerAcre * trueYieldMult;
      this.remainingHarvestToDeliver = actualTotal;
      this.harvestPerDay = actualTotal / 50;
      this.estimatedYield = this.plantedAcreage * this.cfg.farmerBaseYieldPerAcre * this.perceivedYieldMult;
    }

    // Harvest season: deliver daily physical yield into farmer warehouse
    if (season === 'HARVEST' && this.remainingHarvestToDeliver > 0) {
      const take = Math.min(this.remainingHarvestToDeliver, Math.max(0.5, this.harvestPerDay));
      this.inventory += take;
      this.remainingHarvestToDeliver = Math.max(0, this.remainingHarvestToDeliver - take);
      if (this.inventory > this.cfg.farmerStorageCap) {
        // Excess beyond silo cap suffers forced extra spoilage pressure on next sell
        this.inventory = this.cfg.farmerStorageCap + (this.inventory - this.cfg.farmerStorageCap) * 0.99;
      }
    }

    // Repay debt when holding surplus cash after harvest
    if ((season === 'HARVEST' || season === 'OFF_SEASON') && this.loanBalance > 0 && this.cash > this.initialCapital * 0.35) {
      const repay = Math.min(this.loanBalance, this.cash - this.initialCapital * 0.25);
      if (repay > 0) {
        const paid = monetary.collectToTreasury(this, repay, 'loan_repay');
        this.loanBalance = Math.max(0, this.loanBalance - paid);
      }
    }

    // Insolvency check
    const spotPx = exchange.spotBook.lastPrice;
    const eq = this.getTotalEquity(spotPx, exchange.getFuturesMarks());
    if (eq < -this.initialCapital * 0.10 || (this.cash < 200 && this.inventory < 1 && this.remainingHarvestToDeliver <= 0 && this.loanBalance > this.initialCapital * 0.6)) {
      this.fallow = true;
      this.alive = false;
      this.bankruptcyCount++;
      exchange.spotBook.cancelByOwner(this.id);
      for (const c of exchange.getActiveContracts()) {
        exchange.futBooks.get(c.symbol)?.cancelByOwner(this.id);
      }
    }
  }

  onTick(
    day: number,
    season: SeasonPhase,
    exchange: ExchangeEngine
  ): void {
    if (this.fallow || !this.alive) return;

    const spotBook = exchange.spotBook;
    const spotPx = spotBook.lastPrice;

    // 1. Growing-season profit-tiered futures short hedging (20%–90%)
    if (season === 'GROWING' && this.prng.chance(0.18)) {
      const active = exchange.getActiveContracts();
      const targetSym = this.hedgeSymbol && exchange.contracts.get(this.hedgeSymbol)?.active
        ? this.hedgeSymbol
        : active[active.length - 1]?.symbol;
      if (targetSym) {
        const fBook = exchange.futBooks.get(targetSym)!;
        const futPx = fBook.bestBid() ?? fBook.lastPrice;
        const profitPct = safeDiv(futPx - this.costPerTon, this.costPerTon, 0);
        let hedgeRatio = 0;
        if (profitPct > 0.04) {
          hedgeRatio = clamp(0.20 + (profitPct - 0.04) * 2.2, 0.20, 0.90);
        }
        const targetShort = Math.floor(this.estimatedYield * hedgeRatio * 0.25); // cap hedge size relative to book depth
        const curPos = this.futPositions.get(targetSym)?.qty ?? 0;
        const curShort = curPos < 0 ? Math.abs(curPos) : 0;

        if (targetShort > curShort + 4) {
          const addQty = Math.min(18, targetShort - curShort);
          const px = fBook.bestBid() != null ? Math.max(fBook.bestBid()!, futPx * 0.996) : futPx;
          exchange.submitFuturesOrder(this.id, targetSym, 'SELL', 'LIMIT', addQty, px);
        } else if (curShort > targetShort + 6) {
          // Weather shock cut expected yield or profit shrank — unwind excess short hedge
          const cutQty = Math.min(16, curShort - targetShort);
          exchange.submitFuturesOrder(this.id, targetSym, 'BUY', 'MARKET', cutQty, undefined, { reduceOnly: true });
        }
      }
    }

    // 2. Physical grain selling on Spot CLOB (paced daily target ~4–9t/day across the year, faster in harvest & high prices)
    const avail = Math.floor(this.availableInventory);
    if (avail >= 2) {
      const capPressure = safeDiv(this.inventory, this.cfg.farmerStorageCap, 0);
      const priceBoost = spotPx > this.costPerTon * 1.25 ? 1.45 : spotPx > this.costPerTon * 1.08 ? 1.15 : spotPx < this.costPerTon * 0.90 ? 0.55 : 0.90;
      const dailyTargetRate = season === 'HARVEST' ? 0.0085 : season === 'OFF_SEASON' ? 0.0055 : 0.0040;
      const perTickProb = clamp((season === 'HARVEST' ? 0.22 : 0.14) * priceBoost * (1 + capPressure * 0.8), 0.04, 0.45);

      if (this.prng.chance(perTickProb)) {
        if (spotBook.getOwnerOpenOrders(this.id).length >= 2) {
          spotBook.cancelByOwner(this.id, 'SELL');
        }
        const rawBatch = Math.max(1, Math.round(avail * dailyTargetRate * (1 + capPressure) * priceBoost + this.prng.nextRange(0.5, 2.5)));
        const batch = Math.max(1, Math.min(avail, Math.min(12, rawBatch)));
        const useMarket = capPressure > 0.85 || spotPx > this.costPerTon * 1.30;
        const ba = spotBook.bestAsk() ?? spotPx;
        const bb = spotBook.bestBid() ?? spotPx;
        const reserveFloor = capPressure > 0.78 ? bb * 0.995 : Math.max(bb * 0.997, this.costPerTon * 0.84);
        const limitPx = Math.max(reserveFloor, (bb + ba) * 0.5 + this.prng.nextRange(-0.004, 0.006) * spotPx);
        const res = useMarket
          ? exchange.submitSpotOrder(this.id, 'SELL', 'MARKET', batch)
          : exchange.submitSpotOrder(this.id, 'SELL', 'LIMIT', batch, limitPx);
        if (res.filledQty > 0) {
          this.seasonRevenue += res.filledQty * res.avgPrice;
          if (season === 'HARVEST' || season === 'OFF_SEASON') {
            for (const [sym, pos] of this.futPositions) {
              if (pos.qty < 0) {
                const closeQ = Math.min(Math.abs(pos.qty), res.filledQty);
                exchange.submitFuturesOrder(this.id, sym, 'BUY', 'MARKET', closeQ, undefined, { reduceOnly: true });
                break;
              }
            }
          }
        }
      }
    }

    // Periodically cancel stale harvest-hedge quotes approaching expiry
    const front = exchange.getFrontContract();
    if (day >= front.expiryDay - 2) {
      const fPos = this.futPositions.get(front.symbol);
      if (fPos && fPos.qty < 0 && this.availableInventory < Math.abs(fPos.qty) * 0.5) {
        exchange.submitFuturesOrder(this.id, front.symbol, 'BUY', 'MARKET', Math.min(12, Math.abs(fPos.qty)), undefined, { reduceOnly: true });
      }
    }
  }
}
