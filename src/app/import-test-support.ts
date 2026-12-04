// Test helper for the import: store with the default foods, invented AI client and page fetcher; never calls a real AI or page (ADR-031).
import { readFileSync } from 'node:fs';
import type {
  AiClient,
  AiRequest,
  AiUsageStore,
  DocumentStore,
  PageFetcher,
} from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAiUsageStore } from '../storage/sqlite/ai-usage-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { setAiKey } from './ai-config.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';

export const NOW = '2026-11-21T10:00:00.000Z';

export function testContext(by = 'crew'): CommandContext {
  let ids = 0;
  return {
    by,
    now: NOW,
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
  };
}

export function importStore(): { store: DocumentStore; usage: AiUsageStore } {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  seedFoods(store, testContext('system'));
  return { store, usage: createAiUsageStore(db) };
}

/** With a key the default model and budget switch the AI on. */
export function switchAiOn(store: DocumentStore): void {
  setAiKey(store, testContext(), 'admin', { key: 'sk-erfunden-0123456789' });
}

export const aiFixture = (name: string): string =>
  readFileSync(new URL(`../importers/ai/fixtures/${name}`, import.meta.url), 'utf8');

export const pageFixture = (name: string): string =>
  readFileSync(new URL(`../importers/link/fixtures/${name}`, import.meta.url), 'utf8');

/**
 * Recipe tasks get `recipeAnswer`; `match-foods` answers every asked name with the food in
 * `matchAnswers` (or null). Every request is kept.
 */
export function fakeAiClient(
  options: { recipeAnswer?: string; matchAnswers?: Readonly<Record<string, string>> } = {},
) {
  const requests: AiRequest[] = [];
  const client: AiClient = {
    complete(request) {
      requests.push(request);
      let content = options.recipeAnswer ?? '{}';
      if (request.schemaName === 'match-foods') {
        const last = request.parts.at(-1);
        const names = last?.type === 'text' ? last.text.split('\n').slice(1) : [];
        const matches = names.map((name) => ({ name, food: options.matchAnswers?.[name] ?? null }));
        content = JSON.stringify({ matches });
      }
      return Promise.resolve({
        ok: true,
        content,
        costMicroUsd: 1000,
        inputTokens: 100,
        outputTokens: 100,
      });
    },
    listModels: () => Promise.resolve({ ok: true, json: { data: [] } }),
  };
  return { client, requests };
}

/** Every address answers the HTML of `pages[url]`, others fail with `http`. */
export function fakePages(pages: Readonly<Record<string, string>>) {
  const asked: string[] = [];
  const fetcher: PageFetcher = {
    fetchPage(url) {
      asked.push(url);
      const html = pages[url];
      return Promise.resolve(
        html === undefined ? { ok: false, reason: 'http' } : { ok: true, url, html },
      );
    },
  };
  return { fetcher, asked };
}
