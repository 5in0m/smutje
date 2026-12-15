<!-- Week plan from the device: on the phone a list per day, from 48rem a grid of days and meals; a meal Smutje does not plan only where an entry lies; the time before the title (M1), entries by time and shopping trips in their own row, on the phone between the meals by time (T1); special days as an all-day line at the top of the day, an own one opens its dialog, a birthday leads to the people (T3); per entry Rezept · Einstellungen · Jetzt kochen, a long press opens „Gekocht“ (U3), a leftover or a prepared dish („Bereit“) has „Gegessen“; "+" opens the editor, tips on its buttons and the week head in two calm lines (ADR-050), "Plan abgleichen"; „Planen lassen“ with boxes on free places while choosing; „Frag Smutje“ when „Planen mit KI“ is on (ARCHITECTURE.md §8, ADR-017, ADR-019, ADR-039). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { cookedResponse } from '../../domain/contract/cooking.ts';
  import { isReady } from '../../domain/model/prepared.ts';
  import type { PlanEntryEntry, PlanSnapshot } from '../../domain/contract/plan.ts';
  import type { TripEntry } from '../../domain/contract/trips.ts';
  import type { OccasionEntry } from '../../domain/contract/occasions.ts';
  import type { CalendarItem } from '../../domain/calendar/items.ts';
  import { monthOf } from '../../domain/calendar/month.ts';
  import type { Food, Person, Recipe } from '../../domain/model/schema.ts';
  import { addDays, viewDays } from '../../domain/model/week.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { listPeopleResponse, personResponse } from '../../domain/contract/accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { today } from '../clock.ts';
  import AskSheet from '../components/AskSheet.svelte';
  import AutoPlan from '../components/AutoPlan.svelte';
  import CookedDialog from '../components/CookedDialog.svelte';
  import HoldButton from '../components/HoldButton.svelte';
  import PlanHead from '../components/PlanHead.svelte';
  import PlanRecipePanel from '../components/PlanRecipePanel.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import Book from '../icons/Book.svelte';
  import Check from '../icons/Check.svelte';
  import ChevronLeft from '../icons/ChevronLeft.svelte';
  import ChevronRight from '../icons/ChevronRight.svelte';
  import Plus from '../icons/Plus.svelte';
  import Pan from '../icons/Pan.svelte';
  import Sliders from '../icons/Sliders.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { dayLabel, entryTitle, personsText, weekLabel } from '../plan-form.ts';
  import { dropTarget, RECIPE_MIME } from '../plan-drop.ts';
  import { placeKey } from '../proposal-view.ts';
  import { isBirthdayItem, itemClass, occasionsOn, snapshotItems } from '../plan-items.ts';
  import { recipePath } from '../router.ts';
  import { SPLIT_QUERY } from '../split-view.ts';
  import { tip } from '../tip.ts';
  import { balancePieces, nutritionLine } from '../week-balance.ts';
  import { track } from '../track.ts';
  import PlanEntryEditor from './PlanEntryEditor.svelte';
  import OccasionEditor from './OccasionEditor.svelte';
  import TripEditor from './TripEditor.svelte';

  let {
    day,
    reloadKey,
    device,
    store,
    offline,
    notify,
    navigate,
    onPull,
  }: {
    day: string | undefined;
    reloadKey: number;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    navigate: (path: string) => void;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  /** `undefined` until read, `null` without a copy on the device. */
  let snapshot = $state<PlanSnapshot | null | undefined>(undefined);
  let recipes = $state<Recipe[]>([]);
  let foods = $state<Food[]>([]);
  /** The people with sex and activity for the reference values; read online only, none without connection (M14). */
  let people = $state<Person[]>([]);
  /** The open editor: an entry, or a new one for day and meal. */
  let editing = $state<
    { entry?: PlanEntryEntry; date: string; mealId: string; recipeId?: string } | undefined
  >(undefined);
  /** Dragging recipes is for the Zentrale on a wide screen only (U25). */
  let canDrag = $state(false);
  let panelOpen = $state(false);
  /** The cell a recipe is dragged over (`date|meal`). */
  let dropOver = $state<string | undefined>(undefined);
  /** The open shopping trip: a stored one at the date tapped, or a new one (T1). */
  let tripEditing = $state<{ trip?: TripEntry; date: string } | undefined>(undefined);
  let occasionEditing = $state<OccasionEntry | undefined>(undefined);
  /** The entry a long press marks as cooked (U3). */
  let cooking = $state<string | undefined>(undefined);
  /** Said after a long press without connection. */
  let message = $state('');
  /** Keys of the places chosen for „Planen lassen“; `undefined` while not choosing. */
  let picking = $state<string[] | undefined>(undefined);
  const now = today();

  $effect(() => {
    const query = window.matchMedia(SPLIT_QUERY);
    const read = (): void => {
      canDrag = query.matches && document.documentElement.dataset.mode === 'zentrale';
    };
    read();
    query.addEventListener('change', read);
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
    return () => {
      query.removeEventListener('change', read);
      watch.disconnect();
    };
  });

  const isRecipeDrag = (e: DragEvent): boolean =>
    e.dataTransfer?.types.includes(RECIPE_MIME) ?? false;
  function dropRecipe(e: DragEvent): void {
    dropOver = undefined;
    const recipeId = e.dataTransfer?.getData(RECIPE_MIME);
    const target = dropTarget(e.currentTarget as Element | null);
    if (!isRecipeDrag(e) || !recipeId || target === undefined || offline) return;
    e.preventDefault();
    editing = { date: target.date, mealId: target.mealId, recipeId };
  }

  const info = $derived(device.areas.plan);
  const days = $derived(
    viewDays(day ?? now, snapshot?.settings.weekView ?? 'today', snapshot?.settings.weekStart ?? 1),
  );
  // A meal Smutje does not plan shows only on days where an entry lies (M1).
  const meals = $derived(
    (snapshot?.settings.meals ?? []).filter(
      (meal) => meal.planned || days.some((date) => entriesIn(date, meal.id).length > 0),
    ),
  );
  const first = $derived(days[0] ?? now);
  const last = $derived(days[6] ?? now);

  // „Wochenbilanz“ from the copies on the device, so it reads without connection too (M8).
  const balance = $derived(
    snapshot
      ? balancePieces({
          entries: snapshot.entries.map((e) => e.entry),
          recipes,
          foods,
          settings: snapshot.settings,
          date: first,
        })
      : undefined,
  );

  const nutrition = $derived(
    snapshot
      ? nutritionLine({
          entries: snapshot.entries.map((e) => e.entry),
          recipes,
          foods,
          settings: snapshot.settings,
          people,
          date: first,
        })
      : undefined,
  );

  // Meals, trips and special days of the week in calendar order (T1, T3).
  const items = $derived(
    snapshot ? snapshotItems(snapshot, recipes, { from: first, to: last }) : [],
  );
  const order = $derived(new Map(items.map((item, index) => [item.key, index])));
  const tripsOn = (date: string): CalendarItem[] =>
    items.filter((item) => item.kind === 'trip' && item.date === date);
  const weekHasTrips = $derived(items.some((item) => item.kind === 'trip'));
  /** Where the trips of a day stand among its meals on the phone: after every meal that starts earlier. */
  const tripPlace = (date: string, shown: readonly { from?: string | undefined }[]): number => {
    const time = tripsOn(date)[0]?.time ?? '';
    return shown.filter((meal) => (meal.from ?? '') <= time).length;
  };
  const tripOf = (id: string): TripEntry | undefined =>
    snapshot?.trips.find((t) => t.trip.id === id);
  const occasionOf = (id: string): OccasionEntry | undefined =>
    snapshot?.occasions.find((o) => o.occasion.id === id);

  const entriesIn = (date: string, mealId: string): PlanEntryEntry[] =>
    (
      snapshot?.entries.filter((e) => e.entry.date === date && e.entry.mealId === mealId) ?? []
    ).sort(
      (a, b) => (order.get(`meal-${a.entry.id}`) ?? 0) - (order.get(`meal-${b.entry.id}`) ?? 0),
    );

  /** Counts the reads; only the newest one writes its result (X2). */
  let loadRun = 0;

  /** Reads the device; a failed read counts as no copy instead of „Lädt …“ forever (X2). */
  async function load(): Promise<void> {
    const run = ++loadRun;
    try {
      const read = (await readPlanSnapshot(store)) ?? null;
      const fromRecipes = await readRecipeSnapshot(store);
      if (run !== loadRun) return;
      snapshot = read;
      recipes = (fromRecipes?.recipes ?? []).map((entry) => entry.recipe);
      foods = fromRecipes?.foods ?? [];
      if (!offline && navigator.onLine && !peopleAsked && read?.settings.health.on === true) {
        peopleAsked = true;
        void loadPeople();
      }
    } catch {
      if (run === loadRun) snapshot = null;
    }
  }

  /** The people are asked for once per visit, so that changing the week without connection sends nothing. */
  let peopleAsked = false;

  async function loadPeople(): Promise<void> {
    const list = await getJson('/api/people', listPeopleResponse);
    if (!list.ok) return;
    // All at once, so that nothing is still on its way when the connection drops.
    const ones = await Promise.all(
      list.value.people.map((view) =>
        getJson(`/api/people/${encodeURIComponent(view.id)}`, personResponse),
      ),
    );
    const found: Person[] = [];
    for (const one of ones) if (one.ok) found.push(one.value.person);
    people = found;
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });

  /** The recipe with the persons or the multiple of the entry. */
  const recipeHref = (entry: PlanEntryEntry['entry']): string =>
    recipePath(
      entry.recipeId ?? '',
      entry.multiple === undefined ? { persons: entry.persons } : { multiple: entry.multiple },
    );

  /** „Gegessen“ for a leftover or a prepared dish: takes its portions from the pantry item, no dialog (M4, J5). */
  async function eaten(item: PlanEntryEntry): Promise<void> {
    if (offline) {
      message = de.cook.needOnline;
      return;
    }
    message = '';
    const path = `/api/plan/${encodeURIComponent(item.entry.id)}/cooked`;
    const result = await sendJson(
      'POST',
      path,
      { version: item.version, takes: [] },
      cookedResponse,
    );
    if (!result.ok) {
      message = result.status === 409 ? de.cook.already : de.errors.network;
      await onPull('plan');
      await load();
      return;
    }
    await onPull('plan');
    await onPull('pantry');
    notify(de.cook.done, result.value.tx, 'plan-pantry');
    await load();
  }

  function togglePick(key: string): void {
    if (picking === undefined) return;
    picking = picking.includes(key) ? picking.filter((k) => k !== key) : [...picking, key];
  }

  function holdCooked(id: string): void {
    if (offline) {
      message = de.cook.needOnline;
      return;
    }
    message = '';
    cooking = id;
  }
