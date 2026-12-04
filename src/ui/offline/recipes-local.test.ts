// Tests reading and changing the recipe snapshot on the memory store (ADR-017).
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../api/client.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import { recipesArea } from '../local/store-contract.ts';
import type { Recipe } from '../../domain/model/schema.ts';
import { emptyDeviceState, loadDevice } from './device.ts';
import {
  changeRecipes,
  recipeFromDraft,
  readRecipeSnapshot,
  refreshRecipe,
} from './recipes-local.ts';
import { withRecipe } from './recipes-area.ts';

const recipe = (title: string): Recipe => ({
  id: '00000000-0000-4000-8000-000000000001',
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  status: 'approved',
});

async function device() {
  const store = createMemoryStore(() => 'device-1');
  const state = emptyDeviceState();
  await store.writeArea(recipesArea(5));
  await loadDevice(state, store);
  return { store, state };
}

describe('changeRecipes', () => {
  it('stores the change, keeps seq and stand and updates the count', async () => {
    const { store, state } = await device();
    await changeRecipes(state, store, (s) => withRecipe(s, recipe('Linsensuppe'), 1));
    const stored = await store.readArea('recipes');
    expect(stored?.seq).toBe(5);
    expect(stored?.pulledAt).toBe('2026-11-20T13:00:00.000Z');
    expect((await readRecipeSnapshot(store))?.recipes).toHaveLength(1);
    expect(state.areas.recipes?.count).toBe(1);
  });

  it('does nothing without a copy on the device', async () => {
    const store = createMemoryStore(() => 'device-1');
    const state = emptyDeviceState();
    await changeRecipes(state, store, (s) => withRecipe(s, recipe('Linsensuppe'), 1));
    expect(await readRecipeSnapshot(store)).toBeUndefined();
  });
});

describe('refreshRecipe', () => {
  const answer = (result: ApiResult<{ recipe: Recipe; version: number }>) => () =>
    Promise.resolve(result);

  it('takes the recipe from the answer', async () => {
    const { store, state } = await device();
    const value = { recipe: recipe('Linsensuppe'), version: 2 };
    await refreshRecipe(state, store, value.recipe.id, answer({ ok: true, value }));
    expect((await readRecipeSnapshot(store))?.recipes[0]?.version).toBe(2);
  });

  it('removes the recipe on 404', async () => {
    const { store, state } = await device();
    await changeRecipes(state, store, (s) => withRecipe(s, recipe('Linsensuppe'), 1));
    const id = recipe('').id;
    await refreshRecipe(state, store, id, answer({ ok: false, status: 404, error: 'not-found' }));
    expect((await readRecipeSnapshot(store))?.recipes).toHaveLength(0);
    expect(state.areas.recipes?.count).toBe(0);
  });

  it('keeps the copy when the server cannot be reached', async () => {
    const { store, state } = await device();
    await changeRecipes(state, store, (s) => withRecipe(s, recipe('Linsensuppe'), 1));
    await refreshRecipe(
      state,
      store,
      recipe('').id,
      answer({ ok: false, status: 0, error: 'network' }),
    );
    expect((await readRecipeSnapshot(store))?.recipes).toHaveLength(1);
  });
});

describe('recipeFromDraft', () => {
  it('adds id and status to a fitting draft', () => {
    const { id, status, ...draft } = recipe('Linsensuppe');
    expect(recipeFromDraft(draft, id, status)).toEqual(recipe('Linsensuppe'));
  });

  it('returns nothing for a draft that does not fit', () => {
    expect(recipeFromDraft({ title: '' }, recipe('').id, 'approved')).toBeUndefined();
  });
});
