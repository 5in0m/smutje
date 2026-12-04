// Looking up a product at Open Food Facts (and for drugstore codes Open Beauty Facts, Open Products Facts) on a tap: a preview with a food suggestion (no AI), and the command
// `product.apply-lookup` that takes only the ticked fields (ARCHITECTURE.md §11, ADR-012, ADR-027, ADR-048, ADR-062).
import type { ApplyLookupRequest, LookupPreview } from '../domain/contract/products.ts';
import { buildFoodIndex, matchFoodWithSource } from '../domain/foods/match.ts';
import { offPack } from '../domain/model/off-quantity.ts';
import { validate } from '../domain/model/result.ts';
import { productSchema } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import type { FactsResult, OffFailure } from '../importers/off/lookup.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getFood, listFoods } from './foods.ts';
import { getProduct, productUpdateOps } from './products.ts';
import { getSettings } from './settings.ts';

/** The lookup itself; the server may refuse it with `slow-down` before anything goes out. */
export type OffLookup = (code: string) => Promise<FactsResult>;

/** `not-found`: no such product; `unknown-code`: Open Food Facts does not know the code. */
export type LookupRefusal =
  | 'off-disabled'
  | 'not-found'
  | 'no-code'
  | 'slow-down'
  | 'unknown-code'
  | Exclude<OffFailure, 'not-found'>;

export type PreviewResult =
  { ok: true; value: LookupPreview } | { ok: false; reason: LookupRefusal };

const MAX_NAME = 200;

export function offEnabled(store: DocumentStore): boolean {
  return getSettings(store).openFoodFacts;
}

/** The name first, then the categories from the most specific; learned spellings before rules. */
function suggestFood(
  store: DocumentStore,
  texts: readonly string[],
): { foodId: string; via: 'learned' | 'rule' } | undefined {
  const index = buildFoodIndex(listFoods(store).foods.map((entry) => entry.food));
  const ignored = new Set(getSettings(store).ignoredTerms ?? []);
  for (const text of texts) {
    const found = matchFoodWithSource(text, index, ignored);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Asks Open Food Facts for one barcode, with or without a stored product; writes nothing (V13, ADR-056). */
export async function lookupByCode(
  deps: { store: DocumentStore; lookup: OffLookup },
  code: string,
): Promise<PreviewResult> {
  const { store } = deps;
  if (!offEnabled(store)) return { ok: false, reason: 'off-disabled' };
  const found = await deps.lookup(code);
  if (!found.ok) {
    return { ok: false, reason: found.reason === 'not-found' ? 'unknown-code' : found.reason };
  }
  const name = found.name?.slice(0, MAX_NAME).trim();
  const pack = offPack(found);
  const food = suggestFood(store, [
    ...(found.name === undefined ? [] : [found.name]),
    ...[...found.categories].reverse(),
  ]);
  return {
    ok: true,
    value: {
      code,
      ...(name === undefined || name === '' ? {} : { name }),
      ...(found.brand === undefined ? {} : { brand: found.brand }),
      ...(found.quantity === undefined ? {} : { quantity: found.quantity }),
      ...(pack === undefined ? {} : { pack }),
      foodId: food?.foodId ?? null,
      ...(food === undefined ? {} : { via: food.via }),
      ...(found.source === undefined ? {} : { source: found.source }),
    },
  };
}

/** Asks Open Food Facts for the first barcode of the product; writes nothing. */
export async function previewLookup(
  deps: { store: DocumentStore; lookup: OffLookup },
  productId: string,
): Promise<PreviewResult> {
  const { store } = deps;
  if (!offEnabled(store)) return { ok: false, reason: 'off-disabled' };
  const stored = getProduct(store, productId);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const code = stored.product.eans[0];
  if (code === undefined) return { ok: false, reason: 'no-code' };
  return lookupByCode(deps, code);
}

/** Command `product.apply-lookup`: sets the sent fields and notes the lookup; prices and barcodes stay. A new fill
 * restates counted stock of the product in the same command (ADR-048). */
export function applyLookup(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: ApplyLookupRequest,
):
  | CommandResult<{ id: string; version: number; tx: number }>
  | { ok: false; reason: 'off-disabled' } {
  if (!offEnabled(store)) return { ok: false, reason: 'off-disabled' };
  const stored = getProduct(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  if (input.foodId !== undefined && getFood(store, input.foodId) === undefined) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'foodId', code: 'unknown-food' }],
    };
  }
  const { name, pack, foodId } = input;
  const checked = validate(productSchema, {
    ...stored.product,
    ...(name === undefined ? {} : { name }),
    ...(pack === undefined ? {} : { pack }),
    ...(foodId === undefined ? {} : { foodId }),
    lookup: { at: ctx.now, source: 'off' },
  });
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write(
    { command: 'product.apply-lookup', by: ctx.by, at: ctx.now },
    productUpdateOps(store, checked.value, input.version),
  );
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 0, tx: result.tx } };
}
