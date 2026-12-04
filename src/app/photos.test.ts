// Tests the photos at pantry items: stored without EXIF and encrypted, refused when too large or no JPEG/PNG, deleted with their item, undo, booked with a basket, never in a snapshot (ADR-038).
import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Basket } from '../domain/model/basket.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { sizedJpeg } from '../importers/image/test-images.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { testContext } from './import-test-support.ts';
import { createPantryItem, deletePantryItem, listPantry, updatePantryItem } from './pantry.ts';
import { createPhoto, deletePhoto, getPhoto, readPhoto } from './photos.ts';
import { pantrySnapshot } from './snapshot.ts';
import { bookBasket } from './stock-in.ts';
import { undoTx } from './undo.ts';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const JPEG = b64(sizedJpeg(640, 480));
const hasExif = (base64: string) => Buffer.from(base64, 'base64').includes('Exif');
const item = { name: 'Äpfel', locationId: 'vorratsschrank', staple: false };

let db: ReturnType<typeof openDatabase>;
let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(5)) });
  ctx = testContext();
});

function newPhoto(): string {
  const result = createPhoto(store, ctx, JPEG);
  if (!result.ok) throw new Error('photo refused');
  return result.value.id;
}

describe('createPhoto', () => {
  it('stores a JPEG with EXIF without it, with its size, encrypted in the database', () => {
    expect(hasExif(JPEG)).toBe(true);
    const id = newPhoto();
    const photo = getPhoto(store, id);
    expect(photo).toMatchObject({ id, mime: 'image/jpeg', width: 640, height: 480 });
    expect(hasExif(photo?.base64 ?? 'Exif')).toBe(false);
    const raw = db.prepare('SELECT data FROM documents WHERE kind = ?').get('photo') as {
      data: string;
    };
    expect(raw.data.startsWith('enc1.')).toBe(true);
  });

  it('refuses a GIF and broken base64 as bad-image', () => {
    const gif = b64(new TextEncoder().encode('GIF89a\u0001\u0000\u0001\u0000'));
    for (const base64 of [gif, 'kein bild!', '']) {
      expect(createPhoto(store, ctx, base64)).toEqual({
        ok: false,
        reason: 'invalid',
        findings: [{ level: 'error', path: 'base64', code: 'bad-image' }],
      });
    }
  });

  it('refuses more than 1 MB and more than 1024 px as too-large', () => {
    const big = sizedJpeg(640, 480);
    const padded = new Uint8Array(1_000_100);
    padded.set(big.subarray(0, big.length - 2));
    padded.set([0xff, 0xd9], padded.length - 2);
    expect(readPhoto('x', b64(padded))).toEqual({ ok: false, reason: 'too-large' });
    expect(readPhoto('x', b64(sizedJpeg(1025, 300)))).toEqual({ ok: false, reason: 'too-large' });
  });
});

describe('photos and pantry items', () => {
  function itemWithPhoto(): { id: string; photoId: string } {
    const photoId = newPhoto();
    const created = createPantryItem(store, ctx, { ...item, photoId });
    if (!created.ok) throw new Error('item refused');
    return { id: created.value.id, photoId };
  }

  it('refuses an item with an unknown photo', () => {
    const result = createPantryItem(store, ctx, { ...item, photoId: ctx.newId() });
    expect(result).toMatchObject({
      ok: false,
      findings: [{ path: 'photoId', code: 'unknown-photo' }],
    });
  });

  it('deletes the photo with its item in one command; undo brings both back', () => {
    const { id, photoId } = itemWithPhoto();
    const deleted = deletePantryItem(store, ctx, id, 1);
    if (!deleted.ok) throw new Error('delete failed');
    expect(getPhoto(store, photoId)).toBeUndefined();
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(getPhoto(store, photoId)?.width).toBe(640);
    expect(listPantry(store).items[0]?.item.photoId).toBe(photoId);
  });

  it('deletes the old photo when the item drops or replaces it', () => {
    const { id, photoId } = itemWithPhoto();
    expect(updatePantryItem(store, ctx, id, 1, item).ok).toBe(true);
    expect(getPhoto(store, photoId)).toBeUndefined();
  });

  it('photo.delete also takes the photo off its item; undo restores both', () => {
    const { photoId } = itemWithPhoto();
    const deleted = deletePhoto(store, ctx, photoId);
    if (!deleted.ok) throw new Error('delete failed');
    expect(listPantry(store).items[0]?.item.photoId).toBeUndefined();
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listPantry(store).items[0]?.item.photoId).toBe(photoId);
    expect(deletePhoto(store, ctx, ctx.newId())).toEqual({ ok: false, reason: 'not-found' });
  });

  it('the pantry snapshot names the photo only by id, never its base64', () => {
    const { photoId } = itemWithPhoto();
    const text = JSON.stringify(pantrySnapshot(store, '2026-11-21'));
    expect(text).toContain(photoId);
    expect(text).not.toContain('base64');
    expect(text).not.toContain((getPhoto(store, photoId)?.base64 ?? 'x').slice(0, 40));
  });
});

describe('bookBasket with photos', () => {
  const pendingId = '00000000-0000-4000-8000-00000000aaaa';
  const basket: Basket = {
    basketId: '00000000-0000-4000-8000-00000000bbbb',
    origin: 'stock-in',
    confirmedAt: '2026-11-21T09:00:00.000Z',
    lines: [
      {
        eventId: '00000000-0000-4000-8000-00000000cccc',
        name: 'Foto',
        photoPendingId: pendingId,
        at: '2026-11-21T09:00:00.000Z',
      },
    ],
  };

  it('stores the photo of a line and sets photoId; undo removes both', () => {
    const result = bookBasket(store, ctx, basket, [{ pendingId, base64: JPEG }]);
    if (!result.ok || result.value.tx === null) throw new Error('booking failed');
    const photoId = listPantry(store).items[0]?.item.photoId ?? '';
    expect(hasExif(getPhoto(store, photoId)?.base64 ?? 'Exif')).toBe(false);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(store.list('photo')).toEqual([]);
  });

  it('books a line whose photo did not come without photo, and refuses a bad photo', () => {
    expect(bookBasket(store, ctx, basket).ok).toBe(true);
    expect(listPantry(store).items[0]?.item.photoId).toBeUndefined();
    const other = { ...basket, basketId: '00000000-0000-4000-8000-00000000dddd' };
    expect(bookBasket(store, ctx, other, [{ pendingId, base64: 'AAAA' }])).toMatchObject({
      ok: false,
      findings: [{ path: 'photos.0', code: 'bad-image' }],
    });
  });
});
