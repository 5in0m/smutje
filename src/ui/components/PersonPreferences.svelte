<!-- Preferences of one person: diet, „Mag nicht“ and „Verträgt nicht“ as searchable food lists from the device; save with undo; only with connection (M1, P9). `embedded` under „Ich“: no own heading, no way back (ADR-044). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { onMount } from 'svelte';
  import { personResponse, updatePreferencesResponse } from '../../domain/contract/accounts.ts';
  import {
    dietSchema,
    type AvoidGroup,
    type Diet,
    type Food,
    type Person,
  } from '../../domain/model/schema.ts';
  import { failureText } from '../accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import AvoidGroups from './AvoidGroups.svelte';
  import LoadFailed from './LoadFailed.svelte';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { foodChoices, foodName, sectionTitle } from '../person-preferences.ts';

  let {
    personId,
    store,
    offline,
    notify,
    onClose,
    embedded = false,
  }: {
    personId: string;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onClose: () => void | Promise<void>;
    embedded?: boolean;
  } = $props();

  type ListKey = 'dislikes' | 'intolerances';

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let person = $state<Person | undefined>(undefined);
  let version = $state(0);
  let foods = $state<Food[]>([]);
  let diet = $state<Diet>('all');
  let lists = $state<Record<ListKey, string[]>>({ dislikes: [], intolerances: [] });
  let queries = $state<Record<ListKey, string>>({ dislikes: '', intolerances: '' });
  let avoidGroups = $state<AvoidGroup[]>([]);
  /** `''` = no value (M13). */
  let sex = $state<'' | 'f' | 'm'>('');
  let activity = $state<'' | 'low' | 'mid' | 'high'>('');
  let busy = $state(false);
  let message = $state<string | undefined>(undefined);

  onMount(() => {
    void load();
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
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    const result = await getJson(`/api/people/${encodeURIComponent(personId)}`, personResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    person = result.value.person;
    version = result.value.version;
    diet = person.diet;
    lists = { dislikes: [...person.dislikes], intolerances: [...person.intolerances] };
    avoidGroups = (person.avoidGroups ?? []).map((g) => ({
      group: g.group,
      except: [...g.except],
    }));
    sex = person.sex ?? '';
    activity = person.activity ?? '';
    phase = 'ready';
  }

  function setGroups(next: AvoidGroup[]): void {
    avoidGroups = next;
  }

  function pick(key: ListKey, foodId: string): void {
    lists[key] = [...lists[key], foodId];
    queries[key] = '';
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    message = undefined;
    const result = await sendJson(
      'PUT',
      `/api/people/${encodeURIComponent(personId)}/preferences`,
      {
        version,
        diet,
        dislikes: lists.dislikes,
        intolerances: lists.intolerances,
        avoidGroups: $state.snapshot(avoidGroups),
        sex: sex === '' ? null : sex,
        activity: activity === '' ? null : activity,
      },
      updatePreferencesResponse,
    );
    busy = false;
    if (!result.ok) {
      message = failureText(result);
      return;
    }
    notify(de.people.saved, result.value.tx);
    await onClose();
  }

  const disabled = $derived(busy || offline);
</script>

{#snippet foodList(key: ListKey, title: string, hint: string)}
  <details class="section">
    <summary>{sectionTitle(title, lists[key].length)}</summary>
    <p class="help" id={`${key}-hint`}>{hint}</p>
    <ul class="chosen" aria-label={title}>
      {#each lists[key] as foodId (foodId)}
        {@const name = foodName(foods, foodId)}
        <li>
          <span>{name}</span>
          <button
            use:tip={de.tips.settings.removeFood}
            class="secondary icon-button"
            type="button"
            aria-label={fill(de.people.removeFood, { name })}
            {disabled}
            onclick={() => (lists[key] = lists[key].filter((id) => id !== foodId))}
            ><Close /></button
          >
        </li>
      {/each}
    </ul>
    <label>
      {de.people.searchFood}
      <input
        type="search"
        bind:value={queries[key]}
        name={`${key}-search`}
        autocomplete="off"
        {disabled}
      />
    </label>
    {#if queries[key].trim() !== ''}
      <ul class="choices">
        {#each foodChoices(foods, queries[key], lists[key]) as food (food.id)}
          <li>
            <button
              use:tip={de.tips.settings.pickFood}
              class="secondary"
              type="button"
              {disabled}
              onclick={() => {
                pick(key, food.id);
              }}>{food.name}</button
            >
          </li>
        {/each}
      </ul>
    {/if}
  </details>
{/snippet}

<section aria-labelledby={embedded ? undefined : 'preferences-title'}>
  {#if !embedded}
    <h2 id="preferences-title">
      {person === undefined
        ? de.people.preferences
        : fill(de.people.preferencesOf, { name: person.name })}
    </h2>
  {/if}
  {#if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.settings.offline}</p>
    {#if !embedded}
      <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={onClose}
        ><Close />{de.people.back}</button
      >
    {/if}
  {:else if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if phase === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else}
    <form onsubmit={save} novalidate>
      <label>
        {de.people.diet}
        <select bind:value={diet} name="diet" {disabled}>
          {#each dietSchema.options as option (option)}
            <option value={option}>{de.people.diets[option]}</option>
          {/each}
        </select>
      </label>
      {#if foods.length === 0}<p class="message">{de.people.noFoods}</p>{/if}
      {@render foodList('dislikes', de.people.dislikes, de.people.dislikesHint)}
      {@render foodList('intolerances', de.people.intolerances, de.people.intolerancesHint)}
      <details class="section">
        <summary>{sectionTitle(de.people.groups, avoidGroups.length)}</summary>
        <AvoidGroups value={avoidGroups} {foods} {disabled} onChange={setGroups} heading={false} />
      </details>
      <details class="section">
        <summary>
          {sectionTitle(de.people.body, [sex, activity].filter((value) => value !== '').length)}
        </summary>
        <p class="help" id="body-hint">{de.people.bodyHint}</p>
        <label>
          {de.people.sex}
          <select bind:value={sex} name="sex" {disabled}>
            <option value="">{de.people.sexNone}</option>
            <option value="f">{de.people.sexF}</option>
            <option value="m">{de.people.sexM}</option>
          </select>
        </label>
        <label>
          {de.people.activity}
          <select bind:value={activity} name="activity" {disabled}>
            <option value="">{de.people.sexNone}</option>
            <option value="low">{de.people.activityLow}</option>
            <option value="mid">{de.people.activityMid}</option>
            <option value="high">{de.people.activityHigh}</option>
          </select>
        </label>
      </details>
      {#if message !== undefined}<p class="error" role="alert">{message}</p>{/if}
      <div class="button-row">
        <button use:tip={de.tips.common.save} type="submit" class="primary" {disabled}
          ><Check />{de.people.save}</button
        >
        {#if !embedded}
          <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={onClose}
            ><Close />{de.people.back}</button
          >
        {/if}
      </div>
    </form>
  {/if}
</section>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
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
  .section {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .section summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    font-weight: 600;
    cursor: pointer;
  }
  .help {
    margin: 0;
    color: var(--muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .chosen li {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding-left: 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .chosen button {
    min-width: 44px;
  }
  .message {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
