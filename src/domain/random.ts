// Seeded random numbers: the domain never calls Math.random (CLAUDE.md, architecture rules).

/** mulberry32: a small deterministic generator; the same seed gives the same sequence. */
export function createRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whole number between `min` and `max`, both included. */
export function randomInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

export function pick<T>(random: () => number, list: readonly T[]): T {
  if (list.length === 0) throw new RangeError('Cannot pick from an empty list');
  return list[Math.floor(random() * list.length)] as T;
}
