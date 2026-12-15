// Recipes in every browser: create, scale, review, edit, delete with undo, search, „In den Plan“ (ARCHITECTURE.md §8, ADR-010, U3).
// Every test creates its own recipes with the project name in the title; the server is shared by all projects.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createPantryItem,
  createPlanEntry,
  createRecipe,
  dayInBrowser,
  discardChanges,
  isZentrale,
  leaveDialog,
  login,
  mainMenu,
  syncPantry,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';
import { dayLabel } from '../../src/ui/plan-form.ts';

const project = () => test.info().project.name;

async function openNewRecipe(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.recipes })
    .click();
  await page.getByRole('link', { name: de.recipes.new }).click();
  await expect(page.getByRole('heading', { name: de.editor.titleNew })).toBeVisible();
}

test('create a recipe with a group', async ({ page }) => {
  await login(page);
  // After login: without a session the browser logs the expected 401 of /api/me (see smoke.spec.ts).
  const errors = watchErrors(page);
  await openNewRecipe(page);
  await page.locator('input[name="title"]').fill(`Testsuppe ${project()}`);
  await page
    .locator('textarea[name="ingredients"]')
    .fill('200 g Linsen\nFür die Einlage:\n2 Möhren, gewürfelt');
  await expect(page.getByRole('heading', { name: de.editor.preview })).toBeVisible();
  await page.getByRole('button', { name: de.editor.save }).click();

  await expect(
    page.getByRole('heading', { level: 2, name: `Testsuppe ${project()}`, exact: true }),
  ).toBeVisible();
  await expect(page.getByText('200 g Linsen', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Für die Einlage' })).toBeVisible();
  await expect(page.getByText('2 Möhren, gewürfelt', { exact: true })).toBeVisible();
  // X9: the sync line keeps an empty status line on the page; only lines with text count.
  await expect(page.getByRole('status').filter({ hasText: /\S/ })).toContainText(de.undo.saved);
  // M9: the tick „Gewürze sind Grundausstattung“ is on by default; untick, save, reopen → off.
  await page.getByRole('link', { name: de.recipes.edit }).click();
  const spices = page.getByRole('checkbox', { name: de.editor.spicesBasic });
  await expect(spices).toBeChecked();
  await spices.uncheck();
  await page.getByRole('button', { name: de.editor.save }).click();
  await page.getByRole('link', { name: de.recipes.edit }).click();
  await expect(page.getByRole('checkbox', { name: de.editor.spicesBasic })).not.toBeChecked();
  expect(errors).toEqual([]);
});

test('amounts entered for 4 persons are shown for the household and scaled', async ({ page }) => {
  await login(page);
  await openNewRecipe(page);
  await page.locator('input[name="title"]').fill(`Linsentopf ${project()}`);
  await page.locator('input[name="persons"]').fill('4');
  await page.locator('textarea[name="ingredients"]').fill('200 g Linsen');
  await page.getByRole('button', { name: de.editor.save }).click();

  await expect(page.getByText(fill(de.recipes.forPersons, { count: 2 }))).toBeVisible();
  await expect(page.getByText('100 g Linsen', { exact: true })).toBeVisible();
  await expect(page.getByText(fill(de.recipes.original, { count: 4 }))).toBeVisible();
  await expect(page.getByText(de.recipes.scalingHint)).toHaveCount(0);
  const more = page.getByRole('button', { name: de.recipes.more });
  for (let i = 0; i < 4; i += 1) await more.click();
  await expect(page.getByText(fill(de.recipes.forPersons, { count: 6 }))).toBeVisible();
  await expect(page.getByText('290 g Linsen', { exact: true })).toBeVisible();
  await expect(page.getByText(de.recipes.scalingHint)).toBeVisible();
});

test('„Je Portion“ stays the same when the number of persons changes (X8)', async ({ page }) => {
  await login(page);
  await openNewRecipe(page);
  await page.locator('input[name="title"]').fill(`Nudeln ${project()}`);
  await page.locator('input[name="persons"]').fill('4');
  await page
    .locator('textarea[name="ingredients"]')
    .fill('500 g Spaghetti\n2 Zwiebeln\n200 ml Sahne');
  await page.getByRole('button', { name: de.editor.save }).click();

  const line = page.locator('p.nutrition');
  await expect(line).toContainText('Je Portion');
  const read = async () => (await line.textContent()) ?? '';
  const start = await read();
  const more = page.getByRole('button', { name: de.recipes.more });
  const fewer = page.getByRole('button', { name: de.recipes.fewer });
  await more.click();
  await more.click();
  await expect(
    page.getByText(fill(de.recipes.forPersons, { count: 4 }), { exact: true }),
  ).toBeVisible();
  expect(await read()).toBe(start);
  await fewer.click();
  await fewer.click();
  await expect(
    page.getByText(fill(de.recipes.forPersons, { count: 2 }), { exact: true }),
  ).toBeVisible();
  expect(await read()).toBe(start);
});

test('a recipe in review shows its note and can be approved', async ({ page }) => {
  await login(page);
  const title = `Prüfrezept ${project()}`;
  const id = await createRecipe(
    page,
    { title, reviewNotes: [{ path: 'title', code: 'uncertain', text: 'Titel geraten' }] },
    'review',
  );
  await syncRecipes(page);
  await page.goto(`/rezepte/${id}`);
  const box = page.getByRole('complementary', { name: de.review.title });
  await expect(box).toContainText(de.review.codes.uncertain);
  await expect(box).toContainText('Titel geraten');
  await expect(box).toContainText(fill(de.review.field, { field: 'title' }));
  await box.getByRole('button', { name: de.review.approve }).click();
  await expect(box).toHaveCount(0);

  await page
    .getByRole('navigation', { name: de.nav.label })
    .getByRole('link', { name: de.nav.recipes })
    .click();
  await page.getByLabel(de.recipes.search).fill(title);
  const entry = page.getByRole('link', { name: new RegExp(title) });
  await expect(entry).toBeVisible();
  await expect(entry).not.toContainText(de.review.title);
});

test('change the title', async ({ page }) => {
  await login(page);
  const id = await createRecipe(page, { title: `Alter Titel ${project()}` });
  await syncRecipes(page);
  await page.goto(`/rezepte/${id}`);
  await page.getByRole('link', { name: de.recipes.edit }).click();
  const title = page.locator('input[name="title"]');
  await expect(title).toHaveValue(`Alter Titel ${project()}`);
  await title.fill(`Neuer Titel ${project()}`);
  await page.getByRole('button', { name: de.editor.save }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: `Neuer Titel ${project()}`, exact: true }),
  ).toBeVisible();
});

