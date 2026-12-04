// Google Calendar and CalDAV in every browser: without an https address the page „Anbindungen“ shows only the hint for Google; CalDAV refuses http without the home network switch (T7); a waiting change from the calendar shows in „Plan“, and „Übernehmen“ moves the entry (T6, T7, P13, ADR-040, ADR-041).
// Every test uses titles with the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { recordCalendarMove } from './calendar-helpers.ts';
import { dayInBrowser, login, watchErrors } from './helpers.ts';

const project = () => test.info().project.name;

test('without an https address the page „Anbindungen“ shows the hint for Google', async ({
  page,
}) => {
  await login(page);
  const errors = watchErrors(page);
  await page.goto('/einstellungen/anbindungen');
  await expect(page.getByRole('heading', { name: de.connections.google.title })).toBeVisible();
  await expect(page.getByText(de.connections.google.needPublicUrl)).toBeVisible();
  await expect(page.getByRole('button', { name: de.connections.google.connect })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('CalDAV refuses an http address without „Server im Heimnetz erlauben“', async ({ page }) => {
  await login(page);
  const errors = watchErrors(page);
  await page.goto('/einstellungen/anbindungen');
  const section = page.getByRole('region', { name: de.connections.caldav.title });
  await expect(section).toBeVisible();
  await section
    .getByLabel(de.connections.caldav.url)
    .fill('http://nas.example.test/remote.php/dav');
  await section.getByLabel(de.connections.caldav.username).fill(`haushalt-${project()}`);
  await section.getByLabel(de.connections.caldav.password).fill('erfunden-passwort');
  await section.getByRole('button', { name: de.connections.caldav.connect }).click();
  await expect(section.getByRole('alert')).toHaveText(de.connections.error.private);
  await section.getByLabel(de.connections.caldav.allowPrivate).check();
  await expect(section.getByText(de.connections.caldav.allowPrivateHint)).toBeVisible();
  // The refusal itself is a 422, which the browser logs; nothing else may come.
  expect(errors.filter((e) => !/Failed to load resource.*422/.test(e))).toEqual([]);
});

test('a move in the calendar waits in „Plan“ and „Übernehmen“ moves the entry', async ({
  page,
}) => {
  const text = `Linsensuppe-${project()}`;
  await login(page);
  const day = await dayInBrowser(page, 3);
  const later = await dayInBrowser(page, 4);
  const created = await page.request.post('/api/plan', {
    data: { entry: { date: day, mealId: 'abend', text, persons: 2, time: '18:00', minutes: 45 } },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  recordCalendarMove(
    id,
    { date: day, time: '18:00', minutes: 45, summary: `Abend: ${text}` },
    { date: later, time: '19:30', minutes: 45, summary: `Abend: ${text}` },
  );
  const errors = watchErrors(page);

  await page.goto('/plan');
  const banner = page.getByRole('link', { name: /Änderungen aus dem Kalender warten auf dich/ });
  await expect(banner).toBeVisible();
  await banner.click();
  await expect(page.getByRole('heading', { name: de.changes.title })).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: text });
  await expect(card.getByRole('heading', { name: de.changes.move })).toBeVisible();
  await card.getByRole('button', { name: de.changes.apply }).click();
  await expect(page.getByRole('status').filter({ hasText: de.changes.applied })).toBeVisible();
  await expect(card).toHaveCount(0);

  const listed = await page.request.get(`/api/plan?from=${later}&to=${later}`);
  const { entries } = (await listed.json()) as {
    entries: { entry: { id: string; time?: string } }[];
  };
  expect(entries.find((e) => e.entry.id === id)?.entry.time).toBe('19:30');
  expect(errors).toEqual([]);
});
