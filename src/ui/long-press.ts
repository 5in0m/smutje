// Svelte action: a long press (or right click) on an element without a visible bar; holds are claimed by the element, not by its tip (step E13, ADR-050).
import { HOLD_MS, HOLD_SLOP_PX } from './hold.ts';

/** A context menu counts as the gesture only from a mouse or without a recent finger (keyboard, VoiceOver); Android sends one after every long press. */
export function contextMenuActs(input: {
  lastPointer: 'mouse' | 'touch' | 'pen' | undefined;
  sinceDownMs: number;
}): boolean {
  return (
    input.lastPointer === 'mouse' || input.lastPointer === undefined || input.sinceDownMs > 1500
  );
}

export interface LongPressOptions {
  enabled: boolean;
  onHold: () => void;
}

/** Calls `onHold` after a 600 ms press that stays within 10 px, or on a context menu that acts; the click after a hold is swallowed. */
export function longPress(node: HTMLElement, options: LongPressOptions) {
  let current = options;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: { x: number; y: number } | undefined;
  let swallowClick = false;
  let lastPointer: 'mouse' | 'touch' | 'pen' | undefined;
  let downAt = -Infinity;
  node.dataset.hold = '';

  const clear = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    start = undefined;
  };
  const down = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    lastPointer =
      event.pointerType === 'mouse' || event.pointerType === 'touch' || event.pointerType === 'pen'
        ? event.pointerType
        : undefined;
    downAt = event.timeStamp;
    swallowClick = false;
    if (!current.enabled) return;
    node.setPointerCapture(event.pointerId);
    start = { x: event.clientX, y: event.clientY };
    timer = setTimeout(() => {
      clear();
      swallowClick = true;
      current.onHold();
    }, HOLD_MS);
  };
  const move = (event: PointerEvent): void => {
    if (start === undefined) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > HOLD_SLOP_PX) clear();
  };
  const menu = (event: MouseEvent): void => {
    event.preventDefault();
    if (current.enabled && contextMenuActs({ lastPointer, sinceDownMs: event.timeStamp - downAt }))
      current.onHold();
  };
  const click = (event: MouseEvent): void => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', clear);
  node.addEventListener('pointercancel', clear);
  node.addEventListener('pointerleave', clear);
  node.addEventListener('contextmenu', menu);
  node.addEventListener('click', click, true);

  return {
    update(next: LongPressOptions) {
      current = next;
    },
    destroy() {
      clear();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', clear);
      node.removeEventListener('pointercancel', clear);
      node.removeEventListener('pointerleave', clear);
      node.removeEventListener('contextmenu', menu);
      node.removeEventListener('click', click, true);
    },
  };
}
