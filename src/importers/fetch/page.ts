// Fetches a recipe page for the import: http and https, 5 redirects, 10 s, 5 MB, HTML only (ARCHITECTURE.md §11, ADR-030, ADR-031).
import type { PageFetcher } from '../../domain/ports.ts';
import {
  safeFetch,
  type SafeFetchDeps,
  type SafeFetchOptions,
  type SafeFetchResult,
} from './safe-fetch.ts';
import { decodeBody } from './text.ts';

export const PAGE_OPTIONS: SafeFetchOptions = {
  method: 'GET',
  headers: { Accept: 'text/html,application/xhtml+xml' },
  allowHttp: true,
  maxRedirects: 5,
  timeoutMs: 10_000,
  maxBytes: 5_000_000,
};

const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml']);

export function createPageFetcher(
  fetch: (
    url: string,
    options: SafeFetchOptions,
    deps?: SafeFetchDeps,
  ) => Promise<SafeFetchResult> = safeFetch,
): PageFetcher {
  return {
    async fetchPage(url) {
      const result = await fetch(url, PAGE_OPTIONS);
      if (!result.ok) return result;
      if (result.status !== 200) return { ok: false, reason: 'http' };
      const type = result.contentType.split(';')[0]?.trim().toLowerCase() ?? '';
      if (!HTML_TYPES.has(type)) return { ok: false, reason: 'not-html' };
      return { ok: true, url: result.url, html: decodeBody(result.body, result.contentType) };
    },
  };
}
