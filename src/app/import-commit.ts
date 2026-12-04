// Saves the chosen drafts of an import preview as recipes in review and remembers the corrections of the food matching, in one undoable command; no AI call (ADR-031). A replaced recipe keeps its cooking notes (ADR-020).
import { commitRequest } from '../domain/contract/import.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { recipeDraftSchema, type Recipe } from '../domain/model/schema.ts';
import { carryNotes, withoutNotes } from '../domain/model/step-notes.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { learnFoodVariants } from './foods.ts';
import { getRecipe } from './recipes.ts';

export interface CommitOutcome {
  created: number;
  replaced: number;
  skipped: number;
  tx: number | null;
}

const invalid = (findings: Finding[]): CommandResult<never> => ({
  ok: false,
  reason: 'invalid',
  findings,
});

/** Every draft comes back from the device and is checked again; `replace` needs id and version. */
export function commitImport(
  store: DocumentStore,
  ctx: CommandContext,
  input: unknown,
): CommandResult<CommitOutcome> {
  const request = validate(commitRequest, input);
  if (!request.ok) return invalid(request.findings);
  const ops: WriteOp[] = [];
  const count = { created: 0, replaced: 0, skipped: 0 };
  for (const [index, item] of request.value.items.entries()) {
    const path = `items.${String(index)}`;
    if (item.action === 'skip') {
      count.skipped += 1;
      continue;
    }
    const draft = validate(recipeDraftSchema, item.draft);
    if (!draft.ok) {
      return invalid(draft.findings.map((f) => ({ ...f, path: `${path}.draft.${f.path}` })));
    }
    if (item.action === 'create') {
      const id = ctx.newId();
      const recipe: Recipe = { ...draft.value, id, status: 'review' };
      ops.push({ type: 'put', kind: 'recipe', id, expectedVersion: null, data: recipe });
      count.created += 1;
      continue;
    }
    if (item.existingId === undefined || item.expectedVersion === undefined) {
      return invalid([{ level: 'error', path, code: 'replace-needs-version' }]);
    }
    // The household's notes stay with the stored recipe, not with the import (N1, ADR-020).
    const imported = withoutNotes(draft.value);
    const stored = getRecipe(store, item.existingId)?.recipe;
    const notes = stored === undefined ? {} : carryNotes(stored, imported.steps.length);
    const recipe: Recipe = { ...imported, ...notes, id: item.existingId, status: 'review' };
    ops.push({
      type: 'put',
      kind: 'recipe',
      id: item.existingId,
      expectedVersion: item.expectedVersion,
      data: recipe,
    });
    count.replaced += 1;
  }
  ops.push(...learnFoodVariants(store, request.value.corrections));
  if (ops.length === 0) return { ok: true, value: { ...count, tx: null } };
  const result = store.write({ command: 'import.commit', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { ...count, tx: result.tx } };
}
