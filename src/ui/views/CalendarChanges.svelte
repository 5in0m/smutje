<!-- Page „Änderungen aus dem Kalender“ (/plan/aenderungen): one card per change with „vorher → nachher“, „Übernehmen“ and „Verwerfen“, undo in the toast; only with connection, never on the device (T6, P13, ADR-019, ADR-040). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import {
    calendarChangesResponse,
    changeTxResponse,
    type CalendarChangeView,
  } from '../../domain/contract/connections.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { canApply, kindText, shapeText, statusNote } from '../calendar-changes.ts';
  import { de } from '../i18n/de.ts';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import type { Notify } from '../notice.ts';
  import { tip } from '../tip.ts';
  import { track } from '../track.ts';

  let { reloadKey, offline, notify }: { reloadKey: number; offline: boolean; notify: Notify } =
    $props();

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let changes = $state<CalendarChangeView[]>([]);
  let busy = $state(false);
  let error = $state<string | undefined>(undefined);

  async function load(): Promise<void> {
    const result = await getJson('/api/calendar/changes', calendarChangesResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    changes = result.value.changes;
    phase = 'ready';
  }

  // Again after an undo in the toast (`reloadKey`).
  $effect(() => {
    track(reloadKey);
    if (!offline) untrack(() => void load());
  });

  async function act(change: CalendarChangeView, action: 'apply' | 'discard'): Promise<void> {
    busy = true;
    error = undefined;
    const result = await sendJson(
      'POST',
      `/api/calendar/changes/${encodeURIComponent(change.id)}/${action}`,
      {},
      changeTxResponse,
    );
    busy = false;
    if (result.ok) {
      notify(
        action === 'apply' ? de.changes.applied : de.changes.discarded,
        result.value.tx,
        'plan',
      );
    } else if (result.status === 422) error = de.changes.changedMeanwhile;
    else error = de.errors.network;
    await load();
  }
</script>

<section aria-labelledby="changes-title" class="page">
  <h2 id="changes-title">{de.changes.title}</h2>
  {#if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.settings.offline}</p>
  {:else if phase === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if changes.length === 0}
    <p>{de.changes.empty}</p>
  {:else}
    <ul class="cards">
      {#each changes as change (change.id)}
        {@const note = statusNote(change.status)}
        <li class="card">
          <h3>{kindText(change.kind)}</h3>
          <dl>
            {#if change.before !== undefined}
              <dt>{de.changes.before}</dt>
              <dd>{shapeText(change.before)}</dd>
            {/if}
            {#if change.after !== undefined}
              <dt>{de.changes.after}</dt>
              <dd>{shapeText(change.after)}</dd>
            {/if}
          </dl>
          {#if note !== undefined}<p class="note">{note}</p>{/if}
          <div class="button-row">
            {#if canApply(change.status)}
              <button
                type="button"
                class="primary"
                disabled={busy}
                use:tip={de.tips.changes.apply}
                onclick={() => void act(change, 'apply')}><Check />{de.changes.apply}</button
              >
            {/if}
            <button
              type="button"
              class="secondary"
              disabled={busy}
              use:tip={de.tips.changes.discard}
              onclick={() => void act(change, 'discard')}><Close />{de.changes.discard}</button
            >
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  {#if error !== undefined}<p class="message error" role="alert">{error}</p>{/if}
</section>

<style>
  .cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-1) var(--space-2);
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .note {
    margin: 0;
    color: var(--muted);
  }
  .message {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
</style>
