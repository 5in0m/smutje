// Allergen groups of a food and whether a person avoids it: own value, else default, else none (P40, ADR-059).
import { SOFT_ALLERGENS, type AllergenCode, type Food, type Person } from '../model/schema.ts';
import { ALLERGEN_DEFAULTS } from './allergen-defaults/index.ts';

type FoodRef = Pick<Food, 'id' | 'allergens' | 'household'>;
type Defaults = Readonly<Record<string, readonly AllergenCode[]>>;

/** The groups a food belongs to: its own `allergens`, else the default, else none; household articles have none. */
export function allergensOf(
  food: FoodRef,
  defaults: Defaults = ALLERGEN_DEFAULTS,
): readonly AllergenCode[] {
  if (food.household === true) return [];
  return food.allergens ?? defaults[food.id] ?? [];
}

/** 'hard' blocks like an intolerance, 'soft' lowers like a dislike; undefined = not avoided (ADR-059). */
export function avoidance(
  person: Pick<Person, 'avoidGroups'>,
  food: FoodRef,
  defaults: Defaults = ALLERGEN_DEFAULTS,
): 'hard' | 'soft' | undefined {
  const groups = person.avoidGroups;
  if (groups === undefined || groups.length === 0) return undefined;
  const own = allergensOf(food, defaults);
  let result: 'hard' | 'soft' | undefined;
  for (const g of groups) {
    if (!own.includes(g.group) || g.except.includes(food.id)) continue;
    if (!SOFT_ALLERGENS.includes(g.group)) return 'hard';
    result = 'soft';
  }
  return result;
}

/** The foods that belong to a group, in the order given. */
export function foodsInGroup(
  group: AllergenCode,
  foods: readonly Food[],
  defaults: Defaults = ALLERGEN_DEFAULTS,
): Food[] {
  return foods.filter((f) => allergensOf(f, defaults).includes(group));
}
