// Tips on buttons: mouse rest, Tab and Escape, the switch under „Ich“; the text for screen readers stays (P29, ADR-050).
import { expect, test, type Page } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { login } from './helpers.ts';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'chrome', 'mouse and keyboard: chrome only');
});

/** Presses Tab until „Einlagern“ has the focus. */
async function tabToStockIn(page: Page): Promise<void> {
  const stockIn = page.getByRole('link', { name: de.pantry.stockIn });
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press('Tab');
    if (await stockIn.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('„Einlagern“ never got the focus.');
}

test('a tip shows on mouse rest and on Tab, Escape closes it', async ({ page }) => {
  await login(page);
  await page.goto('/vorrat');
  const stockIn = page.getByRole('link', { name: de.pantry.stockIn });
  await expect(stockIn).toHaveAccessibleDescription(de.tips.pantry.stockIn);

  await stockIn.hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toHaveText(de.tips.pantry.stockIn);
  await page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);

  await tabToStockIn(page);
  await expect(tooltip).toHaveText(de.tips.pantry.stockIn);
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
});

test('the switch under „Ich“ turns tips off on this device, the description stays', async ({
  page,
}) => {
  await login(page);
  await page.goto('/ich');
  const box = page.getByLabel(de.me.tips);
  await expect(box).toBeChecked();
  await box.uncheck();

  const nav = page.getByRole('navigation', { name: de.nav.label });
  await nav.getByRole('link', { name: de.nav.pantry }).click();
  await tabToStockIn(page);
  const stockIn = page.getByRole('link', { name: de.pantry.stockIn });
  await expect(stockIn).toHaveAccessibleDescription(de.tips.pantry.stockIn);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  // Kept on the device: still off after loading the app again.
  await page.goto('/ich');
  await expect(page.getByLabel(de.me.tips)).not.toBeChecked();
  await page.goto('/vorrat');
  await tabToStockIn(page);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
});
