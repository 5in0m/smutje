// Zentrale and Backschaft: which menu a size shows, the switch per device under „Ich“, „Ich bin“ with the preferences (ADR-044).
// Sizes are set in `chrome` only; the other projects of the matrix check their own size in layout.spec.ts and settings.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { login, mainMenu, openMe, TEST_ACCOUNT } from './helpers.ts';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'chrome', 'chrome only: sizes are set by hand');
});

const mode = (page: Page) => page.evaluate(() => document.documentElement.dataset.mode);

/** Where the menu sits: `bottom` flush with the lower edge, `left` at x = 0 and full height. */
async function menuPlace(page: Page): Promise<string> {
  const box = await mainMenu(page).boundingBox();
  const size = page.viewportSize();
  if (box === null || size === null) return 'none';
  if (Math.abs(box.y + box.height - size.height) <= 1 && box.width === size.width) return 'bottom';
  if (box.x === 0 && box.y === 0 && box.height === size.height) return 'left';
  return 'elsewhere';
}

/** The face stored on this device, read straight from IndexedDB (ADR-044). */
const storedViewMode = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const open = indexedDB.open('smutje');
        open.onsuccess = () => {
          const get = open.result.transaction('meta').objectStore('meta').get('device');
          get.onsuccess = () => {
            const meta: unknown = get.result;
            resolve(
              typeof meta === 'object' && meta !== null && 'viewMode' in meta
                ? meta.viewMode
                : undefined,
            );
            open.result.close();
          };
        };
      }),
  );

const labels = (page: Page) => mainMenu(page).getByRole('link').allInnerTexts();

test('a phone shows the Backschaft: five entries at the bottom, „Ich“ the fifth', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  expect(await mode(page)).toBe('backschaft');
  await expect.poll(() => menuPlace(page)).toBe('bottom');
  expect(await labels(page)).toEqual([
    de.nav.today,
    de.nav.shopping,
    de.nav.recipes,
    de.nav.pantry,
    de.nav.me,
  ]);
  // Five equally wide entries of at least 44 × 44 px.
  const widths = new Set<number>();
  for (const link of await mainMenu(page).getByRole('link').all()) {
    const box = await link.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    widths.add(Math.round(box?.width ?? 0));
  }
  expect(widths.size).toBe(1);
  expect([...widths][0]).toBe(78);
});

test('a computer shows the Zentrale: the menu on the left with „Produkte“ and „Ich“ at the bottom', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  expect(await mode(page)).toBe('zentrale');
  await expect.poll(() => menuPlace(page)).toBe('left');
  expect(await labels(page)).toEqual([
    de.nav.today,
    de.nav.plan,
    de.nav.recipes,
    de.nav.foods,
    de.nav.household,
    de.nav.products,
    de.nav.pantry,
    de.nav.shopping,
    de.nav.stores,
    de.nav.stats,
    de.nav.settings,
    de.nav.me,
  ]);
  const me = await mainMenu(page).getByRole('link', { name: de.nav.me, exact: true }).boundingBox();
  const settings = await mainMenu(page).getByRole('link', { name: de.nav.settings }).boundingBox();
  // „Ich“ sits at the lower end, 1 rem (16 px) padding of the menu below it.
  expect(Math.round((me?.y ?? 0) + (me?.height ?? 0))).toBe(800 - 16);
  expect((me?.y ?? 0) - ((settings?.y ?? 0) + (settings?.height ?? 0))).toBeGreaterThan(16);
});

test('a phone turned sideways stays Backschaft', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await login(page);
  expect(await mode(page)).toBe('backschaft');
  await expect.poll(() => menuPlace(page)).toBe('bottom');
});

test('„Zentrale“ under „Ich“ holds on this device after reloading; „Automatisch“ goes back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await openMe(page);
  const choice = (name: string) =>
    page.getByRole('group', { name: de.me.device }).getByRole('button', { name });
  await expect(choice(de.me.viewMode.auto)).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByText(fill(de.me.viewModeNow, { ansicht: de.me.viewMode.backschaft })),
  ).toBeVisible();

  await choice(de.me.viewMode.zentrale).click();
  await expect(choice(de.me.viewMode.zentrale)).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByText(fill(de.me.viewModeNow, { ansicht: de.me.viewMode.zentrale })),
  ).toBeVisible();
  await expect.poll(() => menuPlace(page)).toBe('left');

  await expect.poll(() => storedViewMode(page)).toBe('zentrale');
  await page.reload();
  await expect(page.getByRole('heading', { name: de.me.title, exact: true })).toBeVisible();
  await expect.poll(() => menuPlace(page)).toBe('left');
  await expect(choice(de.me.viewMode.zentrale)).toHaveAttribute('aria-pressed', 'true');

  await choice(de.me.viewMode.auto).click();
  await expect.poll(() => menuPlace(page)).toBe('bottom');
  expect(await mode(page)).toBe('backschaft');
});

