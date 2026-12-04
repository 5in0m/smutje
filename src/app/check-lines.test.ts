// Tests reporting lines checked outside Smutje: accepted once, then `already`; unknown, conflict, other list, settled lines; via, author and undo (T8, ADR-025).
import { beforeEach, describe, expect, it } from 'vitest';
import { shoppingEventSchema, type ShoppingEvent } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { checkLines } from './check-lines.ts';
import type { CommandContext } from './context.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import { addShoppingLine } from './shopping-lines.ts';
import { createShoppingList, getCurrentList } from './shopping.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

let store: DocumentStore;
let ctx: CommandContext;
let listId: string;
let keys: string[];

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  let ids = 0;
  ctx = { by: id(999), now: '2026-12-02T10:00:00.000Z', newId: () => id((ids += 1)) };
  const list = createShoppingList(store, ctx, { from: '2026-12-02', to: '2026-12-08' });
  if (!list.ok) throw new Error(list.reason);
  listId = list.value.id;
  for (const name of ['Milch', 'Brot', 'Äpfel']) addShoppingLine(store, ctx, listId, { name });
  keys = getCurrentList(store)?.list.lines.map((line) => line.key) ?? [];
});

const events = (): ShoppingEvent[] =>
  store.list('shopping-event').map((doc) => shoppingEventSchema.parse(doc.data));

/** An event as a device sends it. */
const deviceEvent = (n: number, key: string, status: 'bought' | 'not-bought') => ({
  id: id(n),
  listId,
  key,
  basedOn: null,
  status,
  at: '2026-12-02T09:00:00.000Z',
});

describe('checkLines', () => {
  it('takes two keys as bought, via reminders and by the reporting account', () => {
    const [milk, bread] = keys;
    const result = checkLines(
      store,
      { listId, keys: [milk ?? '', bread ?? ''], via: 'reminders' },
      ctx,
    );
    expect(result.ok && result.value).toMatchObject({
      accepted: [milk, bread],
      already: [],
      unknown: [],
      conflict: [],
    });
    expect(events()).toHaveLength(2);
    for (const event of events()) {
      expect(event).toMatchObject({
        status: 'bought',
        via: 'reminders',
        by: ctx.by,
        basedOn: null,
      });
    }
  });

  it('reports the same keys a second time as already, writing nothing', () => {
    const input = { listId, keys: keys.slice(0, 2), via: 'reminders' as const };
    checkLines(store, input, ctx);
    const again = checkLines(store, input, ctx);
    expect(again.ok && again.value).toMatchObject({
      accepted: [],
      already: keys.slice(0, 2),
      tx: null,
    });
    expect(events()).toHaveLength(2);
  });

  it('counts a key given twice once', () => {
    const result = checkLines(
      store,
      { listId, keys: [keys[0] ?? '', keys[0] ?? ''], via: 'reminders' },
      ctx,
    );
    expect(result.ok && result.value.accepted).toEqual([keys[0]]);
    expect(events()).toHaveLength(1);
  });

  it('sorts an unknown key into unknown', () => {
    const result = checkLines(
      store,
      { listId, keys: ['name|gibt es nicht|-'], via: 'reminders' },
      ctx,
    );
    expect(result.ok && result.value.unknown).toEqual(['name|gibt es nicht|-']);
    expect(events()).toHaveLength(0);
  });

  it('leaves a line in conflict alone', () => {
    const key = keys[0] ?? '';
    sendShoppingEvents(store, ctx, [
      deviceEvent(500, key, 'bought'),
      deviceEvent(501, key, 'not-bought'),
    ]);
    const result = checkLines(store, { listId, keys: [key], via: 'reminders' }, ctx);
    expect(result.ok && result.value.conflict).toEqual([key]);
    expect(events()).toHaveLength(2);
  });

  it('counts a line settled as not bought as already, never turning it into bought', () => {
    const key = keys[1] ?? '';
    sendShoppingEvents(store, ctx, [deviceEvent(510, key, 'not-bought')]);
    const result = checkLines(store, { listId, keys: [key], via: 'reminders' }, ctx);
    expect(result.ok && result.value.already).toEqual([key]);
    expect(events().map((event) => event.status)).toEqual(['not-bought']);
  });

  it('builds on the one head of a line', () => {
    const key = keys[2] ?? '';
    sendShoppingEvents(store, ctx, [deviceEvent(520, key, 'not-bought')]);
    // not-bought → planned is allowed again; the reminder then reports it bought on top of that.
    sendShoppingEvents(store, ctx, [
      {
        id: id(522),
        listId,
        key,
        basedOn: id(520),
        status: 'planned',
        at: '2026-12-02T09:30:00.000Z',
      },
    ]);
    const result = checkLines(store, { listId, keys: [key], via: 'reminders' }, ctx);
    expect(result.ok && result.value.accepted).toEqual([key]);
    const made = events().find((event) => event.via === 'reminders');
    expect(made?.basedOn).toBe(id(522));
  });

  it('refuses a list that is no longer the current one', () => {
    const result = checkLines(
      store,
      { listId: id(777), keys: [keys[0] ?? ''], via: 'reminders' },
      ctx,
    );
    expect(result).toEqual({ ok: false, reason: 'other-list' });
  });

  it('can be undone: the lines are planned again', () => {
    const result = checkLines(store, { listId, keys: keys.slice(0, 2), via: 'reminders' }, ctx);
    if (!result.ok || result.value.tx === null) throw new Error('not written');
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(events()).toHaveLength(0);
    const again = checkLines(store, { listId, keys: keys.slice(0, 2), via: 'reminders' }, ctx);
    expect(again.ok && again.value.accepted).toEqual(keys.slice(0, 2));
  });
});
