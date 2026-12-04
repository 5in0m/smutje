// Tests of the capture file format against the invented fixture (ADR-010).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captureFileSchema } from './capture-schema.ts';

const fixture = JSON.parse(
  readFileSync(new URL('fixtures/Erfundenes Kochbuch.p001-003.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

describe('captureFileSchema', () => {
  it('accepts the fixture with three recipes and one skipped page', () => {
    const parsed = captureFileSchema.safeParse(fixture);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.recipes).toHaveLength(3);
      expect(parsed.data.skipped).toHaveLength(1);
    }
  });

  it('rejects an unknown field', () => {
    expect(captureFileSchema.safeParse({ ...fixture, extra: 1 }).success).toBe(false);
  });

  it('rejects a malformed page range', () => {
    expect(captureFileSchema.safeParse({ ...fixture, pages: 'x' }).success).toBe(false);
  });
});
