// The shopping list in the browser: create it from the plan, tick off, send, remove an own line (E15), set its amount later (E17), a conflict of two devices, sorted for a store with „Anderswo planen“, suggestions while typing, writing down without network, and the evaluation of what was bought (ADR-013, ADR-014, ADR-017, ADR-035, ADR-043).
// Chrome only: there is one list per household, and the browsers share one server.
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { shoppingSnapshotResponse } from '../../src/domain/contract/shopping.ts';
import { foodCatalog } from '../../src/domain/foods/catalog.de.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { lineAmountText } from '../../src/ui/shopping-view.ts';
import { expectTidyLayout } from './layout.ts';
import {
  createPlanEntry,
  createRecipe,
  createShoppingList,
  dayInBrowser,
  login,
  openShoppingMore,
  syncPantry,
  syncShopping,
} from './helpers.ts';

// One list for all: the tests run one after the other.
test.describe.configure({ mode: 'default' });

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one list on the shared server');
});

/**
 * Removes the own open lines whose name matches, over the API. The list is never replaced (E18, ADR-074),
 * so lines of earlier tests stay; a test that adds a line of a fixed name starts by removing it.
 */
async function removeOwnLines(page: Page, names: RegExp): Promise<void> {
  const read = async () => {
    const response = await page.request.get('/api/sync/shopping');
    return shoppingSnapshotResponse.parse(await response.json()).list;
  };
  const start = await read();
  if (start === null) throw new Error('no list');
  for (const line of start.list.lines.filter((l) => l.manual && names.test(l.name))) {
    const current = await read();
    const response = await page.request.post(`/api/shopping/lists/${start.list.id}/lines/remove`, {
      data: { version: current?.version ?? 1, key: line.key },
    });
    expect([200, 422]).toContain(response.status()); // 422: not open (bought), stays in the archive
  }
}

/** A recipe with the made-up ingredients, planned for today. */
async function planToday(page: Page, names: string[]): Promise<void> {
  const recipeId = await createRecipe(page, {
    title: `Zettel ${names.join(' ')}`,
    ingredients: names.map((name) => ({ amount: 100, unit: 'g', name })),
  });
  await createPlanEntry(page, { date: await dayInBrowser(page, 0), recipeId });
}

/** The line is a checkbox whose name starts with the name of the article (E5). */
const lineButton = (page: Page, name: string) =>
  page.getByRole('checkbox', { name: new RegExp(`^${name}`) });
const lineItem = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: lineButton(page, name) });

/** Opens the folded section of done and sent lines (E5). */
async function openArchive(page: Page): Promise<void> {
  await page
    .locator('details.archive')
    .getByText(/^Archiviert/)
    .click();
  await expect(page.locator('details.archive')).toHaveAttribute('open', '');
}

/** Sends; with items booked the note with „Rückgängig“ says how many, else the bar says „Gesendet.“. */
async function send(page: Page, booked: number): Promise<void> {
  const bar = page.getByRole('region', { name: de.shopping.send });
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await bar.getByRole('button', { name: de.shopping.send }).click();
  if (booked > 0) {
    await expect(page.getByText(fill(de.shopping.sent, { n: booked }))).toBeVisible();
  } else await expect(bar.getByRole('status')).toHaveText(de.shopping.sentOnly);
}

async function loggedIn(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await login(page);
  return page;
}

