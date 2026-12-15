// Special days in every browser: a Mitbringparty 20 days ahead shows in the month; a birthday at a person shows in the list „Sondertermine“ (T3, T4, P13, ADR-024); „Gericht dafür planen“ opens the plan dialog with „Zum Mitbringen“ and the guests as persons; a .ics file with two birthdays comes in as special days (T5).
// Every test uses titles and names with the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { dayInBrowser, leaveDialog, login, syncPlan, watchErrors } from './helpers.ts';

const project = () => test.info().project.name;

test('a Mitbringparty in 20 days shows in the month', async ({ page }) => {
  const title = `Mitbringparty-${project()}`;
  await login(page);
  const date = await dayInBrowser(page, 20);
  await syncPlan(page);
  const errors = watchErrors(page);

  await page.getByRole('link', { name: de.occasion.list }).click();
  await expect(page.getByRole('heading', { name: de.occasion.list })).toBeVisible();
  await page.getByRole('button', { name: de.occasion.add }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(de.occasion.field.title).fill(title);
  await dialog.getByLabel(de.occasion.field.type).selectOption({ label: 'Mitbringparty' });
  await dialog.getByLabel(de.occasion.field.date, { exact: true }).fill(date);
  await dialog.getByLabel(de.occasion.field.guests).fill('12');
  await dialog.getByRole('button', { name: de.occasion.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  await expect(page.getByRole('list', { name: de.occasion.list })).toContainText(title);

  await page.goto(`/plan?ansicht=monat&monat=${date.slice(0, 7)}`);
  await expect(page.locator(`[data-date="${date}"]`)).toHaveAttribute(
    'aria-label',
    new RegExp(title),
  );
  expect(errors).toEqual([]);
});

test('a birthday at a person shows in the list „Sondertermine“', async ({ page }) => {
  const name = `Geburtstagskind-${project()}`;
  await login(page);
  const date = await dayInBrowser(page, 30);
  const created = await page.request.post('/api/people', { data: { name } });
  expect(created.status()).toBe(201);
  const errors = watchErrors(page);

  await page.goto('/einstellungen/personen');
  const row = page.getByRole('listitem').filter({ hasText: name });
  await row.getByRole('button', { name: de.people.birthday, exact: true }).click();
  await row.getByLabel(de.people.birthdayDay, { exact: true }).fill(String(Number(date.slice(8))));
  await row.getByLabel(de.people.birthdayMonth).selectOption(String(Number(date.slice(5, 7))));
  await row.getByRole('button', { name: de.settings.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();

  await syncPlan(page);
  await page.getByRole('link', { name: de.occasion.list }).click();
  await expect(page.getByRole('list', { name: de.occasion.list })).toContainText(
    `Geburtstag ${name}`,
  );
  expect(errors).toEqual([]);
});

test('„Gericht dafür planen“ at a Mitbringparty opens the plan dialog with take-away and guests', async ({
  page,
}) => {
  const title = `Mitbringen-${project()}`;
  await login(page);
  const date = await dayInBrowser(page, 15);
  await syncPlan(page);
  const errors = watchErrors(page);

  await page.getByRole('link', { name: de.occasion.list }).click();
  await page.getByRole('button', { name: de.occasion.add }).click();
  const dialog = page.getByRole('dialog', { name: de.occasion.editTitle });
  await dialog.getByLabel(de.occasion.field.title).fill(title);
  await dialog.getByLabel(de.occasion.field.type).selectOption({ label: 'Mitbringparty' });
  await dialog.getByLabel(de.occasion.field.date, { exact: true }).fill(date);
  await dialog.getByLabel(de.occasion.field.guests).fill('12');
  await dialog.getByRole('button', { name: de.occasion.planDish }).click();

  const plan = page.getByRole('dialog', { name: de.plan.add });
  await expect(plan.getByLabel(de.plan.field.takeAway)).toBeChecked();
  await expect(plan.getByLabel(de.plan.field.persons, { exact: true })).toHaveValue('12');
  await expect(plan.getByLabel(de.plan.field.day, { exact: true })).toHaveValue(date);
  await expect(plan.getByRole('heading', { name: de.suggest.title })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a .ics file with two birthdays comes in as special days', async ({ page }) => {
  const names = [`Ics-Erika-${project()}`, `Ics-Max-${project()}`];
  await login(page);
  const date = await dayInBrowser(page, 40);
  const day = date.slice(5).replace('-', '');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...names.flatMap((name, i) => [
      'BEGIN:VEVENT',
      `UID:${name}@example.invalid`,
      `DTSTART;VALUE=DATE:198${String(i)}${day}`,
      'RRULE:FREQ=YEARLY',
      `SUMMARY:Geburtstag ${name}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n');
  await syncPlan(page);
  const errors = watchErrors(page);

  await page.getByRole('link', { name: de.occasion.list }).click();
  await page.getByLabel(de.occasion.importFile).setInputFiles({
    name: 'geburtstage.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(ics, 'utf8'),
  });
  const dialog = page.getByRole('dialog', { name: de.occasion.importTitle });
  for (const name of names) await expect(dialog).toContainText(`Geburtstag ${name}`);
  await dialog.getByRole('button', { name: de.occasion.importApply }).click();
  await expect(
    page.getByRole('status').filter({ hasText: de.occasion.imported.replace('{n}', '2') }),
  ).toBeVisible();
  const list = page.getByRole('list', { name: de.occasion.list });
  for (const name of names) await expect(list).toContainText(`Geburtstag ${name}`);
  expect(errors).toEqual([]);
});

test('„Abbrechen“ stands right after „Speichern“ in the special day dialog (Q8)', async ({
  page,
}) => {
  await login(page);
  await syncPlan(page);
  await page.getByRole('link', { name: de.occasion.list }).click();
  await page.getByRole('button', { name: de.occasion.add }).click();
  const dialog = page.getByRole('dialog');
  const row = dialog.locator('.button-row > *');
  await expect(row.nth(0)).toContainText(de.occasion.save);
  await expect(row.nth(1)).toContainText(de.plan.cancel);

  // Typed text asks before „Abbrechen“ closes.
  await dialog.getByLabel(de.occasion.field.title).fill('Nicht gespeichert');
  await dialog.getByRole('button', { name: de.plan.cancel }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole('button', { name: de.leave.discard }).click();
  await expect(dialog).toBeHidden();
});
