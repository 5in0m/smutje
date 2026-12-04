// Tips on buttons: after 500 ms over it with the mouse, at once on keyboard focus, on a 500 ms long press; one tip at a time, off by a switch per device; the text also stands as `aria-describedby` (P29, ADR-050).
import type { ActionReturn } from 'svelte/action';

/** Rest of the mouse before the tip shows. */
export const TIP_DELAY_MS = 500;
/** A touch this long shows the tip instead of tapping. */
export const TIP_HOLD_MS = 500;
/** Moving the finger farther than this cancels, so that the list still scrolls. */
export const TIP_SLOP_PX = 10;
/** A tip from a long press goes away after this. */
export const TIP_TOUCH_MS = 4000;
/** Time to move the mouse from the button onto the tip. */
export const TIP_GRACE_MS = 150;

export interface TipClock {
  after(ms: number, run: () => void): () => void;
}

export interface TipShown<A> {
  anchor: A;
  text: string;
  via: 'mouse' | 'focus' | 'touch';
}

export interface TipController<A> {
  setEnabled(on: boolean): void;
  isEnabled(): boolean;
  current(): TipShown<A> | undefined;
  subscribe(listener: (shown: TipShown<A> | undefined) => void): () => void;
  mouseEnter(anchor: A, text: string): void;
  mouseLeave(anchor: A): void;
  tipEnter(): void;
  tipLeave(): void;
  focus(anchor: A, text: string): void;
  blur(anchor: A): void;
  /** Closes the tip; true when one was shown (WCAG 1.4.13). */
  escape(): boolean;
  /** A finger goes down; `ownHold` = the element has a long press of its own. */
  press(anchor: A, text: string, x: number, y: number, ownHold: boolean): void;
  move(x: number, y: number): void;
  release(): void;
  cancelPress(): void;
  /** True once for the click that follows a long press on this anchor: drop it. */
  takeClick(anchor: A): boolean;
  /** A tap anywhere closes a tip from a long press. */
  tapElsewhere(): void;
  retext(anchor: A, text: string): void;
  hide(): void;
  forget(anchor: A): void;
}

export function createTipController<A>(clock: TipClock): TipController<A> {
  let enabled = true;
  let shown: TipShown<A> | undefined;
  const listeners = new Set<(shown: TipShown<A> | undefined) => void>();
  /** The one timer waiting: show, hide after grace, or hide after a long press. */
  let cancelTimer: (() => void) | undefined;
  let press: { anchor: A; x: number; y: number } | undefined;
  let swallow: A | undefined;

  const stopTimer = (): void => {
    cancelTimer?.();
    cancelTimer = undefined;
  };
  const set = (next: TipShown<A> | undefined): void => {
    shown = next;
    for (const listener of listeners) listener(shown);
  };
  const close = (): void => {
    stopTimer();
    if (shown !== undefined) set(undefined);
  };
  const show = (anchor: A, text: string, via: TipShown<A>['via']): void => {
    stopTimer();
    if (!enabled) return;
    set({ anchor, text, via });
  };

  return {
    setEnabled(on) {
      enabled = on;
      if (!on) {
        close();
        press = undefined;
      }
    },
    isEnabled: () => enabled,
    current: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      listener(shown);
      return () => {
        listeners.delete(listener);
      };
    },
    mouseEnter(anchor, text) {
      if (!enabled) return;
      if (shown?.anchor === anchor) {
        stopTimer();
        return;
      }
      stopTimer();
      cancelTimer = clock.after(TIP_DELAY_MS, () => {
        cancelTimer = undefined;
        show(anchor, text, 'mouse');
      });
    },
    mouseLeave(anchor) {
      if (shown?.anchor === anchor && shown.via === 'mouse') {
        stopTimer();
        cancelTimer = clock.after(TIP_GRACE_MS, () => {
          cancelTimer = undefined;
          set(undefined);
        });
      } else if (shown === undefined) stopTimer();
    },
    tipEnter() {
      if (shown?.via === 'mouse') stopTimer();
    },
    tipLeave() {
      if (shown?.via === 'mouse') close();
    },
    focus(anchor, text) {
      show(anchor, text, 'focus');
    },
    blur(anchor) {
      if (shown?.anchor === anchor) close();
    },
    escape() {
      const had = shown !== undefined;
      close();
      return had;
    },
    press(anchor, text, x, y, ownHold) {
      swallow = undefined;
      if (shown?.via === 'touch') close();
      if (!enabled || ownHold) return;
      press = { anchor, x, y };
      stopTimer();
      cancelTimer = clock.after(TIP_HOLD_MS, () => {
        press = undefined;
        swallow = anchor;
        show(anchor, text, 'touch');
        cancelTimer = clock.after(TIP_TOUCH_MS, () => {
          cancelTimer = undefined;
          set(undefined);
        });
      });
    },
    move(x, y) {
      if (press === undefined) return;
      if (Math.hypot(x - press.x, y - press.y) > TIP_SLOP_PX) {
        press = undefined;
        stopTimer();
      }
    },
    release() {
      if (press === undefined) return;
      press = undefined;
      stopTimer();
    },
    cancelPress() {
      if (press === undefined) return;
      press = undefined;
      stopTimer();
    },
    takeClick(anchor) {
      if (swallow !== anchor) return false;
      swallow = undefined;
      return true;
    },
    tapElsewhere() {
      if (shown?.via === 'touch') close();
    },
    retext(anchor, text) {
      if (shown?.anchor === anchor && shown.text !== text) set({ ...shown, text });
    },
    hide: close,
    forget(anchor) {
      if (press?.anchor === anchor) {
        press = undefined;
        stopTimer();
      }
      if (swallow === anchor) swallow = undefined;
      if (shown?.anchor === anchor) close();
    },
  };
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Above the button, else below; shifted sideways to keep `margin` to the screen edges. */
export function placeTip(
  anchor: Rect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 16,
  gap = 8,
): { left: number; top: number; side: 'above' | 'below' } {
  const above = anchor.top - gap - size.height;
  const side = above >= margin ? 'above' : 'below';
  const top = side === 'above' ? above : anchor.top + anchor.height + gap;
  const centred = anchor.left + anchor.width / 2 - size.width / 2;
  const maxLeft = viewport.width - margin - size.width;
  const left = Math.max(margin, Math.min(centred, maxLeft));
  return { left, top, side };
}

