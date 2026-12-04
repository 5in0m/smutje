// Photos at pantry items in every browser, without AI: a made-up JPEG drawn by the browser itself goes to an item and is still shown after a reload; a photo alone makes a stock-in line (ADR-038).
// Every test makes its own names from the project name; the server is shared by all projects.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { createPantryItem, login, syncPantry, watchErrors } from './helpers.ts';
import { withoutCamera } from './scan-helpers.ts';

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
