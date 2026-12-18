// Heute in every browser: order Schnell → Als Nächstes → plan without the next dish, the Rezept button leads to the recipe, info fields with buttons (U16), „Aufschreiben“ focuses „Was fehlt?“ (U3). The sync panel: round buttons with the stand in the same line, a slim „Alles abgleichen“ (X2).
// Every test creates its own data with the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { expectTidyLayout } from './layout.ts';
import {
  createPlanEntry,
  createRecipe,
  createShoppingList,
  dayInBrowser,
  dropFood,
  dropFoodsNamed,
  greetingHeading,
  ownFood,
  login,
  syncPantry,
  syncPlan,
  syncRecipes,
  syncShopping,
  watchErrors,
} from './helpers.ts';

const project = () => test.info().project.name;

test('„Als Nächstes“ shows the evening and the Rezept button leads to the recipe', async ({
  page,
}) => {
  const title = `Abendgratin ${project()}`;
  await login(page);
  const recipeId = await createRecipe(page, { title });
  await createPlanEntry(page, { date: await dayInBrowser(page, 0), recipeId, persons: 2 });
  await syncRecipes(page);
  await syncPlan(page);
  const errors = watchErrors(page);
  await page.goto('/');

  // Other tests plan open dishes for today's evening too; any of them is next, but always the evening.
  const next = page.getByRole('region', { name: de.today.next });
  await expect(next).toContainText('Abend');
  await expect(next.getByRole('button', { name: new RegExp(`^${de.cook.now}: `) })).toBeVisible();

  // The entry may itself be „Als Nächstes“, so the button is searched in the whole page.
  await page
    .getByRole('main')
    .getByRole('link', { name: fill(de.plan.actionFor, { aktion: de.plan.recipe, titel: title }) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/rezepte/${recipeId}\\?personen=2$`));
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Heute: Schnell, then Als Nächstes, then the plan; the next dish is not listed twice', async ({
  page,
}) => {
  await login(page);
  const day = await dayInBrowser(page, 0);
  for (const n of [1, 2]) {
    const recipeId = await createRecipe(page, { title: `Zweierlei${String(n)} ${project()}` });
    await createPlanEntry(page, { date: day, mealId: 'abend', recipeId, persons: 2 });
  }
  await syncRecipes(page);
  await syncPlan(page);
  await page.goto('/');

  const top = async (name: string) => {
    const box = await page.getByRole('region', { name, exact: true }).boundingBox();
    if (box === null) throw new Error(`Region ${name} has no box.`);
    return box.y;
  };
  const quick = await top(de.today.quick);
  const next = await top(de.today.next);
  const plan = await top(de.today.planTitle);
  expect(quick).toBeLessThan(next);
  expect(next).toBeLessThan(plan);

  const id = await page
    .getByRole('region', { name: de.today.next, exact: true })
    .getAttribute('data-entry');
  const planned = page.getByRole('region', { name: de.today.planTitle, exact: true });
  expect(id).not.toBeNull();
  await expect(planned.locator(`[data-entry="${id ?? ''}"]`)).toHaveCount(0);
  await expect(planned.locator('a.main')).toHaveCount(0);
  const rows = planned.locator('li');
  const count = await rows.count();
  for (let i = 0; i < count; i += 1) {
    const button = rows.nth(i).getByRole('link', { name: new RegExp(`^${de.plan.recipe}: `) });
    if ((await button.count()) === 0) continue;
    await expect
      .poll(async () => Math.abs(((await button.boundingBox())?.width ?? 0) - 44))
      .toBeLessThanOrEqual(1);
    await expect
      .poll(async () => Math.abs(((await button.boundingBox())?.height ?? 0) - 44))
      .toBeLessThanOrEqual(1);
  }
});

test('„Läuft bald ab“, „Einkauf“ and „Auswertung“ are info fields with buttons', async ({
  page,
}) => {
  await login(page);
  const created = await page.request.post('/api/shopping/lists', {
    data: { from: await dayInBrowser(page, 0), to: await dayInBrowser(page, 6) },
  });
  expect([201, 409]).toContain(created.status());
  await syncPantry(page);
  await syncShopping(page);
  await page.goto('/');
  for (const name of [de.today.expiringTitle, de.today.shoppingTitle, de.nav.stats]) {
    const field = page.getByRole('region', { name, exact: true });
    await expect(field).toBeVisible();
    await expect(
      field.evaluate((el) => ({
        left: getComputedStyle(el).borderLeftWidth,
        background: getComputedStyle(el).backgroundColor,
      })),
    ).resolves.toEqual({ left: '4px', background: 'rgba(0, 0, 0, 0)' });
    await expect(field.locator('p.info-action a')).toHaveClass(/\bbutton\b/);
  }
  await page
    .getByRole('region', { name: de.nav.stats, exact: true })
    .getByRole('link', { name: de.today.statsAll })
    .click();
  await expect(page).toHaveURL(/\/auswertung$/);
});

test('„Aufschreiben“ opens the shopping list with the focus in „Was fehlt?“', async ({ page }) => {
  await login(page);
  // An existing list is matched to the range (201); 409 only when another test wrote at the same moment.
  const created = await page.request.post('/api/shopping/lists', {
    data: { from: await dayInBrowser(page, 0), to: await dayInBrowser(page, 6) },
  });
  expect([201, 409]).toContain(created.status());
  await syncShopping(page);
  const errors = watchErrors(page);
  await page.goto('/');
  await page
    .getByRole('region', { name: de.today.quick })
    .getByRole('link', { name: de.today.quickAdd })
    .click();
  await expect(page).toHaveURL(/\/einkauf\?aufschreiben$/);
  await expect(page.getByRole('combobox', { name: de.shopping.addName })).toBeFocused();
  expect(errors).toEqual([]);
});

test('„Abgleich“ shows a round button per area with the stand in the same line', async ({
  page,
}) => {
  await login(page);
  const panel = page.getByRole('region', { name: de.sync.title });
  const button = panel.getByRole('button', {
    name: fill(de.sync.pullArea, { area: de.sync.areas.shopping }),
  });
  await expect(button).toBeVisible();
  const box = async () => {
    const found = await button.boundingBox();
    if (found === null) throw new Error('The button has no box.');
    return found;
  };
  await expect.poll(async () => Math.abs((await box()).width - 44)).toBeLessThanOrEqual(1);
  await expect.poll(async () => Math.abs((await box()).height - 44)).toBeLessThanOrEqual(1);

  // Name and stand stand beside the button: the text starts at its top, the stand above its bottom.
  const row = button.locator('xpath=..');
  const topOf = async (selector: string) =>
    (await row.locator(selector).boundingBox())?.y ?? Infinity;
  await expect.poll(async () => (await topOf('.text')) - (await box()).y).toBeLessThanOrEqual(8);
  await expect
    .poll(async () => (await topOf('.stand')) - ((await box()).y + (await box()).height))
    .toBeLessThan(0);

  const all = panel.getByRole('button', { name: de.sync.pullAll });
  // Slim by its sides, but as high as every tap target (P22).
  await expect
    .poll(async () => Math.abs(((await all.boundingBox())?.height ?? Infinity) - 44))
    .toBeLessThanOrEqual(1);
});

test('the sync symbol sits top right without scrolling and syncs on one tap', async ({ page }) => {
  test.skip(!['phone-safari', 'phone-chrome'].includes(project()), 'phones only');
  await login(page);
  const icon = page.locator('.sync-all');
  await expect(icon).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect
    .poll(
      async () => ((await icon.boundingBox())?.x ?? 0) + ((await icon.boundingBox())?.width ?? 0),
    )
    .toBeGreaterThanOrEqual(390 - 16 - 2);
  await expect(
    icon.evaluate((el) => ({
      background: getComputedStyle(el).backgroundColor,
      border: getComputedStyle(el).borderTopWidth,
    })),
  ).resolves.toEqual({ background: 'rgba(0, 0, 0, 0)', border: '0px' });

  await icon.click();
  await expect(page.getByRole('status').filter({ hasText: de.sync.allDone })).toBeVisible();
});

test('„Alles abgleichen“ stands right of „Abgleich“ in one line', async ({ page }) => {
  await login(page);
  const panel = page.getByRole('region', { name: de.sync.title });
  const heading = panel.getByRole('heading', { name: de.sync.title });
  const all = panel.getByRole('button', { name: de.sync.pullAll });
  const box = async (locator: typeof all) => {
    const found = await locator.boundingBox();
    if (found === null) throw new Error('The element has no box.');
    return found;
  };
  const middle = async (locator: typeof all) => {
    const found = await box(locator);
    return found.y + found.height / 2;
  };
  await expect
    .poll(async () => Math.abs((await middle(all)) - (await middle(heading))))
    .toBeLessThanOrEqual(4);
  await expect
    .poll(async () => (await box(all)).x > (await box(heading)).x + (await box(heading)).width)
    .toBe(true);
});

for (const how of ['click', 'Enter'] as const) {
  test(`the greeting changes on ${how}, keeps the name and stays a heading`, async ({ page }) => {
    await login(page);
    const heading = greetingHeading(page, 'Crew');
    const button = heading.getByRole('button');
    const before = await heading.innerText();
    if (how === 'click') await button.click();
    else {
      await button.focus();
      await page.keyboard.press('Enter');
    }
    await expect(heading).not.toHaveText(before);
    await expect(heading).toContainText('Crew');
    await expect(heading).toBeVisible();
  });
}

test('„Wird knapp“ puts the missing amount on the list, written down without network too (V11)', async ({
  page,
  context,
}) => {
  test.skip(project() !== 'chrome', 'chrome only: one writer on the shared list');
  const run = `r${String.fromCharCode(97 + test.info().repeatEachIndex)}`; // a letter: food names ignore digits
  const online = `Knappmilch ${project()} ${run}`;
  const offline = `Knappsalz ${project()} ${run}`;
  await login(page);
  // Another test may have put this food on the shared list meanwhile as a minimum line (422 duplicate-line) or changed the list (409); Chrome logs that refusal (Falle P58).
  const errors = watchErrors(page, /\/api\/shopping\/lists\/[^/]+\/lines$/, [409, 422]);
  await dropFoodsNamed(page, online, offline);
  await createShoppingList(page);
  const milk = await ownFood(page, online, { keep: { min: 2, unit: 'packung' } });
  const salt = await ownFood(page, offline, { keep: {} });
  await syncRecipes(page);
  await syncPantry(page);
  await syncShopping(page);
  await page.goto('/');

  const field = page.getByRole('region', { name: de.today.keepTitle, exact: true });
  await expect(field).toBeVisible();
  const milkRow = field.locator(`li[data-food="${milk}"]`);
  await expect(milkRow).toContainText(online);
  await expect(milkRow).toContainText('noch 2 Packungen');
  // Other tests match the shared list at any time; a refused tap takes the new version, then the row shows „Steht auf der Liste“ or the next tap works.
  await expect(async () => {
    const add = milkRow.getByRole('button', { name: de.today.keepAdd });
    if (await add.isVisible()) await add.click();
    await expect(milkRow).toContainText(de.today.keepOnList, { timeout: 2000 });
  }).toPass();
  await expect(milkRow.getByRole('button')).toHaveCount(0);

  await test.step('without network the line waits on the device', async () => {
    const saltRow = field.locator(`li[data-food="${salt}"]`);
    await expect(saltRow).toContainText(de.today.keepEmpty);
    const add = saltRow.getByRole('button', { name: de.today.keepAdd });
    // Another test may have built a list meanwhile, which already holds this food: then there is nothing to write down.
    if (await add.isVisible()) {
      await context.setOffline(true);
      await add.click();
      await context.setOffline(false);
    }
    await expect(saltRow).toContainText(de.today.keepOnList);
  });

  await test.step('the page stays within 320 px', async () => {
    await page.setViewportSize({ width: 320, height: 700 });
    await expectTidyLayout(page);
  });

  await syncShopping(page);
  await expect(page.locator(`li[data-key="${milk}|packung"]`)).toContainText(online);
  await dropFood(page, milk);
  await dropFood(page, salt);
  expect(errors).toEqual([]);
});

test('the list made from the plan fills up a minimum and says „Mindestvorrat“ (V11)', async ({
  page,
}) => {
  test.skip(project() !== 'chrome', 'chrome only: one writer on the shared list');
  const name = `Knappbutter ${project()} r${String.fromCharCode(97 + test.info().repeatEachIndex)}`; // a letter: food names ignore digits
  await login(page);
  await dropFoodsNamed(page, name);
  const food = await ownFood(page, name, { keep: { min: 500, unit: 'g' } });
  await syncRecipes(page);
  await createShoppingList(page);
  await syncShopping(page);
  const line = page.locator(`li[data-key="${food}|mass"]`);
  await expect(line).toContainText(name);
  await expect(line).toContainText(de.shopping.keepLine);
  await dropFood(page, food);
});
