// Pantry in every browser: create, see by location, change, search, delete with undo, expired label (ARCHITECTURE.md §8, ADR-011).
// Every test creates its own items with the project name; the server is shared by all projects.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { addMonths } from '../../src/ui/pantry-form.ts';
import {
  confirmDelete,
  createPantryItem,
  deleteDialog,
  dayInBrowser,
  discardChanges,
  leaveDialog,
  login,
  ownFood,
  syncPantry,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const project = () => test.info().project.name;

const entry = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(name) });

/** The closed locations stored on this device, read straight from IndexedDB. */
const storedClosed = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const open = indexedDB.open('smutje');
        open.onsuccess = () => {
          const get = open.result.transaction('meta').objectStore('meta').get('device');
          get.onsuccess = () => {
            const meta: unknown = get.result;
            resolve(
              typeof meta === 'object' && meta !== null && 'pantryClosed' in meta
                ? meta.pantryClosed
                : undefined,
            );
            open.result.close();
          };
        };
      }),
  );

/** Deletes the pantry items of this name over the API, so that the next run on the same server starts clean (X4). */
async function dropPantryNamed(page: Page, name: string): Promise<void> {
  const snapshot = (await (await page.request.get('/api/sync/pantry')).json()) as {
    items: { item: { id: string; name: string }; version: number }[];
  };
  for (const { item, version } of snapshot.items.filter((entry) => entry.item.name === name)) {
    const deleted = await page.request.delete(`/api/pantry/${item.id}?version=${String(version)}`);
    expect(deleted.status()).toBe(200);
  }
}

/** The location block of the list, found by the name in its summary (U12). */
const location = (page: Page, name: string) =>
  page.locator('details.group').filter({ has: page.locator('summary', { hasText: name }) });

