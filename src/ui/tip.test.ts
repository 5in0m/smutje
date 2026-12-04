// Tests the tips on buttons with a fake clock: mouse after 500 ms, focus at once, long press, cancel by moving, switch off, own long press (P29, ADR-050).
import { describe, expect, it } from 'vitest';
import {
  createTipController,
  placeTip,
  TIP_DELAY_MS,
  TIP_HOLD_MS,
  TIP_SLOP_PX,
  TIP_TOUCH_MS,
  type TipClock,
} from './tip.ts';

/** A clock that only moves when the test says so. */
function fakeClock(): TipClock & { advance(ms: number): void } {
  let now = 0;
  let timers: { at: number; run: () => void }[] = [];
  return {
    after(ms, run) {
      const timer = { at: now + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter((t) => t !== timer);
      };
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (due === undefined) break;
        timers = timers.filter((t) => t !== due);
        now = due.at;
        due.run();
      }
      now = end;
    },
  };
}

const setup = () => {
  const clock = fakeClock();
  const tips = createTipController<string>(clock);
  return { clock, tips };
};

describe('mouse', () => {
  it('shows the tip after 500 ms of rest, not before', () => {
    const { clock, tips } = setup();
    expect(TIP_DELAY_MS).toBe(500);
    tips.mouseEnter('stockIn', 'Scannt Gekauftes.');
    clock.advance(499);
    expect(tips.current()).toBeUndefined();
    clock.advance(1);
    expect(tips.current()).toEqual({ anchor: 'stockIn', text: 'Scannt Gekauftes.', via: 'mouse' });
  });

  it('shows nothing when the mouse leaves before', () => {
    const { clock, tips } = setup();
    tips.mouseEnter('a', 'A.');
    clock.advance(300);
    tips.mouseLeave('a');
    clock.advance(1000);
    expect(tips.current()).toBeUndefined();
  });

  it('stays while the pointer rests on the tip, goes when it leaves', () => {
    const { clock, tips } = setup();
    tips.mouseEnter('a', 'A.');
    clock.advance(500);
    tips.mouseLeave('a');
    tips.tipEnter();
    clock.advance(1000);
    expect(tips.current()?.anchor).toBe('a');
    tips.tipLeave();
    expect(tips.current()).toBeUndefined();
  });

  it('goes shortly after leaving the button', () => {
    const { clock, tips } = setup();
    tips.mouseEnter('a', 'A.');
    clock.advance(500);
    tips.mouseLeave('a');
    clock.advance(200);
    expect(tips.current()).toBeUndefined();
  });
});

describe('keyboard', () => {
  it('shows at once on focus, goes on blur and on Escape', () => {
    const { tips } = setup();
    tips.focus('a', 'A.');
    expect(tips.current()?.via).toBe('focus');
    tips.blur('a');
    expect(tips.current()).toBeUndefined();
    tips.focus('a', 'A.');
    expect(tips.escape()).toBe(true);
    expect(tips.current()).toBeUndefined();
    expect(tips.escape()).toBe(false);
  });
});

describe('long press', () => {
  it('shows after 500 ms and drops the click that follows once', () => {
    const { clock, tips } = setup();
    expect(TIP_HOLD_MS).toBe(500);
    tips.press('a', 'A.', 10, 10, false);
    clock.advance(500);
    tips.release();
    expect(tips.current()?.via).toBe('touch');
    expect(tips.takeClick('a')).toBe(true);
    expect(tips.takeClick('a')).toBe(false);
  });

  it('lets a short tap through', () => {
    const { clock, tips } = setup();
    tips.press('a', 'A.', 10, 10, false);
    clock.advance(200);
    tips.release();
    clock.advance(1000);
    expect(tips.current()).toBeUndefined();
    expect(tips.takeClick('a')).toBe(false);
  });

  it('cancels when the finger moves 11 px, not at 10 px', () => {
    const { clock, tips } = setup();
    expect(TIP_SLOP_PX).toBe(10);
    tips.press('a', 'A.', 0, 0, false);
    tips.move(10, 0);
    clock.advance(500);
    expect(tips.current()?.anchor).toBe('a');
    tips.tapElsewhere();
    tips.press('b', 'B.', 0, 0, false);
    tips.move(11, 0);
    clock.advance(500);
    expect(tips.current()).toBeUndefined();
    expect(tips.takeClick('b')).toBe(false);
  });

  it('goes after 4 s or with the next tap', () => {
    const { clock, tips } = setup();
    tips.press('a', 'A.', 0, 0, false);
    clock.advance(TIP_HOLD_MS + TIP_TOUCH_MS - 1);
    expect(tips.current()).toBeDefined();
    clock.advance(1);
    expect(tips.current()).toBeUndefined();
    tips.press('a', 'A.', 0, 0, false);
    clock.advance(500);
    tips.tapElsewhere();
    expect(tips.current()).toBeUndefined();
  });

  it('gives no long press to an element with a long press of its own (data-hold)', () => {
    const { clock, tips } = setup();
    tips.press('cook', 'Kocht.', 0, 0, true);
    clock.advance(1000);
    expect(tips.current()).toBeUndefined();
    expect(tips.takeClick('cook')).toBe(false);
    tips.mouseEnter('cook', 'Kocht.');
    clock.advance(500);
    expect(tips.current()?.via).toBe('mouse');
  });

  it('does not drop a later tap after a press the browser took over', () => {
    const { clock, tips } = setup();
    tips.press('a', 'A.', 0, 0, false);
    clock.advance(500);
    tips.cancelPress();
    tips.press('a', 'A.', 0, 0, false);
    tips.release();
    expect(tips.takeClick('a')).toBe(false);
  });
});

describe('switch', () => {
  it('shows nothing while off and hides what is shown', () => {
    const { clock, tips } = setup();
    tips.focus('a', 'A.');
    tips.setEnabled(false);
    expect(tips.current()).toBeUndefined();
    tips.focus('a', 'A.');
    tips.mouseEnter('b', 'B.');
    tips.press('c', 'C.', 0, 0, false);
    clock.advance(1000);
    expect(tips.current()).toBeUndefined();
    expect(tips.takeClick('c')).toBe(false);
    tips.setEnabled(true);
    tips.focus('a', 'A.');
    expect(tips.current()?.anchor).toBe('a');
  });

  it('tells listeners about each change and forgets a removed button', () => {
    const { tips } = setup();
    const seen: (string | undefined)[] = [];
    const stop = tips.subscribe((shown) => seen.push(shown?.text));
    tips.focus('a', 'A.');
    tips.retext('a', 'A2.');
    tips.forget('a');
    stop();
    tips.focus('a', 'A.');
    expect(seen).toEqual([undefined, 'A.', 'A2.', undefined]);
  });
});

describe('placeTip', () => {
  const viewport = { width: 390, height: 844 };
  const size = { width: 200, height: 40 };

  it('stands centred above the button', () => {
    expect(placeTip({ left: 145, top: 300, width: 100, height: 44 }, size, viewport)).toEqual({
      left: 95,
      top: 252,
      side: 'above',
    });
  });

  it('goes below when there is no room above', () => {
    expect(placeTip({ left: 145, top: 40, width: 100, height: 44 }, size, viewport)).toEqual({
      left: 95,
      top: 92,
      side: 'below',
    });
  });

  it('keeps 16 px to both edges of the screen', () => {
    expect(placeTip({ left: 0, top: 300, width: 44, height: 44 }, size, viewport).left).toBe(16);
    expect(placeTip({ left: 346, top: 300, width: 44, height: 44 }, size, viewport).left).toBe(174);
  });
});
