// Tests the seeded random generator: fixed seed, fixed sequence.
import { describe, expect, it } from 'vitest';
import { createRandom, pick, randomInt } from './random.ts';

describe('createRandom', () => {
  it('gives the same sequence for the same seed', () => {
    const random = createRandom(42);
    expect(random()).toBe(0.6011037519201636);
    expect(random()).toBe(0.44829055899754167);
    expect(random()).toBe(0.8524657934904099);
  });

  it('differs for another seed', () => {
    expect(createRandom(43)()).not.toBe(createRandom(42)());
  });
});

describe('randomInt', () => {
  it('stays within the bounds and reaches both', () => {
    const random = createRandom(1);
    const seen = new Set<number>();
    for (let i = 0; i < 10_000; i++) {
      const value = randomInt(random, 3, 7);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThanOrEqual(7);
      seen.add(value);
    }
    expect(seen.has(3)).toBe(true);
    expect(seen.has(7)).toBe(true);
  });
});

describe('pick', () => {
  it('picks an element of the list', () => {
    expect(['a', 'b', 'c']).toContain(pick(createRandom(5), ['a', 'b', 'c']));
  });

  it('throws on an empty list', () => {
    expect(() => pick(createRandom(5), [])).toThrow(RangeError);
  });
});
