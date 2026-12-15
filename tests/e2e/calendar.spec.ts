// Calendar in the plan: a shopping trip every Saturday at 10:00, week and month show it, skip one date and undo, delete all; on the phone no side scroll and month fields of at least 44 px (T1, P13, ADR-017); a calendar feed key with its address and the feed (T2, ADR-023).
// Every project plans in its own month far ahead with its own title; the server is shared by all projects.
import { expect, test, type Page } from '@playwright/test';
import { monthGrid } from '../../src/domain/calendar/month.ts';
import { addDays, weekdayOf } from '../../src/domain/model/week.ts';
import { de } from '../../src/ui/i18n/de.ts';
import { confirmDelete, createPlanEntry, login, syncPlan, watchErrors } from './helpers.ts';

const project = () => test.info().project.name;
const PROJECTS = ['chrome', 'firefox', 'safari', 'tablet', 'phone-safari', 'phone-chrome'];

/** A month of its own per project, in 2032. */
const ownMonth = (): string => {
  const index = Math.max(0, PROJECTS.indexOf(project().replace(/^offline-/, '')));
  return `2032-${String(index + 2).padStart(2, '0')}`;
};

const dialog = (page: Page) => page.getByRole('dialog');
const tripButton = (page: Page, date: string, title: string) =>
  page.locator(`[data-trips="${date}"]`).getByRole('button', { name: new RegExp(title) });

/** No side scroll on the page. */
async function noSideScroll(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
}

test('a weekly shopping trip in week and month, skip one date, undo, delete all', async ({
  page,
}) => {
  const month = ownMonth();
  const saturday = monthGrid(month, 1).find((d) => d.startsWith(month) && weekdayOf(d) === 6) ?? '';
  const next = addDays(saturday, 7);
  const title = `Markt-${project()}`;
  await login(page);
  await createPlanEntry(page, { date: saturday, text: `Kürbisrisotto mit Salbei-${project()}` });
  await syncPlan(page, `/plan?tag=${saturday}`);
  const errors = watchErrors(page);
  const phone = (page.viewportSize()?.width ?? 0) < 768;

  await page.getByRole('button', { name: de.plan.addTrip }).click();
  await expect(dialog(page).getByLabel(de.trip.field.date)).toHaveValue(saturday);
  await expect(dialog(page).getByLabel(de.trip.field.time)).toHaveValue('10:00');
  await expect(dialog(page).getByLabel(de.trip.field.minutes)).toHaveValue('60');
  await dialog(page).getByLabel(de.trip.field.title).fill(title);
  await dialog(page).getByLabel(de.trip.field.repeat).check();
  await dialog(page).getByLabel(de.trip.field.until).fill(addDays(saturday, 14));
  await dialog(page).getByRole('button', { name: de.trip.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  await expect(tripButton(page, saturday, title)).toContainText(`10:00${title}`);
  if (phone) await noSideScroll(page);
  // From 48rem a cell is as high as its entries, not many times higher (T1).
  else {
    const meal = page.locator(`[data-day="${saturday}"] [data-meal="abend"]`);
    await expect
      .poll(async () => {
        const cell = await meal.boundingBox();
        const entry = await meal.getByRole('listitem').boundingBox();
        return cell !== null && entry !== null && cell.height <= entry.height + 120;
      })
      .toBe(true);
  }

  await page.getByRole('button', { name: de.plan.viewMonth }).click();
  await expect(page).toHaveURL(new RegExp(`ansicht=monat&monat=${month}`));
  await expect(page.getByRole('button', { name: de.plan.viewMonth })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const day = page.locator(`[data-date="${saturday}"]`);
  await expect(day).toHaveAttribute('aria-label', new RegExp(`10:00 ${title}`));
  if (phone) {
    await expect(day.locator('.dot.trip')).toHaveCount(1);
    await noSideScroll(page);
    const widths = await page
      .locator('.month .day')
      .evaluateAll((days) => days.map((d) => d.getBoundingClientRect().width));
    expect(widths).toHaveLength(42);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(44);
    // A tap shows the day below; the trip opens from there.
    await day.click();
    await expect(day).toHaveAttribute('aria-current', 'date');
    await expect(
      page.locator('.chosen').getByRole('button', { name: new RegExp(title) }),
    ).toBeVisible();
  } else {
    await expect(day).toContainText(`10:00 ${title}`);
    await day.click();
    await expect(page).toHaveURL(new RegExp(`tag=${saturday}`));
  }

  // Back in the week, the people of the nutrition line are read again in the background (M14). Reloading the
  // page while they are on their way cancels them, and Safari reports that as console errors (trap P41, X6).
  await page.waitForLoadState('networkidle');
  await page.goto(`/plan?tag=${next}`);
  await tripButton(page, next, title).click();
  await dialog(page).getByRole('button', { name: de.trip.skip }).click();
  await expect(page.getByRole('status').filter({ hasText: de.trip.skipped })).toBeVisible();
  await expect(tripButton(page, next, title)).toHaveCount(0);
  await page.getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.undone })).toBeVisible();
  await expect(tripButton(page, next, title)).toBeVisible();

  await tripButton(page, next, title).click();
  await dialog(page).getByRole('button', { name: de.trip.deleteAll }).click();
  await confirmDelete(page, de.trip.delete);
  await expect(page.getByRole('status').filter({ hasText: de.trip.deleted })).toBeVisible();
  await expect(tripButton(page, next, title)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a calendar feed key shows its address, and the feed holds the own entry (T2)', async ({
  page,
}) => {
  await login(page);
  const errors = watchErrors(page);
  const name = `Abo ${project()}`;
  const title = `Linsensuppe im Abo-${project()}`;
  const day = addDays(new Date().toISOString().slice(0, 10), 3);
  await createPlanEntry(page, { date: day, text: title });

  await page.goto('/einstellungen/schluessel');
  await page.getByLabel(de.keys.name, { exact: true }).fill(name);
  await page.getByLabel(de.keys.template).selectOption('calendar-feed');
  await expect(
    page.getByRole('checkbox', { name: de.calendar.category.meals, exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: de.calendar.category.shopping, exact: true }),
  ).toBeChecked();
  await expect(page.getByRole('radio', { name: de.calendar.detail.title })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: de.calendar.cookAlarm })).not.toBeChecked();
  await expect(page.getByText(de.calendar.privacy)).toBeVisible();
  await page.getByRole('radio', { name: de.calendar.detail.ingredients, exact: true }).check();
  await page.getByRole('button', { name: de.keys.create }).click();

  const field = page.getByLabel(de.calendar.feedAddress);
  await expect(field).toHaveValue(/\/api\/calendar\/feed\.ics\?key=smk_[A-Za-z0-9_-]{43}$/);
  await expect(page.getByRole('link', { name: de.calendar.openInCalendar })).toHaveAttribute(
    'href',
    /^webcal:\/\//,
  );
  const row = page
    .getByRole('list', { name: de.keys.title })
    .getByRole('listitem')
    .filter({ hasText: name });
  await expect(row).toContainText(de.calendar.detail.ingredients);

  const address = new URL(await field.inputValue());
  const feed = await page.request.get(`${address.pathname}${address.search}`);
  expect(feed.status()).toBe(200);
  expect(feed.headers()['content-type']).toBe('text/calendar; charset=utf-8');
  expect((await feed.text()).replaceAll('\r\n ', '')).toContain(title);

  await row.getByRole('button', { name: de.keys.revoke }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.keys.revoke }).click();
  await expect(row).toHaveCount(0);
  expect((await page.request.get(`${address.pathname}${address.search}`)).status()).toBe(401);
  expect(errors).toEqual([]);
});
