// Preferences of a person in every browser: „Verträgt nicht“ Haselnuss, saved and still there after reloading; a whole group (M1, M10).
// Every test creates its own person with the project name; the server is shared by all projects.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { sectionTitle } from '../../src/ui/person-preferences.ts';
import { login, syncRecipes, watchErrors } from './helpers.ts';

/** A section of the page, found by its heading (the summary; a details element has no name of its own). */
function section(page: Page, title: string) {
  return page.locator('details').filter({ has: page.locator('summary', { hasText: title }) });
}

test('a person without account cannot eat hazelnuts; it stays after reloading', async ({
  page,
}) => {
  const name = `Testkind-${test.info().project.name}`;
  await login(page);
  // The foods to pick come from the device, with the recipes.
  await syncRecipes(page);
  const created = await page.request.post('/api/people', { data: { name } });
  expect(created.status()).toBe(201);
  const errors = watchErrors(page);
  await page.goto('/einstellungen/personen');
  const row = page.getByRole('listitem').filter({ hasText: name });
  await row.getByRole('button', { name: de.people.preferences }).click();
  await expect(
    page.getByRole('heading', { name: fill(de.people.preferencesOf, { name }) }),
  ).toBeVisible();

  // Sections start closed (U26): open them before filling in.
  const never = section(page, de.people.intolerances);
  await never.locator(':scope > summary').click();
  await expect(never).toContainText(de.people.intolerancesHint);
  await never.getByLabel(de.people.searchFood).fill('Haselnu');
  await never.getByRole('button', { name: 'Haselnuss', exact: true }).click();
  await expect(never.getByRole('list', { name: de.people.intolerances })).toContainText(
    'Haselnuss',
  );
  await expect(never.locator(':scope > summary')).toHaveText(
    sectionTitle(de.people.intolerances, 1),
  );
  await section(page, de.people.groups).locator(':scope > summary').click();
  await page.getByRole('checkbox', { name: de.allergens.schalenfruechte }).check();
  await page.getByLabel(de.people.diet).selectOption({ label: de.people.diets.vegetarian });
  await page.getByRole('button', { name: de.people.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.people.saved })).toBeVisible();

  await page.reload();
  await page
    .getByRole('listitem')
    .filter({ hasText: name })
    .getByRole('button', { name: de.people.preferences })
    .click();
  const again = section(page, de.people.intolerances);
  await expect(again.locator(':scope > summary')).toHaveText(
    sectionTitle(de.people.intolerances, 1),
  );
  await again.locator(':scope > summary').click();
  await expect(again.getByRole('list', { name: de.people.intolerances })).toContainText(
    'Haselnuss',
  );
  await expect(page.getByLabel(de.people.diet)).toHaveValue('vegetarian');
  await section(page, de.people.groups).locator(':scope > summary').click();
  await expect(page.getByRole('checkbox', { name: de.allergens.schalenfruechte })).toBeChecked();
  expect(errors).toEqual([]);
});

test('„Abbrechen“ stands right after „Speichern“ in the birthday form (Q8)', async ({ page }) => {
  const name = `Knopfreihe-${test.info().project.name}`;
  await login(page);
  const created = await page.request.post('/api/people', { data: { name } });
  expect(created.status()).toBe(201);
  await page.goto('/einstellungen/personen');
  const row = page.getByRole('listitem').filter({ hasText: name });
  await row.getByRole('button', { name: de.people.birthday, exact: true }).click();
  const buttons = row.locator('form.birthday .button-row > *');
  await expect(buttons.nth(0)).toContainText(de.settings.save);
  await expect(buttons.nth(1)).toContainText(de.editor.cancel);
});

test('an empty name keeps the button on and says „Bitte ausfüllen.“ at the field (Q9)', async ({
  page,
}) => {
  await login(page);
  await page.goto('/einstellungen/personen');
  const add = page.getByRole('button', { name: de.people.add });
  await expect(add).toBeEnabled();
  await add.click();
  const field = page.getByLabel(de.people.name, { exact: true });
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(de.findings.too_small)).toBeVisible();
});
