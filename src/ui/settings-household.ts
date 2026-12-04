// Form of the household settings page: rows of meals with times (M1), weights of the suggestions (M3) and storage places, new ids from names, texts of findings, areas outdated after saving (ADR-008, ADR-012, ADR-017, ADR-018, ADR-027, ADR-032).
import type { z } from 'zod';
import type { findingSchema } from '../domain/contract/recipes.ts';
import type { HouseholdSettings } from '../domain/contract/settings.ts';
import { defaultOccasionTypes } from '../domain/model/occasion-types.ts';
import {
  defaultHealth,
  defaultPlanWeights,
  REGIONS,
  type HealthSettings,
  type Meal,
  type PlanWeights,
} from '../domain/model/schema.ts';
import { slugFromName } from '../domain/model/slug.ts';
import { de, fill } from './i18n/de.ts';
import type { News } from './offline/sync.ts';
import { findingText } from './recipe-form.ts';
import { fromOccasionRows, toOccasionRows, type OccasionTypeRow } from './settings-occasions.ts';

type Finding = z.infer<typeof findingSchema>;

/** `id` is empty for a row added on this page; it gets its id when saving. */
export interface OptionRow {
  id: string;
  name: string;
}

/** A meal with its times as typed; empty = not set. `cookMinutes` Mo … So. */
export interface MealRow extends OptionRow {
  planned: boolean;
  from: string;
  to: string;
  latest: string;
  cookMinutes: string[];
}

/** The highest number of minutes; a day left empty while others are set is sent as this (no limit). */
export const NO_LIMIT = 600;

export interface HouseholdForm {
  householdPersons: number;
  linearUpTo: number;
  extraPersonFactor: number;
  weekStart: number;
  soonDays: number;
  currency: string;
  openFoodFacts: boolean;
  leftoverDays: number;
  /** How long a prepared dish keeps in the freezer (J5, ADR-064). */
  frozenDays: number;
  unknownRecipeMinutes: number;
  /** Time and minutes of a new shopping trip (T1). */
  tripTime: string;
  tripMinutes: number;
  /** Time zone of the household (T2). */
  timeZone: string;
  /** Federal state for the holidays, '' = none; kinds of occasions (T3). */
  region: string;
  occasionTypes: OccasionTypeRow[];
  planWeights: PlanWeights;
  health: HealthSettings;
  meals: MealRow[];
  locations: OptionRow[];
}

/** The weights the page shows, with their largest value. */
export const SHOWN_WEIGHTS = [
  ['expiring', 100],
  ['expiringMax', 5],
  ['pantryShare', 100],
  ['seasonShare', 100],
  ['favorite', 100],
  ['stars3', 100],
  ['dislike', 100],
  ['tooSoon', 100],
  ['leftover', 100],
  ['occasion', 100],
  ['minDays3', 365],
  ['minDays2', 365],
  ['minDaysNone', 365],
  ['replanMove', 100],
  ['replanDrop', 100],
  ['replanExpires', 100],
  ['tooMuch', 100],
  ['missing', 100],
  ['vegShare', 100],
  ['wholegrain', 100],
] as const satisfies readonly (readonly [keyof PlanWeights, number])[];

/** „Auf Vorgabe zurücksetzen“: every weight back to its default. */
export function resetWeights(form: HouseholdForm): void {
  form.planWeights = { ...defaultPlanWeights };
}

export const MAX_MEALS = 6;
export const MAX_LOCATIONS = 20;
/** The currencies the page offers (K1); a stored other one stays in the list. */
export const CURRENCIES = ['EUR', 'CHF', 'USD', 'GBP'] as const;

export function currencyOptions(current: string): string[] {
  return (CURRENCIES as readonly string[]).includes(current)
    ? [...CURRENCIES]
    : [...CURRENCIES, current];
}

export function toHouseholdForm(settings: HouseholdSettings): HouseholdForm {
  return {
    householdPersons: settings.householdPersons,
    linearUpTo: settings.scaling.linearUpTo,
    extraPersonFactor: settings.scaling.extraPersonFactor,
    weekStart: settings.weekStart,
    soonDays: settings.soonDays,
    currency: settings.currency ?? 'EUR',
    openFoodFacts: settings.openFoodFacts ?? false,
    leftoverDays: settings.leftoverDays ?? 3,
    frozenDays: settings.frozenDays ?? 120,
    unknownRecipeMinutes: settings.unknownRecipeMinutes ?? 45,
    tripTime: settings.tripDefaults?.time ?? '10:00',
    tripMinutes: settings.tripDefaults?.minutes ?? 60,
    timeZone: settings.timeZone ?? 'Europe/Berlin',
    region: settings.region ?? '',
    occasionTypes: toOccasionRows(settings.occasionTypes ?? defaultOccasionTypes),
    planWeights: { ...(settings.planWeights ?? defaultPlanWeights) },
    health: { ...(settings.health ?? defaultHealth) },
    meals: settings.meals.map(toMealRow),
    locations: settings.locations.map((place) => ({ ...place })),
  };
}

export const emptyMeal = (): MealRow => ({
  id: '',
  name: '',
  planned: true,
  from: '',
  to: '',
  latest: '',
  cookMinutes: ['', '', '', '', '', '', ''],
});

function toMealRow(meal: Meal): MealRow {
  const minutes = meal.cookMinutes ?? [];
  return {
    id: meal.id,
    name: meal.name,
    planned: meal.planned,
    from: meal.from ?? '',
    to: meal.to ?? '',
    latest: meal.latest ?? '',
    cookMinutes: [0, 1, 2, 3, 4, 5, 6].map((day) => {
      const value = minutes[day];
      return value === undefined || value === NO_LIMIT ? '' : String(value);
    }),
  };
}

