// Pure functions on the pantry snapshot a device keeps; own writes change only items and products, never seq or settings (ADR-011, ADR-012, ADR-017).
import type { PantryEntry, PantrySnapshot } from '../../domain/contract/pantry.ts';
import type { ProductEntry } from '../../domain/contract/products.ts';
import type { PantryItem, Product } from '../../domain/model/schema.ts';

/** Same order as on the server: name in German order, then id. */
const byNameThenId = (a: PantryEntry, b: PantryEntry): number =>
  a.item.name.localeCompare(b.item.name, 'de') ||
  (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0);

export function pantryOf(snapshot: PantrySnapshot, id: string): PantryEntry | undefined {
  return snapshot.items.find((entry) => entry.item.id === id);
}

/** Inserts the item or replaces the one with the same id. */
export function withPantryItem(
  snapshot: PantrySnapshot,
  item: PantryItem,
  version: number,
): PantrySnapshot {
  const others = snapshot.items.filter((entry) => entry.item.id !== item.id);
  return { ...snapshot, items: [...others, { item, version }].sort(byNameThenId) };
}

export function withoutPantryItem(snapshot: PantrySnapshot, id: string): PantrySnapshot {
  return { ...snapshot, items: snapshot.items.filter((entry) => entry.item.id !== id) };
}

/** Same order as on the server: name in German order, then id. */
const productByNameThenId = (a: ProductEntry, b: ProductEntry): number =>
  a.product.name.localeCompare(b.product.name, 'de') ||
  (a.product.id < b.product.id ? -1 : a.product.id > b.product.id ? 1 : 0);

export function productOf(snapshot: PantrySnapshot, id: string): ProductEntry | undefined {
  return snapshot.products.find((entry) => entry.product.id === id);
}

/** Inserts the product or replaces the one with the same id. */
export function withProduct(
  snapshot: PantrySnapshot,
  product: Product,
  version: number,
): PantrySnapshot {
  const others = snapshot.products.filter((entry) => entry.product.id !== product.id);
  return {
    ...snapshot,
    products: [...others, { product, version }].sort(productByNameThenId),
  };
}

export function withoutProduct(snapshot: PantrySnapshot, id: string): PantrySnapshot {
  return { ...snapshot, products: snapshot.products.filter((entry) => entry.product.id !== id) };
}
