// Cooking notes in every browser: a note on a step and „Unsere Notizen“ are saved, survive a reload and show on the cook page (N1, ADR-020).
import { expect, test } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { createRecipe, login, syncRecipes, watchErrors } from './helpers.ts';

test('a note on a step and the kitchen notes stay after reloading', async ({ page }) => {
  const tag = test.info().project.name;
  await login(page);
  const errors = watchErrors(page);
  const id = await createRecipe(page, {
    title: `Notizsuppe ${tag}`,
    steps: ['Zwiebeln anbraten.', 'Köcheln lassen.'],
  });
  await syncRecipes(page);
  await page.goto(`/rezepte/${id}`);

  await page.getByRole('button', { name: `${de.notes.stepAdd} 2` }).click();
  await page.getByRole('textbox', { name: de.notes.stepAdd }).fill('Bei uns 10 Minuten länger');
  await page.getByRole('button', { name: de.notes.save }).click();
  await expect(page.getByText('Bei uns 10 Minuten länger')).toBeVisible();

  await page.getByRole('button', { name: de.notes.edit }).click();
  await page.getByRole('textbox', { name: de.notes.kitchen }).fill('Mit Brot servieren.');
  await page.getByRole('button', { name: de.notes.save }).click();
  await expect(page.getByText('Mit Brot servieren.')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Bei uns 10 Minuten länger')).toBeVisible();
  await expect(page.getByText('Mit Brot servieren.')).toBeVisible();

  const stored = (await (await page.request.get(`/api/recipes/${id}`)).json()) as {
    recipe: { stepNotes: { step: number; text: string }[]; kitchenNotes: string };
  };
  expect(stored.recipe.stepNotes).toEqual([{ step: 1, text: 'Bei uns 10 Minuten länger' }]);

  await page.goto(`/kochen/rezept/${id}`);
  await expect(page.getByText('Bei uns 10 Minuten länger')).toBeVisible();
  await expect(page.getByText('Mit Brot servieren.')).toBeVisible();
  expect(errors).toEqual([]);
});
