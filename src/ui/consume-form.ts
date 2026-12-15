// „Verbraucht“ / „Weggeworfen“ sheet: which choices an item offers, the amount typed, the text of a refusal (ARCHITECTURE.md §8, ADR-011).
import { z } from 'zod';
import type { consumeChoiceSchema } from '../domain/contract/consume.ts';
import { parseDecimal } from '../domain/model/decimal.ts';
import { packUnitOf, stockView } from '../domain/model/package.ts';
import type { PantryItem, Product } from '../domain/model/schema.ts';
import { unitFamily, type UnitCode } from '../domain/model/units.ts';
import { de, fill } from './i18n/de.ts';
import { packUnitText } from './product-form.ts';

export type ConsumeChoiceBody = z.infer<typeof consumeChoiceSchema>;

const MASS: UnitCode[] = ['g', 'kg'];
const VOLUME: UnitCode[] = ['ml', 'l'];

/** What the sheet offers: no quantity only „Alles“; portions only the fractions; an amount both. */
export function consumeOffer(item: PantryItem): { fractions: boolean; amount: boolean } {
  if (item.leftover !== undefined) return { fractions: true, amount: false };
  const counted = item.amount !== undefined;
  return { fractions: counted, amount: counted && item.unit !== undefined };
}

/** The units the amount left can be typed in: the item's own, and its partner of the family (g/kg, ml/l). */
export function unitChoices(unit: UnitCode | undefined): UnitCode[] {
  if (unit === undefined) return [];
  const family = unitFamily(unit);
  const partners = family === 'mass' ? MASS : family === 'volume' ? VOLUME : [];
  const rest = partners.filter((other) => other !== unit);
  return [unit, ...rest];
}

/** The amount left as typed ("0,3" or "0.3"); `undefined` unless it is a number above 0 up to 100 000. */
export function leftChoice(text: string, unit: UnitCode): ConsumeChoiceBody | undefined {
  const value = parseDecimal(text);
  if (value === undefined || value <= 0 || value > 100_000) return undefined;
  return { kind: 'left', amount: value, unit };
}

const refusalSchema = z.object({ findings: z.array(z.object({ code: z.string() })) });

/** The sentence for the error body of a 422: too much has its own text, all else the general one. */
export function consumeProblem(body: unknown): string {
  const refusal = refusalSchema.safeParse(body);
  return refusal.success && refusal.data.findings.some((finding) => finding.code === 'too-much')
    ? de.consume.tooMuch
    : de.findings.amount;
}

/** „1 Flasche“ for an item that reads in packs with at least one whole pack; `fillOpen`: the fractions then count for the open pack. */
export function packOffer(
  item: PantryItem,
  product: Product | undefined,
): { label: string; fillOpen: boolean } | undefined {
  const view = stockView(item, product);
  if (view === undefined || product === undefined || view.packs < 1) return undefined;
  return {
    label: fill(de.consume.onePack, { einheit: packUnitText(packUnitOf(product), 1) }),
    fillOpen: view.kind === 'fill',
  };
}
