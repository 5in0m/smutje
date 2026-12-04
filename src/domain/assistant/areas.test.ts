// Tests the switches of the areas for external AI assistants (ADR-036).
import { expect, it } from 'vitest';
import { defaultSettings } from '../model/settings.ts';
import { assistantAreas } from './areas.ts';

it('leaves every area on while nothing is stored', () => {
  expect(assistantAreas(defaultSettings)).toEqual({
    pantry: true,
    plan: true,
    shopping: true,
    diet: true,
  });
});

it('takes the stored switches', () => {
  const assistant = { pantry: false, plan: true, shopping: false, diet: true };
  expect(assistantAreas({ ...defaultSettings, assistant })).toEqual(assistant);
});
