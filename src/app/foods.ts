// Use cases of foods: the database holds them, the catalog in code is only the default; learned spellings from imports (ADR-022, ADR-031).
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import { previousDefaults } from '../domain/foods/catalog/previous.ts';
import { HOUSEHOLD_AISLES, householdDefaults } from '../domain/foods/household.ts';
import { buildFoodIndex, matchFood } from '../domain/foods/match.ts';
import { normalizeName } from '../domain/foods/normalize.ts';
import { slugFromName } from '../domain/model/slug.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { foodSchema, type Food } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';
import { withoutInStores } from './store-cleanup.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

export interface FoodEntry {
  food: Food;
  version: number;
}

/** What belongs to the household and survives a default: learned spellings, minimum stock, own location (ADR-031, ADR-053). */
function withHouseholdPart(preset: Food, stored: Food | undefined): Food {
  if (stored === undefined) return preset;
  const { learned, keep, locationId } = stored;
  return {
    ...preset,
    ...(learned === undefined ? {} : { learned }),
    ...(keep === undefined ? {} : { keep }),
    ...(locationId === undefined ? {} : { locationId }),
  };
}

/** `unknown-location` when the food names a location the settings do not have (V10). */
function locationFindings(store: DocumentStore, food: Food): Finding[] {
  const { locationId } = food;
  if (locationId === undefined) return [];
  if (getSettings(store).locations.some((location) => location.id === locationId)) return [];
  return [{ level: 'error', path: 'locationId', code: 'unknown-location' }];
}

function put(food: Food, expectedVersion: number | null): WriteOp {
  return { type: 'put', kind: 'food', id: food.id, expectedVersion, data: food };
}

/** Adds every default food missing in the store as one command `food.seed`; existing foods stay untouched. A default whose name or spelling already belongs to another stored food is skipped and named in `skipped`. */
export function seedFoods(
  store: DocumentStore,
  ctx: CommandContext,
  defaults: readonly Food[] = foodCatalog,
): { count: number; skipped: string[]; tx: number | null } {
  const taken = new Set(
    listFoods(store).foods.flatMap(({ food }) => [food.name, ...food.synonyms].map(normalizeName)),
  );
  const skipped: string[] = [];
  const ops: WriteOp[] = [];
  for (const food of defaults) {
    // A document that exists counts as present, even if it is invalid; it is never overwritten.
    if (store.get('food', food.id) !== undefined) continue;
    if ([food.name, ...food.synonyms].some((text) => taken.has(normalizeName(text)))) {
      skipped.push(food.id);
    } else {
      ops.push(put(food, null));
    }
  }
  if (ops.length === 0) return { count: 0, skipped, tx: null };
  const result = store.write({ command: 'food.seed', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) throw new Error('food.seed: a food appeared while seeding');
  return { count: ops.length, skipped, tx: result.tx };
}

const sameList = (
  a: readonly number[] | readonly string[],
  b: readonly number[] | readonly string[],
): boolean => a.length === b.length && a.every((value, i) => value === b[i]);

/** Equal in everything the catalog sets; `learned` is the household's and does not count. */
function sameFood(a: Food, b: Food): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.aisle === b.aisle &&
    a.diet === b.diet &&
    a.household === b.household &&
    sameList(a.synonyms, b.synonyms) &&
    sameList(a.season, b.season) &&
    sameList(a.available, b.available)
  );
}

