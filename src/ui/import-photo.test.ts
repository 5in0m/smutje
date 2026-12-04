// Tests the target size of photos for the import (ADR-031).
import { expect, it } from 'vitest';
import { photoTargetSize } from './import-photo.ts';

it.each([
  [4032, 3024, 2048, 1536],
  [1000, 800, 1000, 800],
  [3024, 4032, 1536, 2048],
  [2048, 2048, 2048, 2048],
  [5000, 10, 2048, 4],
  [10_000, 1, 2048, 1],
])('%i × %i → %i × %i', (width, height, toWidth, toHeight) => {
  expect(photoTargetSize(width, height)).toEqual({ width: toWidth, height: toHeight });
});
