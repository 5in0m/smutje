<!-- Creates, changes or deletes a pantry item; the food proposes the location, quick dates from today; product and its price per pack; with a product the amount in packs and an open rest (K2); a photo with „Was ist das?“ (ARCHITECTURE.md §8, ADR-011, ADR-012, ADR-017, ADR-038, ADR-048). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Trash from '../icons/Trash.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import { untrack } from 'svelte';
  import { aiStatusResponse } from '../../domain/contract/ai.ts';
  import type { PantryTextItem } from '../../domain/contract/pantry.ts';
  import type { ProductEntry } from '../../domain/contract/products.ts';
  import { setPriceResponse } from '../../domain/contract/products.ts';
  import {
    conflictResponse,
    invalidResponse,
    writeResponse,
  } from '../../domain/contract/recipes.ts';
  import { locationFor } from '../../domain/model/pantry.ts';
  import { packUnitOf } from '../../domain/model/package.ts';
  import { currentPrice } from '../../domain/model/product.ts';
  import type { Food, Settings } from '../../domain/model/schema.ts';
  import { UNIT_CODES } from '../../domain/model/units.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import PantryPackFields from '../components/PantryPackFields.svelte';
  import PantryPhoto from '../components/PantryPhoto.svelte';
  import { today } from '../clock.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { noteOwnTx, type DeviceState } from '../offline/device.ts';
  import { pantryOf, withoutPantryItem, withPantryItem } from '../offline/pantry-area.ts';
  import {
    changePantry,
    pantryItemFromDraft,
    readPantrySnapshot,
  } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import {
    findFood,
    QUICK_DATES,
    quickDate,
    showsBestBefore,
    fromPantryForm,
    pantryFindings,
    toPantryForm,
    unitLabel,
    type PantryField,
    type PantryForm,
  } from '../pantry-form.ts';
  import { askLeave, isDirty, setLeaveGuard } from '../leave-guard.ts';
  import { amountOfPacks, packStateOf, type PackState } from '../pantry-packs.ts';
  import { applySuggestion } from '../pantry-photo.ts';
  import { centsInput, parseCents, priceLabel, productsForFood } from '../product-form.ts';

  let {
    id,
    notify,
    navigate,
    device,
    store,
    offline,
    onPull,
  }: {
    id: string | undefined;
    notify: Notify;
    navigate: (path: string) => void;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  let form = $state<PantryForm | undefined>(undefined);
  let version = $state(0);
  let foods = $state<Food[]>([]);
  let locations = $state<Settings['locations']>([]);
  let products = $state<ProductEntry[]>([]);
  /** Price per pack of the chosen product, as typed; saved through `…/price` when it changes. */
  let price = $state('');
  let priceError = $state<string | undefined>(undefined);
  /** With a product whose packs fit the amount: packs and open rest instead of amount and unit (ADR-048). */
  let packState = $state<PackState | undefined>(undefined);
  let openError = $state<string | undefined>(undefined);
  let status = $state<'loading' | 'ready' | 'missing' | 'no-device'>('loading');
  let errors = $state<Partial<Record<PantryField, string>>>({});
  let conflict = $state(false);
  let busy = $state(false);
  let aiReady = $state(false);
  /** The location follows the food until the user picks one; an existing item keeps its own. */
  let locationChosen = false;
  /** The item created by this form when the price failed afterwards: a second save changes it, not creates another. */
  let createdId = $state<string | undefined>(undefined);
  const itemId = $derived(id ?? createdId);

  /** The form as loaded or last saved, packs and price included; typed changes differ from it (ADR-070). */
  type Typed = { form: unknown; price: string; packState: unknown };
  let baseline = $state<Typed | undefined>(undefined);
  const typed = (): Typed => ({
    form: $state.snapshot(form),
    price,
    packState: $state.snapshot(packState),
  });
  const dirty = $derived(status === 'ready' && isDirty(baseline, typed()));
  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });

  const chosen = $derived(products.find((entry) => entry.product.id === form?.productId));
  const offered = $derived.by(() => {
    if (form === undefined) return [];
    const food = findFood(foods, form.food);
    const list = productsForFood(
      products.map((entry) => entry.product),
      food?.id,
    );
    // The chosen product stays in the list even if the food changed.
    const own = chosen?.product;
    return own === undefined || list.includes(own) ? list : [own, ...list];
  });

  /** Item and settings from the pantry copy, foods from the recipe copy on the device. */
  async function load(): Promise<void> {
    status = 'loading';
    errors = {};
    const snapshot = await readPantrySnapshot(store);
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    if (snapshot === undefined) {
      status = 'no-device';
      return;
    }
    const found = id === undefined ? undefined : pantryOf(snapshot, id);
    if (id !== undefined && found === undefined) {
      status = 'missing';
      return;
    }
    locations = snapshot.settings.locations;
    products = snapshot.products;
    version = found?.version ?? 0;
    locationChosen = found !== undefined;
    form = toPantryForm(found?.item, foods, locationFor(undefined, locations));
    const product = products.find((entry) => entry.product.id === form?.productId)?.product;
    price = centsInput(product === undefined ? undefined : currentPrice(product));
    priceError = undefined;
    packState = packStateOf(form.amount, form.unit, product);
    openError = undefined;
    baseline = typed();
    status = 'ready';
  }

  /** Writes packs and open rest into amount and unit of the form; false for a rest that does not read; 0 packs of
   * an item without amount keep it without. */
  function flushPacks(): boolean {
    if (form === undefined || packState === undefined) return true;
    const total = amountOfPacks(packState);
    openError = total === undefined ? de.findings.other : undefined;
    if (total === undefined) return false;
    // An item without amount stays „Menge offen“ until a pack is counted.
    if (total.amount === '0' && form.amount.trim() === '') return true;
    form.amount = total.amount;
    form.unit = total.unit;
    return true;
  }

  $effect(() => {
    untrack(() => void load());
  });

  $effect(() => {
    if (offline) return;
    untrack(() => {
      void getJson('/api/ai/status', aiStatusResponse).then((result) => {
        if (result.ok) aiReady = result.value.enabled && result.value.images;
      });
    });
  });

  function foodPicked(): void {
    if (form === undefined) return;
    const food = findFood(foods, form.food);
    if (food === undefined) return;
    if (form.name.trim() === '') form.name = food.name;
    if (!locationChosen) form.locationId = locationFor(food, locations);
  }

  /** A product fills empty name and food and shows its price. */
  function productPicked(): void {
    if (form === undefined) return;
    const product = chosen?.product;
    price = centsInput(product === undefined ? undefined : currentPrice(product));
    priceError = undefined;
    if (!flushPacks()) form.amount = '';
    packState = packStateOf(form.amount, form.unit, product);
    if (product === undefined) return;
    if (form.name.trim() === '') form.name = product.name;
    const food = foods.find((f) => f.id === product.foodId);
    if (form.food.trim() === '' && food !== undefined) {
      form.food = food.name;
      foodPicked();
    }
  }

  /** Sends a changed price of the chosen product: written, nothing to write or refused (A7). */
  async function savePrice(cents: number | undefined): Promise<'unchanged' | 'saved' | 'failed'> {
    const entry = chosen;
    if (entry === undefined || cents === undefined || cents === currentPrice(entry.product)) {
      return 'unchanged';
    }
    const path = `/api/products/${encodeURIComponent(entry.product.id)}/price`;
    const result = await sendJson(
      'POST',
      path,
      { cents, version: entry.version },
      setPriceResponse,
    );
    if (result.ok && result.value.tx !== null) await noteOwnTx(device, store, result.value.tx);
    return result.ok ? 'saved' : 'failed';
  }

  /** After a conflict or a missing item the copy on the device is outdated: take the pantry again. */
  async function reloadFromServer(): Promise<void> {
    await onPull('pantry');
    await load();
  }

  /** „Neu laden“ after a conflict: asks first when something was typed (Q6), then takes the pantry again. */
  async function reloadAfterConflict(): Promise<void> {
    if (dirty && !(await askLeave())) return;
    conflict = false;
    await reloadFromServer();
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (form === undefined || !flushPacks()) return;
    const built = fromPantryForm(form, foods);
    const cents = form.productId === '' ? undefined : parseCents(price);
    priceError = cents === null ? de.products.priceInvalid : undefined;
    if (!built.ok) {
      errors = pantryFindings(built.findings);
      return;
    }
    if (cents === null) return;
    busy = true;
    conflict = false;
    const result =
      itemId === undefined
        ? await sendJson('POST', '/api/pantry', { item: built.draft }, writeResponse)
        : await sendJson(
            'PUT',
            `/api/pantry/${encodeURIComponent(itemId)}`,
            { item: built.draft, version },
            writeResponse,
          );
    busy = false;
    if (result.ok) {
      const target = itemId ?? result.value.id;
      const saved = target === undefined ? undefined : pantryItemFromDraft(built.draft, target);
      const newVersion = result.value.version;
      const priced = await savePrice(cents);
      if (priced === 'unchanged' && saved !== undefined && newVersion !== undefined) {
        await changePantry(device, store, (s) => withPantryItem(s, saved, newVersion));
      } else {
        await onPull('pantry');
      }
      if (priced === 'failed') {
        // The item is saved; the editor stays so that the price can be tried again (A7).
        createdId = target;
        if (newVersion !== undefined) version = newVersion;
        priceError = de.products.priceFailed;
        // The item is saved, the price is not: it stays a typed change.
        baseline = { ...typed(), price: baseline?.price ?? '' };
        return;
      }
      notify(de.undo.saved, result.value.tx, 'pantry');
      setLeaveGuard(undefined);
      navigate('/vorrat');
      return;
    }
    await failed(result.status, result.body);
  }

  let deleteDialog = $state<{ ask: () => Promise<boolean> }>();

  async function remove(): Promise<void> {
    if (itemId === undefined) return;
    if (!(await deleteDialog?.ask())) return;
    busy = true;
    const path = `/api/pantry/${encodeURIComponent(itemId)}?version=${String(version)}`;
    const result = await sendJson('DELETE', path, undefined, writeResponse);
    busy = false;
    if (result.ok) {
      await changePantry(device, store, (s) => withoutPantryItem(s, itemId));
      notify(de.pantry.deleted, result.value.tx, 'pantry');
      setLeaveGuard(undefined);
      navigate('/vorrat');
      return;
    }
    await failed(result.status, result.body);
  }

  async function failed(status: number, body: unknown): Promise<void> {
    const invalid = invalidResponse.safeParse(body);
    if (status === 422 && invalid.success) {
      errors = pantryFindings(invalid.data.findings);
    } else if (status === 409 && conflictResponse.safeParse(body).success) {
      conflict = true;
    } else if (status === 404) {
      await reloadFromServer();
    } else {
      errors = { general: de.errors.network };
    }
  }

  const setDate = (date: string): void => {
    if (form !== undefined) form.bestBefore = date;
  };

  const describedBy = (field: PantryField): string | undefined =>
    errors[field] ? `error-${field}` : undefined;
