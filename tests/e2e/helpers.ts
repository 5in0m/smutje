// Shared checks for the browser tests (ADR-001, ADR-004).
// Rules: fixed start values instead of random ones; measure sizes and positions with `expect.poll` once the page is still.
import { execFileSync } from 'node:child_process';
import { expect, type Locator, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';

/** Made up; created by tests/e2e/setup.setup.ts on the fresh server of every run. */
export const TEST_ACCOUNT = { login: 'crew', name: 'Crew', password: 'erfundenes-passwort-1' };

/**
 * Collects console errors, warnings and uncaught exceptions of a page. `refusedAt` lets through only the
 * browser's own "Failed to load resource" for a 404 from an address it matches: a refusal the test expects.
 */
export function watchErrors(
  page: Page,
  refusedAt?: RegExp,
  statuses: readonly number[] = [404],
): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    const refused =
      refusedAt !== undefined &&
      message.text().startsWith('Failed to load resource') &&
      statuses.some((status) => message.text().includes(`status of ${String(status)}`)) &&
      refusedAt.test(message.location().url);
    if (refused) return;
    errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** The greeting heading of „Heute“ for `name`; any of the random greetings matches. */
export function greetingHeading(page: Page, name: string): Locator {
  const escaped = escapeRegExp(name);
  const pattern = de.today.greetings
    .map((entry) => entry.split('{name}').map(escapeRegExp).join(escaped))
    .join('|');
  return page.getByRole('heading', { name: new RegExp(`^(${pattern})$`) });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Logs in as the test account and waits for the greeting and the first pull of an empty device. */
export async function login(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel(de.login.login).fill(TEST_ACCOUNT.login);
  await page.getByLabel(de.login.password, { exact: true }).fill(TEST_ACCOUNT.password);
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(greetingHeading(page, TEST_ACCOUNT.name)).toBeVisible();
  // The areas come one after the other; leaving earlier aborts a request, which Safari logs as an error.
  await expect(page.getByRole('button', { name: de.sync.running })).toHaveCount(0);
}

/** Adds an account with the role member over the server command; returns its password. */
export function addMember(login: string): string {
  const out = execFileSync(process.execPath, ['dist-server/cli.js', 'add-account', login, 'Maat'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SMUTJE_DATA_DIR: '.data-e2e',
      SMUTJE_DATA_KEY: 'A'.repeat(43),
    },
  });
  const password = /Password: (\S+)/.exec(out)?.[1];
  if (password === undefined) throw new Error('The command named no password.');
  return password;
}

/** The device shows the Zentrale on its own: at least 700 × 560 px (ADR-044). */
export function isZentrale(page: Page): boolean {
  const size = page.viewportSize();
  return size !== null && size.width >= 700 && size.height >= 560;
}

/** The main menu, at the bottom in the Backschaft, on the left in the Zentrale. */
export function mainMenu(page: Page): Locator {
  return page.getByRole('navigation', { name: de.nav.label });
}

/** Opens „Ich“ from the menu; it is there in both faces (ADR-044). */
export async function openMe(page: Page): Promise<void> {
  await mainMenu(page).getByRole('link', { name: de.nav.me, exact: true }).click();
  await expect(page.getByRole('heading', { name: de.me.title, exact: true })).toBeVisible();
}

/** Opens "Einstellungen" like a person would: over „Ich“ in the Backschaft, the menu entry in the Zentrale. */
export async function openSettings(page: Page): Promise<void> {
  if (isZentrale(page)) {
    await mainMenu(page).getByRole('link', { name: de.nav.settings }).click();
  } else {
    await openMe(page);
    await page.getByRole('main').getByRole('link', { name: de.me.settings, exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: de.settings.title, exact: true })).toBeVisible();
}

/** The card of a sub-page on "Einstellungen", found by its title. */
export function settingsCard(page: Page, title: string): Locator {
  return page.getByRole('link').filter({ has: page.getByText(title, { exact: true }) });
}

/** The question „Änderungen verwerfen?“ before unsaved changes are lost (ADR-070). */
export function leaveDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: de.leave.title });
}