test('create, change, search, delete and undo a pantry item', async ({ page }) => {
  const name = `Testlinsen-${project()}`;
  const renamed = `Testlinsen rot-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);
  const nav = page.getByRole('navigation', { name: de.nav.label });
  await nav.getByRole('link', { name: de.nav.today }).click();
  await nav.getByRole('link', { name: de.nav.pantry }).click();
  await expect(page.getByRole('heading', { name: de.pantry.title, level: 2 })).toBeVisible();

  await page.getByRole('link', { name: de.pantry.new }).click();
  await page.getByLabel(de.pantry.field.name).fill(name);
  await page.getByLabel(de.pantry.field.amount).fill('500');
  await page.getByLabel(de.pantry.field.unit).selectOption('g');
  await page.getByLabel(de.pantry.field.location).selectOption({ label: 'Vorratsschrank' });
  await page.getByRole('button', { name: de.pantry.save }).click();

  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  const shelf = location(page, 'Vorratsschrank').getByRole('link', { name: new RegExp(name) });
  await expect(shelf).toContainText('500 g');

  await shelf.click();
  await page.getByLabel(de.pantry.field.name).fill(renamed);
  await page.getByLabel(de.pantry.field.location).selectOption({ label: 'Kühlschrank' });
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(
    location(page, 'Kühlschrank').getByRole('link', { name: new RegExp(renamed) }),
  ).toBeVisible();

  await page.getByLabel(de.pantry.search).fill(renamed.toUpperCase());
  await expect(entry(page, renamed)).toBeVisible();
  await page.getByLabel(de.pantry.search).fill(`Gibt es nicht ${project()}`);
  await expect(page.getByText(de.pantry.noMatch)).toBeVisible();
  await page.getByLabel(de.pantry.search).fill(renamed);

  await entry(page, renamed).click();
  await page.getByRole('button', { name: de.pantry.delete }).click();
  await expect(deleteDialog(page)).toBeVisible();
  await deleteDialog(page).getByRole('button', { name: de.editor.cancel }).click();
  await expect(deleteDialog(page)).toBeHidden();
  await page.getByRole('button', { name: de.pantry.delete }).click();
  await confirmDelete(page, de.pantry.delete);
  await expect(page.getByRole('status').filter({ hasText: de.pantry.deleted })).toBeVisible();
  await page.getByLabel(de.pantry.search).fill(renamed);
  await expect(entry(page, renamed)).toHaveCount(0);

  await page.getByRole('status').getByRole('button', { name: de.undo.undo }).click();
  await expect(entry(page, renamed)).toBeVisible();
  expect(errors).toEqual([]);
  await dropPantryNamed(page, renamed);
});

test('an item that expired yesterday says so in the list and on Heute', async ({ page }) => {
  const name = `Testmilch-${project()}`;
  await login(page);
  await createPantryItem(page, {
    name,
    locationId: 'kuehlschrank',
    bestBefore: await dayInBrowser(page, -1),
  });
  await syncPantry(page);
  await page.getByLabel(de.pantry.search).fill(name);
  await expect(entry(page, name)).toContainText(de.pantry.expiredOne);
  // On the phone the menu is gone while a field has the keyboard open (step U14).
  await page.getByLabel(de.pantry.search).blur();

  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.today })
    .click();
  const expiring = page.getByRole('region', { name: de.today.expiringTitle });
  await expect(expiring).toBeVisible();
  // At most five items: those of other browsers may come first, so only the kind of label is checked.
  await expect(expiring.getByText(de.pantry.expiredOne).first()).toBeVisible();
  await expiring.getByRole('link', { name: de.today.expiringAll }).click();
  await expect(page.getByRole('heading', { name: de.pantry.title, level: 2 })).toBeVisible();
});

test('the quick buttons set the date from today', async ({ page }) => {
  await login(page);
  await syncPantry(page);
  await page.getByRole('link', { name: de.pantry.new }).click();
  await page.getByRole('button', { name: de.scan.plus3d }).click();
  await expect(page.getByLabel(de.pantry.field.bestBefore)).toHaveValue(
    await dayInBrowser(page, 3),
  );
  await page.getByRole('button', { name: de.scan.plus1w }).click();
  await expect(page.getByLabel(de.pantry.field.bestBefore)).toHaveValue(
    await dayInBrowser(page, 7),
  );
  await page.getByRole('button', { name: de.scan.plus1m }).click();
  await expect(page.getByLabel(de.pantry.field.bestBefore)).toHaveValue(
    addMonths(await dayInBrowser(page, 0), 1),
  );
});

test('three sentences become three pantry items, and undo removes them (AI off)', async ({
  page,
}) => {
  const names = [`Testkohl-${project()}`, `Testsaft-${project()}`, `Testsenf-${project()}`];
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);
  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.pantry })
    .click();

  await page.getByRole('button', { name: de.pantryText.open }).click();
  await page
    .getByLabel(de.pantryText.label)
    .fill(`2 kg ${names[0] ?? ''}, 1 l ${names[1] ?? ''}, ${names[2] ?? ''} bis 3.12.`);
  await page.getByRole('button', { name: de.pantryText.preview }).click();
  await expect(page.getByText(de.pantryText.noAi)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(3);

  await page.getByRole('button', { name: fill3(3) }).click();
  await expect(
    page.getByRole('status').filter({ hasText: de.pantryText.saved.replace('{count}', '3') }),
  ).toBeVisible();
  for (const name of names) await expect(entry(page, name)).toBeVisible();

  await page.getByRole('status').getByRole('button', { name: de.undo.undo }).click();
  for (const name of names) await expect(entry(page, name)).toHaveCount(0);
  expect(errors).toEqual([]);
});

const fill3 = (count: number): string => de.pantryText.save.replace('{count}', String(count));

test('„½ übrig“ halves an opened pack, „Weggeworfen“ with „Alles“ removes it, undo brings it back', async ({
  page,
}) => {
  const name = `Testmehl-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  await createPantryItem(page, { name, amount: 500, unit: 'g' });
  await syncPantry(page);
  await page.getByLabel(de.pantry.search).fill(name);
  const actions = page.getByRole('group', { name: fill(de.consume.actionsFor, { name }) });

  await actions.getByRole('button', { name: de.consume.used }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.consume.half }).click();
  await expect(page.getByRole('status').filter({ hasText: de.consume.doneUsed })).toBeVisible();
  await expect(entry(page, name)).toContainText('250 g');

  await actions.getByRole('button', { name: de.consume.wasted }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.consume.all }).click();
  await expect(page.getByRole('status').filter({ hasText: de.consume.doneWasted })).toBeVisible();
  await expect(entry(page, name)).toHaveCount(0);

  await page.getByRole('status').getByRole('button', { name: de.undo.undo }).click();
  await expect(entry(page, name)).toContainText('250 g');
  expect(errors).toEqual([]);
});

