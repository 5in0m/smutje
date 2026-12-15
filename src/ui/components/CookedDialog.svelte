<!-- „Gekocht“: what leaves the pantry, with changeable amounts, and what is not taken for lack of a food or because it is not ticked; for a plan entry or a recipe off the plan; one tap takes it (or only marks), then „Rückgängig“; only with connection (ARCHITECTURE.md §7–8, ADR-011, ADR-045). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { onMount } from 'svelte';
  import {
    cookedResponse,
    cookingPreviewResponse,
    cookNowResponse,
    prepareNowResponse,
    recipeCookingPreviewResponse,
  } from '../../domain/contract/cooking.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import {
    cookedPath,
    cookRows,
    keepsHint,
    leftoverPortionsOf,
    notCheckedText,
    preparedPath,
    previewUrl,
    takesNothing,
    takesOf,
    unmatchedText,
    type CookedSource,
    type CookMode,
    type CookRow,
  } from '../cooked-form.ts';
  import { today } from '../clock.ts';
  import type { Settings } from '../../domain/model/schema.ts';
  import { de, fill } from '../i18n/de.ts';
  import LoadFailed from './LoadFailed.svelte';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { unitLabel } from '../pantry-form.ts';

  let {
    source,
    only,
    notChecked = [],
    mode = 'eaten',
    settings,
    offline = false,
    store,
    notify,
    onPull,
    onDone,
    onCancel,
  }: {
    source: CookedSource;
    /** The ticked ingredients (indexes into the recipe); missing = all, as from the plan. */
    only?: readonly number[];
    /** Names of the ingredients left unticked. */
    notChecked?: readonly string[];
    /** „Gekocht und gegessen“ (default) or „Vorgekocht“: portions and place instead of „Rest aufheben“ (J5). */
    mode?: CookMode;
    /** The household settings: the places and how long a prepared dish keeps (J5). */
    settings?: Settings | undefined;
    /** Without connection the dialog only says so; the ticks stay on the device. */
    offline?: boolean;
    store: LocalStore;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** After „Übernehmen“ went through. */
    onDone: () => void | Promise<void>;
    onCancel: () => void | Promise<void>;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let rows = $state<CookRow[]>([]);
  let version = $state<number | undefined>(undefined);
  let loaded = $state(false);
  let already = $state(false);
  let busy = $state(false);
  let message = $state('');
  let unmatched = $state('');
  let keepLeftover = $state(false);
  let leftoverText = $state('1');
  let portionsText = $state('');
  let locationId = $state('kuehlschrank');
  /** From the proposal of a plan entry: the day it is planned for, and whether it is prepared already. */
  let planDate = $state<string | undefined>(undefined);
  let preparedAlready = $state(false);
  const preparing = $derived(mode === 'prepared');
  const locations = $derived(settings?.locations ?? []);
  const hint = $derived.by(() => {
    if (!preparing || settings === undefined) return '';
    const name = locations.find((place) => place.id === locationId)?.name ?? locationId;
    const now = today();
    return keepsHint(now, planDate ?? now, locationId, name, settings);
  });
  const nothing = $derived(loaded && takesNothing(rows));
  // The props only seed the dialog; it is opened anew for another source.
  // svelte-ignore state_referenced_locally
  const skipped = notCheckedText(notChecked);

  onMount(() => {
    dialog?.showModal();
    if (offline) message = de.cook.needOnline;
    else void load();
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
    const path = previewUrl(source, only);
    const result = await getJson(
      path,
      source.kind === 'entry' ? cookingPreviewResponse : recipeCookingPreviewResponse,
    );
    if (!result.ok) {
      const gone = source.kind === 'entry' ? de.plan.notFound : de.recipes.notFound;
      message = result.status === 404 ? gone : de.errors.network;
      return;
    }
    const pantry = (await readPantrySnapshot(store))?.items.map((entry) => entry.item) ?? [];
    rows = cookRows(result.value.lines, pantry);
    unmatched = unmatchedText(result.value.unmatched);
    const entry = cookingPreviewResponse.safeParse(result.value);
    if (entry.success) {
      version = entry.data.version;
      already = entry.data.cooked;
      planDate = entry.data.date;
      preparedAlready = entry.data.prepared;
      portionsText = String(entry.data.persons);
    } else if (source.kind === 'recipe') portionsText = String(source.persons);
    if (preparing && locations.length > 0 && !locations.some((place) => place.id === locationId)) {
      locationId = locations[0]?.id ?? locationId;
    }
    loaded = true;
  }

  /** Books at the plan entry, or creates a cooked entry for the recipe (ADR-045). */
  async function send(
    takes: { pantryItemId: string; take: number }[],
    portions: number | null,
  ): Promise<{ ok: true; tx: number } | { ok: false; status: number }> {
    const leftover = portions === null ? {} : { leftoverPortions: portions };
    if (source.kind === 'entry') {
      if (version === undefined) return { ok: false, status: 0 };
      const body = { version, takes, ...leftover };
      const result = await sendJson('POST', cookedPath(source), body, cookedResponse);
      return result.ok ? { ok: true, tx: result.value.tx } : result;
    }
    const { date, mealId, persons, multiple } = source;
    const body = {
      date,
      mealId,
      persons,
      ...(multiple === undefined ? {} : { multiple }),
      takes,
      ...leftover,
    };
    const result = await sendJson('POST', cookedPath(source), body, cookNowResponse);
    return result.ok ? { ok: true, tx: result.value.tx } : result;
  }

  /** „Vorgekocht“: at the plan entry, or only the dish for a recipe off the plan (J4). */
  async function sendPrepared(
    takes: { pantryItemId: string; take: number }[],
    portions: number,
  ): Promise<{ ok: true; tx: number } | { ok: false; status: number }> {
    if (source.kind === 'entry') {
      if (version === undefined) return { ok: false, status: 0 };
      const body = { version, takes, portions, locationId };
      const result = await sendJson('POST', preparedPath(source), body, cookedResponse);
      return result.ok ? { ok: true, tx: result.value.tx } : result;
    }
    const body = { takes, portions, locationId };
    const result = await sendJson('POST', preparedPath(source), body, prepareNowResponse);
    return result.ok ? { ok: true, tx: result.value.tx } : result;
  }

  async function confirmPrepared(takes: { pantryItemId: string; take: number }[]): Promise<void> {
    const portions = Number(portionsText.trim());
    if (!Number.isInteger(portions) || portions < 1 || portions > 50) {
      message = de.findings.amount;
      return;
    }
    message = '';
    busy = true;
    const result = await sendPrepared(takes, portions);
    busy = false;
    if (!result.ok) {
      if (result.status === 409) {
        preparedAlready = true;
        await onPull('plan');
      } else if (result.status === 422) message = de.cook.leftoverNoRecipe;
      else if (result.status === 404) {
        message = source.kind === 'entry' ? de.plan.notFound : de.recipes.notFound;
      } else message = de.errors.network;
      return;
    }
    const place = locations.find((entry) => entry.id === locationId)?.name ?? locationId;
    notify(fill(de.cook.preparedDone, { n: portions, ort: place }), result.tx, 'plan-pantry');
    await onPull('plan');
    await onPull('pantry');
    dialog?.close();
    await onDone();
  }

  async function confirm(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const takes = takesOf(rows);
    if (takes === undefined) {
      message = de.findings.amount;
      return;
    }
    if (preparing) {
      await confirmPrepared(takes);
      return;
    }
    const portions = leftoverPortionsOf(keepLeftover, leftoverText);
    if (portions === undefined) {
      message = de.findings.amount;
      return;
    }
    message = '';
    busy = true;
    const result = await send(takes, portions);
    busy = false;
    if (!result.ok) {
      if (result.status === 409) {
        already = true;
        await onPull('plan');
      } else if (result.status === 422) message = de.cook.leftoverNoRecipe;
      else if (result.status === 404) {
        message = source.kind === 'entry' ? de.plan.notFound : de.recipes.notFound;
      } else message = de.errors.network;
      return;
    }
    notify(de.cook.done, result.tx, 'plan-pantry');
    await onPull('plan');
    await onPull('pantry');
    dialog?.close();
    await onDone();
  }

  async function cancel(): Promise<void> {
    dialog?.close();
    await onCancel();
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="cooked-title"
  oncancel={(event) => {
    event.preventDefault();
    void cancel();
  }}
>
  <h2 id="cooked-title">{preparing ? de.cook.titlePrepared : de.cook.title}</h2>
  {#if already}
    <p class="message" role="status">{de.cook.already}</p>
  {:else if preparing && preparedAlready}
    <p class="message" role="status">{de.cook.alreadyPrepared}</p>
  {/if}
  <form onsubmit={confirm} novalidate>
    {#if !already && !offline && !(preparing && preparedAlready)}
      <ul>
        {#each rows as row, index (index)}
          <li>
            <span class="ingredient">{row.ingredient}</span>
            {#if row.pantryItemId !== undefined}
              <label>
                <span>{de.cook.take}: {row.itemName}</span>
                <span class="amount">
                  <input
                    bind:value={row.take}
                    name={`take-${String(index)}`}
                    inputmode="decimal"
                    autocomplete="off"
                  />
                  {#if row.unit !== undefined}<span>{unitLabel(row.unit)}</span>{/if}
                </span>
              </label>
            {/if}
            {#if row.short}<span class="short">{row.short}</span>{/if}
          </li>
        {/each}
      </ul>
      {#if unmatched}<p class="unmatched">{unmatched}</p>{/if}
      {#if skipped && loaded}<p class="unmatched">{skipped}</p>{/if}
      {#if nothing && !preparing && !preparedAlready}<p>{de.cook.nothing}</p>{/if}
      {#if preparing}
        <div class="leftover">
          <label>
            <span>{de.cook.preparedPortions}</span>
            <input
              bind:value={portionsText}
              name="prepared-portions"
              inputmode="numeric"
              autocomplete="off"
            />
          </label>
          <label>
            <span>{de.cook.preparedPlace}</span>
            <select bind:value={locationId} name="prepared-place">
              {#each locations as place (place.id)}
                <option value={place.id}>{place.name}</option>
              {/each}
            </select>
          </label>
          <p class="hint" role="status">{hint}</p>
        </div>
      {:else if !preparedAlready}
        <div class="leftover">
          <label class="choice">
            <input type="checkbox" bind:checked={keepLeftover} name="keep-leftover" />
            {de.cook.keepLeftover}
          </label>
          {#if keepLeftover}
            <label>
              <span>{de.cook.leftoverPortions}</span>
              <input
                bind:value={leftoverText}
                name="leftover-portions"
                inputmode="numeric"
                autocomplete="off"
              />
            </label>
          {/if}
        </div>
      {/if}
    {/if}
    {#if loadFailed}<LoadFailed onRetry={() => void load()} />{/if}
    {#if message}<p class="message" role="status">{message}</p>{/if}
    <div class="button-row">
      {#if !already && !offline && !(preparing && preparedAlready)}
        <button
          use:tip={de.tips.cook.confirm}
          type="submit"
          class="primary"
          disabled={!loaded || busy}
          ><Check />{nothing && !preparing && !preparedAlready
            ? de.cook.markOnly
            : de.cook.confirm}</button
        >
      {/if}
      <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={cancel}
        ><Close />{de.cook.cancel}</button
      >
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: min(28rem, calc(100vw - 2rem));
  }
  h2 {
    margin-top: 0;
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin: 0 0 1rem;
    padding: 0;
    list-style: none;
  }
  li,
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .ingredient {
    font-weight: 600;
  }
  .amount {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .amount input {
    width: 8rem;
  }
  .leftover {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  .leftover input:not([type='checkbox']) {
    width: 8rem;
  }
  .choice {
    flex-direction: row;
    align-items: center;
  }
  .hint,
  .short,
  .unmatched {
    color: var(--muted);
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
</style>