/** Answers „Verwerfen“ when a form with unsaved changes asks before leaving (ADR-070). */
export async function discardChanges(page: Page): Promise<void> {
  const dialog = leaveDialog(page);
  await dialog.getByRole('button', { name: de.leave.discard }).click();
  await expect(dialog).toBeHidden();
}

/** The question „… löschen?“ before something is deleted (Q9). */
export function deleteDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: /löschen\?$/ });
}

/** Answers the delete question with its confirm button (Q9). */
export async function confirmDelete(page: Page, label: string): Promise<void> {
  const dialog = deleteDialog(page);
  await dialog.getByRole('button', { name: label, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Creates a recipe over the API with the session of `page`; returns its id. */
export async function createRecipe(
  page: Page,
  recipe: Record<string, unknown>,
  status: 'review' | 'approved' = 'approved',
): Promise<string> {
  const draft = {
    basis: { kind: 'person' },
    ingredients: [],
    steps: [],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
    ...recipe,
  };
  const response = await page.request.post('/api/recipes', { data: { recipe: draft, status } });
  expect(response.status()).toBe(201);
  const body: unknown = await response.json();
  const id = typeof body === 'object' && body !== null && 'id' in body ? body.id : undefined;
  if (typeof id !== 'string') throw new Error('The server returned no id.');
  return id;
}

/**
 * Waits until the list on `heading` has read the copy on the device: until then it says „Lädt …“, and what the
 * copy brings (e.g. „… Produkte noch zuordnen“) moves the sync button down. In WebKit a tap during that move
 * gets lost (X4).
 */
async function deviceCopyRead(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { name: heading, level: 2 })).toBeVisible();
  await expect(page.getByText(de.recipes.loading)).toHaveCount(0);
}

/** Opens the recipe list and taps "Rezepte abgleichen": recipes made over the API reach the device only this way (ADR-017). */
export async function syncRecipes(page: Page): Promise<void> {
  await page.goto('/rezepte');
  await deviceCopyRead(page, de.recipes.title);
  await page
    .getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.recipes }) })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: fill(de.sync.done, { area: de.sync.areas.recipes }) }),
  ).toBeVisible();
}

/** Creates a pantry item over the API with the session of `page`; returns its id. */
export async function createPantryItem(page: Page, item: Record<string, unknown>): Promise<string> {
  const response = await page.request.post('/api/pantry', {
    data: { item: { locationId: 'vorratsschrank', ...item } },
  });
  expect(response.status()).toBe(201);
  const body: unknown = await response.json();
  const id = typeof body === 'object' && body !== null && 'id' in body ? body.id : undefined;
  if (typeof id !== 'string') throw new Error('The server returned no id.');
  return id;
}

/** Opens the pantry and taps "Vorrat abgleichen": items made over the API reach the device only this way (ADR-017). */
export async function syncPantry(page: Page): Promise<void> {
  await page.goto('/vorrat');
  await deviceCopyRead(page, de.pantry.title);
  await page
    .getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.pantry }) })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: fill(de.sync.done, { area: de.sync.areas.pantry }) }),
  ).toBeVisible();
}

/** Creates a plan entry over the API with the session of `page`; returns its id. */
export async function createPlanEntry(page: Page, entry: Record<string, unknown>): Promise<string> {
  const response = await page.request.post('/api/plan', {
    data: { entry: { mealId: 'abend', persons: 2, ...entry } },
  });
  expect(response.status()).toBe(201);
  const body: unknown = await response.json();
  const id = typeof body === 'object' && body !== null && 'id' in body ? body.id : undefined;
  if (typeof id !== 'string') throw new Error('The server returned no id.');
  return id;
}

/** Opens the plan and taps "Plan abgleichen": entries made over the API reach the device only this way (ADR-017). */
export async function syncPlan(page: Page, path = '/plan'): Promise<void> {
  await page.goto(path);
  await deviceCopyRead(page, de.plan.title);
  await page
    .getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.plan }) })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: fill(de.sync.done, { area: de.sync.areas.plan }) }),
  ).toBeVisible();
}

/** The button „Einstellungen“ of a plan entry whose title contains `title` (U3). */
export function entrySettings(scope: Page | Locator, title: string): Locator {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return scope.getByRole('button', {
    name: new RegExp(`^${de.plan.settingsShort}: .*${escaped}`),
  });
}

