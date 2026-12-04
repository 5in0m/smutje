// „Mit eigenem Chat planen“ in every browser: open the page from „Planen lassen“, choose a place, copy the text (the clipboard is blocked, so the text stands in the field),
// paste a fixed answer naming a recipe of the test, see the review „Aus einem Chat eingefügt“ and apply; no chat is called (Z4, ADR-037).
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

// Without the service worker every request reaches the server directly.
test.use({ serviceWorkers: 'block' });

test('copy the text, paste an answer, see the review and apply it', async ({ page }) => {
  // No clipboard in the test: copying fails and the text is marked in a read-only field.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('blocked')) },
      configurable: true,
    });
  });
  await login(page);
  const errors = watchErrors(page);
  const title = `Linsentopf-${project()}`;
  const recipeId = await createRecipe(page, { title, totalMinutes: 25 });
  const date = await dayInBrowser(page, 1000 + 14 * Math.max(0, PROJECTS.indexOf(project())));
  await syncRecipes(page);
  await syncPlan(page);

  await page.getByRole('button', { name: de.plan.autoPlan }).click();
  await page.getByRole('link', { name: de.chat.entry }).click();
  await expect(page.getByRole('heading', { name: de.chat.title })).toBeVisible();
  await expect(page.getByText(de.chat.privacy)).toBeVisible();

  const places = page.getByRole('group', { name: de.chat.step1 }).getByRole('checkbox');
  await expect(places.first()).toBeChecked();
  await page.getByRole('button', { name: de.chat.copy }).click();
  const text = page.getByRole('textbox', { name: de.chat.step2 });
  await expect(text).toHaveValue(/smutje\.plan-proposal/);
  // The shared test server holds many recipes; ours need not be among the best 150 (limit tested in chat.test.ts).

  const reply = JSON.stringify({
    format: 'smutje.plan-proposal',
    version: 1,
    comment: 'Linsen sind schnell gemacht.',
    changes: [{ op: 'add', date, mealId: 'abend', recipeId, reason: 'Geht schnell.' }],
  });
  const answer = page.getByRole('textbox', { name: de.chat.answer });
  await answer.fill('Gern!\n```json\n{ "kaputt": }\n```');
  await page.getByRole('button', { name: de.chat.preview }).click();
  await expect(page.getByRole('alert')).toHaveText(de.chat.error['bad-json']);

  await answer.fill(`Gern!\n\`\`\`json\n${reply}\n\`\`\`\nGuten Appetit!`);
  await page.getByRole('button', { name: de.chat.preview }).click();
  const dialog = page.getByRole('dialog', { name: de.proposal.title });
  await expect(dialog.getByText('Aus einem Chat eingefügt')).toBeVisible();
  await expect(dialog.getByText('Geht schnell.')).toBeVisible();
  await dialog.getByRole('button', { name: fill(de.proposal.apply, { n: 1 }) }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(fill(de.proposal.applied, { n: 1 }))).toBeVisible();

  await syncPlan(page, `/plan?tag=${date}`);
  await expect(page.locator(`[data-day="${date}"] [data-meal="abend"]`)).toContainText(title);
  // Besides the blocked service worker, only the 422 for the broken JSON on purpose is expected.
  const expected = /Service Worker registration blocked|\bwaiting\b|status of 422/;
  expect(errors.filter((error) => !expected.test(error))).toEqual([]);
});
