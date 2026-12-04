// Prints how many ingredient names of a recipe exchange file the food catalog recognizes: numbers only, never a name (P24, ADR-010).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { foodCatalog } from '../src/domain/foods/catalog.de.ts';
import { foodCoverage } from '../src/domain/foods/coverage.ts';
import { parseExchange } from '../src/domain/model/exchange.ts';
import type { Food } from '../src/domain/model/schema.ts';

/** `Rezepte 120 · Zutaten 1450 · erkannt 1180 (81,4 %)`, or `undefined` if the text is no valid exchange file. */
export function coverageLine(
  text: string,
  foods: readonly Food[] = foodCatalog,
): string | undefined {
  const parsed = parseExchange(text);
  if (!parsed.ok) return undefined;
  const { recipes, ingredients, matched, percent } = foodCoverage(parsed.value.recipes, foods);
  const share = String(percent).replace('.', ',');
  return `Rezepte ${String(recipes)} · Zutaten ${String(ingredients)} · erkannt ${String(matched)} (${share} %)`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  let text: string | undefined;
  try {
    text = file === undefined ? undefined : readFileSync(file, 'utf8');
  } catch {
    text = undefined;
  }
  const line = text === undefined ? undefined : coverageLine(text);
  if (line === undefined) {
    console.error('Datei fehlt oder ist kein gültiger Austausch (smutje.recipes).');
    process.exit(1);
  }
  console.log(line);
}
