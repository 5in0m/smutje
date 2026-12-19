// Use cases of stores: list, create, change, set where a food or product is bought (L3), delete; every change is one command (ARCHITECTURE.md §5, ADR-014).
import type { BuyHereRequest, StoreEntry } from '../domain/contract/stores.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { MAX_STORES, storeSchema, type Store } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { buyHereOps } from './store-cleanup.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** All valid stores by name (de), then id; invalid documents are counted. */
export function listStores(store: DocumentStore): { stores: StoreEntry[]; invalid: number } {
  const stores: StoreEntry[] = [];
  let invalid = 0;
  for (const doc of store.list('store')) {
    const parsed = storeSchema.safeParse(doc.data);
    if (parsed.success) stores.push({ store: parsed.data, version: doc.version });
    else invalid += 1;
  }
  stores.sort(
    (a, b) => a.store.name.localeCompare(b.store.name, 'de') || compareText(a.store.id, b.store.id),
  );
  return { stores: stores.slice(0, MAX_STORES), invalid };
}

export function getStore(store: DocumentStore, id: string): StoreEntry | undefined {
  const doc = store.get('store', id);
  if (doc === undefined) return undefined;
  const parsed = storeSchema.safeParse(doc.data);
  return parsed.success ? { store: parsed.data, version: doc.version } : undefined;
}

/** The store as the schema reads it, plus findings for foods and products the household does not know. */
function check(
  documents: DocumentStore,
  id: string,
  input: unknown,
): { ok: true; store: Store } | { ok: false; findings: Finding[] } {
  const base = typeof input === 'object' && input !== null ? input : {};
  const checked = validate(storeSchema, { aisleOrder: [], foodIds: [], ...base, id });
  if (!checked.ok) return checked;
  const known = new Set(listFoods(documents).foods.map((entry) => entry.food.id));
  const findings: Finding[] = [];
  checked.value.foodIds.forEach((foodId, i) => {
    if (!known.has(foodId)) {
      findings.push({ level: 'error', path: `foodIds.${String(i)}`, code: 'unknown-food' });
    }
  });
  (checked.value.productIds ?? []).forEach((productId, i) => {
    if (documents.get('product', productId) === undefined) {
      findings.push({ level: 'error', path: `productIds.${String(i)}`, code: 'unknown-product' });
    }
  });
  return findings.length > 0 ? { ok: false, findings } : { ok: true, store: checked.value };
}

function put(store: Store, expectedVersion: number | null): WriteOp {
  return { type: 'put', kind: 'store', id: store.id, expectedVersion, data: store };
}

/** Command `store.create`; a sent id does not count; at most `MAX_STORES` stores. */
export function createStore(
  documents: DocumentStore,
  ctx: CommandContext,
  input: unknown,
): CommandResult<{ id: string; version: number; tx: number }> {
  if (documents.list('store').length >= MAX_STORES) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: '', code: 'too-many-stores' }],
    };
  }
  const id = ctx.newId();
  const checked = check(documents, id, input);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = documents.write({ command: 'store.create', by: ctx.by, at: ctx.now }, [
    put(checked.store, null),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

/** Command `store.update`: name, order of the aisles and the foods bought there. */
export function updateStore(
  documents: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
): CommandResult<{ id: string; version: number; tx: number }> {
  if (documents.get('store', id) === undefined) return { ok: false, reason: 'not-found' };
  const checked = check(documents, id, input);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = documents.write({ command: 'store.update', by: ctx.by, at: ctx.now }, [
    put(checked.store, expectedVersion),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Command `store.buy-here`: exactly the given stores carry the food or product (L3, ADR-076); one write for all changed stores. */
export function setBuyHere(
  documents: DocumentStore,
  ctx: CommandContext,
  input: BuyHereRequest,
): CommandResult<{ changed: number; tx: number | null }> {
  const { kind, id } = input.target;
  const known =
    kind === 'food'
      ? listFoods(documents).foods.some((entry) => entry.food.id === id)
      : documents.get('product', id) !== undefined;
  const findings: Finding[] = known
    ? []
    : [
        {
          level: 'error',
          path: 'target.id',
          code: kind === 'food' ? 'unknown-food' : 'unknown-product',
        },
      ];
  const stores = new Set(listStores(documents).stores.map((entry) => entry.store.id));
  input.storeIds.forEach((storeId, i) => {
    if (!stores.has(storeId)) {
      findings.push({ level: 'error', path: `storeIds.${String(i)}`, code: 'unknown-store' });
    }
  });
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const ops = buyHereOps(documents, kind, id, new Set(input.storeIds));
  if (ops.length === 0) return { ok: true, value: { changed: 0, tx: null } };
  const result = documents.write({ command: 'store.buy-here', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { changed: ops.length, tx: result.tx } };
}

/** Command `store.delete`. Stores are only data: nothing else changes, events keep their `storeId`. */
export function deleteStore(
  documents: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (documents.get('store', id) === undefined) return { ok: false, reason: 'not-found' };
  const result = documents.write({ command: 'store.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'store', id, expectedVersion },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}
