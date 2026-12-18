// The app without network: sync on tap, start from the cache, news after a minute, lock after 14 days, the basket in the shop (ADR-017, ADR-028).
// Runs only in the projects offline-chrome and offline-phone-chrome, after all other tests (playwright.config.ts):
// it counts recipes and news on the shared server, and Playwright supports service workers only in Chromium.
// It must not run next to itself; to repeat it, use one worker: APP_E2E_WORKERS=1 … --repeat-each 5.
import { expect, test, type Page } from '@playwright/test';
import { recipeSnapshotResponse } from '../../src/domain/contract/sync.ts';
import { DEVICE_DATA_DAYS } from '../../src/domain/offline/expiry.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPantryItem,
  createPlanEntry,
  createRecipe,
  createShoppingList,
  dayInBrowser,
  greetingHeading,
  login,
  meatRecipe,
  openSettings,
  openShoppingMore,
  ownWeek,
  settingsCard,
  syncPantry,
  syncPlan,
  syncRecipes,
  syncShopping,
} from './helpers.ts';
import { codeFor, typeCode, withoutCamera } from './scan-helpers.ts';

const project = () => test.info().project.name;

// The tests count news on the shared server: one after the other, not on two workers.
test.describe.configure({ mode: 'default' });
const DAY_MS = 24 * 60 * 60 * 1000;

/** How many recipes the server has right now. */
async function serverCount(page: Page): Promise<number> {
  const response = await page.request.get('/api/sync/recipes');
  expect(response.status()).toBe(200);
  return recipeSnapshotResponse.parse(await response.json()).recipes.length;
}

const pullButton = (page: Page) =>
  page.getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.recipes }) });
const onDevice = (page: Page, count: number) =>
  page.getByText(fill(de.sync.onDevice, { count }), { exact: false });
const greeting = (page: Page) => greetingHeading(page, 'Crew');
const offlineBadge = (page: Page) =>
  page.getByRole('navigation', { name: de.nav.label }).getByText(de.offline.offline);

test('Smutje starts without network and syncs only on a tap', async ({
  page,
  context,
  browser,
}) => {
  /** Recipes on the device after the first sync; the steps after it compare with this. */
  let count = 0;

  await test.step('without a snapshot Heute says "Noch nicht abgeglichen"; the tap fetches it', async () => {
    // The fetch right after login fails here, so that the state before the first sync shows.
    await context.route('**/api/sync/recipes', (route) => route.abort());
    await login(page);
    await createRecipe(page, { title: `Offline A ${project()}` });
    // Both areas stay without a copy: the pull after login stops at the first failure.
    const recipesItem = page.getByRole('listitem').filter({
      has: page.getByRole('button', {
        name: fill(de.sync.pullArea, { area: de.sync.areas.recipes }),
      }),
    });
    await expect(recipesItem.getByText(de.sync.never)).toBeVisible();
    await context.unroute('**/api/sync/recipes');

    count = await serverCount(page);
    await pullButton(page).click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: fill(de.sync.done, { area: de.sync.areas.recipes }) }),
    ).toBeVisible();
    await expect(page.getByText(/^Stand: heute \d\d:\d\d/)).toBeVisible();
    await expect(onDevice(page, count)).toBeVisible();
  });

  await test.step('offline the app starts from the cache with the data on the device', async () => {
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    await page.reload();
    await expect(greeting(page)).toBeVisible();
    await expect(onDevice(page, count)).toBeVisible();
    await expect(offlineBadge(page)).toBeVisible();
  });

  await test.step('online, news from another device show after a minute and load only on a tap', async () => {
    await context.setOffline(false);
    await page.clock.install();
    await page.reload();
    await expect(greeting(page)).toBeVisible();
    await expect(offlineBadge(page)).toHaveCount(0);

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await login(otherPage);
    await createRecipe(otherPage, { title: `Offline B ${project()}` });
    await other.close();

    await page.clock.fastForward(60_000);
    await expect(page.getByText(fill(de.sync.news, { count: 1 }))).toBeVisible();
    await expect(onDevice(page, count)).toBeVisible();

    await pullButton(page).click();
    await expect(onDevice(page, count + 1)).toBeVisible();
    await expect(page.getByText(fill(de.sync.news, { count: 1 }))).toHaveCount(0);
  });

  await test.step('offline the tap keeps the data and says why', async () => {
    await context.setOffline(true);
    await pullButton(page).click();
    await expect(page.getByRole('alert')).toHaveText(de.sync.failedNetwork);
    await expect(onDevice(page, count + 1)).toBeVisible();
  });

  await test.step('after 14 days without contact the view locks until it connects', async () => {
    const now = await page.evaluate(() => Date.now());
    // A few minutes more than 14 days: the last contact was a little after `now` was read.
    await page.clock.setSystemTime(now + DEVICE_DATA_DAYS * DAY_MS + 10 * 60_000);
    await page.clock.fastForward(60_000);
    await expect(page.getByText(fill(de.offline.locked, { days: DEVICE_DATA_DAYS }))).toBeVisible();

    await context.setOffline(false);
    await page.getByRole('button', { name: de.offline.connect }).click();
    await expect(greeting(page)).toBeVisible();
  });
});

