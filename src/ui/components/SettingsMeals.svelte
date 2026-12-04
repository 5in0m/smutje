<!-- The meals on the household page: name, "Wird geplant", window, latest time and minutes to cook Mo–So; findings at the field (M1, ADR-008). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import Trash from '../icons/Trash.svelte';
  import { de, fill } from '../i18n/de.ts';
  import { emptyMeal, MAX_MEALS, weekdayShortNames, type MealRow } from '../settings-household.ts';

  let {
    meals,
    disabled,
    canAdd,
    errors,
  }: {
    meals: MealRow[];
    disabled: boolean;
    canAdd: boolean;
    /** Texts by path, e.g. `meals.2.to`. */
    errors: Record<string, string>;
  } = $props();

  const weekdays = weekdayShortNames();
  const errorId = (index: number, field: string): string => `meal-${String(index)}-${field}-error`;
</script>

{#snippet timeField(row: MealRow, index: number, field: 'from' | 'to' | 'latest', label: string)}
  {@const error = errors[`meals.${String(index)}.${field}`]}
  <label>
    {label}
    <input
      type="time"
      bind:value={row[field]}
      name={`meal-${String(index)}-${field}`}
      aria-label={`${row.name}: ${label}`}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={error ? errorId(index, field) : undefined}
      {disabled}
    />
    {#if error}<span class="error" id={errorId(index, field)}>{error}</span>{/if}
  </label>
{/snippet}

<fieldset>
  <legend>{de.settings.meals}</legend>
  <ul>
    {#each meals as row, index (index)}
      <li data-meal={row.id}>
        <div class="name">
          <input
            type="text"
            bind:value={row.name}
            maxlength="40"
            required
            aria-label={fill(de.settings.entry, { list: de.settings.meals, n: index + 1 })}
            {disabled}
          />
          <button
            use:tip={de.tips.settings.removeMeal}
            class="secondary icon-button"
            type="button"
            disabled={disabled || meals.length <= 1}
            onclick={() => meals.splice(index, 1)}
            aria-label={de.settings.remove}><Trash /></button
          >
        </div>
        <label class="choice">
          <input
            type="checkbox"
            bind:checked={row.planned}
            name={`meal-${String(index)}-planned`}
            {disabled}
          />
          {de.settings.mealPlanned}
        </label>
        <div class="times">
          {@render timeField(row, index, 'from', de.settings.mealFrom)}
          {@render timeField(row, index, 'to', de.settings.mealTo)}
          {@render timeField(row, index, 'latest', de.settings.mealLatest)}
        </div>
        <fieldset class="days" aria-describedby={`meal-${String(index)}-cook-hint`}>
          <legend>{de.settings.mealCookMinutes}</legend>
          <div class="grid">
            {#each weekdays as day, d (day)}
              <label>
                {day}
                <input
                  bind:value={row.cookMinutes[d]}
                  name={`meal-${String(index)}-cook-${String(d)}`}
                  inputmode="numeric"
                  autocomplete="off"
                  aria-label={fill(de.settings.mealCookDay, { meal: row.name, day })}
                  {disabled}
                />
              </label>
            {/each}
          </div>
          <p class="help" id={`meal-${String(index)}-cook-hint`}>{de.settings.mealCookHint}</p>
        </fieldset>
      </li>
    {/each}
  </ul>
  {#if canAdd}
    <div class="button-row">
      <button
        use:tip={de.tips.settings.addMeal}
        class="secondary"
        type="button"
        disabled={disabled || meals.length >= MAX_MEALS}
        onclick={() => meals.push(emptyMeal())}
        ><Plus />
        {de.settings.add}
      </button>
    </div>
  {/if}
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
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
    gap: 1rem;
  }
  li {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--border);
  }
  .name {
    display: flex;
    gap: 0.5rem;
  }
  .name input {
    flex: 1;
    min-width: 0;
  }
  .name button {
    flex: none;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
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
  .times {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }
  @media (min-width: 30rem) {
    .times {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  .times input {
    min-width: 0;
  }
  .days {
    padding: 0.5rem 0.75rem;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.25rem;
  }
  .grid input {
    min-width: 0;
    padding-left: 0.25rem;
    padding-right: 0.25rem;
    text-align: center;
  }
  .help {
    margin: 0.5rem 0 0;
    color: var(--muted);
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
