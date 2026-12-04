// Photos of basket lines on the device: they wait in `pending` next to their basket, at most 10, and go out with it (ADR-028, ADR-038).
import { z } from 'zod';
import type { BasketPhoto } from '../../domain/contract/stock-in.ts';
import type { Basket, BasketLine } from '../../domain/model/basket.ts';
import { MAX_PENDING_PHOTOS, MAX_PHOTO_BASE64 } from '../../domain/model/photo.ts';
import type { LocalStore, PendingChange } from '../local/store.ts';
import { basketsToSend, draftOf } from './basket-local.ts';

const photoBody = z.strictObject({
  kind: z.literal('photo'),
  base64: z.string().min(1).max(MAX_PHOTO_BASE64),
});

/** The photos waiting on the device, by their pending id. */
export function pendingPhotos(pending: readonly PendingChange[]): Map<string, string> {
  const photos = new Map<string, string>();
  for (const change of pending) {
    if (change.area !== 'pantry') continue;
    const parsed = photoBody.safeParse(change.body);
    if (parsed.success) photos.set(change.id, parsed.data.base64);
  }
  return photos;
}

export type PhotoAddResult =
  { ok: true; change: PendingChange } | { ok: false; reason: 'too-many' };

/** A new photo for `pending`; the eleventh is refused until the device has sent. */
export function newPendingPhoto(
  pending: readonly PendingChange[],
  base64: string,
  id: string,
  createdAt: string,
): PhotoAddResult {
  if (pendingPhotos(pending).size >= MAX_PENDING_PHOTOS) return { ok: false, reason: 'too-many' };
  return { ok: true, change: { id, area: 'pantry', createdAt, body: { kind: 'photo', base64 } } };
}

/** The photos the lines of this basket name and the device still has. */
export function photosOf(basket: Basket, pending: readonly PendingChange[]): BasketPhoto[] {
  const photos = pendingPhotos(pending);
  return basket.lines.flatMap((line) => {
    const base64 = line.photoPendingId === undefined ? undefined : photos.get(line.photoPendingId);
    return line.photoPendingId === undefined || base64 === undefined
      ? []
      : [{ pendingId: line.photoPendingId, base64 }];
  });
}

/** Photos no open or confirmed basket names any more (a line removed, a basket taken back or sent). */
export function orphanPhotos(pending: readonly PendingChange[]): string[] {
  const lines: BasketLine[] = [
    ...(draftOf(pending, 'basket')?.draft.lines ?? []),
    ...(draftOf(pending, 'stock-in')?.draft.lines ?? []),
    ...basketsToSend(pending).flatMap(({ basket }) => basket.lines),
  ];
  const named = new Set(lines.map((line) => line.photoPendingId));
  return [...pendingPhotos(pending).keys()].filter((id) => !named.has(id));
}

export async function removeOrphanPhotos(store: LocalStore): Promise<void> {
  const orphans = orphanPhotos(await store.listPending());
  if (orphans.length > 0) await store.removePending(orphans);
}

/** The line without its photo. */
export function withoutPhoto(line: BasketLine): BasketLine {
  const rest = { ...line };
  delete rest.photoPendingId;
  return rest;
}