/** A recipe with 50 g Linsen per person: 100 g for the household of two, 200 g for four. */
const linsen = (title: string) => ({
  title,
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }],
});

const openFromList = async (page: Page, title: string): Promise<void> => {
  await page.getByLabel(de.recipes.search).fill(title);
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await expect(page.getByRole('heading', { level: 2, name: title, exact: true })).toBeVisible();
};

test('recipes can be read without network, but not changed', async ({ page, context }) => {
  const title = `Gerät Lesen ${project()}`;
  await login(page);
  await createRecipe(page, linsen(title));
  await syncRecipes(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: de.recipes.title })).toBeVisible();
  await expect(page.getByText(de.offline.readOnly)).toBeVisible();
  await expect(page.getByRole('button', { name: de.recipes.new })).toBeDisabled();
  await openFromList(page, title);
  await expect(page.getByText('100 g Linsen', { exact: true })).toBeVisible();
  const more = page.getByRole('button', { name: de.recipes.more });
  await more.click();
  await more.click();
  await expect(page.getByText(fill(de.recipes.forPersons, { count: 4 }))).toBeVisible();
  await expect(page.getByText('200 g Linsen', { exact: true })).toBeVisible();
  // Side by side (U4) the list shows the same note.
  await expect(page.getByRole('article').getByText(de.offline.readOnly)).toBeVisible();
  await expect(page.getByRole('button', { name: de.recipes.edit })).toBeDisabled();
  await expect(page.getByRole('button', { name: de.recipes.delete })).toBeDisabled();
});

test('a change on another device shows as news and arrives on a tap', async ({ page, browser }) => {
  const title = `Gerät Alt ${project()}`;
  const renamed = `Gerät Neu ${project()}`;
  await login(page);
  const id = await createRecipe(page, linsen(title));
  await syncRecipes(page);
  await page.clock.install();
  await page.reload();
  await expect(page.getByRole('link', { name: new RegExp(title) }).first()).toBeVisible();

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await login(otherPage);
  const draft = {
    ...linsen(renamed),
    basis: { kind: 'person' },
    steps: [],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
  };
  const response = await otherPage.request.put(`/api/recipes/${id}`, {
    data: { recipe: draft, version: 1 },
  });
  expect(response.status()).toBe(200);
  await other.close();

  await page.clock.fastForward(60_000);
  await expect(page.getByText(fill(de.sync.news, { count: 1 }))).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(renamed) })).toHaveCount(0);

  await page
    .getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.recipes }) })
    .click();
  await expect(page.getByRole('link', { name: new RegExp(renamed) })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveCount(0);
});

test('an own save shows at once and is no news', async ({ page, browser }) => {
  const title = `Gerät Eigen ${project()}`;
  const renamed = `Gerät Eigen Neu ${project()}`;
  await login(page);
  await createRecipe(page, linsen(title));
  await syncRecipes(page);
  await page.clock.install();
  await page.reload();
  await openFromList(page, title);
  await page.getByRole('link', { name: de.recipes.edit }).click();
  await page.locator('input[name="title"]').fill(renamed);
  await page.getByRole('button', { name: de.editor.save }).click();
  await expect(page.getByRole('heading', { level: 2, name: renamed, exact: true })).toBeVisible();

  // A change of another device after it: the news count 1, so the own save is not among them.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await login(otherPage);
  await createRecipe(otherPage, { title: `Gerät Fremd ${project()}` });
  await other.close();

  await page.clock.fastForward(60_000);
  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.recipes })
    .click();
  await expect(page.getByText(fill(de.sync.news, { count: 1 }))).toBeVisible();
  // Side by side (U4) the list keeps the search for the old title.
  await page.getByLabel(de.recipes.search).fill(renamed);
  await expect(page.getByRole('link', { name: new RegExp(renamed) })).toBeVisible();
});

test('delete and undo work on the device without a tap on sync', async ({ page }) => {
  const title = `Gerät Löschen ${project()}`;
  await login(page);
  await createRecipe(page, linsen(title));
  await syncRecipes(page);
  await openFromList(page, title);
  await page.getByRole('button', { name: de.recipes.delete }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.recipes.deleteYes }).click();
  await page.getByLabel(de.recipes.search).fill(title);
  await expect(page.getByText(fill(de.recipes.noMatch, { query: title }))).toBeVisible();

  await page.getByRole('status').getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
});

