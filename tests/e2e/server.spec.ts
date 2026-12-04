// Checks the real Node server of the build: CSP header, health check, interface addresses, 404s (ADR-003).
import { expect, test } from '@playwright/test';
import { contentSecurityPolicyHeader } from '../../src/server/http/csp.ts';

// The answers do not depend on the browser; one project is enough.
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'chrome', 'server answers are the same in every browser');
});

test('the start page carries the CSP header', async ({ request }) => {
  const response = await request.get('/');
  expect(response.headers()['content-security-policy']).toBe(contentSecurityPolicyHeader);
});

test('robots.txt and agents.txt close everything and need no sign-in', async ({ request }) => {
  for (const path of ['/robots.txt', '/agents.txt']) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^text\/plain/);
    expect((await response.text()).startsWith('User-agent: *')).toBe(true);
  }
});

test('the start page carries the strict robots header', async ({ request }) => {
  const response = await request.get('/');
  expect(response.headers()['x-robots-tag']).toBe(
    'noindex, nofollow, noarchive, noimageindex, noai, noimageai',
  );
});

test('the health check answers ok', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});

test('addresses of the interface get the page', async ({ request }) => {
  const response = await request.get('/rezepte/abc');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
});

test('a missing file is 404', async ({ request }) => {
  expect((await request.get('/assets/gibt-es-nicht.js')).status()).toBe(404);
});

test('an unknown API path is 404 with an error code', async ({ request }) => {
  const response = await request.get('/api/gibt-es-nicht');
  expect(response.status()).toBe(404);
  expect(await response.json()).toEqual({ error: 'not-found' });
});
