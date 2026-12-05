// Use cases of the shopping list: read, preview, create, refresh (lines in shopping-lines.ts, events in shopping-events.ts); every change is one command (ARCHITECTURE.md §5–7, ADR-007, ADR-013).
import type { ShoppingListEntry, ShoppingPerson } from '../domain/contract/shopping.ts';
import type { Finding } from '../domain/model/result.ts';
import {
  MAX_LINES,
  personSchema,
  shoppingEventSchema,
  shoppingListSchema,
  type ShoppingEvent,
  type ShoppingLine,
  type ShoppingList,
} from '../domain/model/schema.ts';
import {
  buildShoppingList,
  diffShoppingLists,
  lineState,
  sortLines,
  type ListDiff,
} from '../domain/model/shopping.ts';
import type { AccountStore, DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listPlan } from './plan.ts';
import { listProducts } from './products.ts';
import { readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const invalid = (
  path: string,
  code: string,
): { ok: false; reason: 'invalid'; findings: Finding[] } => ({
  ok: false,
  reason: 'invalid',
  findings: [{ level: 'error', path, code }],
});

/** The one current list; should there ever be more, the newest counts. */
export function getCurrentList(store: DocumentStore): ShoppingListEntry | undefined {
  let current: ShoppingListEntry | undefined;
  for (const doc of store.list('shopping-list')) {
    const parsed = shoppingListSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    const list = parsed.data;
    if (
      current === undefined ||
      list.createdAt > current.list.createdAt ||
      (list.createdAt === current.list.createdAt && list.id > current.list.id)
    ) {
      current = { list, version: doc.version };
    }
  }
  return current;
}

/** The valid events of a list with their versions, by device time, then id. */
export function listEvents(
  store: DocumentStore,
  listId: string,
): { event: ShoppingEvent; version: number }[] {
  const events: { event: ShoppingEvent; version: number }[] = [];
  for (const doc of store.list('shopping-event')) {
    const parsed = shoppingEventSchema.safeParse(doc.data);
    if (parsed.success && parsed.data.listId === listId) {
      events.push({ event: parsed.data, version: doc.version });
    }
  }
  return events.sort(
    (a, b) => compareText(a.event.at, b.event.at) || compareText(a.event.id, b.event.id),
  );
}

/** Account and name for every account whose person can be read; for "who bought it" in a conflict. */
export function shoppingPeople(store: DocumentStore, accounts: AccountStore): ShoppingPerson[] {
  const people: ShoppingPerson[] = [];
  for (const account of accounts.listAccounts()) {
    const person = personSchema.safeParse(store.get('person', account.personId)?.data);
    if (person.success) people.push({ accountId: account.id, name: person.data.name });
  }
  return people.sort(
    (a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.accountId, b.accountId),
  );
}

/** The lines for a range from the data in the store. */
function computeLines(store: DocumentStore, from: string, to: string): ShoppingLine[] {
  return buildShoppingList({
    from,
    to,
    plan: listPlan(store, { from, to }).entries.map((entry) => entry.entry),
    recipes: readAllRecipes(store).recipes.map((entry) => entry.recipe),
    pantry: listPantry(store).items.map((entry) => entry.item),
    products: listProducts(store).products.map((entry) => entry.product),
    foods: listFoods(store).foods.map((entry) => entry.food),
    settings: getSettings(store),
  });
}

/** Lines „Mit Plan abgleichen“ keeps although the plan no longer needs them: own, bought, in conflict (E10). */
function keptOnRefresh(line: ShoppingLine, state: string | undefined): boolean {
  return line.manual || state === 'bought' || state === 'conflict';
}

/** Writes nothing; the difference is against the current list, if there is one. Kept lines do not count as removed. */
export function previewShoppingList(
  store: DocumentStore,
  input: { from: string; to: string },
): { lines: ShoppingLine[]; diff?: ListDiff } {
  const lines = computeLines(store, input.from, input.to);
  const current = getCurrentList(store);
  if (current === undefined) return { lines };
  const status = statusByKey(listEvents(store, current.list.id).map((entry) => entry.event));
  const diff = diffShoppingLists(current.list.lines, lines);
  return {
    lines,
    diff: {
      ...diff,
      removed: diff.removed.filter((line) => !keptOnRefresh(line, status.get(line.key))),
    },
  };
}

/** How many lines „Mit Plan abgleichen“ would add, change or remove; 0 without a current list (E10). */
export function planChangeCount(store: DocumentStore): number {
  const current = getCurrentList(store);
  if (current === undefined) return 0;
  const { diff } = previewShoppingList(store, { from: current.list.from, to: current.list.to });
  return diff === undefined ? 0 : diff.added.length + diff.changed.length + diff.removed.length;
}

/** Status of each line of a list from its events. */
export function statusByKey(events: readonly ShoppingEvent[]): Map<string, string> {
  const byKey = new Map<string, ShoppingEvent[]>();
  for (const event of events) byKey.set(event.key, [...(byKey.get(event.key) ?? []), event]);
  return new Map([...byKey].map(([key, list]) => [key, lineState(list).status]));
}

const putList = (list: ShoppingList, expectedVersion: number | null): WriteOp => ({
  type: 'put',
  kind: 'shopping-list',
  id: list.id,
  expectedVersion,
  data: list,
});
export const deleteEvent = (entry: { event: ShoppingEvent; version: number }): WriteOp => ({
  type: 'delete',
  kind: 'shopping-event',
  id: entry.event.id,
  expectedVersion: entry.version,
});

export type CreateListResult =
  CommandResult<{ id: string; version: number; tx: number }> | { ok: false; reason: 'open-list' };

/**
 * Only one list at a time: an old list with lines still planned, not bought or in conflict needs
 * `replace`; the old list and its events go in the same command.
 */
export function createShoppingList(
  store: DocumentStore,
  ctx: CommandContext,
  input: { from: string; to: string; replace?: boolean | undefined },
): CreateListResult {
  if (input.from > input.to) return invalid('to', 'range');
  const lines = computeLines(store, input.from, input.to);
  if (lines.length > MAX_LINES) return invalid('lines', 'too-many-lines');
  const ops: WriteOp[] = [];
  const current = getCurrentList(store);
  if (current !== undefined) {
    const events = listEvents(store, current.list.id);
    const status = statusByKey(events.map((entry) => entry.event));
    const open = current.list.lines.some((line) => {
      const state = status.get(line.key) ?? 'planned';
      return state === 'planned' || state === 'not-bought' || state === 'conflict';
    });
    if (open && input.replace !== true) return { ok: false, reason: 'open-list' };
    ops.push(
      {
        type: 'delete',
        kind: 'shopping-list',
        id: current.list.id,
        expectedVersion: current.version,
      },
      ...events.map(deleteEvent),
    );
  }
  const list: ShoppingList = {
    id: ctx.newId(),
    createdAt: ctx.now,
    from: input.from,
    to: input.to,
    lines,
  };
  const result = store.write({ command: 'shopping.create-list', by: ctx.by, at: ctx.now }, [
    ...ops,
    putList(list, null),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id: list.id, version: 1, tx: result.tx } };
}

/** The list of `id`, or `not-found`. */
export function currentById(store: DocumentStore, id: string): ShoppingListEntry | undefined {
  const current = getCurrentList(store);
  return current?.list.id === id ? current : undefined;
}

/** Writes the changed list with its expected version, plus further ops. */
export function writeList(
  store: DocumentStore,
  ctx: CommandContext,
  command: string,
  list: ShoppingList,
  version: number,
  more: WriteOp[] = [],
): CommandResult<{ version: number; tx: number }> {
  const result = store.write({ command, by: ctx.by, at: ctx.now }, [
    putList(list, version),
    ...more,
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/**
 * Computes the lines again. A key that still occurs keeps its events; manual lines and lines bought
 * or in conflict stay; other lines no longer needed go with their events.
 */
export function refreshShoppingList(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  version: number,
): CommandResult<{ version: number; tx: number }> {
  const current = currentById(store, id);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const { list } = current;
  const fresh = computeLines(store, list.from, list.to);
  const keys = new Set(fresh.map((line) => line.key));
  const events = listEvents(store, list.id);
  const status = statusByKey(events.map((entry) => entry.event));
  const kept = list.lines.filter((line) => {
    if (keys.has(line.key)) return false;
    return keptOnRefresh(line, status.get(line.key));
  });
  const lines = sortLines([...fresh, ...kept]);
  if (lines.length > MAX_LINES) return invalid('lines', 'too-many-lines');
  const live = new Set(lines.map((line) => line.key));
  const dropped = events.filter((entry) => !live.has(entry.event.key)).map(deleteEvent);
  return writeList(store, ctx, 'shopping.refresh-list', { ...list, lines }, version, dropped);
}
