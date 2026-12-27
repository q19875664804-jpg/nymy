import { BaseAgent } from '../agents/base-agent.js';
import { SimulationConfig } from '../types/index.js';
import { round2 } from '../prng/seeded-prng.js';

/**
 * Layer 4: Strict Double-Entry Closed-Loop Monetary System (M2).
 *
 * Identity maintained on every single tick:
 *   TotalSystemM2 = treasuryCash + insuranceFund + reserveCash + clearingHousePool
 *                   + sum_agents(cash + frozenCash + lockedFutMargin)
 *
 * Zero money printing or destruction: all fees, interest, taxes, storage fees,
 * whale profit extractions, planting costs, consumer payments, and import/export
 * cash flows circulate strictly between agents and macro pools.
 */
export class MonetarySystem {
  readonly cfg: SimulationConfig;

  treasuryCash: number;
  insuranceFund: number;
  reserveCash: number;
  /**
   * Zero-sum clearinghouse net pool across open futures positions:
   * Receives realized losses from closing shorts/longs and pays realized gains.
   * Identically returns to 0 when all open interest settles/expires.
   */
  clearingHousePool = 0;

  initialTotalM2 = 0;
  initialCirculatingM2 = 0;
  conservationViolations = 0;

  // Cumulative audit counters
  totalFeesCollected = 0;
  totalStorageFees = 0;
  totalInterestCollected = 0;
  totalTaxesCollected = 0;
  whaleExtractions = 0;
  totalWhaleExtractedCash = 0;
  bankruptcyShortfallsCovered = 0;

  constructor(cfg: SimulationConfig) {
    this.cfg = cfg;
    this.treasuryCash = cfg.initialTreasuryCash;
    this.insuranceFund = cfg.initialInsuranceFund;
    this.reserveCash = cfg.initialReserveCash;
  }

  initializeBaseline(agents: readonly BaseAgent[]): void {
    this.initialCirculatingM2 = this.computeCirculatingM2(agents);
    this.initialTotalM2 = this.computeTotalM2(agents);
  }

  computeCirculatingM2(agents: readonly BaseAgent[]): number {
    let sum = 0;
    for (const a of agents) {
      sum += a.getTotalCashAndMargin();
    }
    return sum;
  }

  computeTotalM2(agents: readonly BaseAgent[]): number {
    return (
      this.treasuryCash +
      this.insuranceFund +
      this.reserveCash +
      this.clearingHousePool +
      this.computeCirculatingM2(agents)
    );
  }

  /** Transfers cash from an agent's free cash to macro treasury (fees, storage, tax, interest). */
  collectToTreasury(agent: BaseAgent, requestedAmount: number, bucket: 'fee' | 'storage' | 'interest' | 'tax' | 'planting' | 'loan_repay' | 'whale'): number {
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) return 0;
    const paid = Math.min(agent.cash, requestedAmount);
    if (paid <= 0) return 0;
    agent.cash -= paid;
    this.treasuryCash += paid;

