// Ratings in every browser: three stars for a person, still there after reloading; a favorite and a distance (M2).
// Every test creates its own recipe and person with the project name; the server is shared by all projects.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { createRecipe, login, syncRecipes, watchErrors } from './helpers.ts';

test('three stars, a favorite and a distance stay after reloading', async ({ page }) => {
  const project = test.info().project.name;
  const title = `Wertungssuppe-${project}`;
  const name = `Wertungskind-${project}`;
  await login(page);
  const id = await createRecipe(page, { title });
  const created = await page.request.post('/api/people', { data: { name } });
  expect(created.status()).toBe(201);
  await syncRecipes(page);
  const errors = watchErrors(page);
  await page.goto(`/rezepte/${id}`);

  const section = page.getByRole('region', { name: de.ratings.title });
  const row = section.getByRole('listitem').filter({ hasText: name });
  await expect(row).toBeVisible();
  const starLabel = (count: number): string => fill(de.ratings.starLabel, { count, name });
  await row.getByRole('button', { name: starLabel(3) }).click();
  await expect(page.getByRole('status').filter({ hasText: de.ratings.saved })).toBeVisible();
  await expect(row.getByRole('button', { name: starLabel(3) })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(row).toContainText(de.ratings.star3);

  await row.getByRole('button', { name: `${de.ratings.favorite}: ${name}` }).click();
  await row.getByLabel(de.ratings.minDays).fill('5');
  // Leaving the field saves (PUT) and then reads the ratings again (GET); a reload before that GET
  // ends aborts it, and WebKit logs the abort as a console error under load.
  let saved = false;
  const reread = page.waitForResponse((response) => {
    const method = response.request().method();
    if (method === 'PUT' && response.url().includes(`/api/recipes/${id}/ratings/`)) saved = true;
    return saved && method === 'GET' && response.url().endsWith(`/api/recipes/${id}/ratings`);
  });
  await row.getByLabel(de.ratings.minDays).blur();
  await reread;
  await expect(row.getByLabel(de.ratings.minDays)).toHaveValue('5');

  await page.reload();
  const again = page
    .getByRole('region', { name: de.ratings.title })
    .getByRole('listitem')
    .filter({ hasText: name });
  await expect(again.getByRole('button', { name: starLabel(3) })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    again.getByRole('button', { name: `${de.ratings.favorite}: ${name}` }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(again.getByLabel(de.ratings.minDays)).toHaveValue('5');

  // A tap on the star that is set removes it.
  await again.getByRole('button', { name: starLabel(3) }).click();
  await expect(again.getByRole('button', { name: starLabel(3) })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  expect(errors).toEqual([]);
});
