// Photos at pantry items in every browser, without AI: a made-up JPEG drawn by the browser itself goes to an item and is still shown after a reload; a photo alone makes a stock-in line (ADR-038).
// Every test makes its own names from the project name; the server is shared by all projects.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPantryItem,
  login,
  ownFood,
  syncPantry,
  syncRecipes,
  watchErrors,
} from './helpers.ts';
import { codeFor, swBlocked, withoutCamera } from './scan-helpers.ts';

const project = () => test.info().project.name;

/** A small invented JPEG, drawn on a canvas in the page; no photo from outside. */
async function madeUpJpeg(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    const context = canvas.getContext('2d');
    if (context !== null) {
      context.fillStyle = '#c33';
      context.fillRect(0, 0, 300, 200);
      context.fillStyle = '#3c3';
      context.fillRect(100, 50, 100, 100);
    }
    const url = canvas.toDataURL('image/jpeg', 0.9);
    return url.slice(url.indexOf(',') + 1);
  });
  return { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') };
}

/** The photo shown in the editor, once it has loaded from the server. */
async function expectPhotoShown(page: Page): Promise<void> {
  const image = page.getByRole('img', { name: de.photo.take });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBe(300);
}

test('a photo at a pantry item is shown again after a reload', async ({ page }) => {
  const name = `Testpilze-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const id = await createPantryItem(page, { name });
  await syncPantry(page);

  await page.goto(`/vorrat/${id}/bearbeiten`);
  await expect(page.getByRole('heading', { name: de.pantry.title, level: 2 })).toBeVisible();
  await page.locator('input[name="photo"]').setInputFiles(await madeUpJpeg(page));
  await expectPhotoShown(page);
  // Without AI there is no „Was ist das?“.
  await expect(page.getByRole('button', { name: de.photo.suggest })).toHaveCount(0);
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page).toHaveURL(/\/vorrat$/);

  // A full page load: the photo comes from the server again, not from the page in memory.
  await page.goto(`/vorrat/${id}/bearbeiten`);
  await expectPhotoShown(page);
  expect(errors).toEqual([]);
});

test('a photo alone becomes a stock-in line with its photo', async ({ page }) => {
  const name = `Testkohl-${project()}`;
  await withoutCamera(page);
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);

  await page.goto('/vorrat/einlagern');
  await page
    .locator('input[name="line-photo"]')
    .first()
    .setInputFiles(await madeUpJpeg(page));
  const row = page.getByRole('listitem').filter({ has: page.locator('input[name="line-name"]') });
  await expect(row.getByRole('img', { name: de.photo.take })).toBeVisible();
  await row.locator('input[name="line-name"]').fill(name);
  await page.getByRole('button', { name: fill(de.stockIn.book, { n: 1 }) }).click();
  await expect(page).toHaveURL(/\/vorrat$/);

  await page.getByRole('link', { name: new RegExp(name) }).click();
  await expectPhotoShown(page);
  expect(errors).toEqual([]);
});

// Q5: „Was ist das?“ → „Übernehmen“ fills empty fields only; with a chosen product the amount stands in packs and is saved.
test.describe('Foto-Vorschlag übernehmen', () => {
  // Without the service worker every request of the page reaches `page.route`, also in WebKit.
  test.use({ serviceWorkers: 'block' });

  /** AI with images on, and an invented suggestion of 1 kg for every photo. */
  async function fakeSuggestion(page: Page, name: string, foodId: string): Promise<void> {
    await page.route('**/api/ai/status', (route) =>
      route.fulfill({
        json: { enabled: true, images: true, budgetEur: 5, spentMicroUsd: 0, month: '2026-11' },
      }),
    );
    await page.route('**/api/photos/*/suggest', (route) =>
      route.fulfill({
        json: {
          items: [{ name, foodId, via: 'ai', amount: 1, unit: 'kg', locationId: 'vorratsschrank' }],
          ai: { used: true, costMicroUsd: 0 },
        },
      }),
    );
  }

  for (const how of ['click', 'tap'] as const) {
    test(`without a product the suggestion fills name, food, amount and unit (${how})`, async ({
      page,
      hasTouch,
    }) => {
      test.skip(how === 'tap' && !hasTouch, 'tap only in the projects with touch');
      const food = `Testgrieß-${project()}`;
      await login(page);
      const foodId = await ownFood(page, food);
      await fakeSuggestion(page, `Grieß lose ${project()}`, foodId);
      const errors = watchErrors(page);
      await syncRecipes(page);
      await syncPantry(page);

      await page.goto('/vorrat/neu');
      await page.locator('input[name="photo"]').setInputFiles(await madeUpJpeg(page));
      await expectPhotoShown(page);
      await page.getByRole('button', { name: de.photo.suggest }).click();
      const apply = page.getByRole('button', { name: de.photo.apply });
      await expect(apply).toBeVisible();
      await apply[how]();

      await expect(page.getByLabel(de.pantry.field.name)).toHaveValue(`Grieß lose ${project()}`);
      await expect(page.getByLabel(de.pantry.field.food)).toHaveValue(food);
      await expect(page.getByLabel(de.pantry.field.amount)).toHaveValue('1');
      await expect(page.getByLabel(de.pantry.field.unit)).toHaveValue('kg');
      expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
    });

    test(`with a chosen product the amount stands in packs and is saved (${how})`, async ({
      page,
      hasTouch,
    }) => {
      test.skip(how === 'tap' && !hasTouch, 'tap only in the projects with touch');
      const product = `Testmehl-${project()}-${how}`;
      await login(page);
      const created = await page.request.post('/api/products', {
        data: {
          product: {
            name: product,
            eans: [codeFor(how === 'click' ? 6 : 7)],
            pack: { amount: 500, unit: 'g' },
          },
          cents: 119,
        },
      });
      expect(created.status()).toBe(201);
      await fakeSuggestion(page, 'Mehl', 'mehl');
      const errors = watchErrors(page);
      await syncRecipes(page);
      await syncPantry(page);

      await page.goto('/vorrat/neu');
      await page.getByLabel(de.pantry.field.product).selectOption({ label: product });
      await page.locator('input[name="photo"]').setInputFiles(await madeUpJpeg(page));
      await expectPhotoShown(page);
      await page.getByRole('button', { name: de.photo.suggest }).click();
      const apply = page.getByRole('button', { name: de.photo.apply });
      await expect(apply).toBeVisible();
      await apply[how]();

      // 1 kg in packs of 500 g: two packs, the name of the product stays.
      const packs = page.getByLabel(fill(de.pantry.field.packs, { einheit: 'Packungen' }));
      await expect(packs).toHaveValue('2');
      await expect(page.getByLabel(de.pantry.field.name)).toHaveValue(product);
      await page.getByRole('button', { name: de.pantry.save }).click();
      await expect(page).toHaveURL(/\/vorrat$/);
      await expect(page.getByRole('link', { name: new RegExp(product) })).toContainText(
        '2 Packungen à 500 g',
      );
      expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
    });
  }
});
