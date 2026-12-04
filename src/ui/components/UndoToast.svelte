<!-- Note after an own change with "Rückgängig", then "Wiederholen", and an optional link on (U3); stays 10 seconds (ARCHITECTURE.md §5, step 5 undo). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Undo from '../icons/Undo.svelte';
  import ArrowRight from '../icons/ArrowRight.svelte';
  import { untrack } from 'svelte';
  import { writeResponse } from '../../domain/contract/recipes.ts';
  import { sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import type { Notice } from '../notice.ts';
  import { track } from '../track.ts';

  const VISIBLE_MS = 10_000;

  /** `onUndone` gets the transaction of the undo, an own command (ADR-017). */
  let {
    notice,
    onUndone,
  }: { notice: Notice | undefined; onUndone: (tx: number) => void | Promise<void> } = $props();

  let message = $state('');
  let tx = $state<number | null>(null);
  let mode = $state<'undo' | 'redo'>('undo');
  let visible = $state(false);
  let busy = $state(false);
  let shownAt = $state(0);

  $effect(() => {
    if (notice === undefined) return;
    message = notice.message;
    tx = notice.tx;
    mode = 'undo';
    visible = true;
    shownAt = untrack(() => shownAt) + 1;
  });

  $effect(() => {
    if (!visible) return;
    track(shownAt);
    const timer = setTimeout(() => (visible = false), VISIBLE_MS);
    return () => {
      clearTimeout(timer);
    };
  });

  async function toggle(): Promise<void> {
    if (tx === null || notice === undefined) return;
    busy = true;
    const result = await sendJson('POST', '/api/undo', { tx }, writeResponse);
    busy = false;
    shownAt += 1;
    if (!result.ok) {
      message = result.status === 0 ? de.errors.network : de.undo.failed;
      tx = null;
      return;
    }
    tx = result.value.tx;
    message = mode === 'undo' ? de.undo.undone : notice.message;
    mode = mode === 'undo' ? 'redo' : 'undo';
    await onUndone(result.value.tx);
  }
</script>

<div class="toast" role="status">
  {#if visible}
    <div class="box">
      <span>{message}</span>
      {#if notice?.link !== undefined && mode === 'undo'}
        <a use:tip={de.tips.common.noticeLink} class="button ghost" href={notice.link.href}
          ><ArrowRight />{notice.link.text}</a
        >
      {/if}
      {#if tx !== null}
        <button
          use:tip={de.tips.common.undoRedo}
          class="secondary"
          type="button"
          onclick={toggle}
          disabled={busy}
          ><Undo />
          {mode === 'undo' ? de.undo.undo : de.undo.redo}
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .toast {
    position: fixed;
    z-index: 20;
    left: 1rem;
    right: 1rem;
    bottom: calc(var(--nav-height) + env(safe-area-inset-bottom) + 0.75rem);
    display: flex;
    justify-content: center;
    pointer-events: none;
  }
  .box {
    display: flex;
    align-items: center;
    gap: 1rem;
    max-width: 36rem;
    padding: 0.5rem 0.5rem 0.5rem 1rem;
    border-radius: var(--radius);
    background: var(--text);
    color: var(--bg);
    pointer-events: auto;
  }
  button {
    background: transparent;
    border-color: var(--bg);
    color: var(--bg);
    font-weight: 600;
  }
  a.button {
    color: var(--bg);
    text-decoration: underline;
  }
  button:focus-visible,
  a.button:focus-visible {
    outline-color: var(--bg);
  }
  :global(html[data-mode='zentrale']) .toast {
    left: calc(var(--nav-width) + 1rem);
    bottom: 1.5rem;
  }
</style>
