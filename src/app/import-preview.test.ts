// Tests the import preview with an invented AI client, page fetcher and files: link, text, photos, Mela, exchange file, comparison with stored recipes (ADR-031).
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { sampleJpeg } from '../importers/image/test-images.ts';
import { makeZip } from '../importers/mela/test-zip.ts';
import { previewImport, type ImportSource } from './import-preview.ts';
import {
  aiFixture,
  fakeAiClient,
  fakePages,
  importStore,
  NOW,
  pageFixture,
  switchAiOn,
  testContext,
} from './import-test-support.ts';
import { createRecipe } from './recipes.ts';
import { setIgnoredTerms } from './settings.ts';

const LINK = 'https://rezepte.example/linsensuppe';
const withOpen = pageFixture('einfach.html').replace('"Salz"', '"Glitzerstaub"');
const bytes = (text: string) => new TextEncoder().encode(text);

let store: DocumentStore;
let usage: AiUsageStore;

beforeEach(() => {
  ({ store, usage } = importStore());
});

async function preview(
  source: ImportSource,
  options: Parameters<typeof fakeAiClient>[0] = {},
  pages: Record<string, string> = {},
) {
  const ai = fakeAiClient(options);
  const result = await previewImport(
    { store, usage, client: ai.client, pages: fakePages(pages).fetcher, now: NOW },
    source,
  );
  if (!result.ok) throw new Error(`preview failed: ${result.reason}`);
  return { preview: result.value, requests: ai.requests };
}

describe('link', () => {
  it('reads JSON-LD without the AI and asks it only to match what stays open', async () => {
    switchAiOn(store);
    const { preview: p, requests } = await preview(
      { kind: 'link', url: `${LINK}?utm_source=x` },
      { matchAnswers: { Glitzerstaub: 'zucker' } },
      { [LINK]: withOpen },
    );
    expect(requests.map((r) => r.schemaName)).toEqual(['match-foods']);
    const item = p.items[0];
    expect(item?.status).toBe('new');
    expect(item?.draft.source).toMatchObject({ kind: 'link', key: LINK });
    expect(item?.matches.map((m) => [m.name, m.foodId, m.via])).toEqual([
      ['rote Linsen', 'rote-linsen', 'rule'],
      ['Möhren', 'moehre', 'rule'],
      ['Zwiebel', 'zwiebel', 'rule'],
      ['Gemüsebrühe', 'gemuesebruehe', 'rule'],
      ['Glitzerstaub', 'zucker', 'ai'],
    ]);
    expect(item?.draft.ingredients[4]?.foodId).toBe('zucker');
    expect(p.ai).toEqual({ used: true, costMicroUsd: 1000 });
  });

  it('reads a page without recipe data through the AI; rule before AI suggestion', async () => {
    switchAiOn(store);
    const { preview: p, requests } = await preview(
      { kind: 'link', url: LINK },
      { recipeAnswer: aiFixture('recipe-answer-suppe.json') },
      { [LINK]: pageFixture('ohne-rezept.html') },
    );
    expect(requests.map((r) => r.schemaName)).toEqual(['recipe-from-page']);
    const item = p.items[0];
    expect(item?.draft.title).toBe('Erfundene Kürbissuppe');
    expect(item?.draft.ingredients[0]).toMatchObject({ amount: 200, unit: 'g', foodId: 'kuerbis' });
    // T4: the occasion tag from the list stays (spelling of the list), the invented one falls away.
    expect(item?.draft.tags).toEqual(['Suppe', 'plaetzchen']);
    expect(item?.draft.source).toEqual({ kind: 'link', url: LINK, key: LINK });
    expect(item?.matches.map((m) => [m.foodId, m.via])).toEqual([
      ['kuerbis', 'rule'],
      ['gemuesebruehe', 'rule'],
      ['zucker', 'ai'],
      [null, null],
    ]);
    expect(item?.draft.reviewNotes).toEqual([
      { path: 'ingredients.0', code: 'uncertain', text: 'Menge schwer lesbar' },
    ]);
  });

  it('without AI keeps the page as a draft with note ai-failed', async () => {
    const { preview: p, requests } = await preview(
      { kind: 'link', url: LINK },
      {},
      { [LINK]: pageFixture('ohne-rezept.html') },
    );
    expect(requests).toHaveLength(0);
    expect(p.ai).toEqual({ used: false, failed: 'no-key', costMicroUsd: 0 });
    expect(p.items[0]?.draft).toMatchObject({
      title: 'Erfundene Firma',
      ingredients: [],
      steps: [],
      notes: 'Erfundene Firma Erfundene Seite.',
      reviewNotes: [{ path: '', code: 'ai-failed' }],
    });
  });

  it('names a bad address or a failed fetch in a finding', async () => {
    const bad = await preview({ kind: 'link', url: 'ftp://rezepte.example' });
    expect(bad.preview.findings).toEqual([{ level: 'error', path: 'url', code: 'bad-url' }]);
    const failed = await preview({ kind: 'link', url: LINK });
    expect(failed.preview).toMatchObject({
      items: [],
      findings: [{ level: 'error', path: 'url', code: 'http' }],
    });
  });

  it('knows the same link again: same, then changed with a diff', async () => {
    const first = await preview({ kind: 'link', url: LINK }, {}, { [LINK]: withOpen });
    const created = createRecipe(store, testContext(), first.preview.items[0]?.draft, 'review');
    if (!created.ok) throw new Error('create failed');
    const again = await preview({ kind: 'link', url: LINK }, {}, { [LINK]: withOpen });
    expect(again.preview.items[0]).toMatchObject({
      status: 'same',
      diff: [],
      existing: { id: created.value.id, version: 1, status: 'review' },
    });
    const changedHtml = withOpen.replace('250 g rote Linsen', '300 g rote Linsen');
    const changed = await preview({ kind: 'link', url: LINK }, {}, { [LINK]: changedHtml });
    expect(changed.preview.items[0]?.status).toBe('changed');
    expect(changed.preview.items[0]?.diff.map((d) => d.field)).toEqual(['ingredients']);
  });
});

