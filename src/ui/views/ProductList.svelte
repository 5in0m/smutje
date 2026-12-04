<!-- Products from the pantry copy on the device: head like „Lebensmittel“ and „Haushaltsartikel“ (U17); those without a food on top under „Noch zuordnen“ (V5), then „Inhalt fehlt“ (K4), then the rest by aisle; name, pack unit and fill, current price with base price and trend (ARCHITECTURE.md §8, ADR-012, ADR-017, ADR-048). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import Plus from '../icons/Plus.svelte';
  import Leaf from '../icons/Leaf.svelte';
  import Spray from '../icons/Spray.svelte';
  import { untrack } from 'svelte';
  import { normalizeName } from '../../domain/foods/normalize.ts';
  import type { PantrySnapshot } from '../../domain/contract/pantry.ts';
  import {
    currentPrice,
    formatCents,
    needsFill,
    needsFood,
    sortToAssign,
    sortToFill,
  } from '../../domain/model/product.ts';
  import type { Aisle, Food, Product } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import SyncButton from '../components/SyncButton.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { basePriceText, packText, priceTrendText } from '../product-form.ts';
  import { groupProducts, productAisles } from '../product-list.ts';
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
    /** The product shown on the right in the Zentrale (U4). */
    selected?: string | undefined;
  } = $props();

  /** `undefined` until read, `null` without a copy on the device. */
  let snapshot = $state<PantrySnapshot | null | undefined>(undefined);
  let foods = $state<Food[]>([]);
  let query = $state('');
  let aisle = $state<Aisle | ''>('');
  let stock = $state<'all' | 'in' | 'out'>('all');
  const info = $derived(device.areas.pantry);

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
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    snapshot = (await readPantrySnapshot(store)) ?? null;
  }

  /** Search only, for the two lists on top. */
  function matching(products: readonly Product[]): Product[] {
    const wanted = normalizeName(query);
    return products.filter(
      (product) => wanted === '' || normalizeName(product.name).includes(wanted),
    );
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });
</script>

{#snippet list(products: readonly Product[], currency: string)}
  <ul class="list">
    {#each products as product (product.id)}
      {@const cents = currentPrice(product)}
      {@const trend = priceTrendText(product)}
      {@const base = basePriceText(product, currency)}
      <li>
        <a
          href={`/produkte/${product.id}`}
          aria-current={product.id === selected ? 'true' : undefined}
        >
          <span class="name">{product.name}</span>
          {#if cents !== undefined}<span class="price"
              >{formatCents(cents, currency)}{base ? ` (${base})` : ''}</span
            >{/if}
          <span class="meta">
            {packText(product)}{#if trend}{packText(product) ? ' · ' : ''}{trend}{/if}
          </span>
        </a>
      </li>
    {/each}
  </ul>
{/snippet}

<section aria-labelledby="products-title" class="page">
  <h2 id="products-title">{de.products.title}</h2>
  <p class="intro">{de.products.intro}</p>

  {#if offline}<p class="message" role="status">{de.pantry.needOnline}</p>{/if}

  <div class="sync">
    <SyncButton area="pantry" {device} {onPull} detail="" />
  </div>

  <p class="new">
    <a use:tip={de.tips.products.toFoods} class="button ghost" href="/lebensmittel"
      ><Leaf />{de.products.toFoods}</a
    >
    <a use:tip={de.tips.products.toHousehold} class="button ghost" href="/haushaltsartikel"
      ><Spray />{de.products.toHousehold}</a
    >
    {#if offline}
      <button use:tip={de.tips.products.new} type="button" class="primary" disabled
        ><Plus />{de.products.new}</button
      >
    {:else}
      <a use:tip={de.tips.products.new} class="button primary" href="/produkte/neu"
        ><Plus />{de.products.new}</a
      >
    {/if}
  </p>

  {#if snapshot}
    <div class="head">
      <label class="search">
        {de.products.search}
        <input type="search" bind:value={query} autocomplete="off" />
      </label>
      <label class="aisle">
        {de.products.aisle}
        <select bind:value={aisle}>
          <option value="">{de.products.allAisles}</option>
          {#each productAisles( snapshot.products.map((entry) => entry.product), foods ) as id (id)}
            <option value={id}>{de.aisles[id]}</option>
          {/each}
        </select>
      </label>
    </div>

    <div class="filters">
      <button
        use:tip={de.tips.products.filterInStock}
        class="secondary"
        type="button"
        aria-pressed={stock === 'in'}
        onclick={() => (stock = stock === 'in' ? 'all' : 'in')}
      >
        {de.products.filterInStock}
      </button>
      <button
        use:tip={de.tips.products.filterNotInStock}
        class="secondary"
        type="button"
        aria-pressed={stock === 'out'}
        onclick={() => (stock = stock === 'out' ? 'all' : 'out')}
      >
        {de.products.filterNotInStock}
      </button>
    </div>
  {/if}

  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if snapshot === undefined}
    <p>{de.recipes.loading}</p>
  {:else if snapshot === null}
    <p class="empty">{de.pantry.noDevice}</p>
  {:else if snapshot.products.length === 0}
    <p class="empty">{de.products.empty}</p>
  {:else}
    {@const currency = snapshot.settings.currency}
    {@const all = snapshot.products.map((entry) => entry.product)}
    {@const toAssign = matching(sortToAssign(all))}
    {#if toAssign.length > 0}
      <section class="to-assign" aria-labelledby="to-assign-title">
        <h3 id="to-assign-title">{fill(de.products.toAssign, { n: toAssign.length })}</h3>
        <p class="help">{de.products.toAssignHelp}</p>
        {@render list(toAssign, currency)}
      </section>
    {/if}
    {@const toFill = matching(sortToFill(all).filter((product) => !needsFood(product)))}
    {#if toFill.length > 0}
      <section class="to-assign" aria-labelledby="to-fill-title">
        <h3 id="to-fill-title">{fill(de.products.toFill, { n: toFill.length })}</h3>
        <p class="help">{de.products.toFillHelp}</p>
        {@render list(toFill, currency)}
      </section>
    {/if}
    {@const stocked = new Set(
      snapshot.items.flatMap((entry) =>
        entry.item.productId === undefined ? [] : [entry.item.productId],
      ),
    )}
    {@const groups = groupProducts(
      all.filter((product) => !needsFood(product) && !needsFill(product)),
      foods,
      { query, aisle, stock },
      stocked,
    )}
    {#each groups as group (group.aisle)}
      <section class="group" aria-labelledby={`aisle-${group.aisle}`}>
        <h3 id={`aisle-${group.aisle}`}>{de.aisles[group.aisle]}</h3>
        {@render list(group.products, currency)}
      </section>
    {/each}
    {#if groups.length === 0 && toAssign.length === 0 && toFill.length === 0}
      <p class="empty">{de.products.noMatch}</p>
    {/if}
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
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
    min-height: 44px;
    padding: 0.75rem 1rem;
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
  .name {
    font-weight: 600;
  }
  .price {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }
  .meta {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .to-assign {
    margin-bottom: 1.5rem;
  }
  .to-assign h3 {
    margin: 0 0 0.25rem;
  }
  .help {
    margin: 0 0 0.75rem;
    color: var(--muted);
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .empty {
    color: var(--muted);
  }
</style>
