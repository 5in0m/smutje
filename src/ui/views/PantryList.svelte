<!-- Pantry from the device, grouped by location, expired and soon first, amounts in packs of the product, with search, "Vorrat abgleichen" and the number of products still to assign (V5); head with one main action, actions, links and tips (ADR-050) (ARCHITECTURE.md §8, ADR-011, ADR-012, ADR-017, ADR-028). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { mergePantryResponse, type PantrySnapshot } from '../../domain/contract/pantry.ts';
  import type { Food, PantryItem } from '../../domain/model/schema.ts';
  import { expiryState, groupByLocation, sortPantry } from '../../domain/model/pantry.ts';
  import { measuresOf } from '../../domain/foods/measures.ts';
  import { mergeGroups, mergeItems } from '../../domain/model/pantry-merge.ts';
  import { needsFood } from '../../domain/model/product.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { sendJson } from '../api/client.ts';
  import { today } from '../clock.ts';
  import HouseholdLocations from '../components/HouseholdLocations.svelte';
  import ConsumeSheet from '../components/ConsumeSheet.svelte';
  import PantryText from '../components/PantryText.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import UnsentBaskets from '../components/UnsentBaskets.svelte';
  import { de, fill } from '../i18n/de.ts';
  import BoxIn from '../icons/BoxIn.svelte';
  import ChevronRight from '../icons/ChevronRight.svelte';
  import Clipboard from '../icons/Clipboard.svelte';
  import Leaf from '../icons/Leaf.svelte';
  import Plus from '../icons/Plus.svelte';
  import Spray from '../icons/Spray.svelte';
  import Tag from '../icons/Tag.svelte';
  import TextLines from '../icons/TextLines.svelte';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { basketsToSend, takeBack, type WaitingBasket } from '../offline/basket-local.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import {
    expiryLabel,
    filterPantry,
    lacksHouseholdLocations,
    pantryAmount,
    pantryOfView,
  } from '../pantry-form.ts';
  import { isGroupOpen, toggleClosed } from '../pantry-groups.ts';
  import { stockText } from '../product-form.ts';
  import { tip } from '../tip.ts';
  import { track } from '../track.ts';

  let {
    reloadKey,
    device,
    store,
    offline,
    notify,
    onPull,
    admin,
  }: {
    reloadKey: number;
    notify: Notify;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** Only the admin may add the household places. */
    admin: boolean;
  } = $props();

  /** `undefined` until read, `null` without a copy on the device. */
  let snapshot = $state<PantrySnapshot | null | undefined>(undefined);
  let query = $state('');
  /** Which list is shown; kept on this device (D2). */
  let view = $state<'food' | 'household'>('food');
  /** Locations shown closed on this device; kept in the device meta (U12). */
  let closed = $state<string[]>([]);
  let entering = $state(false);
  let foods = $state<Food[]>([]);
  let waiting = $state<WaitingBasket[]>([]);
  let consuming = $state<{ item: PantryItem; version: number; waste: boolean } | undefined>(
    undefined,
  );
  const day = today();

  const info = $derived(device.areas.pantry);
  /** Ids of the foods that must never run out: their entries carry „Nie leer“ (V11). */
  const keptFoods = $derived(
    new Set(foods.filter((food) => food.keep !== undefined).map((food) => food.id)),
  );
  const toAssign = $derived(
    snapshot?.products.filter((entry) => needsFood(entry.product)).length ?? 0,
  );
  const groups = $derived.by(() => {
    if (snapshot === undefined || snapshot === null) return [];
    const { settings } = snapshot;
    const shown = pantryOfView(
      filterPantry(
        snapshot.items.map((entry) => entry.item),
        query,
      ),
      foods,
      view,
    );
    return groupByLocation(shown, settings.locations).map((group) => ({
      ...group,
      items:
        view === 'household'
          ? [...group.items].sort((a, b) => a.name.localeCompare(b.name, 'de'))
          : sortPantry(group.items, day, settings.soonDays),
    }));
  });
  const offerLocations = $derived(
    view === 'household' &&
      snapshot !== undefined &&
      snapshot !== null &&
      lacksHouseholdLocations(snapshot.settings.locations),
  );

  async function chooseView(choice: 'food' | 'household'): Promise<void> {
    view = choice;
    await store.writeMeta({ pantryView: choice });
  }

  /** Keeps a toggled location; a search only opens it for a while and keeps nothing. */
  async function rememberToggle(id: string, open: boolean): Promise<void> {
    if (query.trim() !== '') return;
    if (open === isGroupOpen(id, closed, '')) return;
    const next = toggleClosed(closed, id, open);
    closed = next;
    // `closed` is a reactive proxy, which IndexedDB cannot store; `next` is a plain array.
    await store.writeMeta({ pantryClosed: next });
  }

  /** Counts the reads; only the newest one writes its result (X2). */
  let loadRun = 0;

  /** Reads the device; a failed read counts as no copy instead of „Lädt …“ forever (X2). */
  async function load(): Promise<void> {
    const run = ++loadRun;
    try {
      const read = (await readPantrySnapshot(store)) ?? null;
      const recipes = await readRecipeSnapshot(store);
      const pending = await store.listPending();
      if (run !== loadRun) return;
      snapshot = read;
      foods = recipes?.foods ?? [];
      waiting = basketsToSend(pending);
    } catch {
      if (run === loadRun) snapshot = null;
    }
  }

  /** Entries that would go when this location is merged; counted like the server does, from the copy on the device (K9). */
  function mergeCount(locationId: string): number {
    if (snapshot === undefined || snapshot === null || locationId === '') return 0;
    const here = snapshot.items
      .map((entry) => entry.item)
      .filter((item) => item.locationId === locationId);
    let count = 0;
    for (const group of mergeGroups(here)) {
      const food = foods.find((entry) => entry.id === group[0]?.foodId);
      if (mergeItems(group, measuresOf(food)) !== undefined) count += group.length - 1;
    }
    return count;
  }

  async function merge(locationId: string): Promise<void> {
    const result = await sendJson('POST', '/api/pantry/merge', { locationId }, mergePantryResponse);
    if (!result.ok) {
      if (result.status === 409 || result.status === 404) await onPull('pantry');
      notify(de.errors.network, null);
      return;
    }
    notify(fill(de.pantry.merged, { n: result.value.merged }), result.value.tx, 'pantry');
    await onPull('pantry');
  }

  function consume(item: PantryItem, waste: boolean): void {
    const version = snapshot?.items.find((entry) => entry.item.id === item.id)?.version;
    if (version !== undefined) consuming = { item, version, waste };
  }

  async function takeBackBasket(basketId: string): Promise<void> {
    const pending = await store.listPending();
    const id = takeBack(pending, basketId);
    if (id === undefined) return;
    await store.removePending([id]);
    device.pending = (await store.listPending()).length;
    await load();
  }

  $effect(() => {
    untrack(() => {
      void store
        .readMeta()
        .then((meta) => {
          view = meta.pantryView ?? 'food';
          closed = meta.pantryClosed ?? [];
        })
        .catch(() => undefined);
    });
  });

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count, device.pending);
    untrack(() => void load());
  });
