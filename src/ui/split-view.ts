// Which pages of the Zentrale show list and detail side by side on a wide screen (ADR-044, step U4).
import type { Route } from './router.ts';
import type { ViewMode } from './view-mode.ts';

export type SplitList = 'recipes' | 'foods' | 'products' | 'household';

/** From this width list and detail stand side by side; an iPad held across (1024 px) keeps one column. */
export const SPLIT_QUERY = '(min-width: 1100px)';

const LISTS: Readonly<Partial<Record<Route['name'], SplitList>>> = {
  recipes: 'recipes',
  'recipes-review': 'recipes',
  foods: 'foods',
  products: 'products',
  household: 'household',
};

const DETAILS: Readonly<Partial<Record<Route['name'], SplitList>>> = {
  recipe: 'recipes',
  'recipe-edit': 'recipes',
  'recipe-new': 'recipes',
  'recipe-import': 'recipes',
  food: 'foods',
  'food-edit': 'foods',
  'food-new': 'foods',
  product: 'products',
  'product-edit': 'products',
  'product-new': 'products',
  'household-item': 'household',
  'household-edit': 'household',
  'household-new': 'household',
};

/** The list on the left and the page on the right; `undefined` for one column as before. */
export function splitOf(
  route: Route,
  mode: ViewMode,
  wide: boolean,
): { list: SplitList; detail: Route | undefined } | undefined {
  if (mode !== 'zentrale' || !wide) return undefined;
  const list = LISTS[route.name];
  if (list !== undefined) return { list, detail: undefined };
  const owner = DETAILS[route.name];
  return owner === undefined ? undefined : { list: owner, detail: route };
}
