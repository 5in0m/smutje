// Tests image recognition by first bytes (ADR-030).
import { describe, expect, it } from 'vitest';
import { sniffImage } from './sniff.ts';
import { sampleJpeg, samplePng } from './test-images.ts';

describe('sniffImage', () => {
  it('recognises JPEG and PNG', () => {
    expect(sniffImage(sampleJpeg())).toBe('image/jpeg');
    expect(sniffImage(samplePng())).toBe('image/png');
  });

  it('rejects other or too short data', () => {
    expect(sniffImage(new Uint8Array())).toBeUndefined();
    expect(sniffImage(new Uint8Array([0xff, 0xd8]))).toBeUndefined();
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBeUndefined();
    expect(sniffImage(new TextEncoder().encode('<svg></svg>'))).toBeUndefined();
    expect(sniffImage(samplePng().subarray(0, 7))).toBeUndefined();
  });
});
