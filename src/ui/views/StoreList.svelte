<!-- Stores from the server: name and how many foods are bought there; managing them needs a connection (ARCHITECTURE.md §8, ADR-014). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import Cart from '../icons/Cart.svelte';
  import { untrack } from 'svelte';
  import { storeListResponse, type StoreEntry } from '../../domain/contract/stores.ts';
  import { getJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import { track } from '../track.ts';

  let { reloadKey, offline }: { reloadKey: number; offline: boolean } = $props();

  /** `undefined` until read. */
  let stores = $state<StoreEntry[] | undefined>(undefined);
  let message = $state('');

  async function load(): Promise<void> {
    message = '';
    const result = await getJson('/api/stores', storeListResponse);
    if (result.ok) stores = result.value.stores;
    else message = result.status === 0 ? de.pantry.needOnline : de.errors.network;
  }

  $effect(() => {
    track(reloadKey, offline);
    untrack(() => void load());
  });
</script>

<section aria-labelledby="stores-title" class="page">
  <div class="page-head">
    <h2 id="stores-title">{de.stores.title}</h2>
  </div>
  <div class="button-row">
    <a use:tip={de.tips.stores.toShopping} class="button ghost" href="/einkauf"
      ><Cart />{de.nav.shopping}</a
    >
    {#if offline}
      <button use:tip={de.tips.stores.new} type="button" class="primary" disabled
        ><Plus />{de.stores.new}</button
      >
    {:else}
      <a use:tip={de.tips.stores.new} class="button primary" href="/laeden/neu"
        ><Plus />{de.stores.new}</a
      >
    {/if}
  </div>

  {#if offline}<p class="message" role="status">{de.pantry.needOnline}</p>{/if}

  {#if message && !offline}
    <p class="message" role="alert">{message}</p>
  {:else if stores === undefined}
    {#if !offline}<p>{de.recipes.loading}</p>{/if}
  {:else if stores.length === 0}
    <p class="empty">{de.stores.empty}</p>
  {:else}
    <ul class="list">
      {#each stores as { store } (store.id)}
        <li>
          <a href={`/laeden/${store.id}/bearbeiten`}>
            <span class="name">{store.name}</span>
            <span class="meta"
              >{de.stores.field.foods}: {store.foodIds.length +
                (store.productIds?.length ?? 0)}</span
            >
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .list {
    margin: 1rem 0 0;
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
    min-height: 56px;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
  }
  .name {
    font-weight: 600;
  }
  .meta {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .empty {
    color: var(--muted);
  }
</style>
