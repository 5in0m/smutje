// Stores in every browser: create one with its own aisle order and a food bought there, open it again, delete it (ARCHITECTURE.md §8, ADR-014).
// Every test creates its own store with the project name; sorting the list by a store is tested in shopping.spec.ts (one list per household).
import { expect, test } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { login, syncRecipes, watchErrors } from './helpers.ts';

const project = () => test.info().project.name;

test('create a store with its aisle order and a food, change it, delete it', async ({ page }) => {
  const name = `Markt-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  await syncRecipes(page);

  await page.goto('/laeden');
  await expect(page.getByRole('heading', { name: de.stores.title, level: 2 })).toBeVisible();
  await page.getByRole('link', { name: de.stores.new }).click();
  await page.getByLabel(de.stores.field.name).fill(name);
  const aisles = page.getByRole('group', { name: de.stores.field.aisles }).getByRole('listitem');
  await expect(aisles.first()).toContainText(de.aisles.obst);
  await page.getByRole('button', { name: `${de.stores.up}: ${de.aisles.gemuese}` }).click();
  await expect(aisles.first()).toContainText(de.aisles.gemuese);
  await page.getByRole('searchbox', { name: de.stores.field.foods }).fill('Apfel');
  await page.getByRole('checkbox', { name: 'Apfel', exact: true }).check();
  await page.getByRole('button', { name: de.stores.save }).click();

  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  const row = page.getByRole('link', { name: new RegExp(name) });
  await expect(row).toContainText(`${de.stores.field.foods}: 1`);

  await row.click();
  await expect(page.getByLabel(de.stores.field.name)).toHaveValue(name);
  await expect(aisles.first()).toContainText(de.aisles.gemuese);
  await expect(page.getByRole('checkbox', { name: 'Apfel', exact: true })).toBeChecked();
  // Unticked, the food leaves the list of chosen ones at once.
  await page.getByRole('checkbox', { name: 'Apfel', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Apfel', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: de.stores.save }).click();
  await expect(row).toContainText(`${de.stores.field.foods}: 0`);

  await row.click();
  await page.getByRole('button', { name: de.stores.delete }).click();
  await expect(page.getByRole('heading', { name: de.stores.title, level: 2 })).toBeVisible();
  await expect(row).toHaveCount(0);
  expect(errors).toEqual([]);
});
