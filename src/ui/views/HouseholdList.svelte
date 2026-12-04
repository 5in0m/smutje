<!-- Page "Haushaltsartikel": household foods from the snapshot on the device, grouped by aisle, with search; readable without connection; new and edit only with connection (P29, D2, ADR-049, ADR-017). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import Plus from '../icons/Plus.svelte';
  import Tag from '../icons/Tag.svelte';
  import Leaf from '../icons/Leaf.svelte';
  import { untrack } from 'svelte';
  import type { Food } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import SyncButton from '../components/SyncButton.svelte';
  import { HOUSEHOLD_AISLES } from '../../domain/foods/household.ts';
  import { groupHousehold, type HouseholdAisle } from '../household-list.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { track } from '../track.ts';

  let {
    reloadKey,
    device,
    store,
    offline,
    onPull,
    selected,
  }: {
    reloadKey: number;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** The article shown on the right in the split view, marked in the list. */
    selected?: string | undefined;
  } = $props();

  /** `undefined` until read, `null` without a copy on the device. */
  let foods = $state<Food[] | null | undefined>(undefined);
  /** The food ids of the pantry entries; `null` without a copy of the pantry on the device. */
  let stocked = $state<ReadonlySet<string> | null>(null);
  let query = $state('');
  let aisle = $state<HouseholdAisle | ''>('');
  let stock = $state<'all' | 'in' | 'out'>('all');

  const info = $derived(device.areas.recipes);
  const groups = $derived(
    groupHousehold(foods ?? [], { query, aisle, stock }, stocked ?? new Set<string>()),
  );
  const total = $derived(groups.reduce((sum, group) => sum + group.foods.length, 0));

  /** Counts the reads; a failed read shows the hint instead of „Lädt …“ forever (X5). */
  let loadRun = 0;
  let loadFailed = $state(false);

  async function load(): Promise<void> {
    const run = ++loadRun;
    loadFailed = false;
    try {
      await loadOnce();
    } catch {
      if (run === loadRun) loadFailed = true;
    }
  }

  async function loadOnce(): Promise<void> {
    foods = (await readRecipeSnapshot(store))?.foods ?? null;
    const pantry = await readPantrySnapshot(store);
    stocked =
      pantry === undefined
        ? null
        : new Set(
            pantry.items.flatMap((entry) =>
              entry.item.foodId === undefined ? [] : [entry.item.foodId],
            ),
          );
    if (stocked === null) stock = 'all';
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });
</script>

<section aria-labelledby="household-title" class="page">
  <h2 id="household-title">{de.household.title}</h2>
  <p class="intro">{de.household.intro}</p>

  {#if offline}<p class="message" role="status">{de.foods.needOnline}</p>{/if}

  <div class="sync">
    <SyncButton area="recipes" {device} {onPull} />
  </div>

  <p class="new">
    <a use:tip={de.tips.foods.toFoods} class="button ghost" href="/lebensmittel"
      ><Leaf />{de.foods.title}</a
    >
    <a use:tip={de.tips.foods.toProducts} class="button ghost" href="/produkte"
      ><Tag />{de.household.toProducts}</a
    >
    {#if offline}
      <button use:tip={de.tips.foods.newArticle} type="button" class="primary" disabled
        ><Plus />{de.household.new}</button
      >
    {:else}
      <a use:tip={de.tips.foods.newArticle} class="button primary" href="/haushaltsartikel/neu"
        ><Plus />{de.household.new}</a
      >
    {/if}
  </p>

  <div class="head">
    <label class="search">
      {de.household.search}
      <input type="search" bind:value={query} autocomplete="off" />
    </label>
    <label class="aisle">
      {de.household.aisle}
      <select bind:value={aisle}>
        <option value="">{de.household.allAisles}</option>
        {#each HOUSEHOLD_AISLES as id (id)}
          <option value={id}>{de.aisles[id]}</option>
        {/each}
      </select>
    </label>
  </div>

  <div class="filters">
    <button
      use:tip={de.tips.foods.filterInStock}
      class="secondary"
      type="button"
      aria-pressed={stock === 'in'}
      disabled={stocked === null}
      onclick={() => (stock = stock === 'in' ? 'all' : 'in')}
    >
      {de.household.filterInStock}
    </button>
    <button
      use:tip={de.tips.foods.filterNotInStock}
      class="secondary"
      type="button"
      aria-pressed={stock === 'out'}
      disabled={stocked === null}
      onclick={() => (stock = stock === 'out' ? 'all' : 'out')}
    >
      {de.household.filterNotInStock}
    </button>
  </div>
  {#if stocked === null}<p class="hint">{de.household.noPantry}</p>{/if}

  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if foods === undefined}
    <p>{de.recipes.loading}</p>
  {:else if foods === null}
    <p class="empty">{de.foods.noDevice}</p>
  {:else if total === 0}
    <p class="empty">
      {query.trim() === '' && aisle === '' && stock === 'all'
        ? de.household.empty
        : de.household.noMatch}
    </p>
  {:else}
    <p class="count" role="status">{fill(de.household.count, { count: total })}</p>
    {#each groups as group (group.aisle)}
      <section class="group" aria-labelledby={`aisle-${group.aisle}`}>
        <h3 id={`aisle-${group.aisle}`}>{de.aisles[group.aisle]}</h3>
        <ul class="list">
          {#each group.foods as food (food.id)}
            <li>
              <a
                href={`/haushaltsartikel/${encodeURIComponent(food.id)}`}
                aria-current={food.id === selected ? 'true' : undefined}
              >
                <span class="name">{food.name}</span>
                {#if food.synonyms.length > 0}
                  <span class="meta">{food.synonyms.join(', ')}</span>
                {/if}
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
</section>

<style>
  .intro {
    margin: 0 0 0.5rem;
    min-height: 3em;
    color: var(--muted);
  }
  .sync {
    margin: 0.5rem 0 1rem;
  }
  .new {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0 0 1rem;
  }
  .new :is(a.button, button) {
    padding: 0 var(--space-2);
  }
  .head {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
  }
  .head label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  .filters button[aria-pressed='true'] {
    border-color: var(--primary);
    box-shadow: inset 0 0 0 1px var(--primary);
    font-weight: 600;
  }
  .count {
    margin: 0 0 0.5rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .hint {
    margin: -0.5rem 0 1rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  @media (min-width: 600px) {
    .head {
      grid-template-columns: 2fr 1fr;
    }
  }
  .group h3 {
    margin: 1.25rem 0 0.5rem;
    font-size: 1rem;
    color: var(--muted);
  }
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .list a {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-height: 44px;
    padding: 0.6rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
    border: 1px solid transparent;
  }
  .list a:hover {
    border-color: var(--border);
  }
  .name {
    font-weight: 600;
  }
  .meta {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .empty {
    color: var(--muted);
  }
</style>
