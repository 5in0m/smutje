// Tests that a bought line comes into the pantry in the unit the pantry already holds for the food (K6, ADR-057).
import { beforeEach, describe, expect, it } from 'vitest';
import type { Food } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPantryItem } from './pantry.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import { addShoppingLine } from './shopping-lines.ts';
import { createShoppingList } from './shopping.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cream: Food = {
  id: 'sahne',
  name: 'Sahne',
  synonyms: [],
  aisle: 'kuehlregal',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegetarian',
};

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: id(999), now: '2026-11-23T10:00:00.000Z', newId: () => id((ids += 1)) };
  store.write({ command: 'food.seed', by: 'system', at: ctx.now }, [
    { type: 'put', kind: 'food', id: cream.id, expectedVersion: null, data: cream },
  ]);
});

function buyCream(): void {
  const list = createShoppingList(store, ctx, { from: '2026-11-23', to: '2026-11-29' });
  if (!list.ok) throw new Error(list.reason);
  addShoppingLine(store, ctx, list.value.id, {
    name: 'Sahne',
    foodId: 'sahne',
    amount: 200,
    unit: 'ml',
  });
  const sent = sendShoppingEvents(store, ctx, [
    {
      id: id(900),
      listId: list.value.id,
      key: 'sahne|volume',
      basedOn: null,
      status: 'bought',
      at: '2026-11-23T11:00:00.000Z',
    },
  ]);
  if (!sent.ok) throw new Error(sent.reason);
}

const pantryAmounts = (): unknown[] =>
  store.list('pantry-item').map((doc) => {
    const { amount, unit } = doc.data as { amount?: number; unit?: string };
    return [amount, unit];
  });

describe('sendShoppingEvents books in the unit of the pantry (K6)', () => {
  it('turns 200 ml into 200 g when the pantry holds cream in g', () => {
    createPantryItem(store, ctx, {
      name: 'Sahne',
      foodId: 'sahne',
      amount: 100,
      unit: 'g',
      locationId: 'kuehlschrank',
      staple: false,
    });
    buyCream();
    expect(pantryAmounts()).toContainEqual([200, 'g']);
    expect(pantryAmounts()).toHaveLength(2);
  });

  it('keeps ml without cream in the pantry', () => {
    buyCream();
    expect(pantryAmounts()).toEqual([[200, 'ml']]);
  });
});

describe('sendShoppingEvents and „Kein Laden“ (L2, ADR-063)', () => {
  function sendWithNullStore(status: 'planned' | 'bought'): string {
    const list = createShoppingList(store, ctx, { from: '2026-11-23', to: '2026-11-29' });
    if (!list.ok) throw new Error(list.reason);
    addShoppingLine(store, ctx, list.value.id, {
      name: 'Sahne',
      foodId: 'sahne',
      amount: 200,
      unit: 'ml',
    });
    const sent = sendShoppingEvents(store, ctx, [
      {
        id: id(901),
        listId: list.value.id,
        key: 'sahne|volume',
        basedOn: null,
        status,
        storeId: null,
        at: '2026-11-23T11:00:00.000Z',
      },
    ]);
    if (!sent.ok) throw new Error(sent.reason);
    const result = sent.value.results[0];
    return result?.reason ?? result?.result ?? '';
  }

  it('takes storeId null with planned', () => {
    expect(sendWithNullStore('planned')).toBe('accepted');
  });

  it('rejects storeId null with bought', () => {
    expect(sendWithNullStore('bought')).toBe('bad-transition');
  });
});
