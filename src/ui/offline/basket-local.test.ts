// Tests the basket on the device with fixed ids and times: adding known and unknown codes, confirming, taking back, the limits, recent baskets (ADR-028).
import { describe, expect, it } from 'vitest';
import type { Product } from '../../domain/model/schema.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import {
  addLine,
  basketsToSend,
  confirm,
  draftOf,
  inRecentBasket,
  openBasket,
  productsMatching,
  storeConfirmed,
  storeDraft,
  takeBack,
  toExisting,
  withNewName,
  type BasketDraft,
} from './basket-local.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2026-11-23T09:00:00.000Z';
const KNOWN = '4006381333931';
const UNKNOWN = '96385074';

/** Ids from 100 on, the same time for every call. */
const clockFrom = (start = 100) => {
  let n = start;
  return { newId: () => id((n += 1)), now: () => NOW };
};
const noodles: Product = {
  id: id(50),
  name: 'Testnudeln',
  foodId: 'nudeln',
  eans: [KNOWN],
  pack: { amount: 500, unit: 'g' },
  prices: [],
};
const empty = (n = 1, origin: BasketDraft['origin'] = 'basket'): BasketDraft => ({
  basketId: id(n),
  origin,
  lines: [],
});

describe('addLine', () => {
  it('takes a known product with name, id, food and one pack', () => {
    const result = addLine(empty(), KNOWN, [noodles], clockFrom(), 'vorratsschrank');
    if (!result.ok) throw new Error(result.reason);
    expect(result.basket.lines).toEqual([
      {
        eventId: id(101),
        code: KNOWN,
        packs: 1,
        locationId: 'vorratsschrank',
        at: NOW,
        name: 'Testnudeln',
        productId: noodles.id,
        foodId: 'nudeln',
      },
    ]);
  });

  it('makes an unknown code a new product named after its code', () => {
    const result = addLine(empty(), UNKNOWN, [noodles], clockFrom());
    if (!result.ok) throw new Error(result.reason);
    expect(result.basket.lines[0]).toEqual({
      eventId: id(101),
      code: UNKNOWN,
      packs: 1,
      at: NOW,
      name: UNKNOWN,
      newProduct: { code: UNKNOWN },
    });
  });

  it('counts a second scan of the same code as one more pack', () => {
    const clock = clockFrom();
    const first = addLine(empty(), KNOWN, [noodles], clock);
    if (!first.ok) throw new Error(first.reason);
    const second = addLine(first.basket, KNOWN, [noodles], clock);
    if (!second.ok) throw new Error(second.reason);
    expect(second.basket.lines).toHaveLength(1);
    expect(second.basket.lines[0]?.packs).toBe(2);
  });

  it('refuses the 201st line', () => {
    const clock = clockFrom(1000);
    let basket = empty();
    for (let i = 0; i < 200; i += 1) {
      const result = addLine(basket, String(10_000_000 + i), [], clock);
      if (!result.ok) throw new Error(result.reason);
      basket = result.basket;
    }
    expect(addLine(basket, '99999999', [], clock)).toEqual({
      ok: false,
      reason: 'too-many-lines',
    });
  });
});

describe('withNewName', () => {
  it('names a new product as typed, or after its code when empty', () => {
    const result = addLine(empty(), UNKNOWN, [], clockFrom());
    if (!result.ok) throw new Error(result.reason);
    const [line] = result.basket.lines;
    if (line === undefined) throw new Error('no line');
    expect(withNewName(line, ' Hafermilch ')).toMatchObject({
      name: 'Hafermilch',
      newProduct: { code: UNKNOWN, name: 'Hafermilch' },
    });
    expect(withNewName(line, '  ')).toMatchObject({ name: UNKNOWN, newProduct: { code: UNKNOWN } });
  });
});

describe('toExisting and productsMatching (V5)', () => {
  it('turns a new product into a line of the chosen product that adds its code', () => {
    const result = addLine(empty(), UNKNOWN, [], clockFrom());
    if (!result.ok) throw new Error(result.reason);
    const [line] = result.basket.lines;
    if (line === undefined) throw new Error('no line');
    expect(toExisting(withNewName(line, 'Neu'), noodles)).toEqual({
      eventId: id(101),
      code: UNKNOWN,
      packs: 1,
      at: NOW,
      name: 'Testnudeln',
      productId: noodles.id,
      foodId: 'nudeln',
      addCode: true,
    });
  });

  it('finds products by part of the name, any case, sorted by name', () => {
    const product = (n: number, name: string): Product => ({ ...noodles, id: id(n), name });
    const list = [product(1, 'Vollmilch'), product(2, 'Hafermilch'), product(3, 'Reis')];
    expect(productsMatching(list, 'MILCH').map((p) => p.name)).toEqual(['Hafermilch', 'Vollmilch']);
    expect(productsMatching(list, '', 2).map((p) => p.name)).toEqual(['Hafermilch', 'Reis']);
  });
});

