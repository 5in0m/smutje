// Photos at pantry items: checked (JPEG or PNG, at most 1 MB and 1024 px), freed of metadata, stored as encrypted documents; create and delete are undoable commands (ADR-030, ADR-038).
import { Buffer } from 'node:buffer';
import type { Finding } from '../domain/model/result.ts';
import {
  MAX_PHOTO_BASE64,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_SIDE,
  photoSchema,
  type Photo,
} from '../domain/model/photo.ts';
import { pantryItemSchema, type PantryItem } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { imageSize } from '../importers/image/size.ts';
import { stripImageMetadata } from '../importers/image/strip.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

export type PhotoProblem = 'too-large' | 'bad-image';

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** The photo as stored, from base64 of the device; the server always strips, even after the device shrank it. */
export function readPhoto(
  id: string,
  base64: string,
): { ok: true; photo: Photo } | { ok: false; reason: PhotoProblem } {
  if (base64.length > 2 * MAX_PHOTO_BASE64) return { ok: false, reason: 'too-large' };
  if (base64.length === 0 || base64.length % 4 !== 0 || !BASE64.test(base64)) {
    return { ok: false, reason: 'bad-image' };
  }
  const stripped = stripImageMetadata(new Uint8Array(Buffer.from(base64, 'base64')));
  if (!stripped.ok) return stripped;
  if (stripped.bytes.length > MAX_PHOTO_BYTES) return { ok: false, reason: 'too-large' };
  const size = imageSize(stripped.bytes);
  if (size === undefined || size.width < 1 || size.height < 1) {
    return { ok: false, reason: 'bad-image' };
  }
  if (size.width > MAX_PHOTO_SIDE || size.height > MAX_PHOTO_SIDE) {
    return { ok: false, reason: 'too-large' };
  }
  const photo: Photo = {
    id,
    mime: stripped.mime,
    base64: Buffer.from(stripped.bytes).toString('base64'),
    ...size,
  };
  return { ok: true, photo };
}

export function photoPut(photo: Photo): WriteOp {
  return { type: 'put', kind: 'photo', id: photo.id, expectedVersion: null, data: photo };
}

/** The delete of a photo, if it exists; for commands that remove its pantry item. */
export function photoDeleteOps(store: DocumentStore, photoId: string | undefined): WriteOp[] {
  if (photoId === undefined) return [];
  const doc = store.get('photo', photoId);
  return doc === undefined
    ? []
    : [{ type: 'delete', kind: 'photo', id: photoId, expectedVersion: doc.version }];
}

export function getPhoto(store: DocumentStore, id: string): Photo | undefined {
  const parsed = photoSchema.safeParse(store.get('photo', id)?.data);
  return parsed.success ? parsed.data : undefined;
}

export function createPhoto(
  store: DocumentStore,
  ctx: CommandContext,
  base64: string,
): CommandResult<{ id: string; tx: number }> {
  const id = ctx.newId();
  const read = readPhoto(id, base64);
  if (!read.ok) {
    const finding: Finding = { level: 'error', path: 'base64', code: read.reason };
    return { ok: false, reason: 'invalid', findings: [finding] };
  }
  const result = store.write({ command: 'photo.create', by: ctx.by, at: ctx.now }, [
    photoPut(read.photo),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, tx: result.tx } };
}

/** Pantry items that show this photo; they lose `photoId` in the same command. */
function itemsWithPhoto(
  store: DocumentStore,
  photoId: string,
): { item: PantryItem; version: number }[] {
  return store.list('pantry-item').flatMap((doc) => {
    const parsed = pantryItemSchema.safeParse(doc.data);
    return parsed.success && parsed.data.photoId === photoId
      ? [{ item: parsed.data, version: doc.version }]
      : [];
  });
}

export function deletePhoto(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
): CommandResult<{ tx: number }> {
  const ops = photoDeleteOps(store, id);
  if (ops.length === 0) return { ok: false, reason: 'not-found' };
  for (const { item, version } of itemsWithPhoto(store, id)) {
    const rest = { ...item };
    delete rest.photoId;
    ops.push({
      type: 'put',
      kind: 'pantry-item',
      id: item.id,
      expectedVersion: version,
      data: rest,
    });
  }
  const result = store.write({ command: 'photo.delete', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}
