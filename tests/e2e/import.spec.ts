// Page "Rezept hinzufügen" against the test server without a usable AI: text, Smutje file twice, food correction remembered (ADR-031).
// Every test puts the project name into titles, keys and ingredient names; the server is shared by all projects. No test calls a real AI or page.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { login, watchErrors } from './helpers.ts';

const project = () => test.info().project.name;
const FIXTURE = readFileSync(new URL('fixtures/import-zwei-rezepte.json', import.meta.url), 'utf8');

/** The made-up file with the project name filled in; `change` edits the text before. */
function exchangeFile(change: (text: string) => string = (text) => text) {
  return {
    name: 'rezepte.json',
    mimeType: 'application/json',
    buffer: Buffer.from(change(FIXTURE.replaceAll('PROJECT', project()))),
  };
}

async function openImport(page: Page): Promise<void> {
  await page.goto('/rezepte');
  await page.getByRole('link', { name: de.import.open }).click();
  await expect(page.getByRole('heading', { name: de.import.title, level: 2 })).toBeVisible();
  await expect(page).toHaveURL(/\/rezepte\/hinzufuegen$/);
}

async function previewFile(page: Page, file: ReturnType<typeof exchangeFile>): Promise<void> {
  await page.getByRole('tab', { name: de.import.tabs.file }).click();
  await page.getByLabel(de.import.fileLabel).setInputFiles(file);
  await page.getByRole('button', { name: de.import.submit }).click();
}

/** The row of one ingredient in the visible list of foods. */
const foodRow = (page: Page, name: string | RegExp) =>
  page
    .getByRole('region', { name: de.import.foods })
    .getByRole('listitem')
    .filter({ hasText: name });

const counts = (n: { new: number; same: number; changed: number }) => fill(de.import.counts, n);

test('text without AI is kept as a note and saved for review', async ({ page }) => {
  await login(page);
  const errors = watchErrors(page);
  await openImport(page);
  const title = `Testeintopf ${project()}`;
  await page.getByRole('tab', { name: de.import.tabs.text }).click();
  await page.getByLabel(de.import.textLabel).fill(`${title}\n200 g Linsen\nAlles kochen.`);
  await page.getByRole('button', { name: de.import.submit }).click();

  await expect(page.getByText(de.import.aiFailedSaved)).toBeVisible();
  await expect(page.getByRole('heading', { name: title, level: 3 })).toBeVisible();
  await page.getByRole('button', { name: fill(de.import.save, { count: 1 }) }).click();

  await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
  await expect(page.getByRole('complementary', { name: de.review.title })).toContainText(
    de.review.codes['ai-failed'],
  );
  await expect(page.getByRole('status').filter({ hasText: de.undo.undo })).toContainText(
    fill(de.import.saved, { count: 1 }),
  );
  expect(errors).toEqual([]);
});

