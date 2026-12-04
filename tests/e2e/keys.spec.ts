// Page "Schlüssel" and the shortcuts: create a key, the secret once, share a text with the key (AI off), the recipe waits for review, revoke; a key for Reminders fetches the list and reports a line bought (ADR-032, ADR-025).
// All projects share one server and account: every key and recipe carries the project name.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import {
  addMember,
  createRecipe,
  dayInBrowser,
  greetingHeading,
  login,
  openSettings,
  settingsCard,
  syncRecipes,
  syncShopping,
  watchErrors,
} from './helpers.ts';

const project = (): string => test.info().project.name;
const keyRow = (page: Page, name: string) =>
  page.getByRole('list', { name: de.keys.title }).getByRole('listitem').filter({ hasText: name });

test('create a key, share a text with it, find the recipe, revoke the key', async ({
  page,
  request,
}) => {
  await login(page);
  const errors = watchErrors(page);
  const name = `iPhone ${project()}`;
  const title = `Testkuchen ${project()}`;

  await openSettings(page);
  await settingsCard(page, de.settings.keys).click();
  await expect(page).toHaveURL(/\/einstellungen\/schluessel$/);
  await expect(page.getByRole('heading', { name: de.keys.title, exact: true })).toBeVisible();
  await page.getByLabel(de.keys.name, { exact: true }).fill(name);
  await expect(page.getByLabel(de.keys.template)).toHaveValue('shortcut-import');
  await page.getByRole('button', { name: de.keys.create }).click();

  const field = page.getByLabel(de.keys.created);
  await expect(field).toHaveValue(/^smk_[A-Za-z0-9_-]{43}$/);
  await expect(page.getByText(de.keys.createdWarning)).toBeVisible();
  const secret = await field.inputValue();
  const hint = `${secret.slice(0, 8)}…`;
  await expect(keyRow(page, name)).toContainText(hint);
  await expect(keyRow(page, name)).toContainText(de.keys.templates['shortcut-import']);
  await expect(keyRow(page, name)).toContainText(de.keys.neverUsed);

  await page.reload();
  await expect(keyRow(page, name)).toContainText(hint);
  await expect(page.getByLabel(de.keys.created)).toHaveCount(0);
  await expect(page.getByText(secret)).toHaveCount(0);

  const shared = await request.post('/api/shortcut/recipe', {
    headers: { Authorization: `Bearer ${secret}` },
    data: { text: `${title}\n200 g Mehl\n100 g Zucker` },
  });
  expect(shared.status()).toBe(200);
  expect(await shared.json()).toMatchObject({
    status: 'saved',
    message: fill('Gespeichert ohne KI: {title}. Bitte in Smutje vervollständigen.', { title }),
    title,
  });

  await syncRecipes(page);
  await page.goto('/rezepte/zu-pruefen');
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();

  await page.goto('/einstellungen/schluessel');
  await keyRow(page, name).getByRole('button', { name: de.keys.revoke }).click();
  await expect(page.getByText(fill(de.keys.revokeConfirm, { name }))).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: de.keys.revoke }).click();
  await expect(page.getByRole('status').filter({ hasText: de.keys.revoked })).toBeVisible();
  await expect(keyRow(page, name)).toHaveCount(0);

  const refused = await request.post('/api/shortcut/recipe', {
    headers: { Authorization: `Bearer ${secret}` },
    data: { text: title },
  });
  expect(refused.status()).toBe(401);
  expect(errors).toEqual([]);
});

test('a key for the AI assistant shows the address and searches own recipes over MCP', async ({
  page,
  request,
}) => {
  await login(page);
  const errors = watchErrors(page);
  const name = `Claude ${project()}`;
  const title = `Kürbisauflauf ${project()}`;

  await page.goto('/einstellungen/schluessel');
  await page.getByLabel(de.keys.name, { exact: true }).fill(name);
  await page.getByLabel(de.keys.template).selectOption('assistant-read');
  await expect(page.getByText(de.keys.assistantPrivacy)).toBeVisible();
  await page.getByRole('button', { name: de.keys.create }).click();

  const secret = await page.getByLabel(de.keys.created).inputValue();
  await expect(page.getByLabel(de.keys.mcpAddress)).toHaveValue(/^https?:\/\/[^/]+\/api\/mcp$/);
  await expect(page.getByText(de.keys.mcpHint)).toBeVisible();
  await expect(keyRow(page, name)).toContainText(de.keys.templates['assistant-read']);

  await createRecipe(page, { title, ingredients: [{ amount: 200, unit: 'g', name: 'Kürbis' }] });

  const found = await request.post('/api/mcp', {
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2026-07-28',
      'Mcp-Method': 'tools/call',
      'Mcp-Name': 'search_recipes',
    },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'search_recipes',
        arguments: { query: title },
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    },
  });
  expect(found.status()).toBe(200);
  expect(await found.json()).toMatchObject({
    result: { isError: false, structuredContent: { recipes: [{ title }], total: 1 } },
  });
  expect(errors).toEqual([]);
});

