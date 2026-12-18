// The shopping list as shown: archive, groups by aisle (in the order of a store), A–Z, recipe or newest with done ones last, accessible line names, amount and packs (pack unit, ADR-048), price and total, pills of suggestions, open lines, hints (ARCHITECTURE.md §8, ADR-012, ADR-013, ADR-014).
import type { DeviceEvent } from '../domain/contract/shopping.ts';
import { measuresOf } from '../domain/foods/measures.ts';
import { isAvailable } from '../domain/foods/season.ts';
import { mappedFood, type Suggestion } from '../domain/foods/suggest.ts';
import { currentPrice, formatCents } from '../domain/model/product.ts';
import {
  type Aisle,
  type Food,
  type Product,
  type ShoppingLine,
  type Store,
} from '../domain/model/schema.ts';
import { largeUnit } from '../domain/model/package.ts';
import type { UnitCode } from '../domain/model/units.ts';
import { estimateTotalCents } from '../domain/model/shopping.ts';
import { aisleOrderOf, sortLines, storeOfLine } from '../domain/model/stores.ts';
import { de, fill } from './i18n/de.ts';
import type { ShoppingSort } from './local/store.ts';
import type { LineView } from './offline/shopping-local.ts';
import { packUnitText } from './product-form.ts';
import { amountText } from './recipe-display.ts';

export interface AisleGroup {
  aisle: Aisle;
  views: LineView[];
}

/** The lines in the order `sortLines` gives them: aisle of the store, then name, then key (P34, step E9). */
function inAisleOrder(views: readonly LineView[], store: Store | undefined): LineView[] {
  const order = new Map(
    sortLines(
      views.map((view) => view.line),
      store,
    ).map((l, i) => [l.key, i]),
  );
  return [...views].sort((a, b) => (order.get(a.line.key) ?? 0) - (order.get(b.line.key) ?? 0));
}

/**
 * Groups in the order of the aisles of the store (without one the default order); inside a group by
 * `sortLines`, bought lines at the end (ADR-014).
 */
export function groupByAisle(views: readonly LineView[], store?: Store): AisleGroup[] {
  const sorted = inAisleOrder(views, store);
  const groups: AisleGroup[] = [];
  for (const aisle of aisleOrderOf(store)) {
    const inAisle = sorted.filter((view) => view.line.aisle === aisle);
    if (inAisle.length === 0) continue;
    const bought = inAisle.filter((view) => view.status === 'bought');
    groups.push({
      aisle,
      views: [...inAisle.filter((view) => view.status !== 'bought'), ...bought],
    });
  }
  return groups;
}

/** Done lines that were already sent are archived; the order of the input stays (P22). */
export function splitArchived(views: readonly LineView[]): {
  active: LineView[];
  archived: LineView[];
} {
  const active: LineView[] = [];
  const archived: LineView[] = [];
  for (const view of views) (isDone(view) && !view.unsent ? archived : active).push(view);
  return { active, archived };
}

/** Not-bought lines go to their own section at the end, sent or not; the order of the input stays (E12). */
export function splitNotBought(views: readonly LineView[]): {
  rest: LineView[];
  notBought: LineView[];
} {
  const rest: LineView[] = [];
  const notBought: LineView[] = [];
  for (const view of views) (view.status === 'not-bought' ? notBought : rest).push(view);
  return { rest, notBought };
}

/** „Noch N zu kaufen“: planned and in conflict; not bought counts no longer (E12). */
export function toBuyCount(views: readonly LineView[]): number {
  return views.filter((view) => view.status === 'planned' || view.status === 'conflict').length;
}

/** The sortings the list offers (P22). */
export const SHOPPING_SORTS: readonly ShoppingSort[] = [
  'aisle',
  'store',
  'alpha',
  'recipe',
  'added',
];

export interface LineGroup {
  id: string;
  title: string;
  views: LineView[];
}

const isDone = (view: LineView): boolean => view.status === 'bought' || view.status === 'discarded';

/** Bought and dropped lines at the end, otherwise the order stays. */
const doneLast = (views: readonly LineView[]): LineView[] => [
  ...views.filter((view) => !isDone(view)),
  ...views.filter(isDone),
];

const byName = (a: LineView, b: LineView): number =>
  a.line.name.localeCompare(b.line.name, 'de', { sensitivity: 'base' }) ||
  (a.line.key < b.line.key ? -1 : a.line.key > b.line.key ? 1 : 0);

/** Newest first: the time a line was added, for lines from the plan the time of the list (E6). */
const byAdded =
  (listCreatedAt: string) =>
  (a: LineView, b: LineView): number => {
    const at = (view: LineView): string => view.line.addedAt ?? listCreatedAt;
    return at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : byName(a, b);
  };

/**
 * One group per store (the chosen one first, then by name), each in the aisle order of that store,
 * at the end „Überall“ in the order of the chosen store; empty groups drop (L2, ADR-063).
 */
