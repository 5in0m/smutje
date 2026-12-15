// Lines of the basket and stock-in views: messages for codes that are not taken, packs within limits, best-before, the pack text and the waiting baskets (ADR-026, ADR-028).
import { parseDecimal } from '../domain/model/decimal.ts';
import type { BasketLine } from '../domain/model/basket.ts';
import type { ScanResult } from '../domain/model/ean.ts';
import { packUnitOf } from '../domain/model/package.ts';
import type { Food, Product } from '../domain/model/schema.ts';
import type { PackUnit, UnitCode } from '../domain/model/units.ts';
import { de, fill } from './i18n/de.ts';
import { showsBestBefore } from './pantry-form.ts';
import type { WaitingBasket } from './offline/basket-local.ts';
import type { BasketSendResult } from './offline/basket-send.ts';
import { packUnitText, shortDate } from './product-form.ts';
import type { LookupPick } from './product-lookup.ts';
import { amountText } from './recipe-display.ts';

export const MAX_PACKS = 1000;

/** The message for a scan that is not taken, else `undefined`. */
export function scanMessage(result: ScanResult): string | undefined {
  if (result.ok) return undefined;
  return result.reason === 'qr-not-gs1' ? de.scan.qrRejected : de.scan.badCode;
}

export function withPacks(line: BasketLine, delta: number): BasketLine {
  return { ...line, packs: Math.min(Math.max((line.packs ?? 1) + delta, 1), MAX_PACKS) };
}

/** The pack unit of a line: that of its product, of its new product, else `packung`. */
export function linePackUnit(line: BasketLine, product: Product | undefined): PackUnit {
  return product === undefined ? (line.newProduct?.packUnit ?? 'packung') : packUnitOf(product);
}

/** „Flaschen“ for the number of packs of a line (K4). */
export function packsLabel(line: BasketLine, product: Product | undefined): string {
  return packUnitText(linePackUnit(line, product), 2);
}

/** „1 Flasche weniger“ / „1 Flasche mehr“ for the buttons of a line. */
export function packsButton(text: string, line: BasketLine, product: Product | undefined): string {
  return fill(text, { einheit: packUnitText(linePackUnit(line, product), 1) });
}

/** The pack unit a new product gets; `packung` is the default and stays out of the line. */
export function withNewPackKind(line: BasketLine, kind: PackUnit): BasketLine {
  if (line.newProduct === undefined) return line;
  const kept = { ...line.newProduct };
  delete kept.packUnit;
  return { ...line, newProduct: kind === 'packung' ? kept : { ...kept, packUnit: kind } };
}

/** The fill of a new product from typed text and unit; text that is no positive number removes it. */
export function withNewFill(line: BasketLine, text: string, unit: UnitCode): BasketLine {
  if (line.newProduct === undefined) return line;
  const kept = { ...line.newProduct };
  delete kept.pack;
  const amount = parseDecimal(text);
  const valid = amount !== undefined && amount > 0 && amount <= 100_000;
  return { ...line, newProduct: valid ? { ...kept, pack: { amount, unit } } : kept };
}

/** Lines with a new product whose typed „Inhalt“ is no amount above 0: event id → text (Q3); empty text is fine. */
export function fillProblems(
  lines: readonly BasketLine[],
  texts: Readonly<Record<string, string>>,
): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const line of lines) {
    const typed = texts[line.eventId]?.trim() ?? '';
    if (line.newProduct !== undefined && typed !== '' && line.newProduct.pack === undefined) {
      problems[line.eventId] = de.findings.amount;
    }
  }
  return problems;
}

/** A line with a new product takes what Open Food Facts found; nothing is stored before sending (V13). */
export function withLookup(line: BasketLine, pick: LookupPick): BasketLine {
  if (line.newProduct === undefined) return line;
  const newProduct = {
    ...line.newProduct,
    ...(pick.name === undefined ? {} : { name: pick.name }),
    ...(pick.pack === undefined ? {} : { pack: pick.pack }),
  };
  return {
    ...line,
    ...(pick.name === undefined ? {} : { name: pick.name.slice(0, 200) }),
    ...(pick.foodId === undefined ? {} : { foodId: pick.foodId }),
    newProduct,
  };
}

/** Sets or removes the food of a line (V14). */
export function withFood(line: BasketLine, foodId: string | null): BasketLine {
  if (foodId !== null) return { ...line, foodId };
  const rest = { ...line };
  delete rest.foodId;
  return rest;
}

/** An empty date removes „Haltbar bis“. */
export function withBestBefore(line: BasketLine, date: string): BasketLine {
  if (date !== '') return { ...line, bestBefore: date };
  const rest = { ...line };
  delete rest.bestBefore;
  return rest;
}

/** The food of a line: its own, else that of its product. */
export function lineFoodId(line: BasketLine, products: readonly Product[]): string | undefined {
  return line.foodId ?? products.find((product) => product.id === line.productId)?.foodId;
}

/** Lines of household articles lose a typed „Haltbar bis“; they have none (D2). */
export function withoutHouseholdDates(
  lines: readonly BasketLine[],
  products: readonly Product[],
  foods: readonly Pick<Food, 'id' | 'household'>[],
): BasketLine[] {
  return lines.map((line) =>
    showsBestBefore(lineFoodId(line, products), foods) ? line : withBestBefore(line, ''),
  );
}

/** „500 g“ for a product with a pack, else empty. */
export function packTextOf(product: Product | undefined): string {
  if (product?.pack === undefined) return '';
  return amountText({ amount: product.pack.amount, unit: product.pack.unit, name: '-' });
}

/** „Korb vom 23.11., ungesendet (3)“ */
export function unsentText(waiting: WaitingBasket): string {
  return fill(de.basket.unsent, {
    datum: shortDate(waiting.basket.confirmedAt),
    n: waiting.basket.lines.length,
  });
}

/** What sending said, as one text: booked items, merged products, taken codes, refused baskets; empty when nothing happened. */
export function sendText(result: BasketSendResult, sentText: string = de.basket.sent): string {
  const parts: string[] = [];
  if (result.sent > 0) parts.push(fill(sentText, { n: result.booked }));
  for (const name of result.merged) parts.push(fill(de.basket.merged, { name }));
  if (result.codeTaken > 0) parts.push(de.basket.codeTaken);
  if (result.rejected > 0) parts.push(de.basket.rejected);
  return parts.join(' ');
}
