// Tests the import from the shortcut with an invented AI client and page fetcher: saved, known, saved without AI, failed (ADR-031, ADR-032).
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { sampleJpeg } from '../importers/image/test-images.ts';
import {
  fakeAiClient,
  fakePages,
  importStore,
  NOW,
  pageFixture,
  testContext,
} from './import-test-support.ts';
import type { ImportSource } from './import-preview.ts';
import { readAllRecipes } from './recipes.ts';
import { importFromShortcut, shortcutReason } from './shortcut-import.ts';

const LINK = 'https://rezepte.example/linsensuppe';

let store: DocumentStore;
let usage: AiUsageStore;

beforeEach(() => {
  ({ store, usage } = importStore());
});

function run(source: ImportSource) {
  const deps = {
    store,
    usage,
    client: fakeAiClient().client,
    pages: fakePages({ [LINK]: pageFixture('einfach.html') }).fetcher,
    now: NOW,
  };
  return importFromShortcut(deps, testContext('00000000-0000-4000-8000-0000000000aa'), source);
}

const recipes = () => readAllRecipes(store).recipes.map((entry) => entry.recipe);

describe('importFromShortcut', () => {
  it('saves a link with JSON-LD for review', async () => {
    const answer = await run({ kind: 'link', url: LINK });
    expect(answer).toEqual({
      status: 'saved',
      message: 'Gespeichert: Erfundene Linsensuppe. Es wartet in Smutje unter „Zu prüfen“.',
      title: 'Erfundene Linsensuppe',
      recipeId: '00000000-0000-4000-8000-000000000001',
    });
    expect(recipes()).toMatchObject([
      { id: answer.recipeId, title: 'Erfundene Linsensuppe', status: 'review' },
    ]);
  });

  it('knows the same link the second time and writes nothing', async () => {
    const first = await run({ kind: 'link', url: LINK });
    const before = store.lastSeq();
    expect(await run({ kind: 'link', url: `${LINK}?utm_source=x` })).toEqual({
      status: 'known',
      message: 'Schon in Smutje: Erfundene Linsensuppe.',
      title: 'Erfundene Linsensuppe',
      recipeId: first.recipeId,
    });
    expect(store.lastSeq()).toBe(before);
    expect(recipes()).toHaveLength(1);
  });

  it('saves a text without AI and asks to complete it', async () => {
    const answer = await run({ kind: 'text', text: 'Omas Kuchen\n200 g Mehl' });
    expect(answer).toMatchObject({
      status: 'saved',
      message: 'Gespeichert ohne KI: Omas Kuchen. Bitte in Smutje vervollständigen.',
      title: 'Omas Kuchen',
    });
    expect(recipes()).toMatchObject([{ title: 'Omas Kuchen', status: 'review' }]);
  });

  it('saves no photo without AI', async () => {
    const base64 = Buffer.from(sampleJpeg()).toString('base64');
    expect(await run({ kind: 'photos', images: [{ mime: 'image/jpeg', base64 }] })).toEqual({
      status: 'failed',
      message: 'Nicht gespeichert. Fotos gehen nur mit KI, und die KI ist gerade nicht verfügbar.',
      title: null,
      recipeId: null,
    });
    expect(recipes()).toEqual([]);
  });

  it('refuses a bad link and a broken photo with their reason', async () => {
    expect(await run({ kind: 'link', url: 'kein link' })).toMatchObject({
      status: 'failed',
      message: 'Nicht gespeichert. Der Link ist ungültig.',
    });
    const gif = Buffer.from('GIF89a').toString('base64');
    expect(
      await run({ kind: 'photos', images: [{ mime: 'image/png', base64: gif }] }),
    ).toMatchObject({
      status: 'failed',
      message: 'Nicht gespeichert. Ein Foto ließ sich nicht lesen.',
    });
    expect(recipes()).toEqual([]);
  });
});

describe('shortcutReason', () => {
  it.each([
    ['bad-url', 'link', 'bad-url'],
    ['blocked-address', 'link', 'blocked-address'],
    ['timeout', 'link', 'timeout'],
    ['too-large', 'text', 'too-large'],
    ['bad-image', 'photos', 'bad-image'],
    ['no-key', 'photos', 'photos-need-ai'],
    ['budget', 'photos', 'photos-need-ai'],
    ['http', 'link', 'other'],
    ['empty', 'text', 'other'],
    [undefined, 'photos', 'other'],
  ] as const)('%s from %s → %s', (code, kind, reason) => {
    expect(shortcutReason(code, kind)).toBe(reason);
  });
});
