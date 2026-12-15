// Use cases of the pantry: list, create, update, delete, merge; every change is one command, a dropped photo goes with it (ARCHITECTURE.md §5, ADR-011, ADR-012, ADR-038).
import type { PantryEntry } from '../domain/contract/pantry.ts';
import { measuresOf } from '../domain/foods/measures.ts';
import { itemInFill } from '../domain/model/package.ts';
import { mergeGroups, mergeItems } from '../domain/model/pantry-merge.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { pantryItemSchema, type PantryItem } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getFood } from './foods.ts';
import { photoDeleteOps } from './photos.ts';
import { getProduct } from './products.ts';
import { getSettings } from './settings.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** All valid items by name (de), then id; invalid documents are counted. */
export function listPantry(store: DocumentStore): { items: PantryEntry[]; invalid: number } {
  const items: PantryEntry[] = [];
  let invalid = 0;
  for (const doc of store.list('pantry-item')) {
    const parsed = pantryItemSchema.safeParse(doc.data);
    if (parsed.success) items.push({ item: parsed.data, version: doc.version });
    else invalid += 1;
  }
  items.sort(
    (a, b) => a.item.name.localeCompare(b.item.name, 'de') || compareText(a.item.id, b.item.id),
  );
  return { items, invalid };
}

/** The item as the schema reads it, plus findings for a food, product or location that does not exist. */
function check(
  store: DocumentStore,
  id: string,
  input: unknown,
): { ok: true; item: PantryItem } | { ok: false; findings: Finding[] } {
  const base = typeof input === 'object' && input !== null ? input : {};
  const checked = validate(pantryItemSchema, { ...base, id });
  if (!checked.ok) return checked;
  const findings: Finding[] = [];
  const { foodId, locationId, productId, photoId } = checked.value;
  if (foodId !== undefined && getFood(store, foodId) === undefined) {
    findings.push({ level: 'error', path: 'foodId', code: 'unknown-food' });
  }
  const product = productId === undefined ? undefined : getProduct(store, productId)?.product;
  if (productId !== undefined && product === undefined) {
    findings.push({ level: 'error', path: 'productId', code: 'unknown-product' });
  }
  if (photoId !== undefined && store.get('photo', photoId) === undefined) {
    findings.push({ level: 'error', path: 'photoId', code: 'unknown-photo' });
  }
  if (!getSettings(store).locations.some((location) => location.id === locationId)) {
    findings.push({ level: 'error', path: 'locationId', code: 'unknown-location' });
  }
  // A product with fill is counted in the fill, never in packs (ADR-071).
  return findings.length > 0
    ? { ok: false, findings }
    : { ok: true, item: itemInFill(checked.value, product) };
}

function put(item: PantryItem, expectedVersion: number | null): WriteOp {
  return { type: 'put', kind: 'pantry-item', id: item.id, expectedVersion, data: item };
}

export function createPantryItem(
  store: DocumentStore,
  ctx: CommandContext,
  input: unknown,
): CommandResult<{ id: string; version: number; tx: number }> {
  const id = ctx.newId();
  const checked = check(store, id, input);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write({ command: 'pantry.create', by: ctx.by, at: ctx.now }, [
    put(checked.item, null),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

export function updatePantryItem(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
): CommandResult<{ id: string; version: number; tx: number }> {
  const checked = check(store, id, input);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const before = pantryItemSchema.safeParse(store.get('pantry-item', id)?.data);
  if (!before.success) return { ok: false, reason: 'not-found' };
  const oldPhoto = before.data.photoId;
  const result = store.write({ command: 'pantry.update', by: ctx.by, at: ctx.now }, [
    put(checked.item, expectedVersion),
    ...(oldPhoto === checked.item.photoId ? [] : photoDeleteOps(store, oldPhoto)),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

export function deletePantryItem(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  const doc = store.get('pantry-item', id);
  if (doc === undefined) return { ok: false, reason: 'not-found' };
  const photoId = pantryItemSchema.safeParse(doc.data).data?.photoId;
  const result = store.write({ command: 'pantry.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'pantry-item', id, expectedVersion },
    ...photoDeleteOps(store, photoId),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

/** Merges the equal entries of one location: the first of a group gets the sum, the others go; one command, so one undo (K9). */
export function mergePantry(
  store: DocumentStore,
  ctx: CommandContext,
  locationId: string,
): CommandResult<{ merged: number; tx: number }> | { ok: false; reason: 'nothing' } {
  const here = listPantry(store).items.filter((entry) => entry.item.locationId === locationId);
  const versions = new Map(here.map((entry) => [entry.item.id, entry.version]));
  const ops: WriteOp[] = [];
  let merged = 0;
  for (const group of mergeGroups(here.map((entry) => entry.item))) {
    const food = group[0]?.foodId === undefined ? undefined : getFood(store, group[0].foodId);
    const one = mergeItems(group, measuresOf(food?.food));
    if (one === undefined) continue;
    ops.push(put(one, versions.get(one.id) ?? null));
    for (const other of group.slice(1)) {
      ops.push({
        type: 'delete',
        kind: 'pantry-item',
        id: other.id,
        expectedVersion: versions.get(other.id) ?? 0,
      });
      merged += 1;
    }
  }
  if (merged === 0) return { ok: false, reason: 'nothing' };
  const result = store.write({ command: 'pantry.merge', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { merged, tx: result.tx } };
}
