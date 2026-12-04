<!-- Dialog „Termine einlesen“: the events of a .ics file with a tick (preselected: all that are not there yet), title, date, repeat and kind; on top how many were skipped or simplified; „Übernehmen“ takes the ticked ones over as special days in one undoable command (T5, ADR-024). -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { icsImportResponse, type IcsPreviewResponse } from '../../domain/contract/connections.ts';
  import type { OccasionType } from '../../domain/model/schema.ts';
  import { sendJson } from '../api/client.ts';
  import { defaultPicks, importErrorText } from '../connections.ts';
  import { de, fill } from '../i18n/de.ts';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import { dayLabel } from '../plan-form.ts';
  import { tip } from '../tip.ts';

  let {
    text,
    preview,
    types,
    offline,
    onDone,
    onClose,
  }: {
    text: string;
    preview: IcsPreviewResponse;
    types: readonly OccasionType[];
    offline: boolean;
    onDone: (count: number, tx: number) => void | Promise<void>;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let heading = $state<HTMLHeadingElement | undefined>(undefined);
  // svelte-ignore state_referenced_locally
  const picked = new SvelteSet<number>(defaultPicks(preview));
  // svelte-ignore state_referenced_locally
  let kinds = $state<Record<number, string>>(
    Object.fromEntries(preview.events.map((e) => [e.index, e.typeId])),
  );
  let busy = $state(false);
  let error = $state('');

  onMount(() => {
    dialog?.showModal();
    heading?.focus();
  });

  function close(): void {
    dialog?.close();
    onClose();
  }

  function toggle(index: number, on: boolean): void {
    if (on) picked.add(index);
    else picked.delete(index);
  }

  async function apply(): Promise<void> {
    busy = true;
    error = '';
    const picks = preview.events
      .filter((e) => picked.has(e.index))
      .map((e) => ({ index: e.index, typeId: kinds[e.index] ?? e.typeId }));
    const result = await sendJson(
      'POST',
      '/api/calendar/import',
      { text, picks },
      icsImportResponse,
    );
    busy = false;
    if (!result.ok) {
      error = importErrorText(result.error);
      return;
    }
    dialog?.close();
    await onDone(result.value.count, result.value.tx);
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="ics-import-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  <h2 id="ics-import-title" tabindex="-1" bind:this={heading}>{de.occasion.importTitle}</h2>
  {#if preview.skipped.length > 0}
    <p class="note">{fill(de.occasion.importSkipped, { n: preview.skipped.length })}</p>
  {/if}
  {#if preview.simplified > 0}
    <p class="note">{fill(de.occasion.importSimplified, { n: preview.simplified })}</p>
  {/if}
  <ul aria-labelledby="ics-import-title">
    {#each preview.events as event (event.index)}
      <li>
        <label class="choice">
          <input
            type="checkbox"
            checked={picked.has(event.index)}
            onchange={(e) => {
              toggle(event.index, e.currentTarget.checked);
            }}
          />
          <span class="text">
            <span class="title">{event.title}</span>
            <span class="when"
              >{dayLabel(event.date)}{#if event.time !== undefined}, {event.time}{/if} · {de
                .occasion.repeat[event.repeat]}{#if event.duplicate}
                · <strong>{de.occasion.importDuplicate}</strong>{/if}</span
            >
          </span>
        </label>
        <select
          aria-label={`${de.occasion.field.type}: ${event.title}`}
          value={kinds[event.index] ?? event.typeId}
          onchange={(e) => {
            kinds = { ...kinds, [event.index]: e.currentTarget.value };
          }}
        >
          {#each types as type (type.id)}
            <option value={type.id}>{type.name}</option>
          {/each}
        </select>
      </li>
    {/each}
  </ul>
  {#if error !== ''}<p class="error" role="alert">{error}</p>{/if}
  <div class="button-row">
    <button
      use:tip={de.tips.plan.importApply}
      type="button"
      class="primary"
      disabled={offline || busy || picked.size === 0}
      onclick={apply}><Check />{de.occasion.importApply}</button
    >
    <button use:tip={de.tips.common.cancel} type="button" class="secondary" onclick={close}
      ><Close />{de.plan.cancel}</button
    >
  </div>
</dialog>

<style>
  dialog {
    width: min(32rem, calc(100vw - 2rem));
  }
  h2 {
    margin-top: 0;
  }
  h2:focus {
    outline: none;
  }
  .note {
    margin: 0 0 var(--space-1);
    color: var(--muted);
  }
  ul {
    margin: var(--space-2) 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  li {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border);
  }
  label.choice {
    display: flex;
    flex-direction: row;
    align-items: flex-start;
    gap: var(--space-2);
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0.15rem 0 0;
    flex: none;
  }
  .text {
    display: flex;
    flex-direction: column;
    overflow-wrap: anywhere;
  }
  .title {
    font-weight: 600;
  }
  .when {
    color: var(--muted);
    font-size: 0.875rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
