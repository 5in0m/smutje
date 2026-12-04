// Smoke test of the production build: loads cleanly, strict CSP, no foreign requests; service worker and manifest (ADR-001, ADR-017).
// It looks at the page after login: without a session the browser logs the expected 401 of /api/me as an error.
import { expect, test } from '@playwright/test';
import { login, watchErrors } from './helpers.ts';

declare global {
  interface Window {
    cspViolations: string[];
  }
}

test('the page loads without errors, foreign requests or CSP violations', async ({
  page,
  baseURL,
  browserName,
}) => {
  await login(page);
  const consoleMessages = watchErrors(page);
  const requestedUrls: string[] = [];
  page.on('request', (request) => requestedUrls.push(request.url()));
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Playwright supports service workers only in Chromium; there the registration is part of the check.
  if (browserName === 'chromium') {
    await expect
      .poll(() =>
        page.evaluate(async () => (await navigator.serviceWorker.getRegistration()) !== undefined),
      )
      .toBe(true);
  }
  const policy = page.locator('meta[http-equiv="Content-Security-Policy"]');
  await expect(policy).toHaveAttribute('content', /^default-src 'none'/);

  const origin = new URL(baseURL ?? '').origin;
  expect(requestedUrls.length).toBeGreaterThan(0);
  expect(requestedUrls.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
  expect(consoleMessages).toEqual([]);
});

test('the service worker and the manifest are served fresh', async ({ request }) => {
  const worker = await request.get('/sw.js');
  expect(worker.status()).toBe(200);
  expect(worker.headers()['content-type']).toMatch(/^text\/javascript/);
  expect(worker.headers()['cache-control']).toBe('no-cache');

  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()['content-type']).toBe('application/manifest+json');
  expect(manifest.headers()['cache-control']).toBe('no-cache');
});
