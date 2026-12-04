// „Gekocht“ in every browser: the proposal takes from the pantry, the amount is changed, one tap takes it; „Gekocht zurücknehmen“ books back; a dish without foods is only marked (ADR-011, ADR-031).
// Sending bought lines into the pantry is tested in shopping.spec.ts: there is one list per household, and its tests run one after the other.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPantryItem,
  createPlanEntry,
  createRecipe,
  entrySettings,
  login,
  syncPantry,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const project = () => test.info().project.name;
/** A day far ahead, so that the entries of other tests do not crowd it. */
const DAY = '2030-02-05';

/** An own food per browser, so that no other test takes from its pantry; on a server used before it already exists. */
async function ownFood(page: Page, name: string, aisle = 'trockenware'): Promise<string> {
  const created = await page.request.post('/api/foods', {
    data: {
      food: {
        name,
        synonyms: [],
        aisle,
        season: [],
        available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        diet: 'vegan',
      },
    },
  });
  if (created.status() === 201) return ((await created.json()) as { id: string }).id;
  const listed = (await (await page.request.get('/api/foods')).json()) as {
    foods: { food: { id: string; name: string } }[];
  };
  const found = listed.foods.find((entry) => entry.food.name === name);
  if (found === undefined) throw new Error(`No food ${name}.`);
  return found.food.id;
}

test('„Gekocht“ takes the changed amount from the pantry', async ({ page }) => {
  const name = `Kochprobe ${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const foodId = await ownFood(page, name);
  await createPantryItem(page, { name: `${name} Vorrat`, foodId, amount: 500, unit: 'g' });
  const recipeId = await createRecipe(page, {
    title: `Gericht ${name}`,
    ingredients: [{ amount: 100, unit: 'g', name, foodId }],
  });
  await createPlanEntry(page, { date: DAY, recipeId, persons: 2 });
  await syncRecipes(page);
  await syncPantry(page);
  await syncPlan(page, `/plan?tag=${DAY}`);

  await entrySettings(
    page.locator(`[data-day="${DAY}"] [data-meal="abend"]`),
    `Gericht ${name}`,
  ).click();
  await page.getByRole('button', { name: de.plan.cooked, exact: true }).click();
  const cooked = page.getByRole('dialog', { name: de.cook.title });
  const amount = cooked.getByRole('textbox');
  await expect(amount).toHaveValue('200');
  await amount.fill('150');
  await cooked.getByRole('button', { name: de.cook.confirm }).click();
  await expect(page.getByRole('status').filter({ hasText: de.cook.done })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.pantry })
    .click();
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: `${name} Vorrat` })
      .getByText('350 g'),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

/** Opens the dish of `day` in the plan. */
async function openDish(page: Page, day: string, title: string): Promise<void> {
  await entrySettings(page.locator(`[data-day="${day}"] [data-meal="abend"]`), title).click();
}

async function pantryShows(page: Page, name: string, amount: string): Promise<void> {
  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.pantry })
    .click();
  await expect(
    page.getByRole('listitem').filter({ hasText: name }).getByText(amount),
  ).toBeVisible();
}

test('„Gekocht zurücknehmen“ books the taken amount back', async ({ page }) => {
  const day = '2030-02-06';
  const name = `Kühlprobe ${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const foodId = await ownFood(page, name, 'kuehlregal');
  await createPantryItem(page, { name: `${name} Vorrat`, foodId, amount: 500, unit: 'ml' });
  // Sent without foodId: the server matches the food by its name.
  const recipeId = await createRecipe(page, {
    title: `Gericht ${name}`,
    ingredients: [{ amount: 100, unit: 'ml', name }],
  });
  await createPlanEntry(page, { date: day, recipeId, persons: 2 });
  await syncRecipes(page);
  await syncPantry(page);
  await syncPlan(page, `/plan?tag=${day}`);

  await openDish(page, day, `Gericht ${name}`);
  await page.getByRole('button', { name: de.plan.cooked, exact: true }).click();
  const cooked = page.getByRole('dialog', { name: de.cook.title });
  await expect(cooked.getByRole('textbox')).toHaveValue('200');
  await cooked.getByRole('button', { name: de.cook.confirm }).click();
  await expect(page.getByRole('status').filter({ hasText: de.cook.done })).toBeVisible();
  await pantryShows(page, `${name} Vorrat`, '300 ml');

  await page.goto(`/plan?tag=${day}`);
  await openDish(page, day, `Gericht ${name}`);
  await page.getByRole('button', { name: de.plan.uncook }).click();
  await expect(page.getByRole('status').filter({ hasText: de.cook.undone })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await pantryShows(page, `${name} Vorrat`, '500 ml');
  expect(errors).toEqual([]);
});

test('a dish without foods is only marked as cooked', async ({ page }) => {
  const day = '2030-02-07';
  const name = `Qwzxv ${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const recipeId = await createRecipe(page, {
    title: `Gericht ${name}`,
    ingredients: [{ amount: 1, unit: 'stueck', name }],
  });
  await createPlanEntry(page, { date: day, recipeId, persons: 2 });
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${day}`);

  await openDish(page, day, `Gericht ${name}`);
  await page.getByRole('button', { name: de.plan.cooked, exact: true }).click();
  const cooked = page.getByRole('dialog', { name: de.cook.title });
  await expect(cooked.getByText(fill(de.cook.unmatched, { namen: name }))).toBeVisible();
  await expect(cooked.getByText(de.cook.nothing)).toBeVisible();
  await cooked.getByRole('button', { name: de.cook.markOnly }).click();
  await expect(page.getByRole('status').filter({ hasText: de.cook.done })).toBeVisible();
  await openDish(page, day, `Gericht ${name}`);
  await expect(page.getByRole('button', { name: de.plan.uncook })).toBeVisible();
  expect(errors).toEqual([]);
});