test('unsaved changes ask before leaving over the menu, back and reload (Q4)', async ({ page }) => {
  await login(page);
  const old = `Bleibtitel ${project()}`;
  const id = await createRecipe(page, { title: old });
  await syncRecipes(page);
  await page.goto(`/rezepte/${id}`);
  // On the phone the menu hides while typing; there „Abbrechen“ is the own link that leaves.
  const away = isZentrale(page)
    ? { link: mainMenu(page).getByRole('link', { name: de.nav.plan }), url: /\/plan$/ }
    : {
        link: page.getByRole('link', { name: de.editor.cancel }),
        url: new RegExp(`/rezepte/${id}$`),
      };

  // Without a change the editor lets go at once.
  await page.getByRole('link', { name: de.recipes.edit }).click();
  const title = page.locator('input[name="title"]');
  await expect(title).toHaveValue(old);
  await away.link.click();
  await expect(page).toHaveURL(away.url);
  await expect(leaveDialog(page)).toBeHidden();

  // With a change: the menu asks; „Weiter bearbeiten“ keeps everything. Into the editor over
  // the link, so that back stays inside the app (popstate, not a new page).
  await page.goto(`/rezepte/${id}`);
  await page.getByRole('link', { name: de.recipes.edit }).click();
  await expect(title).toHaveValue(old);
  await title.fill(`Getippt ${project()}`);
  await away.link.click();
  const dialog = leaveDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: de.leave.keep }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/rezepte/${id}/bearbeiten$`));
  await expect(title).toHaveValue(`Getippt ${project()}`);

  // Back in the browser asks too and keeps the address.
  await page.goBack();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: de.leave.keep }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/rezepte/${id}/bearbeiten$`));
  await expect(title).toHaveValue(`Getippt ${project()}`);

  // „Verwerfen“ leaves.
  await away.link.click();
  await discardChanges(page);
  await expect(page).toHaveURL(away.url);

  // Reload with a change: the browser asks with its own question (`beforeunload`). Playwright
  // does not keep the page on `dismiss()` here, so the test accepts and finds the saved title.
  await page.goto(`/rezepte/${id}`);
  await page.getByRole('link', { name: de.recipes.edit }).click();
  await expect(title).toHaveValue(old);
  await title.fill(`Getippt ${project()}`);
  let asked = '';
  page.once('dialog', (question) => {
    asked = question.type();
    void question.accept();
  });
  await page.reload();
  expect(asked).toBe('beforeunload');
  await expect(title).toHaveValue(old);
});

