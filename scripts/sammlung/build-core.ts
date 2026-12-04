// Builds the base stock of recipes from capture files: per-person amounts, review notes, duplicates (ADR-010).
import { formatIngredientLines } from '../../src/domain/ingredients/format-line.ts';
import { parseIngredientLines } from '../../src/domain/ingredients/parse-line.ts';
import { parseYield, toPerPerson } from '../../src/domain/ingredients/yield.ts';
import type { Finding } from '../../src/domain/model/result.ts';
import { validate } from '../../src/domain/model/result.ts';
import {
  recipeDraftSchema,
  type RecipeDraft,
  type RecipeExchange,
  type ReviewNote,
} from '../../src/domain/model/schema.ts';
import type { CaptureFile, CaptureRecipe } from './capture-schema.ts';

export interface BuildStats {
  files: number;
  invalidFiles: number;
  recipesIn: number;
  recipesOut: number;
  merged: number;
  withNotes: number;
  notesByCode: Record<string, number>;
  skippedPages: number;
}

interface Entry {
  draft: RecipeDraft;
  sourceFile: string;
  page: number;
  titleKey: string;
  ingredientKey: string;
}

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const titleKey = (title: string): string =>
  squash(title.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' '));
const ingredientKey = (lines: readonly string[]): string =>
  lines
    .map((line) => squash(line.toLowerCase()))
    .filter((line) => line !== '')
    .join('\n');
const where = (entry: Entry): string => `${entry.sourceFile} S. ${String(entry.page)}`;

function toDraft(recipe: CaptureRecipe, key: string): RecipeDraft {
  const parsed = parseYield(recipe.yieldText);
  const ingredients = toPerPerson(parseIngredientLines(recipe.ingredients.join('\n')), parsed);
  const draft: RecipeDraft = {
    title: recipe.title,
    basis: parsed.basis,
    ingredients,
    steps: recipe.steps,
    tags: [...new Set(recipe.tags)],
    source: { kind: 'pdf', key },
    reviewNotes: [...recipe.reviewNotes, ...parsed.notes],
  };
  if (parsed.sourceServings !== undefined) draft.sourceServings = parsed.sourceServings;
  if (recipe.prepMinutes !== undefined) draft.prepMinutes = recipe.prepMinutes;
  if (recipe.cookMinutes !== undefined) draft.cookMinutes = recipe.cookMinutes;
  if (recipe.totalMinutes !== undefined) draft.totalMinutes = recipe.totalMinutes;
  if (recipe.notes !== undefined) draft.notes = recipe.notes;
  return draft;
}

function collect(captures: readonly CaptureFile[], findings: Finding[]): Entry[] {
  const ordered = [...captures].sort(
    (a, b) =>
      a.sourceFile.localeCompare(b.sourceFile) ||
      Number.parseInt(a.pages) - Number.parseInt(b.pages),
  );
  const perPage = new Map<string, number>();
  const entries: Entry[] = [];
  for (const capture of ordered) {
    for (const recipe of capture.recipes) {
      const pageKey = `${capture.sourceFile}#${String(recipe.page)}`;
      const count = (perPage.get(pageKey) ?? 0) + 1;
      perPage.set(pageKey, count);
      const key = `pdf:${pageKey}${count === 1 ? '' : `-${String(count)}`}`;
      const draft = toDraft(recipe, key);
      const checked = validate(recipeDraftSchema, draft);
      if (!checked.ok) {
        findings.push(
          ...checked.findings.map((finding) => ({ ...finding, path: `${key} ${finding.path}` })),
        );
        continue;
      }
      entries.push({
        draft: checked.value,
        sourceFile: capture.sourceFile,
        page: recipe.page,
        titleKey: titleKey(recipe.title),
        ingredientKey: ingredientKey(recipe.ingredients),
      });
    }
  }
  return entries.sort((a, b) => a.sourceFile.localeCompare(b.sourceFile) || a.page - b.page);
}

function addNote(draft: RecipeDraft, note: ReviewNote): void {
  draft.reviewNotes = [...draft.reviewNotes, note];
}

