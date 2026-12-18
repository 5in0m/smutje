// Page "Lebensmittel": search, open, a month off "erhältlich" also leaves "Saison", save, reset to the default (ADR-022).
// All projects share one server: each project changes its own food, all in season in June.
// "Noch zuordnen" (F4): each project uses its own ingredient text.
import { expect, test, type Page, type Request } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { expectTidyLayout } from './layout.ts';
import {
  createRecipe,
  dropFood,
  discardChanges,
  dropFoodsNamed,
  leaveDialog,
  login,
  ownFood,
  syncPantry,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const FOOD_OF_PROJECT: Readonly<Record<string, string>> = {
  chrome: 'Spargel',
  firefox: 'Rhabarber',
  safari: 'Stachelbeere',
  tablet: 'Pfifferling',
  'phone-safari': 'Erbse',
  'phone-chrome': 'Zuckerschote',
};

const editFood = (page: Page) => page.getByRole('link', { name: de.foods.edit });

const june = (page: Page, row: string) =>
  page.getByRole('group', { name: row }).getByRole('button', { name: 'Juni', exact: true });

test('a month off "erhältlich" leaves "Saison" too, stays after saving and goes back on reset', async ({
  page,
}) => {
  const name = FOOD_OF_PROJECT[test.info().project.name];
  if (name === undefined) throw new Error('No food for this project.');
  await login(page);
  // After the login: before it, /api/me answers 401 on purpose.
  const errors = watchErrors(page);
  await syncRecipes(page);

  await page.goto('/lebensmittel');
  await expect(page.getByRole('heading', { name: de.foods.title, level: 2 })).toBeVisible();
  await page.getByLabel(de.foods.search).fill(name.toLowerCase());
  const entry = page
    .getByRole('main')
    .getByRole('link')
    .filter({ has: page.getByText(name, { exact: true }) });
  await expect(entry).toHaveCount(1);
  await entry.click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(page.getByLabel(de.foods.name, { exact: true })).toHaveCount(0);
  await editFood(page).click();
  await expect(page.getByText(de.foods.isDefault)).toBeVisible();

  await expect(june(page, de.foods.available)).toHaveAttribute('aria-pressed', 'true');
  await expect(june(page, de.foods.season)).toHaveAttribute('aria-pressed', 'true');
  await june(page, de.foods.available).click();
  await expect(june(page, de.foods.available)).toHaveAttribute('aria-pressed', 'false');
  await expect(june(page, de.foods.season)).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByText(de.foods.saved)).toBeVisible();
  await expect(editFood(page)).toBeVisible();
  await editFood(page).click();
  await expect(page.getByRole('button', { name: de.foods.reset })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(june(page, de.foods.available)).toHaveAttribute('aria-pressed', 'false');
  await expect(june(page, de.foods.season)).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: de.foods.reset }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(fill(de.foods.resetConfirm, { name }));
  await dialog.getByRole('button', { name: de.foods.reset }).click();
  await expect(page.getByText(de.foods.isDefault)).toBeVisible();
  await expect(june(page, de.foods.available)).toHaveAttribute('aria-pressed', 'true');
  await expect(june(page, de.foods.season)).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('the last month "erhältlich" stays and says why', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: reads, writes nothing');
  await login(page);
  await page.goto('/lebensmittel/stachelbeere/bearbeiten');
  const available = page.getByRole('group', { name: de.foods.available });
  await expect(available.getByRole('button', { name: 'Juni', exact: true })).toBeVisible();
  for (const month of ['Juni', 'Juli']) {
    await available.getByRole('button', { name: month, exact: true }).click();
  }
  await available.getByRole('button', { name: 'Aug.', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(de.foods.lastMonth);
  await expect(available.getByRole('button', { name: 'Aug.', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('the month buttons keep 44 × 44 px', async ({ page }) => {
  await login(page);
  await page.goto('/lebensmittel/apfel/bearbeiten');
  const buttons = page.getByRole('group', { name: de.foods.season }).getByRole('button');
  await expect(buttons).toHaveCount(12);
  await expect
    .poll(async () => {
      const boxes = await Promise.all((await buttons.all()).map((button) => button.boundingBox()));
      return Math.min(...boxes.map((box) => Math.min(box?.width ?? 0, box?.height ?? 0)));
    })
    .toBeGreaterThanOrEqual(44);
});

// Each project its own legume, so that the shared server sees no conflicting versions (M7).
const LEGUME_OF_PROJECT: Readonly<Record<string, string>> = {
  chrome: 'linsen',
  firefox: 'rote-linsen',
  safari: 'berglinsen',
  tablet: 'belugalinsen',
  'phone-safari': 'gelbe-linsen',
  'phone-chrome': 'linsen-dose',
};

/** Watches the requests of a page; `finished` holds the paths in the order they ended. */
function watchRequests(page: Page): { open: Set<Request>; finished: string[] } {
  const open = new Set<Request>();
  const finished: string[] = [];
  const end = (request: Request): void => {
    open.delete(request);
    finished.push(new URL(request.url()).pathname);
  };
  page.on('request', (request) => open.add(request));
  page.on('requestfinished', end);
  page.on('requestfailed', end);
  return { open, finished };
}

/**
 * Waits until no request runs and, when the list stands beside the editor, it has read again after
 * a save; reloading earlier aborts its requests, which Safari logs as errors (Falle V2).
 */
async function settled(
  page: Page,
  requests: ReturnType<typeof watchRequests>,
  since: number,
): Promise<void> {
  const split = (await page.getByRole('heading', { name: de.foods.unassignedTitle }).count()) > 0;
  await expect
    .poll(
      () =>
        requests.open.size === 0 &&
        (!split || requests.finished.slice(since).includes('/api/foods/unassigned')),
    )
    .toBe(true);
}

test('"Gruppe (DGE)": automatic by default, a choice stays after reload, "Automatisch" again', async ({
  page,
}) => {
  const id = LEGUME_OF_PROJECT[test.info().project.name];
  if (id === undefined) throw new Error('No legume for this project.');
  await login(page);
  const errors = watchErrors(page);
  const requests = watchRequests(page);
  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  const group = page.getByRole('combobox', { name: de.foods.group });
  const auto = fill(de.foods.groupAuto, { group: de.groups.huelsenfruechte });
  await expect(group.locator('option:checked')).toHaveText(auto);

  await group.selectOption('wurst');
  let since = requests.finished.length;
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByText(de.foods.saved)).toBeVisible();
  await settled(page, requests, since);
  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await expect(group.locator('option:checked')).toHaveText(de.groups.wurst);

  await group.selectOption('');
  since = requests.finished.length;
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByText(de.foods.saved)).toBeVisible();
  await settled(page, requests, since);
  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await expect(group.locator('option:checked')).toHaveText(auto);
  await expect(page.getByText(de.foods.isDefault)).toBeVisible();
  expect(errors).toEqual([]);
});

test('an own food: create, find, delete, undo, delete again', async ({ page }) => {
  // All projects share one server: the project name makes the food unique.
  const name = `Grünkohl-Pesto ${test.info().project.name}`;
  const row = page
    .getByRole('main')
    .getByRole('link')
    .filter({ has: page.getByText(name, { exact: true }) });
  await login(page);
  const errors = watchErrors(page);
  await syncRecipes(page);

  await page.goto('/lebensmittel');
  await page.getByRole('link', { name: de.foods.new }).click();
  await expect(page.getByRole('heading', { name: de.foods.new, level: 2 })).toBeVisible();
  await page.getByLabel(de.foods.name, { exact: true }).fill(name);
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await editFood(page).click();
  await expect(page.getByText(de.foods.own)).toBeVisible();

  // The editor's way back leads to the card, the card's to the list.
  await page.getByRole('link', { name: `← ${de.foods.title}` }).click();
  await expect(page.getByLabel(de.foods.name, { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: `← ${de.foods.title}` }).click();
  await page.getByLabel(de.foods.search).fill(name.toLowerCase());
  await expect(row).toHaveCount(1);

  await row.click();
  await editFood(page).click();
  await page.getByRole('button', { name: de.foods.delete }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.foods.delete }).click();
  const status = page.getByRole('status').filter({ hasText: de.foods.deleted });
  await expect(status).toBeVisible();
  await page.getByLabel(de.foods.search).fill(name.toLowerCase());
  await expect(row).toHaveCount(0);

  await status.getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.undone })).toBeVisible();
  await page.getByLabel(de.foods.search).fill(name.toLowerCase());
  await expect(row).toHaveCount(1);

  // Leave nothing behind for the next run.
  await row.click();
  await editFood(page).click();
  await page.getByRole('button', { name: de.foods.delete }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.foods.delete }).click();
  await expect(page.getByRole('status').filter({ hasText: de.foods.deleted })).toBeVisible();
  // The editor asks for the default of an own food and gets 404 on purpose (three loads above).
  expect(errors.filter((message) => !message.includes('404'))).toEqual([]);
});

test('the list "Ohne Lebensmittel": add and remove a term', async ({ page }) => {
  const term = `wasserlos${test.info().project.name.replace(/[^a-z]/g, '')}`;
  await login(page);
  await page.goto('/lebensmittel');
  const section = page.getByRole('region', { name: de.foods.ignoredTitle });
  await expect(section).toBeVisible();
  await section.getByLabel(de.foods.ignoredTitle).fill(term);
  await section.getByRole('button', { name: de.foods.ignoredAdd }).click();
  await expect(section.getByText(term, { exact: true })).toBeVisible();
  await page.reload();
  await expect(section.getByText(term, { exact: true })).toBeVisible();
  await section.getByRole('button', { name: `${term}: ${de.foods.ignoredRemove}` }).click();
  await expect(section.getByText(term, { exact: true })).toHaveCount(0);
});

test('"Noch zuordnen": a new food assigns an ingredient in two recipes, undo takes it back', async ({
  page,
}) => {
  const text = `Kürbiskernöl ${test.info().project.name}`;
  await login(page);
  const errors = watchErrors(page);
  const ids = [
    await createRecipe(page, { title: `Salat eins ${text}`, ingredients: [{ name: text }] }),
    await createRecipe(page, { title: `Salat zwei ${text}`, ingredients: [{ name: text }] }),
  ];
  await syncRecipes(page);

  await page.goto('/lebensmittel');
  const section = page.getByRole('region', { name: de.foods.unassignedTitle });
  const row = section.getByRole('listitem').filter({ hasText: text });
  await expect(row).toContainText(fill(de.foods.unassignedCount, { count: 2 }));
  await row.getByRole('button', { name: `${de.foods.new}: ${text}` }).click();
  const form = row.getByRole('form', { name: de.foods.new });
  await expect(form.getByLabel(de.foods.name)).toHaveValue(text);
  await form.getByRole('button', { name: de.foods.create }).click();

  const status = page
    .getByRole('status')
    .filter({ hasText: fill(de.foods.assigned, { text, count: 2 }) });
  await expect(status).toBeVisible();
  await expect(row).toHaveCount(0);
  const foodOf = async (id: string): Promise<string | undefined> => {
    const response = await page.request.get(`/api/recipes/${id}`);
    const body = (await response.json()) as { recipe: { ingredients: { foodId?: string }[] } };
    return body.recipe.ingredients[0]?.foodId;
  };
  const foodId = await foodOf(ids[0] ?? '');
  expect(foodId).toBeDefined();
  expect(await foodOf(ids[1] ?? '')).toBe(foodId);

  await status.getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.undone })).toBeVisible();
  await expect(row).toContainText(fill(de.foods.unassignedCount, { count: 2 }));
  expect(await foodOf(ids[0] ?? '')).toBeUndefined();

  // Leave no own food behind for the next run.
  const food = await page.request.get(`/api/foods/${foodId ?? ''}`);
  const { version } = (await food.json()) as { version: number };
  const deleted = await page.request.delete(
    `/api/foods/${foodId ?? ''}?version=${String(version)}`,
  );
  expect(deleted.status()).toBe(200);
  expect(errors).toEqual([]);
});

