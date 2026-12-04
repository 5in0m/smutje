// Removes metadata (place, camera, comments) from JPEG and PNG without re-encoding; the server always does this (ARCHITECTURE.md §11, ADR-030).
import { PNG_MAGIC, sniffImage } from './sniff.ts';
import type { ImageMime } from './sniff.ts';

export const MAX_IMAGE_BYTES = 5_000_000;

export type StripResult =
  | { ok: true; mime: ImageMime; bytes: Uint8Array }
  | { ok: false; reason: 'bad-image' | 'too-large' };

const BAD: StripResult = { ok: false, reason: 'bad-image' };
const SOS = 0xda;
const EOI = 0xd9;
const COM = 0xfe;
const PNG_ANCILLARY_KEPT = new Set(['tRNS', 'gAMA', 'cHRM', 'sRGB']);

const isDroppedJpegMarker = (marker: number) =>
  (marker >= 0xe1 && marker <= 0xed) || marker === 0xef || marker === COM;
// markers without a length field: TEM and RST0–RST7
const isStandalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function stripJpeg(bytes: Uint8Array): Uint8Array | undefined {
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return undefined;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1; // fill byte
      continue;
    }
    if (marker === SOS) {
      parts.push(bytes.subarray(at));
      return joined(parts);
    }
    if (marker === EOI) {
      parts.push(bytes.subarray(at, at + 2));
      return joined(parts);
    }
    if (isStandalone(marker)) {
      parts.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (at + 4 > bytes.length) return undefined;
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) return undefined;
    if (!isDroppedJpegMarker(marker)) parts.push(bytes.subarray(at, end));
    at = end;
  }
  return undefined;
}

function stripPng(bytes: Uint8Array): Uint8Array | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: Uint8Array[] = [bytes.subarray(0, PNG_MAGIC.length)];
  let at = PNG_MAGIC.length;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const end = at + 12 + length;
    if (end > bytes.length) return undefined;
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const critical = (bytes[at + 4] ?? 0) >= 0x41 && (bytes[at + 4] ?? 0) <= 0x5a;
    if (critical || PNG_ANCILLARY_KEPT.has(type)) parts.push(bytes.subarray(at, end));
    if (type === 'IEND') return joined(parts);
    at = end;
  }
  return undefined;
}

export function stripImageMetadata(bytes: Uint8Array): StripResult {
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, reason: 'too-large' };
  const mime = sniffImage(bytes);
  if (mime === undefined) return BAD;
  const stripped = mime === 'image/jpeg' ? stripJpeg(bytes) : stripPng(bytes);
  return stripped === undefined ? BAD : { ok: true, mime, bytes: stripped };
}
