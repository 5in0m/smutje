// Week plan in every browser: recipe on Tuesday evening at 18:00, persons, move, delete with undo; Heute shows today's entry; per entry Rezept · Einstellungen · Jetzt kochen with long press (ARCHITECTURE.md §8, ADR-017, M1, U3).
// Every test creates its own entries with the project name; the server is shared by all projects.
import { expect, test, type Page } from '@playwright/test';
import { addDays, weekDays } from '../../src/domain/model/week.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { dayLabel } from '../../src/ui/plan-form.ts';
import {
  confirmDelete,
  createPlanEntry,
  createRecipe,
  dayInBrowser,
  entrySettings,
  leaveDialog,
  login,
  meatRecipe,
  ownWeek,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const project = () => test.info().project.name;

/** A week far ahead, so that the entries of other tests do not crowd it. */
const WEEK = weekDays('2030-01-16', 1);
const TUESDAY = WEEK[1] ?? '';
const WEDNESDAY = WEEK[2] ?? '';
const THURSDAY = WEEK[3] ?? '';

const cell = (page: Page, date: string, mealId: string) =>
  page.locator(`[data-day="${date}"] [data-meal="${mealId}"]`);

const dialog = (page: Page) => page.getByRole('dialog');

/** The entry in a cell whose title contains `title`. */
const entryIn = (page: Page, date: string, mealId: string, title: string) =>
  cell(page, date, mealId).getByRole('listitem').filter({ hasText: title });

test('plan a recipe on Tuesday evening, change persons, move, delete and undo', async ({
  page,
}) => {
  const title = `Testeintopf mit Linsen, Speck und Graupen-${project()}`;
  await login(page);
  await createRecipe(page, { title });
  await syncRecipes(page);
  const errors = watchErrors(page);
  await page.goto('/');
  // „Heute“ leads to the plan in both faces; the menu has it only in the Zentrale (ADR-044).
  await page.getByRole('main').getByRole('link', { name: de.today.planAll }).click();
  await expect(page.getByRole('heading', { name: de.plan.title, level: 2 })).toBeVisible();
  await page.getByRole('link', { name: de.plan.nextWeek }).click();
  await page.goto(`/plan?tag=${TUESDAY}`);
  await expect(page.getByRole('heading', { name: dayLabel(TUESDAY) })).toBeVisible();

  await page
    .getByRole('button', { name: fill(de.plan.addIn, { day: dayLabel(TUESDAY), meal: 'Abend' }) })
    .click();
  await dialog(page).getByLabel(de.plan.field.recipe).fill(title);
  await expect(dialog(page).getByLabel(de.plan.field.persons)).toHaveValue('2');
  // Time and minutes come from the window of „Abend“ (M1).
  await expect(dialog(page).getByLabel(de.plan.field.time)).toHaveValue('18:00');
  await expect(dialog(page).getByLabel(de.plan.field.minutes)).toHaveValue('60');
  await expect(dialog(page).getByRole('group', { name: de.plan.field.people })).toBeVisible();
  await dialog(page).getByRole('button', { name: de.plan.save }).click();
  await expect(page.getByRole('status').filter({ hasText: de.undo.saved })).toBeVisible();
  const planned = entryIn(page, TUESDAY, 'abend', title);
  await expect(planned).toContainText(fill(de.plan.personsMany, { n: 2 }));
  await expect(planned).toContainText('18:00');
  // From 48rem the days are columns: a long title wraps inside its column.
  if ((page.viewportSize()?.width ?? 0) >= 768) {
    await expect
      .poll(async () => {
        const entry = await planned.boundingBox();
        const column = await cell(page, TUESDAY, 'abend').boundingBox();
        return (
          entry !== null && column !== null && entry.x + entry.width <= column.x + column.width + 1
        );
      })
      .toBe(true);
  }

  await entrySettings(planned, title).click();
  await dialog(page).getByLabel(de.plan.field.persons).fill('4');
  await dialog(page).getByRole('button', { name: de.plan.save }).click();
  await expect(planned).toContainText(fill(de.plan.personsMany, { n: 4 }));

  await entrySettings(planned, title).click();
  await dialog(page).getByLabel(de.plan.field.day, { exact: true }).fill(WEDNESDAY);
  await dialog(page).getByLabel(de.plan.field.meal).selectOption({ label: 'Mittag' });
  await dialog(page).getByRole('button', { name: de.plan.save }).click();
  const moved = entryIn(page, WEDNESDAY, 'mittag', title);
  await expect(moved).toBeVisible();
  await expect(planned).toHaveCount(0);

  await entrySettings(moved, title).click();
  await dialog(page).getByRole('button', { name: de.plan.delete }).click();
  await confirmDelete(page, de.plan.delete);
  await expect(page.getByRole('status').filter({ hasText: de.plan.deleted })).toBeVisible();
  await expect(moved).toHaveCount(0);
  await page.getByRole('status').getByRole('button', { name: de.undo.undo }).click();
  await expect(moved).toBeVisible();
  await expect(moved).toContainText(fill(de.plan.personsMany, { n: 4 }));

  // Zentrale on a wide screen: „Rezepte“ opens a list, a recipe dragged onto a meal opens the entry (U25).
  const dragOpen = page.getByRole('button', { name: de.plan.dragOpen });
  if ((await dragOpen.count()) > 0) {
    await dragOpen.click();
    await page.getByLabel(de.plan.dragSearch).fill(title);
    // Drag events are sent with one DataTransfer: a real mouse drag is not synthesised in Firefox and WebKit.
    const source = page.locator('li[draggable]').first();
    const target = cell(page, THURSDAY, 'abend');
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    await source.dispatchEvent('dragstart', { dataTransfer: transfer });
    await target.dispatchEvent('dragover', { dataTransfer: transfer });
    await target.dispatchEvent('drop', { dataTransfer: transfer });
    await expect(dialog(page)).toContainText(title);
    await expect(dialog(page).getByLabel(de.plan.field.day, { exact: true })).toHaveValue(THURSDAY);
    await dialog(page).getByRole('button', { name: de.plan.save }).click();
    await expect(entryIn(page, THURSDAY, 'abend', title)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('the week view starts today and the next week 7 days later (W2)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2031-03-05T12:00:00')); // a Wednesday
  await login(page);
  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: dayLabel('2031-03-05') })).toBeVisible();
  await expect(page.getByRole('heading', { name: dayLabel('2031-03-11') })).toBeVisible();
  await expect(page.getByRole('heading', { name: dayLabel('2031-03-04') })).toHaveCount(0);
  await expect(page.locator('[data-day]').first()).toHaveAttribute('data-day', '2031-03-05');
  await expect(page.locator('[data-day]').last()).toHaveAttribute('data-day', '2031-03-11');
  await page.getByRole('link', { name: de.plan.nextWeek }).click();
  await expect(page.locator('[data-day]').first()).toHaveAttribute('data-day', '2031-03-12');
  await expect(page.getByRole('heading', { name: dayLabel('2031-03-12') })).toBeVisible();
});

