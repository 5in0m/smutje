// Login, logout, a failed login and the logo, festive on „Heute“ by date, in every browser of the matrix (ADR-004, ADR-021, ADR-069), festive logo per occasion by date.
import { expect, test, type Locator } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { OCCASIONS } from '../../src/ui/occasion-logo.ts';
import { login, openMe } from './helpers.ts';

test('log in and out', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: de.today.planTitle })).toBeVisible();
  await openMe(page);
  await page.getByRole('button', { name: de.settings.logout }).click();
  await expect(page.getByRole('heading', { name: de.login.title })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(de.title);
  // The session is gone, also after a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: de.login.title })).toBeVisible();
});

test('the tab title is neutral before sign-in and the app name after', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: de.login.title })).toBeVisible();
  await expect(page).toHaveTitle(de.login.title);
  await login(page);
  await expect(page).toHaveTitle(de.title);
});

test('a wrong password shows a message', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(de.login.login).fill(`falsch-${test.info().project.name}`);
  await page.getByLabel(de.login.password, { exact: true }).fill('ganz-falsches-passwort');
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(page.getByRole('alert')).toHaveText(de.login.failed);
});

/** The logo has loaded and stands at its fixed size. */
async function expectLogo(logo: Locator, size: number): Promise<void> {
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  // Rounded to whole pixels: Firefox reports 159.99998 for 160.
  const box = async () => {
    const found = await logo.boundingBox();
    return found && { width: Math.round(found.width), height: Math.round(found.height) };
  };
  await expect.poll(box).toEqual({ width: size, height: size });
}

test('the logo stands large on the login page and small on Heute', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-15T12:00:00')); // a day without occasion, so the test does not depend on the date (ADR-069)
  await page.goto('/');
  await expect(page.getByRole('heading', { name: de.login.title })).toBeVisible();
  const logo = page.getByRole('img', { name: de.brand.logo });
  await expectLogo(logo, 160);
  // The picture is round with transparent corners, no inset ring any more (ADR-055).
  const inset = () => logo.evaluate((img) => parseFloat(getComputedStyle(img).paddingTop));
  expect(await inset()).toBe(0);
  await login(page);
  await expectLogo(page.getByRole('img', { name: de.brand.logo }), 40);
  expect(await inset()).toBe(0);
});

test('Heute shows the festive logo in Advent', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-07T12:00:00'));
  await login(page);
  const logo = page.getByRole('img', { name: de.brand.occasions.advent });
  await expectLogo(logo, 40);
  await expect(logo).toHaveAttribute('src', '/anlass/advent-320.png');
});

for (const { id, from } of OCCASIONS) {
  test(`Heute shows the festive logo on ${id}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(`2027-${from}T12:00:00`));
    await login(page);
    const logo = page.getByRole('img', { name: de.brand.occasions[id], exact: true });
    await expectLogo(logo, 40);
    await expect(logo).toHaveAttribute('src', `/anlass/${id}-320.png`);
  });
}

test('the logo file has transparent corners and a whole lighthouse tip', async ({ page }) => {
  await page.goto('/');
  const alpha = await page.evaluate(async () => {
    const img = new Image();
    img.src = '/logo-320.png';
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(img, 0, 0);
    const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    return { corner: at(0, 0), middle: at(160, 160), tip: at(160, 12) };
  });
  expect(alpha.corner[3]).toBe(0);
  expect(alpha.middle[3]).toBe(255);
  expect(alpha.tip[3]).toBe(255);
  expect((alpha.tip[0] ?? 0) + (alpha.tip[1] ?? 0) + (alpha.tip[2] ?? 0)).toBeGreaterThan(60);
});

test('every festive logo file loads at 320 px', async ({ page }) => {
  await page.goto('/');
  for (const { id } of OCCASIONS) {
    const width = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth;
    }, `/anlass/${id}-320.png`);
    expect(width, id).toBe(320);
  }
});