test('the pantry can be read without network, but not changed', async ({ page, context }) => {
  const name = `Gerät Vorrat ${project()}`;
  await login(page);
  await createPantryItem(page, { name, amount: 2, unit: 'dose' });
  await syncPantry(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: de.pantry.title, level: 2 })).toBeVisible();
  await expect(page.getByText(de.pantry.needOnline)).toBeVisible();
  await expect(page.getByRole('button', { name: de.pantry.new })).toBeDisabled();
  await page.getByLabel(de.pantry.search).fill(name);
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await expect(page.getByLabel(de.pantry.field.name)).toHaveValue(name);
  await expect(page.getByRole('button', { name: de.pantry.save })).toBeDisabled();
  await expect(page.getByRole('button', { name: de.pantry.delete })).toBeDisabled();
});

test('the plan can be read without network, but not changed', async ({ page, context }) => {
  const text = `Gerät Plan ${project()}`;
  await login(page);
  const today = await dayInBrowser(page, 0);
  await createPlanEntry(page, { date: today, mealId: 'mittag', text });
  await syncPlan(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: de.plan.title, level: 2 })).toBeVisible();
  await expect(page.getByText(de.plan.needOnline)).toBeVisible();
  const entry = page.getByRole('button', { name: new RegExp(text) });
  await expect(entry).toBeVisible();
  await expect(page.getByRole('button', { name: de.plan.add }).first()).toBeDisabled();
  await entry.click();
  await expect(page.getByRole('dialog').getByLabel(de.plan.field.text)).toHaveValue(text);
  await expect(page.getByRole('dialog').getByRole('button', { name: de.plan.save })).toBeDisabled();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: de.plan.delete }),
  ).toBeDisabled();
  await page.getByRole('dialog').getByRole('button', { name: de.plan.cancel }).click();

  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.today })
    .click();
  await expect(page.getByRole('main').getByText(text)).toBeVisible();
});

test('foods can be read without network, but not changed', async ({ page, context }) => {
  await login(page);
  await syncRecipes(page);
  await page.goto('/lebensmittel');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: de.foods.title, level: 2 })).toBeVisible();
  await expect(page.getByText(de.foods.needOnline)).toBeVisible();
  await page.getByLabel(de.foods.search).fill('spargel');
  await page
    .getByRole('main')
    .getByRole('link')
    .filter({ has: page.getByText('Spargel', { exact: true }) })
    .click();
  await expect(page.getByRole('heading', { name: 'Spargel', level: 2 })).toBeVisible();
  await page.getByRole('link', { name: de.foods.edit }).click();
  await expect(page.getByRole('heading', { name: 'Spargel', level: 2 })).toBeVisible();
  // Side by side (U4) the list shows the same note.
  await expect(
    page.getByRole('region', { name: 'Spargel' }).getByText(de.foods.needOnline),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: de.foods.save })).toBeDisabled();
  await expect(
    page.getByRole('group', { name: de.foods.available }).getByRole('button', { name: 'Juni' }),
  ).toBeDisabled();
});

test('the shopping list is ticked off without network and sent later', async ({
  page,
  context,
}) => {
  test.skip(project() !== 'offline-chrome', 'offline-chrome only: one list on the shared server');
  const name = 'Zettelprobe Ohne Netz';
  await login(page);
  const recipeId = await createRecipe(page, {
    title: `Zettel ${name}`,
    ingredients: [{ amount: 100, unit: 'g', name }],
  });
  await createPlanEntry(page, { date: await dayInBrowser(page, 0), recipeId });
  await createShoppingList(page);
  await syncShopping(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  const line = page.getByRole('checkbox', { name: new RegExp(`^${name}`) });
  await line.click();
  const unsent = page.getByText(fill(de.shopping.sendBar, { n: 1 }));
  await expect(unsent).toBeVisible();
  // The tick is stored on the device: it stays after a restart without network.
  await page.reload();
  await expect(unsent).toBeVisible();

  const bar = page.getByRole('region', { name: de.shopping.send });
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await expect(bar.getByRole('status')).toHaveText(de.shopping.sendFailed);
  await expect(unsent).toBeVisible();

  await context.setOffline(false);
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await expect(page.getByText(fill(de.shopping.sent, { n: 1 }))).toBeVisible();
  await expect(unsent).toHaveCount(0);
  // Bought and sent: the line is in the folded archive (E5).
  await page
    .locator('details.archive')
    .getByText(/^Archiviert/)
    .click();
  await expect(
    page.getByRole('listitem').filter({ has: line }).getByText(de.shopping.status.bought),
  ).toBeVisible();
});

test('unsent changes of the list are discarded in Haushalt', async ({ page, context }) => {
  test.skip(project() !== 'offline-chrome', 'offline-chrome only: one list on the shared server');
  const name = `Zettelverwurf ${String(test.info().repeatEachIndex)}`;
  await login(page);
  const recipeId = await createRecipe(page, {
    title: `Zettel ${name}`,
    ingredients: [{ amount: 100, unit: 'g', name }],
  });
  await createPlanEntry(page, { date: await dayInBrowser(page, 0), recipeId });
  await createShoppingList(page);
  await syncShopping(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  const line = page.getByRole('checkbox', { name: new RegExp(`^${name}`) });
  await line.click();
  const unsent = page.getByText(fill(de.shopping.sendBar, { n: 1 }));
  await expect(unsent).toBeVisible();

  await page.goto('/einstellungen/haushalt');
  const button = page.getByRole('button', { name: fill(de.discardPending.button, { n: 1 }) });
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  await page.getByRole('button', { name: de.discardPending.yes }).click();
  await expect(page.getByText(fill(de.discardPending.done, { n: 1 }))).toBeVisible();

  await page.goto('/einkauf');
  await expect(page.getByText(fill(de.shopping.sendBar, { n: 1 }))).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: new RegExp(`^${name}`) })).not.toBeChecked();
  await context.setOffline(false);
});

