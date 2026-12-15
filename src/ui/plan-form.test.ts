// Tests the form of a plan entry and the German labels of days and weeks.
import { describe, expect, it } from 'vitest';
import type { Meal, PlanEntry, Recipe } from '../domain/model/schema.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import { de } from './i18n/de.ts';
import {
  chosenPeople,
  dayLabel,
  entryTitle,
  fromPlanForm,
  personsText,
  planFindings,
  toPlanForm,
  weekLabel,
  type PlanForm,
} from './plan-form.ts';

const recipe = (n: number, title: string, fixed = false): Recipe => ({
  id: `00000000-0000-4000-8000-00000000003${String(n)}`,
  status: 'approved',
  title,
  basis: fixed ? { kind: 'fixed', amount: 1, unit: 'Blech' } : { kind: 'person' },
  ingredients: [],
  steps: [],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});
const soup = recipe(1, 'Linsensuppe');
const cake = recipe(2, 'Blechkuchen', true);
const recipes = [soup, cake];
const base: PlanForm = {
  recipe: '',
  text: '',
  persons: '2',
  multiple: '',
  date: '2026-11-17',
  mealId: 'abend',
  time: '',
  minutes: '',
  personIds: undefined,
  takeAway: false,
};
const abend = defaultSettings.meals[2] as Meal;
const entry: PlanEntry = {
  id: '00000000-0000-4000-8000-000000000021',
  date: '2026-11-17',
  mealId: 'abend',
  recipeId: cake.id,
  persons: 4,
  multiple: 1.5,
  cooked: false,
};

describe('toPlanForm', () => {
  it('starts a new entry with day, meal and the persons of the household', () => {
    expect(
      toPlanForm(undefined, recipes, { date: '2026-11-17', mealId: 'abend', persons: 3 }),
    ).toEqual({ ...base, persons: '3' });
  });

  it('takes time and minutes from the window of the meal', () => {
    const defaults = { date: '2026-11-17', mealId: 'abend', persons: 2, meal: abend };
    expect(toPlanForm(undefined, recipes, defaults)).toMatchObject({
      time: '18:00',
      minutes: '60',
    });
  });

  it('shows time, minutes and who eats of an entry', () => {
    const people = { ...entry, time: '19:15', minutes: 30, personIds: [soup.id] };
    expect(toPlanForm(people, recipes, { date: '', mealId: '', persons: 2 })).toMatchObject({
      time: '19:15',
      minutes: '30',
      personIds: [soup.id],
    });
  });

  it('shows the recipe title and the multiple with a comma', () => {
    expect(toPlanForm(entry, recipes, { date: '', mealId: '', persons: 2 })).toMatchObject({
      recipe: 'Blechkuchen',
      persons: '4',
      multiple: '1,5',
    });
  });
});

