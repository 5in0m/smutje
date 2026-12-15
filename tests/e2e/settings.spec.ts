// Page "Einstellungen": over „Ich“ in the Backschaft, menu entry in the Zentrale (ADR-044), sizes, household as admin and member (with the switch for Open Food Facts), recipe export (ADR-008, ADR-027, ADR-032).
// All projects share one server: only `chrome` changes the household, and it puts the week start back.
// It changes the week start, not the persons, because recipes.spec.ts scales for the default of 2 persons.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  addMember,
  greetingHeading,
  isZentrale,
  login,
  openSettings,
  settingsCard,
  watchErrors,
} from './helpers.ts';

const nav = (page: Page) => page.getByRole('navigation', { name: de.nav.label });

test('in the Backschaft „Ich“ leads to the settings and stays marked', async ({ page }) => {
  await login(page);
  test.skip(isZentrale(page), 'Backschaft only');
  await expect(nav(page).getByRole('link', { name: de.nav.settings })).toHaveCount(0);
  await openSettings(page);
  await expect(page).toHaveURL(/\/einstellungen$/);
  const me = nav(page).getByRole('link', { name: de.nav.me, exact: true });
  await expect(me).toHaveAttribute('aria-current', 'page');
  await settingsCard(page, de.settings.household).click();
  await expect(me).toHaveAttribute('aria-current', 'page');
});

test('in the Zentrale the menu has "Einstellungen" and marks it', async ({ page }) => {
  await login(page);
  test.skip(!isZentrale(page), 'Zentrale only');
  const entry = nav(page).getByRole('link', { name: de.nav.settings });
  await expect(entry).toBeVisible();
  await openSettings(page);
  await expect(page).toHaveURL(/\/einstellungen$/);
  await expect(entry).toHaveAttribute('aria-current', 'page');
  await expect(nav(page).getByRole('link', { name: de.nav.recipes })).not.toHaveAttribute(
    'aria-current',
    'page',
  );
  await settingsCard(page, de.settings.household).click();
  await expect(entry).toHaveAttribute('aria-current', 'page');
});

test('the menu entry switches exactly at 700 × 560 px', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only');
  await login(page);
  const entry = nav(page).getByRole('link', { name: de.nav.settings });
  await page.setViewportSize({ width: 699, height: 800 });
  await expect(entry).toHaveCount(0);
  await page.setViewportSize({ width: 700, height: 560 });
  await expect(entry).toBeVisible();
  await page.setViewportSize({ width: 700, height: 559 });
  await expect(entry).toHaveCount(0);
});

test('admin changes the household; it stays after reloading', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  await login(page);
  const errors = watchErrors(page);
  await openSettings(page);
  await settingsCard(page, de.settings.household).click();
  const weekStart = page.getByLabel(de.settings.weekStart);
  await expect(weekStart).toHaveValue('1');
  await expect(page.getByLabel(de.settings.persons)).toHaveValue('2');

  const off = page.getByLabel(de.settings.openFoodFacts);
  await expect(off).not.toBeChecked();
  await expect(page.getByText(de.settings.openFoodFactsHelp)).toBeVisible();

  await weekStart.selectOption({ label: 'Sonntag' });
  await off.check();
  await page.getByRole('button', { name: de.settings.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.settings.saved })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(de.settings.weekStart)).toHaveValue('7');
  await expect(page.getByLabel(de.settings.openFoodFacts)).toBeChecked();

  await page.getByLabel(de.settings.openFoodFacts).uncheck();
  await page.getByLabel(de.settings.weekStart).selectOption({ label: 'Montag' });
  await page.getByRole('button', { name: de.settings.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.settings.saved })).toBeVisible();
  expect(errors).toEqual([]);
});

test('an empty number is named at its field and nothing is sent (Q10)', async ({ page }) => {
  await login(page);
  await openSettings(page);
  await settingsCard(page, de.settings.household).click();
  let sent = 0;
  await page.route('**/api/settings/household', (route) => {
    if (route.request().method() === 'PUT') sent += 1;
    return route.continue();
  });
  const soon = page.getByLabel(de.settings.soonDays);
  await soon.fill('');
  const weight = page.getByLabel(de.settings.weight.tooSoon);
  await weight.fill('viel');
  await page.getByRole('button', { name: de.settings.save }).click();
  await expect(soon).toHaveAttribute('aria-invalid', 'true');
  await expect(weight).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert').filter({ hasText: de.findings.number })).toHaveCount(2);
  expect(sent).toBe(0);
});

test('a place in use cannot be removed', async ({ page }) => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: one writer on the shared server');
  await login(page);
  await page.goto('/einstellungen/haushalt');
  // Every pantry test stores in the default places; the pantry cupboard is in use.
  const response = await page.request.post('/api/pantry', {
    data: { item: { name: 'Linsen', locationId: 'vorratsschrank' } },
  });
  expect(response.status()).toBe(201);
  const places = page.getByRole('group', { name: de.settings.locations });
  const place = places.getByLabel(fill(de.settings.entry, { list: de.settings.locations, n: 3 }));
  await expect(place).toHaveValue('Vorratsschrank');
  await places.getByRole('button', { name: de.settings.remove }).nth(2).click();
  await page.getByRole('button', { name: de.settings.save }).click();
  // Other tests store there too; the count is whatever it is.
  const [before, after] = fill(de.settings.inUse, { name: 'Vorratsschrank', count: '#' }).split(
    '#',
  );
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(before ?? '');
  await expect(alert).toContainText(after ?? '');
  // Bad and Haushaltsschrank (P29) follow, so the third entry is now another place.
  await expect(place).not.toHaveValue('Vorratsschrank');
});