test('"Alles neu zuordnen" gives an assigned ingredient the newer food', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  await login(page);
  const errors = watchErrors(page);
  const id = await createRecipe(page, {
    title: `Curry ${test.info().project.name}`,
    ingredients: [{ name: 'Kokosmilch', foodId: 'milch' }],
  });
  await syncRecipes(page);

  await page.goto('/lebensmittel');
  const box = page.getByRole('region', { name: de.foods.reassignTitle });
  await box.getByRole('button', { name: de.foods.reassignRun }).click();
  await expect(page.getByRole('status').filter({ hasText: de.foods.reassignDone })).toBeVisible();
  await expect(box.getByText(de.foods.reassignNone)).toBeVisible();

  const response = await page.request.get(`/api/recipes/${id}`);
  const body = (await response.json()) as { recipe: { ingredients: { foodId?: string }[] } };
  expect(body.recipe.ingredients[0]?.foodId).toBe('kokosmilch');
  expect(errors).toEqual([]);
});

for (const size of [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
]) {
  test(`„Lebensmittel“, „Haushaltsartikel“ and „Produkte“ have the same head at ${String(size.width)} px (U12, U17)`, async ({
    page,
  }) => {
    const name = test.info().project.name;
    test.skip(name !== 'phone-safari' && name !== 'phone-chrome', 'phones only');
    await page.setViewportSize(size);
    await login(page);
    await syncRecipes(page);

    const top = async (label: string): Promise<number> => {
      const box = await page.getByLabel(label).boundingBox();
      if (box === null) throw new Error(`No box for ${label}.`);
      return box.y;
    };
    // The two links to the other pages (a row) and the „Neu …“ button; three buttons do not fit one row at 360 px.
    const links = async (
      a: string,
      b: string,
      create: string,
    ): Promise<[number, number, number]> => {
      const main = page.getByRole('main');
      const boxes = await Promise.all(
        [a, b, create].map((name) => main.getByRole('link', { name, exact: true }).boundingBox()),
      );
      const [first, second, third] = boxes;
      if (first === null || second === null || third === null || first === undefined)
        throw new Error('No box for the link row.');
      return [first.y, second?.y ?? 0, third?.y ?? 0];
    };

    await page.goto('/lebensmittel');
    await expect(page.getByRole('heading', { name: de.foods.title, level: 2 })).toBeVisible();
    const foodsSearch = await top(de.foods.search);
    const [foodsLink, foodsLink2, foodsNew] = await links(
      de.foods.toHousehold,
      de.foods.toProducts,
      de.foods.new,
    );

    await page.goto('/haushaltsartikel');
    await expect(page.getByRole('heading', { name: de.household.title, level: 2 })).toBeVisible();
    const householdSearch = await top(de.household.search);
    const [householdLink, householdLink2, householdNew] = await links(
      de.foods.title,
      de.household.toProducts,
      de.household.new,
    );

    await page.goto('/produkte');
    await expect(page.getByRole('heading', { name: de.products.title, level: 2 })).toBeVisible();
    const productsSearch = await top(de.products.search);
    const [productsLink, productsLink2, productsNew] = await links(
      de.products.toFoods,
      de.products.toHousehold,
      de.products.new,
    );

    expect(Math.abs(foodsSearch - householdSearch)).toBeLessThanOrEqual(1);
    expect(Math.abs(foodsSearch - productsSearch)).toBeLessThanOrEqual(1);
    expect(Math.abs(productsLink - productsLink2)).toBeLessThanOrEqual(1);
    expect(productsNew).toBeGreaterThanOrEqual(productsLink - 1);
    expect(Math.abs(foodsLink - foodsLink2)).toBeLessThanOrEqual(1);
    expect(foodsNew).toBeGreaterThanOrEqual(foodsLink - 1);
    expect(Math.abs(householdLink - householdLink2)).toBeLessThanOrEqual(1);
    expect(householdNew).toBeGreaterThanOrEqual(householdLink - 1);
  });
}

