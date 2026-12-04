// Tests the AI endpoints over real HTTP with an invented client: roles, settings, test call, no key in any answer, no undo (ADR-029).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiConfigResponse, aiStatusResponse, aiTestResponse } from '../../domain/contract/ai.ts';
import type { AiClient, AiRequest } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const KEY = 'sk-erfunden-geheim-abcdef0123456789';
let server: Server;
let origin: string;
let adminCookie: string;
let memberCookie: string;
const requests: AiRequest[] = [];
const bodies: string[] = [];

const client: AiClient = {
  complete(request) {
    requests.push(request);
    return Promise.resolve({
      ok: true,
      content: '{"ok": true}',
      costMicroUsd: 42,
      inputTokens: 10,
      outputTokens: 5,
    });
  },
  listModels: () =>
    Promise.resolve({
      ok: true,
      json: {
        data: [
          {
            id: 'erfunden/klein',
            name: 'Klein',
            pricing: { prompt: '0.0000001', completion: '0.0000005' },
            architecture: { input_modalities: ['text', 'image'] },
          },
        ],
      },
    }),
};

const cookieOf = (response: Response) =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(8);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined, aiClient: client }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const json = { 'Content-Type': 'application/json' };
  const setup = await fetch(`${origin}/api/setup`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      setupCode: CODE,
      login: 'crew',
      name: 'Crew',
      password: 'erfundenes-passwort-1',
    }),
  });
  adminCookie = cookieOf(setup);
  const admin = data.accounts.findByLogin('crew');
  if (admin === undefined) throw new Error('no admin');
  const added = await data.auth.addAccount('matrose', 'Matrose', admin.id);
  if (!added.ok) throw new Error('no member');
  const login = await fetch(`${origin}/api/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ login: 'matrose', password: added.password }),
  });
  memberCookie = cookieOf(login);
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

async function call(
  method: string,
  path: string,
  cookie: string,
  body?: unknown,
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { Cookie: cookie };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  bodies.push(text);
  return { status: response.status, body: JSON.parse(text) as unknown };
}

const adminCalls: [string, string, unknown?][] = [
  ['GET', '/api/ai/config'],
  ['PUT', '/api/ai/endpoint', { baseUrl: 'https://openrouter.ai/api/v1' }],
  ['PUT', '/api/ai/key', { key: KEY }],
  ['DELETE', '/api/ai/key'],
  ['POST', '/api/ai/models/refresh', {}],
  ['PUT', '/api/ai/model', { modelId: 'erfunden/klein' }],
  ['PUT', '/api/ai/budget', { eur: 10 }],
  ['PUT', '/api/ai/planning', { on: true }],
  ['POST', '/api/ai/test', {}],
];

describe('AI over HTTP', () => {
  it('answers 401 without a session', async () => {
    for (const [method, path, body] of [['GET', '/api/ai/status'] as const, ...adminCalls]) {
      expect((await call(method, path, '', body)).status).toBe(401);
    }
  });

  it('answers 403 for a member on every admin route and writes nothing', async () => {
    for (const [method, path, body] of adminCalls) {
      expect(await call(method, path, memberCookie, body)).toEqual({
        status: 403,
        body: { error: 'forbidden' },
      });
    }
    expect(requests).toHaveLength(0);
    const status = await call('GET', '/api/ai/status', memberCookie);
    expect(status.status).toBe(200);
    expect(aiStatusResponse.parse(status.body)).toMatchObject({ enabled: false, reason: 'no-key' });
  });

  it('lets admin set key, list, model and budget and run the test', async () => {
    expect((await call('PUT', '/api/ai/key', adminCookie, { key: KEY })).status).toBe(200);
    const refreshed = await call('POST', '/api/ai/models/refresh', adminCookie, {});
    expect(refreshed.status).toBe(200);
    expect(aiConfigResponse.parse(refreshed.body).models).toHaveLength(1);
    expect(
      (await call('PUT', '/api/ai/model', adminCookie, { modelId: 'erfunden/klein' })).status,
    ).toBe(200);
    const budget = await call('PUT', '/api/ai/budget', adminCookie, { eur: 10 });
    expect(aiConfigResponse.parse(budget.body)).toMatchObject({
      keySet: true,
      keyHint: '…6789',
      modelId: 'erfunden/klein',
      budgetEur: 10,
    });
    const planning = await call('PUT', '/api/ai/planning', adminCookie, { on: true });
    expect(aiConfigResponse.parse(planning.body).aiPlanning).toBe(true);
    const test = await call('POST', '/api/ai/test', adminCookie, {});
    expect(aiTestResponse.parse(test.body)).toEqual({ ok: true });
    expect(requests.at(-1)).toMatchObject({ key: KEY, model: 'erfunden/klein' });
    const config = aiConfigResponse.parse((await call('GET', '/api/ai/config', adminCookie)).body);
    expect(config).toMatchObject({ calls: 1, spentMicroUsd: 42 });
    const status = aiStatusResponse.parse((await call('GET', '/api/ai/status', memberCookie)).body);
    expect(status).toMatchObject({ enabled: true, images: true, spentMicroUsd: 42 });
  });

  it('answers 400 for a wrong body and 422 for a bad address', async () => {
    expect((await call('PUT', '/api/ai/key', adminCookie, { schluessel: KEY })).status).toBe(400);
    const bad = await call('PUT', '/api/ai/endpoint', adminCookie, {
      baseUrl: 'http://example.invalid',
    });
    expect(bad.status).toBe(422);
  });

  it('cannot undo setting the key, not even as admin', async () => {
    const changes = (await call('GET', '/api/changes?since=0', memberCookie)).body as {
      changes: { tx: number; command: string }[];
    };
    const tx = changes.changes.find((change) => change.command === 'ai.key')?.tx;
    expect(tx).toBeDefined();
    expect((await call('POST', '/api/undo', memberCookie, { tx })).status).toBe(404);
    expect((await call('POST', '/api/undo', adminCookie, { tx })).status).toBe(404);
  });

  it('deletes the key', async () => {
    const deleted = await call('DELETE', '/api/ai/key', adminCookie);
    expect(aiConfigResponse.parse(deleted.body).keySet).toBe(false);
    expect((await call('DELETE', '/api/ai/key', adminCookie)).status).toBe(404);
  });

  it('never sends the key in any answer', () => {
    expect(bodies.length).toBeGreaterThan(20);
    for (const body of bodies) expect(body).not.toContain(KEY);
  });
});
