<!-- Page „Sondertermine“ (/plan/sondertermine): birthdays, holidays of the state, own special days and those of the subscribed calendar for the next twelve months from the device, by date; own ones open their dialog, a birthday leads to the people, holidays and subscribed ones are only shown; „Sondertermin hinzufügen“ and „Aus Datei einlesen“ only with connection (T3, T5, P13, ADR-017, ADR-024). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { OccasionEntry } from '../../domain/contract/occasions.ts';
  import type { PlanSnapshot } from '../../domain/contract/plan.ts';
  import type { CalendarItem } from '../../domain/calendar/items.ts';
  import { isFeedItem } from '../../domain/calendar/feed.ts';
  import { ICS_LIMITS } from '../../domain/calendar/ical-read.ts';
  import {
    icsPreviewResponse,
    type IcsPreviewResponse,
  } from '../../domain/contract/connections.ts';
  import { sendJson } from '../api/client.ts';
  import IcsImport from '../components/IcsImport.svelte';
  import { importErrorText } from '../connections.ts';
  import Upload from '../icons/Upload.svelte';
  import { addDays } from '../../domain/model/week.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { today } from '../clock.ts';
  import SyncButton from '../components/SyncButton.svelte';
  import Plus from '../icons/Plus.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { dayLabel } from '../plan-form.ts';
  import { isBirthdayItem, isHolidayItem, itemClass, snapshotItems } from '../plan-items.ts';
  import { tip } from '../tip.ts';
  import { track } from '../track.ts';
  import OccasionEditor from './OccasionEditor.svelte';

  let {
    reloadKey,
    device,
    store,
    offline,
    notify,
    navigate,
    onPull,
  }: {
    reloadKey: number;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    navigate: (path: string) => void;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  /** Days the list looks ahead. */
  const AHEAD = 365;
  const now = today();
  /** `undefined` until read, `null` without a copy on the device. */
  let snapshot = $state<PlanSnapshot | null | undefined>(undefined);
  let editing = $state<{ occasion?: OccasionEntry } | undefined>(undefined);
  const info = $derived(device.areas.plan);

  const items = $derived(
    snapshot
      ? snapshotItems(snapshot, [], { from: now, to: addDays(now, AHEAD) }).filter(
          (item) => item.kind === 'occasion',
        )
      : [],
  );
  const typeName = (item: CalendarItem): string =>
    isHolidayItem(item)
      ? de.occasion.holiday
      : (snapshot?.settings.occasionTypes.find((type) => type.id === item.typeId)?.name ?? '');
  const occasionOf = (id: string): OccasionEntry | undefined =>
    snapshot?.occasions.find((o) => o.occasion.id === id);

  let loadRun = 0;
  /** The read file and its preview while the dialog is open (T5). */
  let importing = $state<{ text: string; preview: IcsPreviewResponse } | undefined>(undefined);
  let importError = $state('');

  async function readFile(file: File): Promise<void> {
    importError = '';
    if (file.size > ICS_LIMITS.maxBytes) {
      importError = de.occasion.importError.tooLarge;
      return;
    }
    const text = await file.text();
    const result = await sendJson(
      'POST',
      '/api/calendar/import/preview',
      { text },
      icsPreviewResponse,
    );
    if (!result.ok) importError = importErrorText(result.error);
    else importing = { text, preview: result.value };
  }

  async function load(): Promise<void> {
    const run = ++loadRun;
    try {
      const read = (await readPlanSnapshot(store)) ?? null;
      if (run === loadRun) snapshot = read;
    } catch {
      if (run === loadRun) snapshot = null;
    }
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });
</script>

