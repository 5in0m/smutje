// Tests how schema errors become findings: path, code and params (ADR-008).
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { validate } from './result.ts';

const schema = z.strictObject({
  name: z.string().min(2),
  list: z.array(z.strictObject({ n: z.number().max(5) })),
  kind: z.enum(['a', 'b']),
});

describe('validate', () => {
  it('returns the value and no findings on success', () => {
    const input = { name: 'ab', list: [{ n: 1 }], kind: 'a' };
    expect(validate(schema, input)).toEqual({ ok: true, value: input, findings: [] });
  });

  it('names path, code and limit of too small and too big values', () => {
    const result = validate(schema, { name: 'a', list: [{ n: 1 }, { n: 9 }], kind: 'a' });
    expect(result.findings).toEqual([
      { level: 'error', path: 'name', code: 'too_small', params: { limit: 2 } },
      { level: 'error', path: 'list.1.n', code: 'too_big', params: { limit: 5 } },
    ]);
  });

  it('gives a number under the minimum its own code, a string keeps too_small (Q3)', () => {
    const rule = z.strictObject({ n: z.number().min(1), s: z.string().min(1) });
    expect(validate(rule, { n: 0, s: '' }).findings).toEqual([
      { level: 'error', path: 'n', code: 'too_small_number', params: { limit: 1 } },
      { level: 'error', path: 's', code: 'too_small', params: { limit: 1 } },
    ]);
  });

  it('uses the zod code for other errors and an empty path for the root', () => {
    const result = validate(schema, { name: 'ab', list: [], kind: 'c', extra: 1 });
    expect(result.findings).toEqual(
      expect.arrayContaining([
        { level: 'error', path: 'kind', code: 'invalid_value' },
        { level: 'error', path: '', code: 'unrecognized_keys' },
      ]),
    );
    expect(validate(schema, 5).findings).toEqual([
      { level: 'error', path: '', code: 'invalid_type' },
    ]);
  });

  it('uses the message of a custom rule as code', () => {
    const rule = z.number().refine((v) => v > 0, { error: 'must-be-positive' });
    expect(validate(rule, -1).findings).toEqual([
      { level: 'error', path: '', code: 'must-be-positive' },
    ]);
  });
});
