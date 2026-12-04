// Names the values an `$effect` depends on, when the effect itself reads them only inside `untrack` (Svelte runes).

/** Reading the values is the point; the count is only there to make it a call. */
export const track = (...values: unknown[]): number => values.length;
