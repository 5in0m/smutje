<!-- Edits one food or creates an own one: name, aisle, diet, DGE group, spellings, months, „Darf nie leer sein“ with minimum and location, learned spellings (forget), default with reset or delete for own foods; only with connection (ADR-022, ADR-031, ADR-051, ADR-053). -->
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
    foodExtrasResponse,
    foodNutrientsResponse,
    foodResponse,
    foodWriteResponse,
  } from '../../domain/contract/foods.ts';
  import { aiStatusResponse } from '../../domain/contract/ai.ts';
  import Sparkle from '../icons/Sparkle.svelte';
  import { conflictResponse, invalidResponse } from '../../domain/contract/recipes.ts';
  import { foodGroupOf } from '../../domain/foods/group.ts';
  import { isBasicSpice } from '../../domain/model/spices.ts';
  import type { Months } from '../../domain/foods/months.ts';
  import {
    AISLES,
    FOOD_GROUPS,
    foodDietSchema,
    type Food,
    type FoodGroup,
    type Store,
  } from '../../domain/model/schema.ts';
  import type { UnitCode } from '../../domain/model/units.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { reasonText } from '../ai-settings.ts';
  import KeepFields from '../components/KeepFields.svelte';
  import {
    keepToForm,
    unitChoices,
    withKeep,
    type KeepFinding,
    type KeepForm,
  } from '../keep-form.ts';
  import AllergenFields from '../components/AllergenFields.svelte';
  import MeasureFields from '../components/MeasureFields.svelte';
  import NutrientFields from '../components/NutrientFields.svelte';
  import { NUTRIENTS } from '../../domain/foods/nutrients/values.ts';
  import { formToNutrients, nutrientsToForm, type NutrientsForm } from '../nutrients-form.ts';
  import { allergensOf } from '../../domain/foods/allergens.ts';
  import { formToAllergens } from '../allergen-form.ts';
  import type { AllergenCode } from '../../domain/model/schema.ts';
  import {
    measureDefaults,
    measurePlaceholders,
    measuresToForm,
    withMeasures,
    type MeasuresForm,
  } from '../measures-form.ts';
  import { askLeave, isDirty, setLeaveGuard } from '../leave-guard.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import MonthPicker from '../components/MonthPicker.svelte';
  import {
    addSynonym,
    foodFindings,
    foodLine,
    MAX_SYNONYMS,
    monthsLabel,
    sameAsDefault,
    type FoodField,
    withGroup,
  } from '../food-list.ts';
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
    /** `undefined`: a new own food. */
    id: string | undefined;
    notify: Notify;
    navigate: (path: string) => void;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

  /** The food as stored; `version` 0 when it comes from the device. */
  let saved = $state<Food | undefined>(undefined);
  let version = $state(0);
  let preset = $state<Food | undefined>(undefined);
  let status = $state<'loading' | 'ready' | 'missing'>('loading');
  /** Read from the copy on the device: nothing can be changed. */
  let readOnly = $state(false);

  let name = $state('');
  let aisle = $state<Food['aisle']>('sonstiges');
  let diet = $state<Food['diet']>('vegan');
  /** `''`: no own choice, `foodGroupOf` derives the group. */
  let group = $state<FoodGroup | ''>('');
  /** Ticked: a spice the household always has; stored only when it differs from the aisle (M9, ADR-058). */
  let basic = $state(false);
  let synonyms = $state<string[]>([]);
  let months = $state<Months>({ available: [], season: [] });
  let newSynonym = $state('');
  let synonymError = $state('');
  let monthHint = $state('');
  let keepForm = $state<KeepForm>(keepToForm({}));
  let keepFinding = $state<KeepFinding | undefined>(undefined);
  let measuresForm = $state<MeasuresForm>(measuresToForm({}));
  let measuresBad = $state<keyof MeasuresForm | undefined>(undefined);
  let nutrientsForm = $state<NutrientsForm>(nutrientsToForm());
  let nutrientsError = $state<'partial' | 'range' | undefined>(undefined);
  /** Ticked groups of „Enthält“; stored only when they differ from the default (M10, ADR-059). */
  let allergensTicked = $state<AllergenCode[]>([]);
  /** F16: the AI is set up; `suggestedExtras` is `undefined` before the first ask, then whether there was a suggestion. */
  let aiReady = $state(false);
  let suggesting = $state(false);
  let suggestedExtras = $state<boolean | undefined>(undefined);
  /** Why the AI gave no suggestion (X9): shown instead of the generic hint; undefined when the AI was not asked or no reason is known. */
  let suggestReason = $state<string | undefined>(undefined);
  let aiMeasures = $state<(keyof MeasuresForm)[]>([]);
  let aiAllergens = $state(false);
  /** M17: the nutrient fields filled by the AI; `suggestedNutrients` as `suggestedExtras`. */
  let aiNutrients = $state<(keyof NutrientsForm)[]>([]);
  let suggestingNutrients = $state(false);
  let suggestedNutrients = $state<boolean | undefined>(undefined);
  let nutrientsReason = $state<string | undefined>(undefined);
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
  const card = (foodId: string): string => `/lebensmittel/${encodeURIComponent(foodId)}`;

  const locked = $derived(readOnly || offline || busy);
  /** Own foods have no default in the catalog. */
  const isOwn = $derived(!isNew && !readOnly && status === 'ready' && preset === undefined);
  /** The group "Automatisch" stands for, after the aisle and diet chosen right now. */
  const autoGroup = $derived(
    saved === undefined
      ? 'sonstiges'
      : foodGroupOf({ id: saved.id, aisle, diet, household: saved.household }),
  );
  const isDefault = $derived(
    saved !== undefined && preset !== undefined && sameAsDefault(saved, preset),
  );

  /** The form as loaded or last saved; typed changes differ from it (ADR-070). */
  let baseline = $state<unknown>(undefined);
  const snapshotForm = (): unknown =>
    $state.snapshot({
      name,
      aisle,
      diet,
      group,
      basic,
      synonyms,
      months,
      newSynonym,
      keepForm,
      measuresForm,
      nutrientsForm,
      allergensTicked,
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
    diet = food.diet;
    group = food.group ?? '';
    basic = isBasicSpice(food);
    synonyms = [...food.synonyms];
    months = { available: [...food.available], season: [...food.season] };
    newSynonym = '';
    synonymError = '';
    monthHint = '';
    errors = {};
    keepForm = keepToForm(food);
    keepFinding = undefined;
    measuresForm = measuresToForm(food);
    measuresBad = undefined;
    nutrientsForm = nutrientsToForm(food.nutrients);
    nutrientsError = undefined;
    allergensTicked = [...allergensOf(food)];
    suggestedExtras = undefined;
    suggestReason = undefined;
    aiMeasures = [];
    aiAllergens = false;
    aiNutrients = [];
    suggestedNutrients = undefined;
    nutrientsReason = undefined;
    baseline = snapshotForm();
    void loadChoices(food.id);
  }

  $effect(() => {
    if (offline) return;
    untrack(() => {
      void getJson('/api/ai/status', aiStatusResponse).then((result) => {
        if (result.ok) aiReady = result.value.enabled;
      });
    });
  });

  /** Fills only empty measure fields and adds the groups to the ticked ones; nothing is saved (F16). */
  async function suggestExtras(): Promise<void> {
    if (saved === undefined || locked || suggesting || name.trim() === '') return;
    suggesting = true;
    const result = await sendJson(
      'POST',
      '/api/foods/suggest-extras',
      { name: name.trim().slice(0, 60), aisle },
      foodExtrasResponse,
    );
    suggesting = false;
    const suggestion = result.ok ? result.value.suggestion : null;
    if (suggestion === null) {
      suggestedExtras = false;
      suggestReason = result.ok ? result.value.ai.failed : undefined;
      return;
    }
    suggestReason = undefined;
    const proposed = measuresToForm({ measures: suggestion.measures });
    const filled: (keyof MeasuresForm)[] = [];
    const next = { ...$state.snapshot(measuresForm) };
    for (const field of Object.keys(proposed) as (keyof MeasuresForm)[]) {
      if (proposed[field] === '' || next[field].trim() !== '') continue;
      next[field] = proposed[field];
      filled.push(field);
    }
    measuresForm = next;
    measuresBad = undefined;
    aiMeasures = filled;
    if (!saved.household) {
      const own = $state.snapshot(allergensTicked);
      const added = suggestion.allergens.filter((code) => !own.includes(code));
      allergensTicked = [...own, ...added];
      aiAllergens = added.length > 0;
    }
    suggestedExtras = true;
  }

  /** Fills only empty nutrient fields; nothing is saved (M17). */
  async function suggestNutrients(): Promise<void> {
    if (saved === undefined || locked || suggestingNutrients || name.trim() === '') return;
    suggestingNutrients = true;
    const result = await sendJson(
      'POST',
      '/api/foods/suggest-nutrients',
      { name: name.trim().slice(0, 60), aisle },
      foodNutrientsResponse,
    );
    suggestingNutrients = false;
    const suggestion = result.ok ? result.value.suggestion : null;
    if (suggestion === null) {
      suggestedNutrients = false;
      nutrientsReason = result.ok ? result.value.ai.failed : undefined;
      return;
    }
    nutrientsReason = undefined;
    const proposed = nutrientsToForm(suggestion);
    const filled: (keyof NutrientsForm)[] = [];
    const next = { ...$state.snapshot(nutrientsForm) };
    for (const key of Object.keys(proposed) as (keyof NutrientsForm)[]) {
      if (next[key].trim() !== '') continue;
      next[key] = proposed[key];
      filled.push(key);
    }
    nutrientsForm = next;
    nutrientsError = undefined;
    aiNutrients = filled;
    suggestedNutrients = true;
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
    status = food === undefined ? 'missing' : 'ready';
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
        aisle: 'sonstiges',
        season: [],
        available: [...MONTHS],
        diet: 'vegan',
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
    if (current.ok) {
      readOnly = false;
      saved = current.value.food;
      version = current.value.version;
      await loadStores(current.value.food.id);
      fillForm(current.value.food);
      status = 'ready';
    } else if (current.status === 404) {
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

  /** The device takes the stored food, so that list and recipes show it at once (ADR-017). */
  async function keepOnDevice(food: Food, created = false): Promise<void> {
    await changeRecipes(device, store, (snapshot) =>
      created ? withNewFood(snapshot, food) : withFood(snapshot, food),
    );
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (saved === undefined || locked) return;
    // All three checks run, so that every mistake shows at once (Q10, C9).
    const kept = withKeep(saved, $state.snapshot(keepForm));
    keepFinding = kept.ok ? undefined : kept.finding;
    const measured = withMeasures(kept.ok ? kept.food : saved, $state.snapshot(measuresForm));
    measuresBad = measured.ok ? undefined : measured.field;
    const typedNutrients = saved.household
      ? { ok: true as const, value: undefined }
      : formToNutrients($state.snapshot(nutrientsForm));
    nutrientsError = typedNutrients.ok ? undefined : typedNutrients.error;
    if (!kept.ok || !measured.ok || !typedNutrients.ok) return;
    // Plain values: the device stores the food in IndexedDB, which cannot clone state proxies.
    const withoutBasic: Food = { ...measured.food };
    delete withoutBasic.nutrients;
    if (typedNutrients.value !== undefined) withoutBasic.nutrients = typedNutrients.value;
    delete withoutBasic.basic;
    delete withoutBasic.allergens;
    const ownAllergens = saved.household
      ? undefined
      : formToAllergens($state.snapshot(allergensTicked), allergensOf(withoutBasic));
    if (ownAllergens !== undefined) withoutBasic.allergens = ownAllergens;
    const food: Food = $state.snapshot(
      withGroup(
        {
          ...withoutBasic,
          ...(basic === isBasicSpice({ aisle }) ? {} : { basic }),
          name: name.trim(),
          aisle,
          diet,
          synonyms,
          available: months.available,
          season: months.season,
        },
        group,
      ),
    );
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
    navigate('/lebensmittel');
  }

  async function forget(text: string): Promise<void> {
    if (saved === undefined || locked) return;
    busy = true;
    const result = await sendJson(
      'POST',
      `/api/foods/${encodeURIComponent(saved.id)}/forget`,
      { text, version },
      foodWriteResponse,
    );
    busy = false;
    if (!result.ok) {
      showFailure(result.status, result.body);
      return;
    }
    const next: Food = {
      ...saved,
      learned: (saved.learned ?? []).filter((entry) => entry !== text),
    };
    saved = next;
    version = result.value.version;
    await keepOnDevice($state.snapshot(next));
    notify(de.foods.forgotten, result.value.tx, 'area');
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

<section aria-labelledby="food-title" class="page">
  <p class="back"><a href={id === undefined ? '/lebensmittel' : card(id)}>← {de.foods.title}</a></p>
  <h2 id="food-title">{isNew ? de.foods.new : (saved?.name ?? de.foods.title)}</h2>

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

      <div class="pair">
        <label>
          {de.foods.aisle}
          <select bind:value={aisle} name="aisle" disabled={locked}>
            {#each AISLES as option (option)}
              <option value={option}>{de.aisles[option]}</option>
            {/each}
          </select>
        </label>
        <label>
          {de.foods.diet}
          <select bind:value={diet} name="diet" disabled={locked}>
            {#each foodDietSchema.options as option (option)}
              <option value={option}>{de.diets[option]}</option>
            {/each}
          </select>
        </label>
      </div>

      {#if saved.household !== true}
        <label>
          {de.foods.group}
          <select
            bind:value={group}
            name="group"
            disabled={locked}
            aria-describedby="food-group-hint"
          >
            <option value="">{fill(de.foods.groupAuto, { group: de.groups[autoGroup] })}</option>
            {#each FOOD_GROUPS as option (option)}
              <option value={option}>{de.groups[option]}</option>
            {/each}
          </select>
          <span class="hint" id="food-group-hint">{de.foods.groupHint}</span>
        </label>
      {/if}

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

      <MonthPicker bind:months bind:hint={monthHint} disabled={locked} />
      {@render fieldError('months')}

      <KeepFields
        bind:form={keepForm}
        {units}
        {locations}
        disabled={locked}
        finding={keepFinding}
      />

      <label class="choice">
        <input type="checkbox" name="basic" bind:checked={basic} disabled={locked} />
        {de.foods.basic}
      </label>

      {#if aiReady}
        <div class="suggest">
          <button
            use:tip={de.tips.foods.suggestExtras}
            class="secondary"
            type="button"
            disabled={locked || suggesting || name.trim() === ''}
            onclick={suggestExtras}
            ><Sparkle />{suggesting ? de.foods.suggesting : de.foods.suggestExtras}</button
          >
          {#if suggestedExtras === true}
            <p class="hint" role="status">{de.foods.suggested}</p>
          {:else if suggestedExtras === false}
            <p class="hint" role="status">
              {suggestReason !== undefined ? reasonText(suggestReason) : de.foods.suggestFailed}
            </p>
          {/if}
        </div>
      {/if}

      <div
        class:ai={aiMeasures.length > 0}
        data-ai-measures={aiMeasures.length > 0 ? '' : undefined}
      >
        <MeasureFields
          bind:form={measuresForm}
          placeholders={measurePlaceholders({ id: saved.id, aisle })}
          defaults={measureDefaults({ id: saved.id, aisle })}
          disabled={locked}
          bad={measuresBad}
        />
      </div>

      {#if !saved.household}
        <div
          class:ai={aiNutrients.length > 0}
          data-ai-nutrients={aiNutrients.length > 0 ? '' : undefined}
        >
          <NutrientFields
            bind:form={nutrientsForm}
            bls={NUTRIENTS[saved.id]}
            disabled={locked}
            error={nutrientsError}
          />
        </div>
        {#if aiReady}
          <div class="suggest">
            <button
              use:tip={de.tips.foods.suggestNutrients}
              class="secondary"
              type="button"
              disabled={locked || suggestingNutrients || name.trim() === ''}
              onclick={suggestNutrients}
              ><Sparkle />{suggestingNutrients
                ? de.foods.suggesting
                : de.foods.suggestNutrients}</button
            >
            {#if suggestedNutrients === true}
              <p class="hint" role="status">{de.foods.suggestedNutrients}</p>
            {:else if suggestedNutrients === false}
              <p class="hint" role="status">
                {nutrientsReason !== undefined
                  ? reasonText(nutrientsReason)
                  : de.foods.suggestFailed}
              </p>
            {/if}
          </div>
        {/if}
        <div class:ai={aiAllergens} data-ai-allergens={aiAllergens ? '' : undefined}>
          <AllergenFields bind:ticked={allergensTicked} disabled={locked} />
        </div>
      {/if}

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
          href={id === undefined ? '/lebensmittel' : card(id)}><Close />{de.editor.cancel}</a
        >
      </div>
    </form>

    {#if saved.learned !== undefined && saved.learned.length > 0}
      <section class="box" aria-labelledby="food-learned">
        <h3 id="food-learned">{de.foods.learned}</h3>
        <ul class="chips">
          {#each saved.learned as text (text)}
            <li>
              <span>{text}</span>
              <button
                use:tip={de.tips.foods.forget}
                class="secondary icon-button"
                type="button"
                disabled={locked}
                aria-label={`${text}: ${de.foods.forget}`}
                onclick={() => void forget(text)}><Trash /></button
              >
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if isOwn}
      <section class="box" aria-label={de.foods.own}>
        <p>{de.foods.own}</p>
        <button
          use:tip={de.tips.foods.delete}
          type="button"
          class="danger"
          disabled={locked}
          onclick={remove}
          ><Trash />
          {de.foods.delete}
        </button>
      </section>
    {/if}

    {#if preset !== undefined}
      <section class="box" aria-labelledby="food-default">
        <h3 id="food-default">{de.foods.default}</h3>
        <dl>
          <dt>{de.foods.name}</dt>
          <dd>{preset.name}</dd>
          <dt>{de.foods.aisle} · {de.foods.diet} · {de.foods.group}</dt>
          <dd>{foodLine(preset)} · {de.groups[foodGroupOf(preset)]}</dd>
          <dt>{de.foods.synonyms}</dt>
          <dd>{preset.synonyms.length > 0 ? preset.synonyms.join(', ') : de.foods.noMonths}</dd>
          <dt>{de.foods.available}</dt>
          <dd>{monthsLabel(preset.available)}</dd>
          <dt>{de.foods.season}</dt>
          <dd>{monthsLabel(preset.season)}</dd>
        </dl>
        {#if isDefault}
          <p class="same">{de.foods.isDefault}</p>
        {:else}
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
      </section>
    {/if}
  {/if}
</section>

<dialog bind:this={dialog} aria-labelledby="food-reset-confirm">
  <p id="food-reset-confirm">{fill(de.foods.resetConfirm, { name: saved?.name ?? '' })}</p>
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
  .ai {
    padding: 0.25rem 0.5rem;
    border: 2px solid var(--accent);
    border-radius: var(--radius);
  }
  .suggest {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
  }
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
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 1rem;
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
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .box {
    margin-top: 1.5rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  .box h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  dl {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.1rem 1rem;
    margin: 0 0 0.75rem;
  }
  dt {
    color: var(--muted);
    font-size: 0.9rem;
  }
  dd {
    margin: 0 0 0.4rem;
  }
  .same {
    margin: 0;
    color: var(--sage-text);
    font-weight: 600;
  }
  dialog {
    max-width: 28rem;
  }
  .dialog-actions {
    display: flex;
    gap: var(--space-2);
  }
  @media (min-width: 640px) {
    dl {
      grid-template-columns: auto 1fr;
    }
    dd {
      margin: 0;
    }
  }
</style>
