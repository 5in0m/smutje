// Suggestions while typing on the shopping list: lines already there, products, foods with their spellings, often bought; pure (ADR-009, ADR-012, P22).
import type { Food, Product, ShoppingLine } from '../model/schema.ts';
import { buildFoodIndex, matchFood } from './match.ts';

export type SuggestionKind = 'line' | 'product' | 'food';
export interface Suggestion {
  kind: SuggestionKind;
  /** Text in the list of suggestions and name of the new line. */
  name: string;
  foodId?: string;
  productId?: string;
  /** Only with `line`: the line that is already there. */
  lineKey?: string;
  /** Purchases of the last 365 days, 0 when unknown. */
  count: number;
}
export interface FrequentItem {
  key: string;
  name: string;
  count: number;
}

/** 0 = equal, 1 = start of a word, 2 = contained anywhere. */
type Quality = 0 | 1 | 2;

/** Lower case without accents, so that ä, ö, ü count as a, o, u. */
function fold(text: string): string {
  return text.trim().toLocaleLowerCase('de').normalize('NFD').replace(/\p{M}/gu, '');
}

function qualityOf(term: string, text: string): Quality | undefined {
  const folded = fold(text);
  if (folded === term) return 0;
  if (folded.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(term))) return 1;
  if (folded.includes(term)) return 2;
  return undefined;
}

function best(qualities: readonly (Quality | undefined)[]): Quality | undefined {
  const known = qualities.filter((quality) => quality !== undefined);
  return known.length === 0 ? undefined : (Math.min(...known) as Quality);
}

/** Spellings of a food count like its name. */
function foodQuality(term: string, food: Food | undefined): Quality | undefined {
  if (food === undefined) return undefined;
  return best([food.name, ...food.synonyms].map((text) => qualityOf(term, text)));
}

/** The key under which `frequentItems` counts a purchase of this thing (see `topItems`). */
function frequentKey(thing: {
  productId?: string | undefined;
  foodId?: string | undefined;
  name: string;
}): string {
  if (thing.productId !== undefined) return `product:${thing.productId}`;
  if (thing.foodId !== undefined) return `food:${thing.foodId}`;
  return `name:${thing.name.toLowerCase()}`;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

interface Ranked {
  suggestion: Suggestion;
  quality: Quality;
  tie: string;
}

/** By quality, then `count` descending, then name (de), then a fixed tie-breaker. */
function ranked(list: Ranked[]): Suggestion[] {
  return list
    .sort(
      (a, b) =>
        a.quality - b.quality ||
        b.suggestion.count - a.suggestion.count ||
        a.suggestion.name.localeCompare(b.suggestion.name, 'de') ||
        compareText(a.tie, b.tie),
    )
    .map((entry) => entry.suggestion);
}

/** Without a term: the five most bought things that are not on the list yet. */
function frequentOnly(
  sources: {
    foods: readonly Food[];
    products: readonly Product[];
    lines: readonly ShoppingLine[];
    frequent: readonly FrequentItem[];
  },
  limit: number,
): Suggestion[] {
  const taken = new Set<string>();
  for (const line of sources.lines) {
    taken.add(frequentKey(line));
    taken.add(`name:${line.name.toLowerCase()}`);
    if (line.foodId !== undefined) taken.add(`food:${line.foodId}`);
    if (line.productId !== undefined) taken.add(`product:${line.productId}`);
  }
  const foods = new Map(sources.foods.map((food) => [food.id, food]));
  const products = new Map(sources.products.map((product) => [product.id, product]));
  const out: Suggestion[] = [];
  for (const item of sources.frequent) {
    if (out.length >= Math.min(5, limit)) break;
    if (taken.has(item.key)) continue;
    const colon = item.key.indexOf(':');
    const kind = item.key.slice(0, colon);
    const id = item.key.slice(colon + 1);
    const product = kind === 'product' ? products.get(id) : undefined;
    const food = kind === 'food' ? foods.get(id) : undefined;
    if (product !== undefined) {
      out.push({
        kind: 'product',
        name: product.name,
        productId: product.id,
        ...(product.foodId === undefined ? {} : { foodId: product.foodId }),
        count: item.count,
      });
    } else if (food !== undefined) {
      out.push({ kind: 'food', name: food.name, foodId: food.id, count: item.count });
    } else {
      // Free text, or a product or food the device no longer knows: the name as it was bought.
      out.push({ kind: 'food', name: item.name, count: item.count });
    }
  }
  return out;
}

/**
 * Up to `limit` suggestions for `text`: first lines on the list, then products, then foods; in each
 * kind by quality, how often bought, name. A food already on the list shows only as its line.
 * Fewer than 2 characters: the five most bought things not on the list.
 */
export function suggestForShopping(
  text: string,
  sources: {
    foods: readonly Food[];
    products: readonly Product[];
    lines: readonly ShoppingLine[];
    frequent: readonly FrequentItem[];
  },
  limit = 8,
): Suggestion[] {
  const term = fold(text);
  if (term.length < 2) return frequentOnly(sources, limit);
  const counts = new Map(sources.frequent.map((item) => [item.key, item.count]));
  const countOf = (thing: Parameters<typeof frequentKey>[0]): number =>
    counts.get(frequentKey(thing)) ?? 0;
  const foods = new Map(sources.foods.map((food) => [food.id, food]));
  const food = (id: string | undefined): Food | undefined =>
    id === undefined ? undefined : foods.get(id);

  const lines: Ranked[] = [];
  const onList = new Set<string>();
  for (const line of sources.lines) {
    const quality = best([qualityOf(term, line.name), foodQuality(term, food(line.foodId))]);
    if (quality === undefined) continue;
    if (line.foodId !== undefined) onList.add(line.foodId);
    lines.push({
      quality,
      tie: line.key,
      suggestion: {
        kind: 'line',
        name: line.name,
        lineKey: line.key,
        ...(line.foodId === undefined ? {} : { foodId: line.foodId }),
        ...(line.productId === undefined ? {} : { productId: line.productId }),
        count: countOf(line),
      },
    });
  }

  const products: Ranked[] = [];
  for (const product of sources.products) {
    const quality = best([qualityOf(term, product.name), foodQuality(term, food(product.foodId))]);
    if (quality === undefined) continue;
    products.push({
      quality,
      tie: product.id,
      suggestion: {
        kind: 'product',
        name: product.name,
        productId: product.id,
        ...(product.foodId === undefined ? {} : { foodId: product.foodId }),
        count: countOf({ productId: product.id, name: product.name }),
      },
    });
  }

  const matchingFoods: Ranked[] = [];
  for (const candidate of sources.foods) {
    if (onList.has(candidate.id)) continue;
    const quality = foodQuality(term, candidate);
    if (quality === undefined) continue;
    matchingFoods.push({
      quality,
      tie: candidate.id,
      suggestion: {
        kind: 'food',
        name: candidate.name,
        foodId: candidate.id,
        count: countOf({ foodId: candidate.id, name: candidate.name }),
      },
    });
  }

  return [...ranked(lines), ...ranked(products), ...ranked(matchingFoods)].slice(
    0,
    Math.max(0, limit),
  );
}

/** The food a free text goes to; the same rule as the server (`addShoppingLine`). */
export function mappedFood(text: string, foods: readonly Food[]): Food | undefined {
  const id = matchFood(text, buildFoodIndex(foods));
  return id === undefined ? undefined : foods.find((food) => food.id === id);
}
