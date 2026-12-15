// Stock-in in every browser, without a camera: type a known code and book two packs; type an unknown code, book it as a new product and undo (ADR-012, ADR-026).
// Every test makes its own codes and products from the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { login, syncPantry, syncRecipes, watchErrors } from './helpers.ts';
import {
  codeFor,
  offPreview,
  stubOpenFoodFacts,
  swBlocked,
  typeCode,
  withoutCamera,
} from './scan-helpers.ts';

const project = () => test.info().project.name;

test('a known code becomes two packs in the pantry', async ({ page }) => {
  const name = `Testnudeln-${project()}`;
  const code = codeFor(1);
  await withoutCamera(page);
  await login(page);
  const errors = watchErrors(page);
  const created = await page.request.post('/api/products', {
    data: { product: { name, eans: [code], pack: { amount: 500, unit: 'g' } }, cents: 199 },
  });
  expect(created.status()).toBe(201);
  await syncPantry(page);

  await page.getByRole('link', { name: de.pantry.stockIn }).click();
  await expect(page.getByRole('heading', { name: de.stockIn.title, level: 2 })).toBeVisible();
  await expect(page.getByText(de.scan.noCamera)).toBeVisible();
  await expect(page.getByText(de.stockIn.empty)).toBeVisible();

  await typeCode(page, 'https://example.com');
  await expect(page.getByRole('alert')).toHaveText(de.scan.qrRejected);
  await typeCode(page, code);
  const row = page.getByRole('listitem').filter({ hasText: name });
  await expect(row).toContainText('500 g');
  await row.getByRole('button', { name: fill(de.pantry.more, { einheit: 'Packung' }) }).click();
  await expect(row.getByRole('status')).toHaveText('2');
  await page.getByRole('button', { name: fill(de.stockIn.book, { n: 1 }) }).click();

  await expect(
    page.getByRole('status').filter({ hasText: fill(de.stockIn.booked, { n: 1 }) }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/vorrat$/);
  // Booked in the unit of the pack (planStockIn); the pantry list counts it in packs of the product.
  await expect(page.getByRole('link', { name: new RegExp(name) })).toContainText(
    '2 Packungen à 500 g',
  );
  expect(errors).toEqual([]);
});

test('an unknown code becomes a new product, and undo takes it back', async ({ page }) => {
  const code = codeFor(2);
  await withoutCamera(page);
  await login(page);
  const errors = watchErrors(page);
  await syncRecipes(page);
  await syncPantry(page);

  await page.goto('/vorrat/einlagern');
  await typeCode(page, code);
  const row = page.getByRole('listitem').filter({ hasText: de.stockIn.newProduct });
  await expect(row).toContainText(code);
  // V14: the new product gets its food right here, so it never stands under „Noch zuordnen“.
  await row.getByRole('button', { name: `${de.import.foodChange}: ${code}` }).click();
  await page.getByRole('combobox', { name: `${de.import.foodChange}: ${code}` }).fill('Nudeln');
  await page.getByRole('option', { name: /^Nudeln$/ }).click();
  // Q5: the line names its food before „Ändern“.
  await expect(row.getByText('Nudeln', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: fill(de.stockIn.book, { n: 1 }) }).click();

  const toast = page.getByRole('status').filter({ hasText: fill(de.stockIn.booked, { n: 1 }) });
  await expect(toast).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(code) })).toBeVisible();
  expect((await page.request.get(`/api/products/by-code/${code}`)).status()).toBe(200);
  // A second tab, so the toast with „Rückgängig“ stays on this one.
  const products = await page.context().newPage();
  await products.goto('/produkte');
  await expect(products.getByRole('link', { name: new RegExp(code) })).toBeVisible();
  await expect(
    products.getByRole('region', { name: /^Noch zuordnen \(\d+\)$/ }).getByRole('link', {
      name: new RegExp(code),
    }),
  ).toHaveCount(0);
  await products.close();

  await toast.getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.undone })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(code) })).toHaveCount(0);
  expect((await page.request.get(`/api/products/by-code/${code}`)).status()).toBe(404);
  // The unknown code is asked at the server and answers 404 on purpose.
  expect(errors.filter((message) => !message.includes('404'))).toEqual([]);
});