    if (bucket === 'fee') this.totalFeesCollected += paid;
    else if (bucket === 'storage') this.totalStorageFees += paid;
    else if (bucket === 'interest') this.totalInterestCollected += paid;
    else if (bucket === 'tax') this.totalTaxesCollected += paid;
    else if (bucket === 'whale') {
      this.whaleExtractions += 1;
      this.totalWhaleExtractedCash += paid;
    }
    return paid;
  }

  /** Disburses cash from macro treasury into an agent's free cash (consumer demand, loan, spawn funding). */
  disburseFromTreasury(agent: BaseAgent, requestedAmount: number): number {
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) return 0;
    const paid = Math.min(this.treasuryCash, requestedAmount);
    if (paid <= 0) return 0;
    this.treasuryCash -= paid;
    agent.cash += paid;
    return paid;
  }

  /** Funds a new agent strictly from treasuryCash while respecting the circulating M2 soft cap. */
  allocateSpawnCapital(agents: readonly BaseAgent[], requestedCapital: number): number {
    if (!Number.isFinite(requestedCapital) || requestedCapital <= 0) return 0;
    const softCap = this.initialTotalM2 * this.cfg.m2CirculatingSoftCapRatio;
    const curCirc = this.computeCirculatingM2(agents);
    if (curCirc >= softCap) return 0;
    const headroom = Math.max(0, softCap - curCirc);
    const amount = Math.min(requestedCapital, headroom, this.treasuryCash);
    if (amount < requestedCapital * 0.5) return 0;
    this.treasuryCash -= amount;
    return round2(amount);
  }

  /**
   * Exact double-entry settlement of realized futures PnL against the clearinghouse pool.
   * Any negative equity shortfall drains free cash first, then draws from insuranceFund
   * (with treasury/reserve backstop) so TotalSystemM2 stays strictly conserved.
   */
  settleRealizedFuturesPnLExact(agent: BaseAgent, releasedMargin: number, pnl: number, fee: number): { shortfall: number } {
    const gross = releasedMargin + pnl - fee;
    this.treasuryCash += fee;
    this.totalFeesCollected += fee;
    this.clearingHousePool -= pnl;

    if (gross >= 0) {
      agent.cash += gross;
      return { shortfall: 0 };
    }

    const owed = -gross;
    const fromCash = Math.min(agent.cash, owed);
    agent.cash -= fromCash;
    const shortfall = owed - fromCash;
    if (shortfall > 0) {
      const fromIns = Math.min(this.insuranceFund, shortfall);
      this.insuranceFund -= fromIns;
      const rem = shortfall - fromIns;
      if (rem > 0) {
        const fromTreas = Math.min(this.treasuryCash, rem);
        this.treasuryCash -= fromTreas;
        if (fromTreas < rem) {
          // Extreme corner case: reserveCash backstop prevents negative macro cash
          const fromRes = Math.min(this.reserveCash, rem - fromTreas);
          this.reserveCash -= fromRes;
        }
      }
      this.bankruptcyShortfallsCovered += shortfall;
    }
    return { shortfall };
  }

  /** Periodic whale profit extraction (returns 25% of excess profit above 2x initial capital to treasury). */
  extractWhaleProfits(speculators: readonly BaseAgent[], spotPrice: number, futMarks: Map<string, number>): number {
    let extractedCount = 0;
    for (const ag of speculators) {
      if (!ag.alive || ag.role !== 'SPECULATOR') continue;
      const eq = ag.getTotalEquity(spotPrice, futMarks);
      const threshold = ag.initialCapital * this.cfg.whaleThresholdMult;
      if (eq > threshold) {
        const excess = eq - ag.initialCapital;
        const targetExtract = excess * this.cfg.whaleExtractRatio;
        const paid = this.collectToTreasury(ag, targetExtract, 'whale');
        if (paid > 0) extractedCount++;
      }
    }
    return extractedCount;
  }

  /** Verifies strict closed-loop M2 conservation and non-negative finite balances. */
  verifyConservation(agents: readonly BaseAgent[]): { totalM2: number; circulatingM2: number; ok: boolean; drift: number } {
    const circ = this.computeCirculatingM2(agents);
    const total = this.computeTotalM2(agents);
    const drift = total - this.initialTotalM2;
    let ok =
      Number.isFinite(total) &&
      Number.isFinite(circ) &&
      Number.isFinite(this.treasuryCash) &&
      Number.isFinite(this.insuranceFund) &&
      Number.isFinite(this.reserveCash) &&
      this.treasuryCash >= -1e-4 &&
      this.insuranceFund >= -1e-4 &&
      this.reserveCash >= -1e-4 &&
      Math.abs(drift) <= Math.max(1.0, this.initialTotalM2 * 1e-6);

    if (ok) {
      for (const a of agents) {
        if (
          !Number.isFinite(a.cash) ||
          !Number.isFinite(a.frozenCash) ||
          !Number.isFinite(a.inventory) ||
          a.cash < -1e-4 ||
          a.frozenCash < -1e-4 ||
          a.inventory < -1e-4
        ) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) this.conservationViolations++;
    return { totalM2: total, circulatingM2: circ, ok, drift };
  }
}