test('„Darf nie leer sein“ and the location are kept; „Neu im Vorrat“ suggests that location (V11)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const name = `Tiefkühlbutter ${test.info().project.name}`;
  await login(page);
  await dropFoodsNamed(page, name);
  // No error check: the editor of an own food asks for its default, which answers 404 on purpose.
  const id = await ownFood(page, name);
  await syncRecipes(page);

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await page.getByLabel(de.keep.neverEmpty).check();
  await page.getByLabel(de.keep.min).fill('1,5');
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByText(de.keep.needUnit)).toBeVisible();
  await page.locator('select[name="keep-unit"]').selectOption('kg');
  await page.getByLabel(de.keep.location).selectOption({ label: 'Tiefkühler' });
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.foods.saved })).toBeVisible();

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await expect(page.getByLabel(de.keep.neverEmpty)).toBeChecked();
  await expect(page.getByLabel(de.keep.min)).toHaveValue('1,5');
  await expect(page.getByLabel(de.keep.location)).toHaveValue('tiefkuehler');

  await syncRecipes(page);
  await syncPantry(page);
  await page.getByRole('link', { name: de.pantry.new }).click();
  await page.getByLabel(de.pantry.field.food).fill(name);
  await expect(page.getByLabel(de.pantry.field.location)).toHaveValue('tiefkuehler');
  await dropFood(page, id);
});