test('an unknown code with pack and fill: two bottles, then one bottle used', async ({ page }) => {
  const code = codeFor(3);
  await withoutCamera(page);
  await login(page);
  const errors = watchErrors(page);
  await syncPantry(page);

  await page.goto('/vorrat/einlagern');
  await typeCode(page, code);
  const row = page.getByRole('listitem').filter({ hasText: de.stockIn.newProduct });
  await row.getByLabel(de.stockIn.newProductName).fill(`Testwein-${project()}`);
  await row.locator('select[name="new-pack-kind"]').selectOption('flasche');
  await row.locator('input[name="new-fill"]').fill('750');
  await row.locator('select[name="new-fill-unit"]').selectOption('ml');
  await row.getByRole('button', { name: fill(de.pantry.more, { einheit: 'Flasche' }) }).click();
  await expect(row.getByRole('status')).toHaveText('2');
  await expect(row).toContainText('Flaschen');
  await page.getByRole('button', { name: fill(de.stockIn.book, { n: 1 }) }).click();

  await expect(page).toHaveURL(/\/vorrat$/);
  const entry = page.getByRole('link', { name: new RegExp(`Testwein-${project()}`) });
  await expect(entry).toContainText('2 Flaschen à 750 ml');

  await page.getByLabel(de.pantry.search).fill(`Testwein-${project()}`);
  const actions = page.getByRole('group', {
    name: fill(de.consume.actionsFor, { name: `Testwein-${project()}` }),
  });
  await actions.getByRole('button', { name: de.consume.used }).click();
  await page.getByRole('dialog').getByRole('button', { name: '1 Flasche' }).click();
  await expect(page.getByRole('status').filter({ hasText: de.consume.doneUsed })).toBeVisible();
  await expect(entry).toContainText('1 Flasche à 750 ml');
  // The unknown code is asked at the server and answers 404 on purpose.
  expect(errors.filter((message) => !message.includes('404'))).toEqual([]);
});

test('the barcode reader runs its WebAssembly from the own server under the CSP', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const errors = watchErrors(page);
  await page.goto('/');
  const origin = new URL(page.url()).origin;
  // The build names the reader's chunk in the precache list of the service worker.
  const worker = await (await page.request.get('/sw.js')).text();
  const chunk = /assets\/ponyfill-[\w-]+\.js/.exec(worker);
  // The reader is cached for scanning without a connection (V4).
  expect(worker).toContain('/wasm/zxing_reader.wasm');
  expect(chunk).not.toBeNull();
  const found = await page.evaluate(async (path) => {
    // Draws the EAN-13 4006381333931: guards, left half after the parity of the first digit, right half.
    const L = [
      '0001101',
      '0011001',
      '0010011',
      '0111101',
      '0100011',
      '0110001',
      '0101111',
      '0111011',
      '0110111',
      '0001011',
    ];
    const R = L.map((bits) =>
      Array.from(bits)
        .map((bit) => (bit === '0' ? '1' : '0'))
        .join(''),
    );
    const G = R.map((bits) => Array.from(bits).reverse().join(''));
    const parity = [
      'LLLLLL',
      'LLGLGG',
      'LLGGLG',
      'LLGGGL',
      'LGLLGG',
      'LGGLLG',
      'LGGGLG',
      'LGLGGL',
      'LGLGLG',
      'LGGLGL',
    ];
    const digits = Array.from('4006381333931', Number);
    const first = digits[0] ?? 0;
    let bits = '101';
    digits.slice(1, 7).forEach((d, i) => (bits += (parity[first]?.[i] === 'G' ? G : L)[d] ?? ''));
    bits += '01010';
    digits.slice(7).forEach((d) => (bits += R[d] ?? ''));
    bits += '101';
    const canvas = document.createElement('canvas');
    canvas.width = (bits.length + 20) * 3;
    canvas.height = 150;
    const context = canvas.getContext('2d');
    if (context === null) return ['no canvas'];
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    Array.from(bits).forEach((bit, i) => {
      if (bit === '1') context.fillRect((i + 10) * 3, 10, 3, 130);
    });
    const reader = (await import(`/${path}`)) as {
      BarcodeDetector: new (o: { formats: string[] }) => {
        detect(c: HTMLCanvasElement): Promise<{ rawValue: string }[]>;
      };
      prepareZXingModule(o: { overrides: { locateFile(p: string, prefix: string): string } }): void;
    };
    reader.prepareZXingModule({
      overrides: {
        locateFile: (p, prefix) => (p.endsWith('.wasm') ? '/wasm/zxing_reader.wasm' : prefix + p),
      },
    });
    const detector = new reader.BarcodeDetector({ formats: ['ean_13'] });
    return (await detector.detect(canvas)).map((code) => code.rawValue);
  }, chunk?.[0] ?? '');
  expect(found).toEqual(['4006381333931']);
  expect(requests).toContain(`${origin}/wasm/zxing_reader.wasm`);
  expect(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('data:'))).toEqual([]);
  // Without a session the start page asks /api/me and gets 401 on purpose (Falle Schritt 4).
  expect(errors.filter((message) => !message.includes('401'))).toEqual([]);
});

