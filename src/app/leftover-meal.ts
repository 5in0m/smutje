// „Gegessen“ for a leftover on the plan: takes the eaten portions from the leftover item, and books them back for „Gekocht zurücknehmen“ (P9, ADR-019).
import { pantryItemSchema, type CookLog, type PlanEntry } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';

const MAX_PORTIONS = 50;

/**
 * The write and the log line for eating `entry.persons` portions of its leftover; at zero or below
 * the item is deleted. A leftover that is gone takes nothing.
 */
export function eatLeftoverOps(
  store: DocumentStore,
  entry: Pick<PlanEntry, 'leftoverId' | 'persons'>,
): { takes: CookLog['takes']; ops: WriteOp[] } {
  const id = entry.leftoverId;
  const doc = id === undefined ? undefined : store.get('pantry-item', id);
  const item = pantryItemSchema.safeParse(doc?.data);
  if (id === undefined || doc === undefined || !item.success || item.data.leftover === undefined) {
    return { takes: [], ops: [] };
  }
  const { portions } = item.data.leftover;
  const take = Math.min(entry.persons, portions);
  const left = portions - entry.persons;
  const op: WriteOp =
    left <= 0
      ? { type: 'delete', kind: 'pantry-item', id, expectedVersion: doc.version }
      : {
          type: 'put',
          kind: 'pantry-item',
          id,
          expectedVersion: doc.version,
          data: { ...item.data, leftover: { ...item.data.leftover, portions: left } },
        };
  return { takes: [{ take, item: item.data }], ops: [op] };
}

/** Books eaten portions back: a deleted leftover comes back as it was, one still there gets the portions. */
export function returnLeftoverOp(
  store: DocumentStore,
  line: CookLog['takes'][number],
): WriteOp | undefined {
  const before = line.item;
  if (before.leftover === undefined) return undefined;
  const doc = store.get('pantry-item', before.id);
  if (doc === undefined) {
    return { type: 'put', kind: 'pantry-item', id: before.id, expectedVersion: null, data: before };
  }
  const now = pantryItemSchema.safeParse(doc.data);
  if (!now.success || now.data.leftover === undefined) return undefined;
  const portions = Math.min(MAX_PORTIONS, now.data.leftover.portions + Math.round(line.take));
  return {
    type: 'put',
    kind: 'pantry-item',
    id: before.id,
    expectedVersion: doc.version,
    data: { ...now.data, leftover: { ...now.data.leftover, portions } },
  };
}
