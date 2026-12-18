// Calendar items as events that go out (feed, .ics file): only chosen categories, details by the options, cook alarm; never names, persons, preferences, prices, products, stores or notes; a birthday only as „Geburtstag“ (T2, T3, P13, ADR-023, ADR-024).
import { formatIngredientLine } from '../ingredients/format-line.ts';
import { recipeMinutes } from '../model/meal-time.ts';
import { personFactor } from '../model/scale.ts';
import type {
  Ingredient,
  LineStatus,
  PlanEntry,
  Recipe,
  Settings,
  ShoppingLine,
} from '../model/schema.ts';
import type { IcsEvent } from './ical-write.ts';
import type { CalendarItem, CalendarKind } from './items.ts';
import type { CalendarCategory, CalendarOptions } from './options.ts';
import { calendarTexts } from './texts.ts';

const CATEGORY_OF: Readonly<Record<CalendarKind, CalendarCategory>> = {
  meal: 'meals',
  trip: 'shopping',
  occasion: 'occasions',
};

/** A line of the current list with its status from the events. */
export interface ExportShoppingLine {
  line: ShoppingLine;
  status: LineStatus | 'conflict';
}

/** The ingredients for the planned persons, unrounded like the shopping list (fixed basis: `multiple ?? 1`). */
function scaledIngredients(entry: PlanEntry, recipe: Recipe, settings: Settings): Ingredient[] {
  const factor =
    recipe.basis.kind === 'fixed'
      ? (entry.multiple ?? 1)
      : personFactor(entry.persons, settings.scaling);
  return recipe.ingredients.map((ingredient) => {
    // Only what the line shows goes out: amount, unit, name and note („gewürfelt“).
    const out: Ingredient = { name: ingredient.name };
    if (ingredient.note !== undefined) out.note = ingredient.note;
    if (ingredient.amount !== undefined) out.amount = ingredient.amount * factor;
    if (ingredient.amountMax !== undefined) out.amountMax = ingredient.amountMax * factor;
    if (ingredient.unit !== undefined) out.unit = ingredient.unit;
    return out;
  });
}

/** FNV-1a, 32 bit, as 8 hex digits: stable, and the person's id does not go out. */
function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * The key and id an item has outside: a birthday `birthday-<hash of the person>-<year>`, never the
 * person's id (P13: no `personIds` go out); every other item as it is.
 */
export function outsideKey(item: Pick<CalendarItem, 'key' | 'id'>): { key: string; id: string } {
  if (!item.key.startsWith('birthday-')) return { key: item.key, id: item.id };
  const hash = shortHash(item.id);
  return { key: `birthday-${hash}-${item.key.slice(-4)}`, id: hash };
}

const describe = (lines: readonly string[]): string =>
  [...lines, calendarTexts.fromSmutje].join('\n');

function mealEvent(
  item: CalendarItem,
  base: IcsEvent,
  input: Parameters<typeof toIcsEvents>[0],
): IcsEvent {
  const { options, settings } = input;
  const entry = input.entries.get(item.id);
  const recipe = entry?.recipeId === undefined ? undefined : input.recipes.get(entry.recipeId);
  const mealName = settings.meals.find((meal) => meal.id === item.mealId)?.name ?? '';
  const title = item.takeAway === true ? `${item.title} ${calendarTexts.takeAway}` : item.title;
  const summary = [mealName, title].filter((part) => part !== '').join(': ');
  const lines: string[] = [];
  if (options.details !== 'title' && entry !== undefined && recipe !== undefined) {
    const ingredients = scaledIngredients(entry, recipe, settings);
    if (ingredients.length > 0) {
      lines.push(
        calendarTexts.ingredients,
        ...ingredients.map((ingredient) => formatIngredientLine(ingredient)),
      );
    }
  }
  const event: IcsEvent = { ...base, summary, description: describe(lines) };
  if (options.cookAlarm && recipe !== undefined && item.time !== undefined) {
    event.alarmMinutes = recipeMinutes(recipe) ?? settings.unknownRecipeMinutes;
  }
  return event;
}

function tripEvent(base: IcsEvent, input: Parameters<typeof toIcsEvents>[0]): IcsEvent {
  const lines: string[] = [];
  if (input.options.details === 'shopping' && input.shoppingLines !== null) {
    const planned = input.shoppingLines.filter((entry) => entry.status === 'planned');
    if (planned.length > 0) {
      lines.push(
        calendarTexts.shoppingList,
        ...planned.map(({ line }) =>
          formatIngredientLine({
            name: line.name,
            ...(line.amount === undefined ? {} : { amount: line.amount }),
            ...(line.unit === undefined ? {} : { unit: line.unit }),
          }),
        ),
      );
    }
  }
  return { ...base, description: describe(lines) };
}

/** The events for the items of the chosen categories, in the order of `items`. */
export function toIcsEvents(input: {
  items: readonly CalendarItem[];
  options: CalendarOptions;
  entries: ReadonlyMap<string, PlanEntry>;
  recipes: ReadonlyMap<string, Recipe>;
  shoppingLines: readonly ExportShoppingLine[] | null;
  settings: Settings;
}): IcsEvent[] {
  const categories = new Set(input.options.categories);
  const events: IcsEvent[] = [];
  for (const item of input.items) {
    if (!categories.has(CATEGORY_OF[item.kind])) continue;
    // A birthday of the subscribed calendar carries a name in its title, too (T5).
    const birthday =
      item.key.startsWith('birthday-') ||
      (item.key.startsWith('feed-') && item.typeId === 'geburtstag');
    const base: IcsEvent = {
      ...outsideKey(item),
      kind: item.kind,
      date: item.date,
      ...(item.endDate === undefined ? {} : { endDate: item.endDate }),
      ...(item.allDay || item.time === undefined ? {} : { time: item.time }),
      ...(item.minutes === undefined ? {} : { minutes: item.minutes }),
      // A birthday goes out without name and age (ADR-024); own occasions with their title only.
      summary: birthday ? calendarTexts.birthday : item.title,
    };
    if (item.kind === 'meal') events.push(mealEvent(item, base, input));
    else if (item.kind === 'trip') events.push(tripEvent(base, input));
    else events.push({ ...base, description: describe([]) });
  }
  return events;
}
