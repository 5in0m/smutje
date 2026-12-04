<!-- Product as a read-only card; editing behind the button (U20) (ARCHITECTURE.md §8, ADR-012, ADR-017). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { listPeopleResponse, type PersonView } from '../../domain/contract/accounts.ts';
  import { currentPrice, formatCents } from '../../domain/model/product.ts';
  import type { Food, Product } from '../../domain/model/schema.ts';
  import { getJson } from '../api/client.ts';
  import PriceHistory from '../components/PriceHistory.svelte';
  import { de } from '../i18n/de.ts';
  import Pencil from '../icons/Pencil.svelte';
  import type { LocalStore } from '../local/store.ts';
  import { productOf } from '../offline/pantry-area.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { basePriceText, packText, priceLabel, priceRows } from '../product-form.ts';
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';

  let {
    id,
    store,
    offline,
  }: {
    id: string;
    store: LocalStore;
    offline: boolean;
  } = $props();

  let product = $state<Product | undefined>(undefined);
  let foods = $state<Food[]>([]);
  let currency = $state('EUR');
  let people = $state<PersonView[] | undefined>(undefined);
  let status = $state<'loading' | 'ready' | 'missing' | 'no-device'>('loading');

  const rows = $derived(product === undefined ? [] : priceRows(product, currency, people ?? []));
  const foodName = $derived(foods.find((food) => food.id === product?.foodId)?.name ?? '');
  const price = $derived.by(() => {
    const cents = product === undefined ? undefined : currentPrice(product);
    return cents === undefined ? '' : formatCents(cents, currency);
  });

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
    const snapshot = await readPantrySnapshot(store);
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    if (snapshot === undefined) {
      status = 'no-device';
      return;
    }
    const found = productOf(snapshot, id);
    if (found === undefined) {
      status = 'missing';
      return;
    }
    currency = snapshot.settings.currency;
    product = found.product;
    status = 'ready';
  }

  async function loadPeople(): Promise<void> {
    const result = await getJson('/api/people', listPeopleResponse);
    if (result.ok) people = result.value.people;
  }

  $effect(() => {
    untrack(() => {
      void load();
      if (!offline) void loadPeople();
    });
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

<section aria-labelledby="product-title" class="page">
  {#if loadFailed}
    <h2 id="product-title">{de.products.title}</h2>
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <h2 id="product-title">{de.products.title}</h2>
    <p>{de.recipes.loading}</p>
  {:else if status === 'no-device'}
    <h2 id="product-title">{de.products.title}</h2>
    <p class="empty">{de.pantry.noDevice}</p>
  {:else if status === 'missing' || product === undefined}
    <h2 id="product-title">{de.products.title}</h2>
    <p role="alert">{de.products.notFound}</p>
  {:else}
    <div class="page-head head">
      <h2 id="product-title">{product.name}</h2>
      <a
        use:tip={de.tips.products.edit}
        class="button secondary"
        href={`/produkte/${id}/bearbeiten`}><Pencil />{de.products.edit}</a
      >
    </div>
    <dl>
      {@render row(de.products.field.food, foodName)}
      {@render row(de.products.field.packKind, packText(product))}
      {@render row(
        priceLabel(product),
        price
          ? `${price}${basePriceText(product, currency) ? ` (${basePriceText(product, currency)})` : ''}`
          : '',
      )}
      {#if product.eans.length > 0}
        <div class="row">
          <dt>{de.products.field.eans}</dt>
          {#each product.eans as code (code)}<dd class="code">{code}</dd>{/each}
        </div>
      {/if}
    </dl>
    <PriceHistory {rows} withPerson={people !== undefined} />
  {/if}
</section>

<style>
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
  .code {
    font-variant-numeric: tabular-nums;
  }
  .empty {
    color: var(--muted);
  }
</style>