test('„Ich bin“ shows „Meine Vorlieben“ of the chosen person', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await openMe(page);
  await expect(page.getByText(de.me.choosePerson)).toBeVisible();
  await expect(page.getByLabel(de.people.diet)).toHaveCount(0);

  await page.getByLabel(de.me.whoAmI).selectOption({ label: TEST_ACCOUNT.name });
  await expect(page.getByLabel(de.people.diet)).toBeVisible();
  await expect(page.getByText(de.me.choosePerson)).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel(de.me.whoAmI)).toHaveValue(/.+/);
  await expect(page.getByLabel(de.people.diet)).toBeVisible();
});

test('the Backschaft bar is dark green, the Zentrale stays light', async ({ page }) => {
  const barColour = () => mainMenu(page).evaluate((nav) => getComputedStyle(nav).backgroundColor);
  const pillColour = (current: boolean) =>
    mainMenu(page)
      .locator(current ? 'a[aria-current="page"] .mark' : 'a:not([aria-current]) .mark')
      .first()
      .evaluate((mark) => getComputedStyle(mark).backgroundColor);

  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  expect(await mode(page)).toBe('backschaft');
  expect(await barColour()).toBe('rgb(46, 107, 78)');
  expect(await pillColour(true)).toBe('rgb(181, 216, 196)');
  expect(await pillColour(false)).toBe('rgba(0, 0, 0, 0)');

  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await barColour()).toBe('rgb(26, 58, 43)');
  expect(await pillColour(true)).toBe('rgb(143, 203, 168)');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => mode(page)).toBe('zentrale');
  expect(await barColour()).toBe('rgb(255, 255, 255)');
});

test('the colour mode under „Ich“ applies at once, holds after reloading and beats the device', async ({
  page,
}) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const barColour = () => mainMenu(page).evaluate((nav) => getComputedStyle(nav).backgroundColor);
  const dataTheme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const lightMeta = () =>
    page.evaluate(() =>
      document.querySelector("meta[name='theme-color'][media*='light']")?.getAttribute('content'),
    );
  const choice = (name: string) =>
    page.getByRole('group', { name: de.me.colorScheme }).getByRole('button', { name });

  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await openMe(page);

  await choice(de.me.colorChoice.dark).click();
  expect(await dataTheme()).toBe('dark');
  expect(await background()).toBe('rgb(15, 26, 20)');
  expect(await barColour()).toBe('rgb(26, 58, 43)');
  expect(await lightMeta()).toBe('#1A3A2B');

  await page.reload();
  expect(await dataTheme()).toBe('dark');
  await expect(choice(de.me.colorChoice.dark)).toHaveAttribute('aria-pressed', 'true');

  await choice(de.me.colorChoice.auto).click();
  expect(await dataTheme()).toBeUndefined();
  expect(await background()).toBe('rgb(245, 247, 242)');

  await page.emulateMedia({ colorScheme: 'dark' });
  await choice(de.me.colorChoice.light).click();
  expect(await background()).toBe('rgb(245, 247, 242)');
});

test('the bottom bar under „Ich“ is strong or plain and holds after reloading', async ({
  page,
}) => {
  const barColour = () => mainMenu(page).evaluate((nav) => getComputedStyle(nav).backgroundColor);
  const pillColour = () =>
    mainMenu(page)
      .locator('a[aria-current="page"] .mark')
      .first()
      .evaluate((mark) => getComputedStyle(mark).backgroundColor);
  const choice = (name: string) =>
    page.getByRole('group', { name: de.me.navStyle }).getByRole('button', { name });

  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await openMe(page);

  expect(await barColour()).toBe('rgb(46, 107, 78)');
  await expect(choice(de.me.navStyleChoice.strong)).toHaveAttribute('aria-pressed', 'true');

  await choice(de.me.navStyleChoice.plain).click();
  expect(await barColour()).toBe('rgb(255, 255, 255)');
  expect(await pillColour()).toBe('rgb(230, 239, 233)');

  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await barColour()).toBe('rgb(23, 38, 30)');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(mainMenu(page)).toBeVisible();
  expect(await barColour()).toBe('rgb(255, 255, 255)');
  await expect(choice(de.me.navStyleChoice.plain)).toHaveAttribute('aria-pressed', 'true');

  await choice(de.me.navStyleChoice.strong).click();
  expect(await barColour()).toBe('rgb(46, 107, 78)');
});
