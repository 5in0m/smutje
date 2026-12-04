// Search of the recipe list for several ingredients separated by commas, optionally fuzzy (P24, U7).
import type { Food, Recipe } from './schema.ts';

const MAX_TERMS = 8;

/** Lower case (de), accents and umlauts folded (ä → a), ß → ss, whitespace collapsed. */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase('de')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split at commas, folded, trimmed, empty ones dropped, at most 8. */
export function searchTerms(query: string): string[] {
  return query
    .split(',')
    .map(fold)
    .filter((term) => term !== '')
    .slice(0, MAX_TERMS);
}

/** Optimal string alignment distance (insert, delete, replace, swap of neighbours). */
export function osaDistance(a: string, b: string): number {
  // Folded text has no combining marks left, so UTF-16 units are letters here.
  // rows[i][j] = distance between the first i letters of a and the first j letters of b.
  const rows: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const row = rows[i] ?? [];
      const above = rows[i - 1] ?? [];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min((above[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (above[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, (rows[i - 2]?.[j - 2] ?? 0) + 1);
      }
      row[j] = best;
    }
  }
  return rows[a.length]?.[b.length] ?? 0;
}

/** Words under 4 letters: never fuzzy. 4–7 letters: distance ≤ 1; from 8: ≤ 2; against the whole word or its prefix of the term's length. */
export function fuzzyWordMatch(term: string, word: string): boolean {
  const length = term.length;
  if (word.startsWith(term)) return true;
  if (length < 4) return false;
  const allowed = length < 8 ? 1 : 2;
  const prefix = word.slice(0, length);
  return Math.min(osaDistance(term, word), osaDistance(term, prefix)) <= allowed;
}

/** Words are runs of letters and digits. */
const wordsOf = (folded: string): string[] =>
  folded.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '');

function termMatches(term: string, texts: readonly string[], fuzzy: boolean): boolean {
  if (texts.some((text) => text.includes(term))) return true;
  if (!fuzzy) return false;
  const termWords = wordsOf(term);
  if (termWords.length === 0) return false;
  return texts.some((text) => {
    const words = wordsOf(text);
    return termWords.every((termWord) => words.some((word) => fuzzyWordMatch(termWord, word)));
  });
}

/** Every term is found in the title, a tag, an ingredient name, or the name or a synonym of the ingredient's food. */
export function recipeMatches(
  recipe: Recipe,
  foods: ReadonlyMap<string, Food>,
  terms: readonly string[],
  fuzzy: boolean,
): boolean {
  if (terms.length === 0) return true;
  const raw = [recipe.title, ...recipe.tags];
  for (const ingredient of recipe.ingredients) {
    raw.push(ingredient.name);
    const food = ingredient.foodId === undefined ? undefined : foods.get(ingredient.foodId);
    if (food !== undefined) raw.push(food.name, ...food.synonyms);
  }
  const texts = raw.map(fold);
  return terms.every((term) => termMatches(term, texts, fuzzy));
}
