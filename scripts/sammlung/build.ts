// Command line: `node scripts/sammlung/build.ts [--dir <path>]` builds bestand.json and bericht.txt (ADR-010).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { captureFileSchema, type CaptureFile } from './capture-schema.ts';
import { buildBestand } from './build-core.ts';
import { listFiles, parseSectionName, readArgs, readJson } from './files.ts';

const { dir } = readArgs(process.argv.slice(2));
const captures: CaptureFile[] = [];
let invalidFiles = 0;
for (const file of listFiles(join(dir, 'erfasst'))) {
  if (parseSectionName(file) === undefined) continue;
  try {
    captures.push(captureFileSchema.parse(readJson(join(dir, 'erfasst', file))));
  } catch {
    invalidFiles++;
  }
}
const { exchange, stats, findings } = buildBestand(captures);
stats.invalidFiles = invalidFiles;
writeFileSync(join(dir, 'bestand.json'), `${JSON.stringify(exchange, null, 2)}\n`);
const report = [
  ...Object.entries(stats)
    .filter(([key]) => key !== 'notesByCode')
    .map(([key, value]) => `${key}: ${String(value)}`),
  ...Object.entries(stats.notesByCode).map(([code, count]) => `Hinweis ${code}: ${String(count)}`),
  `ungueltige Rezepte: ${String(findings.length)}`,
];
writeFileSync(join(dir, 'bericht.txt'), `${report.join('\n')}\n`);
console.log(report.join('\n'));
