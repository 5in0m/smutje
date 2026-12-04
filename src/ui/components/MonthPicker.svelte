<!-- Month buttons of a food: available and season, with the hint for the last available month; used by the food editor and the new food of the import (ADR-022, ADR-031). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import { toggleAvailable, toggleSeason, type Months } from '../../domain/foods/months.ts';
  import { monthsLabel } from '../food-list.ts';
  import { de } from '../i18n/de.ts';

  let {
    months = $bindable(),
    hint = $bindable(''),
    disabled = false,
  }: { months: Months; hint?: string; disabled?: boolean } = $props();

  const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

  function onAvailable(month: number): void {
    const next = toggleAvailable(months, month);
    hint = next === 'last-month' ? de.foods.lastMonth : '';
    if (next !== 'last-month') months = next;
  }

  function onSeason(month: number): void {
    hint = '';
    months = toggleSeason(months, month);
  }
</script>

{#snippet monthRow(kind: 'available' | 'season', legend: string)}
  <fieldset class="months {kind}">
    <legend>{legend}</legend>
    <div class="grid">
      {#each MONTHS as month (month)}
        <button
          use:tip={de.tips.settings.month}
          class="secondary"
          type="button"
          aria-pressed={months[kind].includes(month)}
          {disabled}
          onclick={() => {
            if (kind === 'available') onAvailable(month);
            else onSeason(month);
          }}
        >
          {de.months.short[month - 1]}
        </button>
      {/each}
    </div>
    <p class="summary">{monthsLabel(months[kind])}</p>
  </fieldset>
{/snippet}

{@render monthRow('available', de.foods.available)}
{@render monthRow('season', de.foods.season)}
{#if hint}<p class="error" role="alert">{hint}</p>{/if}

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
  .grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(44px, 1fr));
    gap: 0.35rem;
  }
  .grid button {
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    font-size: 0.85rem;
  }
  .available .grid button[aria-pressed='true'] {
    background: var(--primary);
    border-color: var(--primary);
    color: var(--on-primary);
    font-weight: 600;
  }
  .season .grid button[aria-pressed='true'] {
    background: var(--sage);
    border-color: var(--sage);
    color: var(--on-sage);
    font-weight: 600;
  }
  .summary {
    margin: 0;
    color: var(--muted);
    font-size: 0.95rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  /* Twelve in a row only where each button keeps 44 px: not just beside the menu from 900 px. */
  @media (min-width: 700px) and (max-width: 899px), (min-width: 1000px) {
    .grid {
      grid-template-columns: repeat(12, minmax(44px, 1fr));
    }
  }
</style>