// V16: „Übernehmen“ in the Open Food Facts sheet fills a new line, by click and by finger tap; nothing is booked.
test.describe('Open Food Facts übernehmen', () => {
  // Without the service worker every request of the page reaches `page.route`, also in WebKit.
  test.use({ serviceWorkers: 'block' });
  for (const how of ['click', 'tap'] as const) {
    test(`a new line takes the found fields (${how})`, async ({ page, hasTouch }) => {
      test.skip(how === 'tap' && !hasTouch, 'tap only in the projects with touch');
      const code = '4000000000006';
      await withoutCamera(page);
      await stubOpenFoodFacts(page, code);
      await login(page);
      // The device asks the server for the unknown code and gets 404 on purpose (Falle X3).
      const errors = watchErrors(page, /\/api\/products\/by-code\/\d+$/);
      await syncRecipes(page);
      await syncPantry(page);

      await page.goto('/vorrat/einlagern');
      await typeCode(page, code);
      const row = page.getByRole('listitem').filter({ hasText: de.stockIn.newProduct });
      await expect(row).toContainText(code);
      // Without a food the line offers „Neues Lebensmittel“; with one it offers only „Ändern“ (FoodAssign).
      const newFood = row.getByRole('button', { name: `${de.foods.new}: ${code}` });
      await expect(newFood).toBeVisible();
      await row.getByRole('button', { name: de.products.lookup }).click();
      const apply = row.getByRole('button', { name: de.products.lookupApply });
      await expect(apply).toBeVisible();
      await apply[how]();

      await expect(apply).toHaveCount(0);
      await expect(row.getByLabel(de.stockIn.newProductName)).toHaveValue(offPreview.name);
      await expect(row.getByLabel(de.stockIn.newFill)).toHaveValue('750');
      await expect(row.getByLabel(de.stockIn.newFillUnit)).toHaveValue('g');
      await expect(
        row.getByRole('button', { name: `${de.foods.new}: ${offPreview.name}` }),
      ).toHaveCount(0);
      await expect(
        row.getByRole('button', { name: `${de.import.foodChange}: ${offPreview.name}` }),
      ).toBeVisible();
      expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
    });
  }
});

// Q5: „Zu vorhandenem Produkt“ turns a new line into a line of the product, by click and by finger tap; nothing is booked.
test.describe('Zu vorhandenem Produkt', () => {
  for (const how of ['click', 'tap'] as const) {
    test(`a new line takes the chosen product (${how})`, async ({ page, hasTouch }) => {
      test.skip(how === 'tap' && !hasTouch, 'tap only in the projects with touch');
      const name = `Testreis-${project()}-${how}`;
      const known = codeFor(how === 'click' ? 11 : 12);
      const unknown = codeFor(how === 'click' ? 13 : 14);
      await withoutCamera(page);
      await login(page);
      const errors = watchErrors(page, /\/api\/products\/by-code\/\d+$/);
      const created = await page.request.post('/api/products', {
        data: { product: { name, eans: [known], pack: { amount: 250, unit: 'g' } }, cents: 149 },
      });
      expect(created.status()).toBe(201);
      await syncRecipes(page);
      await syncPantry(page);

      await page.goto('/vorrat/einlagern');
      await typeCode(page, unknown);
      const row = page.getByRole('listitem').filter({ hasText: de.stockIn.newProduct });
      await expect(row).toContainText(unknown);
      await row.getByRole('button', { name: de.basket.toExisting }).click();
      await row.getByLabel(de.basket.toExisting).fill(name);
      const pick = row.getByRole('button', { name, exact: true });
      await expect(pick).toBeVisible();
      await pick[how]();

      const line = page.getByRole('listitem').filter({ hasText: name });
      await expect(line).toContainText(`+ ${unknown}`);
      await expect(line).toContainText('250 g');
      await expect(page.getByText(de.stockIn.newProduct)).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
});
