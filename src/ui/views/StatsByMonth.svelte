<!-- Tab "Produkt × Monat": a table of the most bought products of the year against the twelve months, cells tinted like the calendar (ADR-035). -->
<script lang="ts">
  import type { Purchase } from '../../domain/model/schema.ts';
  import { productByMonth } from '../../domain/model/stats.ts';
  import { de } from '../i18n/de.ts';
  import { TOP_LIMIT, monthName, monthTable } from '../stats-chart.ts';

  let { purchases, year }: { purchases: readonly Purchase[]; year: number } = $props();

  const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const table = $derived(monthTable(productByMonth(purchases, year, TOP_LIMIT)));
</script>

<h3>{de.stats.byMonth.title}</h3>
{#if table.length === 0}
  <p class="muted">{de.stats.emptyYear}</p>
{:else}
  <div class="scroll">
    <table data-testid="stats-month-table">
      <thead>
        <tr>
          <th scope="col">{de.stats.byMonth.product}</th>
          {#each MONTHS as month (month)}
            <th scope="col">{monthName(month)}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each table as row (row.key)}
          <tr>
            <th scope="row">{row.name}</th>
            {#each row.cells as cell, index (index)}
              <td class={`heat-${String(cell.level)}`}>{cell.count > 0 ? cell.count : ''}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .scroll {
    overflow-x: auto;
    max-width: 100%;
  }
  table {
    border-collapse: separate;
    border-spacing: 2px;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 0.35rem 0.5rem;
    text-align: center;
    border-radius: 3px;
  }
  thead th {
    font-size: 0.85rem;
    font-weight: 600;
  }
  tbody th {
    min-width: 8rem;
    text-align: left;
    font-weight: 600;
    white-space: nowrap;
  }
  td {
    color: var(--text);
  }
  .heat-0 {
    background: var(--chart-heat-0);
  }
  .heat-1 {
    background: var(--chart-heat-1);
  }
  .heat-2 {
    background: var(--chart-heat-2);
  }
  .heat-3 {
    background: var(--chart-heat-3);
    color: var(--on-primary);
  }
  .heat-4 {
    background: var(--chart-heat-4);
    color: var(--on-primary);
  }
  .muted {
    color: var(--muted);
  }
</style>
