// Page "KI" against a server without a real provider: address, key never shown again, model, budget, test; member sees nothing (ADR-029).
// All projects share one server: every project writes the same settings, ends with budget 0 and never deletes the key.
import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_AI_MODEL } from '../../src/domain/ai/config.ts';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  addMember,
  greetingHeading,
  login,
  openSettings,
  settingsCard,
  watchErrors,
} from './helpers.ts';

const KEY = 'test-key-0000-abcd';
const ENDPOINT = 'https://example.invalid/v1';

/** Collects the bodies of all answers of the own server the page receives. */
function recordAnswers(page: Page): () => Promise<string[]> {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    bodies.push(response.text().catch(() => ''));
  });
  return () => Promise.all(bodies);
}

test('admin sets up the AI; the key never comes back', async ({ page }) => {
  const answers = recordAnswers(page);
  await login(page);
  // Before the login the expected 401 of /api/me shows as a console error (Falle „401 in der Konsole“).
  const errors = watchErrors(page);
  await openSettings(page);
  await settingsCard(page, de.settings.ai).click();
  await expect(page.getByRole('heading', { name: de.ai.title, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/einstellungen\/ki$/);

  await page.getByLabel(de.ai.endpoint, { exact: true }).fill(ENDPOINT);
  await page.getByRole('button', { name: de.ai.endpointSave }).click();
  await expect(page.getByRole('status').filter({ hasText: de.ai.endpointSaved })).toBeVisible();

  const keyField = page.getByLabel(de.ai.key, { exact: true });
  await expect(keyField).toHaveAttribute('type', 'password');
  await keyField.fill(KEY);
  await page.getByRole('button', { name: de.ai.keySave }).click();
  await expect(page.getByText(fill(de.ai.keySet, { hint: '…abcd' }))).toBeVisible();
  await expect(keyField).toHaveValue('');

  // Deleting asks first; "Abbrechen" keeps the key.
  await page.getByRole('button', { name: de.ai.keyDelete }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(de.ai.keyDeleteConfirm)).toBeVisible();
  await dialog.getByRole('button', { name: de.editor.cancel }).click();
  await expect(page.getByText(fill(de.ai.keySet, { hint: '…abcd' }))).toBeVisible();

  // The test server has no made-up provider: the default is chosen over the API.
  const chosen = await page.request.put('/api/ai/model', { data: { modelId: DEFAULT_AI_MODEL } });
  expect(chosen.status()).toBe(200);
  await page.reload();
  await expect(page.getByText(de.ai.modelsNone)).toBeVisible();
  await expect(page.getByText(DEFAULT_AI_MODEL)).toBeVisible();

  // A budget is typed with a comma (Q10); an empty one is named at the field and sends nothing.
  const budget = page.getByLabel(de.ai.budget, { exact: true });
  await budget.fill('');
  await page.getByRole('button', { name: de.ai.budgetSave }).click();
  await expect(budget).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert').filter({ hasText: de.findings.number })).toBeVisible();
  await budget.fill('2,5');
  await page.getByRole('button', { name: de.ai.budgetSave }).click();
  await expect(page.getByText(fill(de.ai.usage, { spent: '0,00', budget: '2,50' }))).toBeVisible();
  await budget.fill('0');
  await page.getByRole('button', { name: de.ai.budgetSave }).click();
  await expect(page.getByText(fill(de.ai.usage, { spent: '0,00', budget: '0,00' }))).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: de.ai.reasons.off })).toBeVisible();

  await page.getByRole('button', { name: de.ai.test, exact: true }).click();
  await expect(
    page.getByRole('alert').filter({
      hasText: fill(de.ai.testFailed, { reason: de.ai.reasons.off }),
    }),
  ).toBeVisible();

  for (const body of await answers()) expect(body).not.toContain(KEY);
  expect(errors).toEqual([]);
});

test('a member sees neither the link nor the page', async ({ page }) => {
  const name = `maat-${test.info().project.name}`;
  const password = addMember(name);
  await page.goto('/');
  await page.getByLabel(de.login.login).fill(name);
  await page.getByLabel(de.login.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(greetingHeading(page, 'Maat')).toBeVisible();
  await expect(page.getByRole('button', { name: de.sync.running })).toHaveCount(0);
  await openSettings(page);
  await expect(settingsCard(page, de.settings.household)).toBeVisible();
  await expect(settingsCard(page, de.settings.ai)).toHaveCount(0);

  await page.goto('/einstellungen/ki');
  await expect(page.getByRole('alert').filter({ hasText: de.ai.adminOnly })).toBeVisible();
  await expect(page.getByLabel(de.ai.key, { exact: true })).toHaveCount(0);
  const config = await page.request.get('/api/ai/config');
  expect(config.status()).toBe(403);
});