describe('ignored terms', () => {
  const withWater = pageFixture('einfach.html').replace('"Salz"', '"Wasser"');
  const asked = { matchAnswers: { Wasser: 'zucker' } };

  it('asks the AI about a name that is not ignored (control)', async () => {
    switchAiOn(store);
    const { preview: p, requests } = await preview({ kind: 'link', url: LINK }, asked, {
      [LINK]: withWater,
    });
    expect(requests.map((r) => r.schemaName)).toEqual(['match-foods']);
    expect(p.items[0]?.matches[4]).toMatchObject({ name: 'Wasser', foodId: 'zucker', via: 'ai' });
  });

  it('matches an ignored name to nothing and does not ask the AI about it', async () => {
    switchAiOn(store);
    const set = setIgnoredTerms(store, testContext(), { terms: ['Wasser'], version: null });
    expect(set.ok).toBe(true);
    const { preview: p, requests } = await preview({ kind: 'link', url: LINK }, asked, {
      [LINK]: withWater,
    });
    expect(requests).toHaveLength(0);
    expect(p.items[0]?.matches[4]).toEqual({
      path: 'ingredients.4',
      name: 'Wasser',
      foodId: null,
      via: null,
    });
    expect(p.items[0]?.draft.ingredients[4]?.foodId).toBeUndefined();
  });
});

