// Tests the version text and the source link of the settings page (ADR-066).
import { expect, it } from 'vitest';
import { about, buildAbout } from './about.ts';

it('names the version and keeps an https link', () => {
  expect(about('0.1.0', 'https://github.com/x/y')).toEqual({
    version: 'Version 0.1.0',
    sourceUrl: 'https://github.com/x/y',
  });
});

it('calls 0.0.0 the development state', () => {
  expect(about('0.0.0', 'https://github.com/x/y').version).toBe('Entwicklungsstand');
});

it('drops an empty or unsafe address', () => {
  expect(about('0.1.0', '').sourceUrl).toBeUndefined();
  expect(about('0.1.0', 'javascript:alert(1)').sourceUrl).toBeUndefined();
  expect(about('0.1.0', 'http://x').sourceUrl).toBeUndefined();
});

it('reads the build values from package.json', () => {
  expect(buildAbout().sourceUrl).toMatch(/^https:\/\//);
});
