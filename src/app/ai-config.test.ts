// Tests the AI settings: admin only, address rules, model list and choice, budget, key never in an answer, encrypted at rest (ADR-029).
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_AI_BASE_URL, DEFAULT_AI_MODEL } from '../domain/ai/config.ts';
import type { AiClient, AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAiUsageStore } from '../storage/sqlite/ai-usage-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import {
  deleteAiKey,
  getAiConfig,
  getAiStatus,
  refreshAiModels,
  setAiBudget,
  setAiPlanning,
  setAiEndpoint,
  setAiKey,
  setAiModel,
} from './ai-config.ts';
import type { CommandContext } from './context.ts';
import { getSettings } from './settings.ts';
import { NOT_UNDOABLE, undoTx } from './undo.ts';

const KEY = 'sk-erfunden-geheim-0123456789';
const NOW = '2026-11-21T10:00:00.000Z';

const listJson = {
  data: [
    {
      id: 'erfunden/klein',
      name: 'Klein',
      pricing: { prompt: '0.0000001', completion: '0.0000005' },
      architecture: { input_modalities: ['text', 'image'] },
    },
    { id: 'erfunden/ohne-preis', name: 'Ohne Preis' },
  ],
};

const client = (json: unknown = listJson): AiClient => ({
  complete: () => Promise.reject(new Error('not used')),
  listModels: () => Promise.resolve({ ok: true, json }),
});

let db: DatabaseSync;
let store: DocumentStore;
let usage: AiUsageStore;
const ctx: CommandContext = { by: 'crew', now: NOW, newId: () => 'unused' };

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  usage = createAiUsageStore(db);
});

describe('roles', () => {
  it('answers forbidden for a member on every change and writes nothing', async () => {
    expect(setAiEndpoint(store, ctx, 'member', { baseUrl: DEFAULT_AI_BASE_URL })).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(setAiKey(store, ctx, 'member', { key: KEY }).ok).toBe(false);
    expect(deleteAiKey(store, ctx, 'member')).toEqual({ ok: false, reason: 'forbidden' });
    expect(await refreshAiModels(store, client(), ctx, 'member')).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(setAiModel(store, ctx, 'member', { modelId: DEFAULT_AI_MODEL })).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(setAiBudget(store, ctx, 'member', { eur: 10 })).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(setAiPlanning(store, ctx, 'member', { on: true })).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(store.lastSeq()).toBe(0);
  });
});

