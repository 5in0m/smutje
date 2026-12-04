// Tests „Vorrat auf null“ against a real store: `used` keeps purchases and waste, `all` deletes them, photos go, everything else stays, undo restores, an empty pantry writes nothing (G3).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentKind, DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPantryItem } from './pantry.ts';
import { resetPantry } from './pantry-reset.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const KEPT: DocumentKind[] = ['product', 'recipe', 'shopping-list', 'plan-entry', 'photo'];

let store: DocumentStore;
let ctx: CommandContext;

const count = (kind: DocumentKind): number => store.list(kind).length;
const snapshot = (kinds: DocumentKind[]) =>
  kinds.map((kind) => store.list(kind).map((doc) => [doc.id, doc.data]));

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-24T10:00:00.000Z', newId: () => id((ids += 1) + 100) };
  const put = (kind: DocumentKind, n: number, data: object) => ({
    type: 'put' as const,
    kind,
    id: id(n),
    expectedVersion: null,
    data: { id: id(n), ...data },
  });
  store.write({ command: 'test.seed', by: 'system', at: ctx.now }, [
    put('photo', 1, {}),
    put('photo', 2, {}),
    put('product', 3, { name: 'Testreis', price: 199 }),
    put('recipe', 4, { title: 'Testsuppe' }),
    put('shopping-list', 5, {}),
    put('plan-entry', 6, {}),
    put('purchase', 7, { date: '2026-11-01' }),
    put('purchase', 8, { date: '2026-11-02' }),
    put('pantry-waste', 9, { name: 'Brot' }),
  ]);
  const item = { amount: 1, unit: 'kg' as const, locationId: 'vorratsschrank' };
  createPantryItem(store, ctx, { ...item, name: 'Mehl', photoId: id(1) });
  createPantryItem(store, ctx, { ...item, name: 'Reis' });
  createPantryItem(store, ctx, { ...item, name: 'Zucker' });
});

describe('resetPantry', () => {
  it('„Alles verbraucht“ empties the pantry and its photo, keeps purchases and waste', () => {
    const before = snapshot(['product', 'recipe', 'shopping-list', 'plan-entry']);
    const result = resetPantry(store, ctx, 'used');
    expect(result).toMatchObject({ items: 3, purchases: 0, waste: 0 });
    expect(result.tx).not.toBeNull();
    expect(count('pantry-item')).toBe(0);
    expect(count('purchase')).toBe(2);
    expect(count('pantry-waste')).toBe(1);
    expect(store.get('photo', id(1))).toBeUndefined();
    expect(store.get('photo', id(2))).toBeDefined();
    expect(snapshot(['product', 'recipe', 'shopping-list', 'plan-entry'])).toEqual(before);
  });

  it('„Alle Vorräte zurücksetzen“ also deletes purchases and waste, nothing else', () => {
    const before = snapshot(['product', 'recipe', 'shopping-list', 'plan-entry']);
    expect(resetPantry(store, ctx, 'all')).toMatchObject({ items: 3, purchases: 2, waste: 1 });
    expect(count('pantry-item')).toBe(0);
    expect(count('purchase')).toBe(0);
    expect(count('pantry-waste')).toBe(0);
    expect(snapshot(['product', 'recipe', 'shopping-list', 'plan-entry'])).toEqual(before);
    expect(KEPT.every((kind) => count(kind) > 0 || kind === 'photo')).toBe(true);
  });

  it('is undone in one step, with the photo', () => {
    const before = snapshot(['pantry-item', 'purchase', 'pantry-waste', 'photo']);
    const { tx } = resetPantry(store, ctx, 'all');
    expect(tx).not.toBeNull();
    expect(undoTx(store, ctx, tx ?? 0).ok).toBe(true);
    expect(snapshot(['pantry-item', 'purchase', 'pantry-waste', 'photo'])).toEqual(before);
  });

  it('writes nothing for an empty pantry', () => {
    resetPantry(store, ctx, 'used');
    expect(resetPantry(store, ctx, 'used')).toEqual({
      items: 0,
      purchases: 0,
      waste: 0,
      tx: null,
    });
  });
});
