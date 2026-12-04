// Cooking notes with AI: preview of the suggested changes, one undoable command for the accepted ones, and „Als Notiz speichern“ without AI (N2, ADR-020, ADR-029).
import {
  applyNoteChanges,
  fitsRecipe,
  recipeNotesTask,
  toNoteChanges,
  type NoteChange,
} from '../domain/ai/note-tasks.ts';
import type { AiFailure } from '../domain/ai/task.ts';
import { recipeFoods } from '../domain/foods/household.ts';
import { buildFoodIndex } from '../domain/foods/match.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { recipeSchema, type Recipe, type RecipeDraft } from '../domain/model/schema.ts';
import { KITCHEN_NOTES_MAX } from '../domain/model/step-notes.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { runAiTask, type AiDeps } from './ai.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { getRecipe } from './recipes.ts';

export type NotesPreview =
  | {
      ok: true;
      version: number;
      changes: NoteChange[];
      dropped: number;
      before: RecipeDraft;
      after: RecipeDraft;
    }
  | { ok: false; reason: AiFailure };

function draftOf(recipe: Recipe): RecipeDraft {
  const draft: Partial<Recipe> & RecipeDraft = { ...recipe };
  delete draft.id;
  delete draft.status;
  return draft;
}

function foodIndex(store: DocumentStore) {
  return buildFoodIndex(recipeFoods(listFoods(store).foods.map((entry) => entry.food)));
}

/** Asks the AI once; `undefined` if the recipe does not exist. Nothing is written. */
export async function previewNotes(
  deps: AiDeps,
  request: { recipeId: string; text: string },
): Promise<NotesPreview | undefined> {
  const stored = getRecipe(deps.store, request.recipeId);
  if (stored === undefined) return undefined;
  const before = draftOf(stored.recipe);
  const outcome = await runAiTask(deps, recipeNotesTask(before, request.text));
  if (!outcome.ok) return { ok: false, reason: outcome.reason };
  const { changes, dropped } = toNoteChanges(outcome.value, before);
  const after = applyNoteChanges(before, changes, foodIndex(deps.store));
  return { ok: true, version: stored.version, changes, dropped, before, after };
}

function write(
  store: DocumentStore,
  ctx: CommandContext,
  command: string,
  id: string,
  version: number,
  recipe: Recipe,
): CommandResult<{ version: number; tx: number }> {
  const checked = validate(recipeSchema, recipe);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write({ command, by: ctx.by, at: ctx.now }, [
    { type: 'put', kind: 'recipe', id, expectedVersion: version, data: checked.value },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/**
 * Command `recipe.apply-notes`: the accepted changes, checked against the stored recipe, in one write.
 * A version other than the stored one is a `conflict`, so indexes never point at the wrong line.
 */
export function applyNotes(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { version: number; changes: readonly NoteChange[] },
): CommandResult<{ version: number; tx: number }> {
  const stored = getRecipe(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  if (stored.version !== input.version) {
    return { ok: false, reason: 'conflict', actualVersion: stored.version };
  }
  const findings: Finding[] = input.changes.flatMap((change, index) =>
    fitsRecipe(change, stored.recipe)
      ? []
      : [{ level: 'error' as const, path: `changes.${String(index)}`, code: 'change-range' }],
  );
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const after = applyNoteChanges(stored.recipe, input.changes, foodIndex(store));
  const recipe: Recipe = { ...after, id, status: stored.recipe.status };
  return write(store, ctx, 'recipe.apply-notes', id, input.version, recipe);
}

/** `2026-11-21` → `21.11.2026`. */
export const germanDate = (date: string): string => date.split('-').reverse().join('.');

/** Command `recipe.append-note`: „{datum}: {text}“ on a new line at the end of „Unsere Notizen“. */
export function appendNote(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { version: number; text: string },
  today: string,
): CommandResult<{ version: number; tx: number }> {
  const stored = getRecipe(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const line = `${germanDate(today)}: ${input.text.trim()}`;
  const kitchenNotes = [stored.recipe.kitchenNotes, line]
    .filter((part) => part !== undefined)
    .join('\n')
    .slice(0, KITCHEN_NOTES_MAX)
    .trim();
  return write(store, ctx, 'recipe.append-note', id, input.version, {
    ...stored.recipe,
    kitchenNotes,
  });
}
