import { SimulationConfig } from '../types/index.js';
import { BaseAgent } from './base-agent.js';
import { ExchangeEngine } from '../exchange/exchange-engine.js';
import { MonetarySystem } from '../economy/monetary-system.js';
import { WorldEngine } from '../world/world-engine.js';
import { SeededPRNG, clamp } from '../prng/seeded-prng.js';

/**
 * Role 2: Processor / Commercial Consumer Agent.
 * - Crushes raw grain daily and sells finished goods to the elastic Logistic consumer pool.
 * - Shuts down / curtails throughput when crush margin turns negative (demand destruction at high prices).
 * - Monitors safety stock days: aggressively buys MARKET orders on Spot CLOB when stock falls below emergency level.
 * - Long-hedges on far-month futures when forward price is attractive and implied crush margin is healthy.
 */
export class ProcessorAgent extends BaseAgent {
  readonly cfg: SimulationConfig;
  private readonly prng: SeededPRNG;

  readonly baseDailyCapacity: number;
  lastDailyConsumption = 0;
  lastCrushMargin = 0;
  curtailed = false;

  constructor(id: string, cfg: SimulationConfig, prng: SeededPRNG) {
    super(id, 'PROCESSOR', cfg.processorInitCash, cfg.processorInitInventory, 1);
    this.cfg = cfg;
    this.prng = prng;
    this.baseDailyCapacity = cfg.baseDailyDemandPerProcessor * prng.nextRange(0.9, 1.1);
  }

  /** Daily rigid crush & terminal elastic consumer pool revenue settlement (closed-loop). */
  runDailyCrush(world: WorldEngine, exchange: ExchangeEngine, monetary: MonetarySystem): number {
    if (!this.alive) {
      this.lastDailyConsumption = 0;
      return 0;
    }
    const spotPx = exchange.spotBook.lastPrice;
    const demandMult = world.computeElasticDemandMultiplier(spotPx);
    // Finished goods price rises moderately with spot input, but caps out under consumer elasticity
    const outputPrice = this.cfg.basePlantingCost * this.cfg.processorOutputPriceMult + Math.max(0, (spotPx - this.cfg.basePlantingCost) * 0.42);
    const crushMargin = outputPrice - (spotPx + this.cfg.processorProcessingCostPerTon);
    this.lastCrushMargin = crushMargin;

    let runRate = demandMult;
    if (crushMargin < -12) {
      runRate *= 0.40;
      this.curtailed = true;
    } else if (crushMargin < 0) {
      runRate *= 0.72;
      this.curtailed = true;
    } else {
      this.curtailed = false;
    }

    const wantConsume = this.baseDailyCapacity * clamp(runRate, 0.20, 1.60);
    const actualConsume = Math.min(this.availableInventory, wantConsume);
    if (actualConsume <= 0) {
      this.lastDailyConsumption = 0;
      return 0;
    }

    this.inventory = Math.max(0, this.inventory - actualConsume);
    this.lastDailyConsumption = actualConsume;

    // Collect finished goods revenue from macro treasury consumer pool (closed-loop)
    const revenue = actualConsume * outputPrice;
    monetary.disburseFromTreasury(this, revenue);

    // Pay processing labor/energy cost back into treasury (closed-loop)
    const procCost = actualConsume * this.cfg.processorProcessingCostPerTon;
    monetary.collectToTreasury(this, procCost, 'fee');

    // Corporate profit tax if profitable
    const profit = revenue - procCost - actualConsume * spotPx;
    if (profit > 0) {
      monetary.collectToTreasury(this, profit * this.cfg.profitTaxRate, 'tax');
    }

    return actualConsume;
  }

  onTick(exchange: ExchangeEngine): void {
    if (!this.alive) return;

    const spotBook = exchange.spotBook;
    const spotPx = spotBook.lastPrice;
    const dailyUse = Math.max(1, this.baseDailyCapacity);
    const stockDays = this.inventory / dailyUse;

    // 1. Spot procurement based on safety stock days
    const openOrders = spotBook.getOwnerOpenOrders(this.id);
    if (openOrders.length >= 2) {
      spotBook.cancelByOwner(this.id, 'BUY');
    }

    if (stockDays < this.cfg.processorEmergencyStockDays) {
      // Emergency replenishment: aggressive market buy (can still cause real tightness/squeeze without emptying the whole book in 1 tick)
      const need = Math.max(2, Math.min(8, Math.round((this.cfg.processorSafetyStockDays - stockDays) * 0.35 + 1)));
      exchange.submitSpotOrder(this.id, 'BUY', 'MARKET', need);
    } else if (stockDays < this.cfg.processorTargetStockDays && this.prng.chance(0.32)) {
      const need = Math.max(1, Math.min(6, Math.round((this.cfg.processorTargetStockDays - stockDays) * 0.16 + 1)));
      const ba = spotBook.bestAsk() ?? spotPx;
      const bb = spotBook.bestBid() ?? spotPx;
      const bidPx = stockDays < this.cfg.processorSafetyStockDays
        ? ba * this.prng.nextRange(0.999, 1.004)
        : (bb + ba) * 0.5 + this.prng.nextRange(-0.005, 0.002) * spotPx;
      exchange.submitSpotOrder(this.id, 'BUY', 'LIMIT', need, bidPx);
    }

    // 2. Forward long hedge on far-month futures when price is cheap relative to cost
    if (this.prng.chance(0.10)) {
      const active = exchange.getActiveContracts();
      const far = active[active.length - 1];
      if (!far) return;
      const fBook = exchange.futBooks.get(far.symbol)!;
      const fPx = fBook.bestAsk() ?? fBook.lastPrice;
      const curLong = Math.max(0, this.futPositions.get(far.symbol)?.qty ?? 0);

      if (fPx < this.cfg.basePlantingCost * 1.12 && curLong < this.baseDailyCapacity * 10) {
        const qty = Math.min(10, Math.max(2, Math.round(this.baseDailyCapacity * 0.5)));
        exchange.submitFuturesOrder(this.id, far.symbol, 'BUY', 'LIMIT', qty, fPx * 1.001);
      } else if (fPx > this.cfg.basePlantingCost * 1.48 && curLong > 0) {
        exchange.submitFuturesOrder(this.id, far.symbol, 'SELL', 'MARKET', Math.min(10, curLong), undefined, { reduceOnly: true });
      }
    }
  }
}
