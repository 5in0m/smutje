<!-- „Vorschläge“ in the dialog of a plan entry: five recipes for this day and meal with points, up to three reasons and the hints of blocks; „Weitere Vorschläge“ fetches the next five; a tap picks the recipe; only with connection (P9, ADR-018). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import { onMount } from 'svelte';
  import { suggestResponse, type Suggestion } from '../../domain/contract/suggest.ts';
  import { sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import { blockText, reasonText, shownReasons, suggestBody } from '../suggest-view.ts';
  import Badge from './Badge.svelte';

  let {
    form,
    entryId,
    mode = 'manual',
    onPick,
  }: {
    form: { date: string; mealId: string; persons: string; personIds: string[] | undefined };
    entryId: string | undefined;
    /** `auto` for a replacement (M5): only what Smutje would plan itself. */
    mode?: 'manual' | 'auto';
    onPick: (suggestion: Suggestion) => void;
  } = $props();

  let suggestions = $state<Suggestion[]>([]);
  let total = $state(0);
  let loading = $state(true);
  let failed = $state(false);

  onMount(() => {
    void load(0);
  });

  async function load(offset: number): Promise<void> {
    loading = true;
    failed = false;
    const result = await sendJson(
      'POST',
      '/api/plan/suggest',
      suggestBody(form, entryId, offset, mode),
      suggestResponse,
    );
    loading = false;
    if (!result.ok) {
      failed = true;
      return;
    }
    suggestions =
      offset === 0 ? result.value.suggestions : [...suggestions, ...result.value.suggestions];
    total = result.value.total;
  }
</script>

<section class="suggestions" aria-labelledby="suggest-title" aria-busy={loading}>
  <h3 id="suggest-title">{de.suggest.title}</h3>
  {#if failed}
    <p class="message" role="status">{de.errors.network}</p>
  {:else if !loading && suggestions.length === 0}
    <p role="status">{de.suggest.none}</p>
  {/if}
  <ul>
    {#each suggestions as suggestion (suggestion.recipeId)}
      <li>
        <button
          use:tip={de.tips.plan.pickSuggestion}
          type="button"
          class="suggestion"
          onclick={() => {
            onPick(suggestion);
          }}
        >
          <span class="head">
            <span class="title">{suggestion.title}</span>
            <span class="points">{fill(de.suggest.points, { n: suggestion.points })}</span>
          </span>
          {#if suggestion.blocks.length > 0}
            <span class="blocks">
              {#each suggestion.blocks as block (block.code)}<span>{blockText(block)}</span>{/each}
            </span>
          {/if}
          <span class="reasons">
            {#each shownReasons(suggestion.reasons) as reason (reason.code)}
              {#if reason.points > 0}
                <Badge tone="good" text={reasonText(reason)} />
              {:else}
                <span class="reason">{reasonText(reason)}</span>
              {/if}
            {/each}
          </span>
        </button>
      </li>
    {/each}
  </ul>
  {#if suggestions.length < total}
    <button
      use:tip={de.tips.plan.moreSuggestions}
      type="button"
      class="secondary"
      disabled={loading}
      onclick={() => load(suggestions.length)}
      ><Plus />
      {de.suggest.more}
    </button>
  {/if}
</section>

<style>
  .suggestions {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  h3 {
    margin: 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .suggestion {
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
    align-items: baseline;
    gap: var(--space-2);
  }
  .title {
    font-weight: 600;
  }
  .points {
    flex: none;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .blocks,
  .reasons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    font-size: 0.9rem;
  }
  .blocks {
    color: var(--danger);
    font-weight: 600;
  }
  .reason {
    color: var(--muted);
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
</style>
