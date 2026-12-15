// Form of a plan entry and labels of the week: recipe by title or free text, persons, multiple, day and meal, time, minutes and who eats (M1); dates in German (ADR-008, ADR-017).
import { parseDecimal } from '../domain/model/decimal.ts';
import { entryDefaults } from '../domain/model/meal-time.ts';
import type { Meal, PlanEntry, Recipe } from '../domain/model/schema.ts';
import { de, fill } from './i18n/de.ts';
import { findingText, type Finding } from './recipe-form.ts';

export interface PlanForm {
  /** Title of the chosen recipe, as typed or picked from the list; empty for free text. */
  recipe: string;
  text: string;
  persons: string;
  multiple: string;
  date: string;
  mealId: string;
  /** "HH:MM" or empty. */
  time: string;
  minutes: string;
  /** Who eats; `undefined` = all persons. */
  personIds: string[] | undefined;
  /** Cooked and taken along (T4). */
  takeAway: boolean;
}

export type PlanField =
  'recipe' | 'persons' | 'multiple' | 'time' | 'minutes' | 'people' | 'general';

const sameTitle = (a: string, b: string): boolean =>
  a.trim().localeCompare(b.trim(), 'de', { sensitivity: 'accent' }) === 0;

export function findRecipe(recipes: readonly Recipe[], title: string): Recipe | undefined {
  if (title.trim() === '') return undefined;
  return recipes.find((recipe) => sameTitle(recipe.title, title));
}

export const isFixed = (recipe: Recipe | undefined): boolean => recipe?.basis.kind === 'fixed';

/** A new entry takes day, meal, the persons of the household, and time and minutes from the meal's window. */
export function toPlanForm(
  entry: PlanEntry | undefined,
  recipes: readonly Recipe[],
  defaults: { date: string; mealId: string; persons: number; meal?: Meal | undefined },
): PlanForm {
  if (entry === undefined) {
    const times = defaults.meal === undefined ? {} : entryDefaults(defaults.meal);
    return {
      recipe: '',
      text: '',
      persons: String(defaults.persons),
      multiple: '',
      date: defaults.date,
      mealId: defaults.mealId,
      time: times.time ?? '',
      minutes: times.minutes === undefined ? '' : String(times.minutes),
      personIds: undefined,
      takeAway: false,
    };
  }
  const recipe = recipes.find((r) => r.id === entry.recipeId);
  return {
    recipe: recipe?.title ?? '',
    text: entry.text ?? '',
    persons: String(entry.persons),
    multiple: entry.multiple === undefined ? '' : String(entry.multiple).replace('.', ','),
    date: entry.date,
    mealId: entry.mealId,
    time: entry.time ?? '',
    minutes: entry.minutes === undefined ? '' : String(entry.minutes),
    personIds: entry.personIds === undefined ? undefined : [...entry.personIds],
    takeAway: entry.takeAway === true,
  };
}

