// Orders scored recipes for a place: hard blocks out, soft blocks out (auto) or last (manual), points, ties by seed, then id (P9, ADR-018).
import { createRandom } from '../random.ts';
import { HARD_BLOCKS, type PlanMode, type Score } from './types.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** FNV-1a over the UTF-8 bytes of `${date}/${mealId}`, as an unsigned 32-bit number. */
export function seedOf(date: string, mealId: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(`${date}/${mealId}`)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Position of each id in a shuffle of the sorted ids (Fisher–Yates with `createRandom(seed)`). */
function shuffledPositions(ids: readonly string[], seed: number): Map<string, number> {
  const order = [...new Set(ids)].sort(compareText);
  const random = createRandom(seed);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j] as string, order[i] as string];
  }
  return new Map(order.map((id, index) => [id, index]));
}

export function rankRecipes(scores: readonly Score[], mode: PlanMode, seed: number): Score[] {
  const kept = scores.filter(
    (score) =>
      !score.blocks.some((code) => HARD_BLOCKS.includes(code)) &&
      (mode === 'manual' || score.blocks.length === 0),
  );
  const position = shuffledPositions(
    kept.map((score) => score.recipeId),
    seed,
  );
  const blocked = (score: Score): number => (score.blocks.length > 0 ? 1 : 0);
  return kept.sort(
    (a, b) =>
      blocked(a) - blocked(b) ||
      b.points - a.points ||
      (position.get(a.recipeId) ?? 0) - (position.get(b.recipeId) ?? 0) ||
      compareText(a.recipeId, b.recipeId),
  );
}
