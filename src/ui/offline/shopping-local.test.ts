// Tests the shopping list on the device: status from server and unsent events, new events, planning elsewhere, resolving, taking back, lines written down without network (ADR-013, ADR-014, ADR-017, ADR-043).
import { describe, expect, it } from 'vitest';
import type { DeviceEvent } from '../../domain/contract/shopping.ts';
import type { Food, Product, ShoppingEvent } from '../../domain/model/schema.ts';
import { lineKey } from '../../domain/model/shopping.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import { LIST_ID, shoppingArea, shoppingSnapshot } from '../local/store-contract.ts';
import { emptyDeviceState } from './device.ts';
import {
  addPendingLine,
  addShoppingEvents,
  lineView,
  nextEvent,
  pendingEventsOf,
  pendingAddsOf,
  pendingOf,
  pendingOfAdd,
  readShoppingSnapshot,
  resolveEvent,
  undoPending,
  type Clock,
  type LineView,
} from './shopping-local.ts';

const SERVER_EVENT = '00000000-0000-4000-8000-000000000061';
const OTHER = '00000000-0000-4000-8000-000000000003';

/** Ids and times count up from fixed start values. */
function clock(): Clock {
  let n = 0;
  return {
    newId: () => {
      n += 1;
      return `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
    },
    now: () => `2026-11-23T10:${String(n).padStart(2, '0')}:00.000Z`,
  };
}

const byKey = (views: LineView[], key: string): LineView => {
  const view = views.find((entry) => entry.line.key === key);
  if (view === undefined) throw new Error(`no line ${key}`);
  return view;
};

const event = (id: string, basedOn: string | null, status: DeviceEvent['status']): DeviceEvent => ({
  id,
  listId: LIST_ID,
  key: 'zwiebel|stueck',
  basedOn,
  status,
  at: '2026-11-23T09:00:00.000Z',
});

describe('lineView', () => {
  it('takes the status from the server events; lines without events are planned', () => {
    const views = lineView(shoppingSnapshot(1), []);
    expect(views.map((v) => [v.line.key, v.status, v.unsent])).toEqual([
      ['zwiebel|stueck', 'planned', false],
      ['spaghetti|mass', 'bought', false],
      ['name|kerzen|-', 'planned', false],
    ]);
  });

  it('marks lines with unsent events and adds their status', () => {
    const own = event('00000000-0000-4000-8000-000000000101', null, 'bought');
    const views = lineView(shoppingSnapshot(1), [own]);
    expect(byKey(views, 'zwiebel|stueck')).toMatchObject({ status: 'bought', unsent: true });
    expect(byKey(views, 'name|kerzen|-').unsent).toBe(false);
  });

  it('ignores unsent events of another list and those the server already has', () => {
    const old = { ...event('00000000-0000-4000-8000-000000000101', null, 'bought'), listId: OTHER };
    const sent = { ...event(SERVER_EVENT, null, 'bought'), key: 'spaghetti|mass' };
    const views = lineView(shoppingSnapshot(1), [old, sent]);
    expect(byKey(views, 'zwiebel|stueck')).toMatchObject({ status: 'planned', unsent: false });
    expect(byKey(views, 'spaghetti|mass').unsent).toBe(false);
  });

  it('shows a conflict when an unsent event and a server event share their base', () => {
    const own = {
      ...event('00000000-0000-4000-8000-000000000101', null, 'not-bought'),
      key: 'spaghetti|mass',
    };
    const view = byKey(lineView(shoppingSnapshot(1), [own]), 'spaghetti|mass');
    expect(view.status).toBe('conflict');
    expect(view.heads.map((h) => h.id)).toEqual([SERVER_EVENT, own.id]);
  });

  it('has no lines without a list', () => {
    expect(lineView({ ...shoppingSnapshot(1), list: null }, [])).toEqual([]);
  });
});

describe('nextEvent', () => {
  it('bases the first event on nothing and the next on the only head', () => {
    const c = clock();
    const views = lineView(shoppingSnapshot(1), []);
    const first = nextEvent(byKey(views, 'zwiebel|stueck'), LIST_ID, 'not-bought', c);
    expect(first).toEqual({
      id: '00000000-0000-4000-8000-000000000101',
      listId: LIST_ID,
      key: 'zwiebel|stueck',
      basedOn: null,
      status: 'not-bought',
      at: '2026-11-23T10:01:00.000Z',
    });
    const after = byKey(lineView(shoppingSnapshot(1), [first]), 'zwiebel|stueck');
    expect(nextEvent(after, LIST_ID, 'planned', c).basedOn).toBe(first.id);
  });

  it('throws in a conflict and for a step that is not allowed', () => {
    const c = clock();
    const bought = byKey(lineView(shoppingSnapshot(1), []), 'spaghetti|mass');
    expect(() => nextEvent(bought, LIST_ID, 'not-bought', c)).toThrow('not allowed');
    const own = { ...event(OTHER, null, 'not-bought'), key: 'spaghetti|mass' };
    const conflict = byKey(lineView(shoppingSnapshot(1), [own]), 'spaghetti|mass');
    expect(() => nextEvent(conflict, LIST_ID, 'bought', c)).toThrow('conflict');
  });
  it('plans a line at another store and shows that store on the line (ADR-014)', () => {
    const c = clock();
    const shop = '00000000-0000-4000-8000-000000000071';
    const onion = byKey(lineView(shoppingSnapshot(1), []), 'zwiebel|stueck');
    expect(onion.storeId).toBeUndefined();
    const elsewhere = nextEvent(onion, LIST_ID, 'planned', c, shop);
    expect(elsewhere).toMatchObject({ basedOn: null, status: 'planned', storeId: shop });
    const after = byKey(lineView(shoppingSnapshot(1), [elsewhere]), 'zwiebel|stueck');
    expect(after).toMatchObject({ status: 'planned', storeId: shop, unsent: true });
    const bought = nextEvent(after, LIST_ID, 'bought', c);
    expect(bought).not.toHaveProperty('storeId');
    expect(
      byKey(lineView(shoppingSnapshot(1), [elsewhere, bought]), 'zwiebel|stueck').storeId,
    ).toBe(shop);
    expect(() => nextEvent(after, LIST_ID, 'planned', c)).toThrow('not allowed');
    expect(() => nextEvent(after, LIST_ID, 'bought', c, shop)).toThrow('another store');
  });
});

describe('resolveEvent', () => {
  const twoBought = (): LineView => {
    const own = { ...event('00000000-0000-4000-8000-000000000099', null, 'bought') };
    return byKey(
      lineView(shoppingSnapshot(1), [{ ...own, key: 'spaghetti|mass' }]),
      'spaghetti|mass',
    );
  };

  it('takes the chosen head and resolves the others', () => {
    const view = twoBought();
    const chosen = view.heads[1] as ShoppingEvent;
    const resolved = resolveEvent(view, LIST_ID, chosen, clock());
    expect(resolved).toMatchObject({
      basedOn: chosen.id,
      resolves: [view.heads[0]?.id],
      status: 'bought',
    });
    expect(resolved.again).toBeUndefined();
    const after = byKey(lineView(shoppingSnapshot(1), [resolved]), 'spaghetti|mass');
    expect(after.status).toBe('bought');
  });

  it('says "both bought" only when both heads are bought', () => {
    const view = twoBought();
    expect(resolveEvent(view, LIST_ID, view.heads[0] as ShoppingEvent, clock(), true).again).toBe(
      true,
    );
    const own = { ...event(OTHER, null, 'not-bought'), key: 'spaghetti|mass' };
    const mixed = byKey(lineView(shoppingSnapshot(1), [own]), 'spaghetti|mass');
    expect(() =>
      resolveEvent(mixed, LIST_ID, mixed.heads[0] as ShoppingEvent, clock(), true),
    ).toThrow('bought');
  });

  it('refuses a line without conflict', () => {
    const view = byKey(lineView(shoppingSnapshot(1), []), 'spaghetti|mass');
    expect(() => resolveEvent(view, LIST_ID, view.heads[0] as ShoppingEvent, clock())).toThrow(
      'conflict',
    );
  });
});

describe('pending events', () => {
  it('reads only valid shopping events, oldest first as stored', () => {
    const a = event('00000000-0000-4000-8000-000000000101', null, 'bought');
    const broken = { id: 'x', area: 'shopping' as const, createdAt: '2026-11-23', body: { a: 1 } };
    const plan = { ...pendingOf(a), id: 'y', area: 'plan' as const };
    expect(pendingEventsOf([pendingOf(a), broken, plan])).toEqual([a]);
  });

  it('takes back the last unsent event of the line, and nothing without one', () => {
    const a = event('00000000-0000-4000-8000-000000000101', null, 'not-bought');
    const b = event('00000000-0000-4000-8000-000000000102', a.id, 'planned');
    const other = { ...event('00000000-0000-4000-8000-000000000103', null, 'bought'), key: 'k' };
    const pending = [pendingOf(a), pendingOf(b), pendingOf(other)];
    expect(undoPending(pending, 'zwiebel|stueck')).toBe(b.id);
    expect(undoPending([pendingOf(a), pendingOf(other)], 'zwiebel|stueck')).toBe(a.id);
    expect(undoPending(pending, 'name|kerzen|-')).toBeUndefined();
  });
});

describe('addShoppingEvents', () => {
  it('adds accepted events to the copy once, keeping seq and stand', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.writeArea(shoppingArea(7));
    const device = emptyDeviceState();
    device.areas.shopping = { seq: 7, pulledAt: '2026-11-20T13:00:00.000Z', count: 3 };
    const a = event('00000000-0000-4000-8000-000000000101', null, 'bought');
    await addShoppingEvents(device, store, [a]);
    await addShoppingEvents(device, store, [a]);
    const copy = await readShoppingSnapshot(store);
    expect(copy?.events.map((e) => e.id)).toEqual([SERVER_EVENT, a.id]);
    expect((await store.readArea('shopping'))?.seq).toBe(7);
  });

  it('changes nothing without a copy', async () => {
    const store = createMemoryStore(() => 'device-1');
    await addShoppingEvents(emptyDeviceState(), store, [event(OTHER, null, 'bought')]);
    expect(await store.readArea('shopping')).toBeUndefined();
  });
});

describe('lines written down without network (ADR-043)', () => {
  const food = (id: string, name: string, aisle: Food['aisle'], synonyms: string[] = []): Food => ({
    id,
    name,
    synonyms,
    aisle,
    season: [],
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    diet: 'vegan',
  });
  const foods = [food('milch', 'Milch', 'kuehlregal'), food('zwiebel', 'Zwiebel', 'gemuese')];
  const oatId = '00000000-0000-4000-8000-000000000081';
  const products: Product[] = [
    {
      id: oatId,
      name: 'Hafermilch 1 l',
      foodId: 'milch',
      eans: [],
      pack: { amount: 1, unit: 'l' },
      prices: [{ at: '2026-11-20T10:00:00.000Z', by: OTHER, cents: 189 }],
    },
  ];
  const catalog = { foods, products };
  const write = (name: string, extra: { foodId?: string; productId?: string } = {}, c = clock()) =>
    addPendingLine({ listId: LIST_ID, name, ...extra, ...catalog }, c);

  it('computes the same key as the server: matched food, chosen food, product, free text', () => {
    expect(write(' Milch ')).toMatchObject({
      format: 'smutje.shopping-add',
      id: '00000000-0000-4000-8000-000000000101',
      listId: LIST_ID,
      key: lineKey({ name: 'Milch', foodId: 'milch' }),
      name: 'Milch',
      at: '2026-11-23T10:01:00.000Z',
    });
    expect(write('Milch').foodId).toBeUndefined();
    expect(write('Gemüse für Suppe', { foodId: 'zwiebel' })).toMatchObject({
      key: 'zwiebel|-',
      foodId: 'zwiebel',
    });
    expect(write('Hafer', { productId: oatId, foodId: 'zwiebel' })).toMatchObject({
      key: 'milch|-',
      productId: oatId,
    });
    expect(write('Klopapier').key).toBe(lineKey({ name: 'Klopapier' }));
    expect(write('Klopapier').key).toBe('name|klopapier|-');
  });

  it('shows a waiting line once, as unsent, with aisle and product like the server', () => {
    const milk = write('Hafer', { productId: oatId });
    const paper = write('Klopapier');
    const adds = pendingAddsOf([pendingOfAdd(milk), pendingOfAdd(paper), pendingOfAdd(paper)]);
    const views = lineView(shoppingSnapshot(1), [], adds, catalog);
    expect(views.map((v) => [v.line.key, v.status, v.unsent])).toEqual([
      ['zwiebel|stueck', 'planned', false],
      ['spaghetti|mass', 'bought', false],
      ['name|kerzen|-', 'planned', false],
      ['milch|-', 'planned', true],
      ['name|klopapier|-', 'planned', true],
    ]);
    expect(byKey(views, 'milch|-').line).toEqual({
      key: 'milch|-',
      name: 'Hafer',
      foodId: 'milch',
      productId: oatId,
      productName: 'Hafermilch 1 l',
      pack: { amount: 1, unit: 'l' },
      packs: 1,
      unitPriceCents: 189,
      aisle: 'kuehlregal',
      inPantry: false,
      manual: true,
      recipeIds: [],
      addedAt: milk.at,
    });
    expect(byKey(views, 'name|klopapier|-').line.aisle).toBe('sonstiges');
  });

  it('shows no second line when the server has the key already, nor one of another list', () => {
    const kerzen = write('Kerzen');
    const other = { ...write('Klopapier'), listId: OTHER };
    const views = lineView(shoppingSnapshot(1), [], [kerzen, other], catalog);
    expect(views.map((v) => v.line.key)).toEqual([
      'zwiebel|stueck',
      'spaghetti|mass',
      'name|kerzen|-',
    ]);
    expect(byKey(views, 'name|kerzen|-').unsent).toBe(false);
  });

  it('shows the packs for a typed amount before sending (E16)', () => {
    const pastaId = '00000000-0000-4000-8000-000000000082';
    const pasta: Product = {
      id: pastaId,
      name: 'Spaghetti 500 g',
      foodId: 'zwiebel',
      eans: [],
      pack: { amount: 500, unit: 'g' },
      prices: [],
    };
    const withPasta = { foods, products: [...products, pasta] };
    const add = addPendingLine(
      { listId: LIST_ID, name: 'Nudeln', amount: 1, unit: 'kg', productId: pastaId, ...withPasta },
      clock(),
    );
    const views = lineView(shoppingSnapshot(1), [], [add], withPasta);
    expect(byKey(views, add.key).line).toMatchObject({ amount: 1, unit: 'kg', packs: 2 });
  });

  it('ticks a waiting line off and takes back the tick first, then the line', () => {
    const c = clock();
    const paper = write('Klopapier', {}, c);
    const before = byKey(lineView(shoppingSnapshot(1), [], [paper], catalog), paper.key);
    const tick = nextEvent(before, LIST_ID, 'bought', c);
    expect(tick).toMatchObject({ key: paper.key, basedOn: null, status: 'bought' });
    const after = byKey(lineView(shoppingSnapshot(1), [tick], [paper], catalog), paper.key);
    expect(after).toMatchObject({ status: 'bought', unsent: true });
    const pending = [pendingOfAdd(paper), pendingOf(tick)];
    expect(pendingEventsOf(pending)).toEqual([tick]);
    expect(pendingAddsOf(pending)).toEqual([paper]);
    expect(undoPending(pending, paper.key)).toBe(tick.id);
    expect(undoPending([pendingOfAdd(paper)], paper.key)).toBe(paper.id);
  });
});
