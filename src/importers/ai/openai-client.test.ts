// Tests the AI client with an invented fetch and the invented answers in fixtures/; never calls a real AI (ADR-029).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseModelList } from '../../domain/ai/models.ts';
import type { AiRequest } from '../../domain/ports.ts';
import type { SafeFetchOptions, SafeFetchResult, safeFetch } from '../fetch/safe-fetch.ts';
import { createAiClient } from './openai-client.ts';

const KEY = 'sk-erfunden-0123456789abcdef';

function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
}

interface Call {
  url: string;
  options: SafeFetchOptions;
}

function fakeFetch(result: SafeFetchResult): { fetch: typeof safeFetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: typeof safeFetch = (url, options) => {
    calls.push({ url, options });
    return Promise.resolve(result);
  };
  return { fetch, calls };
}

const answer = (status: number, name: string): SafeFetchResult => ({
  ok: true,
  status,
  url: 'https://openrouter.ai/api/v1/chat/completions',
  contentType: 'application/json',
  body: fixture(name),
});

const request = (baseUrl: string): AiRequest => ({
  baseUrl,
  key: KEY,
  model: 'erfunden/klein-mit-bildern',
  system: 'Reply with JSON.',
  parts: [
    { type: 'text', text: 'Hallo' },
    { type: 'image', mime: 'image/jpeg', base64: 'AAAA' },
  ],
  jsonSchema: { type: 'object' },
  schemaName: 'connection-test',
  maxOutputTokens: 20,
});

function sentBody(calls: Call[]): Record<string, unknown> {
  return JSON.parse(calls[0]?.options.body ?? '{}') as Record<string, unknown>;
}

describe('complete', () => {
  it('sends a strict JSON schema, the image as data URL and no temperature', async () => {
    const { fetch, calls } = fakeFetch(answer(200, 'completion-ok.json'));
    await createAiClient({ fetch }).complete(request('https://openrouter.ai/api/v1'));
    expect(calls[0]?.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(calls[0]?.options).toMatchObject({
      method: 'POST',
      allowHttp: false,
      maxRedirects: 0,
      timeoutMs: 60_000,
      maxBytes: 2_000_000,
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    });
    const body = sentBody(calls);
    expect(body).toMatchObject({
      model: 'erfunden/klein-mit-bildern',
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'connection-test', strict: true, schema: { type: 'object' } },
      },
      max_tokens: 20,
      messages: [
        { role: 'system', content: 'Reply with JSON.' },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Hallo' },
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
          ],
        },
      ],
    });
    expect(body).not.toHaveProperty('temperature');
  });

  it('asks OpenRouter only for providers without data collection', async () => {
    const router = fakeFetch(answer(200, 'completion-ok.json'));
    await createAiClient({ fetch: router.fetch }).complete(
      request('https://openrouter.ai/api/v1/'),
    );
    expect(sentBody(router.calls)['provider']).toEqual({ data_collection: 'deny' });

    const other = fakeFetch(answer(200, 'completion-ok.json'));
    await createAiClient({ fetch: other.fetch }).complete(request('https://example.invalid/v1'));
    expect(other.calls[0]?.url).toBe('https://example.invalid/v1/chat/completions');
    expect(sentBody(other.calls)).not.toHaveProperty('provider');
  });

  it('reads content, tokens and the cost in micro-dollars', async () => {
    const { fetch } = fakeFetch(answer(200, 'completion-ok.json'));
    expect(
      await createAiClient({ fetch }).complete(request('https://openrouter.ai/api/v1')),
    ).toEqual({
      ok: true,
      content: '{"ok": true}',
      costMicroUsd: 1350,
      inputTokens: 6000,
      outputTokens: 1500,
    });
  });

  it('leaves the cost open without usage', async () => {
    const { fetch } = fakeFetch(answer(200, 'completion-no-usage.json'));
    expect(await createAiClient({ fetch }).complete(request('https://example.invalid/v1'))).toEqual(
      {
        ok: true,
        content: '{"ok": true}',
        costMicroUsd: undefined,
        inputTokens: 0,
        outputTokens: 0,
      },
    );
  });

  it('turns 401 into http', async () => {
    const { fetch } = fakeFetch(answer(401, 'completion-error-401.json'));
    expect(
      await createAiClient({ fetch }).complete(request('https://openrouter.ai/api/v1')),
    ).toEqual({ ok: false, reason: 'http' });
  });

  it('turns broken JSON and an empty content into bad-answer', async () => {
    const broken: SafeFetchResult = {
      ok: true,
      status: 200,
      url: 'x',
      contentType: 'application/json',
      body: new TextEncoder().encode('{"choices": ['),
    };
    const empty: SafeFetchResult = {
      ...broken,
      body: new TextEncoder().encode('{"choices":[{"message":{"content":null}}]}'),
    };
    for (const result of [broken, empty]) {
      const { fetch } = fakeFetch(result);
      expect(
        await createAiClient({ fetch }).complete(request('https://openrouter.ai/api/v1')),
      ).toEqual({ ok: false, reason: 'bad-answer' });
    }
  });

  it.each<[SafeFetchResult, string]>([
    [{ ok: false, reason: 'timeout' }, 'timeout'],
    [{ ok: false, reason: 'too-large' }, 'too-large'],
    [{ ok: false, reason: 'blocked-address' }, 'blocked-address'],
    [{ ok: false, reason: 'bad-url' }, 'blocked-address'],
    [{ ok: false, reason: 'network' }, 'http'],
    [{ ok: false, reason: 'too-many-redirects' }, 'http'],
    [{ ok: false, reason: 'bad-encoding' }, 'bad-answer'],
  ])('maps fetch failure %j to %s', async (result, reason) => {
    const { fetch } = fakeFetch(result);
    expect(
      await createAiClient({ fetch }).complete(request('https://openrouter.ai/api/v1')),
    ).toEqual({ ok: false, reason });
  });
});

