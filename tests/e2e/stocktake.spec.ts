// Stocktake of one location in the browser, without a camera: tick, change an amount, type a new code, see what drops out, apply, undo (ADR-012, ADR-026).
// One writer: a stocktake drops what is not ticked, so it uses the freezer, which no other test stores in.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { createPantryItem, dayInBrowser, login, syncPantry, watchErrors } from './helpers.ts';
import { codeFor, typeCode, withoutCamera } from './scan-helpers.ts';

// Both tests store in the freezer: run them one after the other, else the count sees the other's item.
test.describe.configure({ mode: 'default' });

test('a location is counted, applied and taken back', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const code = codeFor(8);
  await withoutCamera(page);
  await login(page);
  const errors = watchErrors(page);
  const peas = await createPantryItem(page, {
    name: 'Erbsen',
    amount: 500,
    unit: 'g',
    locationId: 'tiefkuehler',
  });
  await createPantryItem(page, { name: 'Eiswürfel', locationId: 'tiefkuehler' });
  await syncPantry(page);

  await page.getByRole('link', { name: de.pantry.stocktake }).click();
  await expect(page.getByRole('heading', { name: de.stocktake.title, level: 2 })).toBeVisible();
  await expect(page.getByText(de.stocktake.help).first()).toBeVisible();
  await page.getByRole('button', { name: /Tiefkühler/ }).click();

  const row = page.getByRole('listitem').filter({ hasText: 'Erbsen' });
  await expect(page.getByLabel(de.scan.manual)).toBeVisible();
  await expect(row).toBeVisible();
  await expect
    .poll(async () => {
      const scanTop = (await page.getByLabel(de.scan.manual).boundingBox())?.y ?? Infinity;
      const rowTop = (await row.boundingBox())?.y ?? -Infinity;
      return scanTop < rowTop;
    })
    .toBe(true);
  await row.getByRole('checkbox').check();
  await row.getByLabel(de.stocktake.amount).fill('250');
  await typeCode(page, code);
  await expect(page.getByRole('listitem').filter({ hasText: de.stockIn.newProduct })).toBeVisible();
  // X9: the new product gets a food right away, so "Noch zuordnen" stays empty for it.
  await page.getByRole('button', { name: `${de.import.foodChange}: ${code}` }).click();
  await page.getByRole('combobox', { name: `${de.import.foodChange}: ${code}` }).fill('Milch');
  await page
    .getByRole('listbox', { name: de.import.foodSearch })
    .getByRole('option', { name: 'Milch', exact: true })
    .click();
  await page.getByRole('button', { name: de.stocktake.done }).click();

  const sheet = page.getByRole('dialog', { name: de.stocktake.done });
  await expect(
    sheet.getByRole('heading', { name: fill(de.stocktake.removes, { n: 1 }) }),
  ).toBeVisible();
  await expect(
    sheet.getByRole('heading', { name: fill(de.stocktake.adds, { n: 1 }) }),
  ).toBeVisible();
  await expect(
    sheet.getByRole('heading', { name: fill(de.stocktake.updates, { n: 1 }) }),
  ).toBeVisible();
  await expect(sheet.getByText('Eiswürfel')).toBeVisible();
  await sheet.getByRole('button', { name: de.stocktake.apply }).click();

  const toast = page
    .getByRole('status')
    .filter({ hasText: fill(de.stocktake.applied, { ort: 'Tiefkühler' }) });
  await expect(toast).toBeVisible();
  await expect(page.getByText(fill(de.stocktake.progress, { n: 1, m: 5 }))).toBeVisible();
  const names = async (): Promise<string[]> => {
    const body = (await (await page.request.get('/api/pantry')).json()) as {
      items: { item: { name: string; amount?: number; locationId: string } }[];
    };
    return body.items.filter((e) => e.item.locationId === 'tiefkuehler').map((e) => e.item.name);
  };
  expect((await names()).sort()).toEqual([code, 'Erbsen'].sort());
  const products = (await (await page.request.get('/api/products')).json()) as {
    products: { product: { name: string; foodId?: string } }[];
  };
  expect(products.products.find((entry) => entry.product.name === code)?.product.foodId).toBe(
    'milch',
  );
  const after = (await (await page.request.get(`/api/pantry`)).json()) as {
    items: { item: { id: string; amount?: number } }[];
  };
  expect(after.items.find((e) => e.item.id === peas)?.item.amount).toBe(250);

  await toast.getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.undone })).toBeVisible();
  expect((await names()).sort()).toEqual(['Eiswürfel', 'Erbsen']);
  // The unknown code is asked at the server and answers 404 on purpose.
  expect(errors.filter((message) => !message.includes('404'))).toEqual([]);
});

test('an amount that is no number is named at its row and nothing is sent (Q3)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  await withoutCamera(page);
  await login(page);
  const id = await createPantryItem(page, {
    name: 'Zahlenprobe',
    amount: 500,
    unit: 'g',
    locationId: 'tiefkuehler',
  });
  try {
    await syncPantry(page);
    let sent = 0;
    await page.route('**/api/pantry/stocktake**', async (route) => {
      sent += 1;
      await route.continue();
    });
    await page.goto('/vorrat');
    await page.getByRole('link', { name: de.pantry.stocktake }).click();
    await page.getByRole('button', { name: /Tiefkühler/ }).click();
    const row = page.getByRole('listitem').filter({ hasText: 'Zahlenprobe' });
    await row.getByRole('checkbox').check();
    // The quick buttons of „Haltbar bis“ set the date in the row (A12); one writer, so no own item.
    await row.getByRole('button', { name: de.scan.plus1w }).click();
    await expect(row.getByLabel(de.stocktake.bestBefore)).toHaveValue(await dayInBrowser(page, 7));
    const field = row.getByLabel(de.stocktake.amount);
    await field.fill('abc');
    await page.getByRole('button', { name: de.stocktake.done }).click();
    await expect(row.getByRole('alert')).toHaveText(de.findings.amount);
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(sent).toBe(0);
    await field.fill('1.000');
    await expect(row.getByRole('alert')).toHaveCount(0);
  } finally {
    const snapshot = (await (await page.request.get('/api/sync/pantry')).json()) as {
      items: { item: { id: string }; version: number }[];
    };
    const version = snapshot.items.find((entry) => entry.item.id === id)?.version;
    if (version !== undefined)
      await page.request.delete(`/api/pantry/${id}?version=${String(version)}`);
  }
});
