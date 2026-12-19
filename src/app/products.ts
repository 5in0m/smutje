// Use cases of products: list, create, change (restating counted stock when the fill is new), set the price with
// history, add a barcode, delete; every change is one command (ARCHITECTURE.md §5, ADR-012, ADR-048).
import type { ProductEntry } from '../domain/contract/products.ts';
import { parseScan } from '../domain/model/ean.ts';
import { restateToFill } from '../domain/model/package.ts';
import { addPrice, withFoodOfProduct } from '../domain/model/product.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import {
  MAX_EANS,
  pantryItemSchema,
  productSchema,
  purchaseSchema,
  type PantryItem,
  type Product,
  type Purchase,
} from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { withoutInStores } from './store-cleanup.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getFood } from './foods.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** All valid products by name (de), then id; invalid documents are counted. */
export function listProducts(store: DocumentStore): { products: ProductEntry[]; invalid: number } {
  const products: ProductEntry[] = [];
  let invalid = 0;
  for (const doc of store.list('product')) {
    const parsed = productSchema.safeParse(doc.data);
    if (parsed.success) products.push({ product: parsed.data, version: doc.version });
    else invalid += 1;
  }
  products.sort(
    (a, b) =>
      a.product.name.localeCompare(b.product.name, 'de') || compareText(a.product.id, b.product.id),
  );
  return { products, invalid };
}

export function getProduct(store: DocumentStore, id: string): ProductEntry | undefined {
  const doc = store.get('product', id);
  if (doc === undefined) return undefined;
  const parsed = productSchema.safeParse(doc.data);
  return parsed.success ? { product: parsed.data, version: doc.version } : undefined;
}

/** The product as the schema reads it, with the stored prices, plus findings for an unknown food or a barcode of another product. */
function check(
  store: DocumentStore,
  id: string,
  input: unknown,
  prices: Product['prices'],
): { ok: true; product: Product } | { ok: false; findings: Finding[] } {
  const base = typeof input === 'object' && input !== null ? input : {};
  const checked = validate(productSchema, { eans: [], ...base, id, prices });
  if (!checked.ok) return checked;
  const findings: Finding[] = [];
  const { foodId, eans } = checked.value;
  if (foodId !== undefined && getFood(store, foodId) === undefined) {
    findings.push({ level: 'error', path: 'foodId', code: 'unknown-food' });
  }
  const others = listProducts(store).products.filter((entry) => entry.product.id !== id);
  eans.forEach((ean, i) => {
    const owner = others.find((entry) => entry.product.eans.includes(ean));
    if (owner !== undefined) {
      findings.push({
        level: 'error',
        path: `eans.${String(i)}`,
        code: 'ean-taken',
        params: { name: owner.product.name },
      });
    }
  });
  return findings.length > 0 ? { ok: false, findings } : { ok: true, product: checked.value };
}

function put(product: Product, expectedVersion: number | null): WriteOp {
  return { type: 'put', kind: 'product', id: product.id, expectedVersion, data: product };
}

/** The product with its counted pantry items restated in the new fill, each with its version (ADR-048). */
export function productUpdateOps(
  store: DocumentStore,
  product: Product,
  expectedVersion: number,
): WriteOp[] {
  const items: PantryItem[] = [];
  const versions = new Map<string, number>();
  for (const doc of store.list('pantry-item')) {
    const parsed = pantryItemSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    items.push(parsed.data);
    versions.set(parsed.data.id, doc.version);
  }
  const restated = restateToFill(items, product);
  const filled = withFoodOfProduct(
    items.map((item) => restated.find((r) => r.id === item.id) ?? item),
    product,
  );
  const itemOps = new Map<string, PantryItem>();
  for (const item of [...restated, ...filled]) itemOps.set(item.id, item);
  const purchases: Purchase[] = [];
  const purchaseVersions = new Map<string, number>();
  for (const doc of store.list('purchase')) {
    const parsed = purchaseSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    purchases.push(parsed.data);
    purchaseVersions.set(parsed.data.id, doc.version);
  }
  return [
    put(product, expectedVersion),
    ...[...itemOps.values()].map((item): WriteOp => ({
      type: 'put',
      kind: 'pantry-item',
      id: item.id,
      expectedVersion: versions.get(item.id) ?? null,
      data: item,
    })),
    ...withFoodOfProduct(purchases, product).map((purchase): WriteOp => ({
      type: 'put',
      kind: 'purchase',
      id: purchase.id,
      expectedVersion: purchaseVersions.get(purchase.id) ?? null,
      data: purchase,
    })),
  ];
}

