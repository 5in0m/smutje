<!-- List "Ohne Lebensmittel": texts the import never matches to a food (e.g. Wasser); every account may change it, only with connection (ADR-031). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import Trash from '../icons/Trash.svelte';
  import { untrack } from 'svelte';
  import { ignoredTermsResponse, updateHouseholdResponse } from '../../domain/contract/settings.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import { track } from '../track.ts';

  let {
    reloadKey,
    notify,
    offline = false,
  }: { reloadKey: number; notify: Notify; offline?: boolean } = $props();

  /** `undefined` until read, `null` when the server could not be reached. */
  let terms = $state<string[] | null | undefined>(undefined);
  let version = $state<number | null>(null);
  let text = $state('');
  let failed = $state(false);
  let busy = $state(false);

  async function load(): Promise<void> {
    const result = await getJson('/api/settings/ignored-terms', ignoredTermsResponse);
    if (!result.ok) {
      terms = null;
      return;
    }
    terms = result.value.terms;
    version = result.value.version;
  }

  $effect(() => {
    track(reloadKey);
    untrack(() => void load());
  });

  async function save(next: string[]): Promise<void> {
    busy = true;
    failed = false;
    const result = await sendJson(
      'PUT',
      '/api/settings/ignored-terms',
      { terms: next, version },
      updateHouseholdResponse,
    );
    busy = false;
    if (!result.ok) {
      failed = true;
      await load();
      return;
    }
    notify(de.foods.saved, result.value.tx);
    text = '';
    await load();
  }

  function add(event: SubmitEvent): void {
    event.preventDefault();
    if (terms == null || text.trim() === '') return;
    void save([...terms, text]);
  }
</script>

<section class="page ignored" aria-labelledby="ignored-title">
  <h3 id="ignored-title">{de.foods.ignoredTitle}</h3>
  <p>{de.foods.ignoredIntro}</p>

  {#if terms === undefined}
    <p>{de.recipes.loading}</p>
  {:else if terms === null && !offline}
    <p class="error" role="alert">{de.errors.network}</p>
  {:else}
    {@const list = terms ?? []}
    {#if list.length === 0}
      {#if terms !== null}<p class="empty">{de.foods.ignoredEmpty}</p>{/if}
    {:else}
      <ul class="chips">
        {#each list as term (term)}
          <li>
            <span>{term}</span>
            <button
              use:tip={de.tips.foods.ignoredRemove}
              class="secondary icon-button"
              type="button"
              disabled={busy || offline}
              aria-label={`${term}: ${de.foods.ignoredRemove}`}
              onclick={() => void save(list.filter((entry) => entry !== term))}><Trash /></button
            >
          </li>
        {/each}
      </ul>
    {/if}
    <form class="add" onsubmit={add}>
      <input
        bind:value={text}
        name="ignored-term"
        maxlength="60"
        autocomplete="off"
        aria-label={de.foods.ignoredTitle}
        disabled={busy || offline}
      />
      <button
        use:tip={de.tips.foods.ignoredAdd}
        class="secondary"
        type="submit"
        disabled={busy || offline}><Plus />{de.foods.ignoredAdd}</button
      >
    </form>
    {#if failed}<p class="error" role="alert">{de.errors.network}</p>{/if}
  {/if}
</section>

<style>
  .ignored {
    margin-top: 2rem;
  }
  h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .empty {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  .chips {
    margin: 0 0 0.75rem;
    padding: 0;
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .chips li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding-left: 0.75rem;
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  .chips button {
    border: 0;
    border-left: 1px solid var(--border);
    border-radius: 0 6px 6px 0;
    padding: 0 0.75rem;
    font-size: 0.9rem;
  }
  .add {
    display: flex;
    gap: 0.5rem;
  }
  .add input {
    flex: 1;
    min-width: 0;
  }
</style>
