// Tests reading the size of made-up JPEG and PNG files (ADR-038).
import { describe, expect, it } from 'vitest';
import { imageSize } from './size.ts';
import { sampleJpeg, samplePng, sizedJpeg } from './test-images.ts';

describe('imageSize', () => {
  it('reads width and height from the frame header of a JPEG behind EXIF', () => {
    expect(imageSize(sizedJpeg(1024, 768))).toEqual({ width: 1024, height: 768 });
  });

  it('reads the IHDR of a PNG', () => {
    expect(imageSize(samplePng())).toEqual({ width: 1, height: 1 });
  });

  it('gives undefined for a JPEG without frame header and for other bytes', () => {
    expect(imageSize(sampleJpeg())).toBeUndefined();
    expect(imageSize(new TextEncoder().encode('GIF89a......'))).toBeUndefined();
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0xff]))).toBeUndefined();
  });
});
