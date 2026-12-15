<!-- Page "Lebensmittel": foods from the snapshot on the device with search, aisle, "Hat Saison" and "Gerade nicht erhältlich"; readable without connection; "Noch zuordnen", "Ohne Lebensmittel" and, for the admin, "Zuordnung nachholen" with connection (ADR-017, ADR-022, ADR-031). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import Plus from '../icons/Plus.svelte';
  import Tag from '../icons/Tag.svelte';
  import Spray from '../icons/Spray.svelte';
  import { untrack } from 'svelte';
  import { recipeFoods } from '../../domain/foods/household.ts';
  import { inSeason, isAvailable } from '../../domain/foods/season.ts';
  import type { Aisle, Food } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { today } from '../clock.ts';
  import Badge from '../components/Badge.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import { filterFoods, FOOD_AISLES, foodLine } from '../food-list.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { track } from '../track.ts';
  import type { Notify } from '../notice.ts';
  import IgnoredTerms from './IgnoredTerms.svelte';
  import FoodBackfill from './FoodBackfill.svelte';
  import UnassignedFoods from './UnassignedFoods.svelte';

  let {
    reloadKey,
    device,
    store,
    offline,
    notify,
    onPull,
    selected,
    admin,
  }: {
    reloadKey: number;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** Only the admin sees "Zuordnung nachholen". */
    admin: boolean;
    /** The food shown on the right in the Zentrale (U4). */
    selected?: string | undefined;
  } = $props();
  /** Counts runs of "Zuordnung nachholen", so that "Noch zuordnen" reads again. */
  let backfills = $state(0);

  /** `undefined` until read, `null` without a copy on the device. */
  let foods = $state<Food[] | null | undefined>(undefined);
  let query = $state('');
  let aisle = $state<Aisle | ''>('');
  let season = $state(false);
  let unavailable = $state(false);
  /** Counts "Nie zuordnen" in "Noch zuordnen", so that "Ohne Lebensmittel" reads again. */
  let ignoredChanges = $state(0);
  const day = today();

  const info = $derived(device.areas.recipes);
  const shown = $derived(filterFoods(foods ?? [], { query, aisle, season, unavailable }, day));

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
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });
</script>

<section aria-labelledby="foods-title" class="page">
  <h2 id="foods-title">{de.foods.title}</h2>
  <p class="intro">{de.foods.intro}</p>

  {#if offline}<p class="message" role="status">{de.foods.needOnline}</p>{/if}

  <div class="sync">
    <SyncButton area="recipes" {device} {onPull} />
  </div>

  <p class="new">
    <a use:tip={de.tips.foods.toHousehold} class="button ghost" href="/haushaltsartikel"
      ><Spray />{de.foods.toHousehold}</a
    >
    <a use:tip={de.tips.foods.toProducts} class="button ghost" href="/produkte"
      ><Tag />{de.foods.toProducts}</a
    >
    {#if offline}
      <button use:tip={de.tips.foods.new} type="button" class="primary" disabled
        ><Plus />{de.foods.new}</button
      >
    {:else}
      <a use:tip={de.tips.foods.new} class="button primary" href="/lebensmittel/neu"
        ><Plus />{de.foods.new}</a
      >
    {/if}
  </p>

  <div class="head">
    <label class="search">
      {de.foods.search}
      <input type="search" bind:value={query} autocomplete="off" />
    </label>
    <label class="aisle">
      {de.foods.aisle}
      <select bind:value={aisle}>
        <option value="">{de.foods.allAisles}</option>
        {#each FOOD_AISLES as id (id)}
          <option value={id}>{de.aisles[id]}</option>
        {/each}
      </select>
    </label>
  </div>

  <div class="filters">
    <button
      use:tip={de.tips.foods.filterSeason}
      class="secondary"
      type="button"
      aria-pressed={season}
      onclick={() => (season = !season)}
    >
      {de.foods.filterSeason}
    </button>
    <button
      use:tip={de.tips.foods.filterUnavailable}
      class="secondary"
      type="button"
      aria-pressed={unavailable}
      onclick={() => (unavailable = !unavailable)}
    >
      {de.foods.filterUnavailable}
    </button>
  </div>

  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if foods === undefined}
    <p>{de.recipes.loading}</p>
  {:else if foods === null || foods.length === 0}
    <p class="empty">{de.foods.noDevice}</p>
  {:else}
    <p class="count" role="status">{fill(de.foods.count, { count: shown.length })}</p>
    <ul class="list">
      {#each shown as food (food.id)}
        <li>
          <a
            href={`/lebensmittel/${encodeURIComponent(food.id)}`}
            aria-current={food.id === selected ? 'true' : undefined}
          >
            <span class="text">
              <span class="name">{food.name}</span>
              <span class="meta">{foodLine(food)}</span>
            </span>
            {#if inSeason(food, day)}
              <Badge tone="good" text={de.season.badge} />
            {:else if !isAvailable(food, day)}
              <span class="unavailable">{de.foods.unavailable}</span>
            {/if}
          </a>
        </li>
      {/each}
    </ul>
  {/if}

  {#if !offline}
    {#if admin}
      {#each ['missing', 'all'] as const as mode (mode)}
        <FoodBackfill
          {mode}
          reloadKey={reloadKey + backfills}
          {notify}
          onDone={async () => {
            await onPull('recipes');
            await onPull('pantry');
            backfills += 1;
          }}
        />
      {/each}
    {/if}
    <UnassignedFoods
      reloadKey={reloadKey + backfills}
      foods={recipeFoods(foods ?? []).map((food) => ({ id: food.id, name: food.name }))}
      {notify}
      onAssigned={async () => {
        await onPull('recipes');
      }}
      onIgnored={() => {
        ignoredChanges += 1;
      }}
    />
  {/if}
  <IgnoredTerms reloadKey={reloadKey + ignoredChanges} {notify} {offline} />
</section>

<style>
  .intro {
    margin: 0 0 0.5rem;
    min-height: 3em;
    color: var(--muted);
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
  .sync {
    margin: 0.5rem 0 1rem;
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
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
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
  .list a[aria-current='true'] {
    background: var(--surface-2);
    /* A bar, so the choice does not rest on colour alone. */
    box-shadow: inset 0.25rem 0 0 var(--primary);
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }
  .name {
    font-weight: 600;
  }
  .meta {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .unavailable {
    flex: none;
    color: var(--muted);
    font-size: 0.85rem;
  }
  .empty {
    color: var(--muted);
  }
  @media (min-width: 600px) {
    .head {
      grid-template-columns: 2fr 1fr;
    }
  }
</style>