describe('text and photos', () => {
  it('turns text into a draft with ai-failed when the AI is off', async () => {
    const { preview: p } = await preview({ kind: 'text', text: '\n  Omas Kuchen\n200 g Mehl' });
    expect(p.items[0]?.draft).toMatchObject({
      title: 'Omas Kuchen',
      notes: 'Omas Kuchen\n200 g Mehl',
      source: { kind: 'text' },
      reviewNotes: [{ code: 'ai-failed' }],
    });
    const long = await preview({ kind: 'text', text: 'x'.repeat(100_001) });
    expect(long.preview.findings).toEqual([{ level: 'error', path: 'text', code: 'too-large' }]);
  });

  it('keeps no draft of photos when the AI is off', async () => {
    const base64 = Buffer.from(sampleJpeg()).toString('base64');
    const { preview: p } = await preview({
      kind: 'photos',
      images: [{ mime: 'image/jpeg', base64 }],
    });
    expect(p).toEqual({
      items: [],
      findings: [],
      ai: { used: false, failed: 'no-key', costMicroUsd: 0 },
    });
  });

  it('sends cleaned photos to the AI and refuses a broken one', async () => {
    switchAiOn(store);
    const jpeg = sampleJpeg();
    const { preview: p, requests } = await preview(
      {
        kind: 'photos',
        images: [{ mime: 'image/png', base64: Buffer.from(jpeg).toString('base64') }],
      },
      { recipeAnswer: aiFixture('recipe-answer-suppe.json') },
    );
    expect(p.items[0]?.draft.source).toEqual({ kind: 'photo' });
    const image = requests[0]?.parts.find((part) => part.type === 'image');
    expect(image?.type === 'image' && image.mime).toBe('image/jpeg');
    expect(image?.type === 'image' && image.base64.length).toBeLessThan(
      Buffer.from(jpeg).toString('base64').length,
    );
    const broken = await preview({
      kind: 'photos',
      images: [{ mime: 'image/png', base64: Buffer.from('GIF89a').toString('base64') }],
    });
    expect(broken.preview.findings).toEqual([
      { level: 'error', path: 'images.0', code: 'bad-image', params: { index: 0 } },
    ]);
  });
});

describe('files', () => {
  const mela = (id: string, title: string) =>
    bytes(JSON.stringify({ id, title, yield: '2', ingredients: '200 g Mehl\n1 Ei' }));

  it('reads a Mela collection with three recipes', async () => {
    const zip = makeZip([
      { name: 'a.melarecipe', data: mela('a', 'Erfundenes A'), method: 8 },
      { name: 'b.melarecipe', data: mela('b', 'Erfundenes B'), method: 8 },
      { name: 'c.melarecipe', data: mela('c', 'Erfundenes C'), method: 0 },
    ]);
    const { preview: p, requests } = await preview({
      kind: 'file',
      name: 'sammlung.melarecipes',
      bytes: zip,
    });
    expect(requests).toHaveLength(0);
    expect(p.items.map((i) => [i.draft.title, i.status])).toEqual([
      ['Erfundenes A', 'new'],
      ['Erfundenes B', 'new'],
      ['Erfundenes C', 'new'],
    ]);
    expect(p.items[0]?.matches.map((m) => m.via)).toEqual(['rule', 'rule']);
  });

  it('drops id and status of an exchange file and marks a second entry with the same key', async () => {
    const recipe = {
      id: '00000000-0000-4000-8000-000000000099',
      status: 'approved',
      title: 'Erfundener Eintopf',
      basis: { kind: 'person' },
      ingredients: [{ amount: 50, unit: 'g', name: 'Linsen', foodId: 'linsen' }],
      steps: ['Kochen.'],
      tags: [],
      source: { kind: 'editor', key: 'eintopf' },
      reviewNotes: [],
    };
    const file = bytes(
      JSON.stringify({
        format: 'smutje.recipes',
        version: 1,
        recipes: [recipe, { ...recipe, id: undefined }],
      }),
    );
    const { preview: p } = await preview({ kind: 'file', name: 'export.json', bytes: file });
    expect(p.items[0]?.draft).not.toHaveProperty('status');
    expect(p.items[0]?.draft).not.toHaveProperty('id');
    expect(p.items[0]?.matches[0]).toMatchObject({ foodId: 'linsen', via: 'source' });
    expect(p.items[1]?.draft.reviewNotes).toEqual([{ path: 'source.key', code: 'duplicate' }]);
  });

  it('refuses other file types', async () => {
    const { preview: p } = await preview({
      kind: 'file',
      name: 'rezept.pdf',
      bytes: bytes('%PDF'),
    });
    expect(p.findings).toEqual([{ level: 'error', path: 'file', code: 'bad-file' }]);
  });
});
