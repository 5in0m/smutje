// „Jetzt kochen“ in every browser: the check before cooking, steps above ingredients, ticks kept on the device, „Gekocht“ takes only the ticked, „Vorgekocht“ makes the plan entry „Bereit“ and „Gegessen“ eats it (J5), without network only reading, a bottle in the fill of its product (P23, ADR-045, ADR-048).
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPantryItem,
  createPlanEntry,
  createRecipe,
  entrySettings,
  dayInBrowser,
  login,
  syncPantry,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const project = () => test.info().project.name;

/** An own food per browser, so that no other test takes from its pantry; on a server used before it already exists. */
async function ownFood(page: Page, name: string): Promise<string> {
  const created = await page.request.post('/api/foods', {
    data: {
      food: {
        name,
        synonyms: [],
        aisle: 'trockenware',
        season: [],
        available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        diet: 'vegetarian',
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

/** „Testpfanne“ with 100 g butter, 200 g spaghetti and a pinch of salt per person; 500 g butter in the pantry. */
async function prepare(page: Page, tag: string): Promise<{ recipeId: string; butter: string }> {
  const butter = `Butter ${tag}`;
  const spaghetti = `Spaghetti ${tag}`;
  const butterId = await ownFood(page, butter);
  const spaghettiId = await ownFood(page, spaghetti);
  await createPantryItem(page, {
    name: `${butter} Vorrat`,
    foodId: butterId,
    amount: 500,
    unit: 'g',
  });
  const recipeId = await createRecipe(page, {
    title: `Testpfanne ${tag}`,
    ingredients: [
      { amount: 100, unit: 'g', name: butter, foodId: butterId },
      { amount: 200, unit: 'g', name: spaghetti, foodId: spaghettiId },
      { amount: 1, unit: 'prise', name: 'Salz' },
    ],
    steps: ['Butter schmelzen.', 'Spaghetti 10 Minuten kochen und schwenken.'],
  });
  await syncRecipes(page);
  await syncPantry(page);
  return { recipeId, butter };
}

const row = (page: Page, name: string) => page.getByRole('checkbox', { name: new RegExp(name) });

test('„Jetzt kochen“ warns, keeps the ticks and takes only the ticked', async ({ page }) => {
  const tag = `Koch ${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const { recipeId, butter } = await prepare(page, tag);

  await page.goto(`/rezepte/${recipeId}`);
  const fewer = page.getByRole('button', { name: de.recipes.fewer });
  while (await fewer.isEnabled()) await fewer.click();
  await page.getByRole('link', { name: de.cook.now }).click();
  await expect(page).toHaveURL(new RegExp(`/kochen/rezept/${recipeId}\\?personen=1$`));

  const check = page.getByRole('dialog', { name: de.cook.checkTitle });
  await expect(
    check.getByText(fill(de.cook.checkNone, { name: `Spaghetti ${tag}`, menge: '200 g' })),
  ).toBeVisible();
  await check.getByRole('button', { name: de.cook.anyway }).click();
  await expect(check).toBeHidden();

  const steps = page.getByRole('heading', { name: de.cook.steps });
  const ingredients = page.getByRole('heading', { name: de.cook.ingredients });
  const stepsBox = await steps.boundingBox();
  const ingredientsBox = await ingredients.boundingBox();
  expect(stepsBox?.y ?? Infinity).toBeLessThan(ingredientsBox?.y ?? 0);

  // A time in the steps starts a timer that survives a reload; „Stopp“ removes it.
  await page.getByRole('button', { name: '10 Minuten' }).click();
  await expect(page.getByRole('timer')).toContainText('10 Minuten: 9:');
  await page.reload();
  await expect(page.getByRole('timer')).toContainText('10 Minuten: 9:');
  await page.getByRole('button', { name: de.cook.timerStop }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);

  await row(page, butter).click();
  await expect(row(page, butter)).toHaveAttribute('aria-checked', 'true');
  await expect(
    page.getByText(fill(de.cook.announceChecked, { name: butter, k: 1, n: 3 })),
  ).toBeAttached();
  await page.reload();
  await expect(row(page, butter)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('dialog', { name: de.cook.checkTitle })).toBeHidden();

  await page.getByRole('button', { name: fill(de.cook.finish, { k: 1, n: 3 }) }).click();
  const cooked = page.getByRole('dialog', { name: de.cook.title });
  await expect(cooked.getByRole('textbox')).toHaveValue('100');
  await expect(
    cooked.getByText(fill(de.cook.notChecked, { namen: `Spaghetti ${tag}, Salz` })),
  ).toBeVisible();
  // Back on the recipe its ratings are read; leaving before that answer aborts it, which WebKit logs as an error.
  const ratingsRead = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      response.url().endsWith(`/api/recipes/${recipeId}/ratings`),
  );
  await cooked.getByRole('button', { name: de.cook.confirm }).click();
  await expect(page.getByRole('status').filter({ hasText: de.cook.done })).toBeVisible();
  // Back on the recipe only after plan and pantry are pulled; leaving earlier would cut the pull (Fallen V2).
  await expect(page).toHaveURL(new RegExp(`/rezepte/${recipeId}$`));
  await ratingsRead;

  await page.goto('/vorrat');
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: `${butter} Vorrat` })
      .getByText('400 g'),
  ).toBeVisible();

  const day = await dayInBrowser(page, 0);
  // „Plan: abgeglichen.“ appears above the week and moves the entry down; a tap before it lands in WebKit beside the entry (Fallen X4, X7).
  await syncPlan(page, `/plan?tag=${day}`);
  await entrySettings(page.locator(`[data-day="${day}"]`), `Testpfanne ${tag}`)
    .first()
    .click();
  await expect(page.getByRole('button', { name: de.plan.uncook })).toBeVisible();
  expect(errors).toEqual([]);
});

test('one bottle takes the fill of the product: 750 ml', async ({ page }) => {
  const tag = project();
  const wine = `Testwein ${tag}`;
  await login(page);
  const errors = watchErrors(page);
  const foodId = await ownFood(page, wine);
  const product = await page.request.post('/api/products', {
    data: {
      product: {
        name: `Risottowein-${tag}`,
        foodId,
        eans: [],
        packUnit: 'flasche',
        pack: { amount: 750, unit: 'ml' },
      },
    },
  });
  expect(product.status()).toBe(201);
  const productId = ((await product.json()) as { id: string }).id;
  await createPantryItem(page, {
    name: `Weinvorrat ${tag}`,
    foodId,
    productId,
    amount: 1500,
    unit: 'ml',
  });
  const recipeId = await createRecipe(page, {
    title: `Testrisotto-${tag}`,
    ingredients: [{ amount: 1, unit: 'flasche', name: wine, foodId }],
    steps: ['Ablöschen.'],
  });
  await syncRecipes(page);
  await syncPantry(page);

  // Enough in the pantry on the device: the session starts without the check.
  await page.goto(`/rezepte/${recipeId}`);
  const fewer = page.getByRole('button', { name: de.recipes.fewer });
  while (await fewer.isEnabled()) await fewer.click();
  await page.getByRole('link', { name: de.cook.now }).click();
  await expect(page).toHaveURL(new RegExp(`/kochen/rezept/${recipeId}\\?personen=1$`));
  await row(page, wine).click();
  await expect(page.getByRole('dialog', { name: de.cook.checkTitle })).toBeHidden();
  await page.getByRole('button', { name: fill(de.cook.finish, { k: 1, n: 1 }) }).click();
  const cooked = page.getByRole('dialog', { name: de.cook.title });
  await expect(cooked.getByRole('textbox')).toHaveValue('750');
  const ratingsRead = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      response.url().endsWith(`/api/recipes/${recipeId}/ratings`),
  );
  await cooked.getByRole('button', { name: de.cook.confirm }).click();
  await expect(page.getByRole('status').filter({ hasText: de.cook.done })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/rezepte/${recipeId}$`));
  await ratingsRead;

  await page.goto('/vorrat');
  await expect(page.getByRole('link', { name: new RegExp(`Weinvorrat ${tag}`) })).toContainText(
    '1 Flasche à 750 ml',
  );
  expect(errors).toEqual([]);
});

test('the cook page on a phone: rows of 56 px, no menu', async ({ page }) => {
  const tag = `Maß ${project()}`;
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const { recipeId } = await prepare(page, tag);
  await page.goto(`/kochen/rezept/${recipeId}?personen=1`);
  await page
    .getByRole('dialog', { name: de.cook.checkTitle })
    .getByRole('button', { name: de.cook.anyway })
    .click();
  const rows = page.getByRole('checkbox');
  await expect(rows).toHaveCount(3);
  for (const box of await rows.all()) {
    await expect
      .poll(async () => (await box.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(56);
  }
  await expect(page.getByRole('navigation', { name: de.nav.label })).toHaveCount(0);
});

test('without network the cook page ticks, „Gekocht“ only says it needs a connection', async ({
  page,
  context,
}) => {
  test.skip(project() !== 'chrome', 'Without network only in chrome (Fallen P5).');
  const tag = `Netzlos ${project()}`;
  await login(page);
  const { recipeId, butter } = await prepare(page, tag);
  await page.goto(`/rezepte/${recipeId}`);
  await context.setOffline(true);
  await page.getByRole('link', { name: de.cook.now }).click();
  await page
    .getByRole('dialog', { name: de.cook.checkTitle })
    .getByRole('button', { name: de.cook.anyway })
    .click();
  await row(page, butter).click();
  await expect(row(page, butter)).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: fill(de.cook.finish, { k: 1, n: 3 }) }).click();
  const cooked = page.getByRole('dialog', { name: de.cook.title });
  await expect(cooked.getByText(de.cook.needOnline)).toBeVisible();
  await expect(cooked.getByRole('button', { name: de.cook.confirm })).toHaveCount(0);
  await context.setOffline(false);
});

test('„Vorgekocht“ in the fridge makes the entry „Bereit“, „Gegessen“ eats it', async ({
  page,
}) => {
  test.skip(project() !== 'chrome', 'One browser is enough, like the neighbours.');
  const tag = `Vorgekocht ${project()} r${String.fromCharCode(97 + test.info().repeatEachIndex)}`; // a letter: food names ignore digits
  await login(page);
  const errors = watchErrors(page);
  const { recipeId } = await prepare(page, tag);
  const day = await dayInBrowser(page, 1);
  const entryId = await createPlanEntry(page, { date: day, recipeId });
  const title = `Testpfanne ${tag}`;

  await syncPlan(page, `/plan?tag=${day}`);
  const entry = page.locator(`[data-day="${day}"] [data-entry="${entryId}"]`);
  // Tapped in the app, so that „zurück“ stays in the app and keeps the notice.
  await entry
    .getByRole('button', { name: fill(de.plan.actionFor, { aktion: de.cook.now, titel: title }) })
    .click();
  await expect(page).toHaveURL(new RegExp(`/kochen/eintrag/${entryId}$`));
  await page
    .getByRole('dialog', { name: de.cook.checkTitle })
    .getByRole('button', { name: de.cook.anyway })
    .click();
  await page.getByRole('button', { name: fill(de.cook.prepare, { k: 0, n: 3 }) }).click();
  const dialog = page.getByRole('dialog', { name: de.cook.titlePrepared });
  await expect(dialog.getByRole('textbox')).toHaveValue('2');
  // Not the freezer: the stocktake test counts it and drops what it does not know.
  await dialog.getByLabel(de.cook.preparedPlace).selectOption('kuehlschrank');
  await dialog.getByRole('button', { name: de.cook.confirm }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: fill(de.cook.preparedDone, { n: 2, ort: 'Kühlschrank' }) }),
  ).toBeVisible();

  // „Plan: abgeglichen.“ moves the entry down; a tap before it lands beside it (Fallen X4, X7).
  await syncPlan(page, `/plan?tag=${day}`);
  await expect(entry.getByText(new RegExp(de.plan.readyBadge))).toBeVisible();
  await page.goto('/vorrat');
  await expect(
    page.getByRole('listitem').filter({ hasText: `Vorgekocht: ${title}` }),
  ).toBeVisible();

  await syncPlan(page, `/plan?tag=${day}`);
  await entry
    .getByRole('button', { name: fill(de.plan.actionFor, { aktion: de.plan.eaten, titel: title }) })
    .click();
  await expect(page.getByRole('status').filter({ hasText: de.cook.done })).toBeVisible();
  await expect(
    entry.getByRole('button', {
      name: fill(de.plan.actionFor, { aktion: de.plan.cookedShort, titel: title }),
    }),
  ).toBeVisible();
  await page.goto('/vorrat');
  await expect(page.getByRole('listitem').filter({ hasText: `Vorgekocht: ${title}` })).toHaveCount(
    0,
  );
  expect(errors).toEqual([]);
});
