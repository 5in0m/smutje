// Products in every browser: create with pack unit, fill and price, change the price, see "teurer seit" and the history,
// packs and the open one in the pantry, base price, restating counted stock, „Noch zuordnen“ (ARCHITECTURE.md §8, ADR-012,
// ADR-048).
// Every test creates its own products with the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { writeResponse } from '../../src/domain/contract/recipes.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { expectTidyLayout } from './layout.ts';
import {
  discardChanges,
  leaveDialog,
  login,
  ownFood,
  syncPantry,
  syncRecipes,
  watchErrors,
} from './helpers.ts';
import {
  codeFor,
  offPreview,
  stubOpenFoodFacts,
  swBlocked,
  typeCode,
  withoutCamera,
} from './scan-helpers.ts';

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

// V16: „Übernehmen“ in the Open Food Facts sheet fills the form or saves the product, by click and by finger tap.
test.describe('Open Food Facts übernehmen', () => {
  // Without the service worker every request of the page reaches `page.route`, also in WebKit.
  test.use({ serviceWorkers: 'block' });
  for (const how of ['click', 'tap'] as const) {
    test(`a new product takes the found fields (${how})`, async ({ page, hasTouch }) => {
      test.skip(how === 'tap' && !hasTouch, 'tap only in the projects with touch');
      await stubOpenFoodFacts(page, '4000000000006');
      await login(page);
      const errors = watchErrors(page);
      await syncPantry(page);

      await page.goto('/produkte/neu');
      await page.getByLabel(de.products.field.eans).fill('4000000000006');
      await page.getByRole('button', { name: de.products.lookup }).click();
      const sheet = page.getByRole('region', { name: de.products.lookup });
      const apply = sheet.getByRole('button', { name: de.products.lookupApply });
      await expect(apply).toBeVisible();
      await apply[how]();

      await expect(apply).toHaveCount(0);
      await expect(page.getByLabel(de.products.field.name)).toHaveValue(offPreview.name);
      await expect(page.getByLabel(de.products.field.packAmount, fillLabel)).toHaveValue('750');
      await expect(page.getByLabel(de.products.field.packUnit)).toHaveValue('g');
      await expect(page.getByLabel(de.household.foodOrArticle)).toHaveValue(offPreview.foodName);
      expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
    });

    test(`a stored product saves the found fields (${how})`, async ({ page, hasTouch }) => {
      test.skip(how === 'tap' && !hasTouch, 'tap only in the projects with touch');
      const code = codeFor(9);
      await stubOpenFoodFacts(page, code);
      // The household switch stays off on the shared server, so the real apply would refuse; the body is checked here.
      const sent: unknown[] = [];
      await page.route(/\/api\/products\/[^/]+\/lookup\/apply$/, async (route) => {
        sent.push(route.request().postDataJSON());
        const id = /\/api\/products\/([^/]+)\//.exec(route.request().url())?.[1] ?? '';
        await route.fulfill({ json: { id: decodeURIComponent(id), version: 2, tx: 1 } });
      });
      await login(page);
      const errors = watchErrors(page);
      const listed = await page.request.get(`/api/products/by-code/${code}`);
      let id: string;
      if (listed.status() === 200) {
        id = ((await listed.json()) as { product: { id: string } }).product.id;
      } else {
        const created = await page.request.post('/api/products', {
          data: { product: { name: `Leerpackung-${project()}`, eans: [code] } },
        });
        expect(created.status()).toBe(201);
        id = ((await created.json()) as { id: string }).id;
      }
      await syncPantry(page);

      await page.goto(`/produkte/${encodeURIComponent(id)}/bearbeiten`);
      await page.getByRole('button', { name: de.products.lookup }).click();
      const sheet = page.getByRole('region', { name: de.products.lookup });
      const apply = sheet.getByRole('button', { name: de.products.lookupApply });
      await expect(apply).toBeVisible();
      await apply[how]();

      await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
      await expect(apply).toHaveCount(0);
      expect(sent).toEqual([
        expect.objectContaining({ name: offPreview.name, pack: offPreview.pack }),
      ]);
      expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
    });
  }
});

// Q5: choosing a product in the pantry editor fills the empty name and food; a failing price keeps the editor open.
test.describe('Produkt im Vorrat-Editor', () => {
  // Without the service worker every request of the page reaches `page.route`, also in WebKit.
  test.use({ serviceWorkers: 'block' });

  test('a chosen product fills the empty name and food', async ({ page }) => {
    const food = `Testhirse-${project()}`;
    const name = `Hirsepackung-${project()}`;
    await login(page);
    const foodId = await ownFood(page, food);
    const created = await page.request.post('/api/products', {
      data: {
        product: { name, foodId, eans: [codeFor(15)], pack: { amount: 500, unit: 'g' } },
        cents: 229,
      },
    });
    expect(created.status()).toBe(201);
    const errors = watchErrors(page);
    await syncRecipes(page);
    await syncPantry(page);

    await page.goto('/vorrat/neu');
    await page.getByLabel(de.pantry.field.product).selectOption({ label: name });
    await expect(page.getByLabel(de.pantry.field.name)).toHaveValue(name);
    await expect(page.getByLabel(de.pantry.field.food)).toHaveValue(food);
    expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
  });

  test('a price that fails keeps the editor open and saves the item once', async ({ page }) => {
    const name = `Preisfehler-${project()}`;
    const stock = `Preisvorrat-${project()}`;
    await login(page);
    const created = await page.request.post('/api/products', {
      data: {
        product: { name, eans: [codeFor(16)], pack: { amount: 500, unit: 'g' } },
        cents: 199,
      },
    });
    expect(created.status()).toBe(201);
    await syncRecipes(page);
    await syncPantry(page);
    await page.route('**/api/products/*/price', (route) =>
      route.fulfill({ status: 500, json: { error: 'fehler' } }),
    );
    let posts = 0;
    await page.route('**/api/pantry', async (route) => {
      if (route.request().method() === 'POST') posts += 1;
      await route.continue();
    });

    await page.goto('/vorrat/neu');
    await page.getByLabel(de.pantry.field.name).fill(stock);
    await page.getByLabel(de.pantry.field.product).selectOption({ label: name });
    await page.getByLabel(priceOf('Packung')).fill('2,49');
    await page.getByRole('button', { name: de.pantry.save }).click();

    await expect(page.getByText(de.products.priceFailed)).toBeVisible();
    await expect(page.getByLabel(priceOf('Packung'))).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/vorrat\/neu$/);
    await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toHaveCount(0);
    // A second tap changes the item that was saved, it does not create another.
    await page.getByRole('button', { name: de.pantry.save }).click();
    await expect(page.getByText(de.products.priceFailed)).toBeVisible();
    expect(posts).toBe(1);
  });
});