test('create the list from the plan, tick off, send: the line goes to the archive', async ({
  page,
}) => {
  const name = 'Zettelprobe Senden';
  await login(page);
  await planToday(page, [name]);
  await page.goto('/einkauf');

  await openShoppingMore(page);
  // Another test may have made the one list already; then the device has it and only matches it.
  const create = page.getByRole('button', { name: de.shopping.create, exact: true });
  if (await create.isVisible()) {
    await create.click();
    const dialog = page.getByRole('dialog', { name: de.shopping.create });
    await expect(dialog.getByText(/^\d+ Zeilen$/)).toBeVisible();
    await dialog.getByRole('button', { name: de.shopping.create, exact: true }).click();
  } else {
    await page.getByRole('button', { name: de.shopping.syncPlan }).click();
    const refresh = page.getByRole('dialog', { name: de.shopping.refresh });
    await refresh.getByRole('button', { name: de.shopping.apply }).click();
  }
  await expect(lineButton(page, name)).toBeVisible();

  await lineButton(page, name).click();
  // Ticked, the line stays struck through in its group until sent, and keeps the focus.
  await expect(lineButton(page, name)).toHaveAttribute('aria-checked', 'true');
  await expect(lineButton(page, name)).toBeFocused();
  await expect(lineItem(page, name)).toHaveClass(/done/);
  await expect(lineItem(page, name).getByText(de.shopping.unsent)).toBeVisible();
  await expect(page.getByText(fill(de.shopping.sendBar, { n: 1 }))).toBeVisible();

  await send(page, 1);
  const archive = page.locator('details.archive');
  // The list is never replaced (E18), so the archive holds more than this one line.
  await expect(archive.getByText(/^Archiviert/)).toBeVisible();
  await expect(archive).not.toHaveAttribute('open');
  await expect(lineButton(page, name)).toBeHidden();
  await openArchive(page);
  await expect(lineItem(page, name).getByText(de.shopping.unsent)).toHaveCount(0);
  await expect(lineItem(page, name).getByText(de.shopping.status.bought)).toBeVisible();
  await expect(lineButton(page, name)).toBeDisabled();

  // E11: a change in the plan shows its count on the button beside „+ hinzufügen“; „Übernehmen“ clears it.
  await planToday(page, [`${name} Zusatz`]);
  await syncShopping(page);
  const counted = page.getByRole('button', { name: fill(de.shopping.syncPlanCount, { n: 1 }) });
  await expect(counted).toBeVisible();
  await counted.click();
  const refresh = page.getByRole('dialog', { name: de.shopping.refresh });
  await expect(refresh).toBeVisible();
  await expect(refresh.getByLabel(de.shopping.from)).toHaveValue(await dayInBrowser(page, 0));
  await expect(refresh.getByLabel(de.shopping.to)).toHaveValue(await dayInBrowser(page, 6));
  await expect(page.getByText(/^Plan vom /)).toBeVisible();
  await refresh.getByRole('button', { name: de.shopping.apply }).click();
  await syncShopping(page);
  const plain = page.getByRole('button', { name: de.shopping.syncPlan, exact: true });
  await expect(plain).toBeVisible();

  // On a narrow phone both buttons sit in one row, the plan button on the right of „hinzufügen“.
  await page.setViewportSize({ width: 320, height: 640 });
  const add = page.getByRole('button', { name: de.shopping.addLine, exact: true });
  await expect
    .poll(async () => {
      const a = await add.boundingBox();
      const b = await plain.boundingBox();
      return a !== null && b !== null && Math.round(a.y) === Math.round(b.y) && b.x > a.x;
    })
    .toBe(true);
  await expectTidyLayout(page);
});

test('two devices tick off on their own: the second sees the conflict and resolves it', async ({
  page,
  browser,
}) => {
  const same = 'Zettelprobe Beide';
  const differ = 'Zettelprobe Anders';
  await login(page);
  await planToday(page, [same, differ]);
  await createShoppingList(page);
  await syncShopping(page);
  const other = await loggedIn(browser);
  await syncShopping(other);

  // Both tick before either sends: the events share their base.
  await lineButton(page, same).click();
  await lineButton(page, differ).click();
  await lineButton(other, same).click();
  await lineButton(other, differ).click({ button: 'right' });
  await send(page, 2);
  await send(other, 0);

  await expect(lineItem(other, same).getByText(de.shopping.status.conflict)).toBeVisible();
  await lineButton(other, differ).click();
  const sheet = other.getByRole('dialog', { name: differ });
  await expect(sheet.getByText(de.shopping.conflict)).toBeVisible();
  await expect(sheet.getByText(new RegExp(`\\d\\d\\.\\d\\d\\. \\d\\d:\\d\\d · Crew`))).toHaveCount(
    2,
  );
  const take = sheet.getByRole('button', { name: de.shopping.conflictTake });
  await expect(take).toHaveCount(2);
  // The heads come by time; the second is this device's "nicht gekauft".
  await take.nth(1).click();
  await expect(sheet).toHaveCount(0);
  await other.getByText(fill(de.shopping.notBoughtSection, { n: 1 })).click();
  await expect(lineItem(other, differ).getByText(de.shopping.status['not-bought'])).toBeVisible();
  // A second long press (right click) brings it back to the open lines.
  // A not-bought line is aria-disabled for a tap, so the right click is forced.
  await lineButton(other, differ).click({ button: 'right', force: true });
  await expect(lineItem(other, differ).getByText(de.shopping.status['not-bought'])).toHaveCount(0);

  await lineButton(other, same).click();
  const both = other.getByRole('dialog', { name: same });
  await expect(both.getByRole('button', { name: de.shopping.conflictTake })).toHaveCount(0);
  await expect(both.getByRole('button', { name: de.shopping.conflictBoth })).toBeVisible();
  await both.getByRole('button', { name: de.shopping.conflictOnce }).click();
  await expect(both).toHaveCount(0);
  // Bought once and sent: it is archived now.
  await openArchive(other);
  await expect(lineItem(other, same).getByText(de.shopping.status.bought)).toBeVisible();
  await other.context().close();
});

