// Search, filters and texts of the page "Lebensmittel": list, month summary, spellings, default (ADR-022, ADR-031).
import { HOUSEHOLD_AISLES, isHousehold } from '../domain/foods/household.ts';
import { monthsText } from '../domain/foods/months.ts';
import { normalizeName } from '../domain/foods/normalize.ts';
import { inSeason, isAvailable } from '../domain/foods/season.ts';
import { AISLES, type Aisle, type Food, type FoodGroup } from '../domain/model/schema.ts';
import { de, fill } from './i18n/de.ts';
import { findingText, type Finding } from './recipe-form.ts';

export const MAX_SYNONYMS = 30;

/** Aisles of the page "Lebensmittel": without drugstore, household and garden; "Sonstiges" stays (U12). */
export const FOOD_AISLES: readonly Aisle[] = AISLES.filter(
  (aisle) => aisle === 'sonstiges' || !(HOUSEHOLD_AISLES as readonly string[]).includes(aisle),
);

export interface FoodFilter {
  query: string;
  /** `''`: all aisles. */
  aisle: Aisle | '';
  season: boolean;
  unavailable: boolean;
}

/** Household articles have their own page and are left out; name, spellings and learned spellings contain the query after `normalizeName`; filters refer to `date` (today on the device). Sorted by name. */
export function filterFoods(foods: readonly Food[], filter: FoodFilter, date: string): Food[] {
  const wanted = normalizeName(filter.query);
  return foods
    .filter((food) => {
      if (isHousehold(food)) return false;
      if (filter.aisle !== '' && food.aisle !== filter.aisle) return false;
      if (filter.season && !inSeason(food, date)) return false;
      if (filter.unavailable && isAvailable(food, date)) return false;
      if (wanted === '') return true;
      const texts = [food.name, ...food.synonyms, ...(food.learned ?? [])].map(normalizeName);
      return texts.some((text) => text.includes(wanted));
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1));
}

/** "Gemüse · vegan" */
export function foodLine(food: Pick<Food, 'aisle' | 'diet'>): string {
  return `${de.aisles[food.aisle]} · ${de.diets[food.diet]}`;
}

/** "Mai bis Juli", "ganzjährig" or "keine". */
export function monthsLabel(months: readonly number[]): string {
  const text = monthsText(months, de.months.short);
  if (text === 'all') return de.foods.allYear;
  if (text === 'none') return de.foods.noMonths;
  return text;
}

/** Adds a spelling at the end; a spelling equal to the name or another one after `normalizeName` is refused. */
export function addSynonym(
  name: string,
  synonyms: readonly string[],
  input: string,
): string[] | 'empty' | 'duplicate' | 'too-many' {
  const text = input.trim();
  if (normalizeName(text) === '') return 'empty';
  if (synonyms.length >= MAX_SYNONYMS) return 'too-many';
  const known = [name, ...synonyms].map(normalizeName);
  if (known.includes(normalizeName(text))) return 'duplicate';
  return [...synonyms, text];
}

/** The household's food has the values of the default; learned spellings do not count (ADR-031). */
export function sameAsDefault(food: Food, preset: Food): boolean {
  const same = (a: readonly unknown[], b: readonly unknown[]): boolean =>
    a.length === b.length && a.every((value, i) => value === b[i]);
  return (
    food.name === preset.name &&
    food.aisle === preset.aisle &&
    food.diet === preset.diet &&
    food.group === preset.group &&
    same(food.synonyms, preset.synonyms) &&
    same(food.available, preset.available) &&
    same(food.season, preset.season)
  );
}

/** The food with `group` only for a real choice; `''` ("Automatisch") leaves the field out (P30). */
export function withGroup(food: Food, group: FoodGroup | ''): Food {
  const next: Food = { ...food };
  delete next.group;
  return group === '' ? next : { ...next, group };
}

export type FoodField = 'name' | 'synonyms' | 'months' | 'general';

function foodFindingText(finding: Finding): string {
  if (finding.code === 'season-not-available') return de.foods.seasonNotAvailable;
  if (finding.code === 'name-taken') return de.foods.nameTaken;
  if (finding.code === 'in-use') return fill(de.foods.inUse, finding.params ?? {});
  return findingText(finding);
}

/** Texts per field of the food editor; `season-not-available` gets its own sentence. */
export function foodFindings(findings: readonly Finding[]): Partial<Record<FoodField, string>> {
  const result: Partial<Record<FoodField, string>> = {};
  for (const finding of findings) {
    const first = finding.path.split('.')[0] ?? '';
    const field: FoodField =
      first === 'name' || first === 'synonyms'
        ? first
        : finding.code === 'name-taken'
          ? 'name'
          : first === 'season' || first === 'available'
            ? 'months'
            : 'general';
    const text = foodFindingText(finding);
    const before = result[field];
    if (before === undefined) result[field] = text;
    else if (!before.includes(text)) result[field] = `${before} ${text}`;
  }
  return result;
}
