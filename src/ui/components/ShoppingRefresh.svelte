<!-- Dialog "Zettel erneuern": what would be new, changed or dropped, then "Übernehmen"; the list never changes by itself (ADR-013). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { onMount } from 'svelte';
  import { writeResponse } from '../../domain/contract/recipes.ts';
  import { previewResponse, type ShoppingListEntry } from '../../domain/contract/shopping.ts';
  import type { ShoppingLine } from '../../domain/model/schema.ts';
  import type { ListDiff } from '../../domain/model/shopping.ts';
  import { sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import { lineAmountText } from '../shopping-view.ts';

  let {
    entry,
    offline,
    onApplied,
    onClose,
  }: {
    entry: ShoppingListEntry;
    offline: boolean;
    onApplied: (tx: number) => Promise<void>;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let diff = $state<ListDiff | undefined>(undefined);
  let busy = $state(false);
  let message = $state('');

  const empty = $derived(
    diff !== undefined && diff.added.length + diff.changed.length + diff.removed.length === 0,
  );

  onMount(() => {
    dialog?.showModal();
    void load();
  });

  async function load(): Promise<void> {
    if (offline) return;
    const { from, to } = entry.list;
    const result = await sendJson('POST', '/api/shopping/preview', { from, to }, previewResponse);
    if (result.ok) diff = result.value.diff ?? { added: [], changed: [], removed: [] };
    else message = result.status === 0 ? de.shopping.needOnline : de.shopping.failed;
  }

  function close(): void {
    dialog?.close();
    onClose();
  }

  async function apply(): Promise<void> {
    busy = true;
    message = '';
    const result = await sendJson(
      'POST',
      `/api/shopping/lists/${encodeURIComponent(entry.list.id)}/refresh`,
      { version: entry.version },
      writeResponse,
    );
    busy = false;
    if (!result.ok) {
      message = result.status === 0 ? de.shopping.needOnline : de.shopping.failed;
      return;
    }
    dialog?.close();
    await onApplied(result.value.tx);
    onClose();
  }

  const label = (line: ShoppingLine): string => {
    const amount = lineAmountText(line);
    return amount === '' ? line.name : `${line.name}: ${amount}`;
  };
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="shopping-refresh-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  <h2 id="shopping-refresh-title">{de.shopping.refresh}</h2>
  {#if offline}<p class="message" role="status">{de.shopping.needOnline}</p>{/if}
  {#if diff !== undefined}
    {#if empty}<p>{de.shopping.diffNone}</p>{/if}
    {#if diff.added.length > 0}
      <h3>{de.shopping.diffAdded}</h3>
      <ul>
        {#each diff.added as line (line.key)}<li>{label(line)}</li>{/each}
      </ul>
    {/if}
    {#if diff.changed.length > 0}
      <h3>{de.shopping.diffChanged}</h3>
      <ul>
        {#each diff.changed as change (change.after.key)}
          <li>{label(change.before)} → {lineAmountText(change.after)}</li>
        {/each}
      </ul>
    {/if}
    {#if diff.removed.length > 0}
      <h3>{de.shopping.diffRemoved}</h3>
      <ul>
        {#each diff.removed as line (line.key)}<li>{label(line)}</li>{/each}
      </ul>
    {/if}
  {/if}
  {#if message}<p class="message" role="alert">{message}</p>{/if}
  <div class="button-row actions">
    <button
      use:tip={de.tips.shopping.apply}
      type="button"
      class="primary"
      disabled={offline || busy || diff === undefined || empty}
      onclick={apply}
      ><Check />
      {de.shopping.apply}
    </button>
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
  h3 {
    margin: 1rem 0 0.25rem;
    font-size: 1rem;
  }
  ul {
    margin: 0;
    padding-left: 1.25rem;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .actions {
    margin-top: 1rem;
  }
</style>
