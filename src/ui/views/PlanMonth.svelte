<!-- Month of the plan from the device: weekday heads and 6 × 7 days; from 48rem up to three lines „Uhrzeit Titel“ per day and a tap opens the week, on the phone up to four dots per day and a tap shows the day's list below; shopping trips open their dialog (T1, P13, ADR-017); special days on each of their days, sage, holidays calm; an own one opens its dialog, a birthday leads to the people (T3, ADR-024). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { PlanSnapshot } from '../../domain/contract/plan.ts';
  import type { TripEntry } from '../../domain/contract/trips.ts';
  import type { OccasionEntry } from '../../domain/contract/occasions.ts';
  import type { CalendarItem } from '../../domain/calendar/items.ts';
  import { addMonths, monthGrid, monthOf } from '../../domain/calendar/month.ts';
  import type { Recipe } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { today } from '../clock.ts';
  import PlanHead from '../components/PlanHead.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import ChevronLeft from '../icons/ChevronLeft.svelte';
  import ChevronRight from '../icons/ChevronRight.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { dayLabel } from '../plan-form.ts';
  import { isBirthdayItem, itemClass, itemOnDay, snapshotItems } from '../plan-items.ts';
  import { tip } from '../tip.ts';
  import { track } from '../track.ts';
  import { monthLabel, weekdayHeads } from '../trip-form.ts';
  import OccasionEditor from './OccasionEditor.svelte';
  import TripEditor from './TripEditor.svelte';

  let {
    month,
    reloadKey,
    device,
    store,
    offline,
    notify,
    navigate,
    onPull,
  }: {
    month: string | undefined;
    reloadKey: number;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    navigate: (path: string) => void;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  const LINES = 3;
  const DOTS = 4;
  const WIDE = '(min-width: 48rem)';

  /** `undefined` until read, `null` without a copy on the device. */
  let snapshot = $state<PlanSnapshot | null | undefined>(undefined);
  let recipes = $state<Recipe[]>([]);
  let tripEditing = $state<{ trip?: TripEntry; date: string } | undefined>(undefined);
  let occasionEditing = $state<OccasionEntry | undefined>(undefined);
  const now = today();
  const shown = $derived(month ?? monthOf(now));
  /** The day whose list shows below the grid on the phone. */
  let picked = $state<string | undefined>(undefined);
  const selected = $derived(
    picked !== undefined && monthOf(picked) === shown
      ? picked
      : monthOf(now) === shown
        ? now
        : `${shown}-01`,
  );

  const info = $derived(device.areas.plan);
  const weekStart = $derived(snapshot?.settings.weekStart ?? 1);
  const days = $derived(monthGrid(shown, weekStart));
  const items = $derived(
    snapshot
      ? snapshotItems(snapshot, recipes, {
          from: days[0] ?? now,
          to: days[days.length - 1] ?? now,
        })
      : [],
  );
  const itemsOn = (date: string): CalendarItem[] => items.filter((item) => itemOnDay(item, date));
  const line = (item: CalendarItem): string =>
    item.time === undefined ? item.title : `${item.time} ${item.title}`;
  const tripOf = (id: string): TripEntry | undefined =>
    snapshot?.trips.find((t) => t.trip.id === id);
  const occasionOf = (id: string): OccasionEntry | undefined =>
    snapshot?.occasions.find((o) => o.occasion.id === id);

  /** Counts the reads; only the newest one writes its result (X2). */
  let loadRun = 0;

  async function load(): Promise<void> {
    const run = ++loadRun;
    try {
      const read = (await readPlanSnapshot(store)) ?? null;
      const fromRecipes = await readRecipeSnapshot(store);
      if (run !== loadRun) return;
      snapshot = read;
      recipes = (fromRecipes?.recipes ?? []).map((entry) => entry.recipe);
    } catch {
      if (run === loadRun) snapshot = null;
    }
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });

  /** From 48rem the link opens the week; on the phone the tap shows the day below. */
  function tapDay(event: MouseEvent, date: string): void {
    if (window.matchMedia(WIDE).matches) return;
    event.preventDefault();
    picked = date;
  }

  const monthPath = (m: string): string => `/plan?ansicht=monat&monat=${m}`;
</script>

