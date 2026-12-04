// A note after an own change, shown by components/UndoToast.svelte (step 5 undo).

export interface Notice {
  /** Changes with every new notice, so that the same text shows again. */
  key: number;
  message: string;
  /** The transaction to undo; `null`: nothing to undo. */
  tx: number | null;
  /** What the copy on the device must reload after an undo or redo (ADR-017). */
  refresh?: Refresh;
  /** A way on from the note, e.g. „Zum Plan“ after „In den Plan“ (U3). */
  link?: NoticeLink;
}

export interface NoticeLink {
  text: string;
  href: string;
}

/**
 * One recipe by id, the whole recipe area (many recipes changed at once), the whole pantry, plan or
 * shopping list (no single read, ADR-011); booking changes the shopping list or plan and the pantry;
 * "Zuordnung nachholen" changes recipes and pantry.
 */
export type Refresh =
  | { recipe: string }
  | 'area'
  | 'pantry'
  | 'plan'
  | 'shopping'
  | 'shopping-pantry'
  | 'plan-pantry'
  | 'recipes-pantry';

/** Views call this after an own change. */
export type Notify = (
  message: string,
  tx: number | null,
  refresh?: Refresh,
  link?: NoticeLink,
) => void;
