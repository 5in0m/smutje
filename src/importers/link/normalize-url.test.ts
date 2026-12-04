// Tests normalizing recipe page addresses.
import { describe, expect, it } from 'vitest';
import { normalizeRecipeUrl } from './normalize-url.ts';

describe('normalizeRecipeUrl', () => {
  it.each([
    [
      'https://Example.org/rezepte/linsensuppe/?utm_source=x&portion=2#top',
      'https://example.org/rezepte/linsensuppe?portion=2',
    ],
    ['https://example.org/?fbclid=1&gclid=2', 'https://example.org/'],
    ['http://example.org/a/?b=2&a=1', 'http://example.org/a?b=2&a=1'],
    ['https://user:pw@example.org/x', 'https://example.org/x'],
  ])('%s', (url, expected) => {
    expect(normalizeRecipeUrl(url)).toBe(expected);
  });

  it.each(['ftp://example.org/x', 'javascript:alert(1)', 'kein link', ''])(
    '%j is rejected',
    (url) => {
      expect(normalizeRecipeUrl(url)).toBeUndefined();
    },
  );
});
