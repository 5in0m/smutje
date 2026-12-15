<!-- „Als Datei“ in the head of „Plan“: dialog with range (this week, this month, from–to), categories, details and alarm; „Herunterladen“ is a link to the .ics file of the server; only with connection (T2, ADR-023). -->
<script lang="ts">
  import type { WeekView } from '../../domain/model/schema.ts';
  import type { CalendarOptions } from '../../domain/calendar/options.ts';
  import {
    defaultCalendarOptions,
    exportRangeUrl,
    MAX_EXPORT_DAYS,
    rangeDays,
    rangeOf,
  } from '../calendar-export.ts';
  import Close from '../icons/Close.svelte';
  import Download from '../icons/Download.svelte';
  import { de } from '../i18n/de.ts';
  import { tip } from '../tip.ts';
  import CalendarOptionsFields from './CalendarOptionsFields.svelte';

  let {
    date,
    weekStart,
    weekView,
    offline,
  }: {
    /** A day of the week or month shown. */
    date: string;
    weekStart: number;
    weekView: WeekView;
    offline: boolean;
  } = $props();

  type RangeKind = 'week' | 'month' | 'custom';
  const KINDS: readonly RangeKind[] = ['week', 'month', 'custom'];

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let kind = $state<RangeKind>('week');
  let from = $state('');
  let to = $state('');
  let options = $state<CalendarOptions>(defaultCalendarOptions());

  const range = $derived(
    kind === 'custom' ? { from, to } : rangeOf(kind, date, weekStart, weekView),
  );
  const days = $derived(rangeDays(range.from, range.to));
  const tooLong = $derived(days > MAX_EXPORT_DAYS);
  const ready = $derived(
    range.from !== '' && range.to !== '' && days > 0 && !tooLong && options.categories.length > 0,
  );

  function open(): void {
    const week = rangeOf('week', date, weekStart, weekView);
    from = week.from;
    to = week.to;
    dialog?.showModal();
  }
</script>

<button
  type="button"
  class="secondary"
  disabled={offline}
  use:tip={de.tips.plan.export}
  onclick={open}><Download />{de.calendar.export}</button
>

<dialog bind:this={dialog} aria-labelledby="calendar-export-title">
  <form
    method="dialog"
    onsubmit={(event) => {
      event.preventDefault();
    }}
  >
    <h2 id="calendar-export-title">{de.calendar.exportTitle}</h2>
    <fieldset>
      {#each KINDS as option (option)}
        <label class="check">
          <input
            type="radio"
            name="export-range"
            value={option}
            checked={kind === option}
            onchange={() => {
              kind = option;
            }}
          />
          {de.calendar.range[option]}
        </label>
      {/each}
    </fieldset>
    {#if kind === 'custom'}
      <div class="pair">
        <label>{de.calendar.from}<input type="date" name="export-from" bind:value={from} /></label>
        <label>{de.calendar.to}<input type="date" name="export-to" bind:value={to} /></label>
      </div>
      {#if tooLong}<p class="error" role="alert">{de.calendar.error.range}</p>{/if}
    {/if}
    <CalendarOptionsFields bind:options idPrefix="export" />
    <div class="button-row">
      {#if ready}
        <a
          use:tip={de.tips.plan.exportDownload}
          class="button primary"
          href={exportRangeUrl(range.from, range.to, options)}
          download
          onclick={() => dialog?.close()}><Download />{de.calendar.download}</a
        >
      {/if}
      <button
        use:tip={de.tips.common.cancel}
        class="secondary"
        type="button"
        onclick={() => dialog?.close()}><Close />{de.plan.cancel}</button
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
  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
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
  .check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  /* Own size, not the full width of theme.css (Falle I5). */
  .check input {
    width: 1.5rem;
    height: 1.5rem;
    min-height: 1.5rem;
    margin: 0;
    flex: none;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .pair label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .error {
    margin: 0;
    color: var(--danger);
    font-weight: 600;
  }
</style>