test('delete and undo', async ({ page }) => {
  await login(page);
  const title = `Löschprobe ${project()}`;
  const id = await createRecipe(page, { title });
  await syncRecipes(page);
  await page.goto(`/rezepte/${id}`);
  await page.getByRole('button', { name: de.recipes.delete }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(fill(de.recipes.deleteConfirm, { title }));
  await dialog.getByRole('button', { name: de.recipes.deleteYes }).click();

  await expect(page.getByRole('heading', { name: de.recipes.title })).toBeVisible();
  await page.getByLabel(de.recipes.search).fill(title);
  await expect(page.getByText(fill(de.recipes.noMatch, { query: title }))).toBeVisible();
  // X9: the sync line keeps an empty status line on the page; only lines with text count.
  const status = page.getByRole('status').filter({ hasText: /\S/ });
  await expect(status).toContainText(de.undo.deleted);
  await status.getByRole('button', { name: de.undo.undo }).click();
  await expect(status).toContainText(de.undo.undone);
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  await expect(status.getByRole('button', { name: de.undo.redo })).toBeVisible();
});

test('the search finds exactly this recipe', async ({ page }) => {
  await login(page);
  // The project name alone also matches recipes of other tests (and "chrome" those of "phone-chrome").
  const tag = `nur-${project()}`;
  await createRecipe(page, { title: `Suchprobe ${project()}`, tags: [tag] });
  await createRecipe(page, { title: `Anderes ${project()}`, tags: ['anders'] });
  await syncRecipes(page);
  await page.getByLabel(de.recipes.search).fill(tag.toUpperCase());
  const list = page.getByRole('main').getByRole('list');
  await expect(list.getByRole('link')).toHaveCount(1);
  await expect(list.getByRole('link')).toContainText(`Suchprobe ${project()}`);
});

test('the search finds several ingredients and keeps „Ungefähr“ after reloading (U7)', async ({
  page,
}) => {
  await login(page);
  // One word without hyphens: fuzzy words would otherwise find "chrome" in "phone-chrome".
  // The repeat index keeps runs with --repeat-each apart in the exact search.
  const tag = `u7${project().replace(/[^a-z0-9]/g, '')}r${String(test.info().repeatEachIndex)}`;
  const ingredient = (name: string, foodId: string) => ({
    amount: 1,
    unit: 'stueck',
    name,
    foodId,
  });
  await createRecipe(page, {
    title: `Eintopf ${tag}`,
    tags: [tag],
    ingredients: [ingredient('Porree', 'lauch'), ingredient('Kartoffeln', 'kartoffel')],
  });
  await createRecipe(page, {
    title: `Bratkartoffeln ${tag}`,
    tags: [tag],
    ingredients: [ingredient('Kartoffeln', 'kartoffel')],
  });
  await syncRecipes(page);
  const search = page.getByLabel(de.recipes.search);
  const list = page.getByRole('main').getByRole('list');
  await search.fill(`Lauch, Kartoffel, ${tag}`);
  await expect(list.getByRole('link')).toHaveCount(1);
  await expect(list.getByRole('link')).toContainText(`Eintopf ${tag}`);

  await search.fill(`Kartofel, ${tag}`);
  await expect(
    page.getByText(fill(de.recipes.noMatch, { query: `Kartofel, ${tag}` })),
  ).toBeVisible();
  const fuzzy = page.getByRole('checkbox', { name: de.recipes.fuzzy });
  await expect(fuzzy).not.toBeChecked();
  await fuzzy.check();
  // Fuzzy also finds tags one letter away (other repeats), so look for the own two recipes.
  // They show only after the choice is stored, so the reload below cannot lose it.
  await expect(list.getByText(`Eintopf ${tag}`, { exact: true })).toBeVisible();
  await expect(list.getByText(`Bratkartoffeln ${tag}`, { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('checkbox', { name: de.recipes.fuzzy })).toBeChecked();
});

test('season badge in the list and the view, approved badge after approving', async ({ page }) => {
  // Asparagus is in season in May; the clock of the browser stands on 10 May 2026 (step C1).
  await page.clock.setFixedTime(new Date(2026, 4, 10, 12, 0, 0));
  await login(page);
  const title = `Saisonprobe ${project()}`;
  await createRecipe(
    page,
    { title, ingredients: [{ amount: 200, unit: 'g', name: 'Spargel', foodId: 'spargel' }] },
    'review',
  );
  await syncRecipes(page);
  const entry = page.getByRole('link', { name: new RegExp(title) });
  await expect(entry).toContainText(de.season.badge);
  await entry.click();
  await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
  await expect(page.getByText(fill(de.season.badgeWith, { names: 'Spargel' }))).toBeVisible();
  const article = page.getByRole('article');
  await expect(article.getByText(de.review.approvedBadge, { exact: true })).toHaveCount(0);
  await page
    .getByRole('complementary', { name: de.review.title })
    .getByRole('button', { name: de.review.approve })
    .click();
  await expect(article.getByText(de.review.approvedBadge, { exact: true })).toHaveCount(1);
});

test('changing only the title keeps the food of an ingredient (F4)', async ({ page }) => {
  await login(page);
  const ingredient = `Haselnussöl ${project()}`;
  const id = await createRecipe(page, {
    title: `Mit Zuordnung ${project()}`,
    ingredients: [{ amount: 1, unit: 'el', name: ingredient, foodId: 'walnuss' }],
  });
  await syncRecipes(page);
  await page.goto(`/rezepte/${id}/bearbeiten`);
  const foods = page.getByRole('region', { name: de.editor.foods });
  await expect(foods.getByRole('listitem').filter({ hasText: ingredient })).toContainText(
    'Walnuss',
  );
  await page.locator('input[name="title"]').fill(`Nur der Titel ${project()}`);
  await page.getByRole('button', { name: de.editor.save }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: `Nur der Titel ${project()}`, exact: true }),
  ).toBeVisible();

  const response = await page.request.get(`/api/recipes/${id}`);
  const body = (await response.json()) as { recipe: { ingredients: { foodId?: string }[] } };
  expect(body.recipe.ingredients[0]?.foodId).toBe('walnuss');
});

test('„In den Plan“ for tomorrow evening puts the recipe into the plan', async ({ page }) => {
  const title = `Planbraten ${project()}`;
  await login(page);
  const id = await createRecipe(page, { title });
  await syncRecipes(page);
  const errors = watchErrors(page);
  const tomorrow = await dayInBrowser(page, 1);
  await page.goto(`/rezepte/${id}`);
  await page.getByRole('button', { name: de.plan.addToPlan }).click();
  const dialog = page.getByRole('dialog', { name: de.plan.addToPlan });
  await expect(dialog.getByText(title)).toBeVisible();
  await expect(dialog.getByLabel(de.plan.field.recipe)).toHaveCount(0);
  await dialog.getByLabel(de.plan.field.day, { exact: true }).fill(tomorrow);
  await dialog.getByLabel(de.plan.field.meal).selectOption({ label: 'Abend' });
  await dialog.getByRole('button', { name: de.plan.save }).click();
  const note = page
    .getByRole('status')
    .filter({ hasText: fill(de.plan.added, { tag: dayLabel(tomorrow), mahlzeit: 'Abend' }) });
  await expect(note).toBeVisible();
  await note.getByRole('link', { name: de.plan.toPlan }).click();
  await expect(page).toHaveURL(new RegExp(`/plan\\?tag=${tomorrow}$`));
  await expect(
    page
      .locator(`[data-day="${tomorrow}"] [data-meal="abend"]`)
      .getByRole('listitem')
      .filter({ hasText: title }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('the list filters by plan and the recipe shows its plan info (U5)', async ({ page }) => {
  const planned = `Planfilter geplant ${project()}`;
  const other = `Planfilter frei ${project()}`;
  await login(page);
  const plannedId = await createRecipe(page, { title: planned });
  await createRecipe(page, { title: other });
  const tomorrow = await dayInBrowser(page, 1);
  await createPlanEntry(page, { date: tomorrow, mealId: 'abend', recipeId: plannedId, persons: 2 });
  await syncRecipes(page);
  await syncPlan(page);
  await page.goto('/rezepte');
  await page.getByLabel(de.recipes.search).fill(`Planfilter`);
  const list = page.getByRole('main');
  await expect(list.getByRole('link', { name: other })).toBeVisible();

  await page.getByRole('button', { name: de.recipes.filters.inPlan }).click();
  await expect(list.getByRole('link', { name: planned })).toBeVisible();
  await expect(list.getByRole('link', { name: other })).toHaveCount(0);
  await page.getByRole('button', { name: de.recipes.filters.notPlanned }).click();
  await expect(list.getByRole('link', { name: other })).toBeVisible();
  await expect(list.getByRole('link', { name: planned })).toHaveCount(0);

  await page.reload();
  await page.getByLabel(de.recipes.search).fill('Planfilter');
  const letters = page.getByRole('main').locator('h3.letter');
  await expect(letters.first()).toBeVisible();
  await page.getByLabel(de.recipes.sort.label).selectOption('longAgo');
  // The letters go only after the choice is stored, so the reload below cannot lose it.
  await expect(letters).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel(de.recipes.sort.label)).toHaveValue('longAgo');

  await page.goto(`/rezepte/${plannedId}`);
  const info = page.locator('.plan-info');
  await expect(info).toContainText(de.recipes.planInfo.inPlan);
  await expect(info.getByRole('link')).toHaveAttribute('href', `/plan?tag=${tomorrow}`);
});

test('the filter „Lieblinge“ shows the recipe with the name of the person (U6)', async ({
  page,
}) => {
  const loved = `Lieblingsfilter geliebt ${project()}`;
  const other = `Lieblingsfilter frei ${project()}`;
  const name = `Lieblingskind-${project()}`;
  await login(page);
  const lovedId = await createRecipe(page, { title: loved });
  await createRecipe(page, { title: other });
  const created = await page.request.post('/api/people', { data: { name } });
  expect(created.status()).toBe(201);
  await syncRecipes(page);
  const errors = watchErrors(page);

  await page.goto(`/rezepte/${lovedId}`);
  const row = page
    .getByRole('region', { name: de.ratings.title })
    .getByRole('listitem')
    .filter({ hasText: name });
  await row.getByRole('button', { name: `${de.ratings.favorite}: ${name}` }).click();
  await expect(
    row.getByRole('button', { name: `${de.ratings.favorite}: ${name}` }),
  ).toHaveAttribute('aria-pressed', 'true');

  // The favorites come with the pull of the recipes (U6).
  await syncRecipes(page);
  await page.getByLabel(de.recipes.search).fill('Lieblingsfilter');
  const list = page.getByRole('main');
  await expect(list.getByRole('link', { name: other })).toBeVisible();
  await page.getByRole('button', { name: de.recipes.filters.favorites }).click();
  const link = list.getByRole('link', { name: loved });
  await expect(link).toBeVisible();
  await expect(link).toContainText(`♥ ${name}`);
  await expect(list.getByRole('link', { name: other })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the filter „Sofort bereit“ shows the recipe with a leftover in the pantry (U27)', async ({
  page,
}) => {
  const ready = `Bereitfilter fertig ${project()}`;
  const other = `Bereitfilter frei ${project()}`;
  await login(page);
  const readyId = await createRecipe(page, { title: ready });
  await createRecipe(page, { title: other });
  await createPantryItem(page, {
    name: `Vorgekocht: ${ready}`,
    locationId: 'kuehlschrank',
    leftover: { recipeId: readyId, portions: 2 },
    bestBefore: '2099-04-02',
  });
  await syncPantry(page);
  await syncRecipes(page);
  const errors = watchErrors(page);

  await page.getByLabel(de.recipes.search).fill('Bereitfilter');
  const list = page.getByRole('main');
  await expect(list.getByRole('link', { name: other })).toBeVisible();
  await page.getByRole('button', { name: de.recipes.filters.ready }).click();
  const link = list.getByRole('link', { name: ready });
  await expect(link).toBeVisible();
  await expect(link).toContainText('Bereit: 2 Portionen im Kühlschrank, bis 02.04.2099');
  await expect(list.getByRole('link', { name: other })).toHaveCount(0);
  expect(errors).toEqual([]);
});
