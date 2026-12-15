// Asks before unsaved changes are lost: one guard at a time, set by the open form, asked by the router (ADR-070).

let current: (() => Promise<boolean>) | undefined;

/** True when `current` differs from `saved`; both are plain data (callers pass `$state.snapshot`). */
export function isDirty(saved: unknown, current: unknown): boolean {
  return JSON.stringify(saved) !== JSON.stringify(current);
}

/** At most one guard at a time: the open form. `undefined` removes it. */
export function setLeaveGuard(guard: (() => Promise<boolean>) | undefined): void {
  current = guard;
}

/** Resolves true when there is no guard or the user chose to discard. */
export async function mayLeave(): Promise<boolean> {
  return current === undefined ? true : current();
}

export function hasLeaveGuard(): boolean {
  return current !== undefined;
}

let prompt: (() => Promise<boolean>) | undefined;

/** The shell registers its one question „Änderungen verwerfen?“ here. */
export function setLeavePrompt(ask: (() => Promise<boolean>) | undefined): void {
  prompt = ask;
}

/** Asks „Änderungen verwerfen?“; the guard forms pass to `setLeaveGuard`. Without a question it lets go. */
export async function askLeave(): Promise<boolean> {
  return prompt === undefined ? true : prompt();
}
