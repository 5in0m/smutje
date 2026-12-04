// The snapshots of recipes (with settings and foods), of the pantry, of the plan and of the shopping list for a device; `seq` fits the data exactly (ADR-013, ADR-017, ADR-022).
import type { PantrySnapshot } from '../domain/contract/pantry.ts';
import type { PlanSnapshot } from '../domain/contract/plan.ts';
import type { ShoppingPerson, ShoppingSnapshot } from '../domain/contract/shopping.ts';
import { SNAPSHOT_FORMAT, type RecipeSnapshot } from '../domain/contract/sync.ts';
import { frequentItems } from '../domain/model/stats.ts';
import { addDays } from '../domain/model/week.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listPlanFrom } from './plan.ts';
import { listFeedEvents } from './occasion-feed.ts';
import { listBirthdays, listOccasions } from './occasions.ts';
import { listTrips } from './trips.ts';
import { listProducts } from './products.ts';
import { listPurchases } from './purchases.ts';
import { readAllRecipes } from './recipes.ts';
import { recentBasketCodes } from './stock-in.ts';
import { getSettings } from './settings.ts';
import { getCurrentList, listEvents, planChangeCount } from './shopping.ts';
import { listStores } from './stores.ts';

/** The store is synchronous, so no write can come between the sequence number and the data. */
export function recipeSnapshot(store: DocumentStore): RecipeSnapshot {
  const seq = store.lastSeq();
  const { recipes, invalid } = readAllRecipes(store);
  recipes.sort(
    (a, b) =>
      a.recipe.title.localeCompare(b.recipe.title, 'de') ||
      (a.recipe.id < b.recipe.id ? -1 : a.recipe.id > b.recipe.id ? 1 : 0),
  );
  return {
    format: SNAPSHOT_FORMAT,
    seq,
    settings: getSettings(store),
    recipes,
    invalid,
    foods: listFoods(store).foods.map((entry) => entry.food),
  };
}

/** Items by name and id, not by expiry: the interface sorts with today's date (ADR-011); products travel along (ADR-012), and the codes of recent baskets (ADR-028). */
export function pantrySnapshot(store: DocumentStore, today: string): PantrySnapshot {
  const seq = store.lastSeq();
  return {
    format: SNAPSHOT_FORMAT,
    seq,
    settings: getSettings(store),
    ...listPantry(store),
    products: listProducts(store).products,
    basketCodes: recentBasketCodes(store, today),
  };
}

/** Days before today that a device still keeps of the plan. */
export const PLAN_PAST_DAYS = 14;

/** All entries from `today − 14 days`, all shopping trips (T1), own occasions and birthdays (T3), events of the subscribed calendar (T5); `today` comes from the server (ADR-017). */
export function planSnapshot(store: DocumentStore, today: string): PlanSnapshot {
  const seq = store.lastSeq();
  return {
    format: SNAPSHOT_FORMAT,
    seq,
    settings: getSettings(store),
    ...listPlanFrom(store, addDays(today, -PLAN_PAST_DAYS)),
    trips: listTrips(store).trips,
    occasions: listOccasions(store).occasions,
    birthdays: listBirthdays(store),
    feedEvents: listFeedEvents(store),
  };
}

/**
 * The current list with all its events and the stores; `people` names the accounts (the server builds
 * it from the accounts); `frequent` from the purchases of the 365 days up to `today` (E6).
 */
export function shoppingSnapshot(
  store: DocumentStore,
  people: readonly ShoppingPerson[],
  today: string,
): ShoppingSnapshot {
  const seq = store.lastSeq();
  const list = getCurrentList(store) ?? null;
  const { purchases } = listPurchases(
    store,
    { from: addDays(today, -364), to: today },
    Number.MAX_SAFE_INTEGER,
  );
  return {
    format: SNAPSHOT_FORMAT,
    seq,
    settings: getSettings(store),
    list,
    events: list === null ? [] : listEvents(store, list.list.id).map((entry) => entry.event),
    people: [...people],
    stores: listStores(store).stores.map((entry) => entry.store),
    frequent: frequentItems(purchases, today),
    planChanges: planChangeCount(store),
  };
}