test('„Umrechnung“: Richtwert im Steckbrief, eigener Wert im Editor, bleibt nach dem Laden (K7)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const name = `Kürbiskern ${test.info().project.name}`;
  await login(page);
  await dropFoodsNamed(page, name);
  // No error check: the editor of an own food asks for its default, which answers 404 on purpose.
  const id = await ownFood(page, name);
  await syncRecipes(page);

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  const piece = page.getByLabel(de.foods.measures.stueck);
  await expect(piece).toHaveValue('');
  await piece.fill('0');
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByText(de.foods.measures.bad)).toBeVisible();
  await piece.fill('120');
  await page.getByLabel(de.foods.measures.bare).selectOption('zweig');
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.foods.saved })).toBeVisible();
  await expect(page.getByText('1 Stück wiegt 120 g', { exact: true })).toBeVisible();
  await expect(page.getByText('Zahl ohne Einheit: Zweig', { exact: true })).toBeVisible();

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await expect(page.getByLabel(de.foods.measures.stueck)).toHaveValue('120');
  await expect(page.getByLabel(de.foods.measures.bare)).toHaveValue('zweig');

  await page.goto('/lebensmittel/knoblauch/bearbeiten');
  const bare = page.getByLabel(de.foods.measures.bare);
  await expect(bare).toHaveValue('');
  await expect(bare.locator('option:checked')).toHaveText('Richtwert (Zehe)');
  await dropFood(page, id);
});

