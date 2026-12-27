import { MarketNewsEvent, SeasonPhase, SimulationConfig } from '../types/index.js';
import { SeededPRNG, clamp, round2, safeDiv } from '../prng/seeded-prng.js';

export interface TradeParityResult {
  intlRefPrice: number;
  importTriggerPrice: number;
  exportTriggerPrice: number;
  shouldImport: boolean;
  shouldExport: boolean;
  suggestedImportQty: number;
  suggestedExportQty: number;
}

/**
 * Layer 1: Exogenous World & Macro Environment Engine.
 * Manages agricultural calendar, weather/yield shocks, public news stream,
 * double-logistic elastic terminal demand, physical spoilage, and trade parity.
 */
export class WorldEngine {
  readonly cfg: SimulationConfig;
  private readonly prng: SeededPRNG;

  rainfallIndex = 0.5;
  droughtIndex = 0.1;
  pestIndex = 0.05;
  trueYieldMultiplier = 1.0;
  intlRefPrice: number;

  private newsSeq = 1;
  readonly newsLog: MarketNewsEvent[] = [];

  constructor(cfg: SimulationConfig, prng: SeededPRNG) {
    this.cfg = cfg;
    this.prng = prng;
    this.intlRefPrice = cfg.intlRefInit;
  }

  getYear(day: number): number {
    return Math.floor((day - 1) / this.cfg.daysPerYear) + 1;
  }

  getDayOfYear(day: number): number {
    return ((day - 1) % this.cfg.daysPerYear) + 1;
  }

  getSeason(day: number): SeasonPhase {
    const d = this.getDayOfYear(day);
    if (d <= 40) return 'PLANTING';
    if (d <= 140) return 'GROWING';
    if (d <= 190) return 'HARVEST';
    return 'OFF_SEASON';
  }

  /** Called at the start of every trading day. */
  onDayStart(day: number, currentTick: number): MarketNewsEvent | null {
    const dayOfYear = this.getDayOfYear(day);
    const season = this.getSeason(day);

    // 1. Evolve international reference price (mean-reverting geometric random walk)
    const drift = this.cfg.intlRefMeanRev * safeDiv(this.cfg.intlRefMean - this.intlRefPrice, this.cfg.intlRefMean);
    const shock = this.prng.nextGaussian(0, this.cfg.intlRefVol);
    const nextIntl = this.intlRefPrice * (1 + drift + shock);
    this.intlRefPrice = round2(clamp(nextIntl, this.cfg.basePlantingCost * 0.72, this.cfg.basePlantingCost * 2.15));

    // 2. Start of a new agricultural year resets weather & crop yield outlook
    if (dayOfYear === 1) {
      this.rainfallIndex = clamp(0.52 + this.prng.nextGaussian(0, 0.08), 0.15, 0.90);
      this.droughtIndex = clamp(0.12 + this.prng.nextGaussian(0, 0.05), 0.0, 0.45);
      this.pestIndex = clamp(0.05 + this.prng.nextGaussian(0, 0.02), 0.0, 0.25);
      this.trueYieldMultiplier = this.computeYieldMultiplier();
      return this.publishNews(day, currentTick, season, 0, 0, '新季播种开局，土壤墒情接近常年均值');
    }

    // 3. Weather evolution & occasional shocks during growing season (D41–D140)
    let newsEvent: MarketNewsEvent | null = null;
    if (season === 'GROWING') {
      const rainStep = 0.04 * (0.50 - this.rainfallIndex) + this.prng.nextGaussian(0, 0.045);
      this.rainfallIndex = clamp(this.rainfallIndex + rainStep, 0.05, 0.98);

      const droughtTarget = clamp(0.65 - this.rainfallIndex, 0, 0.95);
      this.droughtIndex = clamp(
        this.droughtIndex * 0.85 + droughtTarget * 0.15 + this.prng.nextGaussian(0, 0.03),
        0,
        0.95
      );
      this.pestIndex = clamp(
        this.pestIndex * 0.88 + this.prng.nextGaussian(0.008, 0.022),
        0,
        0.85
      );

      let dDelta = 0;
      let pDelta = 0;
      let headline = '';

      if (this.prng.chance(this.cfg.weatherShockProb)) {
        const roll = this.prng.next();
        if (roll < 0.36) {
          dDelta = this.prng.nextRange(0.10, 0.26);
          this.droughtIndex = clamp(this.droughtIndex + dDelta, 0, 0.95);
          this.rainfallIndex = clamp(this.rainfallIndex - dDelta * 0.55, 0.05, 0.95);
          headline = dDelta > 0.18 ? '主产区遭遇严重干旱预警' : '主产区出现阶段性旱情';
        } else if (roll < 0.66) {
          const bonus = this.prng.nextRange(0.08, 0.20);
          this.rainfallIndex = clamp(this.rainfallIndex + bonus, 0.1, 0.95);
          this.droughtIndex = clamp(this.droughtIndex - bonus * 0.65, 0, 0.95);
          dDelta = -bonus * 0.65;
          headline = '主产区迎来充沛降雨，墒情明显改善';
        } else if (roll < 0.88) {
          pDelta = this.prng.nextRange(0.08, 0.22);
          this.pestIndex = clamp(this.pestIndex + pDelta, 0, 0.85);
          headline = '局部产区报告病虫害蔓延风险';
        } else {
          pDelta = -this.prng.nextRange(0.05, 0.12);
          this.pestIndex = clamp(this.pestIndex + pDelta, 0, 0.85);
          headline = '农技站完成飞防消杀，虫害得到遏制';
        }
      }

      this.trueYieldMultiplier = this.computeYieldMultiplier();

      if (headline || dayOfYear % 20 === 0) {
        newsEvent = this.publishNews(
          day,
          currentTick,
          season,
          dDelta,
          pDelta,
          headline || `生长期作物苗情巡检：单产预期 ${(this.trueYieldMultiplier * 100).toFixed(1)}%`
        );
      }
    } else if (season === 'HARVEST' && (dayOfYear === 141 || dayOfYear === 165)) {
      newsEvent = this.publishNews(
        day,
        currentTick,
        season,
        0,
        0,
        `收获季实割进度通报：确认单产倍率 ${(this.trueYieldMultiplier * 100).toFixed(1)}%`
      );
    }

    return newsEvent;
  }

