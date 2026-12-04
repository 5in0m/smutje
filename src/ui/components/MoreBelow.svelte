<!-- Round arrow button that hints at content below the fold and scrolls to it; hidden once the target is in view (step U13). -->
<script lang="ts">
  import ChevronDown from '../icons/ChevronDown.svelte';
  import { showMoreBelow } from '../more-below.ts';
  import { tip } from '../tip.ts';

  let { target, label }: { target: HTMLElement | undefined; label: string } = $props();

  let visible = $state(false);

  $effect(() => {
    if (target === undefined) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry === undefined) return;
        visible = showMoreBelow({
          isIntersecting: entry.isIntersecting,
          top: entry.boundingClientRect.top,
        });
      },
      { threshold: 0 },
    );
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  });

  function scrollToTarget(): void {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
</script>

<button
  type="button"
  class="secondary icon-button more-below"
  class:visible
  aria-label={label}
  use:tip={label}
  tabindex={visible ? 0 : -1}
  aria-hidden={!visible}
  onclick={scrollToTarget}><ChevronDown /></button
>

<style>
  /* Under the bar (z-index 10), the toasts and the banner; level with the send bar of the shopping list. */
  .more-below {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--nav-height) + env(safe-area-inset-bottom) + var(--space-3));
    width: 44px;
    height: 44px;
    border-radius: 999px;
    box-shadow: var(--shadow-2);
    opacity: 0;
    pointer-events: none;
    transition: opacity 200ms;
    z-index: 5;
  }

  .more-below.visible {
    opacity: 0.92;
    pointer-events: auto;
  }

  :global(html[data-mode='zentrale']) .more-below {
    bottom: var(--space-4);
  }

  @media (prefers-reduced-motion: reduce) {
    .more-below {
      transition: none;
    }
  }
</style>
