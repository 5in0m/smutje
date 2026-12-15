// The store editor as pure functions: moving an aisle up or down, searching foods to add (ADR-014).
import type { Aisle, Food } from '../domain/model/schema.ts';
import { findingText, type Finding } from './recipe-form.ts';

/** The order with the aisle at `index` moved by `delta` (−1 up, +1 down); at the edge it stays. */
export function moveAisle(order: readonly Aisle[], index: number, delta: -1 | 1): Aisle[] {
  const target = index + delta;
  const next = [...order];
  const moved = next[index];
  const other = next[target];
  if (moved === undefined || other === undefined) return next;
  next[index] = other;
  next[target] = moved;
  return next;
}

const normalize = (text: string): string => text.trim().toLocaleLowerCase('de');

/** Foods not yet chosen whose name or a spelling contains the query, by name (de); at most `limit`, none for an empty query. */
export function foodMatches(
  foods: readonly Food[],
  query: string,
  chosen: readonly string[],
  limit = 20,
): Food[] {
  const wanted = normalize(query);
  if (wanted === '') return [];
  return foods
    .filter(
      (food) =>
        !chosen.includes(food.id) &&
        [food.name, ...food.synonyms].some((name) => normalize(name).includes(wanted)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}

/** The chosen foods by name (de); ids the device does not know stay at the end with their id as name. */
export function chosenFoods(
  foods: readonly Food[],
  chosen: readonly string[],
): { id: string; name: string }[] {
  const byId = new Map(foods.map((food) => [food.id, food.name]));
  const known = chosen
    .filter((id) => byId.has(id))
    .map((id) => ({ id, name: byId.get(id) ?? id }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return [...known, ...chosen.filter((id) => !byId.has(id)).map((id) => ({ id, name: id }))];
}

export type StoreField = 'name' | 'general';

/** Texts per field of the store form: a finding on `name` goes to the name, any other to the general line. */
export function storeFindings(findings: readonly Finding[]): Partial<Record<StoreField, string>> {
  const result: Partial<Record<StoreField, string>> = {};
  for (const finding of findings) {
    const field: StoreField = finding.path.split('.')[0] === 'name' ? 'name' : 'general';
    const text = findingText(finding);
    const before = result[field];
    if (before === undefined) result[field] = text;
    else if (!before.includes(text)) result[field] = `${before} ${text}`;
  }
  return result;
}
