import * as path from 'node:path';
import { createConfig } from './config/default-config.js';
import { SimulationEngine } from './simulation/engine.js';
import { formatReportConsole } from './simulation/metrics.js';
import { exportSimulationResults } from './simulation/exporter.js';

function parseArgs(argv: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq === -1) out[arg.slice(2)] = 'true';
    else out[arg.slice(2, eq)] = arg.slice(eq + 1);
  }
  return out;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const days = Math.max(1, Number(args.days) || 1000);
  const seed = Number.isFinite(Number(args.seed)) ? Number(args.seed) : 42;
  const ticksPerDay = Math.max(4, Number(args.ticks) || 24);
  const outDir = path.resolve(args.out || path.join(process.cwd(), 'sim-engine', 'output'));

  const cfg = createConfig({ totalDays: days, seed, ticksPerDay });
  const engine = new SimulationEngine(cfg);
  const { records, report } = engine.run();
  const paths = exportSimulationResults(outDir, records, report);

  console.log(formatReportConsole(report));
  console.log(`Exported CSV   : ${paths.csvPath}`);
  console.log(`Exported JSON  : ${paths.jsonPath}`);
  console.log(`Exported Report: ${paths.reportPath}`);

  if (!report.allPassed) {
    process.exitCode = 1;
  }
}

main();
