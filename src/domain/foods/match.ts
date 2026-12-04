// Maps free ingredient text to a catalog food: learned spellings, exact keys, plural forms, dropped words, compound endings (ADR-009, ADR-031).
import type { Food } from '../model/schema.ts';
import { normalizeName } from './normalize.ts';

export interface FoodIndex {
  readonly byKey: ReadonlyMap<string, string>;
  readonly compoundKeys: readonly string[];
  /** Whole normalized texts the household corrected (ADR-031). */
  readonly byLearned: ReadonlyMap<string, string>;
}

/** Keys are the normalized name and every synonym; one key for two different foods is a catalog error. */
export function buildFoodIndex(foods: readonly Food[]): FoodIndex {
  const byKey = new Map<string, string>();
  const byLearned = new Map<string, string>();
  for (const food of foods) {
    for (const key of [food.name, ...food.synonyms].map(normalizeName)) {
      const owner = byKey.get(key);
      if (owner !== undefined && owner !== food.id) {
        throw new Error(`duplicate food key "${key}" for "${owner}" and "${food.id}"`);
      }
      byKey.set(key, food.id);
    }
    // A learned text of two foods is no error: the smaller id wins.
    for (const key of (food.learned ?? []).map(normalizeName)) {
      const owner = byLearned.get(key);
      if (key !== '' && (owner === undefined || food.id < owner)) byLearned.set(key, food.id);
    }
  }
  const compoundKeys = [...byKey.keys()]
    .filter((key) => !key.includes(' ') && key.length >= 4)
    .sort((a, b) => b.length - a.length || a.localeCompare(b));
  return { byKey, compoundKeys, byLearned };
}

/** The phrase itself, then simple singular forms (`-en`, `-n`, `-s`, `-e` dropped). */
function candidates(phrase: string): string[] {
  const list = [phrase];
  if (phrase.endsWith('en')) list.push(phrase.slice(0, -2));
  if (/[nse]$/.test(phrase)) list.push(phrase.slice(0, -1));
  return list;
}

function phrases(words: readonly string[]): string[] {
  const list = [words.join(' ')];
  for (let i = 1; i < words.length; i += 1) list.push(words.slice(i).join(' '));
  for (let i = 1; i < words.length; i += 1) list.push(words.slice(0, words.length - i).join(' '));
  return list;
}

export function matchFood(text: string, index: FoodIndex): string | undefined {
  const normalized = normalizeName(text);
  if (normalized === '') return undefined;
  const words = normalized.split(' ');
  for (const phrase of phrases(words)) {
    for (const candidate of candidates(phrase)) {
      const id = index.byKey.get(candidate);
      if (id !== undefined) return id;
    }
  }
  const edges = [words[words.length - 1], words[0]];
  for (const word of edges) {
    if (word === undefined) continue;
    for (const candidate of candidates(word)) {
      const key = index.compoundKeys.find((k) => candidate.endsWith(k));
      if (key !== undefined) return index.byKey.get(key);
    }
  }
  return undefined;
}

/**
 * Learned spellings first (whole text only), then the rules of `matchFood` (ADR-031).
 * A text in `ignored` (normalized, "Ohne Lebensmittel") matches nothing.
 */
export function matchFoodWithSource(
  text: string,
  index: FoodIndex,
  ignored?: ReadonlySet<string>,
): { foodId: string; via: 'learned' | 'rule' } | undefined {
  if (ignored?.has(normalizeName(text)) === true) return undefined;
  const learned = index.byLearned.get(normalizeName(text));
  if (learned !== undefined) return { foodId: learned, via: 'learned' };
  const rule = matchFood(text, index);
  return rule === undefined ? undefined : { foodId: rule, via: 'rule' };
}
