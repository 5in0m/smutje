<!-- Review of a plan proposal: the changes by day with reasons, a box each (on by default), what cannot be applied as a hint, „Übernehmen ({n})“ and „Verwerfen“; a stored proposal by `id` or one handed in by `direct` (M5, not stored); reused by M5, M6 and P17; „Von …“ names where a proposal from outside came from (P9, ADR-019, ADR-037). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Trash from '../icons/Trash.svelte';
  import Check from '../icons/Check.svelte';
  import { onMount } from 'svelte';
  import {
    applyProposalResponse,
    discardProposalResponse,
    previewProposalResponse,
    type PreviewProposalResponse,
  } from '../../domain/contract/proposals.ts';
  import type { Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { dayLabel } from '../plan-form.ts';
  import { dropText, originText, reviewDays } from '../proposal-view.ts';
  import type { DirectReview } from '../replan-view.ts';
  import { reasonText, shownReasons } from '../suggest-view.ts';
  import Badge from './Badge.svelte';

  type Shown = Pick<
    PreviewProposalResponse,
    'proposal' | 'changes' | 'dropped' | 'before' | 'titles' | 'from'
  > & {
    version?: number;
  };

  let {
    id,
    direct,
    settings,
    noMatch = 0,
    offline,
    notify,
    onPull,
    onApplied,
    onClose,
  }: {
    id?: string;
    /** Not stored (M5): „Verwerfen“ only closes. */
    direct?: DirectReview;
    settings: Pick<Settings, 'meals'>;
    /** Places of „Planen lassen“ without a fitting recipe. */
    noMatch?: number;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** Called after applying, before closing (M5: then the entry dialog closes too). */
    onApplied?: () => void;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let preview = $state<Shown | undefined>(undefined);
  let accepted = $state<Record<number, boolean>>({});
  let busy = $state(false);
  let message = $state('');

  const days = $derived(preview === undefined ? [] : reviewDays(preview, settings));
  const origin = $derived(preview === undefined ? undefined : originText(preview));
  const count = $derived(Object.values(accepted).filter(Boolean).length);

  onMount(() => {
    dialog?.showModal();
    void load();
  });

  async function load(): Promise<void> {
    if (offline) {
      message = de.proposal.offline;
      return;
    }
    if (direct !== undefined) {
      const { proposal, before, titles } = direct;
      preview = {
        proposal,
        changes: proposal.changes.map((change, index) => ({ index, change })),
        dropped: [],
        before,
        titles,
      };
      accepted = Object.fromEntries(proposal.changes.map((_, index) => [index, true]));
      return;
    }
    if (id === undefined) return;
    const result = await getJson(
      `/api/plan/proposals/${encodeURIComponent(id)}`,
      previewProposalResponse,
    );
    if (!result.ok) {
      message = result.status === 0 ? de.proposal.offline : de.errors.network;
      return;
    }
    preview = result.value;
    accepted = Object.fromEntries(result.value.changes.map((c) => [c.index, true]));
  }

  function close(): void {
    dialog?.close();
    onClose();
  }

  async function apply(): Promise<void> {
    busy = true;
    message = '';
    const accept = Object.entries(accepted).flatMap(([index, on]) => (on ? [Number(index)] : []));
    const result =
      direct === undefined
        ? await sendJson(
            'POST',
            `/api/plan/proposals/${encodeURIComponent(id ?? '')}/apply`,
            { accept },
            applyProposalResponse,
          )
        : await sendJson(
            'POST',
            '/api/plan/proposals/apply',
            {
              proposal: direct.proposal,
              entryVersions: direct.entryVersions,
              accept,
              allowEntryIds: direct.allowEntryIds,
            },
            applyProposalResponse,
          );
    busy = false;
    if (!result.ok) {
      message =
        result.status === 409
          ? de.proposal.conflict
          : result.status === 0
            ? de.proposal.offline
            : de.errors.network;
      return;
    }
    const { applied, shoppingAffected, tx } = result.value;
    await onPull('plan');
    const text = fill(de.proposal.applied, { n: applied });
    if (shoppingAffected) {
      notify(`${text}. ${de.proposal.shoppingHint}`, tx, 'plan', {
        text: de.proposal.shoppingRenew,
        href: '/einkauf',
      });
    } else {
      notify(text, tx, 'plan');
    }
    onApplied?.();
    close();
  }

  async function discard(): Promise<void> {
    if (preview === undefined) return;
    if (id === undefined || preview.version === undefined) {
      close();
      return;
    }
    busy = true;
    const path = `/api/plan/proposals/${encodeURIComponent(id)}?version=${String(preview.version)}`;
    const result = await sendJson('DELETE', path, undefined, discardProposalResponse);
    busy = false;
    if (!result.ok) {
      message = result.status === 0 ? de.proposal.offline : de.errors.network;
      return;
    }
    notify(de.proposal.discarded, result.value.tx);
    close();
  }
</script>

<dialog
  bind:this={dialog}
  class="proposal"
  aria-labelledby="proposal-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  <h2 id="proposal-title">{de.proposal.title}</h2>
  {#if origin !== undefined}<p class="origin">{origin}</p>{/if}
  {#if preview?.proposal.comment}
    <p class="comment">{fill(de.proposal.comment, { text: preview.proposal.comment })}</p>
  {/if}
  {#if noMatch > 0}<p class="hint">{fill(de.proposal.dropped, { n: noMatch })}</p>{/if}
  {#each days as day (day.date)}
    <section class="day" aria-labelledby={`proposal-day-${day.date}`}>
      <h3 id={`proposal-day-${day.date}`}>{dayLabel(day.date)}</h3>
      <ul>
        {#each day.items as item (item.index)}
          <li class={item.op} data-change={item.index}>
            <label class="choice">
              <input type="checkbox" bind:checked={accepted[item.index]} />
              <span class="body">
                <span class="title">{item.title}</span>
                <span class="where">
                  {#if item.op === 'move' && item.from !== undefined}
                    {fill(de.proposal.move, { from: item.from, to: item.place })}
                  {:else if item.op === 'remove'}
                    {item.place} · {de.proposal.remove}
                  {:else}
                    {item.place}
                  {/if}
                </span>
                {#if item.reason !== undefined}<span class="why">{item.reason}</span>{/if}
                {#if item.reasons.length > 0}
                  <span class="reasons">
                    {#each shownReasons(item.reasons) as reason (reason.code)}
                      {#if reason.points > 0}
                        <Badge tone="good" text={reasonText(reason)} />
                      {:else}
                        <span class="reason">{reasonText(reason)}</span>
                      {/if}
                    {/each}
                  </span>
                {/if}
              </span>
            </label>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  {#if preview !== undefined && preview.dropped.length > 0}
    <ul class="dropped">
      {#each preview.dropped as drop (drop.index)}<li>{dropText(drop.code)}</li>{/each}
    </ul>
  {/if}
  {#if message}<p class="message" role="alert">{message}</p>{/if}
  <div class="button-row actions">
    <button
      use:tip={de.tips.plan.proposalApply}
      type="button"
      class="primary"
      disabled={offline || busy || preview === undefined || count === 0}
      onclick={apply}
      ><Check />
      {fill(de.proposal.apply, { n: count })}
    </button>
    <button
      use:tip={de.tips.plan.proposalDiscard}
      type="button"
      class="danger"
      disabled={offline || busy || preview === undefined}
      onclick={discard}
      ><Trash />
      {de.proposal.discard}
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: min(36rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 2rem);
    overflow: auto;
  }
  h2 {
    margin-top: 0;
  }
  .day h3 {
    margin: 0.75rem 0 0.25rem;
    font-size: 1rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  label.choice {
    display: flex;
    gap: 0.75rem;
    align-items: flex-start;
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    cursor: pointer;
  }
  /* Own size, not the full width and height of theme.css (Falle I5). */
  label.choice input {
    flex: 0 0 auto;
    width: 1.25rem;
    min-height: 1.25rem;
    height: 1.25rem;
    margin: 0.125rem 0 0;
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }
  .title {
    font-weight: 600;
  }
  .remove .title {
    text-decoration: line-through;
  }
  .origin,
  .where,
  .reason,
  .hint,
  .dropped {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .reasons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .dropped {
    margin-top: 0.75rem;
  }
  .message {
    font-weight: 600;
  }
  .actions {
    margin-top: 1rem;
  }
</style>
