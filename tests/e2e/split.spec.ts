// List and detail side by side in a wide Zentrale; one column on the phone and on an iPad held across (U4).
// Chrome only: the sizes are set per test, the other browsers show the same layout.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { createRecipe, login, mainMenu, syncRecipes } from './helpers.ts';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only');
});

const listColumn = (page: Page) => page.locator('.list-column');
const detailColumn = (page: Page) => page.locator('.detail-column');
const chooseRecipe = fill(de.split.choose, { was: de.split.recipe });

/** Enough recipes for the list to scroll; titles sort after the recipes of other tests. */
async function manyRecipes(page: Page, prefix: string): Promise<string[]> {
  const ids: string[] = [];
  for (let n = 1; n <= 30; n += 1) {
    ids.push(await createRecipe(page, { title: `${prefix} ${String(n).padStart(2, '0')}` }));
  }
  return ids;
}

test('at 1280 × 800 the list stays while recipes change on the right', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  const ids = await manyRecipes(page, 'Zz Spalte');
  await syncRecipes(page);
  await expect(listColumn(page).getByRole('heading', { name: de.recipes.title })).toBeVisible();
  await expect(detailColumn(page)).toHaveText(chooseRecipe);

  await listColumn(page).getByLabel(de.recipes.search).fill('Zz Spalte');
  const list = listColumn(page);
  const link = list.getByRole('link', { name: /Zz Spalte 20/ });
  await link.scrollIntoViewIfNeeded();
  const before = await list.evaluate((element) => element.scrollTop);
  expect(before).toBeGreaterThan(0);

  await link.click();
  await expect(page).toHaveURL(new RegExp(`/rezepte/${ids[19] ?? ''}$`));
  await expect(detailColumn(page).getByRole('heading', { level: 2 })).toHaveText('Zz Spalte 20');
  await expect(link).toHaveAttribute('aria-current', 'true');
  expect(await list.evaluate((element) => element.scrollTop)).toBe(before);
  await expect(list.getByLabel(de.recipes.search)).toHaveValue('Zz Spalte');

  await list.getByRole('link', { name: /Zz Spalte 21/ }).click();
  await expect(detailColumn(page).getByRole('heading', { level: 2 })).toHaveText('Zz Spalte 21');
  await expect(link).not.toHaveAttribute('aria-current');
  expect(await list.evaluate((element) => element.scrollTop)).toBe(before);
});

test('saving on the right shows the new title in the list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  const id = await createRecipe(page, { title: 'Zz Umbenennen alt' });
  await syncRecipes(page);
  await listColumn(page)
    .getByRole('link', { name: /Zz Umbenennen alt/ })
    .click();
  await detailColumn(page).getByRole('link', { name: de.recipes.edit }).click();
  await expect(page).toHaveURL(new RegExp(`/rezepte/${id}/bearbeiten$`));
  await detailColumn(page).locator('input[name="title"]').fill('Zz Umbenennen neu');
  await detailColumn(page).getByRole('button', { name: de.editor.save }).click();
  await expect(detailColumn(page).getByRole('heading', { level: 2 })).toHaveText(
    'Zz Umbenennen neu',
  );
  await expect(listColumn(page).getByRole('link', { name: /Zz Umbenennen neu/ })).toBeVisible();
  await expect(listColumn(page).getByRole('link', { name: /Zz Umbenennen alt/ })).toHaveCount(0);
});

test('at 390 px the phone keeps one column', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await createRecipe(page, { title: 'Zz Telefon' });
  await syncRecipes(page);
  await expect(listColumn(page)).toHaveCount(0);
  await expect(page.getByText(chooseRecipe)).toHaveCount(0);
  await page.getByRole('link', { name: /Zz Telefon/ }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Zz Telefon');
  await expect(page.getByLabel(de.recipes.search)).toHaveCount(0);
});

test('at 1024 × 768 an iPad across keeps one column with the menu on the left', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await login(page);
  await syncRecipes(page);
  await expect.poll(async () => (await mainMenu(page).boundingBox())?.x).toBe(0);
  await expect.poll(async () => (await mainMenu(page).boundingBox())?.width).toBe(220);
  await expect(listColumn(page)).toHaveCount(0);
  await expect(page.getByText(chooseRecipe)).toHaveCount(0);
});

test('foods: one after another on the right, the list keeps search and place', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  await syncRecipes(page);
  await mainMenu(page).getByRole('link', { name: de.nav.foods }).click();
  await expect(detailColumn(page)).toHaveText(fill(de.split.choose, { was: de.split.food }));
  const list = listColumn(page);
  await list.getByLabel(de.foods.search).fill('kohl');
  const links = list.locator('ul.list > li > a');
  await expect.poll(() => links.count()).toBeGreaterThan(3);
  await links.nth(3).scrollIntoViewIfNeeded();
  const before = await list.evaluate((element) => element.scrollTop);
  for (const n of [0, 1, 2, 3]) {
    const link = links.nth(n);
    const name = await link.locator('.name').innerText();
    await link.click();
    await expect(detailColumn(page).getByRole('heading', { name, level: 2 })).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'true');
  }
  await expect(list.getByLabel(de.foods.search)).toHaveValue('kohl');
  expect(await list.evaluate((element) => element.scrollTop)).toBe(before);
});

test('products: a new product made on the right shows in the list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  await mainMenu(page).getByRole('link', { name: de.nav.products }).click();
  await expect(detailColumn(page)).toHaveText(fill(de.split.choose, { was: de.split.product }));
  await listColumn(page).getByRole('link', { name: de.products.new }).click();
  await expect(listColumn(page).getByRole('heading', { name: de.products.title })).toBeVisible();
  await detailColumn(page).getByLabel(de.products.field.name).fill('Zz Spaltenmehl');
  await detailColumn(page).getByRole('button', { name: de.pantry.save }).click();
  const row = listColumn(page).getByRole('link', { name: /Zz Spaltenmehl/ });
  await expect(row).toBeVisible();
  await row.click();
  await expect(
    detailColumn(page).getByRole('heading', { name: 'Zz Spaltenmehl', level: 2 }),
  ).toBeVisible();
  await expect(detailColumn(page).getByRole('link', { name: de.products.edit })).toBeVisible();
  await expect(row).toHaveAttribute('aria-current', 'true');
});

test('the plan uses the whole width', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await login(page);
  await mainMenu(page).getByRole('link', { name: de.nav.plan }).click();
  await expect(page.getByRole('heading', { name: de.plan.title, level: 2 })).toBeVisible();
  // 1600 minus the menu (220) and the padding (2 × 32).
  await expect.poll(async () => (await page.getByRole('main').boundingBox())?.width).toBe(1316);
});
