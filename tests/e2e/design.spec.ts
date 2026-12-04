// Tap targets after the design step: every visible button and field is at least 44 px high at 390 px width (P22, step U1).
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPlanEntry,
  createRecipe,
  dayInBrowser,
  login,
  syncPlan,
  syncRecipes,
} from './helpers.ts';

/** Heights of all visible buttons and inputs in `main`, measured once the page is still. */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const small: string[] = [];
    for (const element of document.querySelectorAll('main button, main input')) {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue;
      if (box.height < 44) {
        const name = element.getAttribute('aria-label') ?? element.textContent.trim();
        small.push(
          `${element.tagName.toLowerCase()} "${name}" ${String(Math.round(box.height))}px`,
        );
      }
    }
    return small;
  });
}

test('buttons and fields stay at least 44 px high on Heute, recipe and plan', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const title = `Gestaltung ${test.info().project.name}`;
  const recipeId = await createRecipe(page, {
    title,
    ingredients: [{ amount: 200, unit: 'g', name: 'Mehl' }],
    steps: ['Alles verrühren.'],
  });
  await createPlanEntry(page, { date: await dayInBrowser(page, 0), recipeId });
  await syncRecipes(page);
  await syncPlan(page);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: de.today.planTitle })).toBeVisible();
  await expect.poll(() => smallTargets(page)).toEqual([]);

  await page.goto(`/rezepte/${recipeId}`);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect.poll(() => smallTargets(page)).toEqual([]);

  await page.goto('/plan');
  await expect(
    page.getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.plan }) }),
  ).toBeVisible();
  await expect.poll(() => smallTargets(page)).toEqual([]);
});
