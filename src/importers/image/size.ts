// Reads width and height of a JPEG (start-of-frame segment) or PNG (IHDR) without decoding the image (ADR-030, ADR-038).
import { PNG_MAGIC, sniffImage } from './sniff.ts';

const SOS = 0xda;
// SOF0–SOF15 without DHT (C4), JPG (C8) and DAC (CC)
const isStartOfFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
const isStandalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

function jpegSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return undefined;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (isStandalone(marker)) {
      at += 2;
      continue;
    }
    if (marker === SOS) return undefined;
    const length = view.getUint16(at + 2);
    if (length < 2) return undefined;
    if (isStartOfFrame(marker)) {
      if (at + 9 > bytes.length) return undefined;
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    }
    at += 2 + length;
  }
  return undefined;
}

function pngSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const at = PNG_MAGIC.length;
  if (bytes.length < at + 16) return undefined;
  const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
  if (type !== 'IHDR') return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(at + 8), height: view.getUint32(at + 12) };
}

/** `undefined` for anything but a readable JPEG or PNG. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const mime = sniffImage(bytes);
  if (mime === undefined) return undefined;
  return mime === 'image/jpeg' ? jpegSize(bytes) : pngSize(bytes);
}
