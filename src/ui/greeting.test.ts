// Tests for the greeting choice on „Heute“ (step Q1).
import { expect, it } from 'vitest';
import { createRandom } from '../domain/random.ts';
import { pickGreeting } from './greeting.ts';

it('stays in range and never repeats the previous one', () => {
  const random = createRandom(1);
  let previous: number | undefined;
  for (let i = 0; i < 200; i += 1) {
    const index = pickGreeting(random, 34, previous);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(34);
    expect(index).not.toBe(previous);
    previous = index;
  }
});

it('returns 0 for a single greeting and throws for none', () => {
  expect(pickGreeting(createRandom(1), 1, 0)).toBe(0);
  expect(() => pickGreeting(createRandom(1), 0)).toThrow(RangeError);
});

it('gives the same sequence for the same seed', () => {
  const run = () => {
    const random = createRandom(7);
    const out: number[] = [];
    let previous: number | undefined;
    for (let i = 0; i < 20; i += 1) {
      previous = pickGreeting(random, 34, previous);
      out.push(previous);
    }
    return out;
  };
  expect(run()).toEqual(run());
});
