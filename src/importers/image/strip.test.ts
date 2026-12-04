// Tests that metadata leaves JPEG and PNG while picture data stays byte-identical (ADR-030).
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, stripImageMetadata } from './strip.ts';
import {
  ADOBE_APP14,
  COMMENT,
  EXIF,
  EXIF_APP1,
  GAMA,
  IDAT,
  IEND,
  IHDR,
  JFIF_APP0,
  PNG_SIGNATURE,
  QUANT,
  SCAN,
  TEXT,
  concat,
  jpegSegment,
  sampleJpeg,
  samplePng,
} from './test-images.ts';

const strip = (bytes: Uint8Array) => {
  const result = stripImageMetadata(bytes);
  if (!result.ok) throw new Error(result.reason);
  return result;
};
const reasonOf = (bytes: Uint8Array) => {
  const result = stripImageMetadata(bytes);
  return result.ok ? 'ok' : result.reason;
};
const contains = (haystack: Uint8Array, needle: Uint8Array) =>
  Buffer.from(haystack).indexOf(Buffer.from(needle)) !== -1;

describe('stripImageMetadata (JPEG)', () => {
  it('drops EXIF and comments, keeps APP0, APP14 and the scan unchanged', () => {
    const result = strip(sampleJpeg());
    expect(result.mime).toBe('image/jpeg');
    expect(result.bytes).toEqual(concat([0xff, 0xd8], JFIF_APP0, ADOBE_APP14, QUANT, SCAN));
    expect(contains(result.bytes, EXIF_APP1)).toBe(false);
    expect(contains(result.bytes, COMMENT)).toBe(false);
  });

  it('drops APP2 to APP13 and APP15', () => {
    const app = [0xe2, 0xe7, 0xed, 0xef].map((marker) => jpegSegment(marker, [1, 2, 3]));
    const result = strip(concat([0xff, 0xd8], ...app, QUANT, SCAN));
    expect(result.bytes).toEqual(concat([0xff, 0xd8], QUANT, SCAN));
  });

  it('rejects truncated or broken files', () => {
    const jpeg = sampleJpeg();
    expect(reasonOf(jpeg.subarray(0, 30))).toBe('bad-image');
    expect(reasonOf(concat([0xff, 0xd8, 0xff, 0xe1, 0x40, 0x00], [1, 2]))).toBe('bad-image');
    expect(reasonOf(concat([0xff, 0xd8], JFIF_APP0))).toBe('bad-image');
    expect(reasonOf(concat([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01], SCAN))).toBe('bad-image');
    expect(reasonOf(concat([0xff, 0xd8], [0x00, 0x01], SCAN))).toBe('bad-image');
  });
});

describe('stripImageMetadata (PNG)', () => {
  it('drops text and EXIF chunks, keeps critical and colour chunks unchanged', () => {
    const result = strip(samplePng());
    expect(result.mime).toBe('image/png');
    expect(result.bytes).toEqual(concat(PNG_SIGNATURE, IHDR, GAMA, IDAT, IEND));
    expect(contains(result.bytes, TEXT)).toBe(false);
    expect(contains(result.bytes, EXIF)).toBe(false);
  });

  it('drops data after IEND', () => {
    expect(strip(concat(samplePng(), [9, 9, 9])).bytes).toEqual(
      concat(PNG_SIGNATURE, IHDR, GAMA, IDAT, IEND),
    );
  });

  it('rejects a missing IEND or a wrong length', () => {
    expect(reasonOf(concat(PNG_SIGNATURE, IHDR, IDAT))).toBe('bad-image');
    expect(reasonOf(samplePng().subarray(0, 40))).toBe('bad-image');
    const wrong = concat(PNG_SIGNATURE, IHDR, IDAT, IEND);
    wrong[PNG_SIGNATURE.length + 3] = 200;
    expect(reasonOf(wrong)).toBe('bad-image');
  });
});

describe('stripImageMetadata (limits)', () => {
  it('rejects unknown types and too large files', () => {
    expect(reasonOf(new TextEncoder().encode('GIF89a'))).toBe('bad-image');
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(MAX_IMAGE_BYTES + 1).toBe(5_000_001);
    expect(reasonOf(big)).toBe('too-large');
    expect(reasonOf(new Uint8Array(MAX_IMAGE_BYTES + 1))).toBe('too-large');
  });
});
