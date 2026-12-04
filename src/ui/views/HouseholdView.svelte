<!-- Household article as a read-only card; editing behind the button (U22) (ADR-049, ADR-022, ADR-017). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { Food } from '../../domain/model/schema.ts';
  import { de } from '../i18n/de.ts';
  import Pencil from '../icons/Pencil.svelte';
  import type { LocalStore } from '../local/store.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { unitLabel } from '../pantry-form.ts';
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';

  let { id, store }: { id: string; store: LocalStore } = $props();

  let food = $state<Food | undefined>(undefined);
  let locations = $state<{ id: string; name: string }[]>([]);
  let status = $state<'loading' | 'ready' | 'missing' | 'no-device'>('loading');

  const keepText = $derived.by(() => {
    const keep = food?.keep;
    if (keep === undefined) return '';
    if (keep.min === undefined || keep.unit === undefined) return de.keep.neverEmpty;
    return `${String(keep.min).replace('.', ',')} ${unitLabel(keep.unit)}`;
  });
  const locationName = $derived(
    locations.find((location) => location.id === food?.locationId)?.name ?? '',
  );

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
    const snapshot = await readRecipeSnapshot(store);
    if (snapshot === undefined) {
      status = 'no-device';
      return;
    }
    const found = snapshot.foods.find((entry) => entry.id === id);
    if (found === undefined) {
      status = 'missing';
      return;
    }
    locations = snapshot.settings.locations;
    food = found;
    status = 'ready';
  }

  $effect(() => {
    untrack(() => void load());
  });
</script>

{#snippet row(label: string, value: string)}
  {#if value}
    <div class="row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  {/if}
{/snippet}

<section aria-labelledby="household-item-title" class="page">
  <p class="back"><a href="/haushaltsartikel">← {de.household.title}</a></p>
  {#if loadFailed}
    <h2 id="household-item-title">{de.household.title}</h2>
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <h2 id="household-item-title">{de.household.title}</h2>
    <p>{de.recipes.loading}</p>
  {:else if status === 'no-device'}
    <h2 id="household-item-title">{de.household.title}</h2>
    <p class="empty">{de.foods.noDevice}</p>
  {:else if status === 'missing' || food === undefined}
    <h2 id="household-item-title">{de.household.title}</h2>
    <p role="alert">{de.household.notFound}</p>
  {:else}
    <div class="page-head head">
      <h2 id="household-item-title">{food.name}</h2>
      <a
        use:tip={de.tips.household.edit}
        class="button secondary"
        href={`/haushaltsartikel/${encodeURIComponent(id)}/bearbeiten`}
        ><Pencil />{de.household.edit}</a
      >
    </div>
    <dl>
      {@render row(de.foods.aisle, de.aisles[food.aisle])}
      {@render row(de.keep.neverEmpty, keepText)}
      {@render row(de.keep.location, locationName)}
      {@render row(de.foods.synonyms, food.synonyms.join(', '))}
    </dl>
  {/if}
</section>

<style>
  .back {
    margin: 0.5rem 0 0;
  }
  .head {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  dl {
    margin: 1rem 0 0;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .row dt {
    color: var(--muted);
    font-size: 0.875rem;
  }
  .row dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .empty {
    color: var(--muted);
  }
</style>
