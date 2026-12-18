// Tests unit families, conversion and the count unit of pack units (ADR-008, ADR-048).
import { describe, expect, it } from 'vitest';
import { PACK_UNITS, UNIT_CODES, convert, countUnitOf, toBase, unitFamily } from './units.ts';

describe('K10 units', () => {
  it('counts zweig as a count unit that does not convert alone', () => {
    expect(unitFamily('zweig')).toBe('count');
    expect(convert(1, 'zweig', 'bund')).toBeUndefined();
  });
});

describe('convert', () => {
  it('converts within mass and volume', () => {
    expect(convert(1.5, 'kg', 'g')).toBe(1500);
    expect(convert(2, 'el', 'ml')).toBe(30);
    expect(convert(3, 'tl', 'el')).toBe(1);
    expect(convert(1, 'l', 'tl')).toBe(200);
  });

  it('refuses to convert between families', () => {
    expect(convert(1, 'g', 'ml')).toBeUndefined();
  });

  it('keeps count units only within the same unit', () => {
    expect(convert(2, 'dose', 'dose')).toBe(2);
    expect(convert(1, 'dose', 'packung')).toBeUndefined();
  });
});

describe('toBase', () => {
  it('gives grams, millilitres and unchanged counts', () => {
    expect(toBase(2, 'kg')).toBe(2000);
    expect(toBase(1, 'el')).toBe(15);
    expect(toBase(3, 'stueck')).toBe(3);
  });
});

describe('unitFamily', () => {
  it('sorts all 20 codes into 2 mass, 4 volume and 14 count units', () => {
    expect(UNIT_CODES).toHaveLength(20);
    const families = UNIT_CODES.map(unitFamily);
    expect(families.filter((f) => f === 'mass')).toHaveLength(2);
    expect(families.filter((f) => f === 'volume')).toHaveLength(4);
    expect(families.filter((f) => f === 'count')).toHaveLength(14);
  });
});

describe('countUnitOf', () => {
  it('keeps pack units that are unit codes and counts the others in packung', () => {
    expect(countUnitOf('flasche')).toBe('flasche');
    expect(countUnitOf('tuete')).toBe('packung');
    expect(countUnitOf('stueck')).toBe('stueck');
    expect(countUnitOf('glas')).toBe('packung');
    expect(countUnitOf('dose')).toBe('dose');
  });

  it('gives a unit code for every pack unit', () => {
    for (const unit of PACK_UNITS) expect(UNIT_CODES).toContain(countUnitOf(unit));
  });
});
