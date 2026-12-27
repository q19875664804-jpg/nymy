import {
  AcceptanceReport,
  DailyMarketRecord,
  DeliveryRecord,
  SimulationConfig,
} from '../types/index.js';
import { MonetarySystem } from '../economy/monetary-system.js';
import { ExchangeEngine } from '../exchange/exchange-engine.js';
import { round2, safeDiv } from '../prng/seeded-prng.js';

export function computePearsonCorrelation(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const mx = sumX / n;
  const my = sumY / n;
  let num = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  const denom = Math.sqrt(vx * vy);
  return denom < 1e-12 ? 0 : num / denom;
}

export function buildAcceptanceReport(args: {
  cfg: SimulationConfig;
  records: readonly DailyMarketRecord[];
  deliveryRecords: readonly DeliveryRecord[];
  monetary: MonetarySystem;
  exchange: ExchangeEngine;
  specBankruptcies: number;
  specSpawns: number;
  farmerBankruptcies: number;
  farmerReentries: number;
  minCirculatingM2: number;
  maxCirculatingM2: number;
  elapsedMs: number;
}): AcceptanceReport {
  const { cfg, records, deliveryRecords, monetary, exchange } = args;
  const n = Math.max(1, records.length);

  let spotSum = 0;
  let minSpot = Infinity;
  let maxSpot = -Infinity;
  let hasInvalid = false;
  let consSum = 0;
  let spotVolSum = 0;
  let futVolSum = 0;
  let spotSpreadSum = 0;
  let frontSpreadSum = 0;

  const invArr: number[] = [];
  const priceArr: number[] = [];

  for (const r of records) {
    if (!Number.isFinite(r.spotClose) || r.spotClose <= 0 || !Number.isFinite(r.frontClose) || r.frontClose <= 0) {
      hasInvalid = true;
    }
    spotSum += r.spotClose;
    if (r.spotClose < minSpot) minSpot = r.spotClose;
    if (r.spotClose > maxSpot) maxSpot = r.spotClose;
    consSum += r.dailyConsumption;
    spotVolSum += r.spotVolume;
    futVolSum += r.frontVolume + r.nextVolume + r.farVolume;
    spotSpreadSum += r.spotSpread;
    frontSpreadSum += r.frontSpread;
    invArr.push(r.totalMarketInventory);
    priceArr.push(r.spotClose);
  }

  const avgDailyConsumption = consSum > 0 ? consSum / n : 100;
  const stuArr = invArr.map(inv => safeDiv(inv, Math.max(1, avgDailyConsumption), 0));
  const stuSum = stuArr.reduce((a, b) => a + b, 0);

  const avgSpotPrice = spotSum / n;
  const avgSpotToCostRatio = safeDiv(avgSpotPrice, cfg.basePlantingCost, 0);
  const priceHubPassed = !hasInvalid && avgSpotToCostRatio >= 1.05 && avgSpotToCostRatio <= 1.40;

  const pearsonR = computePearsonCorrelation(stuArr, priceArr);
  const stuPassed = Number.isFinite(pearsonR) && pearsonR <= -0.35;

  let basisErrSum = 0;
  let maxBasisErr = 0;
  for (const d of deliveryRecords) {
    basisErrSum += d.basisErrorPct;
    if (d.basisErrorPct > maxBasisErr) maxBasisErr = d.basisErrorPct;
  }
  const meanBasisErr = deliveryRecords.length > 0 ? basisErrSum / deliveryRecords.length : 0;
  const deliveryPassed = deliveryRecords.length > 0 && meanBasisErr <= 3.0;

  const lastRec = records[records.length - 1];
  const finalTotalM2 = lastRec ? lastRec.totalSystemM2 : monetary.initialTotalM2;
  const totalM2DriftPct = safeDiv(finalTotalM2 - monetary.initialTotalM2, Math.max(1, monetary.initialTotalM2), 0) * 100;
  const finalCircM2 = lastRec ? lastRec.circulatingM2 : monetary.initialCirculatingM2;
  const circDriftPct = safeDiv(finalCircM2 - monetary.initialCirculatingM2, Math.max(1, monetary.initialCirculatingM2), 0) * 100;
  const m2Passed = monetary.conservationViolations === 0 && Math.abs(totalM2DriftPct) < 0.001 && finalCircM2 > 0;

  const avgDailySpotVolume = spotVolSum / n;
  const avgDailyFuturesVolume = futVolSum / n;
  const avgSpotSpread = spotSpreadSum / n;
  const avgFrontFuturesSpread = frontSpreadSum / n;
  const liquidityPassed = avgDailySpotVolume > 50 && avgDailyFuturesVolume > 100 && avgSpotSpread < 5 && avgFrontFuturesSpread < 5;

  return {
    seed: cfg.seed,
    totalDays: records.length,
    ticksPerDay: cfg.ticksPerDay,
    elapsedMs: args.elapsedMs,
    priceHub: {
      avgSpotPrice: round2(avgSpotPrice),
      avgSpotToCostRatio: Math.round(avgSpotToCostRatio * 1000) / 1000,
      minSpotPrice: round2(minSpot),
      maxSpotPrice: round2(maxSpot),
      hasInvalidValues: hasInvalid,
      targetMinRatio: 1.05,
      targetMaxRatio: 1.40,
      passed: priceHubPassed,
    },
    stockToUseCorrelation: {
      pearsonR: Math.round(pearsonR * 10000) / 10000,
      meanStockToUseDays: round2(stuSum / n),
      targetMaxR: -0.35,
      passed: stuPassed,
    },
    deliveryConvergence: {
      expiredContractsCount: deliveryRecords.length,
      meanBasisErrorPct: Math.round(meanBasisErr * 1000) / 1000,
      maxBasisErrorPct: Math.round(maxBasisErr * 1000) / 1000,
      targetMaxMeanPct: 3.0,
      records: [...deliveryRecords],
      passed: deliveryPassed,
    },
    monetaryM2: {
      initialTotalM2: round2(monetary.initialTotalM2),
      finalTotalM2: round2(finalTotalM2),
      totalM2DriftPct: Math.round(totalM2DriftPct * 1e6) / 1e6,
      initialCirculatingM2: round2(monetary.initialCirculatingM2),
      finalCirculatingM2: round2(finalCircM2),
      circulatingM2DriftPct: round2(circDriftPct),
      minCirculatingM2: round2(args.minCirculatingM2),
      maxCirculatingM2: round2(args.maxCirculatingM2),
      conservationViolations: monetary.conservationViolations,
      passed: m2Passed,
    },
    liquidityAndRisk: {
      avgDailySpotVolume: round2(avgDailySpotVolume),
      avgDailyFuturesVolume: round2(avgDailyFuturesVolume),
      avgSpotSpread: Math.round(avgSpotSpread * 1000) / 1000,
      avgFrontFuturesSpread: Math.round(avgFrontFuturesSpread * 1000) / 1000,
      totalLiquidations: exchange.totalLiquidations,
      speculatorBankruptcies: args.specBankruptcies,
      speculatorSpawns: args.specSpawns,
      farmerBankruptcies: args.farmerBankruptcies,
      farmerReentries: args.farmerReentries,
      marginBrakeTriggers: exchange.marginBrakeTriggers,
      stateReserveBuys: exchange.stateReserveBuys,
      stateReserveSells: exchange.stateReserveSells,
      whaleExtractions: monetary.whaleExtractions,
      totalWhaleExtractedCash: round2(monetary.totalWhaleExtractedCash),
      totalImports: exchange.totalImports,
      totalExports: exchange.totalExports,
      passed: liquidityPassed,
    },
    allPassed: priceHubPassed && stuPassed && deliveryPassed && m2Passed && liquidityPassed,
  };
}

