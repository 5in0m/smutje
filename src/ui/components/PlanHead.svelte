<!-- Head of „Plan“: the switch „Woche | Monat“ (two buttons with aria-pressed), „Einkauf eintragen“ (T1, P13), „Als Datei“ (T2) the link „Sondertermine“ (T3) and the note on changes from the calendar (T6). -->
<script lang="ts">
  import type { WeekView } from '../../domain/model/schema.ts';
  import Calendar from '../icons/Calendar.svelte';
  import Cart from '../icons/Cart.svelte';
  import CalendarExport from './CalendarExport.svelte';
  import ChangesBanner from './ChangesBanner.svelte';
  import { de } from '../i18n/de.ts';
  import { tip } from '../tip.ts';

  let {
    view,
    weekPath,
    monthPath,
    navigate,
    onAddTrip,
    offline,
    exportDate,
    weekStart,
    weekView,
  }: {
    view: 'week' | 'month';
    /** Where „Woche“ leads: the week of the day shown. */
    weekPath: string;
    /** Where „Monat“ leads: the month of the week shown. */
    monthPath: string;
    navigate: (path: string) => void;
    onAddTrip: () => void;
    offline: boolean;
    /** A day of the week or month shown, for „Diese Woche“ and „Dieser Monat“ of the file. */
    exportDate: string;
    weekStart: number;
    weekView: WeekView;
  } = $props();
</script>

<div class="plan-head">
  <div class="segmented" role="group" aria-label={de.plan.title}>
    <button
      type="button"
      aria-pressed={view === 'week'}
      use:tip={de.tips.plan.viewWeek}
      onclick={() => {
        navigate(weekPath);
      }}>{de.plan.viewWeek}</button
    >
    <button
      type="button"
      aria-pressed={view === 'month'}
      use:tip={de.tips.plan.viewMonth}
      onclick={() => {
        navigate(monthPath);
      }}>{de.plan.viewMonth}</button
    >
  </div>
  <button
    type="button"
    class="secondary"
    disabled={offline}
    use:tip={de.tips.plan.addTrip}
    onclick={onAddTrip}><Cart />{de.plan.addTrip}</button
  >
  <CalendarExport date={exportDate} {weekStart} {weekView} {offline} />
  <a class="button secondary" href="/plan/sondertermine" use:tip={de.tips.plan.occasions}
    ><Calendar />{de.occasion.list}</a
  >
</div>
<ChangesBanner {offline} />

<style>
  .plan-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .plan-head > :global(button) {
    width: auto;
  }
</style>
