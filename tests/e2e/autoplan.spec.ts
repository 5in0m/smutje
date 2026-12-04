// „Planen lassen“ in every browser: choose two free places, plan, untick one change, apply, one entry stands in the plan (M4, ADR-019).
// Each project plans its own week far ahead, so that the shared server's other tests do not take its places.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createRecipe,
  dayInBrowser,
  login,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const PROJECTS = ['chrome', 'firefox', 'safari', 'tablet', 'phone-safari', 'phone-chrome'];
const project = () => test.info().project.name;

test('choose two places, plan, untick one and apply', async ({ page }) => {
  await login(page);
  // A recipe that nothing rules out: quick and without foods.
  await createRecipe(page, { title: `Schnelle Brotzeit-${project()}`, totalMinutes: 10 });
  const offset = 400 + 14 * Math.max(0, PROJECTS.indexOf(project()));
  const day = await dayInBrowser(page, offset);
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${day}`);
  const errors = watchErrors(page);

  const days = await page
    .locator('section.day[data-day]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-day') ?? ''));
  const [first = '', second = ''] = days;
  const cell = (date: string) => page.locator(`[data-day="${date}"] [data-meal="abend"]`);
  await expect(cell(first).getByRole('listitem')).toHaveCount(0);
  await expect(cell(second).getByRole('listitem')).toHaveCount(0);

  await page.getByRole('button', { name: de.plan.autoPlan }).click();
  await page.getByRole('button', { name: de.plan.autoPick }).click();
  await expect(page.getByText(de.plan.autoPickHint)).toBeVisible();
  await cell(first).getByRole('checkbox').check();
  await cell(second).getByRole('checkbox').check();
  await page.getByRole('button', { name: fill(de.plan.autoRun, { n: 2 }) }).click();

  const dialog = page.getByRole('dialog', { name: de.proposal.title });
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);
  await dialog.getByRole('checkbox').first().uncheck();
  await dialog.getByRole('button', { name: fill(de.proposal.apply, { n: 1 }) }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(fill(de.proposal.applied, { n: 1 }))).toBeVisible();

  await expect(cell(first).getByRole('listitem')).toHaveCount(0);
  await expect(cell(second).getByRole('listitem')).toHaveCount(1);
  expect(errors).toEqual([]);
});
