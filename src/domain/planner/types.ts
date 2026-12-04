// Shared types of the planner: a place in the plan, reasons with points, blocks, what scoring needs (P9, ADR-018).
import type { NearOccasion } from '../calendar/occasions.ts';
import type {
  Food,
  PantryItem,
  Person,
  Product,
  Rating,
  Recipe,
  Settings,
} from '../model/schema.ts';

export type PlanMode = 'manual' | 'auto';

/** A day with a meal, who eats and for how many persons the amounts are. */
export interface Slot {
  date: string;
  mealId: string;
  personIds: readonly string[];
  persons: number;
}

export interface Reason {
  code: ReasonCode;
  points: number;
  params: Record<string, string | number>;
}

export type BlockCode =
  'intolerance' | 'diet' | 'veto' | 'unavailable' | 'too-long' | 'fixed-basis';
export const REASON_CODES = [
  'expiring',
  'pantry',
  'season',
  'favorite',
  'stars',
  'dislike',
  'too-soon',
  'leftover',
  'occasion',
  'unknown-time',
  'review',
  'replacement',
  'moved',
  'dropped',
  'too-much-meat',
  'too-much-fish',
  'fish-missing',
  'legumes-missing',
  'vegetables',
  'wholegrain',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/** `intolerance` and `diet` exclude always; the others only when Smutje plans (P9). */
export const HARD_BLOCKS: readonly BlockCode[] = ['intolerance', 'diet'];

/** What one recipe brings to the health rules (M8, ADR-051). */
export interface RecipeHealth {
  meat: boolean;
  fish: boolean;
  legumes: boolean;
  veg: number;
  main: number;
  wholegrain: string | undefined;
}
/** Dishes with meat, fish and legumes in one week of the plan (M8). */
export interface WeekCount {
  meat: number;
  fish: number;
  legumes: number;
}

export interface ScoreInput {
  recipe: Recipe;
  slot: Slot;
  mode: PlanMode;
  people: readonly Person[]; // only those present
  ratings: readonly Rating[]; // only this recipe, only those present
  pantry: readonly PantryItem[];
  products: readonly Product[]; // fill of a bottle and the like (ADR-048)
  foods: ReadonlyMap<string, Food>;
  lastDates: readonly string[]; // other plan entries with this recipe (date)
  settings: Settings;
  today: string;
  /** Special days near the place, nearest first (T4); missing = none. */
  occasions?: readonly NearOccasion[];
  /** Dishes of the week so far; without it the health rules stay out (M8). */
  week?: WeekCount;
}

export interface Score {
  recipeId: string;
  points: number;
  reasons: Reason[];
  blocks: BlockCode[];
  /** What the hint of a block names (person, food, minutes); only for blocks that have something to name. */
  blockParams: Partial<Record<BlockCode, Record<string, string | number>>>;
}
