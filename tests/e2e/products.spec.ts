// Products in every browser: create with pack unit, fill and price, change the price, see "teurer seit" and the history,
// packs and the open one in the pantry, base price, restating counted stock, „Noch zuordnen“ (ARCHITECTURE.md §8, ADR-012,
// ADR-048).
// Every test creates its own products with the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { writeResponse } from '../../src/domain/contract/recipes.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { expectTidyLayout } from './layout.ts';
import { login, syncPantry, watchErrors } from './helpers.ts';
import { codeFor, typeCode, withoutCamera } from './scan-helpers.ts';

const project = () => test.info().project.name;
const priceOf = (einheit: string): string => fill(de.products.field.price, { einheit });
const fillLabel = { exact: true } as const;

test('create a product, raise its price, and count the pantry in packs', async ({ page }) => {
  const name = `Testnudeln-${project()}`;
  const stock = `Nudelvorrat-${project()}`;
  const code = codeFor(5);
  await withoutCamera(page);
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);

  await page.getByRole('main').getByRole('link', { name: de.nav.products, exact: true }).click();
  await expect(page.getByRole('heading', { name: de.products.title, level: 2 })).toBeVisible();
  await page.getByRole('link', { name: de.products.new }).click();
  await page.getByLabel(de.products.field.name).fill(name);
  await page.getByRole('button', { name: de.products.scanNew }).click();
  await typeCode(page, code);
  await expect(page.locator('input[name="eans"]')).toHaveValue(code);
  await expect(page.getByRole('button', { name: de.products.scanNew })).toBeVisible();
  await page.getByLabel(de.products.field.packAmount, fillLabel).fill('500');
  await page.getByLabel(de.products.field.packUnit).selectOption('g');
  await page.getByLabel(priceOf('Packung')).fill('1,99');
  await page.getByRole('button', { name: de.pantry.save }).click();

  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);
  await page.goto('/produkte');
  const row = page.getByRole('link', { name: new RegExp(name) });
  await expect(row).toContainText(/1,99\s€/);
  await expect(row).toContainText('500 g');

  await row.click();
  await page.getByRole('link', { name: de.products.edit }).click();
  await expect(page.getByLabel(priceOf('Packung'))).toHaveValue('1,99');
  await page.getByLabel(priceOf('Packung')).fill('2,29');
  await page.getByRole('button', { name: de.pantry.save }).click();
  // After saving the card shows again, not the form.
  await expect(page.getByLabel(de.products.field.name)).toHaveCount(0);
  await page.goto('/produkte');
  await expect(row).toContainText(/2,29\s€/);
  await expect(row).toContainText(/teurer seit \d\d\.\d\d\./);

  await row.click();
  const history = page.getByRole('region', { name: de.products.priceHistory });
  await expect(history.getByRole('listitem')).toHaveCount(2);
  await expect(history.getByRole('listitem').first()).toContainText(/2,29\s€/);

  await page.goto('/vorrat/neu');
  await page.getByLabel(de.pantry.field.name).fill(stock);
  await page.getByLabel(de.pantry.field.product).selectOption({ label: name });
  await expect(page.getByLabel(priceOf('Packung'))).toHaveValue('2,29');
  await page.getByRole('button', { name: fill(de.pantry.more, { einheit: 'Packung' }) }).click();
  await page.getByRole('button', { name: fill(de.pantry.more, { einheit: 'Packung' }) }).click();
  await page.getByLabel(de.pantry.field.location).selectOption({ label: 'Vorratsschrank' });
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page.getByRole('link', { name: new RegExp(stock) })).toContainText(
    '2 Packungen à 500 g',
  );
  expect(errors).toEqual([]);
});

