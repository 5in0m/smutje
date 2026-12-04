<!-- „Umplanen“ at one plan entry: „Streichen“, „Ersetzen“ (suggestions as Smutje plans or free text), „Tauschen mit …“; then up to three variants with cost and reasons, a tap opens the review; only with connection (P9, ADR-019). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import Swap from '../icons/Swap.svelte';
  import { onMount } from 'svelte';
  import { invalidResponse } from '../../domain/contract/recipes.ts';
  import { planListResponse, type PlanEntryEntry } from '../../domain/contract/plan.ts';
  import { replanResponse, type ReplanResponse } from '../../domain/contract/replan.ts';
  import type { Suggestion } from '../../domain/contract/suggest.ts';
  import type { Recipe, Settings } from '../../domain/model/schema.ts';
  import { addDays } from '../../domain/model/week.ts';
  import { HORIZON_DAYS } from '../../domain/planner/replan.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { today } from '../clock.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { dayLabel } from '../plan-form.ts';
  import {
    costText,
    swapCandidates,
    swapProposal,
    variantName,
    variantReasons,
    type DirectReview,
  } from '../replan-view.ts';
  import { reasonText, shownReasons } from '../suggest-view.ts';
  import ProposalReview from './ProposalReview.svelte';
  import SuggestionList from './SuggestionList.svelte';

  let {
    entry,
    settings,
    recipes,
    offline,
    notify,
    onPull,
    onClose,
    onDone,
  }: {
    entry: PlanEntryEntry;
    settings: Settings;
    recipes: Recipe[];
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** Back to the entry. */
    onClose: () => void;
    /** A variant was applied or reviewed: the entry dialog closes too. */
    onDone: () => void | Promise<void>;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let way = $state<'choose' | 'replace' | 'swap'>('choose');
  let text = $state('');
  let busy = $state(false);
  let message = $state('');
  let answer = $state<ReplanResponse | undefined>(undefined);
  let others = $state<PlanEntryEntry[]>([]);
  let review = $state<DirectReview | undefined>(undefined);
  /** „Verwerfen“ in the review goes back to the variants; applying closes everything. */
  let applied = false;

  const titleOf = (e: PlanEntryEntry['entry']): string =>
    (e.recipeId === undefined ? undefined : recipes.find((r) => r.id === e.recipeId)?.title) ??
    e.text ??
    de.plan.unknownRecipe;
  const title = $derived(titleOf(entry.entry));
  const form = $derived({
    date: entry.entry.date,
    mealId: entry.entry.mealId,
    persons: String(entry.entry.persons),
    personIds: entry.entry.personIds === undefined ? undefined : [...entry.entry.personIds],
  });
  const mealName = (mealId: string): string =>
    settings.meals.find((m) => m.id === mealId)?.name ?? mealId;

  onMount(() => {
    dialog?.showModal();
  });

  function close(): void {
    dialog?.close();
    onClose();
  }

  async function variants(replacement: { recipeId: string } | { text: string } | null) {
    busy = true;
    message = '';
    const result = await sendJson(
      'POST',
      `/api/plan/${encodeURIComponent(entry.entry.id)}/replan`,
      { replacement },
      replanResponse,
    );
    busy = false;
    if (!result.ok) {
      const invalid = invalidResponse.safeParse(result.body);
      const codes = invalid.success ? invalid.data.findings.map((f) => f.code) : [];
      message =
        codes.includes('past') || codes.includes('cooked')
          ? de.replan.past
          : result.status === 0
            ? de.proposal.offline
            : de.errors.network;
      return;
    }
    answer = result.value;
    if (answer.variants.length === 0) message = de.replan.none;
  }

  function pick(suggestion: Suggestion): void {
    void variants({ recipeId: suggestion.recipeId });
  }

  function replaceByText(event: SubmitEvent): void {
    event.preventDefault();
    const typed = text.trim();
    if (typed !== '') void variants({ text: typed });
  }

  async function loadOthers(): Promise<void> {
    way = 'swap';
    answer = undefined;
    const from = today();
    const to = addDays(entry.entry.date, HORIZON_DAYS);
    const result = await getJson(`/api/plan?from=${from}&to=${to}`, planListResponse);
    if (!result.ok) {
      message = result.status === 0 ? de.proposal.offline : de.errors.network;
      return;
    }
    others = swapCandidates(result.value.entries, entry, from);
  }

  function swapWith(other: PlanEntryEntry): void {
    const { proposal, entryVersions } = swapProposal(entry, other);
    const titles = Object.fromEntries(
      [entry.entry, other.entry].flatMap((e) =>
        e.recipeId === undefined ? [] : [[e.recipeId, titleOf(e)]],
      ),
    );
    review = {
      proposal,
      entryVersions,
      before: { [entry.entry.id]: entry.entry, [other.entry.id]: other.entry },
      titles,
      allowEntryIds: [entry.entry.id, other.entry.id],
    };
  }

  function choose(variant: ReplanResponse['variants'][number]): void {
    if (answer === undefined) return;
    review = {
      proposal: variant.proposal,
      entryVersions: variant.entryVersions,
      before: answer.before,
      titles: answer.titles,
      allowEntryIds: [entry.entry.id],
    };
  }
</script>

<dialog
  bind:this={dialog}
  class="replan"
  aria-labelledby="replan-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  <h2 id="replan-title">{fill(de.replan.title, { title })}</h2>
  {#if offline}<p class="message" role="status">{de.proposal.offline}</p>{/if}
  <div class="ways" role="group">
    <button
      use:tip={de.tips.plan.replanDrop}
      type="button"
      class="secondary"
      disabled={offline || busy}
      onclick={() => {
        way = 'choose';
        void variants(null);
      }}><Close />{de.replan.drop}</button
    >
    <button
      use:tip={de.tips.plan.replanReplace}
      type="button"
      class="secondary"
      disabled={offline || busy}
      aria-expanded={way === 'replace'}
      onclick={() => {
        way = 'replace';
        answer = undefined;
        message = '';
      }}><Swap />{de.replan.replace}</button
    >
    <button
      use:tip={de.tips.plan.replanSwap}
      type="button"
      class="secondary"
      disabled={offline || busy}
      aria-expanded={way === 'swap'}
      onclick={loadOthers}><Swap />{de.replan.swap}</button
    >
  </div>

  {#if way === 'replace' && answer === undefined && !offline}
    <form class="free" onsubmit={replaceByText}>
      <label>
        {de.replan.replaceText}
        <input bind:value={text} name="replacement" autocomplete="off" maxlength="200" />
      </label>
      <button
        use:tip={de.tips.plan.replanText}
        type="submit"
        class="primary"
        disabled={busy || text.trim() === ''}
        ><Check />
        {de.replan.replace}
      </button>
    </form>
    <SuggestionList {form} entryId={entry.entry.id} mode="auto" onPick={pick} />
  {/if}

  {#if way === 'swap' && answer === undefined}
    <ul class="others">
      {#each others as other (other.entry.id)}
        <li>
          <button
            use:tip={de.tips.plan.replanOther}
            type="button"
            class="other"
            onclick={() => {
              swapWith(other);
            }}
          >
            <span class="title">{titleOf(other.entry)}</span>
            <span class="where">{dayLabel(other.entry.date)}, {mealName(other.entry.mealId)}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if answer !== undefined && answer.variants.length > 0}
    <section aria-labelledby="replan-variants">
      <h3 id="replan-variants">{de.replan.variants}</h3>
      <ul class="variants">
        {#each answer.variants as variant, index (index)}
          <li>
            <button
              use:tip={de.tips.plan.replanVariant}
              type="button"
              class="variant"
              onclick={() => {
                choose(variant);
              }}
            >
              <span class="head">
                <span class="title">{variantName(variant)}</span>
                <span class="cost">{costText(variant, entry.entry.id)}</span>
              </span>
              <span class="reasons">
                {#each shownReasons(variantReasons(variant), 4) as reason, i (i)}
                  <span class="reason">{reasonText(reason)}</span>
                {/each}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if message}<p class="message" role="status">{message}</p>{/if}
  <div class="button-row actions">
    <button use:tip={de.tips.common.cancel} type="button" class="secondary" onclick={close}
      ><Close />{de.plan.cancel}</button
    >
  </div>
</dialog>

{#if review !== undefined}
  <ProposalReview
    direct={review}
    {settings}
    {offline}
    {notify}
    {onPull}
    onApplied={() => {
      applied = true;
    }}
    onClose={() => {
      review = undefined;
      if (!applied) return;
      dialog?.close();
      void onDone();
    }}
  />
{/if}

<style>
  dialog {
    width: min(32rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 2rem);
    overflow: auto;
  }
  h2 {
    margin-top: 0;
  }
  h3 {
    margin: 1rem 0 0.5rem;
    font-size: 1rem;
  }
  .ways,
  .actions {
    margin-top: 1rem;
  }
  .free {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 1rem 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  ul {
    margin: 0.75rem 0 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .variant,
  .other {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-1);
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-s);
    background: var(--surface);
    text-align: left;
  }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
  }
  .title {
    font-weight: 600;
  }
  .cost,
  .where,
  .reason {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .reasons {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }
  .message {
    font-weight: 600;
  }
</style>