</script>

{#snippet fieldError(field: PantryField)}
  {#if errors[field]}<span class="error" id={`error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<section aria-labelledby="pantry-editor-title" class="page">
  <h2 id="pantry-editor-title">{id === undefined ? de.pantry.new : de.pantry.title}</h2>

  {#if offline}<p class="message" role="status">{de.pantry.needOnline}</p>{/if}

  {#if status === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if status === 'no-device'}
    <p class="empty">{de.pantry.noDevice}</p>
  {:else if status === 'missing' || form === undefined}
    <p role="alert">{de.pantry.notFound}</p>
  {:else}
    <form onsubmit={save} novalidate>
      <label>
        {de.pantry.field.name}
        <input
          bind:value={form.name}
          name="name"
          autocomplete="off"
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={describedBy('name')}
        />
        {@render fieldError('name')}
      </label>

      <label>
        {de.pantry.field.food}
        <input
          bind:value={form.food}
          name="food"
          list="pantry-foods"
          autocomplete="off"
          oninput={foodPicked}
          aria-invalid={errors.food ? 'true' : undefined}
          aria-describedby={describedBy('food')}
        />
        <datalist id="pantry-foods">
          {#each foods as food (food.id)}<option value={food.name}></option>{/each}
        </datalist>
        {@render fieldError('food')}
      </label>

      <div class="pair">
        <label>
          {de.pantry.field.product}
          <select
            bind:value={form.productId}
            name="product"
            onchange={productPicked}
            aria-invalid={errors.productId ? 'true' : undefined}
            aria-describedby={describedBy('productId')}
          >
            <option value="">–</option>
            {#each offered as product (product.id)}
              <option value={product.id}>{product.name}</option>
            {/each}
          </select>
          {@render fieldError('productId')}
        </label>
        {#if form.productId !== ''}
          <label>
            {priceLabel(chosen?.product)}
            <input
              bind:value={price}
              name="price"
              inputmode="decimal"
              autocomplete="off"
              aria-invalid={priceError ? 'true' : undefined}
              aria-describedby={priceError ? 'error-price' : undefined}
            />
            {#if priceError}<span class="error" id="error-price">{priceError}</span>{/if}
          </label>
        {/if}
      </div>

      {#if packState !== undefined && chosen !== undefined}
        <PantryPackFields
          bind:packState
          packUnit={packUnitOf(chosen.product)}
          amountError={errors.amount}
          {openError}
        />
      {:else}
        <div class="pair">
          <label>
            {de.pantry.field.amount}
            <input
              bind:value={form.amount}
              name="amount"
              inputmode="decimal"
              autocomplete="off"
              aria-invalid={errors.amount ? 'true' : undefined}
              aria-describedby={describedBy('amount')}
            />
            {@render fieldError('amount')}
          </label>
          <label>
            {de.pantry.field.unit}
            <select
              bind:value={form.unit}
              name="unit"
              aria-invalid={errors.unit ? 'true' : undefined}
              aria-describedby={describedBy('unit')}
            >
              <option value="">–</option>
              {#each UNIT_CODES as unit (unit)}<option value={unit}>{unitLabel(unit)}</option
                >{/each}
            </select>
            {@render fieldError('unit')}
          </label>
        </div>
      {/if}

      <label>
        {de.pantry.field.location}
        <select
          bind:value={form.locationId}
          name="location"
          onchange={() => (locationChosen = true)}
          aria-invalid={errors.locationId ? 'true' : undefined}
          aria-describedby={describedBy('locationId')}
        >
          {#each locations as location (location.id)}
            <option value={location.id}>{location.name}</option>
          {/each}
        </select>
        {@render fieldError('locationId')}
      </label>

      {#if showsBestBefore(findFood(foods, form.food)?.id, foods)}
        <div class="date">
          <label>
            {de.pantry.field.bestBefore}
            <input
              type="date"
              bind:value={form.bestBefore}
              name="best-before"
              aria-invalid={errors.bestBefore ? 'true' : undefined}
              aria-describedby={describedBy('bestBefore')}
            />
            {@render fieldError('bestBefore')}
          </label>
          <div class="quick">
            {#each QUICK_DATES as quick (quick.label)}
              <button
                use:tip={de.tips.pantry.quickDate}
                class="secondary"
                type="button"
                onclick={() => {
                  setDate(quickDate(today(), quick));
                }}
              >
                {quick.label}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      <PantryPhoto
        photoId={form.photoId}
        {offline}
        {aiReady}
        onChange={(photoId: string) => {
          if (form !== undefined) form.photoId = photoId;
        }}
        onApply={(item: PantryTextItem) => {
          if (form === undefined || !flushPacks()) return;
          const next = applySuggestion(
            $state.snapshot(form),
            packState === undefined ? undefined : $state.snapshot(packState),
            item,
            foods,
            locationChosen,
            chosen?.product,
          );
          form = next.form;
          packState = next.packState;
        }}
      />
      {@render fieldError('photoId')}

      {#if errors.general}<p class="message" role="alert">{errors.general}</p>{/if}
      {#if conflict}
        <div class="message" role="alert">
          <p>{de.editor.conflictItem}</p>
          <button
            use:tip={de.tips.recipes.reload}
            class="secondary"
            type="button"
            onclick={reloadAfterConflict}><Sync />{de.editor.reload}</button
          >
        </div>
      {/if}

      <div class="button-row">
        <button
          use:tip={de.tips.common.save}
          type="submit"
          class="primary"
          disabled={busy || offline}><Check />{de.pantry.save}</button
        >
        <a use:tip={de.tips.common.leave} class="button ghost" href="/vorrat"
          ><Close />{de.editor.cancel}</a
        >
        {#if id !== undefined}
          <button
            use:tip={de.tips.pantry.delete}
            type="button"
            class="danger"
            onclick={remove}
            disabled={busy || offline}
            ><Trash />
            {de.pantry.delete}
          </button>
        {/if}
      </div>
    </form>
  {/if}
</section>

<ConfirmDialog
  bind:this={deleteDialog}
  text={fill(de.confirm.delete, { name: form?.name.trim() ?? '' })}
  confirm={de.pantry.delete}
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
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .date {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.75rem;
  }
  .quick {
    display: flex;
    gap: 0.5rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .empty {
    color: var(--muted);
  }
</style>
