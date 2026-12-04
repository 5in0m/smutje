// „Vorrat auf null“ (G3): long press, question, empty, „Rückgängig“. It empties the pantry of the shared server for a moment, so it runs after all other projects, one at a time (see playwright.config.ts).
import { expect, test } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { login, watchErrors } from './helpers.ts';

test('admin empties the pantry only after a long press and a question; „Rückgängig“ brings it back', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'offline-chrome', 'desktop project that runs last');
  await login(page);
  const errors = watchErrors(page);
  await page.goto('/einstellungen/haushalt');
  const count = async (): Promise<number> =>
    ((await (await page.request.get('/api/pantry')).json()) as { items: unknown[] }).items.length;
  await page.request.post('/api/pantry', {
    data: { item: { name: 'Linsen', locationId: 'vorratsschrank' } },
  });
  const before = await count();
  expect(before).toBeGreaterThan(0);
  const used = page.getByRole('button', { name: de.reset.used });
  const dialog = page.getByRole('dialog', { name: de.reset.confirmUsed });
  const hold = async (ms: number): Promise<void> => {
    await used.hover();
    await page.mouse.down();
    await page.waitForTimeout(ms);
    await page.mouse.up();
  };

  // A short tap only shows the hint.
  await hold(150);
  await expect(page.getByText(de.reset.holdHint, { exact: true }).last()).toBeVisible();
  await expect(dialog).toHaveCount(0);

  // A long press opens the question; „Abbrechen“ leaves the pantry alone.
  await hold(800);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: de.reset.cancel }).click();
  await expect(dialog).toHaveCount(0);
  expect(await count()).toBe(before);

  // „Ja, auf null“ empties it, „Rückgängig“ brings it back.
  await hold(800);
  await dialog.getByRole('button', { name: de.reset.confirm }).click();
  await expect(page.getByRole('status').filter({ hasText: 'ausgetragen' })).toBeVisible();
  expect(await count()).toBe(0);
  await page.getByRole('button', { name: de.undo.undo }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.undone })).toBeVisible();
  expect(await count()).toBe(before);
  expect(errors).toEqual([]);
});
