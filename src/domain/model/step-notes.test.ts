// Tests the notes on steps: they move with their step and disappear with it (N1, ADR-020).
import { describe, expect, it } from 'vitest';
import { carryNotes, moveStepNotes, reconcileStepNotes, stepNoteFindings } from './step-notes.ts';

const note = (step: number, text = `n${String(step)}`) => ({ step, text });

describe('moveStepNotes', () => {
  it('moves the note of step 2 to step 1 when step 0 is deleted', () => {
    expect(moveStepNotes([note(2)], { kind: 'delete', at: 0 })).toEqual([note(1, 'n2')]);
  });

  it('moves the note of step 2 to step 3 when a step is inserted at 1', () => {
    expect(moveStepNotes([note(2)], { kind: 'insert', at: 1 })).toEqual([note(3, 'n2')]);
  });

  it('keeps notes before the inserted step', () => {
    expect(moveStepNotes([note(0)], { kind: 'insert', at: 1 })).toEqual([note(0)]);
  });

  it('takes the note along when step 2 moves to 0, and shifts the ones in between', () => {
    expect(moveStepNotes([note(0), note(1), note(2)], { kind: 'move', from: 2, to: 0 })).toEqual([
      note(0, 'n2'),
      note(1, 'n0'),
      note(2, 'n1'),
    ]);
  });

  it('shifts the ones in between when a step moves down', () => {
    expect(moveStepNotes([note(0), note(1), note(2)], { kind: 'move', from: 0, to: 2 })).toEqual([
      note(0, 'n1'),
      note(1, 'n2'),
      note(2, 'n0'),
    ]);
  });

  it('drops the note of a deleted step', () => {
    expect(moveStepNotes([note(1), note(2)], { kind: 'delete', at: 1 })).toEqual([note(1, 'n2')]);
  });
});

describe('stepNoteFindings', () => {
  it('flags a note beyond the last step', () => {
    expect(stepNoteFindings({ steps: ['a', 'b', 'c'], stepNotes: [note(5)] })).toHaveLength(1);
    expect(stepNoteFindings({ steps: ['a', 'b', 'c'], stepNotes: [note(2)] })).toEqual([]);
  });
});

describe('carryNotes', () => {
  it('moves the note of a step that is gone to the end of the kitchen notes', () => {
    expect(
      carryNotes({ stepNotes: [note(0, 'a'), note(2, 'b')], kitchenNotes: 'Mehr Salz.' }, 2),
    ).toEqual({ stepNotes: [note(0, 'a')], kitchenNotes: 'Mehr Salz.\nSchritt 3: b' });
  });

  it('adds nothing when everything still fits', () => {
    expect(carryNotes({ stepNotes: [note(1, 'a')] }, 3)).toEqual({ stepNotes: [note(1, 'a')] });
    expect(carryNotes({}, 3)).toEqual({});
  });
});

describe('reconcileStepNotes', () => {
  it('lets a note follow its step to a new place', () => {
    expect(reconcileStepNotes(['a', 'b', 'c'], ['c', 'a', 'b'], [note(1, 'x')])).toEqual({
      stepNotes: [note(2, 'x')],
      lost: [],
    });
  });

  it('keeps the note of a step edited in place', () => {
    expect(reconcileStepNotes(['a', 'b'], ['a', 'b besser'], [note(1, 'x')])).toEqual({
      stepNotes: [note(1, 'x')],
      lost: [],
    });
  });

  it('puts the note of a removed last step into lost', () => {
    expect(reconcileStepNotes(['a', 'b'], ['a'], [note(1, 'x')])).toEqual({
      stepNotes: [],
      lost: [note(1, 'x')],
    });
  });
});
