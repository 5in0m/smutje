// Tests setting and clearing the note of one step (N1).
import { describe, expect, it } from 'vitest';
import { noteOf, withStepNote } from './recipe-notes.ts';

describe('withStepNote', () => {
  it('adds, changes and clears the note of one step and keeps the others sorted', () => {
    const one = withStepNote(undefined, 2, ' Länger ');
    expect(one).toEqual([{ step: 2, text: 'Länger' }]);
    const two = withStepNote(one, 0, 'Kalt');
    expect(two.map((n) => n.step)).toEqual([0, 2]);
    expect(withStepNote(two, 2, 'Kürzer')[1]).toEqual({ step: 2, text: 'Kürzer' });
    expect(withStepNote(two, 0, '  ')).toEqual([{ step: 2, text: 'Länger' }]);
    expect(noteOf(two, 2)).toBe('Länger');
    expect(noteOf(two, 1)).toBeUndefined();
  });
});