test('Speichern zeigt alle Fehler auf einmal: Umrechnung und Nährwerte (Q10)', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const name = `Wirsing ${test.info().project.name}`;
  await login(page);
  await dropFoodsNamed(page, name);
  // No error check: the editor of an own food asks for its default, which answers 404 on purpose.
  const id = await ownFood(page, name);
  await syncRecipes(page);

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await page.getByLabel(de.foods.measures.stueck).fill('0');
  await page.getByLabel(de.foods.nutrientFields.kcal).fill('25');
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByText(de.foods.measures.bad)).toBeVisible();
  await expect(page.getByText(de.foods.nutrientsPartial)).toBeVisible();
  await dropFood(page, id);
});

test('„Nährwerte je 100 g“: acht eigene Werte im Editor, Steckbrief zeigt Werte und Quelle (M16)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const name = `Kohlrabi-Mus ${test.info().project.name}`;
  await login(page);
  await dropFoodsNamed(page, name);
  // No error check: the editor of an own food asks for its default, which answers 404 on purpose.
  const id = await ownFood(page, name);
  await syncRecipes(page);

  await page.goto(`/lebensmittel/${id}`);
  await expect(page.getByText(de.foods.nutrientsNone)).toBeVisible();

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  const fields = de.foods.nutrientFields;
  await page.getByLabel(fields.kcal).fill('25');
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByText(de.foods.nutrientsPartial)).toBeVisible();
  const values: [string, string][] = [
    [fields.kcal, '25'],
    [fields.protein, '1,7'],
    [fields.fat, '0,1'],
    [fields.satFat, '0'],
    [fields.carbs, '3,7'],
    [fields.sugar, '2,6'],
    [fields.fiber, '1,5'],
    [fields.salt, '0,1'],
  ];
  for (const [label, value] of values) await page.getByLabel(label).fill(value);
  await page.getByRole('button', { name: de.foods.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.foods.saved })).toBeVisible();

  await page.goto(`/lebensmittel/${id}`);
  await expect(
    page.getByText(
      'Je 100 g: 25 kcal · 1,7 g Eiweiß · 0,1 g Fett · 3,7 g Kohlenhydrate · 2,6 g Zucker · 1,5 g Ballaststoffe · 0,1 g Salz',
    ),
  ).toBeVisible();
  await expect(page.getByText(de.foods.nutrientsOwn)).toBeVisible();
  await dropFood(page, id);
});