test('sending bought lines books them into the pantry once, and undo takes them out', async ({
  page,
}) => {
  const first = 'Buchprobe Eins';
  const second = 'Buchprobe Zwei';
  await login(page);
  await planToday(page, [first, second]);
  await createShoppingList(page);
  await syncShopping(page);

  await lineButton(page, first).click();
  await lineButton(page, second).click();
  const bar = page.getByRole('region', { name: de.shopping.send });
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await expect(bar.getByText(fill(de.shopping.sendWillBook, { n: 2 }))).toBeVisible();
  await bar.getByRole('button', { name: de.shopping.send }).click();
  const toast = page.getByRole('status').filter({ hasText: fill(de.shopping.sent, { n: 2 }) });
  await expect(toast).toBeVisible();

  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.pantry })
    .click();
  const booked = page.getByRole('listitem').filter({ hasText: /^Buchprobe (Eins|Zwei)/ });
  await expect(booked).toHaveCount(2);
  await toast.getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.undone })).toBeVisible();
  await expect(booked).toHaveCount(0);
});

test('in the send summary an item can be struck: it stays a purchase but not in the pantry (E8)', async ({
  page,
}) => {
  const kept = 'Auswahlprobe Eins';
  const struck = 'Auswahlprobe Zwei';
  await login(page);
  await planToday(page, [kept, struck]);
  await createShoppingList(page);
  await syncShopping(page);

  await lineButton(page, kept).click();
  await lineButton(page, struck).click();
  const bar = page.getByRole('region', { name: de.shopping.send });
  await bar.getByRole('button', { name: de.shopping.send }).click();
  const item = (name: string) => bar.getByRole('checkbox', { name: new RegExp(`^${name}`) });
  await expect(bar.getByText(de.shopping.sendTapHint)).toBeVisible();

  await item(struck).click();
  await expect(item(struck)).toHaveAttribute('aria-checked', 'false');
  await expect(item(struck)).toHaveAccessibleName(`${struck}, ${de.shopping.notToPantry}`);
  await expect(item(struck).locator('.struck')).toHaveCount(1);
  // Left edge: the text starts at most 16 px right of the list's left edge (U19).
  await expect
    .poll(async () => {
      const box = await item(kept).boundingBox();
      const list = await bar.locator('ul.items').boundingBox();
      if (!box || !list) throw new Error('no box');
      return box.x - list.x;
    })
    .toBeLessThanOrEqual(16);
  await expect(bar.getByText(fill(de.shopping.sendWillBook, { n: 1 }))).toBeVisible();
  await expect(bar.getByText(fill(de.shopping.sendNotToPantry, { n: 1 }))).toBeVisible();

  // A second tap takes it back, a third strikes it again.
  await item(struck).click();
  await expect(item(struck)).toHaveAttribute('aria-checked', 'true');
  await expect(item(struck).locator('.struck')).toHaveCount(0);
  await expect(bar.getByText(fill(de.shopping.sendWillBook, { n: 2 }))).toBeVisible();
  await item(struck).click();
  await expect(item(struck)).toHaveAttribute('aria-checked', 'false');
  await expect(item(struck).locator('.struck')).toHaveCount(1);

  await bar.getByRole('button', { name: de.shopping.send }).last().click();
  await expect(
    page.getByText(
      `${fill(de.shopping.sent, { n: 1 })} · ${fill(de.shopping.sentSkipped, { n: 1 })}`,
    ),
  ).toBeVisible();

  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.pantry })
    .click();
  await expect(page.getByRole('listitem').filter({ hasText: new RegExp(`^${kept}`) })).toHaveCount(
    1,
  );
  await expect(
    page.getByRole('listitem').filter({ hasText: new RegExp(`^${struck}`) }),
  ).toHaveCount(0);
});

