<!-- Creates, changes or deletes a store: name, order of the aisles with up and down, the foods and products bought there; only with a connection (ARCHITECTURE.md §8, ADR-014). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import Trash from '../icons/Trash.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import { untrack } from 'svelte';
  import {
    conflictResponse,
    invalidResponse,
    writeResponse,
  } from '../../domain/contract/recipes.ts';
  import { storeListResponse } from '../../domain/contract/stores.ts';
  import type { Aisle, Food, Product } from '../../domain/model/schema.ts';
  import { aisleOrderOf } from '../../domain/model/stores.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import {
    chosenFoods,
    chosenProducts,
    foodMatches,
    moveAisle,
    productLabel,
    productMatches,
    storeFindings,
  } from '../store-form.ts';
  import { isDirty, setLeaveGuard, askLeave } from '../leave-guard.ts';

  let {
    id,
    notify,
    navigate,
    store,
    offline,
    onPull,
  }: {
    id: string | undefined;
    notify: Notify;
    navigate: (path: string) => void;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  let status = $state<'loading' | 'ready' | 'missing' | 'offline'>('loading');
  let name = $state('');
  let aisles = $state<Aisle[]>(aisleOrderOf(undefined));
  let foodIds = $state<string[]>([]);
  let productIds = $state<string[]>([]);
  let version = $state(0);
  let foods = $state<Food[]>([]);
  let products = $state<Product[]>([]);
  let query = $state('');
  let nameError = $state('');
  let message = $state('');
  let conflict = $state(false);
  let busy = $state(false);

  /** The form as loaded or last saved; typed changes differ from it (ADR-070). */
  let saved = $state<unknown>(undefined);
  const snapshot = (): unknown => ({
    name,
    aisles: $state.snapshot(aisles),
    foodIds: $state.snapshot(foodIds),
    productIds: $state.snapshot(productIds),
  });
  const dirty = $derived(status === 'ready' && isDirty(saved, snapshot()));
  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });

  const matches = $derived(foodMatches(foods, query, foodIds));
  const chosen = $derived(chosenFoods(foods, foodIds));
  const productHits = $derived(productMatches(products, query, productIds));
  const chosenProductList = $derived(chosenProducts(products, productIds));

  /** The store from the server; the foods from the recipe copy on the device. */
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
    status = 'loading';
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    products = (await readPantrySnapshot(store))?.products.map((entry) => entry.product) ?? [];
    if (id === undefined) {
      status = 'ready';
      saved = snapshot();
      return;
    }
    const result = await getJson('/api/stores', storeListResponse);
    if (!result.ok) {
      status = result.status === 0 ? 'offline' : 'missing';
      return;
    }
    const found = result.value.stores.find((entry) => entry.store.id === id);
    if (found === undefined) {
      status = 'missing';
      return;
    }
    name = found.store.name;
    aisles = aisleOrderOf(found.store);
    foodIds = [...found.store.foodIds];
    productIds = [...(found.store.productIds ?? [])];
    version = found.version;
    status = 'ready';
    saved = snapshot();
  }

  $effect(() => {
    untrack(() => void load());
  });

  function toggle(foodId: string, on: boolean): void {
    foodIds = on ? [...foodIds, foodId] : foodIds.filter((other) => other !== foodId);
  }

  function toggleProduct(productId: string, on: boolean): void {
    productIds = on
      ? [...productIds, productId]
      : productIds.filter((other) => other !== productId);
  }

  /** After every write the device takes the shopping list again, which carries the stores. */
  async function done(text: string, tx: number | null): Promise<void> {
    notify(text, tx, 'shopping');
    await onPull('shopping');
    setLeaveGuard(undefined);
    navigate('/laeden');
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    nameError = '';
    message = '';
    conflict = false;
    if (name.trim() === '') {
      nameError = de.findings.too_small;
      return;
    }
    busy = true;
    const body = { name: name.trim(), aisleOrder: aisles, foodIds, productIds };
    const result =
      id === undefined
        ? await sendJson('POST', '/api/stores', { store: body }, writeResponse)
        : await sendJson(
            'PUT',
            `/api/stores/${encodeURIComponent(id)}`,
            { store: body, version },
            writeResponse,
          );
    busy = false;
    if (result.ok) await done(de.undo.saved, result.value.tx);
    else failed(result.status, result.body);
  }

  let deleteDialog = $state<{ ask: () => Promise<boolean> }>();

  async function remove(): Promise<void> {
    if (id === undefined) return;
    if (!(await deleteDialog?.ask())) return;
    busy = true;
    const path = `/api/stores/${encodeURIComponent(id)}?version=${String(version)}`;
    const result = await sendJson('DELETE', path, undefined, writeResponse);
    busy = false;
    if (result.ok) await done(de.stores.deleted, result.value.tx);
    else failed(result.status, result.body);
  }

  /** After a conflict the copy on the device is outdated: take the shopping list again, then read the store. */
  async function reloadFromServer(): Promise<void> {
    if (dirty && !(await askLeave())) return;
    conflict = false;
    await onPull('shopping');
    await load();
  }

  function failed(code: number, body: unknown): void {
    const invalid = invalidResponse.safeParse(body);
    if (code === 422 && invalid.success) {
      const texts = storeFindings(invalid.data.findings);
      nameError = texts.name ?? '';
      message = texts.general ?? '';
    } else if (code === 409 && conflictResponse.safeParse(body).success) {
      conflict = true;
    } else if (code === 404) {
      status = 'missing';
    } else {
      message = code === 0 ? de.pantry.needOnline : de.errors.network;
    }
  }
