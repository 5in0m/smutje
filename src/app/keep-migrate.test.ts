// Tests moving „Immer da“ to the minimum stock on an in-memory store: counts, one command, nothing the second time, own keep stays (V10, ADR-053).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { PantryItem } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { getFood, seedFoods } from './foods.ts';
import { migrateStaples } from './keep-migrate.ts';
import { listPantry } from './pantry.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (n: number, extra: Partial<PantryItem>): PantryItem => ({
  id: id(n),
  name: 'Vorrat',
  locationId: 'vorratsschrank',
  ...extra,
});

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(7)) });
  let ids = 0;
  ctx = { by: 'system', now: '2026-11-26T10:00:00.000Z', newId: () => id((ids += 1)) };
  seedFoods(store, ctx, foodCatalog);
  const milk = getFood(store, 'milch');
  if (milk === undefined) throw new Error('milch missing');
  store.write({ command: 'food.update', by: 'system', at: ctx.now }, [
    {
      type: 'put',
      kind: 'food',
      id: 'milch',
      expectedVersion: milk.version,
      data: { ...milk.food, keep: { min: 2, unit: 'packung' } },
    },
  ]);
  // Written directly, as items were before V10: with `staple`.
  const items = [
    item(501, { name: 'Salz', foodId: 'salz', staple: true }),
    item(502, { name: 'Meersalz', foodId: 'salz', staple: true }),
    item(503, { name: 'Gewürzmischung', staple: true }),
    item(504, { name: 'Milch', foodId: 'milch', staple: true }),
    item(505, { name: 'Reis', foodId: 'reis', staple: false }),
    item(506, { name: 'Nudeln', foodId: 'spaghetti' }),
  ];
  store.write(
    { command: 'pantry.create', by: 'system', at: ctx.now },
    items.map((data) => ({
      type: 'put' as const,
      kind: 'pantry-item' as const,
      id: data.id,
      expectedVersion: null,
      data,
    })),
  );
});

describe('migrateStaples', () => {
  it('gives salt `keep: {}`, drops `staple` from every item, in one command', () => {
    expect(migrateStaples(store, ctx)).toEqual({ foods: 1, items: 5 });
    expect(getFood(store, 'salz')?.food.keep).toEqual({});
    expect(getFood(store, 'reis')?.food.keep).toBeUndefined();
    expect(listPantry(store).items.some(({ item: i }) => 'staple' in i)).toBe(false);
    expect(listPantry(store).items).toHaveLength(6);
  });

  it('leaves a food with its own keep unchanged', () => {
    migrateStaples(store, ctx);
    expect(getFood(store, 'milch')?.food.keep).toEqual({ min: 2, unit: 'packung' });
  });

  it('does nothing the second time', () => {
    migrateStaples(store, ctx);
    const before = store.list('food').length;
    expect(migrateStaples(store, ctx)).toEqual({ foods: 0, items: 0 });
    expect(store.list('food')).toHaveLength(before);
  });
});