export function formatReportConsole(report: AcceptanceReport): string {
  const tag = (ok: boolean) => (ok ? 'PASS' : 'FAIL');
  const lines: string[] = [
    '====================================================================',
    `  AGRI-ABM HEADLESS SIMULATION ACCEPTANCE REPORT (Seed=${report.seed})`,
    `  Days=${report.totalDays} | Ticks/Day=${report.ticksPerDay} | Elapsed=${report.elapsedMs}ms`,
    '====================================================================',
    `[1] Price Hub Stability                         [${tag(report.priceHub.passed)}]`,
    `    Avg Spot Price       : ${report.priceHub.avgSpotPrice.toFixed(2)} (${report.priceHub.avgSpotToCostRatio.toFixed(3)}x cost, target 1.05x–1.40x)`,
    `    Range [Min, Max]     : [${report.priceHub.minSpotPrice.toFixed(2)}, ${report.priceHub.maxSpotPrice.toFixed(2)}] | Invalid/NaN: ${report.priceHub.hasInvalidValues}`,
    `[2] Stock-to-Use vs Spot Price Correlation      [${tag(report.stockToUseCorrelation.passed)}]`,
    `    Pearson r            : ${report.stockToUseCorrelation.pearsonR.toFixed(4)} (target <= ${report.stockToUseCorrelation.targetMaxR})`,
    `    Mean Stock-to-Use    : ${report.stockToUseCorrelation.meanStockToUseDays.toFixed(2)} days`,
    `[3] Futures Delivery Basis Convergence          [${tag(report.deliveryConvergence.passed)}]`,
    `    Expired Contracts    : ${report.deliveryConvergence.expiredContractsCount}`,
    `    Mean Basis Error     : ${report.deliveryConvergence.meanBasisErrorPct.toFixed(3)}% (max ${report.deliveryConvergence.maxBasisErrorPct.toFixed(3)}%, target <= ${report.deliveryConvergence.targetMaxMeanPct}%)`,
    `[4] Closed-Loop M2 Monetary Conservation        [${tag(report.monetaryM2.passed)}]`,
    `    Total System M2      : ${report.monetaryM2.initialTotalM2.toLocaleString()} -> ${report.monetaryM2.finalTotalM2.toLocaleString()} (drift ${report.monetaryM2.totalM2DriftPct.toFixed(6)}%)`,
    `    Circulating M2       : ${report.monetaryM2.initialCirculatingM2.toLocaleString()} -> ${report.monetaryM2.finalCirculatingM2.toLocaleString()} (drift ${report.monetaryM2.circulatingM2DriftPct.toFixed(2)}%)`,
    `    Circulating Range    : [${report.monetaryM2.minCirculatingM2.toLocaleString()}, ${report.monetaryM2.maxCirculatingM2.toLocaleString()}] | Violations: ${report.monetaryM2.conservationViolations}`,
    `[5] Ecosystem Liquidity & Risk Statistics       [${tag(report.liquidityAndRisk.passed)}]`,
    `    Avg Daily Volume     : Spot ${report.liquidityAndRisk.avgDailySpotVolume.toFixed(1)}t | Futures ${report.liquidityAndRisk.avgDailyFuturesVolume.toFixed(1)}t`,
    `    Avg Bid-Ask Spread   : Spot ${report.liquidityAndRisk.avgSpotSpread.toFixed(3)} | Front Fut ${report.liquidityAndRisk.avgFrontFuturesSpread.toFixed(3)}`,
    `    Liquidations         : ${report.liquidityAndRisk.totalLiquidations} | Margin Brakes: ${report.liquidityAndRisk.marginBrakeTriggers}`,
    `    Speculators          : Bankrupt ${report.liquidityAndRisk.speculatorBankruptcies} | Spawned ${report.liquidityAndRisk.speculatorSpawns}`,
    `    Farmers              : Bankrupt ${report.liquidityAndRisk.farmerBankruptcies} | Re-entered ${report.liquidityAndRisk.farmerReentries}`,
    `    State Reserve        : Buy ${report.liquidityAndRisk.stateReserveBuys} | Sell ${report.liquidityAndRisk.stateReserveSells}`,
    `    Whale Extractions    : ${report.liquidityAndRisk.whaleExtractions} (total ${report.liquidityAndRisk.totalWhaleExtractedCash.toLocaleString()})`,
    `    Trade Valve (t)      : Imports ${report.liquidityAndRisk.totalImports} | Exports ${report.liquidityAndRisk.totalExports}`,
    '--------------------------------------------------------------------',
    `OVERALL VERDICT: ${report.allPassed ? 'ALL 5 ACCEPTANCE CHECKS PASSED' : 'SOME CHECKS FAILED'}`,
    '====================================================================',
  ];
  return lines.join('\n');
}