describe('fromPlanForm', () => {
  it('takes a recipe by title, ignoring case', () => {
    expect(fromPlanForm({ ...base, recipe: ' linsensuppe ' }, recipes)).toEqual({
      ok: true,
      draft: { date: '2026-11-17', mealId: 'abend', recipeId: soup.id, persons: 2 },
    });
  });

  it('takes a free text', () => {
    expect(fromPlanForm({ ...base, text: ' Reste ' }, recipes)).toEqual({
      ok: true,
      draft: { date: '2026-11-17', mealId: 'abend', text: 'Reste', persons: 2 },
    });
  });

  it('sends a multiple only for a recipe with fixed basis', () => {
    const fixed = fromPlanForm({ ...base, recipe: 'Blechkuchen', multiple: '1,5' }, recipes);
    expect(fixed).toMatchObject({ ok: true, draft: { multiple: 1.5 } });
    const person = fromPlanForm({ ...base, recipe: 'Linsensuppe', multiple: '2' }, recipes);
    expect(person.ok && 'multiple' in person.draft).toBe(false);
  });

  it('names missing recipe or text, an unknown recipe, wrong persons and multiple', () => {
    expect(fromPlanForm(base, recipes)).toEqual({
      ok: false,
      errors: { recipe: de.plan.needRecipeOrText },
    });
    expect(fromPlanForm({ ...base, recipe: 'Gibt es nicht', persons: '0' }, recipes)).toEqual({
      ok: false,
      errors: { recipe: de.plan.unknownRecipe, persons: de.plan.personsInvalid },
    });
    expect(fromPlanForm({ ...base, recipe: 'Blechkuchen', multiple: '30' }, recipes)).toEqual({
      ok: false,
      errors: { multiple: de.plan.multipleInvalid },
    });
  });

  it('sends time, minutes and who eats, and names a wrong time or duration', () => {
    const form = { ...base, text: 'Reste', time: '18:30:00', minutes: '40', personIds: [soup.id] };
    expect(fromPlanForm(form, recipes)).toMatchObject({
      ok: true,
      draft: { time: '18:30', minutes: 40, personIds: [soup.id] },
    });
    expect(fromPlanForm({ ...form, time: '25:00', minutes: '4' }, recipes)).toEqual({
      ok: false,
      errors: { time: de.plan.timeInvalid, minutes: de.plan.minutesInvalid },
    });
  });

  const plan = { date: '2026-11-17', mealId: 'abend', persons: 2 };
  it('sends `takeAway` only when ticked and shows it of an entry (T4)', () => {
    const plain = fromPlanForm({ ...base, recipe: 'Linsensuppe' }, recipes);
    expect(plain.ok && 'takeAway' in plain.draft).toBe(false);
    const carried = fromPlanForm({ ...base, recipe: 'Linsensuppe', takeAway: true }, recipes);
    expect(carried.ok && carried.draft['takeAway']).toBe(true);
    expect(toPlanForm({ ...entry, takeAway: true }, recipes, plan).takeAway).toBe(true);
    expect(toPlanForm(entry, recipes, plan).takeAway).toBe(false);
  });

  it('leaves out who eats when everybody is ticked', () => {
    const [a, b] = [soup.id, cake.id];
    expect(chosenPeople([b, a], [a, b])).toBeUndefined();
    expect(chosenPeople([a], [a, b])).toEqual([a]);
    expect(chosenPeople(undefined, [a, b])).toBeUndefined();
  });

  it('keeps the recipe id of an entry whose recipe is not on the device', () => {
    expect(fromPlanForm(base, [], cake.id)).toMatchObject({
      ok: true,
      draft: { recipeId: cake.id },
    });
    expect(fromPlanForm({ ...base, text: 'Reste' }, [], cake.id)).toMatchObject({
      ok: true,
      draft: { text: 'Reste' },
    });
  });
});

describe('labels', () => {
  it('names the recipe, the text or a missing recipe', () => {
    expect(entryTitle(entry, recipes)).toBe('Blechkuchen');
    expect(entryTitle(entry, [])).toBe(de.plan.unknownRecipe);
    expect(entryTitle({ ...entry, recipeId: undefined, text: 'Reste' }, [])).toBe('Reste');
  });

  it('writes persons, days and weeks in German', () => {
    expect(personsText(1)).toBe('1 Person');
    expect(personsText(3)).toBe('3 Personen');
    expect(dayLabel('2026-11-16')).toBe('Montag, 16.11.');
    expect(weekLabel('2026-11-16', '2026-11-22')).toBe('16.–22. November 2026');
  });
});

describe('planFindings', () => {
  const finding = (path: string, code = 'too_small') => ({ level: 'error', path, code }) as const;

  it('puts a finding on its field and the recipe and persons in their own words (Q8)', () => {
    const texts = planFindings([
      finding('minutes', 'too_big'),
      finding('recipeId'),
      finding('personIds.0'),
    ]);
    expect(texts.minutes).toBe(de.findings.too_big);
    expect(texts.recipe).toBe(de.plan.unknownRecipe);
    expect(texts.people).toBe(de.plan.unknownPerson);
    expect(texts.general).toBeUndefined();
  });

  it('puts any other path in the general line and joins a repeated text once', () => {
    expect(planFindings([finding('date'), finding('mealId')])).toEqual({
      general: de.findings.other,
    });
    expect(planFindings([finding('time'), finding('time')])).toEqual({
      time: de.findings.too_small,
    });
    expect(planFindings([])).toEqual({});
  });
});
