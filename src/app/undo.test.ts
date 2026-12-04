// Tests undo and redo of recipe commands and the demo load, and the conflict after a foreign change (ADR-003).
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { loadDemoRecipes } from './demo.ts';
import { createRecipe, deleteRecipe, getRecipe, listRecipes, updateRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const draft = (title: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [],
  steps: [],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-19T10:00:00.000Z', newId: () => id((ids += 1)) };
});

function txOf(result: { ok: true; value: { tx: number | null } } | { ok: false }): number {
  if (!result.ok || result.value.tx === null) throw new Error('command failed');
  return result.value.tx;
}

describe('undoTx', () => {
  it('removes a created recipe and brings it back on redo with a new version', () => {
    const tx = txOf(createRecipe(store, ctx, draft('Suppe')));
    const undo = undoTx(store, ctx, tx);
    expect(undo).toEqual({ ok: true, value: { tx: 2 } });
    expect(getRecipe(store, id(1))).toBeUndefined();
    expect(store.changesOfTx(2)[0]?.command).toBe('undo:1');

    expect(undoTx(store, ctx, 2)).toEqual({ ok: true, value: { tx: 3 } });
    expect(getRecipe(store, id(1))).toMatchObject({ version: 3, recipe: { title: 'Suppe' } });
    expect(store.changesOfTx(3)[0]?.command).toBe('undo:2');
  });

  it('brings back the old title after an update', () => {
    createRecipe(store, ctx, draft('Suppe'));
    const tx = txOf(updateRecipe(store, ctx, id(1), 1, draft('Eintopf')));
    expect(undoTx(store, ctx, tx).ok).toBe(true);
    expect(getRecipe(store, id(1))).toMatchObject({ version: 3, recipe: { title: 'Suppe' } });
  });

  it('brings back a deleted recipe', () => {
    createRecipe(store, ctx, draft('Suppe'));
    const tx = txOf(deleteRecipe(store, ctx, id(1), 1));
    expect(undoTx(store, ctx, tx).ok).toBe(true);
    expect(getRecipe(store, id(1))).toMatchObject({ version: 3, recipe: { title: 'Suppe' } });
  });

  it('reports a conflict when someone changed the recipe since', () => {
    const tx = txOf(createRecipe(store, ctx, draft('Suppe')));
    updateRecipe(store, { ...ctx, by: 'maat' }, id(1), 1, draft('Eintopf'));
    expect(undoTx(store, ctx, tx)).toEqual({ ok: false, reason: 'conflict', actualVersion: 2 });
    expect(getRecipe(store, id(1))?.recipe.title).toBe('Eintopf');
  });

  it('answers not-found for an unknown tx', () => {
    expect(undoTx(store, ctx, 42)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('does not undo the person of a new account', () => {
    const person = {
      id: id(7),
      name: 'Crew',
      diet: 'all',
      dislikes: [],
      intolerances: [],
      favorites: [],
    };
    const written = store.write({ command: 'create-account', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'person', id: id(7), expectedVersion: null, data: person },
    ]);
    expect(undoTx(store, ctx, written.ok ? written.tx : 0)).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(store.get('person', id(7))).toBeDefined();
  });

  it('removes all seven demo recipes in one step', () => {
    const loaded = loadDemoRecipes(store, ctx);
    expect(loaded).toEqual({ ok: true, value: { tx: 1, count: 7 } });
    expect(listRecipes(store).recipes).toHaveLength(7);
    expect(listRecipes(store).recipes.every((r) => r.status === 'approved')).toBe(true);
    expect(store.changesOfTx(1)[0]?.command).toBe('demo.load');

    expect(loadDemoRecipes(store, ctx)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: null,
    });
    const undo = undoTx(store, ctx, 1);
    expect(undo).toEqual({ ok: true, value: { tx: 8 } });
    expect(store.changesOfTx(8)).toHaveLength(7);
    expect(listRecipes(store).recipes).toHaveLength(0);
  });
});
