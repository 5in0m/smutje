<!-- „Frag Smutje“ in the week plan: a wish or question, the places as boxes (the next free one ticked), what goes to the provider; the answer as text or as proposal in the review; only with connection and only when „Planen mit KI“ is on (M6, ADR-039). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Send from '../icons/Send.svelte';
  import Sparkle from '../icons/Sparkle.svelte';
  import { planAskResponse } from '../../domain/contract/plan-ask.ts';
  import { WISH_MAX } from '../../domain/ai/plan-input.ts';
  import type { PlanEntry, Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { sendJson } from '../api/client.ts';
  import { askErrorText, askOutcome, defaultPicked } from '../ask-view.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { dayLabel } from '../plan-form.ts';
  import { placeKey, weekPlaces } from '../proposal-view.ts';
  import ProposalReview from './ProposalReview.svelte';

  let {
    days,
    now,
    settings,
    entries,
    offline,
    notify,
    onPull,
    onApplied,
  }: {
    days: readonly string[];
    now: string;
    settings: Settings;
    entries: readonly Pick<PlanEntry, 'date' | 'mealId'>[];
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    onApplied: () => Promise<void>;
  } = $props();

  let open = $state(false);
  let wish = $state('');
  let picked = $state<string[]>([]);
  let busy = $state(false);
  let answer = $state('');
  let note = $state('');
  let error = $state('');
  let reviewing = $state<string | undefined>(undefined);

  const places = $derived(weekPlaces(days, now, settings, entries));
  const mealName = (mealId: string): string =>
    settings.meals.find((meal) => meal.id === mealId)?.name ?? mealId;

  function toggle(): void {
    open = !open;
    if (open) {
      picked = defaultPicked(places);
      answer = '';
      note = '';
      error = '';
    }
  }

  async function ask(): Promise<void> {
    busy = true;
    answer = '';
    note = '';
    error = '';
    const slots = places.filter((place) => picked.includes(placeKey(place)));
    const result = await sendJson(
      'POST',
      '/api/plan/ask',
      { wish: wish.trim(), slots },
      planAskResponse,
    );
    busy = false;
    if (!result.ok) {
      error = askErrorText(result.status, result.body);
      return;
    }
    const outcome = askOutcome(result.value);
    if (outcome.kind === 'error') {
      error = outcome.text;
      return;
    }
    note = outcome.note ?? '';
    if (outcome.kind === 'text') {
      answer = outcome.text;
      return;
    }
    open = false;
    wish = '';
    reviewing = outcome.id;
  }
</script>

<div class="ask">
  <button
    use:tip={de.tips.plan.ask}
    type="button"
    class="secondary"
    aria-expanded={open}
    aria-controls="ask-sheet"
    disabled={offline}
    onclick={toggle}><Sparkle />{de.ask.button}</button
  >

  {#if open}
    <section id="ask-sheet" class="sheet card" aria-labelledby="ask-title">
      <h3 id="ask-title">{de.ask.title}</h3>
      <textarea
        rows="3"
        maxlength={WISH_MAX}
        bind:value={wish}
        aria-label={de.ask.title}
        placeholder={de.ask.placeholder}
        disabled={busy}></textarea>
      <fieldset>
        <legend>{de.ask.slots}</legend>
        {#each places as place (placeKey(place))}
          <label class="choice">
            <input type="checkbox" value={placeKey(place)} bind:group={picked} disabled={busy} />
            {fill(de.plan.autoPlace, { day: dayLabel(place.date), meal: mealName(place.mealId) })}
          </label>
        {:else}
          <p class="hint">{de.ask.none}</p>
        {/each}
      </fieldset>
      <p class="hint">{de.ask.privacy}</p>
      <div class="button-row">
        <button
          use:tip={de.tips.plan.askSend}
          type="button"
          class="primary"
          disabled={busy || offline || wish.trim() === '' || picked.length === 0}
          onclick={ask}><Send />{de.ask.send}</button
        >
        <button use:tip={de.tips.common.cancel} type="button" class="secondary" onclick={toggle}
          ><Close />{de.plan.cancel}</button
        >
      </div>
      {#if answer}<p class="answer" role="status">{answer}</p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </section>
  {/if}
  {#if note}<p class="hint" role="status">{note}</p>{/if}
</div>

{#if reviewing !== undefined}
  <ProposalReview
    id={reviewing}
    {settings}
    {offline}
    {notify}
    {onPull}
    onClose={async () => {
      reviewing = undefined;
      await onApplied();
    }}
  />
{/if}

<style>
  .ask {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5rem;
    margin: 0 0 1rem;
  }
  .sheet {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: 100%;
    padding: var(--space-3);
  }
  h3 {
    margin: 0;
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
  .answer {
    margin: 0;
    white-space: pre-line;
  }
  .error {
    margin: 0;
    font-weight: 600;
    color: var(--danger);
  }
</style>
