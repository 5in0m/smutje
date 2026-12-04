<!-- Bar at the bottom of the list: "{n} Änderungen ungesendet", "Senden" shows what goes out and how many items go into the pantry, a second "Senden" sends it; every bought item can be tapped to keep it out of the pantry (E8, ADR-046); no boxes, struck word only (U19); it always tries, since "Ohne Verbindung" may be stale (ADR-011, ADR-017). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Send from '../icons/Send.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { SendItem } from '../shopping-view.ts';

  let {
    count,
    willBook,
    items,
    changes,
    offline,
    onToggle,
    onSend,
  }: {
    count: number;
    /** What goes into the pantry: the bought items that are kept in, plus the lines of waiting baskets (E3). */
    willBook: number;
    /** The unsent bought items, each one tappable (E8). */
    items: readonly SendItem[];
    /** The rest that goes out, as „Zwiebel: nicht gekauft“. */
    changes: readonly string[];
    offline: boolean;
    onToggle: (pendingId: string, toPantry: boolean) => Promise<void>;
    /** Sends everything; returns the text to show afterwards. */
    onSend: () => Promise<string>;
  } = $props();

  let open = $state(false);
  let busy = $state(false);
  let message = $state('');
  const skipped = $derived(items.filter((item) => !item.toPantry).length);

  async function send(): Promise<void> {
    busy = true;
    message = await onSend();
    busy = false;
    open = false;
  }
</script>

{#if count > 0 || message}
  <section class="bar" aria-label={de.shopping.send}>
    {#if count > 0}
      <div class="row">
        <span class="count">{fill(de.shopping.sendBar, { n: count })}</span>
        {#if !open}
          <button
            use:tip={de.tips.shopping.send}
            type="button"
            class="primary"
            onclick={() => {
              message = '';
              open = true;
            }}
            ><Send />
            {de.shopping.send}
          </button>
        {/if}
      </div>
    {/if}
    {#if open && count > 0}
      <p class="title">{de.shopping.sendTitle}</p>
      {#if items.length > 0}
        <p class="hint">{de.shopping.sendTapHint}</p>
        <ul class="items">
          {#each items as item (item.pendingId)}
            <li>
              <button
                use:tip={de.tips.shopping.toPantry}
                type="button"
                role="checkbox"
                class="item"
                aria-checked={item.toPantry}
                aria-label={item.toPantry ? item.name : `${item.name}, ${de.shopping.notToPantry}`}
                onclick={() => onToggle(item.pendingId, !item.toPantry)}
              >
                <span class="name" aria-hidden="true" class:struck={!item.toPantry}>
                  {item.name}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if changes.length > 0}
        <ul>
          {#each changes as change, index (index)}<li>{change}</li>{/each}
        </ul>
      {/if}
      {#if willBook > 0}<p class="book">{fill(de.shopping.sendWillBook, { n: willBook })}</p>{/if}
      {#if skipped > 0}
        <p class="book">{fill(de.shopping.sendNotToPantry, { n: skipped })}</p>
      {/if}
      {#if offline}<p class="hint">{de.shopping.needOnline}</p>{/if}
      <div class="row">
        <button
          use:tip={de.tips.shopping.sendNow}
          type="button"
          class="primary"
          disabled={busy}
          onclick={send}
          ><Send />
          {de.shopping.send}
        </button>
        <button
          use:tip={de.tips.common.cancel}
          class="secondary"
          type="button"
          onclick={() => (open = false)}><Close />{de.shopping.cancel}</button
        >
      </div>
    {/if}
    {#if message}<p class="message" role="status">{message}</p>{/if}
  </section>
{/if}

<style>
  .bar {
    position: sticky;
    z-index: 5;
    bottom: calc(var(--nav-height) + env(safe-area-inset-bottom) + 0.5rem);
    margin-top: 1.5rem;
    padding: 0.75rem 1rem;
    border: 2px solid var(--primary);
    border-radius: var(--radius);
    background: var(--surface);
  }
  :global(html[data-mode='zentrale']) .bar {
    bottom: 1rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
  }
  .count,
  .title {
    font-weight: 600;
  }
  .title {
    margin: 0.75rem 0 0.25rem;
  }
  ul {
    margin: 0 0 0.75rem;
    padding-left: 1.25rem;
    max-height: 30vh;
    overflow-y: auto;
  }
  .hint {
    margin: 0 0 0.25rem;
    color: var(--muted);
  }
  .items {
    list-style: none;
    padding-left: 0;
  }
  .item {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0.75rem;
    width: 100%;
    min-height: 3.5rem;
    padding: 0.5rem 0.25rem;
    border: 0;
    background: transparent;
    text-align: left;
  }
  .struck {
    text-decoration: line-through;
    color: var(--muted);
  }
  .book {
    margin: 0 0 0.75rem;
  }
  .message {
    margin: 0.5rem 0 0;
    font-weight: 600;
  }
</style>
