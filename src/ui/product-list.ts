// Search, filters and groups of the page "Produkte": by the aisle of the product's food, like "Haushaltsartikel" (P34, step U17).
import { normalizeName } from '../domain/foods/normalize.ts';
import { AISLES, type Aisle, type Food, type Product } from '../domain/model/schema.ts';

export interface ProductFilter {
  query: string;
  /** `''`: all aisles. */
  aisle: Aisle | '';
  /** `in`: only products with at least one pantry entry; `out`: only without. */
  stock: 'all' | 'in' | 'out';
}

export interface ProductGroup {
  aisle: Aisle;
  products: Product[];
}

function aisleOf(product: Product, foods: readonly Food[]): Aisle {
  const food =
    product.foodId === undefined ? undefined : foods.find((f) => f.id === product.foodId);
  return food?.aisle ?? 'sonstiges';
}

/** Name contains the query after `normalizeName`; the aisle is the one of the product's food, `sonstiges` without food. `stocked` holds the product ids of the pantry entries. Groups in the order of AISLES, by name (de), then id. */
export function groupProducts(
  products: readonly Product[],
  foods: readonly Food[],
  filter: ProductFilter,
  stocked: ReadonlySet<string>,
): ProductGroup[] {
  const wanted = normalizeName(filter.query);
  const shown = products
    .map((product) => ({ product, aisle: aisleOf(product, foods) }))
    .filter(({ product, aisle }) => {
      if (filter.aisle !== '' && aisle !== filter.aisle) return false;
      if (filter.stock === 'in' && !stocked.has(product.id)) return false;
      if (filter.stock === 'out' && stocked.has(product.id)) return false;
      return wanted === '' || normalizeName(product.name).includes(wanted);
    });
  return AISLES.map((aisle) => ({
    aisle,
    products: shown
      .filter((entry) => entry.aisle === aisle)
      .map((entry) => entry.product)
      .sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1)),
  })).filter((group) => group.products.length > 0);
}

/** The aisles that occur, in the order of AISLES, for the choice „Abteilung“. */
export function productAisles(products: readonly Product[], foods: readonly Food[]): Aisle[] {
  const seen = new Set(products.map((product) => aisleOf(product, foods)));
  return AISLES.filter((aisle) => seen.has(aisle));
}
