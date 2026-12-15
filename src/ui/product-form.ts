// Products in the interface: price input in cents, trend and history texts, pack unit and fill, stock in packs, base
// price, form fields and findings (ARCHITECTURE.md §8, ADR-012, ADR-048).
import { parseDecimal } from '../domain/model/decimal.ts';
import {
  basePrice,
  largeUnit,
  packUnitOf,
  restateToFill,
  stockView,
} from '../domain/model/package.ts';
import { formatCents, priceTrend } from '../domain/model/product.ts';
import type { Food, PantryItem, Product } from '../domain/model/schema.ts';
import type { PackUnit, UnitCode } from '../domain/model/units.ts';
import { de, fill } from './i18n/de.ts';
import { findFood, unitLabel } from './pantry-form.ts';
import { amountText } from './recipe-display.ts';
import { findingText, type Finding } from './recipe-form.ts';

const PRICE = /^(\d{1,6})(?:[,.](\d{1,2}))?$/;

/** „1,99“, „2“, „2,5 €“ → cents; empty → `undefined`; anything else → `null`. Never through a float. */
export function parseCents(text: string): number | undefined | null {
  const clean = text.replace(/€/g, '').trim();
  if (clean === '') return undefined;
  const match = PRICE.exec(clean);
  if (match === null) return null;
  const [, whole = '0', part = ''] = match;
  return Number(whole) * 100 + Number(part.padEnd(2, '0'));
}

/** Cents as the price field shows them: 199 → „1,99“. */
export function centsInput(cents: number | undefined): string {
  if (cents === undefined) return '';
  return `${String(Math.floor(cents / 100))},${String(cents % 100).padStart(2, '0')}`;
}

/** The day of a timestamp as „TT.MM.“ (the date in UTC, as the server stored it). */
export function shortDate(at: string): string {
  return `${at.slice(8, 10)}.${at.slice(5, 7)}.`;
}

/** „teurer seit 12.11.“, „billiger seit …“, „Preis gleich geblieben“, or empty with fewer than two prices. */
export function priceTrendText(product: Product): string {
  const trend = priceTrend(product);
  if (trend.direction === 'none' || trend.since === undefined) return '';
  if (trend.direction === 'same') return de.products.priceSame;
  const text = trend.direction === 'up' ? de.products.priceUp : de.products.priceDown;
  return fill(text, { datum: shortDate(trend.since) });
}

/** „Flasche“ for 1, „Flaschen“ otherwise. */
export function packUnitText(unit: PackUnit, n: number): string {
  const names = de.packUnit[unit];
  return n === 1 ? names.one : names.many;
}

/** „750 ml“, „1,5 kg“: an amount as the pantry shows it, large units in kg and l. */
function measureText(amount: number, unit: UnitCode): string {
  const large = largeUnit(amount, unit);
  return amountText({ amount: large.amount, unit: large.unit, name: '-' });
}

/** „Flasche · 750 ml“; without fill only the pack unit; `packung` without fill is empty. */
export function packText(product: Product): string {
  const unit = packUnitOf(product);
  if (product.pack === undefined) return unit === 'packung' ? '' : packUnitText(unit, 1);
  const fillText = amountText({ amount: product.pack.amount, unit: product.pack.unit, name: '-' });
  return `${packUnitText(unit, 1)} · ${fillText}`;
}

/** „Preis je Flasche“, after the pack unit of the product (`Packung` without one). */
export function priceLabel(product: Pick<Product, 'packUnit'> | undefined): string {
  return fill(de.products.field.price, { einheit: packUnitText(packUnitOf(product ?? {}), 1) });
}

/** „6,65 € je l“, „0,28 € je Stück“; empty without fill or price. */
export function basePriceText(product: Product, currency: string): string {
  const base = basePrice(product);
  if (base === undefined) return '';
  const je = base.per === 'kg' || base.per === 'l' ? base.per : unitLabel(base.per);
  return fill(de.products.basePrice, { preis: formatCents(base.cents, currency), je });
}

/** „2 Flaschen à 750 ml“, „1 Flasche + 300 ml offen“, „Flasche angebrochen, 300 ml“, „3 Tüten“; `undefined` when the
 * stock does not read in packs. */
export function stockText(item: PantryItem, product: Product | undefined): string | undefined {
  const view = stockView(item, product);
  if (view === undefined || product === undefined) return undefined;
  const unit = packUnitOf(product);
  const n = view.packs;
  const einheit = packUnitText(unit, n);
  if (view.kind === 'count') return fill(de.pantry.stockCount, { n, einheit });
  if (view.open === 0) {
    return fill(de.pantry.stockFull, {
      n,
      einheit,
      inhalt: measureText(view.fill.amount, view.fill.unit),
    });
  }
  const rest = measureText(view.open, view.unit);
  if (n === 0) return fill(de.pantry.stockOnlyOpen, { einheit: packUnitText(unit, 1), rest });
  return fill(de.pantry.stockOpen, { n, einheit, rest });
}

/** „2 Einträge im Vorrat in ml umgerechnet.“ when saving the product would restate counted stock, else empty. */
export function restatedText(items: readonly PantryItem[], product: Product): string {
  const restated = restateToFill(items, product);
  const unit = restated[0]?.unit;
  if (unit === undefined) return '';
  const einheit = unitLabel(unit);
  return restated.length === 1
    ? fill(de.products.restatedOne, { einheit })
    : fill(de.products.restated, { n: restated.length, einheit });
}

