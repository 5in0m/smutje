// Exchange format of recipes, versions 1 and 2: export, import and the size limit (ARCHITECTURE.md §9, ADR-008).
import { recipeExchangeSchema, type Recipe, type RecipeExchange } from './schema.ts';
import { validate, type Result } from './result.ts';

export const MAX_EXCHANGE_CHARS = 20_000_000;

/** Writes version 2; version 1 stays readable (ADR-020). With id and status, sorted by title (German collation), then by id. */
export function toExchange(recipes: readonly Recipe[]): RecipeExchange {
  const sorted = [...recipes].sort(
    (a, b) => a.title.localeCompare(b.title, 'de') || a.id.localeCompare(b.id),
  );
  return { format: 'smutje.recipes', version: 2, recipes: sorted };
}

/** Untrusted input: size first, then JSON, then the schema. */
export function parseExchange(text: string): Result<RecipeExchange> {
  if (text.length > MAX_EXCHANGE_CHARS) {
    return { ok: false, findings: [{ level: 'error', path: '', code: 'too-large' }] };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, findings: [{ level: 'error', path: '', code: 'bad-json' }] };
  }
  return validate(recipeExchangeSchema, data);
}
