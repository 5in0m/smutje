// Recognises an image by its first bytes, never by name or declared type (ARCHITECTURE.md §11, ADR-030).

export type ImageMime = 'image/jpeg' | 'image/png';

export const JPEG_MAGIC: readonly number[] = [0xff, 0xd8, 0xff];
export const PNG_MAGIC: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const startsWith = (bytes: Uint8Array, magic: readonly number[]) =>
  bytes.length >= magic.length && magic.every((byte, i) => bytes[i] === byte);

export function sniffImage(bytes: Uint8Array): ImageMime | undefined {
  if (startsWith(bytes, JPEG_MAGIC)) return 'image/jpeg';
  if (startsWith(bytes, PNG_MAGIC)) return 'image/png';
  return undefined;
}