test('a member reads the household but cannot change it', async ({ page }) => {
  const name = `bootsmann-${test.info().project.name}`;
  const password = addMember(name);
  await page.goto('/');
  await page.getByLabel(de.login.login).fill(name);
  await page.getByLabel(de.login.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(greetingHeading(page, 'Maat')).toBeVisible();
  await expect(page.getByRole('button', { name: de.sync.running })).toHaveCount(0);
  await page.goto('/einstellungen/haushalt');
  await expect(page.getByText(de.settings.adminOnly)).toBeVisible();
  await expect(page.getByLabel(de.settings.persons)).toBeDisabled();
  await expect(page.getByRole('button', { name: de.settings.save })).toHaveCount(0);
  const refused = await page.request.put('/api/settings/household', {
    data: { settings: {}, version: null },
  });
  expect(refused.status()).toBe(403);
});

test('"Daten" downloads every recipe as a file', async ({ page }) => {
  await login(page);
  await page.goto('/einstellungen/daten');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: de.settings.exportRecipes }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^smutje-rezepte-\d{4}-\d{2}-\d{2}\.json$/);
});

test('"Gesund planen" names a fish range that runs backwards, without saving (M8)', async ({
  page,
}) => {
  await login(page);
  await openSettings(page);
  await settingsCard(page, de.settings.household).click();
  const section = page.getByRole('group', { name: de.settings.health });
  await expect(section.getByText(de.settings.healthHint)).toBeVisible();
  await expect(section.getByLabel(de.settings.healthOn)).toBeChecked();
  await expect(section.getByLabel(de.settings.healthFishMax)).toHaveValue('2');
  await section.getByLabel(de.settings.healthFishMin).fill('3');
  await expect(section.getByRole('alert')).toHaveText(de.settings.error.fishRange);
  await section.getByLabel(de.settings.healthFishMin).fill('1');
  await expect(section.getByRole('alert')).toHaveCount(0);
});

for (const size of [
  { width: 320, height: 700 },
  { width: 390, height: 844 },
]) {
  test(`the three time fields of a meal do not overlap at ${String(size.width)} px (U12)`, async ({
    page,
  }) => {
    const name = test.info().project.name;
    test.skip(name !== 'phone-safari' && name !== 'phone-chrome', 'phones only');
    await page.setViewportSize(size);
    await login(page);
    await openSettings(page);
    await settingsCard(page, de.settings.household).click();
    const fieldset = page.getByRole('group', { name: de.settings.meals });
    const meal = 'Frühstück';
    const labels = [de.settings.mealFrom, de.settings.mealTo, de.settings.mealLatest];
    const boxes = [];
    for (const label of labels) {
      const field = fieldset.getByLabel(`${meal}: ${label}`);
      await field.scrollIntoViewIfNeeded();
      const box = await field.boundingBox();
      if (box === null) throw new Error(`No box for ${label}.`);
      boxes.push(box);
    }
    const outer = await fieldset.boundingBox();
    if (outer === null) throw new Error('No box for the meals.');
    for (const [index, a] of boxes.entries()) {
      expect(a.x + a.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
      for (const b of boxes.slice(index + 1)) {
        if (Math.abs(a.y - b.y) <= 1) expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1);
      }
    }
    // The defaults of a shopping trip stand side by side in the same way (T1, Falle P32).
    const trip = page.getByRole('group', { name: de.settings.tripDefaults });
    await trip.scrollIntoViewIfNeeded();
    const time = await trip.getByLabel(de.settings.tripTime).boundingBox();
    const minutes = await trip.getByLabel(de.settings.tripMinutes).boundingBox();
    const tripBox = await trip.boundingBox();
    if (time === null || minutes === null || tripBox === null) throw new Error('No trip boxes.');
    expect(time.x + time.width).toBeLessThanOrEqual(minutes.x + 1);
    expect(minutes.x + minutes.width).toBeLessThanOrEqual(tripBox.x + tripBox.width + 1);
  });
}

test('the settings lead to „Lebensmittel“, „Haushaltsartikel“ and „Produkte“ (U17)', async ({
  page,
}) => {
  await login(page);
  await openSettings(page);
  for (const [title, path] of [
    [de.settings.foods, '/lebensmittel'],
    [de.settings.householdArticles, '/haushaltsartikel'],
    [de.settings.products, '/produkte'],
  ] as const) {
    await expect(
      page.getByRole('main').getByRole('link', { name: new RegExp(`^${title}`) }),
    ).toHaveAttribute('href', path);
  }
  // R4: version and source link at the bottom (AGPL §13, ADR-066).
  await expect(page.getByText(de.settings.devVersion)).toBeVisible();
  const source = page.getByRole('link', { name: de.settings.source });
  await expect(source).toHaveAttribute('href', /^https:\/\/github\.com\//);
  await expect(source).toHaveAttribute('target', '_blank');
});

test('a member does not see „Vorrat auf null“', async ({ page }) => {
  const name = `deckshand-${test.info().project.name}`;
  const password = addMember(name);
  await page.goto('/');
  await page.getByLabel(de.login.login).fill(name);
  await page.getByLabel(de.login.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(greetingHeading(page, 'Maat')).toBeVisible();
  await page.goto('/einstellungen/haushalt');
  await expect(page.getByText(de.settings.adminOnly)).toBeVisible();
  await expect(page.getByRole('heading', { name: de.reset.title })).toHaveCount(0);
  const refused = await page.request.post('/api/pantry/reset', { data: { mode: 'used' } });
  expect(refused.status()).toBe(403);
});
