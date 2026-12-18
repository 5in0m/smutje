<!-- Page "Haushalt": persons, scaling, week start, "läuft bald ab", meals with times (M1), weights of the suggestions (M3), storage places, the switch for Open Food Facts, the federal state and the kinds of occasions (T3); only with connection, only admin changes (ADR-008, ADR-017, ADR-018, ADR-027, ADR-032); admin also empties the pantry after a long press and a question (G3); every account discards the unsent changes of the shopping list on this device, also without network (X14). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import Plus from '../icons/Plus.svelte';
  import Trash from '../icons/Trash.svelte';
  import Close from '../icons/Close.svelte';
  import HoldButton from '../components/HoldButton.svelte';
  import DiscardPending from '../components/DiscardPending.svelte';
  import type { LocalStore } from '../local/store.ts';
  import { untrack } from 'svelte';
  import type { MeResponse } from '../../domain/contract/auth.ts';
  import { pantryResetResponse, type PantryResetMode } from '../../domain/contract/pantry.ts';
  import { conflictResponse, invalidResponse } from '../../domain/contract/recipes.ts';
  import {
    householdResponse,
    updateHouseholdResponse,
    type HouseholdSettings,
  } from '../../domain/contract/settings.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import SettingsMeals from '../components/SettingsMeals.svelte';
  import SettingsHealth from '../components/SettingsHealth.svelte';
  import SettingsOccasions from '../components/SettingsOccasions.svelte';
  import SettingsWeights from '../components/SettingsWeights.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import {
    fromHouseholdForm,
    householdFindingTexts,
    householdNumberErrors,
    currencyOptions,
    timeZoneOptions,
    markSettingsNews,
    MAX_LOCATIONS,
    mealFieldErrors,
    resetWeights,
    toHouseholdForm,
    weekdayNames,
    weightFieldErrors,
    type HouseholdForm,
  } from '../settings-household.ts';

  /** Id of the settings document; it stands in the news of the device after saving. */
  const SETTINGS_ID = 'household';

  let {
    me,
    device,
    store,
    offline,
    notify,
  }: {
    me: MeResponse;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
  } = $props();

  const isAdmin = $derived(me.account.role === 'admin');
  const weekdays = weekdayNames();

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let loaded = $state<HouseholdSettings | undefined>(undefined);
  let version = $state<number | null>(null);
  let form = $state<HouseholdForm | undefined>(undefined);
  let busy = $state(false);
  let errors = $state<string[]>([]);
  let fieldErrors = $state<Record<string, string>>({});
  let conflict = $state(false);
  let saved = $state(false);

  async function load(): Promise<void> {
    phase = 'loading';
    conflict = false;
    errors = [];
    const result = await getJson('/api/settings/household', householdResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    loaded = result.value.settings;
    version = result.value.version;
    form = toHouseholdForm(result.value.settings);
    phase = 'ready';
  }

  $effect(() => {
    if (!offline) untrack(() => void load());
  });

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (form === undefined || loaded === undefined) return;
    busy = true;
    saved = false;
    errors = [];
    fieldErrors = householdNumberErrors(form);
    if (Object.keys(fieldErrors).length > 0) {
      busy = false;
      return;
    }
    const settings = fromHouseholdForm(form);
    const result = await sendJson(
      'PUT',
      '/api/settings/household',
      { settings, version },
      updateHouseholdResponse,
    );
    busy = false;
    if (result.ok) {
      version = result.value.version;
      loaded = settings;
      form = toHouseholdForm(settings);
      saved = true;
      markSettingsNews(device.news, SETTINGS_ID);
      return;
    }
    const invalid = invalidResponse.safeParse(result.body);
    if (result.status === 422 && invalid.success) {
      errors = householdFindingTexts(invalid.data.findings, loaded);
      fieldErrors = {
        ...mealFieldErrors(invalid.data.findings),
        ...weightFieldErrors(invalid.data.findings),
      };
    } else if (result.status === 409 && conflictResponse.safeParse(result.body).success) {
      conflict = true;
    } else {
      errors = [de.errors.network];
    }
  }

  const disabled = $derived(!isAdmin || busy || offline);

  let resetDialog = $state<HTMLDialogElement | undefined>(undefined);
  let resetMode = $state<PantryResetMode>('used');
  let resetHint = $state(false);
  let resetError = $state('');

  function askReset(mode: PantryResetMode): void {
    resetMode = mode;
    resetHint = false;
    resetError = '';
    resetDialog?.showModal();
  }

  async function reset(): Promise<void> {
    busy = true;
    const result = await sendJson(
      'POST',
      '/api/pantry/reset',
      { mode: resetMode },
      pantryResetResponse,
    );
    busy = false;
    if (!result.ok) {
      resetError = de.errors.network;
      return;
    }
    resetDialog?.close();
    const { items, purchases, waste, tx } = result.value;
    notify(
      resetMode === 'used'
        ? fill(de.reset.doneUsed, { items })
        : fill(de.reset.doneAll, { items, purchases, waste }),
      tx,
      'pantry',
    );
  }
</script>

