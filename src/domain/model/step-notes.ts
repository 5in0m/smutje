// Pure helpers for the notes on single steps: they follow their step when the editor inserts, deletes or moves steps (N1, ADR-020).
import type { Finding } from './result.ts';

export interface StepNote {
  step: number;
  text: string;
}

export type StepNoteOp =
  { kind: 'insert' | 'delete'; at: number } | { kind: 'move'; from: number; to: number };

/** The new step of a note at `step` after the op; `undefined` when its step is deleted. */
function stepAfter(step: number, op: StepNoteOp): number | undefined {
  if (op.kind !== 'move') {
    if (op.kind === 'insert') return step >= op.at ? step + 1 : step;
    if (step === op.at) return undefined;
    return step > op.at ? step - 1 : step;
  }
  const { from, to } = op;
  if (step === from) return to;
  if (from < to && step > from && step <= to) return step - 1;
  if (to < from && step >= to && step < from) return step + 1;
  return step;
}

/** The notes after the step list changed; sorted by step. `delete` drops the note of that step. */
export function moveStepNotes(notes: readonly StepNote[], op: StepNoteOp): StepNote[] {
  return notes
    .flatMap((note): StepNote[] => {
      const step = stepAfter(note.step, op);
      return step === undefined ? [] : [{ ...note, step }];
    })
    .sort((a, b) => a.step - b.step);
}

/** Error finding `step-note-range` if a note points beyond the steps. */
export function stepNoteFindings(draft: {
  steps: readonly string[];
  stepNotes?: readonly StepNote[] | undefined;
}): Finding[] {
  const outside = (draft.stepNotes ?? []).some((note) => note.step >= draft.steps.length);
  return outside ? [{ level: 'error', path: 'stepNotes', code: 'step-note-range' }] : [];
}

export const KITCHEN_NOTES_MAX = 20000;

/** Notes without a step any more go to the end of the kitchen notes as „Schritt {n}: {text}“ (n from 1). */
export function foldIntoKitchenNotes(
  kitchenNotes: string | undefined,
  lost: readonly StepNote[],
): string | undefined {
  const lines = lost.map((note) => `Schritt ${String(note.step + 1)}: ${note.text}`);
  const joined = [kitchenNotes, ...lines].filter((part) => part !== undefined).join('\n');
  return joined === '' ? undefined : joined.slice(0, KITCHEN_NOTES_MAX).trim();
}

/** Notes of the stored recipe on a new number of steps: those that still have a step stay, the others go to the kitchen notes. */
export function carryNotes(
  stored: { stepNotes?: readonly StepNote[] | undefined; kitchenNotes?: string | undefined },
  stepCount: number,
): { stepNotes?: StepNote[]; kitchenNotes?: string } {
  const notes = stored.stepNotes ?? [];
  const kept = notes.filter((note) => note.step < stepCount);
  const kitchen = foldIntoKitchenNotes(
    stored.kitchenNotes,
    notes.filter((note) => note.step >= stepCount),
  );
  return {
    ...(kept.length > 0 ? { stepNotes: kept } : {}),
    ...(kitchen !== undefined ? { kitchenNotes: kitchen } : {}),
  };
}

/**
 * The editor has one text field for all steps, so it cannot say which step moved where: a note follows the step with the same text;
 * a step edited in place keeps its note; a note whose step is gone goes to `lost`.
 */
export function reconcileStepNotes(
  oldSteps: readonly string[],
  newSteps: readonly string[],
  notes: readonly StepNote[],
): { stepNotes: StepNote[]; lost: StepNote[] } {
  const taken = new Set<number>();
  const placed = new Map<StepNote, number>();
  for (const note of notes) {
    const same = newSteps.findIndex((text, at) => !taken.has(at) && text === oldSteps[note.step]);
    if (same >= 0) {
      taken.add(same);
      placed.set(note, same);
    }
  }
  for (const note of notes) {
    if (placed.has(note) || note.step >= newSteps.length || taken.has(note.step)) continue;
    taken.add(note.step);
    placed.set(note, note.step);
  }
  const stepNotes = [...placed].map(([note, step]) => ({ step, text: note.text }));
  return {
    stepNotes: stepNotes.sort((a, b) => a.step - b.step),
    lost: notes.filter((note) => !placed.has(note)),
  };
}

/** A copy of the recipe without both note fields. */
export function withoutNotes<T extends { stepNotes?: unknown; kitchenNotes?: unknown }>(
  recipe: T,
): Omit<T, 'stepNotes' | 'kitchenNotes'> {
  const copy = { ...recipe };
  delete copy.stepNotes;
  delete copy.kitchenNotes;
  return copy;
}