test('a food opens as a card without fields; „Lebensmittel bearbeiten“ opens the form, „Abbrechen“ comes back (U21)', async ({
  page,
}) => {
  await login(page);
  await syncRecipes(page);
  await page.goto('/lebensmittel/apfel');
  await expect(page.getByRole('heading', { name: 'Apfel', level: 2 })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(de.aisles.obst);
  await expect(page.getByLabel(de.foods.name, { exact: true })).toHaveCount(0);

  await editFood(page).click();
  await expect(page.getByLabel(de.foods.name, { exact: true })).toHaveValue('Apfel');
  await page.getByRole('link', { name: de.editor.cancel }).click();
  await expect(page.getByRole('heading', { name: 'Apfel', level: 2 })).toBeVisible();
  await expect(page.getByLabel(de.foods.name, { exact: true })).toHaveCount(0);
  if (test.info().project.name === 'chrome') {
    await page.setViewportSize({ width: 320, height: 568 });
    await expectTidyLayout(page);
  }
});

test('without a usable AI the food editor shows no AI button (X9)', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const name = `KI aus ${test.info().project.name}`;
  await login(page);
  await dropFoodsNamed(page, name);
  const id = await ownFood(page, name);
  await syncRecipes(page);
  // The AI is set up in the test only as far as the status says: here it is off (no key).
  await page.route('**/api/ai/status', (route) =>
    route.fulfill({
      json: {
        enabled: false,
        reason: 'no-key',
        images: false,
        budgetEur: 5,
        spentMicroUsd: 0,
        month: '2026-12',
      },
    }),
  );

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await expect(page.getByLabel(de.foods.name, { exact: true })).toHaveValue(name);
  await expect(page.getByRole('button', { name: de.foods.suggestExtras })).toHaveCount(0);
  await dropFood(page, id);
});

test('a set up AI that does not answer says why (X9)', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const name = `KI Frist ${test.info().project.name}`;
  await login(page);
  await dropFoodsNamed(page, name);
  const id = await ownFood(page, name);
  await syncRecipes(page);
  // The AI is set up, but the suggestion comes back empty with the reason "timeout".
  await page.route('**/api/ai/status', (route) =>
    route.fulfill({
      json: {
        enabled: true,
        images: false,
        budgetEur: 5,
        spentMicroUsd: 0,
        month: '2026-12',
      },
    }),
  );
  await page.route('**/api/foods/suggest-extras', (route) =>
    route.fulfill({
      json: {
        suggestion: null,
        ai: { used: false, failed: 'timeout', costMicroUsd: 0 },
      },
    }),
  );

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await page.getByRole('button', { name: de.foods.suggestExtras }).click();
  await expect(page.getByRole('status').filter({ hasText: de.ai.reasons.timeout })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: de.foods.suggestFailed })).toHaveCount(0);
  await dropFood(page, id);
});