/** The calendar date `days` from today in the browser's time zone, made in the test, never by the app. */
export async function dayInBrowser(page: Page, days: number): Promise<string> {
  return page.evaluate((offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }, days);
}

/**
 * Opens „Laden und Zettel“ on the shopping list (store, sync, list buttons; E5). Waits until the
 * device copy is read first, since the section opens by itself without a list.
 */
export async function openShoppingMore(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: de.shopping.title, level: 2 })).toBeVisible();
  await expect(page.getByText(de.recipes.loading)).toHaveCount(0);
  const more = page.locator('details.more');
  if (!(await more.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await more.getByText(de.shopping.more).click();
  }
  await expect(more).toHaveAttribute('open', '');
}

/** Opens the shopping list and taps "Einkauf abgleichen": a list made elsewhere reaches the device only this way (ADR-017). */
export async function syncShopping(page: Page): Promise<void> {
  await page.goto('/einkauf');
  await openShoppingMore(page);
  await page
    .getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.shopping }) })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: fill(de.sync.done, { area: de.sync.areas.shopping }) }),
  ).toBeVisible();
}

/** Creates the shopping list over the API from today to `days` later, or matches the existing one to that range (E18). */
export async function createShoppingList(page: Page, days = 6): Promise<void> {
  const from = await dayInBrowser(page, 0);
  const to = await dayInBrowser(page, days);
  const response = await page.request.post('/api/shopping/lists', {
    data: { from, to },
  });
  expect(response.status()).toBe(201);
}

const PROJECT_ORDER = ['chrome', 'firefox', 'safari', 'tablet', 'phone-safari', 'phone-chrome'];

/**
 * A Monday-to-Sunday week of its own per project, two weeks apart from `base` (a Monday): the health rules
 * count a whole week, so no other test may plan there (M8).
 */
export function ownWeek(base: string, project: string): string[] {
  const index = Math.max(0, PROJECT_ORDER.indexOf(project.replace(/^offline-/, '')));
  const start = new Date(`${base}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, day) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + 14 * index + day);
    return date.toISOString().slice(0, 10);
  });
}

/** A recipe with 150 g beef per person: a meat dish for the health rules (M8). */
export function meatRecipe(page: Page, title: string): Promise<string> {
  return createRecipe(page, {
    title,
    totalMinutes: 20,
    ingredients: [{ amount: 150, unit: 'g', name: 'Rinderhack', foodId: 'rinderhack' }],
  });
}

/** An own food per browser over the API (`extra` for `keep` and `locationId`); on a server used before it already exists. Returns its id. */
export async function ownFood(
  page: Page,
  name: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const created = await page.request.post('/api/foods', {
    data: {
      food: {
        name,
        synonyms: [],
        aisle: 'kuehlregal',
        season: [],
        available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        diet: 'vegan',
        ...extra,
      },
    },
  });
  if (created.status() === 201) return ((await created.json()) as { id: string }).id;
  const listed = (await (await page.request.get('/api/foods')).json()) as {
    foods: { food: { id: string; name: string } }[];
  };
  const found = listed.foods.find((entry) => entry.food.name === name);
  if (found === undefined) throw new Error(`No food ${name}.`);
  return found.food.id;
}

/** Deletes an own food, so that the next run on the same server starts clean. */
export async function dropFood(page: Page, id: string): Promise<void> {
  const food = await page.request.get(`/api/foods/${id}`);
  expect(food.status(), `food ${id} is gone before the test deletes it`).toBe(200);
  const { version } = (await food.json()) as { version: number };
  const deleted = await page.request.delete(`/api/foods/${id}?version=${String(version)}`);
  expect(deleted.status()).toBe(200);
}

/** Deletes the own foods of these names left behind by a run that stopped early; nothing happens for names that do not exist. */
export async function dropFoodsNamed(page: Page, ...names: string[]): Promise<void> {
  const listed = (await (await page.request.get('/api/foods')).json()) as {
    foods: { food: { id: string; name: string } }[];
  };
  for (const entry of listed.foods) {
    if (names.includes(entry.food.name)) await dropFood(page, entry.food.id);
  }
}
