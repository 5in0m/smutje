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

// A service worker would answer in WebKit before `page.route` sees the request.
test.describe('failure (Q8)', () => {
  test.use({ serviceWorkers: 'block' });

  test('a note that cannot be saved stays in the dialog with its text and a message (Q8)', async ({
    page,
  }) => {
    let refuse = true;
    // Registered before the first page load (WebKit ignores a later route).
    await page.route('**/api/recipes/*/notes', (route) =>
      refuse ? route.fulfill({ status: 500, json: { error: 'failed' } }) : route.continue(),
    );
    await login(page);
    const id = await createRecipe(page, {
      title: `Notizfehler ${test.info().project.name}`,
      steps: ['Zwiebeln anbraten.'],
    });
    await syncRecipes(page);
    await page.goto(`/rezepte/${id}`);

    await page.getByRole('button', { name: `${de.notes.stepAdd} 1` }).click();
    const field = page.getByRole('textbox', { name: de.notes.stepAdd });
    await field.fill('Geht nicht durch');
    await page.getByRole('button', { name: de.notes.save }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(de.errors.network);
    await expect(field).toHaveValue('Geht nicht durch');

    // With the connection back the same text can be saved.
    refuse = false;
    await page.getByRole('button', { name: de.notes.save }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByText('Geht nicht durch')).toBeVisible();
  });
});
