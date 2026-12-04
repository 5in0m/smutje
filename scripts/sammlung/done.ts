// Command line: `node scripts/sammlung/done.ts [--dir <path>] <name>` marks a PDF as captured (ADR-010).
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { summarize } from './done-core.ts';
import { readArgs, readJson, sectionFileName, sectionsOf } from './files.ts';

const { dir, rest } = readArgs(process.argv.slice(2));
const name = rest[0];
if (name === undefined) {
  console.error('Aufruf: node scripts/sammlung/done.ts [--dir <pfad>] <name>');
  process.exit(2);
}
const sections = sectionsOf(dir, name).map(({ from, to }) => {
  const fileName = sectionFileName(name, from, to);
  try {
    return { fileName, data: readJson(join(dir, 'erfasst', fileName)) };
  } catch {
    return { fileName, data: undefined };
  }
});
const result = summarize(sections);
if (!result.ok) {
  for (const finding of result.findings) console.log(finding);
  process.exit(1);
}
writeFileSync(
  join(dir, 'erfasst', `${name}.fertig`),
  `${JSON.stringify(result.summary, null, 2)}\n`,
);
rmSync(join(dir, 'erfasst', `${name}.lock`), { recursive: true, force: true });
console.log(`fertig: ${name} (${String(result.summary.recipes)} Rezepte)`);
