// The evaluation page in every browser: reachable from „Heute“ and, in the Zentrale, from the menu; range buttons; without connection a note instead of numbers (ADR-035).
// The ranking with real purchases is tested in shopping.spec.ts, which owns the one shopping list of the household.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { isZentrale, login } from './helpers.ts';

test('„Heute“ leads to the evaluation, the menu only in the Zentrale', async ({ page }) => {
  await login(page);
  const menu = page.getByRole('navigation', { name: de.nav.label });
  await expect(menu.getByRole('link', { name: de.nav.stats })).toBeVisible({
    visible: isZentrale(page),
  });
  await page.getByRole('main').getByRole('link', { name: de.nav.stats }).click();
  await expect(page).toHaveURL(/\/auswertung$/);
  await expect(page.getByRole('heading', { name: de.stats.title })).toBeVisible();
  await expect(page.getByRole('heading', { name: de.stats.top })).toBeVisible();
});

test('one range is chosen at a time, 30 days at first', async ({ page }) => {
  await login(page);
  await page.goto('/auswertung');
  const range = (name: string) => page.getByRole('button', { name });
  await expect(range(de.stats.range['30d'])).toHaveAttribute('aria-pressed', 'true');
  for (const name of [de.stats.range['90d'], de.stats.range.all, de.stats.range.year]) {
    await range(name).click();
    await expect(range(name)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('button[aria-pressed="true"]')).toHaveCount(1);
  }
  await expect(page.getByText(de.recipes.loading)).toHaveCount(0);
});

test('without connection the page says that it needs one', async ({ page, context }) => {
  await login(page);
  await page.goto('/auswertung');
  await expect(page.getByRole('button', { name: de.stats.range['30d'] })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(de.stats.needOnline)).toBeVisible();
  await expect(page.getByRole('button', { name: de.stats.range['30d'] })).toHaveCount(0);
  await context.setOffline(false);
});

test('the four views switch, the year moves back, and an empty year says so', async ({ page }) => {
  await login(page);
  await page.goto('/auswertung');
  const tab = (name: string) => page.getByRole('tab', { name });
  await expect(tab(de.stats.tab.top)).toHaveAttribute('aria-selected', 'true');
  for (const name of [de.stats.tab.calendar, de.stats.tab.byMonth, de.stats.tab.spend]) {
    await tab(name).click();
    await expect(tab(name)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
  }
  const year = new Date().getFullYear();
  await expect(page.getByText(fill(de.stats.year, { jahr: year }))).toBeVisible();
  await expect(page.getByRole('button', { name: de.stats.yearNext })).toBeDisabled();
  await page.getByRole('button', { name: de.stats.yearPrev }).click();
  await expect(page.getByText(fill(de.stats.year, { jahr: year - 1 }))).toBeVisible();
  await expect(page.getByText(de.stats.emptyYear)).toBeVisible();
});
