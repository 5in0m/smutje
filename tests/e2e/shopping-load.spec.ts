// The shopping list opens with the list on the device at once, in every browser, also after the connection to the device store broke; a store that stays broken ends „Lädt …“ with a hint (X2).
// Every browser shares one list on the server: an open one is never replaced, only used.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  dayInBrowser,
  greetingHeading,
  login,
  mainMenu,
  openSettings,
  syncShopping,
  TEST_ACCOUNT,
} from './helpers.ts';

declare global {
  interface Window {
    /** Breaks every open connection to IndexedDB, like iOS does with an app from the home screen in the background. */
    smutjeLoseIdb?: (alsoNew: boolean) => void;
  }
}

/**
 * After `smutjeLoseIdb`, connections opened before throw on every transaction, as WebKit does after
 * „Connection to Indexed Database server lost“; with `alsoNew`, new ones too.
 */
function breakableIdb(): void {
  const before = new WeakSet<IDBDatabase>();
  const opened = new Set<IDBDatabase>();
  let lost = false;
  let lostForAll = false;
  // Every connection the app opens gets a transaction that can break; the originals stay bound.
  const factory = window.indexedDB;
  const open = factory.open.bind(factory);
  factory.open = (name: string, version?: number): IDBOpenDBRequest => {
    const request = open(name, version);
    request.addEventListener('success', () => {
      const db = request.result;
      const transaction = db.transaction.bind(db);
      db.transaction = (stores, mode, options) => {
        if (lostForAll || (lost && before.has(db))) {
          throw new DOMException(
            'Connection to Indexed Database server lost. Refresh the page to try again',
            'UnknownError',
          );
        }
        return transaction(stores, mode, options);
      };
      opened.add(db);
    });
    return request;
  };
  window.smutjeLoseIdb = (alsoNew) => {
    for (const db of opened) before.add(db);
    lost = true;
    lostForAll = alsoNew;
  };
}

/** Collects what the page logs and throws, to print it when the check fails. */
function pageLog(page: Page): string[] {
  const log: string[] = [];
  page.on('console', (message) => log.push(`${message.type()}: ${message.text()}`));
  page.on('pageerror', (error) => log.push(`pageerror: ${error.message}\n${error.stack ?? ''}`));
  return log;
}

/** Logs in, makes sure there is a list on the device and starts on „Heute“ with a breakable store. */
async function startWithList(page: Page): Promise<void> {
  await login(page);
  // An existing list is matched to the range (201); 409 only when another test wrote at the same moment.
  const created = await page.request.post('/api/shopping/lists', {
    data: { from: await dayInBrowser(page, 0), to: await dayInBrowser(page, 6) },
  });
  expect([201, 409]).toContain(created.status());
  await syncShopping(page);
  await page.addInitScript(breakableIdb);
  await page.goto('/');
  await expect(greetingHeading(page, TEST_ACCOUNT.name)).toBeVisible();
}

async function openShopping(page: Page): Promise<void> {
  await mainMenu(page).getByRole('link', { name: de.nav.shopping, exact: true }).click();
  await expect(page.getByRole('heading', { name: de.shopping.title, level: 2 })).toBeVisible();
}

test('the shopping list shows the list on the device after the connection to it broke', async ({
  page,
}) => {
  await startWithList(page);
  const log = pageLog(page);
  // Like the app from the home screen after a while in the background.
  await page.evaluate(() => window.smutjeLoseIdb?.(false));
  await openShopping(page);

  await expect(
    page.getByRole('combobox', { name: de.shopping.addName }),
    log.join('\n'),
  ).toBeVisible();
  await expect(page.getByRole('group', { name: de.shopping.sortLabel })).toBeVisible();
  await expect(page.getByText(de.recipes.loading)).toHaveCount(0);
  expect(log.filter((line) => line.startsWith('pageerror'))).toEqual([]);
});

test('a device store that stays broken ends „Lädt …“ with a hint', async ({ page }) => {
  await startWithList(page);
  await page.evaluate(() => window.smutjeLoseIdb?.(true));
  await openShopping(page);

  await expect(page.getByRole('alert').filter({ hasText: de.shopping.loadFailed })).toBeVisible();
  await expect(page.getByText(de.recipes.loading)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: fill(de.sync.pullArea, { area: de.sync.areas.shopping }) }),
  ).toBeVisible();
});

test('a broken device store shows „Das ließ sich nicht laden.“ on the foods page', async ({
  page,
}) => {
  await startWithList(page);
  await page.evaluate(() => window.smutjeLoseIdb?.(true));
  // „Lebensmittel“ is not in the menu of a phone; the settings lead there in both faces.
  await openSettings(page);
  await page
    .getByRole('main')
    .getByRole('link', { name: new RegExp(`^${de.settings.foods}`) })
    .click();

  await expect(page.getByRole('alert').filter({ hasText: de.errors.loadFailed })).toBeVisible();
  await expect(page.getByText(de.recipes.loading)).toHaveCount(0);
});
