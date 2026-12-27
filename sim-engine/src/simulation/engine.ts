import {
  AcceptanceReport,
  DailyMarketRecord,
  SimulationConfig,
  SpeculatorSubtype,
} from '../types/index.js';
import { SeededPRNG, clamp, round2, safeDiv } from '../prng/seeded-prng.js';
import { WorldEngine } from '../world/world-engine.js';
import { MonetarySystem } from '../economy/monetary-system.js';
import { ExchangeEngine } from '../exchange/exchange-engine.js';
import { BaseAgent, mutateSpeculatorParams } from '../agents/base-agent.js';
import { FarmerAgent } from '../agents/farmer.js';
import { ProcessorAgent } from '../agents/processor.js';
import { ArbitrageurAgent } from '../agents/arbitrageur.js';
import { SpeculatorAgent } from '../agents/speculator.js';
import { MarketMakerAgent } from '../agents/market-maker.js';
import { buildAcceptanceReport } from './metrics.js';

export interface SimulationRunOutput {
  records: DailyMarketRecord[];
  report: AcceptanceReport;
}

/**
 * Orchestrates the four decoupled layers across multi-year trading calendars:
 *   1. World & Macro Engine
 *   2. Exchange & CLOB Risk Engine
 *   3. Five-Role Multi-Agent Ecosystem
 *   4. Closed-Loop M2 Monetary System
 */
export class SimulationEngine {
  readonly cfg: SimulationConfig;
  readonly prng: SeededPRNG;
  readonly world: WorldEngine;
  readonly monetary: MonetarySystem;
  readonly exchange: ExchangeEngine;

  readonly agentsById = new Map<string, BaseAgent>();
  readonly allAgents: BaseAgent[] = [];
  readonly farmers: FarmerAgent[] = [];
  readonly processors: ProcessorAgent[] = [];
  readonly arbitrageurs: ArbitrageurAgent[] = [];
  readonly speculators: SpeculatorAgent[] = [];
  readonly marketMakers: MarketMakerAgent[] = [];

  private readonly futPriceHistory = new Map<string, number[]>();
  private readonly spotDailyReturns: number[] = [];
  private specSeq = 1;
  private specBankruptcies = 0;
  private specSpawns = 0;
  private globalTick = 0;
  private lastSpotClose: number;
  private lastDailyConsumption = 100;

  constructor(cfg: SimulationConfig) {
    this.cfg = cfg;
    this.prng = new SeededPRNG(cfg.seed);
    this.world = new WorldEngine(cfg, this.prng);
    this.monetary = new MonetarySystem(cfg);
    this.exchange = new ExchangeEngine(cfg, this.monetary, this.agentsById);
    this.lastSpotClose = cfg.initialSpotPrice;

    this.initializeAgents();
    this.monetary.initializeBaseline(this.allAgents);

    // Seed initial futures price histories so speculator indicators warm up cleanly
    for (const spec of this.exchange.getActiveContracts()) {
      const arr: number[] = [];
      for (let i = 0; i < 45; i++) {
        arr.push(round2(cfg.initialSpotPrice * (1 + this.prng.nextGaussian(0, 0.004))));
      }
      this.futPriceHistory.set(spec.symbol, arr);
    }
  }

  private registerAgent(ag: BaseAgent): void {
    this.agentsById.set(ag.id, ag);
    this.allAgents.push(ag);
  }

  private initializeAgents(): void {
    // Carryover stock at Day 1 keeps the market supplied through D1–D140 (~14,000t consumed) before first harvest
    const farmerCarryover = 960;
    for (let i = 0; i < this.cfg.farmerCount; i++) {
      const f = new FarmerAgent(`F${i + 1}`, this.cfg, this.prng, Math.round(farmerCarryover * this.prng.nextRange(0.85, 1.15)));
      this.farmers.push(f);
      this.registerAgent(f);
    }
    for (let i = 0; i < this.cfg.processorCount; i++) {
      const p = new ProcessorAgent(`P${i + 1}`, this.cfg, this.prng);
      this.processors.push(p);
      this.registerAgent(p);
    }
    for (let i = 0; i < this.cfg.arbitrageurCount; i++) {
      const a = new ArbitrageurAgent(`A${i + 1}`, this.cfg, this.prng);
      this.arbitrageurs.push(a);
      this.registerAgent(a);
    }
    for (let i = 0; i < this.cfg.marketMakerCount; i++) {
      const m = new MarketMakerAgent(`MM${i + 1}`, this.cfg, this.prng);
      this.marketMakers.push(m);
      this.registerAgent(m);
    }

    // 20% fundamental, 40% trend, 20% mean_reversion, 20% noise
    for (let i = 0; i < this.cfg.speculatorCount; i++) {
      const ratio = i / Math.max(1, this.cfg.speculatorCount);
      const subtype: SpeculatorSubtype =
        ratio < 0.20 ? 'fundamental' :
        ratio < 0.60 ? 'trend' :
        ratio < 0.80 ? 'mean_reversion' :
        'noise';
      const params = SpeculatorAgent.sampleRandomParams(subtype, this.prng);
      const s = new SpeculatorAgent(`S${this.specSeq++}`, this.cfg, this.prng, this.cfg.speculatorInitCash, params, 1);
      this.speculators.push(s);
      this.registerAgent(s);
    }
  }

