// Suggests aisle, diet and months of a new food by its name, and measures, groups and nutrients by name and aisle; only these go to the AI, nothing is stored (ADR-029, ADR-031, F16, M17).
import {
  describeFoodExtrasTask,
  toExtrasSuggestion,
  type FoodExtrasSuggestion,
} from '../domain/ai/food-extras-task.ts';
import {
  describeFoodNutrientsTask,
  toNutrientsSuggestion,
} from '../domain/ai/food-nutrients-task.ts';
import { describeFoodTask, toFoodSuggestion, type FoodSuggestion } from '../domain/ai/food-task.ts';
import type { AiFailure } from '../domain/ai/task.ts';
import type { NutrientsPer100g } from '../domain/foods/nutrients/index.ts';
import type { Aisle } from '../domain/model/schema.ts';
import { runAiTask, type AiDeps } from './ai.ts';
import { getAiStatus } from './ai-config.ts';

export interface FoodSuggestResult {
  suggestion: FoodSuggestion | null;
  ai: { used: boolean; failed?: AiFailure; costMicroUsd: number };
}

/** Without a set up AI there is no call; an answer that does not fit the schema gives no suggestion. */
export async function suggestFood(deps: AiDeps, name: string): Promise<FoodSuggestResult> {
  const off = ['off', 'no-key', 'no-model'].includes(
    getAiStatus(deps.store, deps.usage, deps.now).reason ?? '',
  );
  if (off) return { suggestion: null, ai: { used: false, costMicroUsd: 0 } };
  const outcome = await runAiTask(deps, describeFoodTask(name));
  if (!outcome.ok) {
    return {
      suggestion: null,
      ai: { used: false, failed: outcome.reason, costMicroUsd: outcome.costMicroUsd },
    };
  }
  return {
    suggestion: toFoodSuggestion(outcome.value),
    ai: { used: true, costMicroUsd: outcome.costMicroUsd },
  };
}

export interface FoodExtrasResult {
  suggestion: FoodExtrasSuggestion | null;
  ai: FoodSuggestResult['ai'];
}

/** Same rules as `suggestFood`: no call without a set up AI; only name and aisle go out. */
export async function suggestFoodExtras(
  deps: AiDeps,
  name: string,
  aisle: Aisle,
): Promise<FoodExtrasResult> {
  const off = ['off', 'no-key', 'no-model'].includes(
    getAiStatus(deps.store, deps.usage, deps.now).reason ?? '',
  );
  if (off) return { suggestion: null, ai: { used: false, costMicroUsd: 0 } };
  const outcome = await runAiTask(deps, describeFoodExtrasTask(name, aisle));
  if (!outcome.ok) {
    return {
      suggestion: null,
      ai: { used: false, failed: outcome.reason, costMicroUsd: outcome.costMicroUsd },
    };
  }
  return {
    suggestion: toExtrasSuggestion(outcome.value),
    ai: { used: true, costMicroUsd: outcome.costMicroUsd },
  };
}

export interface FoodNutrientsResult {
  suggestion: NutrientsPer100g | null;
  ai: FoodSuggestResult['ai'];
}

/** Same rules as `suggestFoodExtras`; values outside the ranges give no suggestion (M17). */
export async function suggestFoodNutrients(
  deps: AiDeps,
  name: string,
  aisle: Aisle,
): Promise<FoodNutrientsResult> {
  const off = ['off', 'no-key', 'no-model'].includes(
    getAiStatus(deps.store, deps.usage, deps.now).reason ?? '',
  );
  if (off) return { suggestion: null, ai: { used: false, costMicroUsd: 0 } };
  const outcome = await runAiTask(deps, describeFoodNutrientsTask(name, aisle));
  if (!outcome.ok) {
    return {
      suggestion: null,
      ai: { used: false, failed: outcome.reason, costMicroUsd: outcome.costMicroUsd },
    };
  }
  const suggestion = toNutrientsSuggestion(outcome.value);
  return suggestion === null
    ? { suggestion, ai: { used: false, failed: 'bad-answer', costMicroUsd: outcome.costMicroUsd } }
    : { suggestion, ai: { used: true, costMicroUsd: outcome.costMicroUsd } };
}
