// „Frag Smutje“ in every browser: switch „Planen mit KI“ on the page „KI“, ask a question (the invented answer plan-wish-comment.json),
// then a wish (plan-wish-ok.json, one recipe unknown); the browser fakes only the AI's answer and its review, never a real AI;
// applying goes to the real server and the entry stands in the plan (M6, ADR-039, ADR-019).
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { aiPlanSchema, toPlanProposal, type AiPlan } from '../../src/domain/ai/plan-tasks.ts';
import type { PlanProposal } from '../../src/domain/model/plan-proposal.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  createRecipe,
  dayInBrowser,
  login,
  openSettings,
  settingsCard,
  syncPlan,
  syncRecipes,
  watchErrors,
} from './helpers.ts';

const PROJECTS = ['chrome', 'firefox', 'safari', 'tablet', 'phone-safari', 'phone-chrome'];
const project = () => test.info().project.name;
const FAKE_ID = '00000000-0000-4000-8000-00000000a5c0';

const answer = (name: string): AiPlan =>
  aiPlanSchema.parse(
    JSON.parse(
      readFileSync(new URL(`../../src/importers/ai/fixtures/${name}`, import.meta.url), 'utf8'),
    ),
  );

// Without the service worker every request of the page reaches `page.route`, also in WebKit.
test.use({ serviceWorkers: 'block' });

/** Answers „Frag Smutje“ with `fixture`, placed on `dates`; the review reads the proposal, applying goes to the real server. */
async function fakeAsk(
  page: Page,
  fixture: string,
  recipe: { id: string; title: string },
  dates: string[],
): Promise<void> {
  const raw = answer(fixture);
  const placed: AiPlan = {
    ...raw,
    entries: raw.entries.map((entry, index) => ({
      ...entry,
      date: dates[index] ?? entry.date,
      ...(index === 0 ? { recipeId: recipe.id } : {}),
    })),
  };
  const { proposal, dropped, comment } = toPlanProposal(placed, {
    candidates: new Set([recipe.id]),
    slots: new Set(dates.map((date) => `${date}/abend`)),
  });
  await page.route('**/api/plan/ask', (route) =>
    route.fulfill({
      json: {
        ok: true,
        id: proposal === null ? null : FAKE_ID,
        version: proposal === null ? null : 1,
        proposal,
        comment: comment ?? null,
        dropped,
      },
    }),
  );
  if (proposal === null) return;
  await fakeReview(page, proposal, recipe);
}

async function fakeReview(
  page: Page,
  proposal: PlanProposal,
  recipe: { id: string; title: string },
): Promise<void> {
  await page.route(`**/api/plan/proposals/${FAKE_ID}`, (route) =>
    route.fulfill({
      json: {
        id: FAKE_ID,
        version: 1,
        proposal,
        changes: proposal.changes.map((change, index) => ({ index, change })),
        dropped: [],
        before: {},
        titles: { [recipe.id]: recipe.title },
      },
    }),
  );
  await page.route(`**/api/plan/proposals/${FAKE_ID}/apply`, async (route) => {
    const { accept } = route.request().postDataJSON() as { accept: number[] };
    const response = await route.fetch({
      url: route.request().url().replace(`/${FAKE_ID}/apply`, '/apply'),
      postData: JSON.stringify({ proposal, entryVersions: {}, accept }),
    });
    await route.fulfill({ response });
  });
}

test('switch on, ask a question, then a wish, and apply the proposal', async ({ page }) => {
  await login(page);
  const errors = watchErrors(page);
  const title = `Kürbissuppe-${project()}`;
  const recipeId = await createRecipe(page, { title, totalMinutes: 20 });

  await openSettings(page);
  await settingsCard(page, de.settings.ai).click();
  const planning = page.getByRole('checkbox', { name: de.ai.planning });
  await planning.check();
  await expect(planning).toBeChecked();
  await expect(page.getByText(de.ai.planningHint)).toBeVisible();

  const offset = 800 + 14 * Math.max(0, PROJECTS.indexOf(project()));
  const day = await dayInBrowser(page, offset);
  await syncRecipes(page);
  await syncPlan(page, `/plan?tag=${day}`);
  const days = await page
    .locator('section.day[data-day]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-day') ?? ''));
  const [first = '', second = ''] = days;
  const cell = (date: string) => page.locator(`[data-day="${date}"] [data-meal="abend"]`);
  await expect(cell(first).getByRole('listitem')).toHaveCount(0);

  // A question: the answer is only text.
  await fakeAsk(page, 'plan-wish-comment.json', { id: recipeId, title }, [first]);
  await page.getByRole('button', { name: de.ask.button }).click();
  await expect(page.getByText(de.ask.privacy)).toBeVisible();
  const places = page.getByRole('group', { name: de.ask.slots }).getByRole('checkbox');
  await expect(places.first()).toBeChecked();
  await expect(places.nth(1)).not.toBeChecked();
  await page
    .getByRole('textbox', { name: de.ask.title })
    .fill('Was koche ich mit dem restlichen Kürbis?');
  await page.getByRole('button', { name: de.ask.send }).click();
  await expect(
    page.getByRole('status').filter({ hasText: /^Aus dem restlichen Kürbis/ }),
  ).toBeVisible();

  // A wish: a proposal with the reason of the AI; the unknown recipe is missing.
  await page.unroute('**/api/plan/ask');
  await fakeAsk(page, 'plan-wish-ok.json', { id: recipeId, title }, [first, second]);
  await places.nth(1).check();
  await page.getByRole('textbox', { name: de.ask.title }).fill('Heute keine Pasta');
  await page.getByRole('button', { name: de.ask.send }).click();

  const dialog = page.getByRole('dialog', { name: de.proposal.title });
  await expect(dialog.getByText('Heute ohne Pasta.')).toBeVisible();
  await expect(dialog.getByText('Der Kürbis läuft bald ab.')).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toHaveCount(1);
  await expect(page.getByText(fill(de.ask.dropped, { n: 1 }))).toBeVisible();
  await dialog.getByRole('button', { name: fill(de.proposal.apply, { n: 1 }) }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(fill(de.proposal.applied, { n: 1 }))).toBeVisible();
  await expect(cell(first).getByRole('listitem')).toHaveCount(1);
  await expect(cell(first)).toContainText(title);
  // Only the messages of the blocked service worker itself are expected.
  const swBlocked = /Service Worker registration blocked|\bwaiting\b/;
  expect(errors.filter((error) => !swBlocked.test(error))).toEqual([]);
});
