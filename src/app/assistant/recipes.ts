// Narrow views of recipes for an external AI: search with a short list, one recipe in the exchange format without review hints (ADR-036).
import { recipeFoods } from '../../domain/foods/household.ts';
import { seasonalIngredients } from '../../domain/foods/season.ts';
import { SEARCH_DEFAULT_LIMIT, type SearchRecipesInput } from '../../domain/assistant/tools.ts';
import { toExchange } from '../../domain/model/exchange.ts';
import { toRecipeSummary } from '../../domain/model/recipe-summary.ts';
import type { Food, Recipe, RecipeExchange } from '../../domain/model/schema.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { listFoods } from '../foods.ts';
import { getRecipe, readAllRecipes } from '../recipes.ts';

export interface AssistantRecipeHit {
  id: string;
  title: string;
  tags: string[];
  minutes: number | null;
  status: 'review' | 'approved';
  inSeason: boolean;
}

export interface AssistantRecipeSearch {
  recipes: AssistantRecipeHit[];
  total: number;
}

export type AssistantRecipe = RecipeExchange['recipes'][number];

const lower = (text: string): string => text.toLocaleLowerCase('de');

function matches(recipe: Recipe, input: SearchRecipesInput, foods: readonly Food[]): boolean {
  if (input.query !== undefined) {
    const query = lower(input.query);
    const found =
      lower(recipe.title).includes(query) || recipe.tags.some((tag) => lower(tag).includes(query));
    if (!found) return false;
  }
  if (input.tag !== undefined) {
    const tag = lower(input.tag);
    if (!recipe.tags.some((own) => lower(own) === tag)) return false;
  }
  if (input.foodId !== undefined) {
    const foodId = input.foodId;
    if (!recipe.ingredients.some((ingredient) => ingredient.foodId === foodId)) return false;
  }
  if (input.inSeasonOn !== undefined) {
    if (seasonalIngredients(recipe, foods, input.inSeasonOn).length === 0) return false;
  }
  return true;
}

/** Recipes that match every given filter, sorted by title (German), then id; `inSeason` on `today`. */
export function searchRecipesForAssistant(
  store: DocumentStore,
  input: SearchRecipesInput,
  today: string,
): AssistantRecipeSearch {
  const foods = recipeFoods(listFoods(store).foods.map((entry) => entry.food));
  const found = readAllRecipes(store)
    .recipes.map(({ recipe }) => recipe)
    .filter((recipe) => matches(recipe, input, foods))
    .sort(
      (a, b) => a.title.localeCompare(b.title, 'de') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  const recipes = found.slice(0, input.limit ?? SEARCH_DEFAULT_LIMIT).map((recipe) => ({
    id: recipe.id,
    title: recipe.title,
    tags: recipe.tags,
    minutes: toRecipeSummary(recipe, 0).totalMinutes ?? null,
    status: recipe.status,
    inSeason: seasonalIngredients(recipe, foods, today).length > 0,
  }));
  return { recipes, total: found.length };
}

/** One recipe in the exchange format; review hints stay in Smutje. */
export function getRecipeForAssistant(
  store: DocumentStore,
  id: string,
): AssistantRecipe | 'not-found' {
  const found = getRecipe(store, id);
  if (found === undefined) return 'not-found';
  return toExchange([{ ...found.recipe, reviewNotes: [] }]).recipes[0] ?? 'not-found';
}