test('the product editor asks before leaving with unsaved changes (Q6)', async ({ page }) => {
  await login(page);
  await syncPantry(page);
  await page
    .goto('/produkte')
    .then(() => page.getByRole('link', { name: de.products.new }).click());
  const cancel = page.getByRole('link', { name: de.editor.cancel, exact: true });
  const field = page.getByLabel(de.products.field.name);

  // Without a change the editor lets go at once.
  await cancel.click();
  await expect(page).toHaveURL(new RegExp('/produkte$'));
  await expect(leaveDialog(page)).toBeHidden();

  // With a change it asks; „Weiter bearbeiten“ keeps what was typed.
  await page
    .goto('/produkte')
    .then(() => page.getByRole('link', { name: de.products.new }).click());
  await field.fill(`Getippt ${project()}`);
  await cancel.click();
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
  await expect(leaveDialog(page)).toBeHidden();
  await expect(field).toHaveValue(`Getippt ${project()}`);

  // „Verwerfen“ leaves.
  await cancel.click();
  await discardChanges(page);
  await expect(page).toHaveURL(new RegExp('/produkte$'));
});

// A service worker would answer in WebKit before `page.route` sees the request.
test.describe('conflict (Q7)', () => {
  test.use({ serviceWorkers: 'block' });

  test('a conflict keeps what was typed; a code conflict leaves the name alone (Q7)', async ({
    page,
  }) => {
    const typed = `Getippt ${project()}`;
    const stored = `Gespeichert-${project()}`;
    // Registered before the first page load, switched by `blocked` (WebKit ignores a later route).
    let blocked = false;
    await page.route('**/api/products', (route) =>
      blocked && route.request().method() === 'POST'
        ? route.fulfill({ status: 409, json: { error: 'conflict', actualVersion: 3 } })
        : route.continue(),
    );
    await page.route('**/api/products/*/ean', (route) =>
      blocked
        ? route.fulfill({ status: 409, json: { error: 'conflict', actualVersion: 9 } })
        : route.continue(),
    );
    await withoutCamera(page);
    await login(page);
    await syncPantry(page);
    await page.goto('/produkte/neu');
    await page.getByLabel(de.products.field.name).fill(stored);
    await page.getByRole('button', { name: de.pantry.save }).click();
    await expect(page).toHaveURL(/\/produkte\/(?!neu$)[^/]+$/);

    // New product: a 409 on saving keeps the typed name and offers „Neu laden“.
    blocked = true;
    await page.goto('/produkte/neu');
    const field = page.getByLabel(de.products.field.name);
    await field.fill(typed);
    await page.getByRole('button', { name: de.pantry.save }).click();
    await expect(page.getByText(de.editor.conflictItem)).toBeVisible();
    await expect(field).toHaveValue(typed);
    await page.getByRole('button', { name: de.editor.reload }).click();
    await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
    await expect(field).toHaveValue(typed);

    // Stored product: a 409 while adding a code keeps the typed name.
    await page.getByRole('link', { name: de.editor.cancel, exact: true }).click();
    await discardChanges(page);
    await page.getByRole('link', { name: new RegExp(stored) }).click();
    await page.getByRole('link', { name: de.products.edit }).click();
    const name = page.getByLabel(de.products.field.name);
    await name.fill(typed);
    await page.getByRole('button', { name: de.products.addCode }).click();
    await typeCode(page, codeFor(21));
    await expect(page.getByText(de.editor.changedElsewhere)).toBeVisible();
    await expect(name).toHaveValue(typed);
  });
});

test('a wrong price stands at its field and marks it invalid (A6)', async ({ page }) => {
  const name = `Preisprobe-${project()}`;
  await withoutCamera(page);
  await login(page);
  await syncPantry(page);

  await page.getByRole('main').getByRole('link', { name: de.nav.products, exact: true }).click();
  await page.getByRole('link', { name: de.products.new }).click();
  await page.getByLabel(de.products.field.name).fill(name);
  await page.getByLabel(de.products.field.packAmount, fillLabel).fill('500');
  await page.getByLabel(de.products.field.packUnit).selectOption('g');
  await page.getByLabel(priceOf('Packung')).fill('abc');
  await page.getByRole('button', { name: de.pantry.save }).click();

  await expect(page.getByText(de.products.priceInvalid)).toBeVisible();
  await expect(page.getByLabel(priceOf('Packung'))).toHaveAttribute('aria-invalid', 'true');
});
