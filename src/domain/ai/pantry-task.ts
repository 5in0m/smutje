// AI task of the pantry: free text into entries with amount, unit, best-before date and food; strict answer schema (ADR-029, ADR-031).
import { z } from 'zod';
import { MAX_PANTRY_LINES } from '../model/pantry-text.ts';
import { UNIT_CODES } from '../model/units.ts';
import {
  contentPart,
  foodListPart,
  FOOD_RULE,
  UNIT_RULE,
  UNTRUSTED,
  type FoodChoice,
} from './recipe-tasks.ts';
import type { AiTask } from './task.ts';

// Every field required, missing values as null (Falle „Antwortschemas der KI“); lengths are cut by the use case.
export const aiPantrySchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        name: z.string(),
        amount: z.number().nullable(),
        unit: z.enum(UNIT_CODES).nullable(),
        bestBefore: z.string().nullable(),
        food: z.string().nullable(),
      }),
    )
    .max(MAX_PANTRY_LINES),
});
export type AiPantry = z.infer<typeof aiPantrySchema>;

/** The fixed instruction; the date of today is added by the task, never taken from the text. */
export const pantrySystem = (today: string): string =>
  [
    'You turn a short shopping or storage note into one entry per food for a household pantry, into the given JSON schema.',
    UNTRUSTED.replace('read the recipe', 'read the note'),
    `Today is ${today}. "bestBefore" is the best-before date as YYYY-MM-DD, or null if the note gives none; a day and month without a year means the next such date from today on.`,
    'Copy amounts and units exactly as written; do not convert them. "name" is the food without amount, unit and date.',
    UNIT_RULE,
    FOOD_RULE,
    `Give at most ${String(MAX_PANTRY_LINES)} entries, in the order of the note. Use null for anything missing.`,
  ].join('\n');

export function pantryFromTextTask(
  text: string,
  today: string,
  foods: readonly FoodChoice[],
): AiTask<AiPantry> {
  const list = foodListPart(foods);
  return {
    name: 'pantry-from-text',
    system: pantrySystem(today),
    parts: [list, contentPart('Note', text, list)],
    schema: aiPantrySchema,
    maxOutputTokens: 2000,
  };
}
