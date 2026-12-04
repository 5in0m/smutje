// Tests the tab title before and after sign-in (ADR-042).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { de } from './i18n/de.ts';
import { pageTitle } from './title.ts';

it('is neutral while loading, in setup, at login and at a consent without connection', () => {
  for (const view of ['loading', 'setup', 'login', 'oauth-offline'] as const) {
    expect(pageTitle(view, 'Smutje', 'Anmelden')).toBe('Anmelden');
  }
});

it('is the app name once the device knows the account', () => {
  for (const view of ['today', 'locked', 'offline', 'oauth'] as const) {
    expect(pageTitle(view, 'Smutje', 'Anmelden')).toBe('Smutje');
  }
});

it('the start title in index.html is the neutral title', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  expect(html).toContain(`<title>${de.login.title}</title>`);
});
