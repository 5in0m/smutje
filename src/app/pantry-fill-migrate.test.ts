// Tests restating pantry items counted in packs on an in-memory store: count, one command, nothing the second time, others stay (V17, ADR-071).
import { beforeEach, describe, expect, it } from 'vitest';
import type { PantryItem, Product } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { listPantry } from './pantry.ts';
import { restateCountedStock } from './pantry-fill-migrate.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const productA: Product = {
  id: id(1),
  name: 'Testöl',
  eans: [],
  packUnit: 'flasche',
  pack: { amount: 500, unit: 'ml' },
  prices: [],
};
const productB: Product = { id: id(2), name: 'Testnudeln', eans: [], prices: [] };
const item = (n: number, extra: Partial<PantryItem>): PantryItem => ({
  id: id(n),
  name: 'Vorrat',
  locationId: 'vorratsschrank',
  ...extra,
});

let store: DocumentStore;
let ctx: CommandContext;

/** The transactions of the command; one per run that wrote. */
const commands = (): number[] => [
  ...new Set(
    store
      .changesSince(0, 100)
      .filter((change) => change.command === 'pantry.restateToFill')
      .map((change) => change.tx),
  ),
];

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(7)) });
  ctx = { by: 'system', now: '2026-12-15T10:00:00.000Z', newId: () => id(999) };
  const ops = [
    ...[productA, productB].map((product) => ({
      type: 'put' as const,
      kind: 'product' as const,
      id: product.id,
      expectedVersion: null,
      data: product,
    })),
    ...[
      item(501, { productId: productA.id, amount: 1, unit: 'flasche' }),
      item(502, { productId: productA.id, amount: 300, unit: 'ml' }),
      item(503, { productId: productB.id, amount: 2, unit: 'packung' }),
    ].map((data) => ({
      type: 'put' as const,
      kind: 'pantry-item' as const,
      id: data.id,
      expectedVersion: null,
      data,
    })),
  ];
  store.write({ command: 'test.seed', by: 'system', at: ctx.now }, ops);
});

describe('restateCountedStock', () => {
  it('restates the counted item of a product with fill in one command, leaves the rest', () => {
    expect(restateCountedStock(store, ctx)).toEqual({ items: 1 });
    const byId = new Map(listPantry(store).items.map(({ item: one }) => [one.id, one]));
    expect(byId.get(id(501))).toMatchObject({ amount: 500, unit: 'ml' });
    expect(byId.get(id(502))).toMatchObject({ amount: 300, unit: 'ml' });
    expect(byId.get(id(503))).toMatchObject({ amount: 2, unit: 'packung' });
    expect(commands()).toHaveLength(1);
  });

  it('writes nothing the second time', () => {
    restateCountedStock(store, ctx);
    expect(restateCountedStock(store, ctx)).toEqual({ items: 0 });
    expect(commands()).toHaveLength(1);
  });
});