test('admin switches the pantry off for AI assistants; it stays after reloading', async ({
  page,
}) => {
  test.skip(
    project() !== 'chrome',
    'chrome only: one writer of the household on the shared server',
  );
  await login(page);
  const errors = watchErrors(page);
  await page.goto('/einstellungen/schluessel');
  await expect(page.getByRole('heading', { name: de.keys.areas })).toBeVisible();
  const pantry = page.getByLabel(de.keys.area.pantry, { exact: true });
  await expect(pantry).toBeChecked();
  await pantry.uncheck();
  await expect(page.getByRole('status').filter({ hasText: de.keys.areasSaved })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel(de.keys.area.pantry, { exact: true })).not.toBeChecked();
  await expect(page.getByLabel(de.keys.area.plan, { exact: true })).toBeChecked();

  await page.getByLabel(de.keys.area.pantry, { exact: true }).check();
  await expect(page.getByRole('status').filter({ hasText: de.keys.areasSaved })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a member sees the switches but cannot change them', async ({ page }) => {
  const name = `maat-keys-${project()}`;
  const password = addMember(name);
  await page.goto('/');
  await page.getByLabel(de.login.login).fill(name);
  await page.getByLabel(de.login.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(greetingHeading(page, 'Maat')).toBeVisible();
  await expect(page.getByRole('button', { name: de.sync.running })).toHaveCount(0);
  await page.goto('/einstellungen/schluessel');
  await expect(page.getByRole('heading', { name: de.keys.areas })).toBeVisible();
  await expect(page.getByText(de.settings.adminOnly)).toBeVisible();
  await expect(page.getByLabel(de.keys.area.diet, { exact: true })).toBeDisabled();
});

test('a key for Reminders shows both addresses, fetches the list and reports a line bought', async ({
  page,
  request,
}) => {
  test.skip(project() !== 'chrome', 'chrome only: one list on the shared server');
  await login(page);
  const errors = watchErrors(page);
  const article = `Erinnerungstest ${project()}`;

  await page.goto('/einstellungen/schluessel');
  await page.getByLabel(de.keys.name, { exact: true }).fill(`Erinnerungen ${project()}`);
  await page.getByLabel(de.keys.template).selectOption('reminders');
  await page.getByRole('button', { name: de.keys.create }).click();
  const secret = await page.getByLabel(de.keys.created).inputValue();
  await expect(page.getByLabel(de.keys.remindersList)).toHaveValue(
    /^https?:\/\/[^/]+\/api\/reminders\/list$/,
  );
  await expect(page.getByLabel(de.keys.remindersChecked)).toHaveValue(
    /^https?:\/\/[^/]+\/api\/reminders\/checked$/,
  );
  await expect(page.getByText(de.keys.remindersHint)).toBeVisible();

  // Never replace the list: other tests work on it at the same time. An open one is refused (409) and used.
  const created = await page.request.post('/api/shopping/lists', {
    data: { from: await dayInBrowser(page, 0), to: await dayInBrowser(page, 6) },
  });
  expect([201, 409]).toContain(created.status());
  const auth = { Authorization: `Bearer ${secret}` };
  const before = (await (await request.get('/api/reminders/list', { headers: auth })).json()) as {
    listId: string;
  };
  const added = await page.request.post(`/api/shopping/lists/${before.listId}/lines`, {
    data: { name: article },
  });
  expect(added.ok()).toBe(true);

  const listed = await request.get('/api/reminders/list', { headers: auth });
  expect(listed.status()).toBe(200);
  const { listId, lines } = (await listed.json()) as {
    listId: string;
    lines: { key: string; title: string }[];
  };
  const line = lines.find((entry) => entry.title === article);
  expect(line).toBeDefined();
  const checked = await request.post('/api/reminders/checked', {
    headers: auth,
    data: { listId, keys: [line?.key] },
  });
  expect(checked.status()).toBe(200);
  expect(await checked.json()).toMatchObject({ accepted: 1, message: '1 abgehakt.' });

  await syncShopping(page);
  await page
    .locator('details.archive')
    .getByText(/^Archiviert/)
    .click();
  const item = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('checkbox', { name: new RegExp(`^${article}`) }) });
  await expect(item.getByText(de.shopping.status.bought)).toBeVisible();
  expect(errors).toEqual([]);
});