<section aria-labelledby="plan-title" class="page">
  <div class="page-head">
    <h2 id="plan-title">{de.plan.title}</h2>
    <p class="page-meta">{monthLabel(shown)}</p>
  </div>
  <PlanHead
    view="month"
    weekPath={`/plan?tag=${selected}`}
    monthPath={monthPath(shown)}
    {navigate}
    {offline}
    exportDate={`${shown}-01`}
    {weekStart}
    weekView={snapshot?.settings.weekView ?? 'today'}
    onAddTrip={() => {
      tripEditing = { date: selected >= now ? selected : now };
    }}
  />

  <nav class="month-nav" aria-label={de.plan.title}>
    <a
      class="button icon-button"
      href={monthPath(addMonths(shown, -1))}
      aria-label={de.plan.prevMonth}
      use:tip={de.tips.plan.prevMonth}><ChevronLeft /></a
    >
    <a class="button" href={monthPath(monthOf(now))} use:tip={de.tips.plan.thisMonth}
      >{de.plan.thisWeek}</a
    >
    <a
      class="button icon-button"
      href={monthPath(addMonths(shown, 1))}
      aria-label={de.plan.nextMonth}
      use:tip={de.tips.plan.nextMonth}><ChevronRight /></a
    >
  </nav>

  <div class="sync">
    <SyncButton
      area="plan"
      {device}
      {onPull}
      detail={info === undefined ? '' : fill(de.sync.onDevice, { count: info.count })}
    />
  </div>

  {#if offline}<p class="message" role="status">{de.plan.needOnline}</p>{/if}

  {#if snapshot === undefined}
    <p>{de.recipes.loading}</p>
  {:else if snapshot === null}
    <p class="empty">{de.plan.noDevice}</p>
  {:else}
    <div class="month">
      {#each weekdayHeads(weekStart) as head (head)}
        <div class="weekday" aria-hidden="true">{head}</div>
      {/each}
      {#each days as date (date)}
        {@const dayItems = itemsOn(date)}
        <a
          class="day"
          class:outside={monthOf(date) !== shown}
          class:today={date === now}
          class:picked={date === selected}
          href={`/plan?tag=${date}`}
          data-date={date}
          aria-label={dayItems.length === 0
            ? dayLabel(date)
            : `${dayLabel(date)}: ${dayItems.map(line).join(', ')}`}
          aria-current={date === selected ? 'date' : undefined}
          onclick={(event) => {
            tapDay(event, date);
          }}
        >
          <span class="number">{Number(date.slice(8))}</span>
          <span class="lines" aria-hidden="true">
            {#each dayItems.slice(0, LINES) as item (item.key)}
              <span class={`line ${itemClass(item)}`}>{line(item)}</span>
            {/each}
            {#if dayItems.length > LINES}
              <span class="more">{fill(de.plan.more, { n: dayItems.length - LINES })}</span>
            {/if}
          </span>
          <span class="dots" aria-hidden="true">
            {#each dayItems.slice(0, DOTS) as item (item.key)}
              <span class={`dot ${itemClass(item)}`}></span>
            {/each}
          </span>
        </a>
      {/each}
    </div>

    <section class="chosen card" aria-labelledby="chosen-day">
      <h3 id="chosen-day"><a href={`/plan?tag=${selected}`}>{dayLabel(selected)}</a></h3>
      {#if itemsOn(selected).length === 0}
        <p class="empty">{de.plan.empty}</p>
      {:else}
        <ul>
          {#each itemsOn(selected) as item (item.key)}
            <li class={itemClass(item)}>
              {#if item.kind === 'occasion' && isBirthdayItem(item)}
                <a
                  class="occasion-open"
                  href="/einstellungen/personen"
                  use:tip={de.tips.plan.birthday}>{item.title}</a
                >
              {:else if item.kind === 'occasion' && !item.readOnly}
                <button
                  type="button"
                  class="occasion-open"
                  disabled={offline}
                  use:tip={de.tips.plan.occasion}
                  onclick={() => {
                    occasionEditing = occasionOf(item.id);
                  }}
                  >{#if item.time !== undefined}<span class="time">{item.time}</span
                    >{/if}{item.title}</button
                >
              {:else if item.kind === 'occasion'}
                <span class="occasion-line">{item.title}</span>
              {:else if item.kind === 'trip'}
                <button
                  type="button"
                  class="trip-open"
                  use:tip={de.tips.plan.trip}
                  onclick={() => {
                    const trip = tripOf(item.id);
                    if (trip !== undefined) tripEditing = { trip, date: item.date };
                  }}
                  >{#if item.time !== undefined}<span class="time">{item.time}</span
                    >{/if}{item.title}</button
                >
              {:else}
                {#if item.time !== undefined}<span class="time">{item.time}</span
                  >{/if}{item.title}{#if item.takeAway === true}
                  · {de.plan.takeAwayBadge}{/if}
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</section>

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

<style>
  .month-nav {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .message {
    font-weight: 600;
  }
  .empty {
    margin: 0;
    color: var(--muted);
  }
  .month {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
  }
  .weekday {
    padding: var(--space-1) 0;
    color: var(--muted);
    font-size: 0.8125rem;
    font-weight: 600;
    text-align: center;
  }
  .day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;
    min-height: 3rem;
    padding: 0.25rem 0.125rem;
    border-radius: var(--radius-s);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
  }
  .day.outside {
    color: var(--muted);
    background: transparent;
  }
  .day.today {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .day.picked {
    box-shadow: inset 0 0 0 2px var(--sage);
  }
  .number {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .lines {
    display: none;
  }
  .dots {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 3px;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
  }
  .dot.trip {
    background: var(--sage);
  }
  .dot.occasion {
    background: var(--sage-text);
  }
  .dot.holiday {
    background: var(--muted);
  }
  /* A special day: sage text, holidays calm; own ones and birthdays open on a tap (T3). */
  .occasion-open,
  .occasion-line {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    width: 100%;
    min-height: 44px;
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--border);
    border-left: 4px solid var(--sage-text);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--sage-text);
    font-weight: 600;
    text-align: left;
    text-decoration: none;
  }
  .holiday .occasion-line {
    border-left-color: var(--border);
    color: var(--muted);
  }
  .chosen {
    padding: var(--space-3) var(--space-4);
  }
  .chosen h3 {
    margin: 0 0 var(--space-2);
    font-size: 1rem;
  }
  .chosen ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .chosen li {
    overflow-wrap: anywhere;
  }
  .time {
    margin-right: 0.35rem;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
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
  }

  @media (min-width: 48rem) {
    .month {
      gap: 0.25rem;
    }
    .day {
      align-items: stretch;
      min-height: 6.5rem;
      padding: 0.25rem 0.375rem;
    }
    .day:hover {
      background: var(--surface-2);
    }
    .lines {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      min-width: 0;
      font-size: 0.8125rem;
    }
    .line {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      padding-left: 0.25rem;
      border-left: 3px solid var(--accent);
    }
    .line.trip {
      border-left-color: var(--sage);
    }
    .line.occasion {
      border-left-color: var(--sage-text);
      color: var(--sage-text);
    }
    .line.holiday {
      border-left-color: var(--border);
      color: var(--muted);
    }
    .more {
      color: var(--muted);
    }
    .dots,
    .chosen {
      display: none;
    }
  }
</style>