/** Merges exact duplicates into the first entry; marks same-title variants with `duplicate`. */
function dedupe(entries: readonly Entry[]): { kept: Entry[]; merged: number } {
  const byTitle = new Map<string, Entry[]>();
  for (const entry of entries)
    byTitle.set(entry.titleKey, [...(byTitle.get(entry.titleKey) ?? []), entry]);
  const kept: Entry[] = [];
  let merged = 0;
  for (const group of byTitle.values()) {
    const variants: Entry[] = [];
    for (const entry of group) {
      const same = variants.find((variant) => variant.ingredientKey === entry.ingredientKey);
      if (same === undefined) {
        variants.push(entry);
        continue;
      }
      merged++;
      const line = `Auch in: ${where(entry)}`;
      same.draft.notes = same.draft.notes === undefined ? line : `${same.draft.notes}\n${line}`;
    }
    if (variants.length > 1) {
      for (const variant of variants) {
        for (const other of variants.filter((candidate) => candidate !== variant)) {
          addNote(variant.draft, {
            path: 'title',
            code: 'duplicate',
            text: `Gleicher Titel wie in ${where(other)}`,
          });
        }
      }
    }
    kept.push(...variants);
  }
  return { kept, merged };
}

export function buildBestand(captures: readonly CaptureFile[]): {
  exchange: RecipeExchange;
  stats: BuildStats;
  findings: Finding[];
} {
  const findings: Finding[] = [];
  const { kept, merged } = dedupe(collect(captures, findings));
  const recipes = kept
    .map(({ draft }) => ({ ...draft, status: 'review' as const }))
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title, 'de') ||
        (a.source.key ?? '').localeCompare(b.source.key ?? ''),
    );
  const notesByCode: Record<string, number> = {};
  for (const recipe of recipes) {
    for (const note of recipe.reviewNotes)
      notesByCode[note.code] = (notesByCode[note.code] ?? 0) + 1;
  }
  const stats: BuildStats = {
    files: captures.length,
    invalidFiles: 0,
    recipesIn: captures.reduce((total, capture) => total + capture.recipes.length, 0),
    recipesOut: recipes.length,
    merged,
    withNotes: recipes.filter((recipe) => recipe.reviewNotes.length > 0).length,
    notesByCode,
    skippedPages: captures.reduce((total, capture) => total + capture.skipped.length, 0),
  };
  return { exchange: { format: 'smutje.recipes', version: 1, recipes }, stats, findings };
}

/** Readable form of one recipe for the hand check (step 11): as printed and per person. */
export function renderRecipes(
  recipes: RecipeExchange['recipes'],
  originals: ReadonlyMap<string, CaptureRecipe>,
): string {
  const blocks = recipes.map((recipe) => {
    const original = originals.get(recipe.source.key ?? '');
    const basis =
      recipe.basis.kind === 'fixed'
        ? `${String(recipe.basis.amount)} ${recipe.basis.unit}`
        : `je Person (Original: ${String(recipe.sourceServings ?? '?')})`;
    const lines = [
      `## ${recipe.title}`,
      `Quelle: ${recipe.source.key ?? '-'} · Mengenangabe: ${original?.yieldText ?? '-'} · Grundmenge: ${basis}`,
      '',
      'Zutaten wie gedruckt:',
      ...(original?.ingredients ?? []).map((line) => `- ${line}`),
      '',
      'Zutaten je Person:',
      ...formatIngredientLines(recipe.ingredients)
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => `- ${line}`),
      '',
      'Schritte:',
      ...recipe.steps.map((step, i) => `${String(i + 1)}. ${step}`),
    ];
    if (recipe.reviewNotes.length > 0) {
      lines.push(
        '',
        'Hinweise:',
        ...recipe.reviewNotes.map(
          (n) => `- ${n.code} (${n.path})${n.text === undefined ? '' : `: ${n.text}`}`,
        ),
      );
    }
    return lines.join('\n');
  });
  return `${blocks.join('\n\n')}\n`;
}
