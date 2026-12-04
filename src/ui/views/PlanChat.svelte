<!-- „Mit eigenem Chat planen“: choose places, copy the text for a chat of one's choice, paste the answer back and see the same review as for an assistant over MCP; only with connection (Z4, ADR-037). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Search from '../icons/Search.svelte';
  import Copy from '../icons/Copy.svelte';
  import { untrack } from 'svelte';
  import { chatContextResponse, pasteProposalResponse } from '../../domain/contract/assistant.ts';
  import type { PlanEntryEntry, PlanSnapshot } from '../../domain/contract/plan.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { sendJson } from '../api/client.ts';
  import { today } from '../clock.ts';
  import ProposalReview from '../components/ProposalReview.svelte';
  import { chatPlaces, contextErrorText, defaultChatPicked, pasteErrorText } from '../chat-view.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { dayLabel } from '../plan-form.ts';
  import { placeKey } from '../proposal-view.ts';
  import { track } from '../track.ts';

  let {
    reloadKey,
    device,
    store,
    offline,
    notify,
    onPull,
  }: {
    reloadKey: number;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  /** `undefined` until read, `null` without a copy on the device. */
  let snapshot = $state<PlanSnapshot | null | undefined>(undefined);
  let picked = $state<string[]>([]);
  let text = $state('');
  let truncated = $state(false);
  let copied = $state(false);
  let pasted = $state('');
  let busy = $state(false);
  let error = $state('');
  let reviewing = $state<string | undefined>(undefined);
  let field = $state<HTMLTextAreaElement | undefined>(undefined);
  const now = today();

  const info = $derived(device.areas.plan);
  const places = $derived(
    snapshot === null || snapshot === undefined
      ? []
      : chatPlaces(
          snapshot.entries.map((e: PlanEntryEntry) => e.entry),
          snapshot.settings,
          now,
        ),
  );
  const mealName = (mealId: string): string =>
    snapshot?.settings.meals.find((meal) => meal.id === mealId)?.name ?? mealId;

  async function load(): Promise<void> {
    try {
      snapshot = (await readPlanSnapshot(store)) ?? null;
    } catch {
      snapshot = null;
    }
    picked = defaultChatPicked(places);
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });

  // Another choice makes the text stale.
  function choose(): void {
    text = '';
    copied = false;
    error = '';
  }

  async function copy(): Promise<void> {
    busy = true;
    error = '';
    copied = false;
    const slots = places.filter((place) => picked.includes(placeKey(place)));
    const result = await sendJson('POST', '/api/assistant/context', { slots }, chatContextResponse);
    busy = false;
    if (!result.ok) {
      error = contextErrorText(result.status, result.body);
      return;
    }
    text = result.value.text;
    truncated = result.value.truncated;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // No clipboard: the text stands in a read-only field, marked for copying by hand.
      await Promise.resolve();
      field?.focus();
      field?.select();
    }
  }

  async function showPreview(): Promise<void> {
    busy = true;
    error = '';
    const result = await sendJson(
      'POST',
      '/api/plan/proposals/paste',
      { text: pasted },
      pasteProposalResponse,
    );
    busy = false;
    if (!result.ok) {
      error = pasteErrorText(result.status, result.body);
      return;
    }
    reviewing = result.value.id;
  }
</script>

<section aria-labelledby="chat-title" class="page">
  <h2 id="chat-title">{de.chat.title}</h2>
  {#if offline}
    <p class="message" role="status">{de.chat.offline}</p>
  {:else if snapshot === undefined}
    <p>{de.recipes.loading}</p>
  {:else if snapshot === null}
    <p class="empty">{de.plan.noDevice}</p>
  {:else}
    <p class="hint">{de.chat.intro}</p>

    <fieldset>
      <legend>{de.chat.step1}</legend>
      {#each places as place (placeKey(place))}
        <label class="choice">
          <input
            type="checkbox"
            value={placeKey(place)}
            bind:group={picked}
            disabled={busy}
            onchange={choose}
          />
          {fill(de.plan.autoPlace, { day: dayLabel(place.date), meal: mealName(place.mealId) })}
        </label>
      {:else}
        <p class="hint">{de.ask.none}</p>
      {/each}
    </fieldset>

    <h3>{de.chat.step2}</h3>
    <p class="hint">{de.chat.privacy}</p>
    <div class="button-row">
      <button
        use:tip={de.tips.plan.chatCopy}
        type="button"
        class="secondary"
        disabled={busy || picked.length === 0}
        onclick={copy}><Copy />{de.chat.copy}</button
      >
    </div>
    {#if copied}<p class="ok" role="status">{de.chat.copied}</p>{/if}
    {#if truncated && text !== ''}<p class="hint" role="status">{de.chat.truncated}</p>{/if}
    {#if text !== '' && !copied}
      <textarea rows="8" readonly bind:this={field} value={text} aria-label={de.chat.step2}
      ></textarea>
    {/if}

    <h3>{de.chat.step3}</h3>
    <textarea rows="6" bind:value={pasted} aria-label={de.chat.answer} disabled={busy}></textarea>
    <div class="button-row">
      <button
        use:tip={de.tips.plan.chatPreview}
        type="button"
        class="primary"
        disabled={busy || pasted.trim() === ''}
        onclick={showPreview}><Search />{de.chat.preview}</button
      >
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  {/if}
</section>

{#if reviewing !== undefined && snapshot}
  <ProposalReview
    id={reviewing}
    settings={snapshot.settings}
    {offline}
    {notify}
    {onPull}
    onClose={() => {
      reviewing = undefined;
      pasted = '';
      void load();
    }}
  />
{/if}

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  h2,
  h3 {
    margin: 0;
  }
  h3 {
    font-size: 1.05rem;
  }
  fieldset {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    padding: 0;
    font-weight: 600;
  }
  label.choice {
    display: flex;
    flex-direction: row;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  .hint {
    margin: 0;
    color: var(--muted);
  }
  .ok {
    margin: 0;
    font-weight: 600;
  }
  .error {
    margin: 0;
    font-weight: 600;
    color: var(--danger);
  }
</style>