{#snippet optionList(key: 'locations', title: string, max: number, current: HouseholdForm)}
  <fieldset>
    <legend>{title}</legend>
    <ul>
      {#each current[key] as row, index (index)}
        <li>
          <input
            type="text"
            bind:value={row.name}
            maxlength="40"
            required
            aria-label={fill(de.settings.entry, { list: title, n: index + 1 })}
            {disabled}
          />
          <button
            use:tip={de.tips.settings.removeRow}
            class="secondary icon-button"
            type="button"
            disabled={disabled || current[key].length <= 1}
            onclick={() => current[key].splice(index, 1)}
            aria-label={de.settings.remove}><Trash /></button
          >
        </li>
      {/each}
    </ul>
    {#if isAdmin}
      <div class="button-row">
        <button
          use:tip={de.tips.settings.addRow}
          class="secondary"
          type="button"
          disabled={disabled || current[key].length >= max}
          onclick={() => current[key].push({ id: '', name: '' })}
          ><Plus />
          {de.settings.add}
        </button>
      </div>
    {/if}
  </fieldset>
{/snippet}

{#snippet numberError(path: string)}
  {#if fieldErrors[path]}<span class="error" role="alert">{fieldErrors[path]}</span>{/if}
{/snippet}

<section aria-labelledby="household-title" class="page">
  <h2 id="household-title">{de.settings.household}</h2>

  {#if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.settings.offline}</p>
  {:else if phase === 'loading' || form === undefined}
    <p>{de.recipes.loading}</p>
  {:else}
    {#if !isAdmin}<p class="message" role="note">{de.settings.adminOnly}</p>{/if}
    <form onsubmit={save} novalidate>
      <label>
        {de.settings.persons}
        <input
          type="text"
          inputmode="numeric"
          bind:value={form.householdPersons}
          aria-invalid={fieldErrors['householdPersons'] ? 'true' : undefined}
          {disabled}
        />
        {@render numberError('householdPersons')}
      </label>
      <label>
        {de.settings.linearUpTo}
        <input
          type="text"
          inputmode="numeric"
          bind:value={form.linearUpTo}
          aria-invalid={fieldErrors['scaling.linearUpTo'] ? 'true' : undefined}
          {disabled}
        />
        {@render numberError('scaling.linearUpTo')}
      </label>
      <label>
        {de.settings.extraPersonFactor}
        <input
          type="text"
          inputmode="decimal"
          bind:value={form.extraPersonFactor}
          aria-invalid={fieldErrors['scaling.extraPersonFactor'] ? 'true' : undefined}
          {disabled}
        />
        {@render numberError('scaling.extraPersonFactor')}
      </label>
      <label>
        {de.settings.weekStart}
        <select bind:value={form.weekStart} {disabled}>
          {#each weekdays as day (day.value)}
            <option value={day.value}>{day.label}</option>
          {/each}
        </select>
      </label>
      <label>
        {de.settings.weekView}
        <select bind:value={form.weekView} {disabled}>
          <option value="today">{de.settings.weekViewToday}</option>
          <option value="weekStart">{de.settings.weekViewStart}</option>
        </select>
      </label>
      <label>
        {de.settings.soonDays}
        <input
          type="text"
          inputmode="numeric"
          bind:value={form.soonDays}
          aria-invalid={fieldErrors['soonDays'] ? 'true' : undefined}
          {disabled}
        />
        {@render numberError('soonDays')}
      </label>
      <label>
        {de.settings.leftoverDays}
        <input
          type="text"
          inputmode="numeric"
          name="leftover-days"
          bind:value={form.leftoverDays}
          aria-invalid={fieldErrors['leftoverDays'] ? 'true' : undefined}
          {disabled}
        />
        {@render numberError('leftoverDays')}
      </label>
      <label>
        {de.settings.frozenDays}
        <input
          type="text"
          inputmode="numeric"
          name="frozen-days"
          bind:value={form.frozenDays}
          aria-invalid={fieldErrors['frozenDays'] ? 'true' : undefined}
          {disabled}
        />
        {@render numberError('frozenDays')}
      </label>
      <label>
        {de.settings.currency}
        <select bind:value={form.currency} name="currency" {disabled}>
          {#each currencyOptions(form.currency) as code (code)}
            <option value={code}>{code}</option>
          {/each}
        </select>
      </label>

      <div class="switch">
        <label class="choice">
          <input
            type="checkbox"
            bind:checked={form.openFoodFacts}
            name="open-food-facts"
            aria-describedby="off-help"
            {disabled}
          />
          {de.settings.openFoodFacts}
        </label>
        <p class="help" id="off-help">{de.settings.openFoodFactsHelp}</p>
      </div>

      <label>
        {de.settings.unknownRecipeMinutes}
        <input
          type="text"
          inputmode="numeric"
          name="unknown-recipe-minutes"
          bind:value={form.unknownRecipeMinutes}
          aria-invalid={fieldErrors['unknownRecipeMinutes'] ? 'true' : undefined}
          {disabled}
        />
        {@render numberError('unknownRecipeMinutes')}
      </label>

      <label>
        {de.settings.timeZone}
        <input
          type="text"
          name="time-zone"
          list="time-zones"
          maxlength="60"
          autocomplete="off"
          spellcheck="false"
          bind:value={form.timeZone}
          {disabled}
        />
      </label>
      <datalist id="time-zones">
        {#each timeZoneOptions() as zone (zone)}
          <option value={zone}></option>
        {/each}
      </datalist>

      <fieldset class="trip-defaults">
        <legend>{de.settings.tripDefaults}</legend>
        <label>
          {de.settings.tripTime}
          <input type="time" name="trip-time" bind:value={form.tripTime} {disabled} />
        </label>
        <label>
          {de.settings.tripMinutes}
          <input
            type="text"
            inputmode="numeric"
            name="trip-minutes"
            bind:value={form.tripMinutes}
            aria-invalid={fieldErrors['tripDefaults.minutes'] ? 'true' : undefined}
            {disabled}
          />
          {@render numberError('tripDefaults.minutes')}
        </label>
      </fieldset>

      <SettingsOccasions
        bind:region={form.region}
        bind:rows={form.occasionTypes}
        {disabled}
        errors={fieldErrors}
        canAdd={isAdmin}
      />
      <SettingsMeals meals={form.meals} {disabled} canAdd={isAdmin} errors={fieldErrors} />
      <SettingsHealth bind:health={form.health} {disabled} errors={fieldErrors} />
      <SettingsWeights
        bind:weights={form.planWeights}
        {disabled}
        errors={fieldErrors}
        onReset={() => {
          if (form !== undefined) resetWeights(form);
        }}
      />
      {@render optionList('locations', de.settings.locations, MAX_LOCATIONS, form)}

      {#if errors.length > 0}
        <div class="error" role="alert">
          {#each errors as text (text)}<p>{text}</p>{/each}
        </div>
      {/if}
      {#if conflict}
        <div class="error" role="alert">
          <p>{de.settings.conflict}</p>
          <button use:tip={de.tips.settings.reload} class="secondary" type="button" onclick={load}
            ><Sync />{de.editor.reload}</button
          >
        </div>
      {/if}
      {#if saved}<p class="ok" role="status">{de.settings.saved}</p>{/if}
      {#if isAdmin}
        <div class="button-row">
          <button use:tip={de.tips.common.save} type="submit" class="primary" {disabled}
            ><Check />{de.settings.save}</button
          >
        </div>
      {/if}
    </form>
    {#if isAdmin}
      <section class="reset" aria-labelledby="reset-title">
        <h3 id="reset-title">{de.reset.title}</h3>
        <p class="help">{de.reset.intro}</p>
        <div class="button-row">
          <HoldButton
            class="danger"
            label={de.reset.used}
            hint={de.reset.holdHint}
            tip={de.tips.settings.resetUsed}
            disabled={busy || offline}
            onTap={() => (resetHint = true)}
            onHold={() => {
              askReset('used');
            }}
          />
          <HoldButton
            class="danger"
            label={de.reset.all}
            hint={de.reset.holdHint}
            tip={de.tips.settings.resetAll}
            disabled={busy || offline}
            onTap={() => (resetHint = true)}
            onHold={() => {
              askReset('all');
            }}
          />
        </div>
        {#if resetHint}<p class="help" role="status">{de.reset.holdHint}</p>{/if}
      </section>
    {/if}
  {/if}

  <DiscardPending {device} {store} />

  <dialog bind:this={resetDialog} aria-labelledby="reset-question">
    <p id="reset-question">{resetMode === 'used' ? de.reset.confirmUsed : de.reset.confirmAll}</p>
    {#if resetError}<p class="error" role="alert">{resetError}</p>{/if}
    <div class="actions">
      <button
        class="secondary"
        type="button"
        onclick={() => resetDialog?.close()}
        use:tip={de.tips.settings.resetCancel}><Close />{de.reset.cancel}</button
      >
      <button
        class="danger"
        type="button"
        disabled={busy || offline}
        onclick={reset}
        use:tip={de.tips.settings.resetConfirm}><Check />{de.reset.confirm}</button
      >
    </div>
  </dialog>
</section>

<style>
  .reset {
    margin-top: var(--space-4, 1.5rem);
  }
  dialog {
    max-width: 28rem;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    margin-top: 1rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-weight: 600;
  }
  label input,
  label select {
    font-weight: normal;
  }
  label.choice {
    flex-direction: row;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  .help {
    margin: 0;
    color: var(--muted);
  }
  fieldset {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  /* Time and minutes side by side; each field takes its column (Falle P32). */
  .trip-defaults {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
  }
  legend {
    padding: 0 0.25rem;
    font-weight: 600;
  }
  ul {
    margin: 0 0 0.75rem;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  li {
    display: flex;
    gap: 0.5rem;
  }
  li input {
    flex: 1;
    min-width: 0;
  }
  li button {
    flex: none;
  }
  .message,
  .ok {
    margin: 0;
    font-weight: 600;
  }
  .ok {
    color: var(--primary);
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  .error p {
    margin: 0 0 0.5rem;
  }
</style>
