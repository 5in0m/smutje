// Loads the invented demo recipes into an empty recipe collection, as one command (ARCHITECTURE.md §12, ADR-008).
import { demoRecipes } from '../domain/model/demo.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

/** `conflict` if there is any recipe already. */
export function loadDemoRecipes(
  store: DocumentStore,
  ctx: CommandContext,
): CommandResult<{ tx: number; count: number }> {
  if (store.list('recipe').length > 0) {
    return { ok: false, reason: 'conflict', actualVersion: null };
  }
  const ops = demoRecipes.map((draft): WriteOp => {
    const id = ctx.newId();
    return {
      type: 'put',
      kind: 'recipe',
      id,
      expectedVersion: null,
      data: { ...draft, id, status: 'approved' },
    };
  });
  const result = store.write({ command: 'demo.load', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx, count: ops.length } };
}
