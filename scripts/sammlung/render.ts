// Command line: `node scripts/sammlung/render.ts [--dir <path>] <name>` writes probe.md for the hand check (ADR-010).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildBestand, renderRecipes } from './build-core.ts';
import { captureFileSchema, type CaptureFile, type CaptureRecipe } from './capture-schema.ts';
import { readArgs, readJson, sectionsOf, sectionFileName } from './files.ts';

const { dir, rest } = readArgs(process.argv.slice(2));
const name = rest[0];
if (name === undefined) {
  console.error('Aufruf: node scripts/sammlung/render.ts [--dir <pfad>] <name>');
  process.exit(2);
}
const captures: CaptureFile[] = sectionsOf(dir, name).map(({ from, to }) =>
  captureFileSchema.parse(readJson(join(dir, 'erfasst', sectionFileName(name, from, to)))),
);
const { exchange } = buildBestand(captures);
// The original of a recipe is found again by the key the build gave it.
const originals = new Map<string, CaptureRecipe>();
for (const capture of captures) {
  const perPage = new Map<number, number>();
  for (const recipe of capture.recipes) {
    const count = (perPage.get(recipe.page) ?? 0) + 1;
    perPage.set(recipe.page, count);
    const suffix = count === 1 ? '' : `-${String(count)}`;
    originals.set(`pdf:${capture.sourceFile}#${String(recipe.page)}${suffix}`, recipe);
  }
}
writeFileSync(
  join(dir, 'probe.md'),
  `# Probe: ${name}\n\n${renderRecipes(exchange.recipes, originals)}`,
);
console.log(`probe.md: ${String(exchange.recipes.length)} Rezepte`);
