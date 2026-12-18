// The unit an ingredient or a pantry item counts in: its own, else a word in its name, else the food's `bare` or Stück (P57, step K11, ADR-073).
import type { FoodMeasures, Ingredient, PantryItem } from '../model/schema.ts';
import type { UnitCode } from '../model/units.ts';

/** Words in a name that give the unit; longer forms first. Knolle, Kopf, Staude, Schote are the whole piece. */
const WORD_UNITS: readonly (readonly [string, UnitCode])[] = [
  ['zehen', 'zehe'],
  ['zehe', 'zehe'],
  ['knollen', 'stueck'],
  ['knolle', 'stueck'],
  ['köpfe', 'stueck'],
  ['kopf', 'stueck'],
  ['stauden', 'stueck'],
  ['staude', 'stueck'],
  ['schoten', 'stueck'],
  ['schote', 'stueck'],
  ['stück', 'stueck'],
  ['zweige', 'zweig'],
  ['zweig', 'zweig'],
  ['stiele', 'zweig'],
  ['stiel', 'zweig'],
  ['stängel', 'zweig'],
  ['blätter', 'blatt'],
  ['blatt', 'blatt'],
  ['stangen', 'stange'],
  ['stange', 'stange'],
  ['scheiben', 'scheibe'],
  ['scheibe', 'scheibe'],
];
/** A compound ends in the unit word and has at least this many letters before it („Knoblauch|zehen“). */
const MIN_STEM = 3;

/**
 * The unit a word of the name gives: the first word exactly („Knolle Knoblauch“), else the end of a
 * compound („Knoblauchzehen“, „Thymianzweige“); the start of a word never counts („Knollensellerie“).
 */
export function wordUnit(name: string): UnitCode | undefined {
  const words = name
    .toLocaleLowerCase('de')
    .split(/[\s-]+/u)
    .filter((word) => word !== '');
  const first = words[0];
  const exact = WORD_UNITS.find(([word]) => word === first);
  if (exact !== undefined) return exact[1];
  for (const word of words) {
    const hit = WORD_UNITS.find(
      ([unit]) => word.length >= unit.length + MIN_STEM && word.endsWith(unit),
    );
    if (hit !== undefined) return hit[1];
  }
  return undefined;
}

type Counted = Pick<Ingredient, 'amount' | 'unit' | 'name' | 'foodId'>;

/**
 * The unit an amount counts in (ADR-073): its own; without a food as stored; else a word of the name;
 * else with an amount the food's `bare`, or Stück. The stored ingredient never changes.
 */
export function unitOf(counted: Counted, measures: FoodMeasures): UnitCode | undefined {
  if (counted.unit !== undefined) return counted.unit;
  if (counted.foodId === undefined || counted.amount === undefined) return undefined;
  return wordUnit(counted.name) ?? measures.bare ?? 'stueck';
}

/** The same rule for a pantry item. */
export function stockUnitOf(
  item: Pick<PantryItem, 'amount' | 'unit' | 'name' | 'foodId'>,
  measures: FoodMeasures,
): UnitCode | undefined {
  return unitOf(item, measures);
}
