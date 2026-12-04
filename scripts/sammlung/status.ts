// Command line: `node scripts/sammlung/status.ts [--dir <path>]` shows the progress of the capture (ADR-010).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { captureFileSchema } from './capture-schema.ts';
import { listFiles, parseSectionName, readArgs, readJson, sourceNames } from './files.ts';

const { dir } = readArgs(process.argv.slice(2));
const erfasst = join(dir, 'erfasst');
const names = sourceNames(dir);
const done = names.filter((name) => existsSync(join(erfasst, `${name}.fertig`)));
const working = names
  .filter((name) => !done.includes(name) && existsSync(join(erfasst, `${name}.lock`, 'owner.json')))
  .map((name) => {
    const owner = JSON.parse(readFileSync(join(erfasst, `${name}.lock`, 'owner.json'), 'utf8')) as {
      session: string;
      at: string;
    };
    const hours = Math.floor((Date.now() - Date.parse(owner.at)) / 3_600_000);
    return `${name} – ${owner.session} seit ${String(hours)} h`;
  });
let recipes = 0;
const codes: Record<string, number> = {};
for (const file of listFiles(erfasst)) {
  if (parseSectionName(file) === undefined) continue;
  const parsed = captureFileSchema.safeParse(readJson(join(erfasst, file)));
  if (!parsed.success) continue;
  recipes += parsed.data.recipes.length;
  for (const recipe of parsed.data.recipes) {
    for (const note of recipe.reviewNotes) codes[note.code] = (codes[note.code] ?? 0) + 1;
  }
}
console.log(`PDFs: ${String(names.length)}`);
console.log(`fertig: ${String(done.length)}`);
console.log(`in Arbeit: ${String(working.length)}`);
for (const line of working) console.log(`  ${line}`);
console.log(`offen: ${String(names.length - done.length - working.length)}`);
console.log(`erfasste Rezepte: ${String(recipes)}`);
console.log(
  `Hinweise: ${Object.entries(codes)
    .map(([code, count]) => `${code}=${String(count)}`)
    .join(' ')}`,
);
