// Tests the Google connection use cases: view without secret or token, new client ends the access, disconnect revokes and forgets, reset without network, a foreign event becomes a special day (T6, ADR-040).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentStore, GoogleApi } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { applyChange } from './calendar-change-apply.ts';
import { openChanges, recordChanges } from './calendar-changes.ts';
import type { CommandContext } from './context.ts';
import {
  disconnectGoogle,
  forgetConnection,
  getGoogle,
  googleView,
  setGoogleClient,
  storeGoogleTokens,
} from './google-connection.ts';
import { listOccasions } from './occasions.ts';
import { NOT_UNDOABLE, undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SECRET = 'erfunden-geheimnis-4711';
const REFRESH = '1//erfunden-erneuern-4711';
const ACCESS = 'ya29.erfunden-zugang-4711';

let store: DocumentStore;
let ctx: CommandContext;
let n: number;
const revoked: string[] = [];
const api = {
  revoke: (t: string) => (revoked.push(t), Promise.resolve(false)),
} as unknown as GoogleApi;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  n = 0;
  ctx = { by: ID(900), now: '2026-12-02T10:00:00.000Z', newId: () => ID((n += 1)) };
  revoked.length = 0;
  setGoogleClient(store, ctx, { clientId: 'erfunden-client-id-123', clientSecret: SECRET });
  storeGoogleTokens(store, ctx, {
    accessToken: ACCESS,
    expiresAt: '2026-12-02T11:00:00.000Z',
    refreshToken: REFRESH,
  });
});

describe('google connection', () => {
  it('shows a view without secret or token', () => {
    const view = googleView(store, 'https://smutje.example/api/connections/google/callback');
    expect(view).toMatchObject({
      configured: true,
      connected: true,
      enabled: true,
      clientIdHint: 'erfunden…',
      pending: 0,
    });
    const text = JSON.stringify(view);
    for (const secret of [SECRET, REFRESH, ACCESS]) expect(text).not.toContain(secret);
  });

  it('keeps the secret without a new one; a new client id ends the access', () => {
    setGoogleClient(store, ctx, { clientId: 'erfunden-client-id-123' });
    expect(getGoogle(store)?.conn).toMatchObject({ clientSecret: SECRET, refreshToken: REFRESH });
    setGoogleClient(store, ctx, { clientId: 'anderer-client-id-456' });
    expect(getGoogle(store)?.conn.refreshToken).toBeUndefined();
    expect(getGoogle(store)?.conn.enabled).toBe(false);
  });

  it('disconnect revokes and forgets tokens and waiting changes, even if the revoke fails', async () => {
    recordChanges(store, ctx, 'google', [
      {
        key: 'remote-x',
        kind: 'create',
        remoteId: 'x',
        after: { date: '2026-12-20', summary: 'Grillen' },
      },
    ]);
    const result = await disconnectGoogle(store, ctx, api);
    expect(result).toMatchObject({ ok: true, value: { revoked: false } });
    expect(revoked).toEqual([REFRESH]);
    expect(getGoogle(store)?.conn.refreshToken).toBeUndefined();
    expect(getGoogle(store)?.conn.clientId).toBe('erfunden-client-id-123');
    expect(openChanges(store)).toEqual([]);
    expect(NOT_UNDOABLE).toEqual(
      expect.arrayContaining([
        'connection.set',
        'connection.disconnect',
        'calendar-sync.update',
        'calendar-change.record',
      ]),
    );
  });

  it('the reset way deletes connection, records and changes without network', () => {
    store.write({ command: 'calendar-sync.update', by: ctx.by, at: ctx.now }, [
      {
        type: 'put',
        kind: 'calendar-sync',
        id: 'google',
        expectedVersion: null,
        data: { records: [], seenForeign: [] },
      },
    ]);
    expect(forgetConnection(store, ctx, 'google')).toMatchObject({
      ok: true,
      value: { found: true },
    });
    expect(store.get('connection', 'google')).toBeUndefined();
    expect(store.get('calendar-sync', 'google')).toBeUndefined();
  });

  it('a new event from the calendar becomes a special day; undo removes it again', () => {
    recordChanges(store, ctx, 'google', [
      {
        key: 'remote-x',
        kind: 'create',
        remoteId: 'x',
        after: { date: '2026-12-20', time: '19:00', minutes: 120, summary: 'Geburtstag Tante' },
      },
    ]);
    const [waiting] = openChanges(store, 'google');
    const applied = applyChange(store, ctx, waiting?.change.id ?? '');
    expect(applied.ok).toBe(true);
    const [occasion] = listOccasions(store).occasions;
    expect(occasion?.occasion).toMatchObject({
      title: 'Geburtstag Tante',
      date: '2026-12-20',
      time: '19:00',
      typeId: 'geburtstag',
      repeat: 'once',
    });
    if (applied.ok) undoTx(store, ctx, applied.value.tx);
    expect(listOccasions(store).occasions).toEqual([]);
  });

  it('birthdays and holidays are read-only', () => {
    recordChanges(store, ctx, 'google', [
      {
        key: 'holiday-neujahr-2027',
        kind: 'delete',
        remoteId: 'h',
        before: { date: '2027-01-01', summary: 'Neujahr' },
      },
    ]);
    const [waiting] = openChanges(store, 'google');
    expect(applyChange(store, ctx, waiting?.change.id ?? '')).toEqual({
      ok: false,
      reason: 'read-only',
    });
  });
});