/** Replaces a stored food by its current default if it still equals an earlier default (ignoring `learned`); learned spellings, minimum stock and own location stay. One command `food.update-defaults`. */
export function updateDefaultFoods(
  store: DocumentStore,
  ctx: CommandContext,
  previous: readonly Food[] = previousDefaults,
  defaults: readonly Food[] = foodCatalog,
): { count: number; tx: number | null } {
  const ops: WriteOp[] = [];
  for (const preset of defaults) {
    const entry = getFood(store, preset.id);
    if (entry === undefined || sameFood(entry.food, preset)) continue;
    const earlier = previous.some((old) => sameFood(entry.food, old));
    if (!earlier) continue;
    ops.push(put(withHouseholdPart(preset, entry.food), entry.version));
  }
  if (ops.length === 0) return { count: 0, tx: null };
  const result = store.write({ command: 'food.update-defaults', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) throw new Error('food.update-defaults: a food changed while updating');
  return { count: ops.length, tx: result.tx };
}

/** All valid foods, sorted by name (de), then id; invalid documents are counted. */
export function listFoods(store: DocumentStore): { foods: FoodEntry[]; invalid: number } {
  const foods: FoodEntry[] = [];
  let invalid = 0;
  for (const doc of store.list('food')) {
    const parsed = foodSchema.safeParse(doc.data);
    if (parsed.success) foods.push({ food: parsed.data, version: doc.version });
    else invalid += 1;
  }
  foods.sort(
    (a, b) =>
      a.food.name.localeCompare(b.food.name, 'de') ||
      (a.food.id < b.food.id ? -1 : a.food.id > b.food.id ? 1 : 0),
  );
  return { foods, invalid };
}

export function getFood(store: DocumentStore, id: string): FoodEntry | undefined {
  const doc = store.get('food', id);
  if (doc === undefined) return undefined;
  const parsed = foodSchema.safeParse(doc.data);
  return parsed.success ? { food: parsed.data, version: doc.version } : undefined;
}

export function updateFood(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
): CommandResult<{ version: number; tx: number }> {
  const checked = validate(foodSchema, input);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  if (checked.value.id !== id) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'id-mismatch' }],
    };
  }
  if (store.get('food', id) === undefined) return { ok: false, reason: 'not-found' };
  const located = locationFindings(store, checked.value);
  if (located.length > 0) return { ok: false, reason: 'invalid', findings: located };
  const result = store.write({ command: 'food.update', by: ctx.by, at: ctx.now }, [
    put(checked.value, expectedVersion),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** The default of `id` from the catalog, to show next to the household's version; own foods have none (ADR-022). */
export function defaultFood(id: string, defaults: readonly Food[] = foodCatalog): Food | undefined {
  return defaults.find((food) => food.id === id);
}

/** Writes the default of `id` back; learned spellings, minimum stock and own location stay (ADR-022, ADR-031, ADR-053). */
export function resetFood(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  defaults: readonly Food[] = foodCatalog,
): CommandResult<{ version: number; tx: number }> {
  const preset = defaults.find((food) => food.id === id);
  if (preset === undefined) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'not-in-catalog' }],
    };
  }
  if (store.get('food', id) === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'food.reset', by: ctx.by, at: ctx.now }, [
    put(withHouseholdPart(preset, getFood(store, id)?.food), expectedVersion),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

export function isCatalogFood(id: string, defaults: readonly Food[] = foodCatalog): boolean {
  return defaults.some((food) => food.id === id);
}

/**
 * Command `food.create`: an own food; the id comes from the name, a sent id does not count (ADR-022).
 * A household article (P29) gets season, availability and diet from `householdDefaults` and must lie
 * in one of `HOUSEHOLD_AISLES`.
 */
export function createFood(
  store: DocumentStore,
  ctx: CommandContext,
  input: { food: unknown },
): CommandResult<{ id: string; version: number; tx: number }> {
  const raw = input.food;
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const name = typeof record['name'] === 'string' ? record['name'] : '';
  const entries = listFoods(store).foods;
  // `neu` is the address of the new-food page.
  const taken = new Set([...store.list('food').map((doc) => doc.id), 'neu']);
  const id = slugFromName(name, taken, 'lebensmittel');
  const household = record['household'] === true ? householdDefaults() : {};
  const checked = validate(foodSchema, { ...record, ...household, id });
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const aisles: readonly string[] = HOUSEHOLD_AISLES;
  if (checked.value.household === true && !aisles.includes(checked.value.aisle)) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'aisle', code: 'household-aisle' }],
    };
  }
  const located = locationFindings(store, checked.value);
  if (located.length > 0) return { ok: false, reason: 'invalid', findings: located };
  const key = normalizeName(checked.value.name);
  const clash = entries.some(({ food }) =>
    [food.name, ...food.synonyms, ...(food.learned ?? [])].some((t) => normalizeName(t) === key),
  );
  if (clash) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'name-taken' }],
    };
  }
  const result = store.write({ command: 'food.create', by: ctx.by, at: ctx.now }, [
    put(checked.value, null),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

/** Command `food.delete`: only an own food that no recipe, pantry entry or product names; takes it out of every store (L3). */
export function deleteFood(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (isCatalogFood(id)) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'catalog-food' }],
    };
  }
  if (store.get('food', id) === undefined) return { ok: false, reason: 'not-found' };
  const recipes = readAllRecipes(store).recipes.filter(({ recipe }) =>
    recipe.ingredients.some((ingredient) => ingredient.foodId === id),
  ).length;
  const pantry = store
    .list('pantry-item')
    .filter((doc) => (doc.data as { foodId?: unknown } | null)?.foodId === id).length;
  const products = store
    .list('product')
    .filter((doc) => (doc.data as { foodId?: unknown } | null)?.foodId === id).length;
  if (recipes > 0 || pantry > 0 || products > 0) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [
        { level: 'error', path: 'id', code: 'in-use', params: { recipes, pantry, products } },
      ],
    };
  }
  const result = store.write({ command: 'food.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'food', id, expectedVersion },
    ...withoutInStores(store, 'food', id),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

/** Command `food.forget-learned`: removes one normalized text from `learned`. */
export function forgetLearned(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  text: string,
  expectedVersion: number,
): CommandResult<{ version: number; tx: number }> {
  const entry = getFood(store, id);
  if (entry === undefined) return { ok: false, reason: 'not-found' };
  const key = normalizeName(text);
  const learned = entry.food.learned ?? [];
  if (!learned.includes(key)) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'text', code: 'not-learned' }],
    };
  }
  const result = store.write({ command: 'food.forget-learned', by: ctx.by, at: ctx.now }, [
    put({ ...entry.food, learned: learned.filter((t) => t !== key) }, expectedVersion),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

export const MAX_LEARNED = 200;

/**
 * Write operations that remember explicit corrections of the food matching; they go into the
 * command of the import, no command of their own (ADR-031). The normalized text moves to the end
 * of `learned` of the target (the oldest drops out past 200) and leaves every other food. If the
 * rule alone already finds the target, nothing is added there.
 */
export function learnFoodVariants(
  store: DocumentStore,
  corrections: readonly { text: string; foodId: string }[],
): WriteOp[] {
  const entries = listFoods(store).foods;
  const index = buildFoodIndex(entries.map((entry) => entry.food));
  const byId = new Map(entries.map((entry) => [entry.food.id, entry]));
  const changed = new Map<string, Food>();
  const current = (id: string): Food | undefined => changed.get(id) ?? byId.get(id)?.food;
  for (const correction of corrections) {
    const text = normalizeName(correction.text).slice(0, 60).trim();
    if (text === '' || !byId.has(correction.foodId)) continue;
    for (const entry of entries) {
      const food = current(entry.food.id);
      if (food?.learned?.includes(text) !== true) continue;
      changed.set(food.id, { ...food, learned: food.learned.filter((t) => t !== text) });
    }
    if (matchFood(text, index) === correction.foodId) continue;
    const target = current(correction.foodId);
    if (target === undefined) continue;
    const learned = [...(target.learned ?? []), text].slice(-MAX_LEARNED);
    changed.set(target.id, { ...target, learned });
  }
  return [...changed.values()].map((food) => put(food, byId.get(food.id)?.version ?? null));
}
