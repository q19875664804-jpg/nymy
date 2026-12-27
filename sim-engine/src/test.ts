import assert from 'node:assert/strict';
import { createConfig } from './config/default-config.js';
import { SimulationEngine } from './simulation/engine.js';
import { formatReportConsole } from './simulation/metrics.js';

function testDeterminism(): void {
  const cfgA = createConfig({ totalDays: 120, seed: 1337, ticksPerDay: 16 });
  const cfgB = createConfig({ totalDays: 120, seed: 1337, ticksPerDay: 16 });
  const runA = new SimulationEngine(cfgA).run();
  const runB = new SimulationEngine(cfgB).run();

  assert.equal(runA.records.length, runB.records.length);
  assert.deepEqual(runA.records, runB.records, 'Identical seed must yield byte-identical daily records');
  assert.equal(runA.report.priceHub.avgSpotPrice, runB.report.priceHub.avgSpotPrice);
  assert.equal(runA.report.monetaryM2.finalTotalM2, runB.report.monetaryM2.finalTotalM2);
  console.log('PASS  1. Strict Seeded-PRNG Determinism (120d identical byte-for-byte)');
}

function testSafetyAndConservation(): void {
  const cfg = createConfig({ totalDays: 240, seed: 777, ticksPerDay: 20 });
  const res = new SimulationEngine(cfg).run();
  assert.equal(res.report.priceHub.hasInvalidValues, false, 'Zero NaN/zero/negative prices allowed');
  assert.equal(res.report.monetaryM2.conservationViolations, 0, 'Zero M2 conservation violations allowed');
  assert.ok(Math.abs(res.report.monetaryM2.totalM2DriftPct) < 1e-4, `Expected near-0 M2 drift, got ${res.report.monetaryM2.totalM2DriftPct}%`);
  console.log(`PASS  2. Numeric Safety & Exact Closed-Loop M2 Conservation (drift=${res.report.monetaryM2.totalM2DriftPct.toFixed(6)}%)`);
}

function testFull1000DayHealth(): void {
  const cfg = createConfig({ totalDays: 1000, seed: 42, ticksPerDay: 24 });
  const res = new SimulationEngine(cfg).run();
  console.log(formatReportConsole(res.report));
  assert.equal(res.report.priceHub.hasInvalidValues, false);
  assert.equal(res.report.monetaryM2.conservationViolations, 0);
  assert.equal(res.report.allPassed, true, 'All 5 acceptance health checks must pass on 1000-day simulation');
  console.log('PASS  3. Full 1000-Day Stress Test & All 5 Health Acceptance Checks');
}

testDeterminism();
testSafetyAndConservation();
testFull1000DayHealth();