  private getTotalMarketInventory(): number {
    let total = 0;
    for (const a of this.allAgents) {
      if (a.role === 'STATE_RESERVE' || a.role === 'EXTERNAL_TRADE') continue;
      total += a.inventory;
    }
    return total;
  }

  private computeRecentSpotVolatility(): number {
    const n = this.spotDailyReturns.length;
    if (n < 5) return 0.012;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.spotDailyReturns[i];
    const mean = sum / n;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = this.spotDailyReturns[i] - mean;
      v += d * d;
    }
    return clamp(Math.sqrt(v / n), 0.004, 0.08);
  }

  private computeAverageFarmerROI(): number {
    let sum = 0;
    let cnt = 0;
    for (const f of this.farmers) {
      if (!f.fallow) {
        sum += f.lastSeasonROI;
        cnt++;
      }
    }
    return cnt > 0 ? sum / cnt : 0;
  }

  run(): SimulationRunOutput {
    const startMs = Date.now();
    const records: DailyMarketRecord[] = [];
    let minCircM2 = Infinity;
    let maxCircM2 = -Infinity;

    for (let day = 1; day <= this.cfg.totalDays; day++) {
      const year = this.world.getYear(day);
      const dayOfYear = this.world.getDayOfYear(day);
      const season = this.world.getSeason(day);

      // ----- DAY START -----
      this.exchange.onDayStart(day, this.globalTick);
      const news = this.world.onDayStart(day, this.globalTick);

      // 1. Storage fees, physical spoilage & margin carry interest (closed-loop)
      for (const ag of this.allAgents) {
        if (!ag.alive) continue;
        if (ag.role === 'FARMER' || ag.role === 'PROCESSOR' || ag.role === 'ARBITRAGEUR' || ag.role === 'MARKET_MAKER') {
          if (ag.inventory > 0) {
            const spoil = this.world.computeDailySpoilage(ag.inventory);
            const freeInv = Math.max(0, ag.inventory - ag.frozenInventory);
            ag.inventory = Math.max(0, ag.inventory - Math.min(freeInv, spoil));
            const stFee = ag.inventory * this.cfg.dailyStorageFeePerTon;
            this.monetary.collectToTreasury(ag, stFee, 'storage');
          }
        }
        const lockedM = ag.getLockedFuturesMargin();
        if (lockedM > 0) {
          this.monetary.collectToTreasury(ag, lockedM * this.cfg.marginDailyInterest, 'interest');
        }
      }
      // State reserve grain ages slowly as well
      const resSpoil = this.world.computeDailySpoilage(this.exchange.reserveAgent.inventory) * 0.25;
      this.exchange.reserveAgent.inventory = Math.max(0, this.exchange.reserveAgent.inventory - resSpoil);

      // 2. Farmer seasonal events (planting, weather yield update, daily harvest, debt service)
      const avgFarmerROI = this.computeAverageFarmerROI();
      for (const f of this.farmers) {
        f.onNewSeasonDay(
          day,
          dayOfYear,
          season,
          this.world.trueYieldMultiplier,
          news,
          avgFarmerROI,
          this.exchange,
          this.monetary
        );
      }

      // 3. Processor daily crush & elastic terminal consumption
      let dailyConsumed = 0;
      for (const p of this.processors) {
        dailyConsumed += p.runDailyCrush(this.world, this.exchange, this.monetary);
      }
      if (dailyConsumed > 0) {
        this.lastDailyConsumption = this.lastDailyConsumption * 0.8 + dailyConsumed * 0.2;
      }

      const recentVol = this.computeRecentSpotVolatility();
      const totalInvBefore = this.getTotalMarketInventory();
      const stuDaysStart = safeDiv(totalInvBefore, Math.max(10, this.lastDailyConsumption), 60);

      // Ensure MM quotes exist before trade valve / reserve intervention
      for (const mm of this.marketMakers) mm.onTick(this.exchange, recentVol);

      // 4. Import / Export Parity Valve & State Reserve Bureau
      const parity = this.world.evaluateTradeParity(this.exchange.spotBook.lastPrice);
      const { imported, exported } = this.exchange.runExternalTradeValve(
        parity.shouldImport ? parity.suggestedImportQty : 0,
        parity.shouldExport ? parity.suggestedExportQty : 0
      );
      this.exchange.runStateReserveIntervention(stuDaysStart);

      // ----- INTRADAY TICKS -----
      for (let t = 0; t < this.cfg.ticksPerDay; t++) {
        this.globalTick++;
        this.exchange.setCurrentTick(this.globalTick);

        // Market Makers refresh two-sided inventory-skewed quotes
        const mmOrder = this.prng.shuffle([...this.marketMakers]);
        for (const mm of mmOrder) {
          if (t % 2 === 0 || this.prng.chance(0.45)) mm.onTick(this.exchange, recentVol);
        }

        // Physical participants (Farmers & Processors)
        if (t % 2 === 0) {
          const fOrder = this.prng.shuffle([...this.farmers]);
          for (const f of fOrder) f.onTick(day, season, this.exchange);
        }
        const pOrder = this.prng.shuffle([...this.processors]);
        for (const p of pOrder) {
          if (t % 2 === 1 || p.inventory < p.baseDailyCapacity * this.cfg.processorEmergencyStockDays) {
            p.onTick(this.exchange);
          }
        }

        // Arbitrageurs enforce Cost-of-Carry & basis convergence naturally via real CLOB orders
        const arbOrder = this.prng.shuffle([...this.arbitrageurs]);
        for (const a of arbOrder) a.onTick(day, this.exchange);

        // Record latest futures tick prices for speculator technical indicators
        for (const spec of this.exchange.getActiveContracts()) {
          let arr = this.futPriceHistory.get(spec.symbol);
          if (!arr) {
            arr = [];
            this.futPriceHistory.set(spec.symbol, arr);
          }
          const b = this.exchange.futBooks.get(spec.symbol)!;
          arr.push(b.lastPrice);
          if (arr.length > 80) arr.shift();
        }

        // Speculators (heterogeneous futures-only traders)
        const liveSpecs = this.speculators.filter(s => s.alive);
        this.prng.shuffle(liveSpecs);
        const curStu = safeDiv(this.getTotalMarketInventory(), Math.max(10, this.lastDailyConsumption), stuDaysStart);
        for (const s of liveSpecs) {
          if (this.prng.chance(0.60)) {
            s.onTick(this.globalTick, this.exchange, this.world.newsLog, this.futPriceHistory, curStu);
          }
        }

        // Intraday Mark-to-Market liquidation check
        this.exchange.runRiskAndLiquidations(this.allAgents);
      }

      // ----- DAY END -----
      // Track daily spot return volatility
      const spotClose = this.exchange.spotBook.lastPrice;
      const spotRet = safeDiv(spotClose - this.lastSpotClose, Math.max(0.1, this.lastSpotClose), 0);
      this.spotDailyReturns.push(clamp(spotRet, -0.2, 0.2));
      if (this.spotDailyReturns.length > 30) this.spotDailyReturns.shift();
      this.lastSpotClose = spotClose;

      // Capture pre-expiry snapshots before settlement rolls contracts
      const activeBeforeEnd = this.exchange.getActiveContracts();
      const frontSpec = activeBeforeEnd[0];
      const nextSpec = activeBeforeEnd[1] ?? frontSpec;
      const farSpec = activeBeforeEnd[2] ?? nextSpec;
      const frontSnap = this.exchange.futBooks.get(frontSpec.symbol)!.snapshot(1);
      const nextSnap = this.exchange.futBooks.get(nextSpec.symbol)!.snapshot(1);
      const farSnap = this.exchange.futBooks.get(farSpec.symbol)!.snapshot(1);
      const spotSnap = this.exchange.spotBook.snapshot(1);

      // Process EOD settlement, stepped margin brake, and expiring deliveries
      this.exchange.onDayEnd(day, this.allAgents);

      // Initialize history for any newly rolled contract
      for (const spec of this.exchange.getActiveContracts()) {
        if (!this.futPriceHistory.has(spec.symbol)) {
          const seedArr: number[] = [];
          const base = this.exchange.futBooks.get(spec.symbol)!.lastPrice;
          for (let i = 0; i < 45; i++) seedArr.push(base);
          this.futPriceHistory.set(spec.symbol, seedArr);
        }
      }

      // Record daily returns for Sharpe ranking
      const marks = this.exchange.getFuturesMarks();
      for (const ag of this.allAgents) {
        if (ag.alive && ag.role === 'SPECULATOR') {
          ag.recordDailyReturn(spotClose, marks);
        }
      }

      // Periodic whale forced profit extraction
      if (day % this.cfg.whaleExtractIntervalDays === 0) {
        this.monetary.extractWhaleProfits(this.speculators, spotClose, marks);
      }

      // Permanent bankruptcy disposal for depleted speculators (never resurrect)
      for (const s of this.speculators) {
        if (!s.alive) continue;
        const eq = s.getTotalEquity(spotClose, marks);
        if (eq <= Math.max(500, s.initialCapital * 0.05)) {
          s.alive = false;
          s.deathDay = day;
          this.specBankruptcies++;
          for (const spec of this.exchange.getActiveContracts()) {
            this.exchange.futBooks.get(spec.symbol)?.cancelByOwner(s.id);
          }
          // Return tiny remaining scrap cash to treasury on permanent liquidation exit
          if (s.cash > 0) this.monetary.collectToTreasury(s, s.cash, 'tax');
        }
      }

      // Heat-driven evolutionary spawning of new speculators
      this.spawnEvolutionarySpeculators(day, spotClose, marks, recentVol, Math.abs(spotRet));

      // Verify strict closed-loop M2 conservation every day
      const m2 = this.monetary.verifyConservation(this.allAgents);
      if (m2.circulatingM2 < minCircM2) minCircM2 = m2.circulatingM2;
      if (m2.circulatingM2 > maxCircM2) maxCircM2 = m2.circulatingM2;

      const totalInvEnd = this.getTotalMarketInventory();
      const stuDaysEnd = safeDiv(totalInvEnd, Math.max(10, this.lastDailyConsumption), 0);
      const basisFrontPct = safeDiv(frontSnap.lastPrice - spotSnap.lastPrice, Math.max(0.1, spotSnap.lastPrice), 0) * 100;

      records.push({
        day,
        year,
        dayOfYear,
        season,
        spotOpen: spotSnap.dayOpen,
        spotHigh: spotSnap.dayHigh,
        spotLow: spotSnap.dayLow,
        spotClose: spotSnap.lastPrice,
        spotVwap: spotSnap.vwap,
        spotVolume: spotSnap.dayVolume,
        spotSpread: spotSnap.spread ?? 0,
        frontSymbol: frontSpec.symbol,
        frontClose: frontSnap.lastPrice,
        frontVolume: frontSnap.dayVolume,
        frontSpread: frontSnap.spread ?? 0,
        frontMarginRate: frontSpec.initialMarginRate,
        frontOI: Math.round(frontSpec.openInterest),
        nextSymbol: nextSpec.symbol,
        nextClose: nextSnap.lastPrice,
        nextVolume: nextSnap.dayVolume,
        farSymbol: farSpec.symbol,
        farClose: farSnap.lastPrice,
        farVolume: farSnap.dayVolume,
        basisFrontPct: round2(basisFrontPct),
        intlRefPrice: this.world.intlRefPrice,
        importQty: imported,
        exportQty: exported,
        rainfallIndex: Math.round(this.world.rainfallIndex * 1000) / 1000,
        droughtIndex: Math.round(this.world.droughtIndex * 1000) / 1000,
        pestIndex: Math.round(this.world.pestIndex * 1000) / 1000,
        trueYieldMultiplier: this.world.trueYieldMultiplier,
        elasticDemandMult: Math.round(this.world.computeElasticDemandMultiplier(spotSnap.lastPrice) * 1000) / 1000,
        dailyConsumption: round2(dailyConsumed),
        totalMarketInventory: round2(totalInvEnd),
        stateReserveStock: round2(this.exchange.reserveAgent.inventory),
        stockToUseDays: round2(stuDaysEnd),
        totalSystemM2: round2(m2.totalM2),
        circulatingM2: round2(m2.circulatingM2),
        treasuryCash: round2(this.monetary.treasuryCash),
        insuranceFund: round2(this.monetary.insuranceFund),
        reserveCash: round2(this.monetary.reserveCash),
        exchangeEscrow: round2(this.monetary.clearingHousePool),
        activeFarmers: this.farmers.filter(f => !f.fallow).length,
        activeProcessors: this.processors.filter(p => p.alive).length,
        activeSpeculators: this.speculators.filter(s => s.alive).length,
        cumLiquidations: this.exchange.totalLiquidations,
        cumSpecBankruptcies: this.specBankruptcies,
        cumSpecSpawns: this.specSpawns,
        cumMarginBrakes: this.exchange.marginBrakeTriggers,
        cumReserveBuys: this.exchange.stateReserveBuys,
        cumReserveSells: this.exchange.stateReserveSells,
        cumWhaleExtractions: this.monetary.whaleExtractions,
      });
    }

    const farmerBankruptcies = this.farmers.reduce((s, f) => s + f.bankruptcyCount, 0);
    const farmerReentries = this.farmers.reduce((s, f) => s + f.reentryCount, 0);
    const elapsedMs = Date.now() - startMs;

    const report = buildAcceptanceReport({
      cfg: this.cfg,
      records,
      deliveryRecords: this.exchange.deliveryRecords,
      monetary: this.monetary,
      exchange: this.exchange,
      specBankruptcies: this.specBankruptcies,
      specSpawns: this.specSpawns,
      farmerBankruptcies,
      farmerReentries,
      minCirculatingM2: Number.isFinite(minCircM2) ? minCircM2 : this.monetary.initialCirculatingM2,
      maxCirculatingM2: Number.isFinite(maxCircM2) ? maxCircM2 : this.monetary.initialCirculatingM2,
      elapsedMs,
    });

    return { records, report };
  }

  private spawnEvolutionarySpeculators(
    day: number,
    spotClose: number,
    marks: Map<string, number>,
    recentVol: number,
    absRet: number
  ): void {
    const aliveSpecs = this.speculators.filter(s => s.alive);
    const deficit = Math.max(0, this.cfg.speculatorCount - aliveSpecs.length);
    if (deficit === 0 && aliveSpecs.length >= this.cfg.speculatorCount * 1.35) return;

    // Market heat rises with volatility and daily momentum
    const heat = clamp((recentVol / 0.015) * 0.6 + (absRet / 0.025) * 0.4, 0.1, 2.0);
    const desired = Math.min(
      this.cfg.maxDailySpawns,
      deficit > 0 ? Math.max(1, Math.round(deficit * 0.35 + heat * 0.6)) : (heat > 1.35 && this.prng.chance(0.35) ? 1 : 0)
    );
    if (desired <= 0) return;

    // Rank survivors by Sharpe / ROI for evolutionary cloning
    const ranked = aliveSpecs
      .map(s => ({ s, score: s.computeSharpe() * 0.65 + s.computeCumulativeROI(spotClose, marks) * 0.35 }))
      .sort((a, b) => b.score - a.score);
    const eliteCount = Math.max(1, Math.ceil(ranked.length * 0.20));
    const elites = ranked.slice(0, eliteCount).map(x => x.s);

    const subtypes: SpeculatorSubtype[] = ['fundamental', 'trend', 'mean_reversion', 'noise'];
    for (let i = 0; i < desired; i++) {
      const cap = this.monetary.allocateSpawnCapital(this.allAgents, this.cfg.speculatorInitCash);
      if (cap <= 0) break;

      let params;
      if (elites.length > 0 && this.prng.chance(0.5)) {
        const parent = this.prng.pick(elites);
        params = mutateSpeculatorParams(parent.params, (m, sd) => this.prng.nextGaussian(m, sd), this.cfg);
      } else {
        const roll = this.prng.next();
        const st: SpeculatorSubtype = roll < 0.20 ? subtypes[0] : roll < 0.60 ? subtypes[1] : roll < 0.80 ? subtypes[2] : subtypes[3];
        params = SpeculatorAgent.sampleRandomParams(st, this.prng);
      }

      const born = new SpeculatorAgent(`S${this.specSeq++}`, this.cfg, this.prng, cap, params, day);
      this.speculators.push(born);
      this.registerAgent(born);
      this.specSpawns++;
    }
  }
}
