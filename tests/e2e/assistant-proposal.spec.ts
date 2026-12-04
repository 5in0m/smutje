// A plan proposal from outside: a key „KI-Assistent: lesen und vorschlagen“ sends one over MCP, the plan shows it waiting, the review names the key, applying plans it (ADR-037).
// All projects share one server: key and recipe carry the project name, each project plans its own day.
import { expect, test } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createRecipe,
  dayInBrowser,
  login,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const PROJECTS = ['chrome', 'firefox', 'safari', 'tablet', 'phone-safari', 'phone-chrome'];
const project = (): string => test.info().project.name;

test('a proposal from Claude waits, names its key, and is applied', async ({ page, request }) => {
  await login(page);
  const errors = watchErrors(page);
  const keyName = `Testschlüssel ${project()}`;
  const title = `Linsentopf ${project()}`;

  await page.goto('/einstellungen/schluessel');
  await page.getByLabel(de.keys.name, { exact: true }).fill(keyName);
  await page.getByLabel(de.keys.template).selectOption('assistant-propose');
  await page.getByRole('button', { name: de.keys.create }).click();
  const secret = await page.getByLabel(de.keys.created).inputValue();

  const recipeId = await createRecipe(page, { title });
  const offset = 1000 + 14 * Math.max(0, PROJECTS.indexOf(project()));
  const day = await dayInBrowser(page, offset);

  const sent = await request.post('/api/mcp', {
    headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json, text/event-stream' },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'propose_plan',
        arguments: {
          proposal: {
            format: 'smutje.plan-proposal',
            version: 1,
            comment: 'Etwas Warmes für den Abend.',
            changes: [{ op: 'add', date: day, mealId: 'abend', recipeId }],
          },
        },
      },
    },
  });
  expect(sent.status()).toBe(200);
  expect(await sent.json()).toMatchObject({
    result: { isError: false, structuredContent: { accepted: 1, dropped: [] } },
  });

  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${day}`);
  const dialog = page.getByRole('dialog', { name: de.proposal.title });
  const origin = dialog.getByText(fill(de.proposal.fromKey, { name: keyName }));
  // Only the newest proposal waits in the banner; another project's may be newer for a moment.
  await expect(async () => {
    await page.reload();
    await page.getByRole('button', { name: de.proposal.waiting }).click();
    await expect(dialog.getByRole('checkbox')).toHaveCount(1, { timeout: 2000 });
    if (!(await origin.isVisible())) {
      await page.keyboard.press('Escape');
      throw new Error('another proposal is newer');
    }
  }).toPass();
  await expect(
    dialog.getByText(fill(de.proposal.comment, { text: 'Etwas Warmes für den Abend.' })),
  ).toBeVisible();
  await expect(dialog.getByText(title)).toBeVisible();
  await dialog.getByRole('button', { name: fill(de.proposal.apply, { n: 1 }) }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(fill(de.proposal.applied, { n: 1 }))).toBeVisible();
  await expect(
    page.locator(`[data-day="${day}"] [data-meal="abend"]`).getByRole('listitem'),
  ).toContainText(title);
  expect(errors).toEqual([]);
});
