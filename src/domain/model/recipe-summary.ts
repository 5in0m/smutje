// The list entry of a recipe: what lists show without the whole recipe (ADR-003, ADR-017).
import type { Recipe, RecipeBasis, RecipeStatus } from './schema.ts';

export interface RecipeSummary {
  id: string;
  title: string;
  basis: RecipeBasis;
  tags: string[];
  totalMinutes?: number;
  status: RecipeStatus;
  reviewNoteCount: number;
  version: number;
}

function totalOf(recipe: Recipe): number | undefined {
  if (recipe.totalMinutes !== undefined) return recipe.totalMinutes;
  if (recipe.prepMinutes === undefined && recipe.cookMinutes === undefined) return undefined;
  return (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
}

export function toRecipeSummary(recipe: Recipe, version: number): RecipeSummary {
  const total = totalOf(recipe);
  return {
    id: recipe.id,
    title: recipe.title,
    basis: recipe.basis,
    tags: recipe.tags,
    ...(total === undefined ? {} : { totalMinutes: total }),
    status: recipe.status,
    reviewNoteCount: recipe.reviewNotes.length,
    version,
  };
}