/** Command `product.create`; a sent id or price history does not count, `cents` starts the history. */
export function createProduct(
  store: DocumentStore,
  ctx: CommandContext,
  input: unknown,
  cents?: number,
): CommandResult<{ id: string; version: number; tx: number }> {
  const id = ctx.newId();
  const prices = cents === undefined ? [] : [{ at: ctx.now, by: ctx.by, cents }];
  const checked = check(store, id, input, prices);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write({ command: 'product.create', by: ctx.by, at: ctx.now }, [
    put(checked.product, null),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

/** Command `product.update`: name, food, barcodes, pack unit and fill; the prices never change here. Counted stock of
 * the product is restated in the fill in the same command. */
export function updateProduct(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
): CommandResult<{ id: string; version: number; tx: number }> {
  const stored = getProduct(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const checked = check(store, id, input, stored.product.prices);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write(
    { command: 'product.update', by: ctx.by, at: ctx.now },
    productUpdateOps(store, checked.product, expectedVersion),
  );
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Command `product.set-price`: appends the price with time and account; the same price as now writes nothing. */
export function setProductPrice(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  cents: number,
): CommandResult<{ id: string; version: number; tx: number | null }> {
  const stored = getProduct(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const product = addPrice(stored.product, { at: ctx.now, by: ctx.by, cents });
  if (product === stored.product) {
    if (stored.version !== expectedVersion) {
      return { ok: false, reason: 'conflict', actualVersion: stored.version };
    }
    return { ok: true, value: { id, version: stored.version, tx: null } };
  }
  const result = store.write({ command: 'product.set-price', by: ctx.by, at: ctx.now }, [
    put(product, expectedVersion),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Who has the code already, apart from the product `id`. */
function ownerOf(store: DocumentStore, code: string, id: string): Product | undefined {
  return listProducts(store).products.find(
    (entry) => entry.product.id !== id && entry.product.eans.includes(code),
  )?.product;
}

/**
 * Command `product.add-ean`: the code in normal form (`parseScan`); a code the product has already writes nothing.
 * Findings: `ean-format`, `check-digit`, `ean-taken` with the name of the other product, `too-many` past 10 codes.
 */
export function addProductEan(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  raw: string,
): CommandResult<{ id: string; version: number; tx: number | null }> {
  const stored = getProduct(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const finding = (code: string, params?: Finding['params']): CommandResult<never> => ({
    ok: false,
    reason: 'invalid',
    findings: [{ level: 'error', path: 'code', code, ...(params === undefined ? {} : { params }) }],
  });
  const scan = parseScan(raw);
  if (!scan.ok) return finding(scan.reason === 'check-digit' ? 'check-digit' : 'ean-format');
  const { product } = stored;
  if (product.eans.includes(scan.code)) {
    if (stored.version !== expectedVersion) {
      return { ok: false, reason: 'conflict', actualVersion: stored.version };
    }
    return { ok: true, value: { id, version: stored.version, tx: null } };
  }
  const owner = ownerOf(store, scan.code, id);
  if (owner !== undefined) return finding('ean-taken', { name: owner.name });
  if (product.eans.length >= MAX_EANS) return finding('too-many', { max: MAX_EANS });
  const result = store.write({ command: 'product.add-ean', by: ctx.by, at: ctx.now }, [
    put({ ...product, eans: [...product.eans, scan.code] }, expectedVersion),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Command `product.delete`: only a product no pantry item points to; takes it out of every store (L3). */
export function deleteProduct(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (store.get('product', id) === undefined) return { ok: false, reason: 'not-found' };
  const pantry = countProductUse(store, id);
  if (pantry > 0) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'in-use', params: { pantry } }],
    };
  }
  const result = store.write({ command: 'product.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'product', id, expectedVersion },
    ...withoutInStores(store, 'product', id),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

/** How many pantry items point to the product. */
function countProductUse(store: DocumentStore, id: string): number {
  return store
    .list('pantry-item')
    .filter((doc) => (doc.data as { productId?: unknown } | null)?.productId === id).length;
}
