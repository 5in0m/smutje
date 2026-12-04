// The tip to put Smutje on the home screen shows on „Heute“ for Chrome on Android and is gone after „Verstanden“ (step U10).
import { expect, test, type Page } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { login } from './helpers.ts';

/** The dismissed flag stored on this device, read straight from IndexedDB. */
const storedDismissed = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const open = indexedDB.open('smutje');
        open.onsuccess = () => {
          const get = open.result.transaction('meta').objectStore('meta').get('device');
          get.onsuccess = () => {
            const meta: unknown = get.result;
            resolve(
              typeof meta === 'object' && meta !== null && 'installHintDismissed' in meta
                ? meta.installHintDismissed
                : undefined,
            );
            open.result.close();
          };
        };
      }),
  );

test.beforeEach(() => {
  test.skip(
    test.info().project.name !== 'phone-chrome',
    'phone-chrome only: needs an Android browser',
  );
});

test('Chrome on Android shows the install tip once', async ({ page }) => {
  await login(page);
  await expect(page.getByText(de.offline.installHintAndroid)).toBeVisible();

  await page.getByRole('button', { name: de.offline.installDismiss }).click();
  await expect(page.getByText(de.offline.installHintAndroid)).toHaveCount(0);

  await expect.poll(() => storedDismissed(page)).toBe(true);

  await page.reload();
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(page.getByText(de.offline.installHintAndroid)).toHaveCount(0);
});
