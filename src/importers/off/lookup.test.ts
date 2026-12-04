// Tests the lookup at Open Food Facts with an invented fetch and invented answers; no test reaches Open Food Facts (ADR-027).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SafeFetchOptions, SafeFetchResult } from '../fetch/safe-fetch.ts';
import {
  FACTS_SOURCES,
  factsUrl,
  lookupFacts,
  lookupOff,
  offUserAgent,
  type OffDeps,
} from './lookup.ts';

const CODE = '4006381333931';
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

interface Call {
  url: string;
  options: SafeFetchOptions;
}

function fakeFetch(answer: SafeFetchResult): { deps: OffDeps; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: OffDeps['fetch'] = (url, options) => {
    calls.push({ url, options });
    return Promise.resolve(answer);
  };
  return { deps: { fetch, version: '1.2.3' }, calls };
}

const answer = (body: Uint8Array | string, status = 200): SafeFetchResult => ({
  ok: true,
  status,
  url: 'https://world.openfoodfacts.org/',
  contentType: 'application/json; charset=utf-8',
  body: typeof body === 'string' ? new TextEncoder().encode(body) : body,
});

describe('lookupOff', () => {
  it('reads name, brand, quantity and German categories of a found product', async () => {
    const { deps } = fakeFetch(answer(fixture('gefunden.json')));
    expect(await lookupOff(CODE, deps)).toEqual({
      ok: true,
      name: 'Hartweizen-Spaghetti',
      brand: 'Testmühle',
      quantity: '500 g',
      categories: ['Pflanzliche Lebensmittel', 'Teigwaren', 'Trockene Nudeln'],
    });
  });

  it('asks the literal address with only the code, own user agent, no cookie, https, no redirect, 10 s, 1 MB', async () => {
    const { deps, calls } = fakeFetch(answer(fixture('gefunden.json')));
    await lookupOff(CODE, deps);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(
      'https://world.openfoodfacts.org/api/v3/product/4006381333931?fields=product_name,product_name_de,brands,quantity,product_quantity,product_quantity_unit,categories_tags,categories_tags_de',
    );
    const options = calls[0]?.options;
    expect(options).toEqual({
      method: 'GET',
      headers: { Accept: 'application/json' },
      userAgent: 'Smutje/1.2.3',
      allowHttp: false,
      maxRedirects: 0,
      timeoutMs: 10_000,
      maxBytes: 1_000_000,
    });
    expect(Object.keys(options?.headers ?? {}).map((h) => h.toLowerCase())).not.toContain('cookie');
    expect(options?.userAgent?.startsWith('Smutje/')).toBe(true);
  });

  it('names the contact of the operator in the user agent only when set', () => {
    expect(offUserAgent({ version: '1.2.3' })).toBe('Smutje/1.2.3');
    expect(offUserAgent({ version: '1.2.3', contact: 'kueche@example.org' })).toBe(
      'Smutje/1.2.3 (kueche@example.org)',
    );
  });

  it('reports an unknown code as not-found, with the 404 and with a failure body', async () => {
    expect(await lookupOff(CODE, fakeFetch(answer(fixture('unbekannt.json'), 404)).deps)).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(await lookupOff(CODE, fakeFetch(answer(fixture('unbekannt.json'))).deps)).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });

  it('refuses broken JSON, a wrong shape and overlong texts as bad-answer', async () => {
    const long = JSON.stringify({
      status: 'success',
      result: { id: 'product_found' },
      product: { product_name: 'x'.repeat(501) },
    });
    const tooMany = JSON.stringify({
      status: 'success',
      result: { id: 'product_found' },
      product: { categories_tags: Array.from({ length: 51 }, (_, i) => `en:c${String(i)}`) },
    });
    for (const body of [fixture('kaputt.txt'), '[]', '{"status":1}', long, tooMany]) {
      expect(await lookupOff(CODE, fakeFetch(answer(body)).deps)).toEqual({
        ok: false,
        reason: 'bad-answer',
      });
    }
  });

  it('maps the failures of safeFetch and other status codes', async () => {
    const cases: [SafeFetchResult, string][] = [
      [{ ok: false, reason: 'timeout' }, 'timeout'],
      [{ ok: false, reason: 'too-large' }, 'too-large'],
      [{ ok: false, reason: 'blocked-address' }, 'blocked-address'],
      [{ ok: false, reason: 'network' }, 'http'],
      [{ ok: false, reason: 'too-many-redirects' }, 'http'],
      [answer('{}', 503), 'http'],
      [answer('{}', 429), 'http'],
    ];
    for (const [result, reason] of cases) {
      expect(await lookupOff(CODE, fakeFetch(result).deps)).toEqual({ ok: false, reason });
    }
  });

  it('uses the tags without language prefix when there are no German names, and a list of brands', async () => {
    const body = JSON.stringify({
      status: 'success_with_warnings',
      result: { id: 'product_found' },
      product: {
        product_name: ' Milch ',
        brands: ['Hof A', 'Hof B'],
        categories_tags: ['en:dairy-milks'],
      },
      extra: { unknown: true },
    });
    expect(await lookupOff(CODE, fakeFetch(answer(body)).deps)).toEqual({
      ok: true,
      name: 'Milch',
      brand: 'Hof A, Hof B',
      categories: ['dairy milks'],
    });
  });

  it('sends nothing for a code that is not digits', async () => {
    const { deps, calls } = fakeFetch(answer(fixture('gefunden.json')));
    expect(await lookupOff('../search', deps)).toEqual({ ok: false, reason: 'bad-answer' });
    expect(calls).toEqual([]);
  });

  it('reads the numeric quantity fields, also a number as a string', async () => {
    const body = JSON.stringify({
      status: 'success',
      result: { id: 'product_found' },
      product: { product_name: 'Testwein', product_quantity: '750', product_quantity_unit: 'ml' },
    });
    const { deps } = fakeFetch(answer(body));
    expect(await lookupOff(CODE, deps)).toMatchObject({
      ok: true,
      productQuantity: 750,
      productQuantityUnit: 'ml',
    });
  });
});

