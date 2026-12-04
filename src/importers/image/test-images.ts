// Builds tiny made-up JPEG and PNG files in memory for the image tests; not real photos (ADR-030).

const ascii = (text: string) => Array.from(new TextEncoder().encode(text));

/** A JPEG segment: marker, two-byte length (including itself), payload. */
export function jpegSegment(marker: number, payload: readonly number[]): Uint8Array {
  const length = payload.length + 2;
  return new Uint8Array([0xff, marker, length >> 8, length & 0xff, ...payload]);
}

/** A PNG chunk: length, type, data and a placeholder CRC (the stripper never checks it). */
export function pngChunk(type: string, data: readonly number[]): Uint8Array {
  const n = data.length;
  return new Uint8Array([
    n >>> 24,
    (n >> 16) & 0xff,
    (n >> 8) & 0xff,
    n & 0xff,
    ...ascii(type),
    ...data,
    1,
    2,
    3,
    4,
  ]);
}

export const concat = (...parts: readonly (Uint8Array | readonly number[])[]): Uint8Array =>
  new Uint8Array(parts.flatMap((part) => [...part]));

export const JFIF_APP0 = jpegSegment(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
export const ADOBE_APP14 = jpegSegment(0xee, [...ascii('Adobe'), 0, 100, 0, 0, 0, 0, 1]);
export const EXIF_APP1 = jpegSegment(0xe1, [...ascii('Exif'), 0, 0, ...ascii('GPS 52.5N 13.4E')]);
export const COMMENT = jpegSegment(0xfe, ascii('Kamera Beispiel'));
export const QUANT = jpegSegment(0xdb, [0, ...Array<number>(64).fill(1)]);
export const SCAN = concat(
  jpegSegment(0xda, [1, 1, 0, 0, 63, 0]),
  [0x12, 0x34, 0xff, 0x00, 0x56],
  [0xff, 0xd9],
);

export const sampleJpeg = () =>
  concat([0xff, 0xd8], JFIF_APP0, EXIF_APP1, ADOBE_APP14, COMMENT, QUANT, SCAN);

export const IHDR = pngChunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
export const GAMA = pngChunk('gAMA', [0, 0, 0xb1, 0x8f]);
export const TEXT = pngChunk('tEXt', [...ascii('Author'), 0, ...ascii('Erika Beispiel')]);
export const EXIF = pngChunk('eXIf', [...ascii('MM'), 0, 42]);
export const IDAT = pngChunk('IDAT', [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0, 0, 0, 4, 0, 1]);
export const IEND = pngChunk('IEND', []);

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const samplePng = () => concat(PNG_SIGNATURE, IHDR, TEXT, GAMA, EXIF, IDAT, IEND);

/** Start of frame (baseline) with the given size and one component. */
export const sof0 = (width: number, height: number) =>
  jpegSegment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);

/** Like `sampleJpeg`, with a frame header, so that its size can be read. */
export const sizedJpeg = (width = 640, height = 480) =>
  concat([0xff, 0xd8], JFIF_APP0, EXIF_APP1, COMMENT, QUANT, sof0(width, height), SCAN);
