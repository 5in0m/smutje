// Groups and search of the page "Haushaltsartikel": household foods by aisle in the order of AISLES, by name (P29, D2, ADR-049).
import { normalizeName } from '../domain/foods/normalize.ts';
import { HOUSEHOLD_AISLES, isHousehold } from '../domain/foods/household.ts';
import { AISLES, type Aisle, type Food } from '../domain/model/schema.ts';

export interface HouseholdGroup {
  aisle: Aisle;
  foods: Food[];
}

export type HouseholdAisle = (typeof HOUSEHOLD_AISLES)[number];

export interface HouseholdFilter {
  query: string;
  /** `''`: all aisles. */
  aisle: HouseholdAisle | '';
  /** `in`: only articles with at least one pantry entry; `out`: only without. */
  stock: 'all' | 'in' | 'out';
}

/** Only household articles; name, spellings and learned spellings contain the query after `normalizeName`. `stocked` holds the food ids of the pantry entries. */
export function groupHousehold(
  foods: readonly Food[],
  filter: HouseholdFilter,
  stocked: ReadonlySet<string>,
): HouseholdGroup[] {
  const wanted = normalizeName(filter.query);
  const shown = foods.filter((food) => {
    if (!isHousehold(food)) return false;
    if (filter.aisle !== '' && food.aisle !== filter.aisle) return false;
    if (filter.stock === 'in' && !stocked.has(food.id)) return false;
    if (filter.stock === 'out' && stocked.has(food.id)) return false;
    if (wanted === '') return true;
    const texts = [food.name, ...food.synonyms, ...(food.learned ?? [])].map(normalizeName);
    return texts.some((text) => text.includes(wanted));
  });
  return AISLES.map((aisle) => ({
    aisle,
    foods: shown
      .filter((food) => food.aisle === aisle)
      .sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1)),
  })).filter((group) => group.foods.length > 0);
}