/** Buys the named lines over the API, so that the evaluation has purchases (step A1). A shorter range first drops lines bought before; the list is never replaced (E18, ADR-074). */
async function buyOverApi(page: Page, names: string[]): Promise<void> {
  await createShoppingList(page, 5);
  await createShoppingList(page);
  const snapshot = async () => {
    const response = await page.request.get('/api/sync/shopping');
    return shoppingSnapshotResponse.parse(await response.json());
  };
  const start = (await snapshot()).list;
  if (start === null) throw new Error('no list');
  let version = start.version;
  for (const name of names) {
    const added = await page.request.post(`/api/shopping/lists/${start.list.id}/lines`, {
      data: { version, name },
    });
    expect(added.status()).toBe(200);
    version = ((await added.json()) as { version: number }).version;
  }
  const lines = (await snapshot()).list?.list.lines ?? [];
  const events = names.map((name) => ({
    id: randomUUID(),
    listId: start.list.id,
    key: lines.find((line) => line.name === name)?.key ?? '',
    basedOn: null,
    status: 'bought',
    at: new Date().toISOString(),
  }));
  const sent = await page.request.post('/api/shopping/events', { data: { events } });
  expect(sent.status()).toBe(200);
}

test('the evaluation ranks the bought products and keeps them when the range changes', async ({
  page,
}) => {
  const often = 'Auswertungsprobe Nudeln';
  const once = 'Auswertungsprobe Zwiebeln';
  await login(page);
  await buyOverApi(page, [often, once]);
  await buyOverApi(page, [often]);

  await page.goto('/auswertung');
  await expect(page.getByRole('heading', { name: de.stats.title })).toBeVisible();
  const list = page.getByRole('list').filter({ hasText: often });
  await expect(list.getByRole('listitem').filter({ hasText: often })).toContainText(
    fill(de.stats.count, { n: 2 }),
  );
  await expect(list.getByRole('listitem').filter({ hasText: once })).toContainText(
    fill(de.stats.count, { n: 1 }),
  );
  await expect(
    page.getByRole('img', { name: /Auswertungsprobe Nudeln wurde 2-mal gekauft\./ }),
  ).toBeVisible();

  const year = page.getByRole('button', { name: de.stats.range.year });
  await year.click();
  await expect(year).toHaveAttribute('aria-pressed', 'true');
  await expect(list.getByRole('listitem').filter({ hasText: often })).toContainText(
    fill(de.stats.count, { n: 2 }),
  );

  // The other views show the same purchases, each with a table or list besides the picture (step A2).
  await page.getByRole('tab', { name: de.stats.tab.calendar }).click();
  await expect(page.getByTestId('stats-calendar')).toBeVisible();
  await expect(page.getByTestId('stats-calendar-list').getByRole('listitem')).toHaveCount(1);
  await page.getByRole('tab', { name: de.stats.tab.byMonth }).click();
  const row = page.getByTestId('stats-month-table').getByRole('row').filter({ hasText: often });
  await expect(row).toContainText('2');
  await page.getByRole('tab', { name: de.stats.tab.spend }).click();
  await expect(page.getByTestId('stats-spend')).toBeVisible();
  await page.getByRole('button', { name: de.stats.spend.week }).click();
  await expect(page.getByRole('button', { name: de.stats.spend.week })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Other tests of this file buy too, so the number is not fixed; the note must be there.
  await expect(page.getByText(/Einkäufe ohne Preis nicht mitgezählt/)).toBeVisible();
});

/** Creates a store over the API and gives its id. */
async function createStore(page: Page, store: Record<string, unknown>): Promise<string> {
  const response = await page.request.post('/api/stores', { data: { store } });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test('the list follows the aisles of the chosen store, and a line goes to another store', async ({
  page,
}) => {
  await login(page);
  const sorter = await createStore(page, {
    name: 'Sortierladen Probe',
    aisleOrder: ['gemuese', 'obst'],
    foodIds: ['apfel'],
  });
  const other = await createStore(page, { name: 'Apfelstand Probe', foodIds: ['apfel'] });
  await planToday(page, ['Zwiebel', 'Apfel']);
  await createShoppingList(page);
  await syncShopping(page);

  const aisles = page.getByRole('heading', { level: 3 });
  const order = async (): Promise<number> => {
    const names = await aisles.allTextContents();
    return names.indexOf(de.aisles.gemuese) - names.indexOf(de.aisles.obst);
  };
  await expect(aisles.filter({ hasText: de.aisles.obst })).toBeVisible();
  expect(await order()).toBeGreaterThan(0);

  await openShoppingMore(page);
  await page.getByLabel(de.shopping.store).selectOption({ label: 'Sortierladen Probe' });
  await expect.poll(order).toBeLessThan(0);
  await page.reload();
  await openShoppingMore(page);
  await expect(page.getByLabel(de.shopping.store)).toHaveValue(sorter);
  await expect.poll(order).toBeLessThan(0);

  const apple = lineItem(page, 'Apfel,');
  await page.getByRole('button', { name: fill(de.shopping.menu.open, { name: 'Apfel' }) }).click();
  await apple
    .getByRole('button', { name: fill(de.shopping.planAt, { laden: 'Apfelstand Probe' }) })
    .click();
  await expect(
    apple.getByText(fill(de.shopping.elsewhereAt, { laden: 'Apfelstand Probe' })),
  ).toBeVisible();
  await send(page, 0);
  await expect(apple.getByText(de.shopping.unsent)).toHaveCount(0);
  await expect(
    apple.getByText(fill(de.shopping.elsewhereAt, { laden: 'Apfelstand Probe' })),
  ).toBeVisible();

  // Sorting „Laden“: the apple is in the section of the store it was planned at (L2).
  await page.getByRole('button', { name: de.shopping.sort.store }).click();
  const section = (name: string): Locator =>
    page.locator('section.group').filter({ has: page.getByRole('heading', { name }) });
  await expect(
    section('Apfelstand Probe').getByRole('checkbox', { name: /^Apfel,/ }),
  ).toBeVisible();
  // „Kein Laden“ takes the own choice back: the apple moves to „Überall“.
  await page.getByRole('button', { name: fill(de.shopping.menu.open, { name: 'Apfel' }) }).click();
  await apple.getByRole('button', { name: de.shopping.storeNone }).click();
  await expect(
    section(de.shopping.storeAnywhere).getByRole('checkbox', { name: /^Apfel,/ }),
  ).toBeVisible();
  await expect(section('Apfelstand Probe')).toHaveCount(0);

  for (const id of [sorter, other]) {
    expect((await page.request.delete(`/api/stores/${id}?version=1`)).status()).toBe(200);
  }
});

test('on the phone: the field comes first, lines are checkboxes, sorting holds, sizes fit (E5)', async ({
  page,
}) => {
  // „Tomaten“ is matched to the food, so the line is called „Tomate“.
  const tomato = 'Tomate';
  const sugar = 'Zucker Handprobe';
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await planToday(page, [sugar, 'Tomaten']);
  await createShoppingList(page);
  await removeOwnLines(page, /^Kerzen Handprobe/);
  await syncShopping(page);

  // The field is a combobox since E6, and still the first field of the page.
  const field = page.getByRole('combobox').first();
  await expect(field).toHaveAccessibleName(de.shopping.addName);
  await field.fill('Kerzen Handprobe');
  await field.press('Enter');
  await expect(lineButton(page, 'Kerzen Handprobe')).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await expect(page.locator('p.sr-only[aria-live="polite"]')).toHaveText(
    fill(de.shopping.announceAdded, { name: 'Kerzen Handprobe' }),
  );

  const tomatoBox = page.getByRole('checkbox', { name: /^Tomate,/ });
  await expect(tomatoBox).toHaveAttribute('aria-checked', 'false');
  await tomatoBox.click();
  await expect(tomatoBox).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('p.sr-only[aria-live="polite"]')).toContainText(
    `${tomato} gekauft. Noch`,
  );

  const sorts = page.getByRole('group', { name: de.shopping.sortLabel });
  await sorts.getByRole('button', { name: de.shopping.sort.alpha }).click();
  await expect(sorts.getByRole('button', { name: de.shopping.sort.alpha })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.reload();
  await expect(
    page.getByRole('group', { name: de.shopping.sortLabel }).getByRole('button', {
      name: de.shopping.sort.alpha,
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('list', { name: de.shopping.sort.alpha })).toBeVisible();

  // Sizes once the list rests: each line at least 56 px high, „⋯“ at least 44 × 44 px.
  const rows = page.locator('li[data-key]:visible'); // the folded archive has no size to measure
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    await expect
      .poll(async () => (await row.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(56);
    const menu = row.getByRole('button', { name: /^Mehr zu / });
    const box = await menu.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test('suggestions while typing: a spelling, a line already there, a product, newest first (E6)', async ({
  page,
}) => {
  await login(page);
  await planToday(page, ['Mehl Trefferprobe']);
  await createShoppingList(page);
  await removeOwnLines(page, /^(Lauch|Zwiebeln Trefferprobe)/);
  await syncShopping(page);

  const field = page.getByRole('combobox', { name: de.shopping.addName });
  const options = page
    .getByRole('listbox', { name: de.shopping.suggest.label })
    .getByRole('option');
  const maps = page.locator('#shopping-add-maps');
  const live = page.locator('p.sr-only[aria-live="polite"]');

  // A spelling of the food finds it; the text alone would go nowhere, the chosen option to Lauch.
  await field.fill('Porr');
  await expect(options.first()).toHaveAccessibleName(/^Lauch, Gemüse/);
  await expect(maps).toHaveText(de.shopping.suggest.noFood);
  await expect(live).toHaveText(/^\d+ Treffer$/);
  await field.press('ArrowDown');
  await expect(field).toHaveAttribute('aria-activedescendant', 'shopping-add-opt-0');
  await expect(maps).toHaveText(
    fill(de.shopping.suggest.mapsTo, { name: 'Lauch', abteilung: de.aisles.gemuese }),
  );
  await field.press('Enter');
  const leek = page
    .getByRole('region', { name: de.aisles.gemuese })
    .getByRole('checkbox', { name: /^Lauch,/ });
  await expect(leek).toBeVisible();
  await expect(field).toHaveValue('');

  // A line already there gets the focus instead of a second line.
  await field.fill('Lauch');
  await expect(options.first()).toHaveAccessibleName(
    new RegExp(`^Lauch, ${de.shopping.suggest.onList}`),
  );
  await field.press('ArrowDown');
  await field.press('Enter');
  await expect(leek).toBeFocused();
  await expect(live).toHaveText(fill(de.shopping.suggest.alreadyThere, { name: 'Lauch' }));
  await expect(page.getByRole('checkbox', { name: /^Lauch,/ })).toHaveCount(1);

  // A product brings one pack with its price.
  const product = 'Zwiebeln Trefferprobe';
  const created = await page.request.post('/api/products', {
    data: {
      product: { name: product, foodId: 'zwiebel', eans: [], pack: { amount: 1, unit: 'kg' } },
      cents: 149,
    },
  });
  expect(created.status()).toBe(201);
  await syncPantry(page);
  await page.goto('/einkauf');
  await field.fill('Trefferprobe');
  await options.filter({ hasText: product }).click();
  await expect(lineButton(page, product)).toHaveAccessibleName(/1,49/);

  // „Neueste“ shows the line just added on top.
  const sorts = page.getByRole('group', { name: de.shopping.sortLabel });
  await sorts.getByRole('button', { name: de.shopping.sort.added }).click();
  await expect(
    page.getByRole('list', { name: de.shopping.sort.added }).getByRole('checkbox').first(),
  ).toHaveAccessibleName(new RegExp(`^${product}`));
});

test.describe('with a finger', () => {
  // The list is shared, so this runs in chrome like the rest of the file, with touch as on a phone (E14).
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 839 } });

  test('a suggestion can be chosen with a finger tap (E14)', async ({ page, hasTouch }) => {
    expect(hasTouch).toBe(true);
    await login(page);
    await planToday(page, ['Mehl Tippprobe']);
    await createShoppingList(page);
    await removeOwnLines(page, /^(Lauch|Zwiebel)/); // the second suggestion must not be on the list yet
    await syncShopping(page);

    const field = page.getByRole('combobox', { name: de.shopping.addName });
    const options = page
      .getByRole('listbox', { name: de.shopping.suggest.label })
      .getByRole('option');
    const leek = page
      .getByRole('region', { name: de.aisles.gemuese })
      .getByRole('checkbox', { name: /^Lauch,/ });

    // A tap on the first suggestion chooses it, not the text as typed.
    await field.fill('Porr');
    await expect(options.first()).toHaveAccessibleName(/^Lauch, Gemüse/);
    await options.first().tap();
    await expect(leek).toBeVisible();
    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();

    // A tap on another suggestion chooses that one.
    await field.fill('Zwiebel');
    await expect(options.nth(1)).toBeVisible();
    const label = (await options.nth(1).getAttribute('aria-label')) ?? '';
    const name = (label.split(',')[0] ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await options.nth(1).tap();
    await expect(page.getByRole('checkbox', { name: new RegExp(`^${name},`) })).toHaveCount(1);
    await expect(field).toHaveValue('');
  });
});

test('written down without network, ticked off, sent: added first, then booked (E7)', async ({
  page,
  context,
}) => {
  const name = 'Notizprobe Ohne Netz';
  await login(page);
  await planToday(page, ['Zettelprobe Aufschreiben']);
  await createShoppingList(page);
  await syncShopping(page);

  await context.setOffline(true);
  const field = page.getByRole('combobox', { name: de.shopping.addName });
  await field.fill(name);
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect(lineItem(page, name).getByText(de.shopping.unsent)).toBeVisible();
  await lineButton(page, name).click();
  await expect(lineButton(page, name)).toHaveAttribute('aria-checked', 'true');
  const bar = page.getByRole('region', { name: de.shopping.send });
  await expect(page.getByText(fill(de.shopping.sendBar, { n: 2 }))).toBeVisible();
  // The tick goes back first, then the tick again; the line written down stays.
  await lineButton(page, name).click();
  await expect(lineButton(page, name)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText(fill(de.shopping.sendBar, { n: 1 }))).toBeVisible();
  await lineButton(page, name).click();

  await context.setOffline(false);
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await expect(bar.getByText(fill(de.shopping.addPending, { name }))).toBeVisible();
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await expect(page.getByText(fill(de.shopping.sent, { n: 1 }))).toBeVisible();
  await expect(lineButton(page, name)).toBeHidden();
  await openArchive(page);
  await expect(lineItem(page, name).getByText(de.shopping.status.bought)).toBeVisible();
  await expect(lineItem(page, name).getByText(de.shopping.unsent)).toHaveCount(0);

  const snapshot = shoppingSnapshotResponse.parse(
    await (await page.request.get('/api/sync/shopping')).json(),
  );
  expect(snapshot.list?.list.lines.filter((line) => line.name === name)).toHaveLength(1);
  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.pantry })
    .click();
  await expect(page.getByRole('listitem').filter({ hasText: new RegExp(`^${name}`) })).toHaveCount(
    1,
  );
});

test('removes an own line and brings it back with undo (E15)', async ({ page }) => {
  const name = `Löschtest ${test.info().project.name}`;
  const fromPlan = 'Löschprobe Plan';
  await login(page);
  await planToday(page, [fromPlan]);
  await createShoppingList(page);
  await syncShopping(page);

  const field = page.getByRole('combobox', { name: de.shopping.addName });
  await field.fill(name);
  await field.press('Enter');
  await expect(lineButton(page, name)).toBeVisible();
  await lineItem(page, name)
    .getByRole('button', { name: /^Mehr zu / })
    .click();
  await lineItem(page, name).getByRole('button', { name: de.shopping.menu.remove }).click();
  await expect(lineButton(page, name)).toHaveCount(0);
  const toast = page.getByRole('status').filter({ hasText: fill(de.shopping.removed, { name }) });
  await expect(toast).toBeVisible();
  await expect(field).toBeFocused();

  await toast.getByRole('button', { name: de.undo.undo }).click();
  await expect(lineButton(page, name)).toBeVisible();

  // A line from the plan has no „Löschen“.
  await lineItem(page, fromPlan)
    .getByRole('button', { name: /^Mehr zu / })
    .click();
  const planItem = lineItem(page, fromPlan);
  await expect(planItem.getByRole('button', { name: de.shopping.menu.notBought })).toBeVisible();
  await expect(planItem.getByRole('button', { name: de.shopping.menu.remove })).toHaveCount(0);
});

test('sets the amount of an own line later (E17)', async ({ page }) => {
  const name = `Mengentest ${test.info().project.name}`;
  await login(page);
  await planToday(page, ['Mengenprobe Plan']);
  await createShoppingList(page);
  await syncShopping(page);

  const field = page.getByRole('combobox', { name: de.shopping.addName });
  await field.fill(name);
  await field.press('Enter');
  await expect(lineButton(page, name)).toBeVisible();
  const setAmount = async (value: string): Promise<void> => {
    await lineItem(page, name)
      .getByRole('button', { name: /^Mehr zu / })
      .click();
    await lineItem(page, name)
      .getByRole('button', { name: de.shopping.menu.amount, exact: true })
      .click();
    const input = lineItem(page, name).getByLabel(de.shopping.amountLabel);
    await input.fill(value);
    await lineItem(page, name).getByRole('button', { name: de.shopping.save }).click();
  };

  await setAmount('1 kg');
  await expect(page.getByRole('checkbox', { name: new RegExp(`^${name}, 1 kg,`) })).toBeVisible();

  await setAmount('');
  await expect(page.getByRole('checkbox', { name: new RegExp(`^${name}, 1 kg`) })).toHaveCount(0);
  await expect(lineButton(page, name)).toBeVisible();
});

test('changes the amount of a plan line with plus and keeps it on refresh (E23)', async ({
  page,
}) => {
  const name = `Mengenplan ${randomUUID().slice(0, 6)}`;
  await login(page);
  const recipeId = await createRecipe(page, {
    title: `Zettel ${name}`,
    ingredients: [{ amount: 2, name }],
  });
  await createPlanEntry(page, { date: await dayInBrowser(page, 0), recipeId });
  await page.goto('/einkauf');
  await openShoppingMore(page);
  const create = page.getByRole('button', { name: de.shopping.create, exact: true });
  if (await create.isVisible()) {
    await create.click();
    const dialog = page.getByRole('dialog', { name: de.shopping.create });
    await expect(dialog.getByText(/^\d+ Zeilen$/)).toBeVisible();
    await dialog.getByRole('button', { name: de.shopping.create, exact: true }).click();
  } else {
    await page.getByRole('button', { name: de.shopping.syncPlan }).click();
    const refresh = page.getByRole('dialog', { name: de.shopping.refresh });
    await refresh.getByRole('button', { name: de.shopping.apply }).click();
  }
  await expect(lineButton(page, name)).toBeVisible();

  const openAmount = async (): Promise<void> => {
    await lineItem(page, name)
      .getByRole('button', { name: /^Mehr zu / })
      .click();
    await lineItem(page, name)
      .getByRole('button', { name: de.shopping.menu.amount, exact: true })
      .click();
  };
  await openAmount();
  const field = lineItem(page, name).getByLabel(de.shopping.amountLabel);
  const before = await field.inputValue();
  await lineItem(page, name).getByRole('button', { name: de.shopping.amountMore }).click();
  await lineItem(page, name).getByRole('button', { name: de.shopping.amountMore }).click();
  const after = await field.inputValue();
  expect(after).not.toBe(before);
  await lineItem(page, name).getByRole('button', { name: de.shopping.save }).click();
  const rowWith = (amount: string) =>
    page.getByRole('checkbox', { name: new RegExp(`^${name}, ${amount.replace(/\s/g, '\\s')},`) });
  await expect(rowWith(after)).toBeVisible();
  await expect(rowWith(before)).toHaveCount(0);

  // A change in the plan makes the refresh worth applying; the own amount stays.
  await planToday(page, [`Zusatz ${name}`]);
  await syncShopping(page);
  await page.getByRole('button', { name: de.shopping.syncPlan }).click();
  const refresh = page.getByRole('dialog', { name: de.shopping.refresh });
  await refresh.getByRole('button', { name: de.shopping.apply }).click();
  await syncShopping(page);
  await expect(rowWith(after)).toBeVisible();

  await openAmount();
  await expect(
    lineItem(page, name).getByText(fill(de.shopping.planAmount, { menge: before })),
  ).toBeVisible();
  await lineItem(page, name).getByRole('button', { name: de.shopping.toPlanAmount }).click();
  await expect(rowWith(before)).toBeVisible();
});

test('takes the amount from the typed text (E16)', async ({ page }) => {
  await login(page);
  await planToday(page, ['Mengenprobe']);
  await createShoppingList(page);
  await removeOwnLines(page, /^(Lauch|Dinkelmehl)/);
  await syncShopping(page);

  const field = page.getByRole('combobox', { name: de.shopping.addName });
  const options = page
    .getByRole('listbox', { name: de.shopping.suggest.label })
    .getByRole('option');

  // The amount in front: the hint says it, the line has it, in its aisle. Earlier tests plan
  // Mehl and Zucker for today, so lines of them in grams are there already; Dinkelmehl is not.
  await field.fill('500 g Dinkelmehl');
  await expect(page.locator('#shopping-add-maps')).toHaveText(
    new RegExp(`^${fill(de.shopping.suggest.amount, { menge: '500 g' })} · `),
  );
  await field.press('Enter');
  await expect(
    page
      .getByRole('region', { name: de.aisles.backzutaten })
      .getByRole('checkbox', { name: /^Dinkelmehl, 500 g,/ }),
  ).toBeVisible();

  // The amount at the end goes with a chosen suggestion.
  await field.fill('Porr 2 Stück');
  await expect(options.first()).toHaveAccessibleName(/^Lauch, Gemüse/);
  await options.first().click();
  // Lauch counts its Stück as „Stange“ (K11).
  const amount = lineAmountText(
    {
      key: 'lauch|stueck',
      name: 'Lauch',
      foodId: 'lauch',
      amount: 2,
      unit: 'stueck',
      aisle: 'gemuese',
      inPantry: false,
      manual: true,
      recipeIds: [],
      addedAt: '2026-12-05T10:00:00.000Z',
    },
    foodCatalog.filter((food) => food.id === 'lauch'),
  );
  await expect(
    page
      .getByRole('region', { name: de.aisles.gemuese })
      .getByRole('checkbox', { name: new RegExp(`^Lauch, ${amount},`) }),
  ).toBeVisible();
});
