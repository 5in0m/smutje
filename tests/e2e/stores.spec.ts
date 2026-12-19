// Stores in every browser: create one with its own aisle order and a food and a product bought there, open it again, delete it; „Kaufe ich bei“ in the product editor (ARCHITECTURE.md §8, ADR-014, ADR-076).
// Every test creates its own store with the project name; sorting the list by a store is tested in shopping.spec.ts (one list per household).
import { expect, test, type Page } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import {
  confirmDelete,
  deleteDialog,
  discardChanges,
  leaveDialog,
  login,
  syncPantry,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const project = () => test.info().project.name;

async function createProduct(page: Page, name: string): Promise<string> {
  const response = await page.request.post('/api/products', {
    data: { product: { name, eans: [], pack: { amount: 500, unit: 'g' } } },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test('create a store with its aisle order and a food, change it, delete it', async ({ page }) => {
  const name = `Markt-${project()}`;
  const productName = `Qzx-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const productId = await createProduct(page, productName);
  await syncPantry(page);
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
  // The same search finds products, in their own group with name and fill.
  await page.getByRole('searchbox', { name: de.stores.field.foods }).fill(productName);
  await expect(page.getByRole('heading', { name: de.stores.group.products })).toBeVisible();
  await page.getByRole('checkbox', { name: `${productName}, 500 g`, exact: true }).check();
  await page.getByRole('button', { name: de.stores.save }).click();

  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  const row = page.getByRole('link', { name: new RegExp(name) });
  await expect(row).toContainText(`${de.stores.field.foods}: 2`);

  await row.click();
  await expect(page.getByLabel(de.stores.field.name)).toHaveValue(name);
  await expect(aisles.first()).toContainText(de.aisles.gemuese);
  await expect(page.getByRole('checkbox', { name: 'Apfel', exact: true })).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: `${productName}, 500 g`, exact: true }),
  ).toBeChecked();
  // Unticked, the food leaves the list of chosen ones at once.
  await page.getByRole('checkbox', { name: 'Apfel', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Apfel', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: de.stores.save }).click();
  await expect(row).toContainText(`${de.stores.field.foods}: 1`);

  await row.click();
  await page.getByRole('button', { name: de.stores.delete }).click();
  await deleteDialog(page).getByRole('button', { name: de.editor.cancel }).click();
  await expect(deleteDialog(page)).toBeHidden();
  await page.getByRole('button', { name: de.stores.delete }).click();
  await confirmDelete(page, de.stores.delete);
  await expect(page.getByRole('status').filter({ hasText: de.stores.deleted })).toBeVisible();
  await expect(page.getByRole('heading', { name: de.stores.title, level: 2 })).toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await page.request.delete(`/api/products/${productId}?version=1`)).status()).toBe(200);
  expect(errors).toEqual([]);
});

test('the product editor ticks the stores that carry the product (L4)', async ({ page }) => {
  const storeName = `Laden-${project()}`;
  const productName = `Qzy-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const productId = await createProduct(page, productName);
  const created = await page.request.post('/api/stores', {
    data: { store: { name: storeName, foodIds: [] } },
  });
  expect(created.status()).toBe(201);
  const storeId = ((await created.json()) as { id: string }).id;
  await syncPantry(page);

  await page.goto(`/produkte/${productId}/bearbeiten`);
  const tick = page.getByRole('checkbox', { name: storeName, exact: true });
  await expect(tick).not.toBeChecked();
  await tick.check();
  await page.getByRole('button', { name: de.pantry.save }).click();
  // The editor leaves only after the stores took the tick.
  await expect(page).toHaveURL(new RegExp(`/produkte/${productId}$`));

  // The store now lists the product under „Produkte“, ticked.
  await page.goto(`/laeden/${storeId}/bearbeiten`);
  await expect(page.getByRole('heading', { name: de.stores.group.products })).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: `${productName}, 500 g`, exact: true }),
  ).toBeChecked();

  // A changed tick asks before leaving.
  await page.goto(`/produkte/${productId}/bearbeiten`);
  await expect(tick).toBeChecked();
  await tick.uncheck();
  await page.getByRole('link', { name: de.editor.cancel, exact: true }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await discardChanges(page);

  // The ticks changed the store, so its version is no longer 1.
  const list = (await (await page.request.get('/api/stores')).json()) as {
    stores: { store: { id: string }; version: number }[];
  };
  const version = list.stores.find((entry) => entry.store.id === storeId)?.version ?? 0;
  expect(
    (await page.request.delete(`/api/stores/${storeId}?version=${String(version)}`)).status(),
  ).toBe(200);
  expect((await page.request.delete(`/api/products/${productId}?version=1`)).status()).toBe(200);
  expect(errors).toEqual([]);
});

test('the store editor asks before leaving with unsaved changes (Q6)', async ({ page }) => {
  await login(page);
  await syncRecipes(page);
  await page.goto('/laeden').then(() => page.getByRole('link', { name: de.stores.new }).click());
  const cancel = page.getByRole('link', { name: de.editor.cancel, exact: true });
  const field = page.getByLabel(de.stores.field.name);

  // Without a change the editor lets go at once.
  await cancel.click();
  await expect(page).toHaveURL(new RegExp('/laeden$'));
  await expect(leaveDialog(page)).toBeHidden();

  // With a change it asks; „Weiter bearbeiten“ keeps what was typed.
  await page.goto('/laeden').then(() => page.getByRole('link', { name: de.stores.new }).click());
  await field.fill(`Getippt ${project()}`);
  await cancel.click();
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
  await expect(leaveDialog(page)).toBeHidden();
  await expect(field).toHaveValue(`Getippt ${project()}`);

  // „Verwerfen“ leaves.
  await cancel.click();
  await discardChanges(page);
  await expect(page).toHaveURL(new RegExp('/laeden$'));
});

// A service worker would answer in WebKit before `page.route` sees the request.
test.describe('conflict (Q7)', () => {
  test.use({ serviceWorkers: 'block' });

  test('a conflict keeps what was typed and offers „Neu laden“; a refusal names the field (Q7)', async ({
    page,
  }) => {
    const typed = `Getippt ${project()}`;
    // Registered before the first page load, switched by `answer` (WebKit ignores a later route).
    let answer: 'conflict' | 'invalid' = 'conflict';
    await page.route('**/api/stores', (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      return answer === 'conflict'
        ? route.fulfill({ status: 409, json: { error: 'conflict', actualVersion: 3 } })
        : route.fulfill({
            status: 422,
            json: {
              error: 'invalid',
              findings: [{ level: 'error', path: 'name', code: 'too_small' }],
            },
          });
    });
    await login(page);
    await syncRecipes(page);
    await page.goto('/laeden').then(() => page.getByRole('link', { name: de.stores.new }).click());
    const field = page.getByLabel(de.stores.field.name);
    await field.fill(typed);

    await page.getByRole('button', { name: de.stores.save }).click();
    await expect(page.getByText(de.editor.conflictItem)).toBeVisible();
    await expect(field).toHaveValue(typed);

    // „Weiter bearbeiten“ keeps the typed name.
    await page.getByRole('button', { name: de.editor.reload }).click();
    await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
    await expect(field).toHaveValue(typed);

    // A 422 on the name stands at the field.
    answer = 'invalid';
    await page.getByRole('button', { name: de.stores.save }).click();
    await expect(page.locator('#error-name')).toHaveText(de.findings.too_small);
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  });
});