<section aria-labelledby="occasions-title" class="page">
  <div class="page-head">
    <h2 id="occasions-title">{de.occasion.list}</h2>
  </div>
  <div class="button-row">
    <button
      type="button"
      class="primary"
      disabled={offline || !snapshot}
      use:tip={de.tips.plan.occasionAdd}
      onclick={() => {
        editing = {};
      }}><Plus />{de.occasion.add}</button
    >
    <label
      class="button secondary file"
      class:disabled={offline || !snapshot}
      use:tip={de.tips.plan.importFile}
      ><Upload />{de.occasion.importFile}
      <input
        type="file"
        name="ics"
        accept=".ics,text/calendar"
        disabled={offline || !snapshot}
        onchange={(event: Event & { currentTarget: HTMLInputElement }) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file !== undefined) void readFile(file);
        }}
      />
    </label>
    <a class="button secondary" href="/plan" use:tip={de.tips.plan.backToPlan}>{de.plan.title}</a>
  </div>
  {#if importError !== ''}<p class="message" role="alert">{importError}</p>{/if}
  <SyncButton
    area="plan"
    {device}
    {onPull}
    detail={info === undefined ? '' : fill(de.sync.onDevice, { count: info.count })}
  />

  {#if offline}<p class="message" role="status">{de.plan.needOnline}</p>{/if}

  {#if snapshot === undefined}
    <p>{de.recipes.loading}</p>
  {:else if snapshot === null}
    <p class="empty">{de.plan.noDevice}</p>
  {:else if items.length === 0}
    <p class="empty">{de.occasion.empty}</p>
  {:else}
    <ul aria-labelledby="occasions-title">
      {#each items as item (item.key)}
        <li class={itemClass(item)} data-key={item.key}>
          {#snippet body()}
            <span class="when"
              >{dayLabel(item.date)}{#if item.endDate !== undefined}
                – {dayLabel(item.endDate)}{/if}{#if item.time !== undefined}, {item.time}{/if}</span
            >
            <span class="title">{item.title}</span>
            <span class="kind">{typeName(item)}</span>
            {#if isFeedItem(item)}<span class="from">{de.occasion.fromFeed}</span>{/if}
          {/snippet}
          {#if isBirthdayItem(item)}
            <a
              class="open"
              href="/einstellungen/personen"
              use:tip={de.tips.plan.birthday}
              onclick={(event) => {
                event.preventDefault();
                navigate('/einstellungen/personen');
              }}>{@render body()}</a
            >
          {:else if item.readOnly}
            <div class="open">{@render body()}</div>
          {:else}
            <button
              type="button"
              class="open"
              disabled={offline}
              use:tip={de.tips.plan.occasion}
              onclick={() => {
                const occasion = occasionOf(item.id);
                if (occasion !== undefined) editing = { occasion };
              }}>{@render body()}</button
            >
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if importing !== undefined && snapshot}
  <IcsImport
    text={importing.text}
    preview={importing.preview}
    types={snapshot.settings.occasionTypes}
    {offline}
    onClose={() => {
      importing = undefined;
    }}
    onDone={async (count: number, tx: number) => {
      importing = undefined;
      await onPull('plan');
      notify(fill(de.occasion.imported, { n: count }), tx, 'plan');
      await load();
    }}
  />
{/if}

{#if editing !== undefined && snapshot}
  <OccasionEditor
    occasion={editing.occasion}
    date={now}
    settings={snapshot.settings}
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

<style>
  .message {
    font-weight: 600;
  }
  .empty {
    color: var(--muted);
  }
  .button-row > :global(button),
  .button-row > a,
  .button-row > label {
    width: auto;
  }
  /* „Aus Datei einlesen“: the file field lies invisibly over the button (like LinePhoto). */
  .file {
    position: relative;
    overflow: hidden;
  }
  .file input {
    position: absolute;
    inset: 0;
    width: 100%;
    min-height: 0;
    opacity: 0;
    cursor: pointer;
  }
  .file.disabled {
    opacity: 0.5;
    pointer-events: none;
  }
  .from {
    grid-column: 1 / -1;
    color: var(--muted);
    font-size: 0.875rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .open {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0 var(--space-2);
    align-items: baseline;
    justify-items: start;
    width: 100%;
    min-height: 44px;
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--border);
    border-left: 4px solid var(--sage);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text);
    font-weight: normal;
    text-align: left;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .holiday .open {
    border-left-color: var(--border);
  }
  .when {
    grid-column: 1 / -1;
    color: var(--muted);
    font-size: 0.875rem;
  }
  .title {
    font-weight: 600;
    color: var(--sage-text);
  }
  .holiday .title {
    color: var(--muted);
  }
  .kind {
    color: var(--muted);
    font-size: 0.875rem;
  }
</style>
