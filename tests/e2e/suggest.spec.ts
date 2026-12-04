// Suggestions in every browser: in the dialog of a plan entry „Vorschläge“, tap the first card, save, the title stands in the plan (M3, ADR-018).
// Every test makes its own person, recipe and pantry item with the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { suggestResponse } from '../../src/domain/contract/suggest.ts';
import { de } from '../../src/ui/i18n/de.ts';
import { reasonText } from '../../src/ui/suggest-view.ts';
import {
  createPantryItem,
  createPlanEntry,
  createRecipe,
  dayInBrowser,
  entrySettings,
  login,
  meatRecipe,
  ownWeek,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const project = () => test.info().project.name;

async function created(response: { status(): number; json(): Promise<unknown> }) {
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; version: number };
}

test('suggest a recipe for a plan entry, pick the first card and save', async ({ page }) => {
  const title = `Süßkartoffelpfanne-${project()}`;
  const placeholder = `Noch offen-${project()}`;
  await login(page);
  const day = await dayInBrowser(page, 1);
  // Only this person eats: three stars, favorite, and a food that expires on the day put the recipe first.
  const person = await created(
    await page.request.post('/api/people', { data: { name: `Gast ${project()}` } }),
  );
  const recipeId = await createRecipe(page, {
    title,
    totalMinutes: 20,
    ingredients: [{ amount: 300, unit: 'g', name: 'Süßkartoffel', foodId: 'suesskartoffel' }],
  });
  const rated = await page.request.put(`/api/recipes/${recipeId}/ratings/${person.id}`, {
    data: { stars: 3, minDays: null, version: null },
  });
  expect(rated.ok()).toBe(true);
  const favored = await page.request.post(`/api/people/${person.id}/favorites/${recipeId}`, {
    data: { version: person.version },
  });
  expect(favored.ok()).toBe(true);
  await createPantryItem(page, {
    name: 'Süßkartoffel',
    foodId: 'suesskartoffel',
    amount: 1,
    unit: 'kg',
    bestBefore: day,
  });
  await createPlanEntry(page, { date: day, text: placeholder, personIds: [person.id] });
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${day}`);
  const errors = watchErrors(page);

  const cell = page.locator(`[data-day="${day}"] [data-meal="abend"]`);
  await entrySettings(cell, placeholder).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: de.suggest.button }).click();
  const list = dialog.getByRole('region', { name: de.suggest.title });
  const first = list.getByRole('listitem').first().getByRole('button');
  await expect(first).toContainText(title);
  await expect(first).toContainText('Süßkartoffel läuft bald ab');
  await first.click();
  await expect(dialog.getByLabel(de.plan.field.recipe)).toHaveValue(title);
  await dialog.getByLabel(de.plan.field.text).fill('');
  await dialog.getByRole('button', { name: de.plan.save }).click();
  await expect(cell.getByRole('listitem').filter({ hasText: title })).toBeVisible();
  expect(errors).toEqual([]);
});

test('with two meat dishes in the week a meat recipe says so (M8)', async ({ page }) => {
  // Checked in the answer of the server: which cards come first depends on the recipes of all
  // projects on the shared server, and a card names only its three strongest reasons.
  const week = ownWeek('2031-09-01', project());
  await login(page);
  // Only this person eats: people of other tests may rule meat out (diet).
  const person = await created(
    await page.request.post('/api/people', { data: { name: `Fleischgast ${project()}` } }),
  );
  const meatId = await meatRecipe(page, `Schmorbraten-${project()}`);
  await createPlanEntry(page, { date: week[0], recipeId: meatId });
  await createPlanEntry(page, { date: week[1], recipeId: meatId });
  const recipeId = await createRecipe(page, {
    title: `Hackbällchen mit Linsen-${project()}`,
    totalMinutes: 30,
    ingredients: [
      { amount: 150, unit: 'g', name: 'Rinderhack', foodId: 'rinderhack' },
      { amount: 80, unit: 'g', name: 'Linsen', foodId: 'linsen' },
    ],
  });
  const entryId = await createPlanEntry(page, {
    date: week[2],
    text: `Noch offen M8-${project()}`,
  });

  const ask = {
    date: week[2],
    mealId: 'abend',
    personIds: [person.id],
    entryId,
    mode: 'manual',
    limit: 20,
  };
  const answer = await page.request.post('/api/plan/suggest', {
    data: { ...ask, offset: 0 },
  });
  expect(answer.status()).toBe(200);
  const { suggestions } = suggestResponse.parse(await answer.json());
  let reasons = suggestions.find((s) => s.recipeId === recipeId)?.reasons;
  for (let offset = 20; reasons === undefined && offset < 2000; offset += 20) {
    const more = await page.request.post('/api/plan/suggest', {
      data: { ...ask, offset },
    });
    const page2 = suggestResponse.parse(await more.json());
    if (page2.suggestions.length === 0) break;
    reasons = page2.suggestions.find((s) => s.recipeId === recipeId)?.reasons;
  }
  const meat = reasons?.find((r) => r.code === 'too-much-meat');
  expect(meat).toEqual({ code: 'too-much-meat', points: -40, params: { n: 2, max: 2 } });
  expect(meat && reasonText(meat)).toBe('schon 2× Fleisch diese Woche (höchstens 2)');
  const legumes = reasons?.find((r) => r.code === 'legumes-missing');
  expect(legumes && reasonText(legumes)).toBe(de.reason.legumesMissing);
});