describe('listModels', () => {
  it('fetches the list with the key and hands on the JSON', async () => {
    const { fetch, calls } = fakeFetch(answer(200, 'models-openrouter.json'));
    const result = await createAiClient({ fetch }).listModels('https://openrouter.ai/api/v1', KEY);
    expect(calls[0]?.url).toBe('https://openrouter.ai/api/v1/models');
    expect(calls[0]?.options).toMatchObject({
      method: 'GET',
      allowHttp: false,
      timeoutMs: 10_000,
      maxBytes: 5_000_000,
      headers: { Authorization: `Bearer ${KEY}` },
    });
    expect(result.ok).toBe(true);
  });

  it('answers http for a status other than 200', async () => {
    const { fetch } = fakeFetch(answer(401, 'completion-error-401.json'));
    expect(await createAiClient({ fetch }).listModels('https://openrouter.ai/api/v1', KEY)).toEqual(
      { ok: false, reason: 'http' },
    );
  });
});

describe('models-openrouter.json', () => {
  const models = parseModelList(
    JSON.parse(new TextDecoder().decode(fixture('models-openrouter.json'))),
  );

  it('keeps 4 models; the one without structured outputs is missing', () => {
    expect(models.map((model) => model.id)).toEqual([
      'erfunden/preis-unbekannt',
      'erfunden/klein-mit-bildern',
      'erfunden/nur-text',
      'erfunden/teuer-mit-bildern',
    ]);
  });

  it('knows images and unknown prices', () => {
    const byId = new Map(models.map((model) => [model.id, model]));
    expect(byId.get('erfunden/nur-text')?.images).toBe(false);
    expect(byId.get('erfunden/klein-mit-bildern')).toMatchObject({
      images: true,
      priceKnown: true,
      inputMicroUsdPerMTok: 100000,
      outputMicroUsdPerMTok: 500000,
    });
    expect(byId.get('erfunden/preis-unbekannt')?.priceKnown).toBe(false);
  });
});
