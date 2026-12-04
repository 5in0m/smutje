// Differences between a stored recipe and a new import of it, as text per field; source and review notes do not count (ADR-031).
import { formatIngredientLines } from '../ingredients/format-line.ts';
import type { RecipeDraft } from './schema.ts';

export type RecipeDiffField =
  'title' | 'basis' | 'ingredients' | 'steps' | 'times' | 'tags' | 'notes';

export interface RecipeFieldDiff {
  field: RecipeDiffField;
  before: string;
  after: string;
}

const num = (value: number | undefined): string => (value === undefined ? '' : String(value));

function basisText(draft: RecipeDraft): string {
  if (draft.basis.kind === 'fixed') return `${String(draft.basis.amount)} ${draft.basis.unit}`;
  return draft.sourceServings === undefined ? 'person' : `person/${String(draft.sourceServings)}`;
}

const fields: readonly [RecipeDiffField, (draft: RecipeDraft) => string][] = [
  ['title', (d) => d.title],
  ['basis', basisText],
  ['ingredients', (d) => formatIngredientLines(d.ingredients)],
  ['steps', (d) => d.steps.join('\n\n')],
  ['times', (d) => `${num(d.prepMinutes)}/${num(d.cookMinutes)}/${num(d.totalMinutes)}`],
  ['tags', (d) => d.tags.join(', ')],
  ['notes', (d) => d.notes ?? ''],
];

/** Empty list: the same recipe. */
export function diffRecipe(before: RecipeDraft, after: RecipeDraft): RecipeFieldDiff[] {
  return fields.flatMap(([field, text]) => {
    const a = text(before);
    const b = text(after);
    return a === b ? [] : [{ field, before: a, after: b }];
  });
}
