<!-- Sheet over the list for a line two devices ticked differently: both sides with status, time and person; resolving needs a connection and is sent at once (ADR-013, ADR-017). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { onMount } from 'svelte';
  import type { DeviceEvent, ShoppingPerson } from '../../domain/contract/shopping.ts';
  import type { Food, ShoppingEvent } from '../../domain/model/schema.ts';
  import { de } from '../i18n/de.ts';
  import { formatMoment } from '../offline/format-stand.ts';
  import { resolveEvent, type Clock, type LineView } from '../offline/shopping-local.ts';
  import { eventWho, lineAmountText } from '../shopping-view.ts';

  let {
    view,
    listId,
    people,
    foods,
    offline,
    onResolve,
    onClose,
  }: {
    view: LineView;
    listId: string;
    people: readonly ShoppingPerson[];
    foods: readonly Food[];
    offline: boolean;
    /** Stores and sends the event; returns an error text, or empty when it went through. */
    onResolve: (event: DeviceEvent) => Promise<string>;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let busy = $state(false);
  let message = $state('');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const clock: Clock = {
    newId: () => crypto.randomUUID(),
    now: () => new Date().toISOString(),
  };
  const allBought = $derived(view.heads.every((head) => head.status === 'bought'));

  onMount(() => {
    dialog?.showModal();
  });

  function close(): void {
    dialog?.close();
    onClose();
  }

  async function take(chosen: ShoppingEvent, again = false): Promise<void> {
    busy = true;
    message = await onResolve(resolveEvent(view, listId, chosen, clock, again));
    busy = false;
    if (message === '') close();
  }
</script>

<dialog
  bind:this={dialog}
  class="sheet"
  aria-labelledby="shopping-conflict-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  <h2 id="shopping-conflict-title">{view.line.name}</h2>
  {#if lineAmountText(view.line, foods)}<p class="amount">
      {lineAmountText(view.line, foods)}
    </p>{/if}
  <p class="lead">{de.shopping.conflict}</p>
  {#if offline}<p class="message" role="status">{de.shopping.needOnline}</p>{/if}
  <ul>
    {#each view.heads as head (head.id)}
      <li>
        <span class="status">{de.shopping.status[head.status]}</span>
        <span class="who">{formatMoment(head.at, zone)} · {eventWho(head, people)}</span>
        {#if !allBought}
          <button
            use:tip={de.tips.shopping.conflictTake}
            class="secondary"
            type="button"
            disabled={offline || busy}
            onclick={() => take(head)}
            ><Check />
            {de.shopping.conflictTake}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
  {#if allBought && view.heads[0] !== undefined}
    {@const first = view.heads[0]}
    <div class="button-row actions">
      <button
        use:tip={de.tips.shopping.conflictBoth}
        type="button"
        class="primary"
        disabled={offline || busy}
        onclick={() => take(first, true)}
        ><Check />
        {de.shopping.conflictBoth}
      </button>
      <button
        use:tip={de.tips.shopping.conflictOnce}
        class="secondary"
        type="button"
        disabled={offline || busy}
        onclick={() => take(first)}
        ><Check />
        {de.shopping.conflictOnce}
      </button>
    </div>
  {/if}
  {#if message}<p class="message" role="alert">{message}</p>{/if}
  <div class="button-row actions">
    <button use:tip={de.tips.common.close} class="secondary" type="button" onclick={close}
      ><Close />{de.shopping.close}</button
    >
  </div>
</dialog>

<style>
  .sheet {
    width: min(32rem, 100vw);
    max-width: 100vw;
    margin: auto auto 0;
    border: 1px solid var(--border);
    border-radius: var(--radius) var(--radius) 0 0;
    padding: 1rem 1rem calc(1rem + env(safe-area-inset-bottom));
    background: var(--surface);
    color: var(--text);
  }
  :global(html[data-mode='zentrale']) .sheet {
    margin: auto;
    border-radius: var(--radius);
  }
  h2 {
    margin: 0;
  }
  .amount,
  .who {
    color: var(--muted);
  }
  .lead {
    font-weight: 600;
  }
  ul {
    margin: 0 0 1rem;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .status {
    font-weight: 600;
  }
  .who {
    flex: 1 1 10rem;
    font-size: 0.9rem;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .actions {
    margin-top: 0.75rem;
  }
</style>
