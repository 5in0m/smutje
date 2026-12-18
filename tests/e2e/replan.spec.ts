// „Umplanen“ in every browser: replan Monday with „Pizza essen gehen“, apply the first variant, undo brings the plan back (M5, ADR-019).
// Each project and each repetition replans its own week far ahead, so that the shared server's other tests do not take its places.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPlanEntry,
  createRecipe,
  dayInBrowser,
  entrySettings,
  login,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const PROJECTS = ['chrome', 'firefox', 'safari', 'tablet', 'phone-safari', 'phone-chrome'];
const project = () => test.info().project.name;

test('replan Monday with a free text, apply the first variant and undo', async ({ page }) => {
  const run = test.info().repeatEachIndex;
  const title = `Lasagne-${project()}-r${String(run)}`;
  const offset = 600 + 14 * (PROJECTS.length * run + Math.max(0, PROJECTS.indexOf(project())));
  await login(page);
  const recipeId = await createRecipe(page, { title, totalMinutes: 10 });
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${await dayInBrowser(page, offset)}`);
  const days = await page
    .locator('section.day[data-day]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-day') ?? ''));
  const [monday = '', tuesday = ''] = days;
  await createPlanEntry(page, { date: monday, recipeId });
  await syncPlan(page, `/plan?tag=${monday}`);
  const errors = watchErrors(page);
  const cell = (date: string) => page.locator(`[data-day="${date}"] [data-meal="abend"]`);
  await expect(cell(monday)).toContainText(title);

  await entrySettings(cell(monday), title).click();
  await page.getByRole('button', { name: de.replan.button }).click();
  const sheet = page.getByRole('dialog', { name: fill(de.replan.title, { title }) });
  await sheet.getByRole('button', { name: de.replan.replace, exact: true }).click();
  await sheet.getByLabel(de.replan.replaceText).fill('Pizza essen gehen');
  await sheet.locator('form').getByRole('button', { name: de.replan.replace }).click();
  // An answer without variants shows a message instead; name it rather than wait for the heading.
  const said = sheet.locator('p.message');
  await expect(sheet.getByRole('heading', { name: de.replan.variants }).or(said)).toBeVisible();
  await expect(said).toHaveCount(0);
  await expect(sheet.getByRole('heading', { name: de.replan.variants })).toBeVisible();
  const first = sheet.locator('.variant').first();
  await expect(first).toContainText(de.replan.variantMove);
  await expect(first).toContainText(de.replan.cost0);
  await first.click();

  const review = page.getByRole('dialog', { name: de.proposal.title });
  await expect(review.getByRole('checkbox')).toHaveCount(2);
  await review.getByRole('button', { name: fill(de.proposal.apply, { n: 2 }) }).click();
  await expect(review).toBeHidden();
  await expect(sheet).toBeHidden();
  const applied = page.getByRole('status').filter({
    hasText: fill(de.proposal.applied, { n: 2 }),
  });
  await expect(applied).toBeVisible();
  await expect(cell(monday)).toContainText('Pizza essen gehen');
  await expect(cell(tuesday)).toContainText(title);

  await applied.getByRole('button', { name: de.undo.undo }).click();
  await expect(cell(monday)).toContainText(title);
  await expect(cell(monday)).not.toContainText('Pizza essen gehen');
  await expect(cell(tuesday)).not.toContainText(title);
  expect(errors).toEqual([]);
});
