import * as fs from 'node:fs';
import * as path from 'node:path';
import { AcceptanceReport, DailyMarketRecord } from '../types/index.js';

export function exportSimulationResults(
  outDir: string,
  records: readonly DailyMarketRecord[],
  report: AcceptanceReport
): { csvPath: string; jsonPath: string; reportPath: string } {
  fs.mkdirSync(outDir, { recursive: true });

  const csvPath = path.join(outDir, 'daily_metrics.csv');
  const jsonPath = path.join(outDir, 'daily_metrics.json');
  const reportPath = path.join(outDir, 'acceptance_report.json');

  if (records.length > 0) {
    const headers = Object.keys(records[0]) as (keyof DailyMarketRecord)[];
    const rows = [headers.join(',')];
    for (const rec of records) {
      rows.push(headers.map(h => String(rec[h])).join(','));
    }
    fs.writeFileSync(csvPath, rows.join('\n') + '\n', 'utf8');
  } else {
    fs.writeFileSync(csvPath, '', 'utf8');
  }

  fs.writeFileSync(jsonPath, JSON.stringify(records, null, 2) + '\n', 'utf8');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  return { csvPath, jsonPath, reportPath };
}