test('"Nährwerte schätzen" fills only empty fields and saves nothing (M17)', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  const name = `KI Werte ${test.info().project.name}`;
  await login(page);
  await dropFoodsNamed(page, name);
  const id = await ownFood(page, name);
  await syncRecipes(page);
  await page.route('**/api/ai/status', (route) =>
    route.fulfill({
      json: { enabled: true, images: false, budgetEur: 5, spentMicroUsd: 0, month: '2026-12' },
    }),
  );
  await page.route('**/api/foods/suggest-nutrients', (route) =>
    route.fulfill({
      json: {
        suggestion: {
          kcal: 282,
          protein: 14.1,
          fat: 13,
          satFat: 2.1,
          carbs: 34.9,
          sugar: 10.3,
          fiber: 34.9,
          salt: 0.1,
        },
        ai: { used: true, costMicroUsd: 1000 },
      },
    }),
  );

  await page.goto(`/lebensmittel/${id}/bearbeiten`);
  await page.locator('input[name="nutrient-kcal"]').fill('300');
  await page.getByRole('button', { name: de.foods.suggestNutrients }).click();
  await expect(
    page.getByRole('status').filter({ hasText: de.foods.suggestedNutrients }),
  ).toBeVisible();
  // The typed value stays, the empty ones are filled and framed.
  await expect(page.locator('input[name="nutrient-kcal"]')).toHaveValue('300');
  await expect(page.locator('input[name="nutrient-protein"]')).toHaveValue('14,1');
  await expect(page.locator('[data-ai-nutrients]')).toHaveCount(1);
  await dropFood(page, id);
});

test('the food editor asks before leaving with unsaved changes (Q6)', async ({ page }) => {
  await login(page);
  await syncRecipes(page);
  await page
    .goto('/lebensmittel')
    .then(() => page.getByRole('link', { name: de.foods.new }).click());
  const cancel = page.getByRole('link', { name: de.editor.cancel, exact: true });
  const field = page.getByLabel(de.foods.name, { exact: true });

  // Without a change the editor lets go at once.
  await cancel.click();
  await expect(page).toHaveURL(new RegExp('/lebensmittel$'));
  await expect(leaveDialog(page)).toBeHidden();

  // With a change it asks; „Weiter bearbeiten“ keeps what was typed.
  await page
    .goto('/lebensmittel')
    .then(() => page.getByRole('link', { name: de.foods.new }).click());
  await field.fill(`Getippt ${test.info().project.name}`);
  await cancel.click();
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
  await expect(leaveDialog(page)).toBeHidden();
  await expect(field).toHaveValue(`Getippt ${test.info().project.name}`);

  // „Verwerfen“ leaves.
  await cancel.click();
  await discardChanges(page);
  await expect(page).toHaveURL(new RegExp('/lebensmittel$'));
});

test('"Ohne Lebensmittel" without network: one note, the buttons are off (C5)', async ({
  page,
  context,
}) => {
  await login(page);
  await syncRecipes(page);
  await page.goto('/lebensmittel');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  const section = page.getByRole('region', { name: de.foods.ignoredTitle });
  // The food list says it once at the top; the section only greys out.
  await expect(page.getByText(de.foods.needOnline)).toHaveCount(1);
  await expect(page.getByText(de.foods.needOnline)).toBeVisible();
  await expect(section.getByLabel(de.foods.ignoredTitle)).toBeDisabled();
  await expect(section.getByRole('button', { name: de.foods.ignoredAdd })).toBeDisabled();
});
