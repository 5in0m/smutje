// On a phone, a tapped text field moves up below the head so text and suggestions stay above the keyboard (step U14).
// The layout ends only a while after the last field lost focus, so a tap that takes the focus still lands (X4).

export const TYPING_TOP = 72;

/** Milliseconds the page keeps its typing layout after a field lost focus, so a tap on a button still lands. */
export const TYPING_END_DELAY = 350;

const KEYBOARD_TYPES = ['text', 'search', 'email', 'url', 'tel', 'password', ''];

/** Field types that open the keyboard; date, time, number pickers and boxes stay as they are. */
export function opensKeyboard(el: {
  tagName: string;
  type?: string;
  readOnly?: boolean;
  disabled?: boolean;
}): boolean {
  if (el.readOnly === true || el.disabled === true) return false;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && KEYBOARD_TYPES.includes(el.type ?? '');
}

/** Pixels to scroll so the field's top sits at `targetTop`; 0 when it already sits in the upper `share` of the viewport. */
export function scrollToTop(
  fieldTop: number,
  viewportHeight: number,
  targetTop = TYPING_TOP,
  share = 0.35,
): number {
  if (fieldTop >= 0 && fieldTop <= viewportHeight * share) return 0;
  return Math.round(fieldTop - targetTop);
}

/** Runs `run` after `ms` milliseconds; returns a function that cancels it. */
export type TypingAfter = (ms: number, run: () => void) => () => void;

/**
 * Ends the typing layout TYPING_END_DELAY after the last field lost focus, unless a field has the focus again.
 * Only one wait runs: a new focus or loss of focus drops the one before, so a wait left from an earlier
 * field never ends the layout in the middle of a tap (X4).
 */
export function createTypingEnd(
  after: TypingAfter,
  stillTyping: () => boolean,
  end: () => void,
): { focusIn(): void; focusOut(): void; stop(): void } {
  let cancel: (() => void) | undefined;
  const stop = (): void => {
    cancel?.();
    cancel = undefined;
  };
  return {
    focusIn: stop,
    focusOut() {
      stop();
      cancel = after(TYPING_END_DELAY, () => {
        cancel = undefined;
        if (!stillTyping()) end();
      });
    },
    stop,
  };
}