  private computeYieldMultiplier(): number {
    // Optimal rainfall around 0.52; droughts and pests drag yield down sharply.
    const rainPenalty = Math.abs(this.rainfallIndex - 0.52) * 0.42;
    const droughtPenalty = this.droughtIndex * 0.34;
    const pestPenalty = this.pestIndex * 0.25;
    const raw = 1.24 - rainPenalty - droughtPenalty - pestPenalty;
    return Math.round(clamp(raw, this.cfg.yieldMin, this.cfg.yieldMax) * 1000) / 1000;
  }

  private publishNews(
    day: number,
    tick: number,
    season: SeasonPhase,
    droughtDelta: number,
    pestDelta: number,
    headline: string
  ): MarketNewsEvent {
    const ev: MarketNewsEvent = {
      newsId: this.newsSeq++,
      day,
      publishedTick: tick,
      season,
      trueYieldEstimate: this.trueYieldMultiplier,
      droughtDelta: Math.round(droughtDelta * 1000) / 1000,
      pestDelta: Math.round(pestDelta * 1000) / 1000,
      headline,
    };
    this.newsLog.push(ev);
    if (this.newsLog.length > 200) this.newsLog.shift();
    return ev;
  }

  /**
   * Double-Logistic elastic terminal demand curve f_D(S / P_cost).
   * - S/P_cost ∈ [1.0, 1.5]: steady around 1.0x
   * - S/P_cost > 2.0: cliff demand destruction toward demandHighFloor
   * - S/P_cost < 0.9: excess substitution buying up to 1.0 + demandLowBoost
   */
  computeElasticDemandMultiplier(spotPrice: number): number {
    const r = clamp(safeDiv(spotPrice, this.cfg.basePlantingCost, 1.0), 0.1, 6.0);
    const highSig = 1 / (1 + Math.exp(clamp(this.cfg.demandHighSlope * (r - this.cfg.demandHighCenter), -30, 30)));
    const highFactor = this.cfg.demandHighFloor + (1 - this.cfg.demandHighFloor) * highSig;
    const lowSig = 1 / (1 + Math.exp(clamp(this.cfg.demandLowSlope * (r - this.cfg.demandLowCenter), -30, 30)));
    const lowBoost = 1 + this.cfg.demandLowBoost * lowSig;
    return clamp(highFactor * lowBoost, this.cfg.demandHighFloor, 1 + this.cfg.demandLowBoost);
  }

  /**
   * Evaluates import/export parity bounds against the international reference price.
   */
  evaluateTradeParity(spotPrice: number): TradeParityResult {
    const importTriggerPrice = round2(this.intlRefPrice + this.cfg.intlFreight + this.cfg.importTariff);
    const exportTriggerPrice = round2(Math.max(1, this.intlRefPrice - this.cfg.intlFreight));
    const shouldImport = spotPrice > importTriggerPrice;
    const shouldExport = spotPrice < exportTriggerPrice;

    let suggestedImportQty = 0;
    if (shouldImport) {
      const edgePct = safeDiv(spotPrice - importTriggerPrice, importTriggerPrice, 0);
      suggestedImportQty = Math.min(
        this.cfg.maxDailyImportQty,
        Math.max(2, Math.round(this.cfg.maxDailyImportQty * clamp(edgePct * 8, 0.2, 1.0)))
      );
    }

    let suggestedExportQty = 0;
    if (shouldExport) {
      const edgePct = safeDiv(exportTriggerPrice - spotPrice, exportTriggerPrice, 0);
      suggestedExportQty = Math.min(
        this.cfg.maxDailyExportQty,
        Math.max(2, Math.round(this.cfg.maxDailyExportQty * clamp(edgePct * 8, 0.2, 1.0)))
      );
    }

    return {
      intlRefPrice: this.intlRefPrice,
      importTriggerPrice,
      exportTriggerPrice,
      shouldImport,
      shouldExport,
      suggestedImportQty,
      suggestedExportQty,
    };
  }

  /** Applies daily physical spoilage rate and returns spoiled quantity. */
  computeDailySpoilage(inventoryQty: number): number {
    if (!Number.isFinite(inventoryQty) || inventoryQty <= 0) return 0;
    const loss = inventoryQty * this.cfg.dailySpoilageRate;
    return Math.min(inventoryQty, Math.round(loss * 1000) / 1000);
  }
}
