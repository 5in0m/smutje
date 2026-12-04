<!-- Dialog "Zettel erstellen": period (today to today + 6), number of lines from the preview, "Ersetzen" while the old list has open lines (ADR-013). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Plus from '../icons/Plus.svelte';
  import Swap from '../icons/Swap.svelte';
  import { onMount } from 'svelte';
  import { writeResponse } from '../../domain/contract/recipes.ts';
  import { previewResponse } from '../../domain/contract/shopping.ts';
  import { sendJson } from '../api/client.ts';
  import { today } from '../clock.ts';
  import { de, fill } from '../i18n/de.ts';
  import { addDays } from '../pantry-form.ts';

  let {
    offline,
    hasOpen,
    onCreated,
    onClose,
  }: {
    offline: boolean;
    /** The current list still has open lines: creating replaces it only after "Ersetzen". */
    hasOpen: boolean;
    onCreated: (tx: number) => Promise<void>;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  const start = today();
  let from = $state(start);
  let to = $state(addDays(start, 6));
  let count = $state<number | undefined>(undefined);
  let busy = $state(false);
  let message = $state('');
  // svelte-ignore state_referenced_locally
  let mustReplace = $state(hasOpen);

  onMount(() => {
    dialog?.showModal();
  });

  function close(): void {
    dialog?.close();
    onClose();
  }

  async function preview(): Promise<void> {
    count = undefined;
    if (offline || from === '' || to === '' || to < from) return;
    const result = await sendJson('POST', '/api/shopping/preview', { from, to }, previewResponse);
    if (result.ok) count = result.value.lines.length;
  }

  $effect(() => {
    void preview();
  });

  async function create(replace: boolean): Promise<void> {
    busy = true;
    message = '';
    const body = replace ? { from, to, replace: true } : { from, to };
    const result = await sendJson('POST', '/api/shopping/lists', body, writeResponse);
    busy = false;
    if (result.ok) {
      dialog?.close();
      await onCreated(result.value.tx);
      onClose();
      return;
    }
    if (result.error === 'open-list') mustReplace = true;
    else message = result.status === 0 ? de.shopping.needOnline : de.shopping.failed;
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="shopping-create-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  <h2 id="shopping-create-title">{de.shopping.create}</h2>
  {#if offline}<p class="message" role="status">{de.shopping.needOnline}</p>{/if}
  <div class="pair">
    <label>
      {de.shopping.from}
      <input type="date" bind:value={from} />
    </label>
    <label>
      {de.shopping.to}
      <input type="date" bind:value={to} min={from} />
    </label>
  </div>
  {#if count !== undefined}<p class="count">{fill(de.shopping.lines, { n: count })}</p>{/if}
  {#if mustReplace}<p class="warn" role="status">{de.shopping.replace}</p>{/if}
  {#if message}<p class="message" role="alert">{message}</p>{/if}
  <div class="button-row">
    {#if mustReplace}
      <button
        use:tip={de.tips.shopping.replace}
        type="button"
        class="secondary"
        disabled={offline || busy || to < from}
        onclick={() => create(true)}
        ><Swap />
        {de.shopping.replaceButton}
      </button>
    {:else}
      <button
        use:tip={de.tips.shopping.create}
        type="button"
        class="primary"
        disabled={offline || busy || to < from}
        onclick={() => create(false)}
        ><Plus />
        {de.shopping.create}
      </button>
    {/if}
    <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={close}
      ><Close />{de.shopping.cancel}</button
    >
  </div>
</dialog>

<style>
  dialog {
    width: min(28rem, calc(100vw - 2rem));
  }
  h2 {
    margin-top: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .count {
    color: var(--muted);
  }
  .warn,
  .message {
    font-weight: 600;
  }
  .message {
    color: var(--danger);
  }
</style>
