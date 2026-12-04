// Tests the basket format with fixed data: at least one line, no unknown fields, the body built from lines (ADR-028).
import { describe, expect, it } from 'vitest';
import { basketFor, basketSchema, type BasketLine } from './basket.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-11-21T09:00:00.000Z';
const line = (n: number): BasketLine => ({ eventId: id(n), name: 'Zeile', at: AT });

describe('basketSchema', () => {
  it('needs at least one line and rejects unknown fields', () => {
    const basket = { basketId: id(5), origin: 'stock-in', confirmedAt: AT };
    expect(basketSchema.safeParse({ ...basket, lines: [] }).success).toBe(false);
    expect(basketSchema.safeParse({ ...basket, lines: [line(1)] }).success).toBe(true);
    expect(basketSchema.safeParse({ ...basket, lines: [line(1)], extra: 1 }).success).toBe(false);
  });

  it('takes at most 200 lines', () => {
    const lines = Array.from({ length: 201 }, (_, i) => line(i + 1));
    const basket = { basketId: id(999), origin: 'basket', confirmedAt: AT };
    expect(basketSchema.safeParse({ ...basket, lines }).success).toBe(false);
    expect(basketSchema.safeParse({ ...basket, lines: lines.slice(0, 200) }).success).toBe(true);
  });
});

describe('basketFor', () => {
  it('builds a valid body from lines, origin, id and time', () => {
    const basket = basketFor([line(1), line(2)], 'basket', id(9), AT);
    expect(basket).toEqual({
      basketId: id(9),
      origin: 'basket',
      lines: [line(1), line(2)],
      confirmedAt: AT,
    });
    expect(basketSchema.safeParse(basket).success).toBe(true);
  });
});
