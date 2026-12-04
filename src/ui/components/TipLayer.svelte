<!-- The one tip of the page (role tooltip): above the button, else below, 16 px from the screen edges; Escape, a tap elsewhere or scrolling closes it (P29, ADR-050). -->
<script lang="ts">
  import { placeTip, tips, type TipShown } from '../tip.ts';

  let shown = $state<TipShown<HTMLElement> | undefined>(undefined);
  let element = $state<HTMLDivElement | null>(null);
  let place = $state({ left: 0, top: 0 });

  $effect(() =>
    tips.subscribe((next) => {
      shown = next;
    }),
  );

  /** Measures after the text is in place. */
  $effect(() => {
    if (shown === undefined || element === null) return;
    const anchor = shown.anchor.getBoundingClientRect();
    const size = element.getBoundingClientRect();
    const spot = placeTip(
      { left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height },
      { width: size.width, height: size.height },
      { width: document.documentElement.clientWidth, height: window.innerHeight },
    );
    place = { left: spot.left, top: spot.top };
  });

  $effect(() => {
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && tips.escape()) event.stopPropagation();
    };
    const down = (): void => {
      tips.tapElsewhere();
    };
    const scroll = (): void => {
      tips.hide();
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('scroll', scroll, true);
    };
  });
</script>

{#if shown !== undefined}
  <div
    bind:this={element}
    id="tip"
    role="tooltip"
    class="tip"
    style:left={`${String(place.left)}px`}
    style:top={`${String(place.top)}px`}
    onpointerenter={() => {
      tips.tipEnter();
    }}
    onpointerleave={() => {
      tips.tipLeave();
    }}
  >
    {shown.text}
  </div>
{/if}

<style>
  .tip {
    position: fixed;
    z-index: 100;
    max-width: min(16rem, calc(100vw - 32px));
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-s);
    background: var(--tip-bg);
    color: var(--tip-text);
    box-shadow: var(--shadow-2);
    font-size: 0.875rem;
    line-height: 1.4;
  }
</style>