function groupByStore(
  views: readonly LineView[],
  chosen: Store | undefined,
  stores: readonly Store[],
): LineGroup[] {
  const byStore = new Map<string, LineView[]>();
  const anywhere: LineView[] = [];
  for (const view of views) {
    const owner = storeOfLine(view.line, view.storeId, chosen?.id, stores);
    if (owner === undefined) anywhere.push(view);
    else byStore.set(owner.id, [...(byStore.get(owner.id) ?? []), view]);
  }
  const ordered = stores
    .filter((entry) => byStore.has(entry.id))
    .sort(
      (a, b) =>
        Number(b.id === chosen?.id) - Number(a.id === chosen?.id) ||
        a.name.localeCompare(b.name, 'de') ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  return [
    ...ordered.map((entry) => ({
      id: `store:${entry.id}`,
      title: entry.name,
      views: inAisleOrder(byStore.get(entry.id) ?? [], entry),
    })),
    { id: 'store:none', title: de.shopping.storeAnywhere, views: inAisleOrder(anywhere, chosen) },
  ];
}

/**
 * Groups for the chosen sorting: by aisle (in the order of the store), by store, one group A–Z, by the first
 * recipe of each line with free lines last (the lines of a recipe in the aisle order of the store,
 * P34, step E9), or one group newest first. Done lines last in each group; empty groups drop.
 */
export function groupLines(
  views: readonly LineView[],
  sort: ShoppingSort,
  store: Store | undefined,
  recipeNames: ReadonlyMap<string, string>,
  listCreatedAt: string,
  stores: readonly Store[] = [],
): LineGroup[] {
  let groups: LineGroup[];
  if (sort === 'store') {
    groups = groupByStore(views, store, stores);
  } else if (sort === 'added') {
    groups = [{ id: 'added', title: '', views: [...views].sort(byAdded(listCreatedAt)) }];
  } else if (sort === 'alpha') {
    groups = [{ id: 'alpha', title: '', views: [...views].sort(byName) }];
  } else if (sort === 'recipe') {
    const byRecipe = new Map<string, LineView[]>();
    const free: LineView[] = [];
    for (const view of views) {
      const recipeId = view.line.recipeIds[0];
      if (recipeId === undefined) free.push(view);
      else byRecipe.set(recipeId, [...(byRecipe.get(recipeId) ?? []), view]);
    }
    groups = [...byRecipe]
      .map(([id, inRecipe]) => ({
        id,
        title: recipeNames.get(id) ?? de.shopping.unknownRecipe,
        views: inAisleOrder(inRecipe, store),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'de') || (a.id < b.id ? -1 : 1));
    groups.push({ id: 'free', title: de.shopping.noRecipe, views: inAisleOrder(free, store) });
  } else {
    groups = groupByAisle(views, store).map((group) => ({
      id: group.aisle,
      title: de.aisles[group.aisle],
      views: group.views,
    }));
  }
  return groups
    .filter((group) => group.views.length > 0)
    .map((group) => ({ ...group, views: doneLast(group.views) }));
}

/** The accessible name of a line: „Tomaten, 500 g, 1,99 €, offen“, empty parts left out. */
export function lineLabel(view: LineView, amount: string, price: string): string {
  const state =
    view.status === 'planned' ? de.shopping.state.open : de.shopping.status[view.status];
  return [view.line.name, amount, price, state, view.unsent ? de.shopping.unsent : '']
    .filter((part) => part !== '')
    .join(', ');
}

/**
 * „2 Flaschen (1,5 l)“ with packs of a product with fill, „3 Tüten“ without fill (ADR-048), else the
 * amount („600 g“, „3 Stück“), or empty without amount.
 */
export function lineAmountText(line: ShoppingLine, foods: readonly Food[] = []): string {
  if (line.packs !== undefined) {
    const einheit = packUnitText(line.packUnit ?? 'packung', line.packs);
    if (line.pack === undefined) return fill(de.shopping.packsCount, { n: line.packs, einheit });
    const total = largeUnit(Math.round(line.packs * line.pack.amount * 100) / 100, line.pack.unit);
    const menge = amountText({ ...total, name: '-' });
    return fill(de.shopping.packs, { n: line.packs, einheit, menge });
  }
  if (line.amount === undefined) return '';
  const food = line.foodId === undefined ? undefined : foods.find((f) => f.id === line.foodId);
  return amountText(
    {
      amount: line.amount,
      name: '-',
      ...(line.unit === undefined ? {} : { unit: line.unit }),
    },
    measuresOf(food).piece,
  );
}

/** The price per pack: the product's current one where the device knows it, else the one of the list. */
export function linePriceCents(
  line: ShoppingLine,
  products: readonly Product[],
): number | undefined {
  const product = products.find((entry) => entry.id === line.productId);
  return (product === undefined ? undefined : currentPrice(product)) ?? line.unitPriceCents;
}

/** „1,99 €“ per pack, or empty without packs or price. */
export function linePriceText(
  line: ShoppingLine,
  products: readonly Product[],
  currency: string,
): string {
  const cents = linePriceCents(line, products);
  return cents === undefined || line.packs === undefined ? '' : formatCents(cents, currency);
}

/** „ca. 3,98 € (1 ohne Preis)“ over every line that is not dropped; current prices where known. */
export function totalText(
  views: readonly LineView[],
  products: readonly Product[],
  currency: string,
): string {
  const lines = views
    .filter((view) => view.status !== 'discarded' && view.status !== 'not-bought')
    .map((view) => {
      const line = { ...view.line };
      const cents = linePriceCents(line, products);
      if (cents === undefined) delete line.unitPriceCents;
      else line.unitPriceCents = cents;
      return line;
    });
  const total = estimateTotalCents(lines);
  return fill(de.shopping.total, { summe: formatCents(total.cents, currency), n: total.unknown });
}

/** What „Was fehlt?“ sends: the name, with a chosen suggestion its food or product (E6). */
export interface AddChoice {
  name: string;
  /** From „Wird knapp“ (V11) or typed with the name (E16). */
  amount?: number;
  unit?: UnitCode;
  foodId?: string;
  productId?: string;
}

/**
 * The pills of a suggestion (E6): on the list; pack and price of a product; aisle of a food (of a
 * free text: where the server would put it); how often bought when known.
 */
export function suggestionPills(
  suggestion: Suggestion,
  foods: readonly Food[],
  products: readonly Product[],
  currency: string,
): string[] {
  const pills: string[] = [];
  if (suggestion.kind === 'line') pills.push(de.shopping.suggest.onList);
  else if (suggestion.kind === 'product') {
    const product = products.find((entry) => entry.id === suggestion.productId);
    const cents = product === undefined ? undefined : currentPrice(product);
    const pack = product?.pack === undefined ? '' : amountText({ ...product.pack, name: '-' });
    const price = cents === undefined ? '' : formatCents(cents, currency);
    const text = [pack, price].filter((part) => part !== '').join(' · ');
    if (text !== '') pills.push(text);
  } else {
    const food =
      suggestion.foodId === undefined
        ? mappedFood(suggestion.name, foods)
        : foods.find((entry) => entry.id === suggestion.foodId);
    pills.push(de.aisles[food?.aisle ?? 'sonstiges']);
  }
  if (suggestion.count > 0) pills.push(fill(de.shopping.suggest.often, { n: suggestion.count }));
  return pills;
}

/** Lines still to do: planned, not bought (until dropped or planned again) and in conflict. */
export function openCount(views: readonly LineView[]): number {
  return views.filter(
    (view) =>
      view.status === 'planned' || view.status === 'not-bought' || view.status === 'conflict',
  ).length;
}

/** True when the line's food is usually not to be had this month; unknown foods give no hint. */
export function unavailable(line: ShoppingLine, foods: readonly Food[], today: string): boolean {
  const food = foods.find((entry) => entry.id === line.foodId);
  return food !== undefined && !isAvailable(food, today);
}

/** Who made an event: the person of the account, this device for an unsent one, or „früheres Konto“. */
export function eventPerson(
  by: string | undefined,
  people: readonly { accountId: string; name: string }[],
): string {
  if (by === undefined) return de.shopping.thisDevice;
  return people.find((person) => person.accountId === by)?.name ?? de.products.unknownPerson;
}

/** „Kim“, or „Kim über Erinnerungen“ for an event a shortcut reported (T8), „Kim über Google Tasks“ for one from Tasks (T9). */
export function eventWho(
  event: { by?: string | undefined; via?: string | undefined },
  people: readonly { accountId: string; name: string }[],
): string {
  const who = eventPerson(event.by, people);
  if (event.via === 'reminders') return `${who} ${de.shopping.via.reminders}`;
  return event.via === 'tasks' ? `${who} ${de.shopping.via.tasks}` : who;
}

/** Unsent „gekauft“ of this device: what the send summary lists; `toPantry` false = struck through (E8). */
export interface SendItem {
  pendingId: string;
  name: string;
  toPantry: boolean;
}

/** The unsent bought events as items of the summary, in the order of the events; the name is the line's, else the key. */
export function sendItems(
  events: readonly { pendingId: string; event: DeviceEvent }[],
  views: readonly LineView[],
): SendItem[] {
  return events
    .filter(({ event }) => event.status === 'bought')
    .map(({ pendingId, event }) => ({
      pendingId,
      name: views.find((view) => view.line.key === event.key)?.line.name ?? event.key,
      toPantry: event.toPantry !== false,
    }));
}

/** The event with `toPantry: false`, or without the field again (ADR-046). */
export function withToPantry(event: DeviceEvent, toPantry: boolean): DeviceEvent {
  const rest = { ...event };
  delete rest.toPantry;
  return toPantry ? rest : { ...rest, toPantry: false };
}