/** All seven empty → no limit at all; else an empty day gets `NO_LIMIT`. */
function cookMinutesOf(fields: readonly string[]): number[] | undefined {
  const trimmed = fields.map((field) => field.trim());
  if (trimmed.every((field) => field === '')) return undefined;
  return trimmed.map((field) => (field === '' ? NO_LIMIT : Number(field)));
}

function fromMealRow(row: MealRow, id: string, name: string): Meal {
  const cookMinutes = cookMinutesOf(row.cookMinutes);
  const time = (value: string): string | undefined =>
    value.trim() === '' ? undefined : value.trim().slice(0, 5);
  const [from, to, latest] = [time(row.from), time(row.to), time(row.latest)];
  return {
    id,
    name,
    planned: row.planned,
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    ...(latest === undefined ? {} : { latest }),
    ...(cookMinutes === undefined ? {} : { cookMinutes }),
  };
}

/** Kept rows keep their id; new rows get one from their name, never one already in the list. */
function withIds(rows: readonly OptionRow[], fallback: string): { id: string; name: string }[] {
  const taken = new Set(rows.filter((row) => row.id !== '').map((row) => row.id));
  return rows.map((row) => {
    const name = row.name.trim();
    if (row.id !== '') return { id: row.id, name };
    const id = slugFromName(name, taken, fallback);
    taken.add(id);
    return { id, name };
  });
}

/** What the page sends; the server checks it. */
export function fromHouseholdForm(form: HouseholdForm): HouseholdSettings {
  return {
    householdPersons: form.householdPersons,
    scaling: {
      linearUpTo: form.linearUpTo,
      // Steps of 0.05 (Falle „Kommazahlen runden“).
      extraPersonFactor: Math.round(form.extraPersonFactor * 20) / 20,
    },
    weekStart: form.weekStart,
    soonDays: form.soonDays,
    currency: form.currency,
    openFoodFacts: form.openFoodFacts,
    leftoverDays: form.leftoverDays,
    frozenDays: form.frozenDays,
    unknownRecipeMinutes: form.unknownRecipeMinutes,
    // `<input type="time">` may give seconds.
    tripDefaults: { time: form.tripTime.slice(0, 5), minutes: form.tripMinutes },
    timeZone: form.timeZone.trim(),
    region: REGIONS.find((code) => code === form.region) ?? null,
    occasionTypes: fromOccasionRows(form.occasionTypes),
    planWeights: { ...form.planWeights },
    health: { ...form.health },
    meals: withIds(form.meals, 'mahlzeit').map((option, index) => {
      const row = form.meals[index];
      return row === undefined
        ? { ...option, planned: true }
        : fromMealRow(row, option.id, option.name);
    }),
    locations: withIds(form.locations, 'lagerort'),
  };
}

/** 1 = Monday … 7 = Sunday, named in German; 2024-01-01 was a Monday. */
export function weekdayNames(): { value: number; label: string }[] {
  const format = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'UTC' });
  return [1, 2, 3, 4, 5, 6, 7].map((value) => ({
    value,
    label: format.format(new Date(Date.UTC(2024, 0, value))),
  }));
}

/** Short weekday names Mo … So; 2024-01-01 was a Monday. */
export function weekdayShortNames(): string[] {
  const format = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' });
  return [1, 2, 3, 4, 5, 6, 7].map((day) => format.format(new Date(Date.UTC(2024, 0, day))));
}

const MEAL_FINDINGS: Readonly<Record<string, string>> = {
  'meal-window': de.settings.error.mealWindow,
  'meal-latest': de.settings.error.mealLatest,
};

/** Texts of the findings that belong to a field of a meal, by path (`meals.2.to`); they stand at the field. */
export function mealFieldErrors(findings: readonly Finding[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const finding of findings) {
    if (!finding.path.startsWith('meals.')) continue;
    const text =
      MEAL_FINDINGS[finding.code] ?? (finding.code === 'time' ? de.plan.timeInvalid : undefined);
    if (text !== undefined) result[finding.path] = text;
  }
  return result;
}

/** The zones the field offers; an older runtime without the list offers none (T2). */
export function timeZoneOptions(): string[] {
  return typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
}

/** One sentence per finding; a place or meal in use is named by its name before saving. */
export function householdFindingTexts(
  findings: readonly Finding[],
  before: HouseholdSettings,
): string[] {
  const names = new Map([...before.meals, ...before.locations].map((o) => [o.id, o.name]));
  const atField = mealFieldErrors(findings);
  const texts = findings
    // The fish range stands under its field (M8).
    .filter((finding) => atField[finding.path] === undefined && finding.code !== 'fish-range')
    .map((finding) => {
      if (finding.code === 'location-in-use' || finding.code === 'meal-in-use') {
        const id = String(finding.params?.['id'] ?? '');
        return fill(de.settings.inUse, {
          name: names.get(id) ?? id,
          count: finding.params?.['count'] ?? 0,
        });
      }
      if (finding.code === 'unknown-time-zone') return de.settings.error.timeZone;
      if (finding.code === 'type-required') return de.settings.error.typeRequired;
      return findingText(finding);
    });
  return [...new Set(texts)];
}

/**
 * After saving, the copies of recipes, pantry and plan on the device still carry the old settings:
 * each area shows one piece of news until it is pulled (ADR-017; the plan since T3: state, occasions).
 */
export function markSettingsNews(news: News | undefined, settingsId: string): void {
  if (news === undefined) return;
  for (const area of ['recipes', 'pantry', 'plan'] as const) {
    const entry = news[area];
    if (entry.ids.includes(settingsId)) continue;
    entry.ids.push(settingsId);
    entry.count += 1;
  }
}