</script>

<section aria-labelledby="pantry-title" class="page">
  <div class="page-head">
    <h2 id="pantry-title">{de.pantry.title}</h2>
  </div>

  <div class="button-row">
    <a class="button primary" href="/vorrat/einlagern" use:tip={de.tips.pantry.stockIn}
      ><BoxIn />{de.pantry.stockIn}</a
    >
    <a class="button" href="/vorrat/erfassen" use:tip={de.tips.pantry.stocktake}
      ><Clipboard />{de.pantry.stocktake}</a
    >
    {#if offline}
      <button type="button" disabled use:tip={de.tips.pantry.new}><Plus />{de.pantry.new}</button>
    {:else}
      <a class="button" href="/vorrat/neu" use:tip={de.tips.pantry.new}><Plus />{de.pantry.new}</a>
    {/if}
    <button
      type="button"
      disabled={offline || entering || snapshot === undefined || snapshot === null}
      use:tip={de.tips.pantry.text}
      onclick={() => {
        entering = true;
      }}><TextLines />{de.pantryText.open}</button
    >
  </div>

  <div class="button-row">
    <a class="button ghost" href="/produkte" use:tip={de.tips.pantry.products}
      ><Tag />{de.nav.products}</a
    >
    <a class="button ghost" href="/lebensmittel" use:tip={de.tips.pantry.foods}
      ><Leaf />{de.pantry.toFoods}</a
    >
    <a class="button ghost" href="/haushaltsartikel" use:tip={de.tips.pantry.household}
      ><Spray />{de.nav.household}</a
    >
  </div>

  {#if offerLocations}
    <HouseholdLocations
      {admin}
      {offline}
      {device}
      {notify}
      onAdded={async () => {
        await onPull('pantry');
      }}
    />
  {/if}

  {#if toAssign > 0 && view === 'food'}
    <p class="to-assign"><a href="/produkte">{fill(de.pantry.toAssignHint, { n: toAssign })}</a></p>
  {/if}

  <UnsentBaskets {waiting} onTakeBack={(id: string) => void takeBackBasket(id)} />

  {#if offline}<p class="message" role="status">{de.pantry.needOnline}</p>{/if}

  {#if offline}
    <p class="hint">{de.pantryText.offline}</p>
  {/if}
  {#if entering && !offline && snapshot !== undefined && snapshot !== null}
    <PantryText
      {foods}
      locations={snapshot.settings.locations}
      {notify}
      onSaved={async () => {
        await onPull('pantry');
      }}
      onClose={() => {
        entering = false;
      }}
    />
  {/if}

  <div class="sync">
    <SyncButton
      area="pantry"
      {device}
      {onPull}
      detail={info === undefined ? '' : fill(de.sync.onDevice, { count: info.count })}
    />
  </div>

  <div class="segmented" role="group" aria-label={de.pantry.title}>
    <button
      type="button"
      aria-pressed={view === 'food'}
      use:tip={de.tips.pantry.viewFood}
      onclick={() => void chooseView('food')}>{de.household.viewFood}</button
    >
    <button
      type="button"
      aria-pressed={view === 'household'}
      use:tip={de.tips.pantry.viewHousehold}
      onclick={() => void chooseView('household')}>{de.household.viewHousehold}</button
    >
  </div>

  <label class="search">
    {de.pantry.search}
    <input type="search" bind:value={query} autocomplete="off" />
  </label>

  {#if snapshot === undefined}
    <p>{de.recipes.loading}</p>
  {:else if snapshot === null}
    <p class="empty">{de.pantry.noDevice}</p>
  {:else if snapshot.items.length === 0}
    <p class="empty">{de.pantry.empty}</p>
  {:else if groups.length === 0}
    <p class="empty">{de.pantry.noMatch}</p>
  {:else}
    {#each groups as group (group.location.id)}
      <details
        class="group"
        open={isGroupOpen(group.location.id, closed, query)}
        ontoggle={(event) => void rememberToggle(group.location.id, event.currentTarget.open)}
      >
        <summary id={`location-${group.location.id}`}>
          <span
            >{fill(de.pantry.groupCount, {
              name: group.location.id === '' ? de.pantry.noLocation : group.location.name,
              n: group.items.length,
            })}</span
          >
          <ChevronRight />
        </summary>
        {#if !offline && mergeCount(group.location.id) > 0}
          <button
            class="button"
            type="button"
            use:tip={de.tips.pantry.merge}
            onclick={() => void merge(group.location.id)}
            >{fill(de.pantry.merge, { n: mergeCount(group.location.id) })}</button
          >
        {/if}
        <ul class="list">
          {#each group.items as item (item.id)}
            {@const state = expiryState(item.bestBefore, day, snapshot.settings.soonDays)}
            {@const label =
              view === 'household' ? '' : expiryLabel(item, day, snapshot.settings.soonDays)}
            <li>
              <a class="card" href={`/vorrat/${item.id}/bearbeiten`}>
                <span class="name">{item.name}</span>
                {#if item.leftover !== undefined}<span class="pill leftover"
                    >{de.pantry.leftover}</span
                  >{/if}
                {#if label}<span class={`pill ${state}`}>{label}</span>{/if}
                <span class="meta">
                  {stockText(
                    item,
                    snapshot.products.find((entry) => entry.product.id === item.productId)?.product,
                  ) ??
                    pantryAmount(
                      item,
                      measuresOf(foods.find((food) => food.id === item.foodId)).piece,
                    )}
                </span>
                {#if keptFoods.has(item.foodId ?? '')}<span class="pill keep">{de.pantry.keep}</span
                  >{/if}
              </a>
              <div
                class="button-row"
                role="group"
                aria-label={fill(de.consume.actionsFor, { name: item.name })}
              >
                <button
                  class="secondary"
                  type="button"
                  disabled={offline}
                  use:tip={de.tips.pantry.used}
                  onclick={() => {
                    consume(item, false);
                  }}>{de.consume.used}</button
                >
                <button
                  class="secondary"
                  type="button"
                  disabled={offline}
                  use:tip={de.tips.pantry.wasted}
                  onclick={() => {
                    consume(item, true);
                  }}>{de.consume.wasted}</button
                >
              </div>
            </li>
          {/each}
        </ul>
      </details>
    {/each}
  {/if}
  {#if consuming !== undefined}
    <ConsumeSheet
      item={consuming.item}
      product={snapshot?.products.find((entry) => entry.product.id === consuming?.item.productId)
        ?.product}
      version={consuming.version}
      waste={consuming.waste}
      {notify}
      {onPull}
      onClose={() => {
        consuming = undefined;
      }}
    />
  {/if}
</section>

<style>
  .to-assign {
    font-weight: 600;
  }
  .search {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    margin-bottom: 0.5rem;
    cursor: pointer;
    list-style: none;
    font-weight: 600;
    color: var(--muted);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary :global(svg) {
    transition: transform 150ms;
  }
  details[open] > summary :global(svg) {
    transform: rotate(90deg);
  }
  @media (prefers-reduced-motion: reduce) {
    summary :global(svg) {
      transition: none;
    }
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
    padding: var(--space-3) var(--space-4);
    color: var(--text);
    text-decoration: none;
  }
  .list a:hover {
    box-shadow: var(--shadow-2);
  }
  .name {
    font-weight: 600;
  }
  .pill {
    padding: 0 0.5rem;
    border-radius: 999px;
    font-size: 0.85rem;
    font-weight: 600;
  }
  .pill.expired {
    background: var(--accent);
    color: var(--on-accent);
  }
  .pill.soon {
    background: var(--soon);
    color: var(--on-soon);
  }
  .pill.leftover,
  .pill.keep {
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--text);
  }
  li > .button-row {
    margin-top: var(--space-2);
  }
  .meta {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .hint,
  .empty {
    color: var(--muted);
  }
</style>