test('a Smutje file: list, again unchanged, then changed with a remembered food', async ({
  page,
}) => {
  await login(page);
  const errors = watchErrors(page);
  const herb = `Testkraut ${project()}`;
  const stew = `Linsentopf ${project()}`;

  await openImport(page);
  await previewFile(page, exchangeFile());
  await expect(page.getByText(counts({ new: 2, same: 0, changed: 0 }))).toBeVisible();
  await page.locator('summary').filter({ hasText: stew }).click();
  const herbRow = foodRow(page, herb);
  await expect(herbRow).toContainText(de.import.via.none);
  await expect(foodRow(page, /^Linsen/)).toContainText(de.import.via.rule);
  await page.getByRole('button', { name: `${de.import.foodChange}: ${herb}` }).click();
  // A name no other test creates: the server is shared between the projects.
  const unknown = `Zaubermehl${project().replace(/[^a-z]/g, '')}`;
  await page.getByLabel(`${de.import.foodChange}: ${herb}`).fill(unknown);
  await page.getByRole('option', { name: fill(de.foods.createNamed, { name: unknown }) }).click();
  await expect(herbRow.getByRole('form', { name: de.foods.new })).toBeVisible();
  await expect(herbRow.getByLabel(de.foods.name)).toHaveValue(unknown);
  await herbRow.getByRole('button', { name: de.foods.cancel }).click();
  await page.getByRole('button', { name: `${de.import.foodChange}: ${herb}` }).click();
  await page.getByLabel(`${de.import.foodChange}: ${herb}`).fill('Petersilie');
  await page.getByRole('option', { name: 'Petersilie', exact: true }).click();
  await expect(herbRow).toContainText('Petersilie');
  await page.getByRole('button', { name: fill(de.import.save, { count: 2 }) }).click();
  await expect(page).toHaveURL(/\/rezepte\/zu-pruefen$/);
  await expect(page.getByRole('link', { name: new RegExp(stew) })).toBeVisible();

  await openImport(page);
  await previewFile(page, exchangeFile());
  await expect(page.getByText(counts({ new: 0, same: 2, changed: 0 }))).toBeVisible();
  await expect(
    page.getByRole('button', { name: fill(de.import.save, { count: 0 }) }),
  ).toBeDisabled();

  await previewFile(
    page,
    exchangeFile((text) => text.replace('"amount": 200', '"amount": 250')),
  );
  await expect(page.getByText(counts({ new: 0, same: 1, changed: 1 }))).toBeVisible();
  await page.locator('summary').filter({ hasText: stew }).click();
  await expect(page.getByRole('region', { name: de.import.diff })).toContainText('250 g Linsen');
  await expect(foodRow(page, herb)).toContainText(de.import.via.learned);
  const save = page.getByRole('button', { name: /^Speichern/ });
  await expect(save).toHaveText(fill(de.import.save, { count: 0 }));
  await page.getByRole('radiogroup', { name: stew }).getByLabel(de.import.replace).check();
  await expect(save).toHaveText(fill(de.import.save, { count: 1 }));
  expect(errors).toEqual([]);
});

test('a new food from the preview and "Nie zuordnen", without AI', async ({ page }) => {
  const suffix = project().replace(/[^a-z]/g, '');
  const flour = `buchweizenmehl${suffix}`;
  const water = `quellwasser${suffix}`;
  const title = `Grütze ${project()}`;
  // Text without AI is kept as a note; a Smutje file brings the ingredients.
  const recipe = {
    title,
    basis: { kind: 'person' },
    ingredients: [
      { amount: 200, unit: 'g', name: flour },
      { amount: 500, unit: 'ml', name: water },
    ],
    steps: ['Alles kochen.'],
    tags: [],
    source: { kind: 'editor', key: `e2e-import:${project()}:gruetze` },
    reviewNotes: [],
  };
  const file = {
    name: 'gruetze.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ format: 'smutje.recipes', version: 1, recipes: [recipe] }),
    ),
  };
  await login(page);
  const errors = watchErrors(page);
  await openImport(page);
  await previewFile(page, file);

  const flourRow = foodRow(page, flour);
  await flourRow.getByRole('button', { name: `${de.foods.new}: ${flour}` }).click();
  const form = flourRow.getByRole('form', { name: de.foods.new });
  const name = `B${flour.slice(1)}`;
  await expect(form.getByLabel(de.foods.name)).toHaveValue(name);
  // Without AI there is nothing to suggest.
  await expect(form.getByRole('button', { name: de.foods.suggest })).toHaveCount(0);
  await form.getByRole('button', { name: de.foods.create }).click();
  await expect(form).toHaveCount(0);
  await expect(flourRow.locator('.food')).toHaveText(name);
  await expect(page.getByRole('status').filter({ hasText: de.undo.undo })).toContainText(
    fill(de.foods.created, { name }),
  );

  const waterRow = foodRow(page, water);
  await waterRow.getByRole('button', { name: `${de.import.foodIgnore}: ${water}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.import.foodIgnore }).click();
  await expect(waterRow.locator('.via')).toHaveText(de.import.ignored);

  await page.getByRole('button', { name: fill(de.import.save, { count: 1 }) }).click();
  await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();

  await page.goto('/lebensmittel');
  await page.getByLabel(de.foods.search).fill(flour);
  await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveCount(1);
  const ignoredList = page.getByRole('region', { name: de.foods.ignoredTitle });
  await expect(ignoredList.getByText(water, { exact: true })).toBeVisible();
  // Leave the shared list as it was.
  await ignoredList.getByRole('button', { name: `${water}: ${de.foods.ignoredRemove}` }).click();
  await expect(ignoredList.getByText(water, { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
