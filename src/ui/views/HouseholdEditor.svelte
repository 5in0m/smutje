<!-- Edits one household article or creates an own one: name, spellings, aisle, „Darf nie leer sein“ with minimum and location; default with reset, delete for own ones; only with connection; no months, no diet (P29, D2, ADR-049, ADR-022, ADR-053). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import Trash from '../icons/Trash.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Close from '../icons/Close.svelte';
  import Undo from '../icons/Undo.svelte';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import Plus from '../icons/Plus.svelte';
  import { untrack } from 'svelte';
  import { storeListResponse } from '../../domain/contract/stores.ts';
  import BuyHereStores from '../components/BuyHereStores.svelte';
  import { carriedBy, saveBuyHere } from '../buy-here.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import type { PullResult } from '../offline/sync.ts';
  import {
    createFoodResponse,
    deleteFoodResponse,
    foodDefaultResponse,
    foodResponse,
    foodWriteResponse,
  } from '../../domain/contract/foods.ts';
  import { conflictResponse, invalidResponse } from '../../domain/contract/recipes.ts';
  import { HOUSEHOLD_AISLES, householdDefaults } from '../../domain/foods/household.ts';
  import type { UnitCode } from '../../domain/model/units.ts';
  import type { Food, Store } from '../../domain/model/schema.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import KeepFields from '../components/KeepFields.svelte';
  import {
    keepToForm,
    unitChoices,
    withKeep,
    type KeepFinding,
    type KeepForm,
  } from '../keep-form.ts';
  import { askLeave, isDirty, setLeaveGuard } from '../leave-guard.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { addSynonym, foodFindings, MAX_SYNONYMS, type FoodField } from '../food-list.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { withFood, withNewFood, withoutFood } from '../offline/recipes-area.ts';
  import { changeRecipes, readRecipeSnapshot } from '../offline/recipes-local.ts';

  let {
    id,
    notify,
    navigate,
    device,
    store,
    offline,
    onPull,
  }: {
    /** `undefined`: a new own article. */
    id: string | undefined;
    notify: Notify;
    navigate: (path: string) => void;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  /** The article as stored; `version` 0 when it comes from the device. */
  let saved = $state<Food | undefined>(undefined);
  let version = $state(0);
  let preset = $state<Food | undefined>(undefined);
  let status = $state<'loading' | 'ready' | 'missing'>('loading');
  let readOnly = $state(false);

  let name = $state('');
  let aisle = $state<Food['aisle']>('haushalt');
  let synonyms = $state<string[]>([]);
  let newSynonym = $state('');
  let synonymError = $state('');
  let keepForm = $state<KeepForm>(keepToForm({}));
  let keepFinding = $state<KeepFinding | undefined>(undefined);
  /** What the device knows for the choices of the keep fields: locations and count units of the products. */
  let locations = $state<{ id: string; name: string }[]>([]);
  let units = $state<readonly UnitCode[]>([]);
  let errors = $state<Partial<Record<FoodField, string>>>({});
  /** Stores for „Kaufe ich bei“ (L4); `undefined` without connection or when they could not be read. */
  let stores = $state<Store[] | undefined>(undefined);
  let buyHereBefore = $state<string[]>([]);
  let buyHere = $state<string[]>([]);
  let conflict = $state(false);
  let busy = $state(false);
  let dialog = $state<HTMLDialogElement>();
  let deleteDialog = $state<{ ask: () => Promise<boolean> }>();
  const isNew = $derived(id === undefined);
  const card = (articleId: string): string => `/haushaltsartikel/${encodeURIComponent(articleId)}`;

  const locked = $derived(readOnly || offline || busy);
  const isOwn = $derived(!isNew && !readOnly && status === 'ready' && preset === undefined);

  /** The form as loaded or last saved; typed changes differ from it (ADR-070). */
  let baseline = $state<unknown>(undefined);
  const snapshotForm = (): unknown => ({
    name,
    aisle,
    synonyms: $state.snapshot(synonyms),
    newSynonym,
    keepForm: $state.snapshot(keepForm),
    buyHere: [...buyHere].sort(),
  });
  const dirty = $derived(status === 'ready' && !readOnly && isDirty(baseline, snapshotForm()));
  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });

  function fillForm(food: Food): void {
    name = food.name;
    aisle = food.aisle;
    synonyms = [...food.synonyms];
    newSynonym = '';
    synonymError = '';
    errors = {};
    keepForm = keepToForm(food);
    keepFinding = undefined;
    baseline = snapshotForm();
    void loadChoices(food.id);
  }

  async function loadChoices(foodId: string): Promise<void> {
    locations = (await readRecipeSnapshot(store))?.settings.locations ?? [];
    units = unitChoices(
      (await readPantrySnapshot(store))?.products.map((p) => p.product) ?? [],
      foodId,
    );
  }

  /** The stores and which of them carry this entry; offline or on failure the ticks stay away. */
  async function loadStores(foodId: string | undefined): Promise<void> {
    stores = undefined;
    buyHereBefore = [];
    buyHere = [];
    if (offline) return;
    const result = await getJson('/api/stores', storeListResponse);
    if (!result.ok) return;
    stores = result.value.stores.map((entry) => entry.store);
    buyHereBefore = foodId === undefined ? [] : carriedBy({ kind: 'food', id: foodId }, stores);
    buyHere = [...buyHereBefore];
  }

  /** The ticks go to the stores after the entry is saved (L4). */
  async function applyBuyHere(foodId: string): Promise<void> {
    if (stores === undefined) return;
    const outcome = await saveBuyHere({ kind: 'food', id: foodId }, buyHereBefore, buyHere);
    if (outcome === 'failed') notify(de.buyHere.failed, null);
    else if (outcome === 'saved') await onPull('shopping');
  }

  async function fromDevice(): Promise<void> {
    await loadStores(undefined);
    const food = (await readRecipeSnapshot(store))?.foods.find((f) => f.id === id);
    readOnly = true;
    saved = food;
    version = 0;
    if (food !== undefined) fillForm(food);
    status = food === undefined || food.household !== true ? 'missing' : 'ready';
  }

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
    conflict = false;
    if (id === undefined) {
      readOnly = offline;
      saved = {
        id: 'neu',
        name: '',
        synonyms: [],
        aisle: 'haushalt',
        ...householdDefaults(),
        household: true,
      };
      version = 0;
      await loadStores(undefined);
      fillForm(saved);
      status = 'ready';
      return;
    }
    if (offline) {
      await fromDevice();
      return;
    }
    const path = `/api/foods/${encodeURIComponent(id)}`;
    const [current, fallback] = await Promise.all([
      getJson(path, foodResponse),
      getJson(`${path}/default`, foodDefaultResponse),
    ]);
    preset = fallback.ok ? fallback.value.food : undefined;
    if (current.ok && current.value.food.household === true) {
      readOnly = false;
      saved = current.value.food;
      version = current.value.version;
      await loadStores(current.value.food.id);
      fillForm(current.value.food);
      status = 'ready';
    } else if (current.ok || current.status === 404) {
      status = 'missing';
    } else {
      await fromDevice();
    }
  }

  $effect(() => {
    untrack(() => void load());
  });

  function add(): void {
    const next = addSynonym(name, synonyms, newSynonym);
    if (next === 'duplicate') {
      synonymError = de.foods.synonymDuplicate;
      return;
    }
    synonymError = '';
    if (next === 'empty' || next === 'too-many') return;
    synonyms = next;
    newSynonym = '';
  }

  /** The device takes the stored article, so that lists show it at once (ADR-017). */
  async function keepOnDevice(food: Food, created = false): Promise<void> {
    await changeRecipes(device, store, (snapshot) =>
      created ? withNewFood(snapshot, food) : withFood(snapshot, food),
    );
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (saved === undefined || locked) return;
    const kept = withKeep(saved, $state.snapshot(keepForm));
    if (!kept.ok) {
      keepFinding = kept.finding;
      return;
    }
    keepFinding = undefined;
    // Plain values: the device stores the article in IndexedDB, which cannot clone state proxies.
    const food: Food = $state.snapshot({
      ...kept.food,
      name: name.trim(),
      aisle,
      synonyms,
      ...householdDefaults(),
      household: true,
    });
    busy = true;
    if (isNew) {
      const created = await sendJson('POST', '/api/foods', { food }, createFoodResponse);
      busy = false;
      if (created.ok) {
        await keepOnDevice({ ...food, id: created.value.id }, true);
        notify(de.foods.saved, created.value.tx, 'area');
        await applyBuyHere(created.value.id);
        setLeaveGuard(undefined);
        navigate(card(created.value.id));
        return;
      }
      showFailure(created.status, created.body);
      return;
    }
    const result = await sendJson(
      'PUT',
      `/api/foods/${encodeURIComponent(food.id)}`,
      { food, version },
      foodWriteResponse,
    );
    busy = false;
    if (result.ok) {
      saved = food;
      version = result.value.version;
      errors = {};
      await keepOnDevice(food);
      notify(de.foods.saved, result.value.tx, 'area');
      await applyBuyHere(food.id);
      setLeaveGuard(undefined);
      navigate(card(food.id));
      return;
    }
    showFailure(result.status, result.body);
  }

  /** 422 names its findings, 409 is a conflict, anything else is the network. */
  function showFailure(status: number, body: unknown): void {
    const invalid = invalidResponse.safeParse(body);
    if (status === 422 && invalid.success) {
      errors = foodFindings(invalid.data.findings);
    } else if (status === 409 && conflictResponse.safeParse(body).success) {
      conflict = true;
    } else {
      errors = { general: de.errors.network };
    }
  }

  async function remove(): Promise<void> {
    if (!(await deleteDialog?.ask())) return;
    if (saved === undefined || locked) return;
    busy = true;
    const result = await sendJson(
      'DELETE',
      `/api/foods/${encodeURIComponent(saved.id)}?version=${String(version)}`,
      undefined,
      deleteFoodResponse,
    );
    busy = false;
    if (!result.ok) {
      showFailure(result.status, result.body);
      return;
    }
    const gone = saved.id;
    await changeRecipes(device, store, (snapshot) => withoutFood(snapshot, gone));
    notify(de.foods.deleted, result.value.tx, 'area');
    setLeaveGuard(undefined);
    navigate('/haushaltsartikel');
  }

  async function reset(): Promise<void> {
    dialog?.close();
    busy = true;
    const result = await sendJson(
      'POST',
      `/api/foods/${encodeURIComponent(saved?.id ?? '')}/reset`,
      { version },
      foodWriteResponse,
    );
    busy = false;
    if (!result.ok) {
      if (result.status === 409) conflict = true;
      else errors = { general: de.errors.network };
      return;
    }
    await load();
    if (saved !== undefined) await keepOnDevice($state.snapshot(saved));
    notify(de.foods.saved, result.value.tx, 'area');
  }
