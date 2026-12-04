<!-- Button with a long press: a tap (also Enter, Space, VoiceOver) calls `onTap`; holding 600 ms fills a bar under the finger and calls `onHold` at once; moving more than 10 px cancels; never the only way to the action; its tip shows on mouse and keyboard only (P23, step U3, ADR-050). -->
<script lang="ts">
  import type { Component } from 'svelte';
  import { holdOutcome, holdProgress, HOLD_SLOP_PX } from '../hold.ts';
  import { tip } from '../tip.ts';

  let {
    label,
    icon,
    hint,
    tip: tipText,
    onTap,
    onHold,
    iconOnly = false,
    disabled = false,
    ariaLabel,
    class: className = '',
  }: {
    label: string;
    icon?: Component;
    hint: string;
    /** Shown on mouse rest and keyboard focus; the long press stays this button's own (ADR-050). */
    tip: string;
    onTap: () => void;
    onHold: () => void;
    iconOnly?: boolean;
    disabled?: boolean;
    /** Spoken name when it says more than `label`, e.g. with the dish. */
    ariaLabel?: string;
    class?: string;
  } = $props();

  const uid = $props.id();
  let fill = $state(0);
  /** The press under way; `undefined` when none or cancelled. */
  let press: { x: number; y: number; at: number; moved: number } | undefined;
  let frame = 0;
  /** The click after a hold or a cancelled press is no tap. */
  let swallowClick = false;
  let held = false;

  const reducedMotion = (): boolean =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function stop(): void {
    cancelAnimationFrame(frame);
    press = undefined;
    fill = 0;
  }

  function step(): void {
    if (press === undefined) return;
    const progress = holdProgress(performance.now() - press.at);
    fill = reducedMotion() ? 0 : progress;
    if (progress >= 1) {
      held = true;
      swallowClick = true;
      stop();
      onHold();
      return;
    }
    frame = requestAnimationFrame(step);
  }

  function down(event: PointerEvent): void {
    if (disabled || event.button !== 0) return;
    if (event.currentTarget instanceof Element)
      event.currentTarget.setPointerCapture(event.pointerId);
    swallowClick = false;
    held = false;
    press = { x: event.clientX, y: event.clientY, at: performance.now(), moved: 0 };
    frame = requestAnimationFrame(step);
  }

  function move(event: PointerEvent): void {
    if (press === undefined) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    press.moved = Math.max(press.moved, moved);
    if (press.moved > HOLD_SLOP_PX) {
      swallowClick = true;
      stop();
    }
  }

  function up(): void {
    if (press === undefined) return;
    const outcome = holdOutcome({ elapsedMs: performance.now() - press.at, movedPx: press.moved });
    stop();
    // A frame may come too late (a busy device): the release decides then.
    if (outcome === 'hold' && !held) {
      swallowClick = true;
      onHold();
    } else if (outcome === 'cancel') swallowClick = true;
  }

  function cancel(): void {
    // The browser took the gesture (scrolling): no click follows.
    stop();
    swallowClick = false;
  }

  function click(): void {
    if (swallowClick) {
      swallowClick = false;
      return;
    }
    if (!disabled) onTap();
  }
</script>

<button
  type="button"
  class={`hold ${className}`}
  class:icon-only={iconOnly}
  style:--fill={fill}
  {disabled}
  aria-label={ariaLabel ?? (iconOnly ? label : undefined)}
  aria-describedby={`${uid}-hint`}
  data-hold=""
  use:tip={tipText}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={cancel}
  onpointerleave={() => {
    if (press !== undefined) cancel();
  }}
  oncontextmenu={(event) => {
    event.preventDefault();
  }}
  onkeydown={() => {
    swallowClick = false;
  }}
  onclick={click}
>
  {#if icon}{@const Icon = icon}<Icon />{/if}
  {#if !iconOnly}<span class="label">{label}</span>{/if}
</button>
<span id={`${uid}-hint`} class="sr-only">{hint}</span>

<style>
  .hold {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    -webkit-touch-callout: none;
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
  }
  .hold::after {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0;
    background: var(--primary);
    opacity: 0.35;
    transform: scaleX(var(--fill));
    transform-origin: left;
    pointer-events: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .hold::after {
      display: none;
    }
  }
</style>
