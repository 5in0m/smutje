// Position and size of the menu on phone and computer, colours of both modes, calm pattern pages at 320 and 390 px (ARCHITECTURE.md §8, ADR-050).
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPantryItem,
  createRecipe,
  isZentrale,
  login,
  mainMenu,
  syncPantry,
  syncRecipes,
} from './helpers.ts';
import { expectTidyLayout } from './layout.ts';

const phones = ['phone-safari', 'phone-chrome'];

test('on the phone the menu sits flush at the bottom with large targets', async ({ page }) => {
  test.skip(!phones.includes(test.info().project.name), 'phones only');
  await login(page);
  const nav = page.getByRole('navigation', { name: de.nav.label });
  const height = page.viewportSize()?.height ?? 0;
  await expect
    .poll(async () => {
      const box = await nav.boundingBox();
      return box === null ? -1 : Math.abs(box.y + box.height - height);
    })
    .toBeLessThanOrEqual(1);
  for (const link of await nav.getByRole('link').all()) {
    const box = await link.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
});

test('on the computer the menu stands on the left', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only');
  await login(page);
  const nav = page.getByRole('navigation', { name: de.nav.label });
  await expect.poll(async () => (await nav.boundingBox())?.x).toBe(0);
  await expect.poll(async () => (await nav.boundingBox())?.width).toBe(220);
});

test('light and dark page colour', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only');
  await login(page);
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(background).toBe('rgb(245, 247, 242)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(background).toBe('rgb(15, 26, 20)');
});

const tidyPages = [
  '/',
  '/plan',
  '/vorrat',
  '/ich',
  '/einkauf',
  '/rezepte',
  '/lebensmittel',
  '/haushaltsartikel',
  '/produkte',
  '/einstellungen',
];
const tidySizes = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
];

for (const size of tidySizes) {
  test(`at ${String(size.width)} px all pages stay calm (U8, U9)`, async ({ page }) => {
    test.skip(!['chrome', 'phone-safari'].includes(test.info().project.name), 'chrome, iPhone');
    await page.setViewportSize(size);
    await login(page);
    for (const path of tidyPages) {
      await page.goto(path);
      await expect(page.locator('main h2').first()).toBeVisible();
      await expectTidyLayout(page);
    }
  });
}

test('a tapped field at the page end moves up and the menu steps aside while typing', async ({
  page,
}) => {
  await login(page);
  const title = `Tipp ${test.info().project.name}`;
  const ingredients = Array.from({ length: 15 }, (_, i) => ({
    amount: i + 1,
    unit: 'g',
    name: `Zutat ${String(i + 1)}`,
  }));
  const id = await createRecipe(page, { title, ingredients });
  await syncRecipes(page);
  await page.goto(`/rezepte/${id}/bearbeiten`);
  const field = page.locator('textarea[name="notes"]');
  await expect(field).toBeVisible();
  await field.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  const html = page.locator('html');
  if (isZentrale(page)) {
    const before = await page.evaluate(() => window.scrollY);
    await field.click();
    await expect(html).not.toHaveAttribute('data-typing', /.*/);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    return;
  }
  await field.tap();
  await expect(html).toHaveAttribute('data-typing', '');
  await expect(mainMenu(page)).toBeHidden();
  await expect
    .poll(async () => (await field.boundingBox())?.y ?? Number.POSITIVE_INFINITY)
    .toBeLessThanOrEqual(120);
  await field.blur();
  await expect(html).not.toHaveAttribute('data-typing', /.*/);
  await expect(mainMenu(page)).toBeVisible();
});

test('the "abgeglichen" line does not push the list down (X9)', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  await login(page);
  await createPantryItem(page, { name: 'Zwiebeln', locationId: 'vorratsschrank' });
  await syncPantry(page);
  // A reload clears the "abgeglichen" line, so the first measure is taken without it.
  await page.reload();
  const first = page.getByRole('listitem').first();
  await expect(first).toBeVisible();
  const top = async (): Promise<number> => (await first.boundingBox())?.y ?? Number.NaN;
  await expect.poll(top).not.toBeNaN();
  const before = await top();

  await page
    .getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.pantry }) })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: fill(de.sync.done, { area: de.sync.areas.pantry }) }),
  ).toBeVisible();
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});