/** The one controller of the page. */
export const tips: TipController<HTMLElement> = createTipController<HTMLElement>({
  after(ms, run) {
    const timer = setTimeout(run, ms);
    return () => {
      clearTimeout(timer);
    };
  },
});

/** Turns visible tips on or off on this device; the text for screen readers stays. */
export function setTipsEnabled(on: boolean): void {
  tips.setEnabled(on);
}

let nextId = 0;

/** The hidden texts behind `aria-describedby`, outside the parts Svelte renders. */
function textHolder(): HTMLElement {
  const found = document.getElementById('tip-texts');
  if (found !== null) return found;
  const holder = document.createElement('div');
  holder.id = 'tip-texts';
  holder.hidden = true;
  document.body.append(holder);
  return holder;
}

/** `<button use:tip={de.tips.pantry.stockIn}>`: tip on mouse rest, keyboard focus and long press. */
export function tip(node: HTMLElement, text: string): ActionReturn<string> {
  let current = text;
  nextId += 1;
  const id = `tip-text-${String(nextId)}`;
  const holder = document.createElement('span');
  holder.id = id;
  holder.textContent = current;
  textHolder().append(holder);
  const described = node.getAttribute('aria-describedby');
  node.setAttribute('aria-describedby', described === null ? id : `${described} ${id}`);
  node.dataset.tip = '';
  /** When the last finger went down, to drop the context menu of a long press only. */
  let touchedAt = -Infinity;

  const ownHold = (): boolean => node.closest('[data-hold]') !== null;
  const enter = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') tips.mouseEnter(node, current);
  };
  const leave = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') tips.mouseLeave(node);
  };
  const focus = (): void => {
    if (node.matches(':focus-visible')) tips.focus(node, current);
  };
  const blur = (): void => {
    tips.blur(node);
  };
  const down = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' || event.button !== 0) return;
    touchedAt = event.timeStamp;
    if (ownHold() || !tips.isEnabled()) return;
    node.setPointerCapture(event.pointerId);
    tips.press(node, current, event.clientX, event.clientY, false);
  };
  const move = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') tips.move(event.clientX, event.clientY);
  };
  const up = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') tips.release();
  };
  const cancel = (): void => {
    tips.cancelPress();
  };
  const menu = (event: Event): void => {
    if (event.timeStamp - touchedAt < 2000 && !ownHold()) event.preventDefault();
  };
  const click = (event: MouseEvent): void => {
    if (!tips.takeClick(node)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  node.addEventListener('pointerenter', enter);
  node.addEventListener('pointerleave', leave);
  node.addEventListener('focus', focus);
  node.addEventListener('blur', blur);
  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('contextmenu', menu);
  node.addEventListener('click', click, true);

  return {
    update(next) {
      current = next;
      holder.textContent = next;
      tips.retext(node, next);
    },
    destroy() {
      node.removeEventListener('pointerenter', enter);
      node.removeEventListener('pointerleave', leave);
      node.removeEventListener('focus', focus);
      node.removeEventListener('blur', blur);
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('contextmenu', menu);
      node.removeEventListener('click', click, true);
      tips.forget(node);
      holder.remove();
    },
  };
}