</script>

{#snippet fieldError(field: FoodField)}
  {#if errors[field]}<span class="error" id={`error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<section aria-labelledby="household-edit-title" class="page">
  <p class="back">
    <a href={id === undefined ? '/haushaltsartikel' : card(id)}>← {de.household.title}</a>
  </p>
  <h2 id="household-edit-title">
    {isNew ? de.household.newTitle : (saved?.name ?? de.household.title)}
  </h2>

  {#if offline || readOnly}<p class="message" role="status">{de.foods.needOnline}</p>{/if}

  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if status === 'missing' || saved === undefined}
    <p role="alert">{de.recipes.notFound}</p>
  {:else}
    <form onsubmit={save} novalidate>
      <label>
        {de.foods.name}
        <input
          bind:value={name}
          name="name"
          maxlength="60"
          autocomplete="off"
          disabled={locked}
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={errors.name ? 'error-name' : undefined}
        />
        {@render fieldError('name')}
      </label>

      <label>
        {de.household.aisle}
        <select bind:value={aisle} name="aisle" disabled={locked}>
          {#each HOUSEHOLD_AISLES as option (option)}
            <option value={option}>{de.aisles[option]}</option>
          {/each}
        </select>
      </label>

      <fieldset>
        <legend>{de.foods.synonyms}</legend>
        {#if synonyms.length > 0}
          <ul class="chips">
            {#each synonyms as synonym, index (`${String(index)}-${synonym}`)}
              <li>
                <span>{synonym}</span>
                <button
                  use:tip={de.tips.foods.synonymRemove}
                  class="secondary icon-button"
                  type="button"
                  disabled={locked}
                  aria-label={`${synonym}: ${de.foods.synonymRemove}`}
                  onclick={() => {
                    synonyms = synonyms.filter((_, i) => i !== index);
                  }}><Trash /></button
                >
              </li>
            {/each}
          </ul>
        {/if}
        <div class="add">
          <input
            bind:value={newSynonym}
            name="synonym"
            maxlength="60"
            autocomplete="off"
            aria-label={de.foods.synonyms}
            disabled={locked || synonyms.length >= MAX_SYNONYMS}
            aria-describedby={synonymError ? 'error-synonym' : undefined}
            onkeydown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                add();
              }
            }}
          />
          <button
            use:tip={de.tips.foods.synonymAdd}
            class="secondary"
            type="button"
            onclick={add}
            disabled={locked || synonyms.length >= MAX_SYNONYMS}
            ><Plus />
            {de.foods.synonymAdd}
          </button>
        </div>
        {#if synonymError}<span class="error" id="error-synonym">{synonymError}</span>{/if}
        {@render fieldError('synonyms')}
      </fieldset>

      <KeepFields
        bind:form={keepForm}
        {units}
        {locations}
        disabled={locked}
        finding={keepFinding}
      />

      {#if errors.general}<p class="message" role="alert">{errors.general}</p>{/if}
      {#if conflict}
        <div class="message" role="alert">
          <p>{de.editor.conflict}</p>
          <button use:tip={de.tips.foods.reload} class="secondary" type="button" onclick={load}
            ><Sync />{de.editor.reload}</button
          >
        </div>
      {/if}

      {#if stores !== undefined}
        <BuyHereStores {stores} bind:chosen={buyHere} disabled={locked} />
      {/if}

      <div class="button-row">
        <button use:tip={de.tips.common.save} type="submit" class="primary" disabled={locked}
          ><Check />{de.foods.save}</button
        >
        <a
          use:tip={de.tips.common.leave}
          class="button ghost"
          href={id === undefined ? '/haushaltsartikel' : card(id)}><Close />{de.editor.cancel}</a
        >
        {#if preset !== undefined}
          <button
            use:tip={de.tips.foods.reset}
            class="danger"
            type="button"
            disabled={locked}
            onclick={() => dialog?.showModal()}
            ><Undo />
            {de.foods.reset}
          </button>
        {/if}
        {#if isOwn}
          <button
            use:tip={de.tips.foods.delete}
            type="button"
            class="danger"
            disabled={locked}
            onclick={remove}
            ><Trash />
            {de.foods.delete}
          </button>
        {/if}
      </div>
    </form>
  {/if}
</section>

<dialog bind:this={dialog} aria-labelledby="household-reset-confirm">
  <p id="household-reset-confirm">{fill(de.foods.resetConfirm, { name: saved?.name ?? '' })}</p>
  <div class="dialog-actions">
    <button
      use:tip={de.tips.common.cancel}
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}><Close />{de.editor.cancel}</button
    >
    <button use:tip={de.tips.foods.resetYes} type="button" class="danger" onclick={reset}
      ><Undo />{de.foods.reset}</button
    >
  </div>
</dialog>

<ConfirmDialog
  bind:this={deleteDialog}
  text={fill(de.confirm.delete, { name: saved?.name ?? '' })}
  confirm={de.foods.delete}
  confirmTip={de.tips.foods.deleteYes}
  cancel={de.editor.cancel}
  cancelTip={de.tips.common.cancel}
  danger
/>

<style>
  .back {
    margin: 0.5rem 0 0;
  }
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
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0;
    padding: 0.5rem 1rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  legend {
    padding: 0 0.25rem;
  }
  .chips {
    margin: 0;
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
  .error,
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  dialog {
    max-width: 28rem;
  }
  .dialog-actions {
    display: flex;
    gap: var(--space-2);
  }
</style>