test('a closed location stays closed after a reload, a search opens it', async ({ page }) => {
  const shelf = `Testreis-${project()}`;
  const fridge = `Testquark-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  await createPantryItem(page, { name: shelf, locationId: 'vorratsschrank' });
  await createPantryItem(page, { name: fridge, locationId: 'kuehlschrank' });
  await syncPantry(page);
  await expect(entry(page, shelf)).toBeVisible();
  await expect(entry(page, fridge)).toBeVisible();

  await location(page, 'Vorratsschrank').locator('summary').click();
  await expect(entry(page, shelf)).toBeHidden();
  await expect(entry(page, fridge)).toBeVisible();
  await expect.poll(() => storedClosed(page)).toEqual(['vorratsschrank']);

  await page.reload();
  await expect(entry(page, fridge)).toBeVisible();
  await expect(entry(page, shelf)).toBeHidden();

  await page.getByLabel(de.pantry.search).fill(shelf);
  await expect(entry(page, shelf)).toBeVisible();
  await page.getByLabel(de.pantry.search).fill('');
  await expect(entry(page, shelf)).toBeHidden();

  // Leave the device as found, so later tests see an open shelf.
  await location(page, 'Vorratsschrank').locator('summary').click();
  await expect(entry(page, shelf)).toBeVisible();
  await expect.poll(() => storedClosed(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a wrong amount is named at the field and nothing is sent (Q3)', async ({ page }) => {
  await login(page);
  await syncPantry(page);
  let posts = 0;
  await page.route('**/api/pantry', async (route) => {
    if (route.request().method() === 'POST') posts += 1;
    await route.continue();
  });
  await page.goto('/vorrat/neu');
  await page.getByLabel(de.pantry.field.name).fill(`Zahl-${project()}`);
  const amount = page.getByLabel(de.pantry.field.amount);
  await amount.fill('0');
  await expect(amount).toBeVisible();
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page.getByText(de.findings.amount)).toBeVisible();
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  expect(posts).toBe(0);
});

// Q5: choosing a food fills the empty name and the location, as on a finger tap in the list of foods.
test('a chosen food fills the empty name and the location of the food (Q5)', async ({ page }) => {
  const food = `Testquark-${project()}`;
  await login(page);
  await ownFood(page, food);
  await syncRecipes(page);
  await syncPantry(page);

  await page.goto('/vorrat/neu');
  await expect(page.getByLabel(de.pantry.field.name)).toHaveValue('');
  await page.getByLabel(de.pantry.field.food).fill(food);
  await expect(page.getByLabel(de.pantry.field.name)).toHaveValue(food);
  // A food of the chilled aisle goes to the fridge.
  await expect(page.getByLabel(de.pantry.field.location)).toHaveValue('kuehlschrank');

  // A typed name stays when the food changes.
  await page.getByLabel(de.pantry.field.name).fill(`Eigener-${project()}`);
  await page.getByLabel(de.pantry.field.food).fill('');
  await page.getByLabel(de.pantry.field.food).fill(food);
  await expect(page.getByLabel(de.pantry.field.name)).toHaveValue(`Eigener-${project()}`);
});

test('the pantry editor asks before leaving with unsaved changes (Q6)', async ({ page }) => {
  await login(page);
  await syncPantry(page);
  await page.goto('/vorrat').then(() => page.getByRole('link', { name: de.pantry.new }).click());
  const cancel = page.getByRole('link', { name: de.editor.cancel, exact: true });
  const field = page.getByLabel(de.pantry.field.name);

  // Without a change the editor lets go at once.
  await cancel.click();
  await expect(page).toHaveURL(new RegExp('/vorrat$'));
  await expect(leaveDialog(page)).toBeHidden();

  // With a change it asks; „Weiter bearbeiten“ keeps what was typed.
  await page.goto('/vorrat').then(() => page.getByRole('link', { name: de.pantry.new }).click());
  await field.fill(`Getippt ${project()}`);
  await cancel.click();
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
  await expect(leaveDialog(page)).toBeHidden();
  await expect(field).toHaveValue(`Getippt ${project()}`);

  // „Verwerfen“ leaves.
  await cancel.click();
  await discardChanges(page);
  await expect(page).toHaveURL(new RegExp('/vorrat$'));
});

// A service worker would answer in WebKit before `page.route` sees the request.
test.describe('conflict (Q7)', () => {
  test.use({ serviceWorkers: 'block' });

  test('a conflict keeps what was typed and offers „Neu laden“ (Q7)', async ({ page }) => {
    const typed = `Getippt ${test.info().project.name}`;
    // Registered before the first page load (WebKit ignores a later route).
    await page.route('**/api/pantry', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 409, json: { error: 'conflict', actualVersion: 3 } })
        : route.continue(),
    );
    await login(page);
    await syncPantry(page);
    await page.goto('/vorrat').then(() => page.getByRole('link', { name: de.pantry.new }).click());
    const field = page.getByLabel(de.pantry.field.name);
    await field.fill(typed);

    await page.getByRole('button', { name: de.pantry.save }).click();
    await expect(page.getByText(de.editor.conflictItem)).toBeVisible();
    await expect(field).toHaveValue(typed);

    await page.getByRole('button', { name: de.editor.reload }).click();
    await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
    await expect(field).toHaveValue(typed);
  });
});
