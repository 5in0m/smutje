// Tests runAiTask with an invented client: refusals in order without a call, success, wrong answers, cost and budget (ADR-005, ADR-029).
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { AiTask } from '../domain/ai/task.ts';
import type { AiClient, AiReply, AiRequest, AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAiUsageStore } from '../storage/sqlite/ai-usage-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { connectionTestTask, MAX_IMAGE_BYTES, runAiTask } from './ai.ts';
import { refreshAiModels, setAiBudget, setAiKey, setAiModel } from './ai-config.ts';
import type { CommandContext } from './context.ts';

const NOW = '2026-11-21T10:00:00.000Z';
const ctx: CommandContext = { by: 'crew', now: NOW, newId: () => 'unused' };
const okReply: AiReply = {
  ok: true,
  content: '{"ok": true}',
  costMicroUsd: 1350,
  inputTokens: 6000,
  outputTokens: 1500,
};

function fakeClient(reply: AiReply, json: unknown = { data: [] }) {
  const requests: AiRequest[] = [];
  const client: AiClient = {
    complete(request) {
      requests.push(request);
      return Promise.resolve(reply);
    },
    listModels: () => Promise.resolve({ ok: true, json }),
  };
  return { client, requests };
}

let store: DocumentStore;
let usage: AiUsageStore;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  usage = createAiUsageStore(db);
});

const run = <T>(client: AiClient, task: AiTask<T>) =>
  runAiTask({ store, usage, client, now: NOW }, task);

const withImage = (base64: string, count = 1): AiTask<{ ok: true }> => ({
  ...connectionTestTask,
  parts: Array.from({ length: count }, () => ({
    type: 'image' as const,
    mime: 'image/png' as const,
    base64,
  })),
});

describe('runAiTask refusals', () => {
  it('refuses in the order off, no-key, no-model, budget, no-images, too-large without calling', async () => {
    const { client, requests } = fakeClient(okReply, {
      data: [{ id: 'erfunden/nur-text', architecture: { input_modalities: ['text'] } }],
    });
    const reasons: unknown[] = [];
    const step = async <T>(task: AiTask<T>) => {
      reasons.push(await run(client, task));
    };

    setAiBudget(store, ctx, 'admin', { eur: 0 });
    await step(connectionTestTask);
    setAiBudget(store, ctx, 'admin', { eur: 1 });
    await step(connectionTestTask);
    setAiKey(store, ctx, 'admin', { key: 'sk-erfunden-0123456789' });
    await refreshAiModels(store, client, ctx, 'admin');
    await step(connectionTestTask);
    setAiModel(store, ctx, 'admin', { modelId: 'erfunden/nur-text' });
    usage.add('2026-11', 1_000_000);
    await step(connectionTestTask);
    setAiBudget(store, ctx, 'admin', { eur: 2 });
    await step(withImage('AAAA'));
    setAiModel(store, ctx, 'admin', { modelId: 'erfunden/nur-text', images: true });
    await step(withImage('AAAA', 5));

    expect(reasons).toEqual(
      ['off', 'no-key', 'no-model', 'budget', 'no-images', 'too-large'].map((reason) => ({
        ok: false,
        reason,
        costMicroUsd: 0,
      })),
    );
    expect(requests).toHaveLength(0);
  });

  it('refuses too much text and an image over 5 MB', async () => {
    setAiKey(store, ctx, 'admin', { key: 'sk-erfunden-0123456789' });
    const { client, requests } = fakeClient(okReply);
    const longText: AiTask<{ ok: true }> = {
      ...connectionTestTask,
      parts: [
        { type: 'text', text: 'a'.repeat(60_000) },
        { type: 'text', text: 'b'.repeat(40_001) },
      ],
    };
    expect(await run(client, longText)).toMatchObject({ reason: 'too-large' });
    const bigImage = 'A'.repeat(Math.ceil((MAX_IMAGE_BYTES + 1) / 3) * 4);
    expect(await run(client, withImage(bigImage))).toMatchObject({ reason: 'too-large' });
    expect(requests).toHaveLength(0);
  });
});

describe('runAiTask calls', () => {
  beforeEach(() => {
    setAiKey(store, ctx, 'admin', { key: 'sk-erfunden-0123456789' });
  });

  it('answers the checked value and counts the cost', async () => {
    const { client, requests } = fakeClient(okReply);
    expect(await run(client, connectionTestTask)).toEqual({
      ok: true,
      value: { ok: true },
      costMicroUsd: 1350,
    });
    expect(usage.get('2026-11')).toEqual({ calls: 1, costMicroUsd: 1350 });
    expect(requests[0]).toMatchObject({
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'anthropic/claude-haiku-5.5',
      schemaName: 'connection-test',
      maxOutputTokens: 20,
      jsonSchema: {
        type: 'object',
        properties: { ok: { type: 'boolean', const: true } },
        required: ['ok'],
        additionalProperties: false,
      },
    });
    expect(requests[0]?.jsonSchema).not.toHaveProperty('$schema');
  });

  it('counts the cost of an answer that does not fit the schema and refuses it', async () => {
    for (const content of ['{"ok": false}', 'kein JSON']) {
      const { client } = fakeClient({ ...okReply, content });
      expect(await run(client, connectionTestTask)).toEqual({
        ok: false,
        reason: 'bad-answer',
        costMicroUsd: 1350,
      });
    }
    expect(usage.get('2026-11')).toEqual({ calls: 2, costMicroUsd: 2700 });
  });

  it('reckons the cost from tokens when the provider gives none', async () => {
    const { client } = fakeClient({ ...okReply, costMicroUsd: undefined });
    expect(await run(client, connectionTestTask)).toMatchObject({ costMicroUsd: 1350 });
  });

  it('hands on a failure of the client without counting', async () => {
    const { client } = fakeClient({ ok: false, reason: 'timeout' });
    expect(await run(client, connectionTestTask)).toEqual({
      ok: false,
      reason: 'timeout',
      costMicroUsd: 0,
    });
    expect(usage.get('2026-11').calls).toBe(0);
  });

  it('refuses the next call once the budget is reached exactly', async () => {
    setAiBudget(store, ctx, 'admin', { eur: 0.01 });
    const { client, requests } = fakeClient({ ...okReply, costMicroUsd: 10_000 });
    expect((await run(client, connectionTestTask)).ok).toBe(true);
    expect(await run(client, connectionTestTask)).toEqual({
      ok: false,
      reason: 'budget',
      costMicroUsd: 0,
    });
    expect(requests).toHaveLength(1);
  });

  it('never repeats on its own', async () => {
    const { client, requests } = fakeClient({ ok: false, reason: 'http' });
    await run(client, connectionTestTask);
    expect(requests).toHaveLength(1);
  });

  it('takes a typed value from a richer schema', async () => {
    const task: AiTask<{ title: string; minutes: number | null }> = {
      ...connectionTestTask,
      name: 'recipe-from-text',
      schema: z.strictObject({ title: z.string(), minutes: z.number().nullable() }),
    };
    const { client } = fakeClient({ ...okReply, content: '{"title":"Suppe","minutes":null}' });
    expect(await run(client, task)).toMatchObject({
      ok: true,
      value: { title: 'Suppe', minutes: null },
    });
  });
});