test('a bottle with fill: base price, packs with −/+ and the open one', async ({ page }) => {
  const name = `Testwein-${project()}`;
  const stock = `Weinvorrat-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);

  await page.goto('/produkte/neu');
  await page.getByLabel(de.products.field.name).fill(name);
  await page.getByLabel(de.products.field.packKind, fillLabel).selectOption('flasche');
  await page.getByLabel(de.products.field.packAmount, fillLabel).fill('750');
  await page.getByLabel(de.products.field.packUnit).selectOption('ml');
  await page.getByLabel(priceOf('Flasche')).fill('4,99');
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);
  await page.goto('/produkte');

  const row = page.getByRole('link', { name: new RegExp(name) });
  await expect(row).toContainText('Flasche · 750 ml');
  await expect(row).toContainText(/6,65\s€ je l/);

  await page.goto('/vorrat/neu');
  await page.getByLabel(de.pantry.field.name).fill(stock);
  await page.getByLabel(de.pantry.field.product).selectOption({ label: name });
  const more = page.getByRole('button', { name: fill(de.pantry.more, { einheit: 'Flasche' }) });
  await more.click();
  await more.click();
  await more.click();
  await page.getByRole('button', { name: fill(de.pantry.fewer, { einheit: 'Flasche' }) }).click();
  await expect(page.getByLabel(fill(de.pantry.field.packs, { einheit: 'Flaschen' }))).toHaveValue(
    '2',
  );
  await page.getByLabel(fill(de.pantry.field.open, { einheit: 'ml' })).fill('300');
  await page.getByLabel(de.pantry.field.location).selectOption({ label: 'Vorratsschrank' });
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page.getByRole('link', { name: new RegExp(stock) })).toContainText(
    '2 Flaschen + 300 ml offen',
  );
  expect(errors).toEqual([]);
});

test('a bag without fill counts in bags, and a new fill restates the pantry', async ({ page }) => {
  const name = `Testchips-${project()}`;
  const stock = `Chipsvorrat-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);

  await page.goto('/produkte/neu');
  await page.getByLabel(de.products.field.name).fill(name);
  await page.getByLabel(de.products.field.packKind, fillLabel).selectOption('tuete');
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);
  await page.goto('/produkte');
  await expect(page.getByRole('link', { name: new RegExp(name) })).toContainText('Tüte');

  await page.goto('/vorrat/neu');
  await page.getByLabel(de.pantry.field.name).fill(stock);
  await page.getByLabel(de.pantry.field.product).selectOption({ label: name });
  await page.getByLabel(fill(de.pantry.field.packs, { einheit: 'Tüten' })).fill('3');
  await page.getByLabel(de.pantry.field.location).selectOption({ label: 'Vorratsschrank' });
  await page.getByRole('button', { name: de.pantry.save }).click();
  const item = page.getByRole('link', { name: new RegExp(stock) });
  await expect(item).toContainText('3 Tüten');

  await page.goto('/produkte');
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByRole('link', { name: de.products.edit }).click();
  await page.getByLabel(de.products.field.packAmount, fillLabel).fill('150');
  await page.getByLabel(de.products.field.packUnit).selectOption('g');
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(
    page.getByRole('status').filter({ hasText: fill(de.products.restatedOne, { einheit: 'g' }) }),
  ).toBeVisible();
  // The editor goes back to the card only after the pantry was taken again.
  await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);

  await page.goto('/vorrat');
  await expect(item).toContainText('3 Tüten à 150 g');
  expect(errors).toEqual([]);
});