// One answer per host; the hosts and their order are the ones of ARCHITECTURE.md §11 (V15, ADR-062).
const HOSTS = {
  off: 'https://world.openfoodfacts.org/api/v3/product/',
  obf: 'https://world.openbeautyfacts.org/api/v3/product/',
  opf: 'https://world.openproductsfacts.org/api/v3/product/',
} as const;

function fakeFacts(
  answers: Record<'off' | 'obf' | 'opf', SafeFetchResult>,
  takes: boolean[] = [],
): { deps: OffDeps & { take: () => boolean }; calls: string[]; taken: () => number } {
  const calls: string[] = [];
  let taken = 0;
  const fetch: OffDeps['fetch'] = (url) => {
    calls.push(url);
    const id = (Object.keys(HOSTS) as (keyof typeof HOSTS)[]).find((key) =>
      url.startsWith(HOSTS[key]),
    );
    return Promise.resolve(id === undefined ? { ok: false, reason: 'network' } : answers[id]);
  };
  const take = (): boolean => {
    const yes = takes[taken] ?? true;
    taken += 1;
    return yes;
  };
  return { deps: { fetch, version: '1.2.3', take }, calls, taken: () => taken };
}

const missing = answer(fixture('unbekannt.json'), 404);

describe('lookupFacts', () => {
  it('asks exactly the three addresses of ARCHITECTURE.md §11, in this order', () => {
    expect(FACTS_SOURCES.map((s) => s.id)).toEqual(['off', 'obf', 'opf']);
    expect(factsUrl(FACTS_SOURCES[1].base, CODE)).toBe(
      'https://world.openbeautyfacts.org/api/v3/product/4006381333931?fields=product_name,product_name_de,brands,quantity,product_quantity,product_quantity_unit,categories_tags,categories_tags_de',
    );
    expect(factsUrl(FACTS_SOURCES[2].base, CODE).startsWith(HOSTS.opf + CODE + '?fields=')).toBe(
      true,
    );
    expect(factsUrl(FACTS_SOURCES[0].base, CODE)).toBe(
      'https://world.openfoodfacts.org/api/v3/product/4006381333931?fields=product_name,product_name_de,brands,quantity,product_quantity,product_quantity_unit,categories_tags,categories_tags_de',
    );
  });

  it('stops at Open Food Facts when it finds the code: one request', async () => {
    const { deps, calls } = fakeFacts({
      off: answer(fixture('gefunden.json')),
      obf: missing,
      opf: missing,
    });
    expect(await lookupFacts(CODE, deps)).toMatchObject({
      ok: true,
      name: 'Hartweizen-Spaghetti',
      source: 'off',
    });
    expect(calls).toHaveLength(1);
  });

  it('asks Open Beauty Facts next when Open Food Facts does not know the code: two requests', async () => {
    const { deps, calls } = fakeFacts({
      off: missing,
      obf: answer(fixture('gefunden-obf.json')),
      opf: missing,
    });
    expect(await lookupFacts('4012345678901', deps)).toEqual({
      ok: true,
      name: 'Minz-Zahnpasta',
      brand: 'Testdrogerie',
      quantity: '75 ml',
      categories: ['Hygiene', 'Zahnpasta'],
      source: 'obf',
    });
    expect(calls.map((c) => c.slice(0, c.indexOf('/api')))).toEqual([
      'https://world.openfoodfacts.org',
      'https://world.openbeautyfacts.org',
    ]);
  });

  it('asks Open Products Facts last: three requests', async () => {
    const { deps, calls } = fakeFacts({
      off: missing,
      obf: answer(fixture('unbekannt.json')),
      opf: answer(fixture('gefunden-opf.json')),
    });
    expect(await lookupFacts('4012345678901', deps)).toMatchObject({
      ok: true,
      name: 'Zitronen-Spülmittel',
      source: 'opf',
    });
    expect(calls).toHaveLength(3);
  });

  it('reports not-found, without a source, when none of the three knows the code', async () => {
    const { deps, calls } = fakeFacts({ off: missing, obf: missing, opf: missing });
    expect(await lookupFacts(CODE, deps)).toEqual({ ok: false, reason: 'not-found' });
    expect(calls).toHaveLength(3);
  });

  it('asks the limit before every further request and says slow-down when it refuses', async () => {
    const refused = fakeFacts(
      { off: missing, obf: answer(fixture('gefunden-obf.json')), opf: missing },
      [false],
    );
    expect(await lookupFacts(CODE, refused.deps)).toEqual({ ok: false, reason: 'slow-down' });
    expect(refused.calls).toHaveLength(1);
    const third = fakeFacts(
      { off: missing, obf: missing, opf: answer(fixture('gefunden-opf.json')) },
      [true, false],
    );
    expect(await lookupFacts(CODE, third.deps)).toEqual({ ok: false, reason: 'slow-down' });
    expect(third.calls).toHaveLength(2);
    expect(third.taken()).toBe(2);
  });

  it('does not ask further after a failure other than not-found', async () => {
    const { deps, calls } = fakeFacts({
      off: { ok: false, reason: 'timeout' },
      obf: missing,
      opf: missing,
    });
    expect(await lookupFacts(CODE, deps)).toEqual({ ok: false, reason: 'timeout' });
    expect(calls).toHaveLength(1);
  });

  it('sends nothing for a code that is not digits', async () => {
    const { deps, calls } = fakeFacts({ off: missing, obf: missing, opf: missing });
    expect(await lookupFacts('../search', deps)).toEqual({ ok: false, reason: 'bad-answer' });
    expect(calls).toEqual([]);
  });
});
