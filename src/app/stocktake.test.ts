// Tests the stocktake against a real store: one command without a purchase, undo brings dropped items and their photos back, the preview writes nothing, a bad location is refused (ADR-012, ADR-038).
import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it } from 'vitest';
import type { StocktakeRequest } from '../domain/model/stocktake.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { sizedJpeg } from '../importers/image/test-images.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { testContext } from './import-test-support.ts';
import { createPantryItem, listPantry } from './pantry.ts';
import { createPhoto, getPhoto } from './photos.ts';
import { stocktake, previewStocktake } from './stocktake.ts';
import { undoTx } from './undo.ts';

const AT = '2026-11-24T09:00:00.000Z';
const NEW_CODE = '96385074';

let store: DocumentStore;
let ctx: CommandContext;
let butterId: string;
let milkId: string;
let milkPhotoId: string;

function created(result: ReturnType<typeof createPantryItem>): string {
  if (!result.ok) throw new Error(result.reason);
  return result.value.id;
}

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(6)) });
  ctx = testContext();
  const photo = createPhoto(store, ctx, Buffer.from(sizedJpeg(640, 480)).toString('base64'));
  if (!photo.ok) throw new Error('photo refused');
  milkPhotoId = photo.value.id;
  const item = (name: string, extra: object) =>
    created(createPantryItem(store, ctx, { name, locationId: 'kuehlschrank', ...extra }));
  butterId = item('Butter', { amount: 250, unit: 'g' });
  milkId = item('Milch', { photoId: milkPhotoId });
  item('Senf', { staple: true }); // a former „Immer da“, no effect since V10 (ADR-053)
  created(createPantryItem(store, ctx, { name: 'Reis', locationId: 'vorratsschrank' }));
});

const request = (): StocktakeRequest => ({
  locationId: 'kuehlschrank',
  kept: [{ id: butterId, amount: 125, unit: 'g' }],
  added: [{ eventId: ctx.newId(), newProduct: { code: NEW_CODE }, name: NEW_CODE, at: AT }],
});
const names = (): string[] => listPantry(store).items.map((entry) => entry.item.name);

describe('stocktake', () => {
  it('updates, drops and adds in one command without a purchase', () => {
    const result = stocktake(store, ctx, request());
    if (!result.ok) throw new Error(result.reason);
    expect(result.value).toMatchObject({ removed: 2, updated: 1, created: 1 });
    expect(names()).toEqual([NEW_CODE, 'Butter', 'Reis']);
    expect(listPantry(store).items.find((e) => e.item.id === butterId)?.item.amount).toBe(125);
    expect(store.list('purchase')).toEqual([]);
    expect(getPhoto(store, milkPhotoId)).toBeUndefined();
  });

  it('undo brings the dropped item, its photo and the old amount back', () => {
    const result = stocktake(store, ctx, request());
    if (!result.ok) throw new Error(result.reason);
    expect(undoTx(store, ctx, result.value.tx ?? 0).ok).toBe(true);
    expect(names()).toEqual(['Butter', 'Milch', 'Reis', 'Senf']);
    expect(listPantry(store).items.find((e) => e.item.id === milkId)?.item.photoId).toBe(
      milkPhotoId,
    );
    expect(listPantry(store).items.find((e) => e.item.id === butterId)?.item.amount).toBe(250);
    expect(getPhoto(store, milkPhotoId)?.width).toBe(640);
  });

  it('previews without writing', () => {
    const result = previewStocktake(store, ctx, request());
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.remove.map((i) => i.name)).toEqual(['Milch', 'Senf']);
    expect(result.value.update.map((i) => i.name)).toEqual(['Butter']);
    expect(result.value.create).toEqual([{ name: NEW_CODE }]);
    expect(names()).toEqual(['Butter', 'Milch', 'Reis', 'Senf']);
  });

  it('refuses an unknown location', () => {
    const result = stocktake(store, ctx, { ...request(), locationId: 'keller' });
    expect(result).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ path: 'locationId', code: 'unknown-location' }],
    });
  });
});
