// „Nach dem Kochen notieren“ in every browser: the browser fakes the AI's preview (the invented answer notes-half.json, never a real AI);
// accepting one of two changes and „Übernehmen“ go to the real server; „Als Notiz speichern“ works without AI (N2, ADR-020, ADR-029).
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  aiNoteChangesSchema,
  applyNoteChanges,
  toNoteChanges,
} from '../../src/domain/ai/note-tasks.ts';
import { buildFoodIndex } from '../../src/domain/foods/match.ts';
import { recipeResponse } from '../../src/domain/contract/recipes.ts';
import type { RecipeDraft } from '../../src/domain/model/schema.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { createRecipe, login, syncRecipes, watchErrors } from './helpers.ts';

const ANSWER = aiNoteChangesSchema.parse(
  JSON.parse(
    readFileSync(
      new URL('../../src/importers/ai/fixtures/notes-half.json', import.meta.url),
      'utf8',
    ),
  ),
);

// Without the service worker every request of the page reaches `page.route`, also in WebKit.
test.use({ serviceWorkers: 'block' });

async function readRecipe(page: Page, id: string) {
  return recipeResponse.parse(await (await page.request.get(`/api/recipes/${id}`)).json());
}

/** The AI counts as set up, and the preview answers what the server would build from notes-half.json. */
async function fakeAi(page: Page, id: string): Promise<void> {
  await page.route('**/api/ai/status', (route) =>
    route.fulfill({
      json: { enabled: true, images: false, budgetEur: 5, spentMicroUsd: 0, month: '2026-11' },
    }),
  );
  const { recipe, version } = await readRecipe(page, id);
  const before: RecipeDraft = { ...recipe };
  delete (before as Partial<typeof recipe>).id;
  delete (before as Partial<typeof recipe>).status;
  const { changes, dropped } = toNoteChanges(ANSWER, before);
  const after = applyNoteChanges(before, changes, buildFoodIndex([]));
  await page.route(`**/api/recipes/${id}/notes/preview`, (route) =>
    route.fulfill({ json: { ok: true, version, changes, dropped, before, after } }),
  );
}

test('accept one of two changes and take it over; save a text as note', async ({ page }) => {
  const tag = test.info().project.name;
  await login(page);
  const errors = watchErrors(page);
  const id = await createRecipe(page, {
    title: `Notizkuchen ${tag}`,
    ingredients: [
      { name: 'Mehl', amount: 100, unit: 'g' },
      { name: 'Äpfel', amount: 1, unit: 'stueck' },
      { name: 'Zucker', amount: 50, unit: 'g' },
    ],
    steps: ['Teig rühren.', 'Äpfel schneiden.', 'Backen.'],
  });
  await syncRecipes(page);
  await fakeAi(page, id);
  await page.goto(`/rezepte/${id}`);

  await page.getByRole('button', { name: de.cookNotes.button }).click();
  await page
    .getByRole('textbox', { name: de.cookNotes.title })
    .fill('Die Hälfte Zucker reicht, 10 Minuten länger im Ofen.');
  await page.getByRole('button', { name: de.cookNotes.ask }).click();

  const cards = page.locator('.cards li');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(1)).toContainText(fill(de.cookNotes.kind.stepNote, { n: 3 }));
  await cards.nth(0).getByRole('button', { name: de.cookNotes.accept }).click();
  await cards.nth(1).getByRole('button', { name: de.cookNotes.reject }).click();
  await page.getByRole('button', { name: fill(de.cookNotes.apply, { n: 1 }) }).click();
  await expect(page.getByRole('status').filter({ hasText: de.cookNotes.applied })).toBeVisible();

  const changed = await readRecipe(page, id);
  expect(changed.recipe.ingredients[2]?.amount).toBe(25);
  expect(changed.recipe.stepNotes).toBeUndefined();

  await page.getByRole('button', { name: de.cookNotes.button }).click();
  await page.getByRole('textbox', { name: de.cookNotes.title }).fill('Mit Vanillesoße.');
  await page.getByRole('button', { name: de.cookNotes.saveNote }).click();
  await expect(page.getByText(/\d\d\.\d\d\.\d{4}: Mit Vanillesoße\./)).toBeVisible();
  expect((await readRecipe(page, id)).recipe.kitchenNotes).toMatch(/: Mit Vanillesoße\.$/);
  // Only the messages of the blocked service worker itself are expected.
  const swBlocked = /Service Worker registration blocked|\bwaiting\b/;
  expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
});
