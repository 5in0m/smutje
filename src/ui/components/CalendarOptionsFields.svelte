<!-- Choice of what a calendar shows: categories, how much detail, the cook alarm, and the privacy note; for the feed key and the .ics file (T2, ADR-023). -->
<script lang="ts">
  import type { CalendarOptions } from '../../domain/calendar/options.ts';
  import { CALENDAR_DETAILS } from '../../domain/calendar/options.ts';
  import { OFFERED_CATEGORIES } from '../calendar-export.ts';
  import { de } from '../i18n/de.ts';

  let {
    options = $bindable(),
    idPrefix,
    withCategories = true,
  }: { options: CalendarOptions; idPrefix: string; withCategories?: boolean } = $props();

  function toggle(category: CalendarOptions['categories'][number], on: boolean): void {
    const chosen = options.categories.filter((entry) => entry !== category);
    if (on) chosen.push(category);
    options = {
      ...options,
      categories: OFFERED_CATEGORIES.filter((entry) => chosen.includes(entry)),
    };
  }
</script>

{#if withCategories}
  <fieldset>
    <legend>{de.calendar.categories}</legend>
    {#each OFFERED_CATEGORIES as category (category)}
      <label class="check">
        <input
          type="checkbox"
          name={`${idPrefix}-category`}
          value={category}
          checked={options.categories.includes(category)}
          onchange={(event) => {
            toggle(category, event.currentTarget.checked);
          }}
        />
        {de.calendar.category[category]}
      </label>
    {/each}
  </fieldset>
{/if}

<fieldset>
  <legend>{de.calendar.details}</legend>
  {#each CALENDAR_DETAILS as details (details)}
    <label class="check">
      <input
        type="radio"
        name={`${idPrefix}-details`}
        value={details}
        checked={options.details === details}
        onchange={() => {
          options = { ...options, details };
        }}
      />
      {de.calendar.detail[details]}
    </label>
  {/each}
</fieldset>

<label class="check">
  <input
    type="checkbox"
    name={`${idPrefix}-alarm`}
    checked={options.cookAlarm}
    aria-describedby={`${idPrefix}-alarm-hint`}
    onchange={(event) => {
      options = { ...options, cookAlarm: event.currentTarget.checked };
    }}
  />
  {de.calendar.cookAlarm}
</label>
<p class="hint" id={`${idPrefix}-alarm-hint`}>{de.calendar.cookAlarmHint}</p>
<p class="hint">{de.calendar.privacy}</p>

<style>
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
  .hint {
    margin: 0;
    color: var(--muted);
  }
</style>
