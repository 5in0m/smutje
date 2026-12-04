// Reads yield texts ("für 4 Personen", "1 Springform (26 cm)") into a recipe basis (ADR-010).
import { divideIngredients } from '../model/scale.ts';
import type { Ingredient, RecipeBasis, ReviewNote } from '../model/schema.ts';

export interface ParsedYield {
  basis: RecipeBasis;
  sourceServings?: number;
  notes: ReviewNote[];
}

export const FIXED_WORDS = [
  'stück',
  'stk',
  'kekse',
  'plätzchen',
  'brötchen',
  'scheiben',
  'form',
  'springform',
  'kastenform',
  'tarteform',
  'blech',
  'backblech',
  'laib',
  'brot',
  'kuchen',
  'torte',
  'muffins',
  'glas',
  'gläser',
] as const;

const DEFAULT_SERVINGS = 4;
const FILLER = /^(?:für|ca\.?|etwa|einen|eine|ein)\s+/i;
const NUMBER = /\d+(?:[.,]\d+)?/;

function isFixed(text: string): boolean {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  return words.some((word) => (FIXED_WORDS as readonly string[]).includes(word));
}

function parseFixed(text: string): ParsedYield {
  let rest = text.trim();
  while (FILLER.test(rest)) rest = rest.replace(FILLER, '');
  // Numbers inside brackets ("(26 cm)") are sizes, not the amount.
  const masked = rest.replace(/\([^)]*\)/g, (bracket) => ' '.repeat(bracket.length));
  const found = NUMBER.exec(masked);
  const parsed = found === null ? 1 : Number(found[0].replace(',', '.'));
  const amount = parsed > 0 ? parsed : 1;
  if (found !== null) rest = rest.slice(0, found.index) + rest.slice(found.index + found[0].length);
  const unit = rest.replace(/\s+/g, ' ').replace(/\.$/, '').trim().slice(0, 40).trim();
  return { basis: { kind: 'fixed', amount, unit: unit === '' ? 'Stück' : unit }, notes: [] };
}

function missingServings(): ParsedYield {
  return {
    basis: { kind: 'person' },
    sourceServings: DEFAULT_SERVINGS,
    notes: [{ path: 'basis', code: 'basis', text: 'Personenzahl fehlt, 4 angenommen' }],
  };
}

export function parseYield(text: string | undefined): ParsedYield {
  if (text === undefined || text.trim() === '') return missingServings();
  if (isFixed(text)) return parseFixed(text);
  const found = /(\d+)(?:\s*(?:[-–—]|bis)\s*(\d+))?/.exec(text);
  const first = found?.[1] === undefined ? 0 : Number(found[1]);
  if (first < 1 || first > 100) return missingServings();
  const notes: ReviewNote[] = [];
  if (found?.[2] !== undefined) {
    notes.push({
      path: 'basis',
      code: 'basis',
      text: `Spanne ${String(first)}–${found[2]}, ${String(first)} angenommen`,
    });
  }
  return { basis: { kind: 'person' }, sourceServings: first, notes };
}

/** Converts the amounts of a recipe given "for N persons" to one person; a fixed basis stays as it is. */
export function toPerPerson(ingredients: readonly Ingredient[], parsed: ParsedYield): Ingredient[] {
  if (parsed.basis.kind === 'fixed' || parsed.sourceServings === undefined) {
    return ingredients.map((ingredient) => ({ ...ingredient }));
  }
  return divideIngredients(ingredients, parsed.sourceServings);
}
