// Pure helpers of „Nach dem Kochen notieren“: one card per suggested change with „vorher“ and „nachher“, and which changes are accepted (N2, ADR-020).
import type { NoteChange } from '../domain/ai/note-tasks.ts';
import { formatIngredientLine } from '../domain/ingredients/format-line.ts';
import { personFactor, scaleIngredients } from '../domain/model/scale.ts';
import type { Ingredient, RecipeDraft, Settings } from '../domain/model/schema.ts';
import { de, fill } from './i18n/de.ts';

export const EMPTY = '–';

export type Decision = 'open' | 'accepted' | 'rejected';

export interface ChangeCard {
  label: string;
  before: string;
  after: string;
  why?: string;
}

/** Amounts as the household sees them: per person times the household, a fixed yield once. */
export function displayFactor(
  recipe: RecipeDraft,
  settings: Pick<Settings, 'householdPersons' | 'scaling'>,
): number {
  return recipe.basis.kind === 'person'
    ? personFactor(settings.householdPersons, settings.scaling)
    : 1;
}

function lineText(line: Ingredient | undefined, factor: number): string {
  if (line === undefined) return EMPTY;
  const [scaled] = scaleIngredients([line], factor);
  return scaled === undefined ? EMPTY : formatIngredientLine(scaled);
}

function cardOf(change: NoteChange, before: RecipeDraft, factor: number): ChangeCard {
  const why = change.why === undefined ? {} : { why: change.why };
  switch (change.kind) {
    case 'amount': {
      const line = before.ingredients[change.ingredient];
      const unit = change.unit ?? line?.unit;
      const changed: Ingredient | undefined =
        line === undefined
          ? undefined
          : {
              name: line.name,
              ...(line.note === undefined ? {} : { note: line.note }),
              amount: change.amount,
              ...(unit === undefined ? {} : { unit }),
            };
      return {
        label: de.cookNotes.kind.amount,
        before: lineText(line, factor),
        after: lineText(changed, factor),
        ...why,
      };
    }
    case 'remove-ingredient':
      return {
        label: de.cookNotes.kind.remove,
        before: lineText(before.ingredients[change.ingredient], factor),
        after: EMPTY,
        ...why,
      };
    case 'add-ingredient': {
      const added: Ingredient = {
        name: change.name,
        ...(change.amount === undefined ? {} : { amount: change.amount }),
        ...(change.amount === undefined || change.unit === undefined ? {} : { unit: change.unit }),
      };
      return {
        label: de.cookNotes.kind.add,
        before: EMPTY,
        after: lineText(added, factor),
        ...why,
      };
    }
    case 'step-note': {
      const old = before.stepNotes?.find((note) => note.step === change.step)?.text;
      return {
        label: fill(de.cookNotes.kind.stepNote, { n: change.step + 1 }),
        before: old ?? EMPTY,
        after: old === undefined ? change.text : `${old} · ${change.text}`,
        ...why,
      };
    }
    case 'kitchen-note':
      return { label: de.cookNotes.kind.kitchenNote, before: EMPTY, after: change.text, ...why };
  }
}

export function changeCards(
  changes: readonly NoteChange[],
  before: RecipeDraft,
  factor: number,
): ChangeCard[] {
  return changes.map((change) => cardOf(change, before, factor));
}

/** The accepted changes in their order; open and rejected ones are left out. */
export function acceptedChanges(
  changes: readonly NoteChange[],
  decisions: readonly Decision[],
): NoteChange[] {
  return changes.filter((_change, index) => decisions[index] === 'accepted');
}