test('Heute shows what is planned for today', async ({ page }) => {
  const text = `Testpfannkuchen-${project()}`;
  await login(page);
  const today = await dayInBrowser(page, 0);
  await createPlanEntry(page, { date: today, mealId: 'abend', text, persons: 3 });
  await syncPlan(page);
  await expect(entryIn(page, today, 'abend', text)).toBeVisible();
  await page.getByRole('link', { name: de.plan.nextWeek }).click();
  await expect(page.getByRole('heading', { name: dayLabel(addDays(today, 7)) })).toBeVisible();
  await page
    .getByRole('navigation', { name: de.plan.title })
    .getByRole('link', { name: de.plan.thisWeek })
    .click();
  await expect(page.getByRole('heading', { name: dayLabel(today) })).toBeVisible();

  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.today })
    .click();
  // The entry may be „Als Nächstes“; the persons stand in both places (U16).
  const planned = page.getByRole('main');
  await expect(planned.getByText(text)).toBeVisible();
  await expect(planned).toContainText(fill(de.plan.personsMany, { n: 3 }));
});

test('an entry has Rezept, Einstellungen and Jetzt kochen of 44 px; a long press opens „Gekocht“', async ({
  page,
}) => {
  const title = `Knopfsuppe-${project()}`;
  const text = `Brotzeit-${project()}`;
  const THURSDAY = WEEK[3] ?? '';
  await login(page);
  const recipeId = await createRecipe(page, {
    title,
    ingredients: [{ amount: 100, unit: 'g', name: 'Mehl' }],
  });
  const entryId = await createPlanEntry(page, { date: THURSDAY, recipeId, persons: 3 });
  await createPlanEntry(page, { date: THURSDAY, mealId: 'mittag', text });
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${THURSDAY}`);
  const errors = watchErrors(page);

  const entry = entryIn(page, THURSDAY, 'abend', title);
  const action = (aktion: string) => fill(de.plan.actionFor, { aktion, titel: title });
  const recipe = entry.getByRole('link', { name: action(de.plan.recipe) });
  const settings = entry.getByRole('button', { name: action(de.plan.settingsShort) });
  const cook = entry.getByRole('button', { name: action(de.cook.now) });
  // The phone list and the grid of the Zentrale: every button at least 44 × 44 px.
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const target of [recipe, settings, cook]) {
      await expect
        .poll(async () => {
          const box = await target.boundingBox();
          return box === null ? 0 : Math.min(box.width, box.height);
        })
        .toBeGreaterThanOrEqual(44);
    }
  }
  const textEntry = entryIn(page, THURSDAY, 'mittag', text);
  await expect(textEntry.getByRole('button')).toHaveCount(1);
  await expect(
    textEntry.getByRole('button', {
      name: fill(de.plan.actionFor, { aktion: de.plan.settingsShort, titel: text }),
    }),
  ).toBeVisible();
  await expect(textEntry.getByRole('link')).toHaveCount(0);

  await recipe.click();
  await expect(page).toHaveURL(new RegExp(`/rezepte/${recipeId}\\?personen=3$`));
  await expect(page.getByText(fill(de.recipes.forPersons, { count: 3 }))).toBeVisible();
  await page.goBack();

  await settings.click();
  await expect(dialog(page).getByRole('heading', { name: de.plan.edit })).toBeVisible();
  // U18: the heading has focus, not the recipe field (no list, no keyboard yet).
  await expect(dialog(page).getByRole('heading', { name: de.plan.edit })).toBeFocused();
  await expect(dialog(page).getByLabel(de.plan.field.recipe)).not.toBeFocused();
  await dialog(page).getByLabel(de.plan.field.recipe).click();
  await expect(dialog(page).getByLabel(de.plan.field.recipe)).toBeFocused();
  await expect(dialog(page).getByRole('button', { name: de.plan.cooked })).toBeVisible();
  await dialog(page).getByRole('button', { name: de.plan.cancel }).click();
  await expect(dialog(page)).toHaveCount(0);

  // Held 700 ms: „Gekocht“ opens, nothing is booked yet.
  const cooked = page.getByRole('dialog', { name: de.cook.title });
  await cook.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(cooked).toBeVisible();
  await cooked.getByRole('button', { name: de.cook.cancel }).click();
  await expect(cooked).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/plan\\?tag=${THURSDAY}$`));

  // 200 ms is a tap: the cook page, no „Gekocht“.
  await cook.hover();
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect(page).toHaveURL(new RegExp(`/kochen/eintrag/${entryId}$`));
  await expect(cooked).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the week balance counts two meat dishes and stays without network (M8)', async ({
  page,
  context,
}) => {
  const title = `Gulasch-${project()}`;
  const week = ownWeek('2031-03-03', project());
  const tuesday = week[1] ?? '';
  await login(page);
  const recipeId = await meatRecipe(page, title);
  await createPlanEntry(page, { date: tuesday, recipeId });
  await createPlanEntry(page, { date: week[2], recipeId });
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${tuesday}`);
  const errors = watchErrors(page);

  const balance = page.locator('main .week-balance');
  await expect(balance).toHaveText(
    fill(de.plan.balance, {
      meat: 2,
      meatMax: 2,
      fish: 0,
      fishRange: '1–2',
      legumes: 0,
      legumesMin: 1,
    }),
  );
  // Fish and legumes are short; meat is at the limit, not over it.
  await expect(balance.locator('strong')).toHaveText(['0', '0']);
  // The nutrients per person and day stand below with the hint (M14).
  await expect(page.locator('main .week-nutrition').first()).toContainText('Je Person und Tag: ');
  await expect(page.locator('main .week-nutrition-hint')).toHaveText(de.plan.nutritionHint);
  // The people of the household are read in the background; the connection drops only after.
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  await page.getByRole('link', { name: de.plan.nextWeek }).click();
  await expect(balance).toContainText('Fleisch 0 von höchstens 2');
  await page.getByRole('link', { name: de.plan.prevWeek }).click();
  await expect(balance).toContainText('Fleisch 2 von höchstens 2');
  await context.setOffline(false);

  // At 320 px the line wraps and stays inside the page.
  await page.setViewportSize({ width: 320, height: 568 });
  await expect
    .poll(() =>
      balance.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
        return box.right <= document.documentElement.clientWidth && box.height > 1.5 * lineHeight;
      }),
    )
    .toBe(true);
  expect(errors).toEqual([]);
});

// A service worker would answer in WebKit before `page.route` sees the request.
test.describe('dialog (Q8)', () => {
  test.use({ serviceWorkers: 'block' });

  test('Esc and „Abbrechen“ ask when something was typed; a conflict and a refusal keep the dialog (Q8)', async ({
    page,
  }) => {
    const title = `Q8-Eintrag-${project()}`;
    let refuse: 'conflict' | 'invalid' | undefined;
    // Registered before the first page load (WebKit ignores a later route).
    await page.route('**/api/plan/*', (route) => {
      if (route.request().method() !== 'PUT' || refuse === undefined) return route.continue();
      return refuse === 'conflict'
        ? route.fulfill({ status: 409, json: { error: 'conflict', actualVersion: 3 } })
        : route.fulfill({
            status: 422,
            json: {
              error: 'invalid',
              findings: [{ level: 'error', path: 'minutes', code: 'too_small' }],
            },
          });
    });
    await login(page);
    await createPlanEntry(page, { date: THURSDAY, mealId: 'mittag', text: title });
    await syncPlan(page, `/plan?tag=${THURSDAY}`);
    const open = async () => {
      await entrySettings(entryIn(page, THURSDAY, 'mittag', title), title).click();
      await expect(dialog(page)).toBeVisible();
    };

    // Without a change nothing asks.
    await open();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(leaveDialog(page)).toBeHidden();

    // Esc with a change asks; „Weiter bearbeiten“ keeps the dialog and the value.
    await open();
    await dialog(page).getByLabel(de.plan.field.persons).fill('5');
    await page.keyboard.press('Escape');
    await expect(leaveDialog(page)).toBeVisible();
    await leaveDialog(page).getByRole('button', { name: de.leave.keep }).click();
    await expect(dialog(page).getByLabel(de.plan.field.persons)).toHaveValue('5');

    // A conflict keeps the dialog open with what was typed and offers „Neu laden“.
    refuse = 'conflict';
    await dialog(page).getByRole('button', { name: de.plan.save }).click();
    await expect(dialog(page).getByText(de.editor.conflictItem)).toBeVisible();
    await expect(dialog(page).getByLabel(de.plan.field.persons)).toHaveValue('5');

    // A refusal at one field shows the message there, not „Keine Verbindung“.
    refuse = 'invalid';
    await dialog(page).getByLabel(de.plan.field.minutes).fill('90');
    await dialog(page).getByRole('button', { name: de.plan.save }).click();
    const minutes = dialog(page).getByLabel(de.plan.field.minutes);
    await expect(minutes).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog(page)).toContainText(de.findings.too_small);
    await expect(dialog(page)).not.toContainText(de.errors.network);

    // „Abbrechen“ asks too; „Verwerfen“ closes without saving.
    await dialog(page).getByRole('button', { name: de.plan.cancel }).click();
    await expect(leaveDialog(page)).toBeVisible();
    await leaveDialog(page).getByRole('button', { name: de.leave.discard }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(entryIn(page, THURSDAY, 'mittag', title)).not.toContainText(
      fill(de.plan.personsMany, { n: 5 }),
    );
  });
});