test('the basket is filled and confirmed without network and booked later', async ({
  page,
  context,
}) => {
  test.skip(project() !== 'offline-chrome', 'offline-chrome only: like the shopping list');
  const name = `Korbnudeln-${project()}`;
  const known = codeFor(3);
  const unknown = codeFor(4);
  await withoutCamera(page);
  await login(page);
  const created = await page.request.post('/api/products', {
    data: { product: { name, eans: [known], pack: { amount: 500, unit: 'g' } }, cents: 199 },
  });
  expect(created.status()).toBe(201);
  await syncPantry(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.goto('/einkauf');
  await openShoppingMore(page);
  await page.getByRole('link', { name: de.shopping.basket }).click();
  await expect(page.getByRole('heading', { name: de.basket.title, level: 2 })).toBeVisible();
  await expect(page.getByText(de.basket.empty)).toBeVisible();
  await typeCode(page, known);
  await typeCode(page, unknown);
  await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('500 g');
  const fresh = page.getByRole('listitem').filter({ hasText: de.stockIn.newProduct });
  await expect(fresh).toContainText(unknown);
  await expect(fresh).toContainText(de.basket.unknownOnDevice);
  // The open basket is stored on the device: it stays after a restart without network.
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();

  await page.getByRole('button', { name: fill(de.basket.confirm, { n: 2 }) }).click();
  await expect(page.getByRole('status').filter({ hasText: de.basket.waiting })).toBeVisible();
  const unsent = page.getByText(/^Korb vom \d\d\.\d\d\., ungesendet \(2\)$/);
  await expect(unsent).toBeVisible();
  await expect(page.getByText(de.basket.empty)).toBeVisible();

  await context.setOffline(false);
  await page.goto('/einkauf');
  const bar = page.getByRole('region', { name: de.shopping.send });
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await bar.getByRole('button', { name: de.shopping.send }).click();
  await expect(
    page.getByRole('status').filter({ hasText: fill(de.basket.sent, { n: 2 }) }),
  ).toBeVisible();

  await page.goto('/vorrat');
  await expect(unsent).toHaveCount(0);
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(unknown) })).toBeVisible();
});

// Here, because the tests run one after the other after all others: switching the rules off for a
// moment changes suggestions and the week balance of every test (M8).
test('without the health rules the week balance is gone', async ({ page }) => {
  const week = ownWeek('2032-01-05', project());
  const day = week[1] ?? '';
  await login(page);
  const recipeId = await meatRecipe(page, `Braten ohne Regeln-${project()}`);
  await createPlanEntry(page, { date: day, recipeId });
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${day}`);
  const balance = page.locator('main .week-balance');
  await expect(balance).toContainText('Fleisch 1 von höchstens 2');

  const switchRules = async (on: boolean) => {
    await openSettings(page);
    await settingsCard(page, de.settings.household).click();
    await page.getByLabel(de.settings.healthOn).setChecked(on);
    await page.getByRole('button', { name: de.settings.save }).click();
    await expect(page.getByRole('status').filter({ hasText: de.settings.saved })).toBeVisible();
  };
  await switchRules(false);
  try {
    await syncPlan(page, `/plan?tag=${day}`);
    await expect(page.getByRole('heading', { name: de.plan.title, level: 2 })).toBeVisible();
    await expect(balance).toHaveCount(0);
  } finally {
    await switchRules(true);
  }
  await syncPlan(page, `/plan?tag=${day}`);
  await expect(balance).toBeVisible();
});