</script>

<section aria-labelledby="store-editor-title" class="page">
  <h2 id="store-editor-title">{id === undefined ? de.stores.new : de.stores.title}</h2>

  {#if offline}<p class="message" role="status">{de.pantry.needOnline}</p>{/if}

  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if status === 'offline'}
    <p class="empty">{de.pantry.needOnline}</p>
  {:else if status === 'missing'}
    <p role="alert">{de.errors.network}</p>
  {:else}
    <form onsubmit={save} novalidate>
      <label>
        {de.stores.field.name}
        <input
          bind:value={name}
          name="name"
          autocomplete="off"
          maxlength="60"
          aria-invalid={nameError ? 'true' : undefined}
          aria-describedby={nameError ? 'error-name' : undefined}
        />
        {#if nameError}<span class="error" id="error-name">{nameError}</span>{/if}
      </label>

      <fieldset>
        <legend>{de.stores.field.aisles}</legend>
        <ol class="aisles">
          {#each aisles as aisle, index (aisle)}
            <li>
              <span class="aisle">{de.aisles[aisle]}</span>
              <button
                use:tip={de.tips.stores.up}
                type="button"
                class="move"
                aria-label={`${de.stores.up}: ${de.aisles[aisle]}`}
                disabled={index === 0}
                onclick={() => (aisles = moveAisle(aisles, index, -1))}>↑</button
              >
              <button
                use:tip={de.tips.stores.down}
                type="button"
                class="move"
                aria-label={`${de.stores.down}: ${de.aisles[aisle]}`}
                disabled={index === aisles.length - 1}
                onclick={() => (aisles = moveAisle(aisles, index, 1))}>↓</button
              >
            </li>
          {/each}
        </ol>
      </fieldset>

      <fieldset>
        <legend>{de.stores.field.foods}</legend>
        {#if chosen.length > 0}
          <h3 class="group">{de.stores.group.foods}</h3>
          <ul class="foods">
            {#each chosen as food (food.id)}
              <li>
                <label class="choice">
                  <input
                    type="checkbox"
                    checked
                    onchange={() => {
                      toggle(food.id, false);
                    }}
                  />
                  {food.name}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
        {#if chosenProductList.length > 0}
          <h3 class="group">{de.stores.group.products}</h3>
          <ul class="foods">
            {#each chosenProductList as product (product.id)}
              <li>
                <label class="choice">
                  <input
                    type="checkbox"
                    checked
                    onchange={() => {
                      toggleProduct(product.id, false);
                    }}
                  />
                  {product.name}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
        <input
          bind:value={query}
          type="search"
          name="food-search"
          autocomplete="off"
          aria-label={de.stores.field.foods}
        />
        {#if matches.length > 0}
          <h3 class="group">{de.stores.group.foods}</h3>
          <ul class="foods">
            {#each matches as food (food.id)}
              <li>
                <label class="choice">
                  <input
                    type="checkbox"
                    onchange={() => {
                      toggle(food.id, true);
                    }}
                  />
                  {food.name}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
        {#if productHits.length > 0}
          <h3 class="group">{de.stores.group.products}</h3>
          <ul class="foods">
            {#each productHits as product (product.id)}
              <li>
                <label class="choice">
                  <input
                    type="checkbox"
                    onchange={() => {
                      toggleProduct(product.id, true);
                    }}
                  />
                  {productLabel(product)}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      </fieldset>

      {#if message}<p class="message" role="alert">{message}</p>{/if}
      {#if conflict}
        <div class="message" role="alert">
          <p>{de.editor.conflictItem}</p>
          <button
            use:tip={de.tips.recipes.reload}
            class="secondary"
            type="button"
            onclick={reloadFromServer}><Sync />{de.editor.reload}</button
          >
        </div>
      {/if}

      <div class="button-row">
        <button
          use:tip={de.tips.common.save}
          type="submit"
          class="primary"
          disabled={busy || offline}><Check />{de.stores.save}</button
        >
        <a use:tip={de.tips.common.leave} class="button ghost" href="/laeden"
          ><Close />{de.editor.cancel}</a
        >
        {#if id !== undefined}
          <button
            use:tip={de.tips.stores.delete}
            type="button"
            class="danger"
            onclick={remove}
            disabled={busy || offline}
            ><Trash />
            {de.stores.delete}
          </button>
        {/if}
      </div>
    </form>
  {/if}
</section>

<ConfirmDialog
  bind:this={deleteDialog}
  text={fill(de.confirm.delete, { name: name.trim() })}
  confirm={de.stores.delete}
  confirmTip={de.tips.confirmDelete.yes}
  cancel={de.editor.cancel}
  cancelTip={de.tips.confirmDelete.no}
  danger
/>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  legend {
    margin-bottom: 0.5rem;
    font-weight: 600;
  }
  .aisles,
  .foods {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .aisles li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.25rem 0.5rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  .aisle {
    flex: 1;
  }
  .move {
    width: 44px;
    min-width: 44px;
    padding: 0;
  }
  label.choice {
    flex-direction: row;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    height: 1.25rem;
    margin: 0;
  }
  .group {
    margin: 0.5rem 0 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--muted);
  }
  .error,
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .empty {
    color: var(--muted);
  }
</style>