test('a product without food stands under „Noch zuordnen“ until it gets one', async ({ page }) => {
  const name = `Ohne-Lebensmittel-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);

  await page.goto('/produkte/neu');
  await page.getByLabel(de.products.field.name).fill(name);
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);
  await page.goto('/produkte');

  const toAssign = page.getByRole('region', { name: /^Noch zuordnen \(\d+\)$/ });
  await expect(toAssign.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await page.goto('/vorrat');
  await expect(page.getByRole('link', { name: /Produkte noch zuordnen$/ })).toBeVisible();
  await page.getByRole('link', { name: /Produkte noch zuordnen$/ }).click();

  await toAssign.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByRole('link', { name: de.products.edit }).click();
  await page.getByLabel(de.household.foodOrArticle).fill('Nudeln');
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);
  await page.goto('/produkte');
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(toAssign.getByRole('link', { name: new RegExp(name) })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a product with a food but without a fill stands under „Inhalt fehlt“', async ({ page }) => {
  const name = `Ohne-Inhalt-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const created = await page.request.post('/api/products', {
    data: { product: { name, eans: [], foodId: 'nudeln' } },
  });
  expect(created.status()).toBe(201);
  await syncPantry(page);

  await page.goto('/produkte');
  const toFill = page.getByRole('region', { name: /^Inhalt fehlt \(\d+\)$/ });
  await expect(toFill.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(toFill).toContainText(de.products.toFillHelp);
  expect(errors).toEqual([]);
});

test('the arrow „weiter unten“ shows while the codes lie below the fold and leads there', async ({
  page,
}) => {
  const name = `Testpfeil-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const tall = test.info().project.name === 'chrome';
  // Fixed sizes: the desktop shows everything, a phone as short as the iPhone's hides the codes.
  await page.setViewportSize(tall ? { width: 1280, height: 1600 } : { width: 390, height: 664 });
  await syncPantry(page);
  await page.goto('/produkte/neu');
  await page.getByLabel(de.products.field.name).fill(name);
  await page.getByRole('button', { name: de.pantry.save }).click();
  await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);
  await page.goto('/produkte');
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByRole('link', { name: de.products.edit }).click();

  const arrow = page.getByRole('button', { name: de.products.moreBelow, includeHidden: true });
  const codes = page.getByRole('heading', { name: de.products.field.eans });
  const opacity = () => arrow.evaluate((element) => Number(getComputedStyle(element).opacity));
  if (tall) {
    await expect(codes).toBeInViewport();
    await expect.poll(opacity).toBe(0);
  } else {
    await expect(arrow).toBeVisible();
    await expect.poll(opacity).toBeGreaterThan(0.5);
    await arrow.click();
    await expect(codes).toBeInViewport();
    await expect.poll(opacity).toBe(0);
  }
  expect(errors).toEqual([]);
});

test('the list searches by name and filters by stock (U17)', async ({ page }) => {
  const name = `Testsuche-${project()}`;
  const other = `Zweitprodukt-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  for (const productName of [name, other]) {
    const created = await page.request.post('/api/products', {
      data: {
        product: {
          name: productName,
          eans: [],
          foodId: 'nudeln',
          pack: { amount: 500, unit: 'g' },
        },
      },
    });
    expect(created.status()).toBe(201);
  }
  await syncPantry(page);

  await page.goto('/produkte');
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await page.getByLabel(de.products.search).fill(name.toUpperCase());
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(other) })).toHaveCount(0);

  await page.getByLabel(de.products.search).fill('');
  await page.getByRole('button', { name: de.products.filterInStock, exact: true }).click();
  await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(0);
  await page.getByRole('button', { name: de.products.filterInStock, exact: true }).click();
  await page.getByRole('button', { name: de.products.filterNotInStock }).click();
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a product opens as a card; editing sits behind „Produkt bearbeiten“ (U20)', async ({
  page,
}) => {
  const name = `Steckbrief-${project()}`;
  await login(page);
  const errors = watchErrors(page);
  const created = await page.request.post('/api/products', {
    data: {
      product: { name, eans: [], foodId: 'nudeln', pack: { amount: 500, unit: 'g' } },
      cents: 199,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = writeResponse.parse(await created.json());
  await syncPantry(page);

  await page.goto('/produkte');
  await page.locator(`a[href="/produkte/${id ?? ''}"]`).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(/1,99\s€/);
  await expect(page.getByLabel(de.products.field.name)).toHaveCount(0);

  await page.getByRole('link', { name: de.products.edit }).click();
  await expect(page.getByLabel(de.products.field.name)).toHaveValue(name);
  await page.getByRole('link', { name: de.editor.cancel }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(page.getByLabel(de.products.field.name)).toHaveCount(0);
  if (project() === 'chrome') {
    await page.setViewportSize({ width: 320, height: 568 });
    await expectTidyLayout(page);
  }
  expect(errors).toEqual([]);
});
