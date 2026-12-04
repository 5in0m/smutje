// The DGE group of a food: own choice, else the catalog's exception, else derived from aisle and diet (P30, ADR-051).
import type { Food, FoodGroup } from '../model/schema.ts';
import { FOOD_GROUP_DEFAULTS } from './group-defaults.ts';

type Aisle = Food['aisle'];

/** Aisles whose group does not depend on the diet. */
const BY_AISLE: Readonly<Partial<Record<Aisle, FoodGroup>>> = {
  gemuese: 'gemuese',
  obst: 'obst',
  kraeuter: 'wuerzen',
  gewuerze: 'wuerzen',
  'oele-saucen': 'wuerzen',
  fleisch: 'fleisch',
  fisch: 'fisch',
  eier: 'eier',
  backwaren: 'getreide',
  trockenware: 'getreide',
  suesses: 'suesses',
  snacks: 'suesses',
  getraenke: 'getraenke',
  backzutaten: 'sonstiges',
  drogerie: 'sonstiges',
  haushalt: 'sonstiges',
  garten: 'sonstiges',
  sonstiges: 'sonstiges',
};

const COOLED: Readonly<Record<Food['diet'], FoodGroup>> = {
  meat: 'wurst',
  fish: 'fisch',
  vegetarian: 'milch',
  vegan: 'sonstiges',
};

/** The DGE group of a food: its own `group`, else the default of the catalog, else derived from aisle and diet (P30). */
export function foodGroupOf(
  food: Pick<Food, 'id' | 'aisle' | 'diet' | 'group' | 'household'>,
): FoodGroup {
  if (food.group !== undefined) return food.group;
  if (food.household === true) return 'sonstiges';
  if (Object.hasOwn(FOOD_GROUP_DEFAULTS, food.id)) {
    const preset = FOOD_GROUP_DEFAULTS[food.id];
    if (preset !== undefined) return preset;
  }
  const byAisle = BY_AISLE[food.aisle];
  if (byAisle !== undefined) return byAisle;
  if (food.aisle === 'kuehlregal') return COOLED[food.diet];
  // tiefkuehl, konserven, international
  if (food.diet === 'meat') return 'fleisch';
  if (food.diet === 'fish') return 'fisch';
  return 'sonstiges';
}
