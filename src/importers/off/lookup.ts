// Looks up one barcode at Open Food Facts (API v3), and for drugstore codes next at Open Beauty Facts and Open
// Products Facts, over safeFetch: only the code goes out, the answer is checked against a schema and never logged
// (ARCHITECTURE.md §11, ADR-027, ADR-030, ADR-062).
import { z } from 'zod';
import type { SafeFetchOptions, SafeFetchResult, safeFetch } from '../fetch/safe-fetch.ts';
import { decodeBody } from '../fetch/text.ts';

export type OffFailure =
  'not-found' | 'timeout' | 'http' | 'bad-answer' | 'too-large' | 'blocked-address';

export type OffResult =
  | {
      ok: true;
      name?: string;
      brand?: string;
      quantity?: string;
      productQuantity?: number;
      productQuantityUnit?: string;
      categories: string[];
    }
  | { ok: false; reason: OffFailure };

export interface OffDeps {
  fetch: typeof safeFetch;
  /** Version of Smutje for the user agent. */
  version: string;
  /** Optional contact address of the operator (`SMUTJE_OFF_CONTACT`), asked for by Open Food Facts. */
  contact?: string;
}

const FIELDS =
  'product_name,product_name_de,brands,quantity,product_quantity,product_quantity_unit,categories_tags,categories_tags_de';
const MAX_TEXT = 500;
const MAX_CATEGORIES = 50;

/** The three services with the same API, in the order they are asked (V15, ADR-062). */
export const FACTS_SOURCES = [
  { id: 'off', base: 'https://world.openfoodfacts.org' },
  { id: 'obf', base: 'https://world.openbeautyfacts.org' },
  { id: 'opf', base: 'https://world.openproductsfacts.org' },
] as const;
export type FactsSourceId = (typeof FACTS_SOURCES)[number]['id'];
/** The result over all three services: the one that knew the code, or `slow-down` when the limit said stop. */
export type FactsResult = (OffResult | { ok: false; reason: 'slow-down' }) & {
  source?: FactsSourceId;
};

export const factsUrl = (base: string, code: string): string =>
  `${base}/api/v3/product/${code}?fields=${FIELDS}`;

export const offUrl = (code: string): string => factsUrl(FACTS_SOURCES[0].base, code);

export function offUserAgent(deps: Pick<OffDeps, 'version' | 'contact'>): string {
  return deps.contact === undefined
    ? `Smutje/${deps.version}`
    : `Smutje/${deps.version} (${deps.contact})`;
}

const textField = z.string().max(MAX_TEXT);
const tags = z.array(textField).max(MAX_CATEGORIES);
// Unknown keys of the foreign service are dropped; the fields used are checked strictly.
const answerSchema = z.object({
  status: z.enum(['success', 'success_with_warnings', 'failure']),
  result: z.object({ id: z.string().max(100) }),
  product: z
    .object({
      product_name: textField.optional(),
      product_name_de: textField.optional(),
      brands: z.union([textField, tags]).optional(),
      quantity: textField.optional(),
      // A number or a string with a number; anything else is dropped to `undefined` in `readProduct`.
      product_quantity: z.union([z.number(), textField]).optional(),
      product_quantity_unit: textField.optional(),
      categories_tags: tags.optional(),
      categories_tags_de: tags.optional(),
    })
    .optional(),
});
type Product = NonNullable<z.infer<typeof answerSchema>['product']>;

const FAILURES: Readonly<Record<Extract<SafeFetchResult, { ok: false }>['reason'], OffFailure>> = {
  timeout: 'timeout',
  'too-large': 'too-large',
  'blocked-address': 'blocked-address',
  'bad-encoding': 'bad-answer',
  'bad-url': 'http',
  'too-many-redirects': 'http',
  network: 'http',
};

const filled = (text: string | undefined): string | undefined => {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
};

/** German category names when there are, else the tags without language prefix („en:dry-pastas“ → „dry pastas“). */
function categoriesOf(product: Product): string[] {
  const german = (product.categories_tags_de ?? []).map((c) => c.trim()).filter((c) => c !== '');
  if (german.length > 0) return german;
  return (product.categories_tags ?? [])
    .map((tag) =>
      tag
        .replace(/^[a-z]{2}:/, '')
        .replaceAll('-', ' ')
        .trim(),
    )
    .filter((c) => c !== '');
}

function readProduct(product: Product): OffResult {
  const name = filled(product.product_name_de) ?? filled(product.product_name);
  const brands = Array.isArray(product.brands) ? product.brands.join(', ') : product.brands;
  const brand = filled(brands);
  const quantity = filled(product.quantity);
  const rawQuantity = product.product_quantity;
  const productQuantity = typeof rawQuantity === 'string' ? Number(rawQuantity) : rawQuantity;
  const productQuantityUnit = filled(product.product_quantity_unit);
  return {
    ok: true,
    ...(name === undefined ? {} : { name }),
    ...(brand === undefined ? {} : { brand }),
    ...(quantity === undefined ? {} : { quantity }),
    ...(productQuantity === undefined || !Number.isFinite(productQuantity)
      ? {}
      : { productQuantity }),
    ...(productQuantityUnit === undefined ? {} : { productQuantityUnit }),
    categories: categoriesOf(product),
  };
}

async function lookupAt(base: string, code: string, deps: OffDeps): Promise<OffResult> {
  const options: SafeFetchOptions = {
    method: 'GET',
    headers: { Accept: 'application/json' },
    userAgent: offUserAgent(deps),
    allowHttp: false,
    maxRedirects: 0,
    timeoutMs: 10_000,
    maxBytes: 1_000_000,
  };
  const result = await deps.fetch(factsUrl(base, code), options);
  if (!result.ok) return { ok: false, reason: FAILURES[result.reason] };
  // A missing product comes as 404 with a failure body; the body is not needed for that.
  if (result.status === 404) return { ok: false, reason: 'not-found' };
  if (result.status !== 200) return { ok: false, reason: 'http' };
  let json: unknown;
  try {
    json = JSON.parse(decodeBody(result.body, result.contentType));
  } catch {
    return { ok: false, reason: 'bad-answer' };
  }
  const parsed = answerSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: 'bad-answer' };
  const { status, result: outcome, product } = parsed.data;
  if (outcome.id === 'product_not_found') return { ok: false, reason: 'not-found' };
  if (status === 'failure' || product === undefined) return { ok: false, reason: 'bad-answer' };
  return readProduct(product);
}

const isCode = (code: string): boolean => /^\d{8,14}$/.test(code);

/** `code` must already be in normal form (`parseScan`); anything but digits is refused without a request. */
export async function lookupOff(code: string, deps: OffDeps): Promise<OffResult> {
  if (!isCode(code)) return { ok: false, reason: 'bad-answer' };
  return lookupAt(FACTS_SOURCES[0].base, code, deps);
}

/** Open Food Facts first; only on `not-found` the next service. `take` is asked before every further request
 * (the first one is counted by the caller) and `false` ends the lookup with `slow-down` (V15, ADR-062). */
export async function lookupFacts(
  code: string,
  deps: OffDeps & { take: () => boolean },
): Promise<FactsResult> {
  if (!isCode(code)) return { ok: false, reason: 'bad-answer' };
  let last: OffResult = { ok: false, reason: 'not-found' };
  for (const [index, source] of FACTS_SOURCES.entries()) {
    if (index > 0 && !deps.take()) return { ok: false, reason: 'slow-down' };
    last = await lookupAt(source.base, code, deps);
    if (last.ok) return { ...last, source: source.id };
    if (last.reason !== 'not-found') return last;
  }
  return last;
}
