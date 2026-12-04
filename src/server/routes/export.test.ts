// Tests the recipe export: exchange format with every recipe, file name with the server date, readable again (ADR-010, ADR-032).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseExchange } from '../../domain/model/exchange.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { guardRoutes } from '../auth/guard.ts';
import { authRoutes } from './auth.ts';
import { exportRoutes } from './export.ts';
import { recipeRoutes } from './recipes.ts';

const CODE = 'TEST-TEST-2345-6789';
let server: Server;
let origin: string;
let cookie: string;
let data: AppData;

const draft = (title: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(8);
  checkDataKey(db, createDataCipher(key));
  data = createAppData(db, key, createPasswordHasher(1024));
  const routes = guardRoutes(
    [
      ...authRoutes({ auth: data.auth, setupCode: CODE, publicUrl: undefined }),
      ...recipeRoutes({ documents: data.documents }),
      ...exportRoutes({ documents: data.documents, today: () => '2026-11-22' }),
    ],
    { auth: data.auth, publicUrl: undefined, resolveKey: () => ({ ok: false, reason: 'unknown' }) },
  );
  server = createAppServer({ routes, staticRoot: '.' });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const setup = await fetch(`${origin}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      setupCode: CODE,
      login: 'crew',
      name: 'Crew',
      password: 'erfundenes-passwort-1',
    }),
  });
  cookie = (setup.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('GET /api/export/recipes', () => {
  it('needs a session', async () => {
    expect((await fetch(`${origin}/api/export/recipes`)).status).toBe(401);
  });

  it('gives every recipe as a file that reads again', async () => {
    for (const title of ['Zwiebelsuppe', 'Apfelkuchen']) {
      const created = await fetch(`${origin}/api/recipes`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipe: draft(title) }),
      });
      expect(created.status).toBe(201);
    }
    const response = await fetch(`${origin}/api/export/recipes`, { headers: { Cookie: cookie } });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="smutje-rezepte-2026-11-22.json"',
    );
    const text = await response.text();
    const parsed = parseExchange(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.format).toBe('smutje.recipes');
    expect(parsed.value.recipes.map((recipe) => recipe.title)).toEqual([
      'Apfelkuchen',
      'Zwiebelsuppe',
    ]);
  });
});