</script>

<section aria-labelledby="plan-title" class="page">
  <div class="page-head">
    <h2 id="plan-title">{de.plan.title}</h2>
    <p class="page-meta">{weekLabel(first, last)}</p>
  </div>
  <PlanHead
    view="week"
    weekPath={`/plan?tag=${first}`}
    monthPath={`/plan?ansicht=monat&monat=${monthOf(day ?? now)}`}
    {navigate}
    {offline}
    exportDate={day ?? now}
    weekStart={snapshot?.settings.weekStart ?? 1}
    weekView={snapshot?.settings.weekView ?? 'today'}
    onAddTrip={() => {
      tripEditing = { date: day !== undefined && day >= now ? day : now };
    }}
  />
  {#if balance}
    <p class="week-balance">
      {#each balance as piece, index (index)}{#if piece.warn}<strong>{piece.text}</strong
          >{:else}{piece.text}{/if}{/each}
    </p>
  {/if}
  {#if nutrition}
    <p class="week-nutrition">{nutrition}</p>
    <p class="week-nutrition week-nutrition-hint">{de.plan.nutritionHint}</p>
  {/if}

  <nav class="week-nav" aria-label={de.plan.title}>
    <a
      class="button icon-button"
      href={`/plan?tag=${addDays(first, -7)}`}
      aria-label={de.plan.prevWeek}
      use:tip={de.tips.plan.prevWeek}><ChevronLeft /></a
    >
    <a class="button" href="/plan" use:tip={de.tips.plan.today}>{de.plan.thisWeek}</a>
    <a
      class="button icon-button"
      href={`/plan?tag=${addDays(first, 7)}`}
      aria-label={de.plan.nextWeek}
      use:tip={de.tips.plan.nextWeek}><ChevronRight /></a
    >
  </nav>

  {#if canDrag}
    <button
      type="button"
      class="drag-open"
      aria-pressed={panelOpen}
      use:tip={de.tips.plan.dragOpen}
      onclick={() => {
        panelOpen = !panelOpen;
      }}><Book /><span>{de.plan.dragOpen}</span></button
    >
  {/if}

  <div class="sync">
    <SyncButton
      area="plan"
      {device}
      {onPull}
      detail={info === undefined ? '' : fill(de.sync.onDevice, { count: info.count })}
    />
  </div>

  {#if snapshot}
    <AutoPlan
      {days}
      {now}
      settings={snapshot.settings}
      entries={snapshot.entries.map((e) => e.entry)}
      {reloadKey}
      {offline}
      {notify}
      {onPull}
      onApplied={load}
      bind:picking
    />
    {#if snapshot.settings.aiPlanning && !offline && picking === undefined}
      <AskSheet
        {days}
        {now}
        settings={snapshot.settings}
        entries={snapshot.entries.map((e) => e.entry)}
        {offline}
        {notify}
        {onPull}
        onApplied={load}
      />
    {/if}
  {/if}

  {#if offline}<p class="message" role="status">{de.plan.needOnline}</p>{/if}
  <p class="message" role="status">{message}</p>

  {#if snapshot === undefined}
    <p>{de.recipes.loading}</p>
  {:else if snapshot === null}
    <p class="empty">{de.plan.noDevice}</p>
  {:else}
    <div class="with-panel" class:open={canDrag && panelOpen}>
      <div class="week">
        <div class="corner"></div>
        {#each meals as meal, m (meal.id)}
          <div class={`meal-head row-${String(m + 2)}`} aria-hidden="true">{meal.name}</div>
        {/each}
        {#if weekHasTrips}
          <div class={`meal-head row-${String(meals.length + 2)}`} aria-hidden="true">
            {de.plan.tripRow}
          </div>
        {/if}
        {#each days as date, d (date)}
          {@const shown = meals.filter(
            (meal) => meal.planned || entriesIn(date, meal.id).length > 0,
          )}
          {@const place = tripPlace(date, shown)}
          <section
            class="day card"
            class:today={date === now}
            aria-labelledby={`day-${date}`}
            data-day={date}
          >
            <div class={`day-head col-${String(d + 2)}`}>
              <h3 id={`day-${date}`}>{dayLabel(date)}</h3>
              {@render occasionLines(date)}
            </div>
            {#each meals as meal, m (meal.id)}
              {@const entries = entriesIn(date, meal.id)}
              {#if place === shown.indexOf(meal)}{@render tripCell(date, d)}{/if}
              {#if meal.planned || entries.length > 0}<div
                  class={`cell col-${String(d + 2)} row-${String(m + 2)}`}
                  class:today={date === now}
                  class:drop={dropOver === `${date}|${meal.id}`}
                  data-meal={meal.id}
                  role="group"
                  ondragover={(e) => {
                    if (!canDrag || !isRecipeDrag(e)) return;
                    e.preventDefault();
                    dropOver = `${date}|${meal.id}`;
                  }}
                  ondragleave={() => {
                    dropOver = undefined;
                  }}
                  ondrop={dropRecipe}
                >
                  <span class="meal-name">{meal.name}</span>
                  {#if entries.length > 0}
                    <ul>
                      {#each entries as item (item.entry.id)}
                        {@const title = entryTitle(item.entry, recipes)}
                        {@const withRecipe = item.entry.recipeId !== undefined}
                        {@const leftover = item.entry.leftoverId !== undefined}
                        {@const ready = isReady(item.entry)}
                        <li class="entry" data-entry={item.entry.id}>
                          <span class="name"
                            >{#if item.entry.time !== undefined}<span class="time"
                                >{item.entry.time}</span
                              >
                            {/if}{title}</span
                          >
                          <span class="meta"
                            >{#if item.entry.takeAway === true}{de.plan.takeAwayBadge} ·
                            {/if}{#if ready}{de.plan.readyBadge} ·
                            {/if}{personsText(item.entry.persons)}</span
                          >
                          <div class="actions" class:single={!withRecipe && !leftover}>
                            {#if withRecipe}
                              <a
                                class="button"
                                href={recipeHref(item.entry)}
                                aria-label={fill(de.plan.actionFor, {
                                  aktion: de.plan.recipe,
                                  titel: title,
                                })}
                                use:tip={de.tips.plan.recipe}
                                ><Book /><span class="label">{de.plan.recipe}</span></a
                              >
                            {/if}
                            <button
                              type="button"
                              aria-label={fill(de.plan.actionFor, {
                                aktion: de.plan.settingsShort,
                                titel: title,
                              })}
                              use:tip={de.tips.plan.settings}
                              onclick={() => {
                                editing = { entry: item, date, mealId: meal.id };
                              }}
                              ><Sliders /><span class="label">{de.plan.settingsShort}</span></button
                            >
                            {#if (withRecipe || leftover) && item.entry.cooked}
                              <button
                                type="button"
                                class="cook"
                                aria-label={fill(de.plan.actionFor, {
                                  aktion: de.plan.cookedShort,
                                  titel: title,
                                })}
                                use:tip={de.tips.plan.cooked}
                                onclick={() => {
                                  editing = { entry: item, date, mealId: meal.id };
                                }}><Check /><span class="label">{de.plan.cookedShort}</span></button
                              >
                            {:else if leftover || ready}
                              <button
                                type="button"
                                class="cook"
                                aria-label={fill(de.plan.actionFor, {
                                  aktion: de.plan.eaten,
                                  titel: title,
                                })}
                                use:tip={de.tips.plan.eaten}
                                onclick={() => void eaten(item)}
                                ><Check /><span class="label">{de.plan.eaten}</span></button
                              >
                            {:else if withRecipe}
                              <HoldButton
                                class="cook"
                                label={de.cook.now}
                                icon={Pan}
                                hint={de.plan.holdHint}
                                tip={de.tips.today.cookNow}
                                ariaLabel={fill(de.plan.actionFor, {
                                  aktion: de.cook.now,
                                  titel: title,
                                })}
                                onTap={() => {
                                  navigate(`/kochen/eintrag/${encodeURIComponent(item.entry.id)}`);
                                }}
                                onHold={() => {
                                  holdCooked(item.entry.id);
                                }}
                              />
                            {/if}
                          </div>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                  {#if picking !== undefined && meal.planned && entries.length === 0 && date >= now}
                    {@const key = placeKey({ date, mealId: meal.id })}
                    <label class="pick">
                      <input
                        type="checkbox"
                        checked={picking.includes(key)}
                        onchange={() => {
                          togglePick(key);
                        }}
                      />
                      <span class="sr-only"
                        >{fill(de.plan.autoPlace, { day: dayLabel(date), meal: meal.name })}</span
                      >
                    </label>
                  {/if}
                  <button
                    type="button"
                    class="add icon-button"
                    disabled={offline}
                    aria-label={fill(de.plan.addIn, { day: dayLabel(date), meal: meal.name })}
                    use:tip={de.tips.plan.add}
                    onclick={() => {
                      editing = { date, mealId: meal.id };
                    }}><Plus /></button
                  >
                </div>{/if}
            {/each}
            {#if place === shown.length}{@render tripCell(date, d)}{/if}
          </section>
        {/each}
      </div>
      {#if canDrag && panelOpen}<PlanRecipePanel {recipes} />{/if}
    </div>
    {#if snapshot.entries.every((e) => !days.includes(e.entry.date))}
      <p class="empty">{de.plan.empty}</p>
    {/if}
  {/if}
</section>

{#snippet occasionLines(date: string)}
  {@const occasions = occasionsOn(items, date)}
  {#if occasions.length > 0}
    <ul class="occasions" data-occasions={date}>
      {#each occasions as item (item.key)}
        <li class={itemClass(item)}>
          {#if isBirthdayItem(item)}
            <a href="/einstellungen/personen" use:tip={de.tips.plan.birthday}>{item.title}</a>
          {:else if !item.readOnly}
            <button
              type="button"
              disabled={offline}
              use:tip={de.tips.plan.occasion}
              onclick={() => {
                occasionEditing = occasionOf(item.id);
              }}
              >{#if item.time !== undefined}<span class="time">{item.time}</span
                >{/if}{item.title}</button
            >
          {:else}
            <span>{item.title}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet tripCell(date: string, d: number)}
  {@const trips = tripsOn(date)}
  {#if trips.length > 0}
    <div
      class={`cell trips col-${String(d + 2)} row-${String(meals.length + 2)}`}
      data-trips={date}
    >
      <span class="meal-name">{de.plan.tripRow}</span>
      <ul>
        {#each trips as item (item.key)}
          <li>
            <button
              type="button"
              class="trip-open"
              aria-label={fill(de.plan.actionFor, {
                aktion: de.trip.editTitle,
                titel: `${item.time ?? ''} ${item.title}`,
              })}
              use:tip={de.tips.plan.trip}
              onclick={() => {
                const trip = tripOf(item.id);
                if (trip !== undefined) tripEditing = { trip, date };
              }}><span class="time">{item.time}</span>{item.title}</button
            >
          </li>
        {/each}
      </ul>
    </div>
  {/if}
{/snippet}

{#if occasionEditing !== undefined && snapshot !== null && snapshot !== undefined}
  <OccasionEditor
    occasion={occasionEditing}
    date={occasionEditing.occasion.date}
    settings={snapshot.settings}
    {device}
    {store}
    {offline}
    {notify}
    {onPull}
    onClose={async () => {
      occasionEditing = undefined;
      await load();
    }}
  />
{/if}

{#if tripEditing !== undefined && snapshot !== null && snapshot !== undefined}
  <TripEditor
    trip={tripEditing.trip}
    date={tripEditing.date}
    settings={snapshot.settings}
    {device}
    {store}
    {offline}
    {notify}
    {onPull}
    onClose={async () => {
      tripEditing = undefined;
      await load();
    }}
  />
{/if}

{#if editing !== undefined && snapshot !== null && snapshot !== undefined}
  <PlanEntryEditor
    entry={editing.entry}
    date={editing.date}
    mealId={editing.mealId}
    {...editing.recipeId === undefined ? {} : { fixedRecipeId: editing.recipeId }}
    settings={snapshot.settings}
    {recipes}
    {device}
    {store}
    {offline}
    {notify}
    {onPull}
    onClose={async () => {
      editing = undefined;
      await load();
    }}
  />
{/if}

{#if cooking !== undefined}
  <CookedDialog
    source={{ kind: 'entry', entryId: cooking }}
    {store}
    {notify}
    {onPull}
    onDone={async () => {
      cooking = undefined;
      await load();
    }}
    onCancel={() => {
      cooking = undefined;
    }}
  />
{/if}

<style>
  .week-balance {
    margin: 0;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .week-nutrition {
    margin: 0;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .week-nutrition-hint {
    font-size: 0.875em;
  }
  .week-balance strong {
    color: var(--danger);
  }
  /* Previous week, this week, next week: one line even at 320 px (U8). */
  .week-nav {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .message {
    font-weight: 600;
  }
  .message:empty {
    display: none;
  }
  .empty {
    color: var(--muted);
  }
  .with-panel.open {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(16rem, 20rem);
    gap: 1rem;
  }
  .drag-open {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
  }
  .cell.drop {
    outline: 2px dashed var(--accent);
  }
  .week {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .corner,
  .meal-head {
    display: none;
  }
  .day {
    padding: var(--space-3) var(--space-4);
  }
  .day.today {
    border-left: 4px solid var(--accent);
  }
  .day h3 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
  }
  /* Special days: one calm all-day line each at the top of the day, sage; holidays muted (T3). */
  .occasions {
    margin: 0 0 0.5rem;
    gap: 0.125rem;
    font-size: 0.875rem;
  }
  .occasions li {
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--sage-text);
    font-weight: 600;
  }
  .occasions li.holiday {
    color: var(--muted);
    font-weight: normal;
  }
  .occasions a,
  .occasions button {
    display: inline;
    width: auto;
    min-height: 0;
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: underline;
    text-decoration-color: var(--border);
  }
  .cell {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0.25rem 0;
    border-top: 1px solid var(--border);
  }
  .meal-name {
    flex: 0 0 6rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  ul {
    flex: 1 1 10rem;
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .time {
    margin-right: 0.35rem;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .entry {
    container: entry / inline-size;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    min-width: 0;
    overflow-wrap: anywhere;
    hyphens: auto;
    padding: var(--space-1) var(--space-2) var(--space-2);
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .actions {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-1);
    margin-top: var(--space-1);
  }
  .actions.single {
    grid-template-columns: 1fr;
  }
  /* Too narrow for three buttons of 2.75rem (grid of the week): the long press gets the whole width below. */
  @container entry (max-width: 9rem) {
    .actions {
      grid-template-columns: 1fr 1fr;
    }
    .actions :global(.cook) {
      grid-column: 1 / -1;
    }
  }
  .actions > :global(:not(.sr-only)) {
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
    min-height: 2.75rem;
    padding: var(--space-1);
    border-radius: var(--radius-s);
    font-size: 0.8125rem;
    line-height: 1.15;
    text-align: center;
  }
  .name {
    font-weight: 600;
  }
  /* A shopping trip: one calm line in sage, the whole line opens the trip (T1). */
  .trip-open {
    justify-content: flex-start;
    width: 100%;
    min-height: 44px;
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--border);
    border-left: 4px solid var(--sage);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text);
    font-weight: 600;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .meta {
    color: var(--muted);
    font-size: 0.85rem;
  }
  /* Own size, not the full width of theme.css (Falle I5). */
  .pick {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    min-height: 44px;
    cursor: pointer;
  }
  .pick input {
    width: 1.5rem;
    min-height: 1.5rem;
    height: 1.5rem;
    margin: 0;
  }
  .add {
    width: 44px;
    min-height: 44px;
    margin-left: auto;
    padding: 0;
    font-size: 1.25rem;
  }
  /* On the phone the entries take the whole width below the meal and „+“. */
  .cell ul {
    order: 1;
    flex-basis: 100%;
  }

  @media (min-width: 48rem) {
    .week {
      display: grid;
      grid-template-columns: 6rem repeat(7, minmax(0, 1fr));
      gap: 0.25rem;
    }
    .day {
      display: contents;
    }
    .corner,
    .meal-head {
      display: block;
    }
    .corner {
      grid-row: 1;
      grid-column: 1;
    }
    .meal-head {
      grid-column: 1;
      align-self: center;
      color: var(--muted);
      font-weight: 600;
    }
    .day-head {
      grid-row: 1;
      min-width: 0;
      padding: 0.5rem 0.25rem;
    }
    .day h3 {
      margin: 0;
      font-size: 0.9rem;
    }
    .occasions {
      margin: 0.25rem 0 0;
      font-size: 0.8125rem;
    }
    .cell {
      min-width: 0;
      flex-direction: column;
      align-items: stretch;
      padding: 0.25rem;
      border: none;
      border-radius: var(--radius);
      background: var(--surface);
    }
    .cell.today {
      outline: 2px solid var(--accent);
    }
    .meal-name {
      display: none;
    }
    /* A width of its own: without it Chrome sizes the rows as if the entries were 0 px wide (T1). */
    ul,
    .cell ul {
      flex: 0 0 auto;
      order: 0;
      width: 100%;
      min-width: 0;
    }
    .actions :global(.label) {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .add {
      margin: 0 auto;
    }
    .col-2 {
      grid-column: 2;
    }
    .col-3 {
      grid-column: 3;
    }
    .col-4 {
      grid-column: 4;
    }
    .col-5 {
      grid-column: 5;
    }
    .col-6 {
      grid-column: 6;
    }
    .col-7 {
      grid-column: 7;
    }
    .col-8 {
      grid-column: 8;
    }
    .row-2 {
      grid-row: 2;
    }
    .row-3 {
      grid-row: 3;
    }
    .row-4 {
      grid-row: 4;
    }
    .row-5 {
      grid-row: 5;
    }
    .row-6 {
      grid-row: 6;
    }
    .row-7 {
      grid-row: 7;
    }
    .row-8 {
      grid-row: 8;
    }
  }
</style>