describe('setAiEndpoint', () => {
  it.each([
    'http://example.invalid/v1',
    'https://nutzer:pw@example.invalid/v1',
    'https://nutzer@example.invalid/v1',
    'https://example.invalid/v1#x',
    'https://example.invalid/v1?x=1',
  ])('rejects %s', (baseUrl) => {
    expect(setAiEndpoint(store, ctx, 'admin', { baseUrl })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });

  it('drops the model list and the choice, but keeps the key', async () => {
    setAiKey(store, ctx, 'admin', { key: KEY });
    await refreshAiModels(store, client(), ctx, 'admin');
    setAiModel(store, ctx, 'admin', { modelId: 'erfunden/klein' });
    expect(getAiConfig(store, usage, NOW).models).toHaveLength(2);

    expect(setAiEndpoint(store, ctx, 'admin', { baseUrl: 'https://example.invalid/v1' }).ok).toBe(
      true,
    );
    const config = getAiConfig(store, usage, NOW);
    expect(config).toMatchObject({
      baseUrl: 'https://example.invalid/v1',
      keySet: true,
      modelId: DEFAULT_AI_MODEL,
      models: [],
    });
    expect(config.fetchedAt).toBeUndefined();
  });
});

describe('getAiConfig and getAiStatus', () => {
  it('starts with the defaults and no key', () => {
    expect(getAiConfig(store, usage, NOW)).toEqual({
      baseUrl: DEFAULT_AI_BASE_URL,
      keySet: false,
      modelId: DEFAULT_AI_MODEL,
      models: [],
      budgetEur: 5,
      spentMicroUsd: 0,
      calls: 0,
      month: '2026-11',
      aiPlanning: false,
    });
    expect(getAiStatus(store, usage, NOW)).toEqual({
      enabled: false,
      reason: 'no-key',
      images: true,
      budgetEur: 5,
      spentMicroUsd: 0,
      month: '2026-11',
    });
  });

  it('never gives the key, only a hint', () => {
    setAiKey(store, ctx, 'admin', { key: KEY });
    const config = getAiConfig(store, usage, NOW);
    expect(config.keyHint).toBe('…6789');
    expect(JSON.stringify(config)).not.toContain(KEY);
    expect(JSON.stringify(getAiStatus(store, usage, NOW))).not.toContain(KEY);
  });

  it('keeps the settings encrypted in the file', async () => {
    setAiKey(store, ctx, 'admin', { key: KEY });
    await refreshAiModels(store, client(), ctx, 'admin');
    setAiModel(store, ctx, 'admin', { modelId: 'erfunden/klein' });
    setAiEndpoint(store, ctx, 'admin', { baseUrl: 'https://example.invalid/v1' });
    const rows = db.prepare("SELECT data FROM documents WHERE kind = 'ai-config'").all();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(String(row['data'])).toMatch(/^enc1\./);
    const changes = db.prepare("SELECT before, after FROM changes WHERE kind = 'ai-config'").all();
    const logged = changes
      .flatMap((row) => [row['before'], row['after']])
      .filter((v) => v !== null);
    for (const value of logged) expect(String(value)).toMatch(/^enc1\./);
  });

  it('names the first reason in the order off, no-key, no-model, budget', async () => {
    setAiBudget(store, ctx, 'admin', { eur: 0 });
    expect(getAiStatus(store, usage, NOW).reason).toBe('off');
    setAiBudget(store, ctx, 'admin', { eur: 1 });
    expect(getAiStatus(store, usage, NOW).reason).toBe('no-key');
    setAiKey(store, ctx, 'admin', { key: KEY });
    expect(getAiStatus(store, usage, NOW)).toMatchObject({ enabled: true });
    // A fetched list without the default model makes the choice unknown.
    await refreshAiModels(store, client(), ctx, 'admin');
    expect(getAiStatus(store, usage, NOW).reason).toBe('no-model');
    setAiModel(store, ctx, 'admin', { modelId: 'erfunden/ohne-preis' });
    expect(getAiStatus(store, usage, NOW)).toMatchObject({ enabled: true, images: false });
    usage.add('2026-11', 1_000_000);
    expect(getAiStatus(store, usage, NOW).reason).toBe('budget');
    expect(getAiStatus(store, usage, '2026-12-01T00:00:00.000Z').enabled).toBe(true);
  });
});

describe('setAiKey and deleteAiKey', () => {
  it('sets with the time of the command and deletes', () => {
    expect(setAiKey(store, ctx, 'admin', { key: '  ' }).ok).toBe(false);
    expect(setAiKey(store, ctx, 'admin', { key: KEY }).ok).toBe(true);
    expect(store.get('ai-config', 'key')?.data).toEqual({ key: KEY, setAt: NOW });
    expect(deleteAiKey(store, ctx, 'admin').ok).toBe(true);
    expect(getAiConfig(store, usage, NOW).keySet).toBe(false);
    expect(deleteAiKey(store, ctx, 'admin')).toEqual({ ok: false, reason: 'not-found' });
  });

  it('cannot be undone', () => {
    const set = setAiKey(store, ctx, 'admin', { key: KEY });
    if (!set.ok) throw new Error('set failed');
    expect(undoTx(store, ctx, set.value.tx)).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('refreshAiModels', () => {
  it('needs a key', async () => {
    expect(await refreshAiModels(store, client(), ctx, 'admin')).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ code: 'no-key' }],
    });
  });

  it('writes the list with the time of the command', async () => {
    setAiKey(store, ctx, 'admin', { key: KEY });
    expect(await refreshAiModels(store, client(), ctx, 'admin')).toMatchObject({
      ok: true,
      value: { count: 2 },
    });
    expect(getAiConfig(store, usage, NOW).fetchedAt).toBe(NOW);
  });

  it('names the failure of the provider and keeps an empty list out', async () => {
    setAiKey(store, ctx, 'admin', { key: KEY });
    const failing: AiClient = {
      ...client(),
      listModels: () => Promise.resolve({ ok: false, reason: 'http' }),
    };
    expect(await refreshAiModels(store, failing, ctx, 'admin')).toMatchObject({
      findings: [{ code: 'http' }],
    });
    expect(await refreshAiModels(store, client({ data: [] }), ctx, 'admin')).toMatchObject({
      findings: [{ code: 'no-models' }],
    });
    expect(store.get('ai-config', 'models')).toBeUndefined();
  });
});

describe('setAiModel', () => {
  it('takes only the default while there is no list', () => {
    expect(setAiModel(store, ctx, 'admin', { modelId: 'erfunden/klein' })).toMatchObject({
      findings: [{ code: 'not-in-list' }],
    });
    expect(setAiModel(store, ctx, 'admin', { modelId: DEFAULT_AI_MODEL }).ok).toBe(true);
    expect(
      setAiModel(store, ctx, 'admin', { modelId: DEFAULT_AI_MODEL, images: false }),
    ).toMatchObject({ findings: [{ code: 'no-models' }] });
  });

  it('takes a model from the list and sets prices and images in the same command', async () => {
    setAiKey(store, ctx, 'admin', { key: KEY });
    await refreshAiModels(store, client(), ctx, 'admin');
    expect(setAiModel(store, ctx, 'admin', { modelId: 'unbekannt/x' })).toMatchObject({
      findings: [{ code: 'not-in-list' }],
    });
    const result = setAiModel(store, ctx, 'admin', {
      modelId: 'erfunden/ohne-preis',
      inputMicroUsdPerMTok: 200000,
      images: true,
    });
    if (!result.ok) throw new Error('setAiModel failed');
    expect(store.changesOfTx(result.value.tx)).toHaveLength(2);
    const config = getAiConfig(store, usage, NOW);
    expect(config.modelId).toBe('erfunden/ohne-preis');
    expect(config.models.find((model) => model.id === 'erfunden/ohne-preis')).toEqual({
      id: 'erfunden/ohne-preis',
      name: 'Ohne Preis',
      inputMicroUsdPerMTok: 200000,
      outputMicroUsdPerMTok: 0,
      priceKnown: true,
      images: true,
    });
  });
});

describe('setAiBudget', () => {
  it('accepts 0 to 100 € with at most 2 decimals and keeps the other settings', () => {
    expect(setAiBudget(store, ctx, 'admin', { eur: 12.34 }).ok).toBe(true);
    expect(getSettings(store)).toMatchObject({ aiMonthlyBudgetEur: 12.34, soonDays: 3 });
    expect(setAiBudget(store, ctx, 'admin', { eur: 0.29 }).ok).toBe(true);
    for (const eur of [-1, 100.01, 1.234]) {
      expect(setAiBudget(store, ctx, 'admin', { eur }).ok).toBe(false);
    }
    expect(getSettings(store).aiMonthlyBudgetEur).toBe(0.29);
  });
});

describe('setAiPlanning', () => {
  it('switches „Planen mit KI“ and keeps the other settings; not undoable', () => {
    const result = setAiPlanning(store, ctx, 'admin', { on: true });
    expect(result.ok).toBe(true);
    expect(getSettings(store)).toMatchObject({ aiPlanning: true, soonDays: 3 });
    expect(getAiConfig(store, usage, NOW).aiPlanning).toBe(true);
    if (!result.ok) throw new Error('planning');
    expect(store.changesOfTx(result.value.tx)[0]?.command).toBe('settings.update');
    expect(NOT_UNDOABLE).toContain('settings.update');
    expect(setAiPlanning(store, ctx, 'admin', { on: 'ja' }).ok).toBe(false);
    expect(setAiPlanning(store, ctx, 'admin', { on: false }).ok).toBe(true);
    expect(getSettings(store).aiPlanning).toBe(false);
  });
});
