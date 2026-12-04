// Pure helpers of the cooking notes in the recipe view: set or clear the note of one step (N1, ADR-020).
import type { StepNote } from '../domain/model/step-notes.ts';

/** The note of `step`, if any. */
export const noteOf = (notes: readonly StepNote[] | undefined, step: number): string | undefined =>
  notes?.find((note) => note.step === step)?.text;

/** All notes with the one of `step` set; an empty text removes it. Sorted by step. */
export function withStepNote(
  notes: readonly StepNote[] | undefined,
  step: number,
  text: string,
): StepNote[] {
  const others = (notes ?? []).filter((note) => note.step !== step);
  const trimmed = text.trim();
  const all = trimmed === '' ? others : [...others, { step, text: trimmed }];
  return all.sort((a, b) => a.step - b.step);
}