describe('basket in pending', () => {
  it('keeps the open basket, confirms it in place and takes it back before sending', async () => {
    const store = createMemoryStore(() => 'device-1');
    const clock = clockFrom();
    const opened = openBasket(await store.listPending(), 'basket', clock);
    const added = addLine(opened, KNOWN, [noodles], clock);
    if (!added.ok) throw new Error(added.reason);
    await storeDraft(store, added.basket, NOW);
    expect(draftOf(await store.listPending(), 'basket')?.draft).toEqual(added.basket);
    expect(openBasket(await store.listPending(), 'basket', clock).basketId).toBe(opened.basketId);
    expect(draftOf(await store.listPending(), 'stock-in')).toBeUndefined();

    const confirmed = confirm(added.basket, await store.listPending(), NOW);
    if (!confirmed.ok) throw new Error(confirmed.reason);
    await storeConfirmed(store, confirmed.basket, NOW);
    const pending = await store.listPending();
    expect(pending).toHaveLength(1);
    expect(draftOf(pending, 'basket')).toBeUndefined();
    expect(basketsToSend(pending)).toEqual([{ basket: confirmed.basket, createdAt: NOW }]);

    expect(takeBack(pending, opened.basketId)).toBe(opened.basketId);
    expect(takeBack(pending, id(999))).toBeUndefined();
    await store.removePending([opened.basketId]);
    expect(await store.listPending()).toEqual([]);
  });

  it('refuses an empty basket and a sixth unsent one', async () => {
    const store = createMemoryStore(() => 'device-1');
    expect(confirm(empty(), [], NOW)).toEqual({ ok: false, reason: 'empty' });
    for (let n = 1; n <= 5; n += 1) {
      const added = addLine(empty(n), KNOWN, [noodles], clockFrom(n * 10));
      if (!added.ok) throw new Error(added.reason);
      const confirmed = confirm(added.basket, await store.listPending(), NOW);
      if (!confirmed.ok) throw new Error(confirmed.reason);
      await storeConfirmed(store, confirmed.basket, NOW);
    }
    const sixth = addLine(empty(6), KNOWN, [noodles], clockFrom(60));
    if (!sixth.ok) throw new Error(sixth.reason);
    expect(confirm(sixth.basket, await store.listPending(), NOW)).toEqual({
      ok: false,
      reason: 'too-many-baskets',
    });
  });
});

describe('inRecentBasket', () => {
  it('knows codes from unsent baskets and from the snapshot of the last two days', async () => {
    const store = createMemoryStore(() => 'device-1');
    const added = addLine(empty(), KNOWN, [noodles], clockFrom());
    if (!added.ok) throw new Error(added.reason);
    const confirmed = confirm(added.basket, [], NOW);
    if (!confirmed.ok) throw new Error(confirmed.reason);
    await storeConfirmed(store, confirmed.basket, NOW);
    const pending = await store.listPending();
    expect(inRecentBasket(KNOWN, pending, [], '2026-11-25')).toBe(true);
    expect(inRecentBasket(KNOWN, pending, [], '2026-11-26')).toBe(false);
    const codes = [{ code: UNKNOWN, date: '2026-11-22' }];
    expect(inRecentBasket(UNKNOWN, [], codes, '2026-11-24')).toBe(true);
    expect(inRecentBasket(UNKNOWN, [], codes, '2026-11-25')).toBe(false);
  });

  it('does not count stock-in baskets', async () => {
    const store = createMemoryStore(() => 'device-1');
    const added = addLine(empty(1, 'stock-in'), KNOWN, [noodles], clockFrom());
    if (!added.ok) throw new Error(added.reason);
    const confirmed = confirm(added.basket, [], NOW);
    if (!confirmed.ok) throw new Error(confirmed.reason);
    await storeConfirmed(store, confirmed.basket, NOW);
    expect(inRecentBasket(KNOWN, await store.listPending(), [], '2026-11-23')).toBe(false);
  });
});
