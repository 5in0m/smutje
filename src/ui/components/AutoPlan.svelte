<!-- „Planen lassen“ in the week plan: the sheet with this week, next week or chosen places, „Planen ({n})“ while choosing, the banner of a waiting proposal and its review; only with connection (P9, ADR-019). -->
<script lang="ts">
  import Sparkle from '../icons/Sparkle.svelte';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import { tip } from '../tip.ts';
  import { untrack } from 'svelte';
  import {
    createProposalResponse,
    listProposalsResponse,
    type ProposalSummary,
  } from '../../domain/contract/proposals.ts';
  import type { PlanEntry, Settings } from '../../domain/model/schema.ts';
  import { addDays, viewDays } from '../../domain/model/week.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { weekPlaces } from '../proposal-view.ts';
  import { track } from '../track.ts';
  import ProposalReview from './ProposalReview.svelte';

  let {
    days,
    now,
    settings,
    entries,
    reloadKey,
    offline,
    notify,
    onPull,
    onApplied,
    picking = $bindable(),
  }: {
    days: readonly string[];
    now: string;
    settings: Settings;
    entries: readonly Pick<PlanEntry, 'date' | 'mealId'>[];
    reloadKey: number;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    onApplied: () => Promise<void>;
    /** Keys `date/mealId` of the chosen places; `undefined` while not choosing. */
    picking: string[] | undefined;
  } = $props();

  let open = $state(false);
  let busy = $state(false);
  let message = $state('');
  let waiting = $state<ProposalSummary | undefined>(undefined);
  let reviewing = $state<{ id: string; noMatch: number } | undefined>(undefined);

  const thisWeek = $derived(weekPlaces(days, now, settings, entries));
  const nextWeek = $derived(
    weekPlaces(
      viewDays(addDays(days[0] ?? now, 7), settings.weekView, settings.weekStart),
      now,
      settings,
      entries,
    ),
  );

  async function loadWaiting(): Promise<void> {
    if (offline) return;
    const result = await getJson('/api/plan/proposals', listProposalsResponse);
    waiting = result.ok ? result.value.proposals[0] : undefined;
  }

  $effect(() => {
    track(reloadKey, offline);
    untrack(() => void loadWaiting());
  });

  async function run(places: readonly { date: string; mealId: string }[]): Promise<void> {
    if (offline) {
      message = de.proposal.offline;
      return;
    }
    busy = true;
    message = '';
    const result = await sendJson(
      'POST',
      '/api/plan/proposals',
      { slots: places },
      createProposalResponse,
    );
    busy = false;
    if (!result.ok) {
      message = result.status === 0 ? de.proposal.offline : de.errors.network;
      return;
    }
    open = false;
    picking = undefined;
    const noMatch = result.value.dropped.filter((d) => d.code === 'no-match').length;
    if (result.value.id === null) {
      message = fill(de.proposal.dropped, { n: noMatch });
      return;
    }
    reviewing = { id: result.value.id, noMatch };
  }

  function runPicked(): void {
    const places = (picking ?? []).map((key) => {
      const [date = '', mealId = ''] = key.split('/');
      return { date, mealId };
    });
    void run(places);
  }
</script>

<div class="auto-plan">
  {#if waiting !== undefined && reviewing === undefined}
    <button
      use:tip={de.tips.plan.waiting}
      type="button"
      class="banner"
      onclick={() => {
        if (waiting !== undefined) reviewing = { id: waiting.id, noMatch: 0 };
      }}>{de.proposal.waiting}</button
    >
  {/if}

  {#if picking === undefined}
    <button
      type="button"
      class="secondary"
      use:tip={de.tips.plan.auto}
      aria-expanded={open}
      aria-controls="auto-plan-sheet"
      onclick={() => {
        if (offline) message = de.proposal.offline;
        else open = !open;
      }}>{de.plan.autoPlan}</button
    >
  {:else}
    <p class="hint">{de.plan.autoPickHint}</p>
    <div class="row">
      <button
        use:tip={de.tips.plan.autoRun}
        type="button"
        class="primary"
        disabled={busy || offline || picking.length === 0}
        onclick={runPicked}><Sparkle />{fill(de.plan.autoRun, { n: picking.length })}</button
      >
      <button
        use:tip={de.tips.common.cancel}
        type="button"
        class="secondary"
        onclick={() => {
          picking = undefined;
        }}><Close />{de.plan.cancel}</button
      >
    </div>
  {/if}

  {#if open && picking === undefined}
    <div id="auto-plan-sheet" class="sheet card" role="group" aria-label={de.plan.autoPlan}>
      <button
        use:tip={de.tips.plan.autoWeek}
        type="button"
        disabled={busy || thisWeek.length === 0}
        onclick={() => void run(thisWeek)}><Sparkle />{de.plan.autoWeek}</button
      >
      <button
        use:tip={de.tips.plan.autoNextWeek}
        type="button"
        disabled={busy || nextWeek.length === 0}
        onclick={() => void run(nextWeek)}><Sparkle />{de.plan.autoNextWeek}</button
      >
      <button
        use:tip={de.tips.plan.autoPick}
        type="button"
        disabled={busy}
        onclick={() => {
          open = false;
          picking = [];
        }}><Check />{de.plan.autoPick}</button
      >
      <a use:tip={de.tips.plan.chat} class="button ghost" href="/plan/chat"
        ><Sparkle />{de.chat.entry}</a
      >
    </div>
  {/if}
  {#if message}<p class="message" role="status">{message}</p>{/if}
</div>

{#if reviewing !== undefined}
  <ProposalReview
    id={reviewing.id}
    noMatch={reviewing.noMatch}
    {settings}
    {offline}
    {notify}
    {onPull}
    onClose={async () => {
      reviewing = undefined;
      await onApplied();
      await loadWaiting();
    }}
  />
{/if}

<style>
  .auto-plan {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5rem;
    margin: 0.5rem 0 1rem;
  }
  .banner {
    width: 100%;
    justify-content: flex-start;
    border-left: 4px solid var(--accent);
    font-weight: 600;
  }
  .sheet {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: var(--space-3);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .hint {
    margin: 0;
    color: var(--muted);
  }
  .message {
    margin: 0;
    font-weight: 600;
  }
</style>
