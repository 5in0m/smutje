// Tests the recipe page fetcher with an invented fetch; never calls a real page (ADR-031).
import { describe, expect, it } from 'vitest';
import { createPageFetcher, PAGE_OPTIONS } from './page.ts';
import type { SafeFetchOptions, SafeFetchResult } from './safe-fetch.ts';

function fetcher(result: SafeFetchResult) {
  const calls: { url: string; options: SafeFetchOptions }[] = [];
  const pages = createPageFetcher((url, options) => {
    calls.push({ url, options });
    return Promise.resolve(result);
  });
  return { pages, calls };
}

const ok = (contentType: string, status = 200, body = '<p>Hallo</p>'): SafeFetchResult => ({
  ok: true,
  status,
  url: 'https://rezepte.example/ende',
  contentType,
  body: new TextEncoder().encode(body),
});

describe('createPageFetcher', () => {
  it('returns the HTML and the final address with the page limits', async () => {
    const { pages, calls } = fetcher(ok('text/html; charset=utf-8'));
    expect(await pages.fetchPage('http://rezepte.example/start')).toEqual({
      ok: true,
      url: 'https://rezepte.example/ende',
      html: '<p>Hallo</p>',
    });
    expect(calls[0]?.options).toBe(PAGE_OPTIONS);
    expect(PAGE_OPTIONS).toMatchObject({
      allowHttp: true,
      maxRedirects: 5,
      timeoutMs: 10_000,
      maxBytes: 5_000_000,
    });
  });

  it('accepts XHTML', async () => {
    expect(
      (await fetcher(ok('application/xhtml+xml')).pages.fetchPage('https://a.example')).ok,
    ).toBe(true);
  });

  it('refuses other types, other status codes and passes fetch failures on', async () => {
    expect(await fetcher(ok('application/json')).pages.fetchPage('https://a.example')).toEqual({
      ok: false,
      reason: 'not-html',
    });
    expect(await fetcher(ok('text/html', 404)).pages.fetchPage('https://a.example')).toEqual({
      ok: false,
      reason: 'http',
    });
    expect(
      await fetcher({ ok: false, reason: 'blocked-address' }).pages.fetchPage('http://10.0.0.1'),
    ).toEqual({ ok: false, reason: 'blocked-address' });
  });
});
