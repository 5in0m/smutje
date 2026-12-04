// The tools of the MCP access: name, right, area and input; which ones a key sees (ADR-036).
import { z } from 'zod';
import { templateAllows, type ApiScope } from '../auth/api-keys.ts';
import { idSchema, localDateSchema, slugSchema } from '../model/schema.ts';
import { proposePlanInput } from './proposal-input.ts';

export type AssistantArea = 'pantry' | 'plan' | 'shopping' | 'diet';
export const ALL_AREAS_ON: Readonly<Record<AssistantArea, boolean>> = {
  pantry: true,
  plan: true,
  shopping: true,
  diet: true,
};

export interface ToolSpec {
  name: string;
  scope: ApiScope;
  area?: AssistantArea;
  input: z.ZodType;
  readOnly: boolean;
}

export const SEARCH_DEFAULT_LIMIT = 20;

export const searchRecipesInput = z.strictObject({
  /** Title and tags, case does not matter. */
  query: z.string().min(1).max(100).optional(),
  tag: z.string().min(1).max(40).optional(),
  /** Recipes with this food. */
  foodId: slugSchema.optional(),
  /** Only recipes with at least one ingredient in season on that day. */
  inSeasonOn: localDateSchema.optional(),
  limit: z.int().min(1).max(50).optional(),
});
export type SearchRecipesInput = z.infer<typeof searchRecipesInput>;

export const getRecipeInput = z.strictObject({ id: idSchema });

export const LIST_FOODS_DEFAULT_LIMIT = 400;
export const PLAN_DEFAULT_DAYS = 14;
export const PLAN_MAX_DAYS = 42;

export const listFoodsInput = z.strictObject({
  /** Name and spellings, case does not matter. */
  query: z.string().min(1).max(60).optional(),
  inSeasonOn: localDateSchema.optional(),
  availableOn: localDateSchema.optional(),
  limit: z.int().min(1).max(LIST_FOODS_DEFAULT_LIMIT).optional(),
});
export type ListFoodsInput = z.infer<typeof listFoodsInput>;
export const getPantryInput = z.strictObject({});
/** Default today to today + 13; at most 42 days. */
export const getPlanInput = z.strictObject({
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
});
export type GetPlanInput = z.infer<typeof getPlanInput>;
export const getShoppingListInput = z.strictObject({});
/** The recipe is checked in the use case, as one recipe of the exchange format. */
export const addRecipeInput = z.strictObject({ recipe: z.unknown() });
export const getHouseholdInput = z.strictObject({});

/** Later steps append their tools here. */
export const TOOL_SPECS: readonly ToolSpec[] = [
  { name: 'search_recipes', scope: 'recipes:read', input: searchRecipesInput, readOnly: true },
  { name: 'get_recipe', scope: 'recipes:read', input: getRecipeInput, readOnly: true },
  { name: 'propose_plan', scope: 'proposals:write', input: proposePlanInput, readOnly: false },
  { name: 'list_foods', scope: 'foods:read', input: listFoodsInput, readOnly: true },
  {
    name: 'get_household',
    scope: 'plan:read',
    area: 'plan',
    input: getHouseholdInput,
    readOnly: true,
  },
  {
    name: 'get_pantry',
    scope: 'pantry:read',
    area: 'pantry',
    input: getPantryInput,
    readOnly: true,
  },
  { name: 'get_plan', scope: 'plan:read', area: 'plan', input: getPlanInput, readOnly: true },
  {
    name: 'get_shopping_list',
    scope: 'shopping:read',
    area: 'shopping',
    input: getShoppingListInput,
    readOnly: true,
  },
  { name: 'add_recipe', scope: 'recipes:import', input: addRecipeInput, readOnly: false },
];

/** What the template allows (it must connect at all) and the household's areas leave on. */
export function visibleTools(
  template: string,
  areas: Readonly<Record<AssistantArea, boolean>>,
): ToolSpec[] {
  if (!templateAllows(template, 'assistant:connect')) return [];
  return TOOL_SPECS.filter(
    (tool) => templateAllows(template, tool.scope) && (tool.area === undefined || areas[tool.area]),
  );
}
