// Which greeting „Heute“ shows: a random one that is never the same twice in a row (step Q1).
import { randomInt } from '../domain/random.ts';

/** Index in `0 … count-1`, different from `previous` as long as there is more than one. */
export function pickGreeting(random: () => number, count: number, previous?: number): number {
  if (count < 1) throw new RangeError('Need at least one greeting');
  if (count === 1) return 0;
  if (previous === undefined || previous < 0 || previous >= count) {
    return randomInt(random, 0, count - 1);
  }
  const index = randomInt(random, 0, count - 2);
  return index >= previous ? index + 1 : index;
}
