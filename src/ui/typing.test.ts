// Tests for the fields that lift on tap, the scroll distance and the end of the typing layout (steps U14, X4).
import { describe, expect, it } from 'vitest';
import { createTypingEnd, opensKeyboard, scrollToTop, TYPING_END_DELAY } from './typing.ts';

describe('opensKeyboard', () => {
  it.each([
    [{ tagName: 'INPUT', type: 'search' }, true],
    [{ tagName: 'INPUT', type: '' }, true],
    [{ tagName: 'INPUT', type: 'time' }, false],
    [{ tagName: 'INPUT', type: 'number' }, false],
    [{ tagName: 'INPUT', type: 'checkbox' }, false],
    [{ tagName: 'TEXTAREA' }, true],
    [{ tagName: 'TEXTAREA', readOnly: true }, false],
    [{ tagName: 'INPUT', type: 'text', disabled: true }, false],
    [{ tagName: 'SELECT' }, false],
  ])('%j -> %s', (el, expected) => {
    expect(opensKeyboard(el)).toBe(expected);
  });
});

describe('scrollToTop', () => {
  it('moves a low field up to the target', () => {
    expect(scrollToTop(600, 844)).toBe(528);
  });
  it('leaves a field in the upper part alone', () => {
    expect(scrollToTop(200, 844)).toBe(0);
  });
  it('moves a field above the edge down', () => {
    expect(scrollToTop(-40, 844)).toBe(-112);
  });
});

/** A clock by hand: `tick(ms)` runs what is due. */
function handClock() {
  let now = 0;
  const timers: { at: number; run: () => void; done: boolean }[] = [];
  return {
    after: (ms: number, run: () => void): (() => void) => {
      const timer = { at: now + ms, run, done: false };
      timers.push(timer);
      return () => {
        timer.done = true;
      };
    },
    tick: (ms: number): void => {
      now += ms;
      for (const timer of timers) {
        if (!timer.done && timer.at <= now) {
          timer.done = true;
          timer.run();
        }
      }
    },
  };
}

describe('createTypingEnd', () => {
  it('ends the layout a while after the field lost focus to no field', () => {
    const clock = handClock();
    let ended = 0;
    const watch = createTypingEnd(
      clock.after,
      () => false,
      () => (ended += 1),
    );
    watch.focusOut();
    clock.tick(TYPING_END_DELAY - 1);
    expect(ended).toBe(0);
    clock.tick(1);
    expect(ended).toBe(1);
  });

  it('keeps the layout when another field has the focus by then', () => {
    const clock = handClock();
    let ended = 0;
    const watch = createTypingEnd(
      clock.after,
      () => true,
      () => (ended += 1),
    );
    watch.focusOut();
    clock.tick(TYPING_END_DELAY);
    expect(ended).toBe(0);
  });

  // The flaky undo in WebKit: a stale wait from an earlier field ended the layout during the tap on „Rückgängig“.
  it('a field focused anew drops the wait of the field before; a tap later still lands', () => {
    const clock = handClock();
    let typing = true;
    let ended = 0;
    const watch = createTypingEnd(
      clock.after,
      () => typing,
      () => (ended += 1),
    );
    watch.focusOut();
    clock.tick(10);
    watch.focusIn();
    clock.tick(TYPING_END_DELAY - 12);
    // The tap on a button takes the focus from the search field.
    typing = false;
    watch.focusOut();
    clock.tick(2);
    expect(ended).toBe(0);
    clock.tick(TYPING_END_DELAY);
    expect(ended).toBe(1);
  });

  it('stop drops a pending end', () => {
    const clock = handClock();
    let ended = 0;
    const watch = createTypingEnd(
      clock.after,
      () => false,
      () => (ended += 1),
    );
    watch.focusOut();
    watch.stop();
    clock.tick(TYPING_END_DELAY);
    expect(ended).toBe(0);
  });
});