/** Products of the food, or all without a food; by name as in the snapshot. */
export function productsForFood(
  products: readonly Product[],
  foodId: string | undefined,
): Product[] {
  return foodId === undefined ? [...products] : products.filter((p) => p.foodId === foodId);
}

export interface PriceRow {
  date: string;
  price: string;
  person: string;
}

/** The history newest first, with the name of the account; a missing account is „früheres Konto“. */
export function priceRows(
  product: Product,
  currency: string,
  people: readonly { accountId: string | null; name: string }[],
): PriceRow[] {
  return [...product.prices].reverse().map((entry) => ({
    date: shortDate(entry.at),
    price: formatCents(entry.cents, currency),
    person: people.find((p) => p.accountId === entry.by)?.name ?? de.products.unknownPerson,
  }));
}

export interface ProductForm {
  name: string;
  /** The name of the chosen food, as typed; empty: none. */
  food: string;
  packKind: PackUnit;
  packAmount: string;
  packUnit: UnitCode | '';
  price: string;
  /** Barcodes separated by spaces, commas or lines. */
  eans: string;
}

export type ProductField = keyof ProductForm | 'general';

export function toProductForm(product: Product | undefined, foods: readonly Food[]): ProductForm {
  const food =
    product?.foodId === undefined ? undefined : foods.find((f) => f.id === product.foodId);
  const last = product?.prices.at(-1)?.cents;
  return {
    name: product?.name ?? '',
    food: food?.name ?? '',
    packKind: packUnitOf(product ?? {}),
    packAmount: product?.pack === undefined ? '' : String(product.pack.amount).replace('.', ','),
    packUnit: product?.pack?.unit ?? '',
    price: centsInput(last),
    eans: product?.eans.join(' ') ?? '',
  };
}

export type ProductFormResult =
  | { ok: true; draft: Record<string, unknown>; cents: number | undefined }
  | { ok: false; findings: Finding[] };

/** The draft for `POST` or `PUT` (without id and prices) and the price in cents; numbers that do not read go to the server as text. */
export function fromProductForm(form: ProductForm, foods: readonly Food[]): ProductFormResult {
  const food = findFood(foods, form.food);
  const findings: Finding[] = [];
  if (form.food.trim() !== '' && food === undefined) {
    findings.push({ level: 'error', path: 'foodId', code: 'unknown-food' });
  }
  const cents = parseCents(form.price);
  if (cents === null) findings.push({ level: 'error', path: 'cents', code: 'price-invalid' });
  if (findings.length > 0 || cents === null) return { ok: false, findings };
  const draft: Record<string, unknown> = {
    name: form.name.trim(),
    eans: form.eans.split(/[\s,;]+/).filter((code) => code !== ''),
  };
  if (food !== undefined) draft['foodId'] = food.id;
  if (form.packKind !== 'packung') draft['packUnit'] = form.packKind;
  const amount = form.packAmount.trim();
  if (amount !== '' || form.packUnit !== '') {
    const value = parseDecimal(amount);
    draft['pack'] = {
      amount: value ?? amount,
      unit: form.packUnit,
    };
  }
  return { ok: true, draft, cents };
}

const FIELD_OF_PATH: Readonly<Record<string, ProductField>> = {
  name: 'name',
  foodId: 'food',
  eans: 'eans',
  code: 'eans',
  cents: 'price',
};

function productFindingText(finding: Finding): string {
  if (finding.code === 'ean-taken') return fill(de.products.eanTaken, finding.params ?? {});
  if (finding.code === 'ean-format') return de.products.eanFormat;
  if (finding.code === 'check-digit') return de.scan.badCode;
  if (finding.code === 'too-many') return de.products.tooManyCodes;
  if (finding.code === 'price-invalid') return de.products.priceInvalid;
  if (finding.code === 'in-use') return de.products.inUse;
  return findingText(finding);
}

/** Texts per field; a finding inside the pack names amount or unit. */
export function productFindings(
  findings: readonly Finding[],
): Partial<Record<ProductField, string>> {
  const result: Partial<Record<ProductField, string>> = {};
  for (const finding of findings) {
    const [first = '', second] = finding.path.split('.');
    const field: ProductField =
      first === 'packUnit'
        ? 'packKind'
        : first === 'pack'
          ? second === 'unit'
            ? 'packUnit'
            : 'packAmount'
          : Object.hasOwn(FIELD_OF_PATH, first)
            ? (FIELD_OF_PATH[first] ?? 'general')
            : 'general';
    const text = productFindingText(finding);
    const before = result[field];
    if (before === undefined) result[field] = text;
    else if (!before.includes(text)) result[field] = `${before} ${text}`;
  }
  return result;
}

/** The barcodes of the form, each once, in their order (V5). */
export function codesOf(form: ProductForm): string[] {
  return [...new Set(form.eans.split(/[\s,;]+/).filter((code) => code !== ''))];
}

/** The form without this barcode; saving removes it from the product. */
export function withoutCode(form: ProductForm, code: string): ProductForm {
  return {
    ...form,
    eans: codesOf(form)
      .filter((c) => c !== code)
      .join(' '),
  };
}

/** The form with one more barcode at the end, if it is not there yet. */
export function withCode(form: ProductForm, code: string): ProductForm {
  const codes = codesOf(form);
  return codes.includes(code) ? form : { ...form, eans: [...codes, code].join(' ') };
}
