// Household articles (P29, D2): create one under "Drogerie", store it in the pantry without „Haltbar bis“, see it only under „Haushalt“, never find it for a recipe ingredient; add the household places with one tap.
// All projects share one server: each project makes its own article with its name. No console check: an own article has no default, so `/default` answers 404 on purpose.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { discardChanges, leaveDialog, login, syncPantry } from './helpers.ts';

const project = () => test.info().project.name;

test('an article is created, stored without a date and kept out of recipes', async ({ page }) => {
  const name = `Testseife ${project()}`;
  await login(page);

  await page.goto('/haushaltsartikel');
  await expect(page.getByRole('heading', { name: de.household.title, level: 2 })).toBeVisible();
  await page.getByRole('link', { name: de.household.new }).click();
  await page.getByLabel(de.foods.name).fill(name);
  await page.locator('select[name="aisle"]').selectOption({ label: de.aisles.drogerie });
  await expect(page.getByLabel(de.foods.available)).toHaveCount(0);
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await page.getByRole('link', { name: de.household.edit }).click();
  await expect(page.getByLabel(de.foods.name)).toHaveValue(name);

  await page.goto('/haushaltsartikel');
  const group = page.getByRole('region', { name: de.aisles.drogerie });
  await expect(group.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await page.goto('/lebensmittel');
  await page.getByLabel(de.foods.search).fill(name);
  await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(0);

  await page.goto('/vorrat/neu');
  await page.getByLabel(de.pantry.field.name).fill(name);
  await page.getByLabel(de.pantry.field.food).fill(name);
  await page.getByLabel(de.pantry.field.location).selectOption({ label: 'Vorratsschrank' });
  await expect(page.getByLabel(de.pantry.field.bestBefore)).toHaveCount(0);
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();

  const entry = page.getByRole('link', { name: new RegExp(name) });
  await expect(entry).toHaveCount(0);
  await page.getByRole('button', { name: de.household.viewHousehold }).click();
  await expect(entry).toBeVisible();
  await page.getByRole('button', { name: de.household.viewFood }).click();
  await expect(entry).toHaveCount(0);

  await page.goto('/rezepte/neu');
  await page.locator('textarea[name="ingredients"]').fill(`2 ${name}`);
  const foods = page.getByRole('region', { name: de.editor.foods });
  await foods.getByRole('button', { name: new RegExp(`${de.import.foodChange}: `) }).click();
  const choice = foods.getByRole('combobox');
  await choice.fill(name);
  await expect(
    foods.getByRole('option', { name: fill(de.foods.createNamed, { name }) }),
  ).toBeVisible();
  await expect(foods.getByRole('option', { name, exact: true })).toHaveCount(0);
});

test('"Lagerorte anlegen" adds both places and the card is gone', async ({ page }) => {
  test.skip(project() !== 'chrome', 'chrome only: changes the places on the shared server');
  await login(page);
  const current = await page.request.get('/api/settings/household');
  const { settings, version } = (await current.json()) as {
    settings: { locations: { id: string; name: string }[] };
    version: number;
  };
  const without = settings.locations.filter(
    (place) => place.id !== 'bad' && place.id !== 'haushaltsschrank',
  );
  const removed = await page.request.put('/api/settings/household', {
    data: { settings: { ...settings, locations: without }, version },
  });
  expect(removed.status()).toBe(200);

  await syncPantry(page);
  await page.getByRole('button', { name: de.household.viewHousehold }).click();
  await expect(page.getByText(de.household.locationsHint)).toBeVisible();
  await page.getByRole('button', { name: de.household.locationsAdd }).click();
  await expect(page.getByText(de.household.locationsHint)).toHaveCount(0);

  const after = await page.request.get('/api/settings/household');
  const ids = (
    (await after.json()) as { settings: { locations: { id: string }[] } }
  ).settings.locations.map((place) => place.id);
  expect(ids).toEqual(expect.arrayContaining(['bad', 'haushaltsschrank']));
});

test('the household article editor asks before leaving with unsaved changes (Q6)', async ({
  page,
}) => {
  await login(page);
  await page
    .goto('/haushaltsartikel')
    .then(() => page.getByRole('link', { name: de.household.new }).click());
  const cancel = page.getByRole('link', { name: de.editor.cancel, exact: true });
  const field = page.getByLabel(de.foods.name);

  // Without a change the editor lets go at once.
  await cancel.click();
  await expect(page).toHaveURL(new RegExp('/haushaltsartikel$'));
  await expect(leaveDialog(page)).toBeHidden();

  // With a change it asks; „Weiter bearbeiten“ keeps what was typed.
  await page
    .goto('/haushaltsartikel')
    .then(() => page.getByRole('link', { name: de.household.new }).click());
  await field.fill(`Getippt ${project()}`);
  await cancel.click();
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
  await expect(leaveDialog(page)).toBeHidden();
  await expect(field).toHaveValue(`Getippt ${project()}`);

  // „Verwerfen“ leaves.
  await cancel.click();
  await discardChanges(page);
  await expect(page).toHaveURL(new RegExp('/haushaltsartikel$'));
});