/** Who eats, as sent: missing when everybody on the list is ticked. */
export function chosenPeople(
  personIds: readonly string[] | undefined,
  everybody: readonly string[],
): string[] | undefined {
  if (personIds === undefined) return undefined;
  return everybody.every((id) => personIds.includes(id)) && personIds.length === everybody.length
    ? undefined
    : [...personIds];
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const WHOLE = /^\d{1,3}$/;
const DECIMAL = /^\d{1,2}([.,]\d{1,2})?$/;

/**
 * The entry to send, or the messages per field. A recipe wins over the text. An entry whose recipe is
 * missing on the device shows empty fields; left empty, it keeps its `recipeId` (`keepRecipeId`).
 */
export function fromPlanForm(
  form: PlanForm,
  recipes: readonly Recipe[],
  keepRecipeId?: string,
):
  | { ok: true; draft: Record<string, unknown> }
  | { ok: false; errors: Partial<Record<PlanField, string>> } {
  const errors: Partial<Record<PlanField, string>> = {};
  const recipe = findRecipe(recipes, form.recipe);
  const text = form.text.trim();
  const empty = form.recipe.trim() === '' && text === '';
  const recipeId = recipe?.id ?? (empty ? keepRecipeId : undefined);
  if (form.recipe.trim() !== '' && recipeId === undefined) errors.recipe = de.plan.unknownRecipe;
  else if (recipeId === undefined && text === '') errors.recipe = de.plan.needRecipeOrText;
  const persons = Number(form.persons.trim());
  if (!WHOLE.test(form.persons.trim()) || persons < 1 || persons > 100) {
    errors.persons = de.plan.personsInvalid;
  }
  const rawMultiple = form.multiple.trim();
  const multiple = parseDecimal(rawMultiple) ?? Number.NaN;
  const withMultiple = isFixed(recipe) && rawMultiple !== '';
  if (withMultiple && (!DECIMAL.test(rawMultiple) || multiple < 0.25 || multiple > 20)) {
    errors.multiple = de.plan.multipleInvalid;
  }
  // `<input type="time">` may give seconds; the plan keeps minutes.
  const time = form.time.trim().slice(0, 5);
  if (time !== '' && !TIME.test(time)) errors.time = de.plan.timeInvalid;
  const rawMinutes = form.minutes.trim();
  const minutes = Number(rawMinutes);
  if (rawMinutes !== '' && (!WHOLE.test(rawMinutes) || minutes < 5 || minutes > 600)) {
    errors.minutes = de.plan.minutesInvalid;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    draft: {
      date: form.date,
      mealId: form.mealId,
      ...(recipeId === undefined ? { text } : { recipeId }),
      persons,
      ...(withMultiple ? { multiple } : {}),
      ...(time === '' ? {} : { time }),
      ...(rawMinutes === '' ? {} : { minutes }),
      ...(form.personIds === undefined ? {} : { personIds: form.personIds }),
      ...(form.takeAway ? { takeAway: true } : {}),
    },
  };
}

/** Recipe title from the device, else the text; a recipe missing on the device says so. */
export function entryTitle(entry: PlanEntry, recipes: readonly Recipe[]): string {
  if (entry.recipeId !== undefined) {
    const recipe = recipes.find((r) => r.id === entry.recipeId);
    if (recipe !== undefined) return recipe.title;
  }
  return entry.text ?? de.plan.unknownRecipe;
}

export const personsText = (n: number): string =>
  n === 1 ? de.plan.personsOne : fill(de.plan.personsMany, { n });

const utc = (date: string): Date => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};
const dayFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'numeric',
  timeZone: 'UTC',
});
const rangeFormat = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** „Montag, 16.11.“ */
export const dayLabel = (date: string): string => dayFormat.format(utc(date));

/** „16.–22. November 2026“ */
export const weekLabel = (first: string, last: string): string =>
  rangeFormat.formatRange(utc(first), utc(last));

/**
 * The texts of a refused plan entry per field: `recipeId` and `personIds` have their own wording,
 * `persons`, `multiple`, `time` and `minutes` the text of the finding, anything else is one general line (Q8).
 */
export function planFindings(findings: readonly Finding[]): Partial<Record<PlanField, string>> {
  const result: Partial<Record<PlanField, string>> = {};
  for (const finding of findings) {
    const head = finding.path.split('.')[0] ?? '';
    const [field, text]: [PlanField, string] =
      head === 'recipeId'
        ? ['recipe', de.plan.unknownRecipe]
        : head === 'personIds'
          ? ['people', de.plan.unknownPerson]
          : head === 'persons' || head === 'multiple' || head === 'time' || head === 'minutes'
            ? [head, findingText(finding)]
            : ['general', de.findings.other];
    const before = result[field];
    if (before === undefined) result[field] = text;
    else if (!before.includes(text)) result[field] = `${before} ${text}`;
  }
  return result;
}
