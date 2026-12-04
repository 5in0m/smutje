// Tests the API client: checked answers, error codes, network errors (ADR-003).
import { describe, expect, it } from 'vitest';
import { setupStatusSchema } from '../../domain/contract/auth.ts';
import { getJson, sendBytes, sendJson } from './client.ts';

const answer =
  (status: number, body?: unknown): typeof fetch =>
  () =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

describe('getJson', () => {
  it('returns a checked value', async () => {
    expect(await getJson('/api/setup', setupStatusSchema, answer(200, { needed: true }))).toEqual({
      ok: true,
      value: { needed: true },
    });
  });

  it('refuses an answer that does not fit the schema', async () => {
    expect(await getJson('/api/setup', setupStatusSchema, answer(200, { needed: 'ja' }))).toEqual({
      ok: false,
      status: 200,
      error: 'bad-response',
    });
  });

  it('passes on error codes and the waiting time', async () => {
    expect(
      await getJson(
        '/x',
        setupStatusSchema,
        answer(429, { error: 'too-many', retryAfterSeconds: 61 }),
      ),
    ).toEqual({
      ok: false,
      status: 429,
      error: 'too-many',
      retryAfterSeconds: 61,
      body: { error: 'too-many', retryAfterSeconds: 61 },
    });
    const findings = [{ level: 'error', path: 'title', code: 'too_small' }];
    expect(
      await getJson('/x', setupStatusSchema, answer(422, { error: 'invalid', findings })),
    ).toEqual({ ok: false, status: 422, error: 'invalid', body: { error: 'invalid', findings } });
    expect(await getJson('/x', setupStatusSchema, answer(500))).toEqual({
      ok: false,
      status: 500,
      error: 'unknown',
    });
  });

  it('reports a network error as status 0', async () => {
    const offline: typeof fetch = () => Promise.reject(new TypeError('offline'));
    expect(await getJson('/x', setupStatusSchema, offline)).toEqual({
      ok: false,
      status: 0,
      error: 'network',
    });
  });
});

describe('sendJson', () => {
  it('sends JSON and accepts 204 without a schema', async () => {
    let sent: RequestInit | undefined;
    const spy: typeof fetch = (_path, init) => {
      sent = init;
      return answer(204)('/api/logout');
    };
    expect(await sendJson('POST', '/api/logout', {}, undefined, spy)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(sent).toMatchObject({
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

describe('sendBytes', () => {
  it('sends the bytes as octet-stream and checks the answer', async () => {
    let sent: RequestInit | undefined;
    const spy: typeof fetch = (_path, init) => {
      sent = init;
      return answer(200, { needed: false })('/api/import/file');
    };
    const body = new Blob([new Uint8Array([1, 2, 3])]);
    expect(await sendBytes('/api/import/file?name=a.json', body, setupStatusSchema, spy)).toEqual({
      ok: true,
      value: { needed: false },
    });
    expect(sent).toMatchObject({
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/octet-stream' },
    });
  });
});
