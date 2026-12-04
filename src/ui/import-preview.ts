// Pure helpers of the page "Rezept hinzufügen": choices per recipe, food corrections, commit body and texts (ARCHITECTURE.md §9, ADR-031).
import type { z } from 'zod';
import { normalizeName } from '../domain/foods/normalize.ts';
import type { Finding } from '../domain/model/result.ts';
import type {
  CommitRequest,
  previewItemSchema,
  previewResponse,
} from '../domain/contract/import.ts';
import { de } from './i18n/de.ts';

export type PreviewItem = z.infer<typeof previewItemSchema>;
export type Preview = z.infer<typeof previewResponse>['preview'];
export type ImportKind = 'link' | 'photo' | 'text' | 'file';

/** `selected`: the tick in the list; `replace`: "Übernehmen" instead of "Behalten" for a changed recipe. */
export interface Choice {
  selected: boolean;
  replace: boolean;
}

/** What the texts need of a finding of the server. */
export type SourceFinding = Pick<Finding, 'level' | 'code'>;

export interface Correction {
  text: string;
  foodId: string;
}

/** New and changed recipes are ticked, unchanged ones not; a changed one is kept until "Übernehmen". */
export function initialChoices(items: readonly PreviewItem[]): Choice[] {
  return items.map((item) => ({ selected: item.status !== 'same', replace: false }));
}

export function actionOf(item: PreviewItem, choice: Choice): 'create' | 'replace' | 'skip' {
  if (!choice.selected || item.status === 'same') return 'skip';
  if (item.status === 'new') return 'create';
  return choice.replace && item.existing !== undefined ? 'replace' : 'skip';
}

/** How many recipes a tap on "Speichern" writes. */
export function saveCount(items: readonly PreviewItem[], choices: readonly Choice[]): number {
  return items.filter((item, i) => {
    const choice = choices[i];
    return choice !== undefined && actionOf(item, choice) !== 'skip';
  }).length;
}

export function statusCounts(items: readonly PreviewItem[]): Record<PreviewItem['status'], number> {
  const counts = { new: 0, same: 0, changed: 0 };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

export function commitBody(
  items: readonly PreviewItem[],
  choices: readonly Choice[],
  corrections: readonly Correction[],
): CommitRequest {
  return {
    items: items.map((item, i) => {
      const action = actionOf(item, choices[i] ?? { selected: false, replace: false });
      if (action !== 'replace' || item.existing === undefined) return { draft: item.draft, action };
      return {
        draft: item.draft,
        action,
        existingId: item.existing.id,
        expectedVersion: item.existing.version,
      };
    }),
    corrections: [...corrections],
  };
}

/** The item with the food of one ingredient changed by hand; `null` removes the match. */
export function withFood(item: PreviewItem, path: string, foodId: string | null): PreviewItem {
  const index = Number(path.split('.')[1]);
  const ingredients = item.draft.ingredients.map((ingredient, i) => {
    if (i !== index) return ingredient;
    if (foodId !== null) return { ...ingredient, foodId };
    const rest = { ...ingredient };
    delete rest.foodId;
    return rest;
  });
  const matches = item.matches.map((match) =>
    match.path === path ? { ...match, foodId, via: null } : match,
  );
  return { ...item, draft: { ...item.draft, ingredients }, matches };
}

/** Only a change to a food is remembered; "Keine Zuordnung" drops an earlier correction of the same name. */
export function noteCorrection(
  corrections: readonly Correction[],
  text: string,
  foodId: string | null,
): Correction[] {
  const key = text.trim().toLocaleLowerCase('de');
  const others = corrections.filter((c) => c.text.trim().toLocaleLowerCase('de') !== key);
  return foodId === null ? others : [...others, { text: text.trim().slice(0, 200), foodId }];
}

/** The food list with a new food, sorted by name. */
export function withNewFood<T extends { id: string; name: string }>(
  foods: readonly T[],
  food: T,
): T[] {
  return [...foods.filter((f) => f.id !== food.id), food].sort((a, b) =>
    a.name.localeCompare(b.name, 'de'),
  );
}

/** Every ingredient of the preview whose text is the same as `text` after normalizing. */
export function sameTextPaths(
  items: readonly PreviewItem[],
  text: string,
): { index: number; path: string }[] {
  const key = normalizeName(text);
  return items.flatMap((item, index) =>
    item.matches
      .filter((match) => normalizeName(match.name) === key)
      .map((match) => ({ index, path: match.path })),
  );
}

/** Ingredients whose food is no longer in the list (e.g. after "Rückgängig"). */
export function missingFoodPaths(
  items: readonly PreviewItem[],
  foodIds: ReadonlySet<string>,
): { index: number; path: string }[] {
  return items.flatMap((item, index) =>
    item.matches
      .filter((match) => match.foodId !== null && !foodIds.has(match.foodId))
      .map((match) => ({ index, path: match.path })),
  );
}

const FETCH_REASONS = ['timeout', 'too-many-redirects', 'network', 'bad-encoding', 'http'];

/** One text per problem of the source; unknown codes of a file mean the file cannot be read. */
export function findingText(finding: SourceFinding, kind: ImportKind): string {
  const { code } = finding;
  if (Object.hasOwn(de.import.errors, code)) {
    return de.import.errors[code as keyof typeof de.import.errors];
  }
  if (FETCH_REASONS.includes(code)) return de.import.errors.fetch;
  if (code === 'too-many') return de.import.errors['too-large'];
  if (code === 'empty') return de.findings.too_small;
  return kind === 'file' ? de.import.errors['bad-file'] : de.findings.other;
}

/** Distinct texts of the errors, in order. */
export function errorTexts(findings: readonly SourceFinding[], kind: ImportKind): string[] {
  const texts = findings.filter((f) => f.level === 'error').map((f) => findingText(f, kind));
  return [...new Set(texts)];
}

/** The note when the AI could not read the source. */
export function failureNotice(preview: Preview, kind: ImportKind): string | undefined {
  if (kind === 'photo' && preview.items.length === 0 && preview.ai.failed !== undefined) {
    return de.import.photoFailed;
  }
  const failed = preview.items.some((item) =>
    item.draft.reviewNotes.some((note) => note.code === 'ai-failed'),
  );
  return failed ? de.import.aiFailedSaved : undefined;
}

/** The id of the one new recipe after saving: in the device's list now, not before, with the same title. */
export function savedRecipeId(
  before: ReadonlySet<string>,
  after: readonly { id: string; title: string }[],
  title: string,
): string | undefined {
  const found = after.filter((r) => !before.has(r.id) && r.title === title);
  return found.length === 1 ? found[0]?.id : undefined;
}
