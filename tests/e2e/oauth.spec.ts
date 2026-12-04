// OAuth for MCP in the interface: login and back to "Zugriff erlauben", deny, wrong return address, allow, token, tools, revoke under "Schlüssel" (ADR-052).
// One client per project: the server takes at most 10 registrations an hour, and all projects share it.
// The return goes to a program on this computer; `page.route` catches it, so no request leaves the test.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { TEST_ACCOUNT, watchErrors } from './helpers.ts';
import { expectTidyLayout } from './layout.ts';

const CALLBACK = 'http://127.0.0.1:47123/callback';
// RFC 7636, appendix B.
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

const project = (): string => test.info().project.name;

async function register(request: APIRequestContext, name: string): Promise<string> {
  const answer = await request.post('/api/oauth/register', {
    data: { client_name: name, redirect_uris: ['http://127.0.0.1/callback'] },
  });
  expect(answer.status()).toBe(201);
  return ((await answer.json()) as { client_id: string }).client_id;
}

function authorizePath(origin: string, clientId: string, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CALLBACK,
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    state: `state-${project()}`,
    scope: 'assistant:read',
    resource: `${origin}/api/mcp`,
    ...extra,
  });
  return `/oauth/authorize?${query.toString()}`;
}

/** Catches every return to the assistant; the last one is in `last`. */
async function catchReturns(page: Page): Promise<{ last: () => URL | undefined }> {
  let last: URL | undefined;
  await page.route('http://127.0.0.1:47123/**', async (route) => {
    last = new URL(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><meta charset="utf-8"><p>zurück</p>',
    });
  });
  return { last: () => last };
}

function mcp(request: APIRequestContext, token: string, method: string) {
  return request.post('/api/mcp', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2026-07-28',
      'Mcp-Method': method,
    },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method,
      params: {
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    },
  });
}

const consentHeading = (page: Page) =>
  page.getByRole('heading', { name: de.oauth.title, exact: true });

test('connect an assistant per login: login and back, deny, wrong address, allow, revoke', async ({
  page,
  request,
  baseURL,
}) => {
  const origin = baseURL ?? '';
  const name = `Claude ${project()}`;
  const clientId = await register(request, name);
  const returns = await catchReturns(page);

  // Not signed in: the login comes first, then the same consent again.
  await page.goto(authorizePath(origin, clientId));
  await page.getByLabel(de.login.login).fill(TEST_ACCOUNT.login);
  await page.getByLabel(de.login.password, { exact: true }).fill(TEST_ACCOUNT.password);
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(consentHeading(page)).toBeVisible();
  await expect(page).toHaveURL(/\/oauth\/authorize\?.*client_id=smc_/);
  await expect(page.getByText(fill(de.oauth.intro, { client: name }))).toBeVisible();
  await expect(page.getByText(fill(de.oauth.account, { login: TEST_ACCOUNT.login }))).toBeVisible();
  await expect(page.getByText(fill(de.oauth.redirect, { host: '127.0.0.1:47123' }))).toBeVisible();
  await expect(page.getByText(fill(de.oauth.loopback, { host: '127.0.0.1:47123' }))).toBeVisible();

  // Both buttons fit on a small phone.
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.getByRole('button', { name: de.oauth.deny })).toBeVisible();
  await expectTidyLayout(page);

  const errors = watchErrors(page);
  await page.getByRole('button', { name: de.oauth.deny }).click();
  await expect.poll(() => returns.last()?.searchParams.get('error')).toBe('access_denied');
  expect(returns.last()?.searchParams.get('state')).toBe(`state-${project()}`);

  // A return address that does not belong to the assistant never leads back.
  await page.goto(authorizePath(origin, clientId, { redirect_uri: 'http://127.0.0.1:47123/x' }));
  await expect(page.getByText(de.oauth.error['bad-redirect'])).toBeVisible();
  await expect(page.getByRole('button', { name: de.oauth.allow })).toHaveCount(0);
  await expect(page.getByRole('link', { name: de.oauth.toToday })).toBeVisible();
  expect(returns.last()?.pathname).toBe('/callback');

  await page.goto(authorizePath(origin, clientId));
  await page.getByRole('button', { name: de.oauth.allow }).click();
  await expect.poll(() => returns.last()?.searchParams.get('code') ?? null).not.toBeNull();
  const back = returns.last() ?? new URL(CALLBACK);
  expect(back.searchParams.get('state')).toBe(`state-${project()}`);
  expect(back.searchParams.get('iss')).toBe(origin);
  expect(errors).toEqual([]);

  const token = await request.post('/api/oauth/token', {
    form: {
      grant_type: 'authorization_code',
      code: back.searchParams.get('code') ?? '',
      redirect_uri: CALLBACK,
      client_id: clientId,
      code_verifier: VERIFIER,
      resource: `${origin}/api/mcp`,
    },
  });
  expect(token.status()).toBe(200);
  const access = ((await token.json()) as { access_token: string }).access_token;
  const tools = await mcp(request, access, 'tools/list');
  expect(tools.status()).toBe(200);
  const names = (
    (await tools.json()) as { result: { tools: { name: string }[] } }
  ).result.tools.map((tool) => tool.name);
  expect(names).toContain('search_recipes');
  expect(names).not.toContain('propose_plan');

  // "Schlüssel" lists the connection; revoking ends the access at once.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/einstellungen/schluessel');
  const grants = page.getByRole('list', { name: de.keys.grants });
  const row = grants.getByRole('listitem').filter({ hasText: name });
  await expect(row).toContainText(fill(de.keys.grantSince, { date: '' }));
  await row.getByRole('button', { name: de.keys.revoke }).click();
  await page.getByRole('dialog').getByRole('button', { name: de.keys.revoke }).click();
  await expect(row).toHaveCount(0);
  expect((await mcp(request, access, 'tools/list')).status()).toBe(401);
  // The areas come one after the other after the first start; leaving earlier aborts a request.
  await expect(page.getByRole('button', { name: de.sync.running })).toHaveCount(0);
});
