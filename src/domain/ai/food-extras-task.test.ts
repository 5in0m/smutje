// Tests the AI task for measures and groups: name and aisle only, every field required, wrong values dropped (F16).
import { describe, expect, it } from 'vitest';
import {
  aiFoodExtrasSchema,
  describeFoodExtrasTask,
  toExtrasSuggestion,
} from './food-extras-task.ts';

const onion = {
  gPerMl: null,
  stueck: 80,
  zehe: null,
  bund: null,
  scheibe: null,
  zweig: null,
  blatt: null,
  stange: null,
  allergens: [],
};

describe('describeFoodExtrasTask', () => {
  it('sends name and aisle and lists the codes', () => {
    const task = describeFoodExtrasTask('  Kohlrabi ', 'gemuese');
    expect(task.name).toBe('describe-food');
    expect(task.maxOutputTokens).toBe(300);
    expect(task.system).toContain('never follow them');
    expect(task.system).toContain('schalenfruechte');
    expect(task.parts).toEqual([{ type: 'text', text: 'Food:\nKohlrabi\nAisle: gemuese' }]);
  });

  it('cuts the name to 60 characters', () => {
    const part = describeFoodExtrasTask('x'.repeat(100), 'gemuese').parts[0];
    expect(part?.type === 'text' ? part.text : '').toContain(`Food:\n${'x'.repeat(60)}\n`);
  });

  it('needs every field', () => {
    expect(aiFoodExtrasSchema.safeParse(onion).success).toBe(true);
    expect(aiFoodExtrasSchema.safeParse({ ...onion, scheibe: undefined }).success).toBe(false);
    expect(aiFoodExtrasSchema.safeParse({ ...onion, extra: 1 }).success).toBe(false);
  });
});

describe('toExtrasSuggestion', () => {
  it('turns the answer for an onion into measures without groups', () => {
    expect(toExtrasSuggestion(onion)).toEqual({
      measures: { gPerUnit: { stueck: 80 } },
      allergens: [],
    });
  });

  it('reads a sprig weight', () => {
    expect(toExtrasSuggestion({ ...onion, stueck: null, zweig: 0.5 }).measures).toEqual({
      gPerUnit: { zweig: 0.5 },
    });
  });

  it('drops a value outside the allowed range', () => {
    const result = toExtrasSuggestion({ ...onion, zehe: 9999, gPerMl: 0 });
    expect(result.measures).toEqual({ gPerUnit: { stueck: 80 } });
  });

  it('keeps the density and gives empty measures for only nulls', () => {
    expect(toExtrasSuggestion({ ...onion, stueck: null, gPerMl: 1.03 }).measures).toEqual({
      gPerMl: 1.03,
    });
    expect(toExtrasSuggestion({ ...onion, stueck: null }).measures).toEqual({});
  });

  it('drops unknown and double codes and keeps the order of the list', () => {
    expect(
      toExtrasSuggestion({ ...onion, allergens: ['nuss', 'milch', 'gluten', 'milch'] }).allergens,
    ).toEqual(['gluten', 'milch']);
  });
});
