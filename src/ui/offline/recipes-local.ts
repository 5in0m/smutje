// Reads and changes the recipe snapshot on the device: lists and views read it, own writes keep it current (ADR-017).
import { recipeResponse } from '../../domain/contract/recipes.ts';
import { recipeSnapshotResponse, type RecipeSnapshot } from '../../domain/contract/sync.ts';
import { recipeSchema, type Recipe } from '../../domain/model/schema.ts';
import { getJson, type ApiResult } from '../api/client.ts';
import type { LocalStore } from '../local/store.ts';
import type { DeviceState } from './device.ts';
import { withRecipe, withoutRecipe } from './recipes-area.ts';

export type GetRecipe = (id: string) => Promise<ApiResult<{ recipe: Recipe; version: number }>>;

/** One recipe from the server. */
export const getRecipeFromServer: GetRecipe = (id) =>
  getJson(`/api/recipes/${encodeURIComponent(id)}`, recipeResponse);

/** The snapshot of the device; `undefined` before the first sync or when the copy does not fit. */
export async function readRecipeSnapshot(store: LocalStore): Promise<RecipeSnapshot | undefined> {
  const stored = await store.readArea('recipes');
  const parsed = recipeSnapshotResponse.safeParse(stored?.data);
  return parsed.success ? parsed.data : undefined;
}

/** Stores the snapshot after an own write; seq and stand stay, the count follows. Without a copy nothing happens. */
export async function changeRecipes(
  device: DeviceState,
  store: LocalStore,
  change: (snapshot: RecipeSnapshot) => RecipeSnapshot,
): Promise<void> {
  const stored = await store.readArea('recipes');
  const current = await readRecipeSnapshot(store);
  if (stored === undefined || current === undefined) return;
  const next = change(current);
  await store.writeArea({ ...stored, data: next });
  const info = device.areas.recipes;
  if (info !== undefined) info.count = next.recipes.length;
}

/** After an undo or redo: takes exactly this recipe from the server; 404 means it is gone. */
export async function refreshRecipe(
  device: DeviceState,
  store: LocalStore,
  id: string,
  get: GetRecipe,
): Promise<void> {
  const answer = await get(id);
  if (answer.ok) {
    await changeRecipes(device, store, (s) =>
      withRecipe(s, answer.value.recipe, answer.value.version),
    );
  } else if (answer.status === 404) {
    await changeRecipes(device, store, (s) => withoutRecipe(s, id));
  }
}

/** The recipe as the server stored it after `draft` was sent; `undefined` if the draft does not fit the schema. */
export function recipeFromDraft(
  draft: Record<string, unknown>,
  id: string,
  status: Recipe['status'],
): Recipe | undefined {
  const parsed = recipeSchema.safeParse({ ...draft, id, status });
  return parsed.success ? parsed.data : undefined;
}
