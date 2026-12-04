// Tests the endpoints of the shortcut „Einkauf nach Erinnerungen“ over real HTTP: key `reminders` and session work, other keys do not; only planned lines, no price, product or name; checked keys are bought once (T8, ADR-025, ADR-032).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCurrentList } from '../../app/shopping.ts';
import { createKeyResponse } from '../../domain/contract/keys.ts';
import {
  remindersCheckedResponse,
  remindersListResponse,
} from '../../domain/contract/reminders.ts';
import type { ShoppingList } from '../../domain/model/schema.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const LIST_ID = '00000000-0000-4000-8000-000000000101';
const PRODUCT_ID = '00000000-0000-4000-8000-000000000102';
let server: Server;
let origin: string;
let cookie: string;
let data: AppData;

const line = (key: string, name: string, extra: Partial<ShoppingList['lines'][number]> = {}) => ({
  key,
  name,
  aisle: 'sonstiges' as const,
  inPantry: false,
  manual: true,
  recipeIds: [],
  ...extra,
});

/** A list with three lines; one with a made-up product and price that must never go out. */
function writeList(id: string): void {
  const current = getCurrentList(data.documents);
  const list: ShoppingList = {
    id,
    createdAt: '2026-12-02T08:00:00.000Z',
    from: '2026-12-02',
    to: '2026-12-08',
    lines: [
      line('name|milch|l', 'Milch', { amount: 1, unit: 'l' }),
      line('name|spaghetti|-', 'Spaghetti', {
        packs: 2,
        pack: { amount: 500, unit: 'g' },
        productId: PRODUCT_ID,
        productName: 'Hausmarke Erfundenudel',
        unitPriceCents: 4321,
      }),
      line('name|brot|-', 'Brot'),
    ],
  };
  data.documents.write({ command: 'test.list', by: 'system', at: list.createdAt }, [
    ...(current === undefined
      ? []
      : [
          {
            type: 'delete' as const,
            kind: 'shopping-list' as const,
            id: current.list.id,
            expectedVersion: current.version,
          },
        ]),
    { type: 'put', kind: 'shopping-list', id, expectedVersion: null, data: list },
  ]);
}

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(9);
  checkDataKey(db, createDataCipher(key));
  data = createAppData(db, key, createPasswordHasher(1024));
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const setup = await fetch(`${origin}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      setupCode: CODE,
      login: 'crew',
      name: 'Erfundene Kapitänin',
      password: 'erfundenes-passwort-1',
    }),
  });
  cookie = (setup.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  writeList(LIST_ID);
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

async function newKey(template: string, extra: object = {}): Promise<string> {
  const response = await fetch(`${origin}/api/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ name: 'iPhone', template, ...extra }),
  });
  return createKeyResponse.parse(await response.json()).secret;
}

const bearer = (secret: string) => ({ Authorization: `Bearer ${secret}` });
const getList = (headers: Record<string, string>) =>
  fetch(`${origin}/api/reminders/list`, { headers });
const report = (body: unknown, headers: Record<string, string>) =>
  fetch(`${origin}/api/reminders/checked`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

describe('reminders routes', () => {
  it('lists the planned lines with titles, never price, product or name', async () => {
    const response = await getList(bearer(await newKey('reminders')));
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
    const text = await response.text();
    for (const secret of ['4321', '43,21', 'Hausmarke', 'Erfundenudel', 'Kapitänin', PRODUCT_ID]) {
      expect(text).not.toContain(secret);
    }
    expect(remindersListResponse.parse(JSON.parse(text))).toEqual({
      listId: LIST_ID,
      lines: [
        { key: 'name|milch|l', title: '1 l Milch' },
        { key: 'name|spaghetti|-', title: '2 × Spaghetti 500 g' },
        { key: 'name|brot|-', title: 'Brot' },
      ],
    });
  });

  it('takes checked keys once, then lists only what is still planned', async () => {
    const secret = await newKey('reminders');
    const body = { listId: LIST_ID, keys: ['name|milch|l', 'name|gibt es nicht|-'] };
    const first = await report(body, bearer(secret));
    expect(first.status).toBe(200);
    expect(remindersCheckedResponse.parse(await first.json())).toEqual({
      accepted: 1,
      already: 0,
      unknown: 1,
      conflict: 0,
      message: '1 abgehakt.',
    });
    const second = await report(body, bearer(secret));
    expect(remindersCheckedResponse.parse(await second.json())).toMatchObject({
      accepted: 0,
      already: 1,
      message: 'Nichts Neues abgehakt.',
    });
    const listed = remindersListResponse.parse(await (await getList(bearer(secret))).json());
    expect(listed.lines.map((entry) => entry.key)).toEqual(['name|spaghetti|-', 'name|brot|-']);
    const account = data.accounts.findByLogin('crew');
    const event = data.documents.list('shopping-event')[0]?.data;
    expect(event).toMatchObject({ status: 'bought', via: 'reminders', by: account?.id });
  });

  it('works with a session too', async () => {
    expect((await getList({ Cookie: cookie })).status).toBe(200);
    const response = await report({ listId: LIST_ID, keys: ['name|brot|-'] }, { Cookie: cookie });
    expect(response.status).toBe(200);
  });

  it('answers 409 other-list for an old list', async () => {
    const response = await report(
      { listId: '00000000-0000-4000-8000-000000000999', keys: ['name|brot|-'] },
      bearer(await newKey('reminders')),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'other-list',
      message: 'Inzwischen gibt es einen neuen Einkaufszettel. Bitte die Liste neu holen.',
    });
  });

  it('refuses 501 keys and a key of another template', async () => {
    const keys = Array.from({ length: 501 }, (_, n) => `name|zeile ${String(n)}|-`);
    const tooMany = await report({ listId: LIST_ID, keys }, bearer(await newKey('reminders')));
    expect(tooMany.status).toBe(400);
    const feed = await newKey('calendar-feed', {
      options: { categories: ['meals'], details: 'title', cookAlarm: false },
    });
    expect((await getList(bearer(feed))).status).toBe(403);
    const shortcut = await newKey('shortcut-import');
    expect(
      (await report({ listId: LIST_ID, keys: ['name|brot|-'] }, bearer(shortcut))).status,
    ).toBe(403);
  });

  it('refuses a request without key and session', async () => {
    expect((await getList({})).status).toBe(401);
  });
});
