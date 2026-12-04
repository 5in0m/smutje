<!-- Tab "Häufigste": the most bought products as horizontal bars in an own SVG, below the same numbers as a list (ADR-035). -->
<script lang="ts">
  import type { RankedItem } from '../../domain/model/stats.ts';
  import { de, fill } from '../i18n/de.ts';
  import { BAR_HEIGHT, ROW_HEIGHT, barRows, chartHeight, chartSummary } from '../stats-chart.ts';

  let { items }: { items: RankedItem[] } = $props();

  const rows = $derived(barRows(items));
</script>

<h3>{de.stats.top}</h3>
{#if items.length === 0}
  <p class="muted">{de.stats.empty}</p>
{:else}
  <div class="chart">
    <svg
      width="100%"
      height={chartHeight(rows.length)}
      role="img"
      aria-label={chartSummary(items)}
      data-testid="stats-chart"
    >
      {#each rows as row (row.key)}
        <g>
          <title>{fill(de.stats.summary, { name: row.name, n: row.count })}</title>
          <text class="label" x="0" y={row.y + ROW_HEIGHT / 2} dominant-baseline="central">
            {row.label}
          </text>
          <svg x="42%" width="46%" y={row.y} height={ROW_HEIGHT} overflow="visible">
            <rect
              class="bar"
              x="0"
              y={(ROW_HEIGHT - BAR_HEIGHT) / 2}
              width={`${String(row.widthPercent)}%`}
              height={BAR_HEIGHT}
              rx="3"
            />
          </svg>
          <text
            class="count"
            x="100%"
            y={row.y + ROW_HEIGHT / 2}
            text-anchor="end"
            dominant-baseline="central"
          >
            {row.countText}
          </text>
        </g>
      {/each}
    </svg>
  </div>
  <ol class="list">
    {#each items as item (item.key)}
      <li>
        <span class="name">{item.name}</span>
        <span class="count">{fill(de.stats.count, { n: item.count })}</span>
      </li>
    {/each}
  </ol>
{/if}

<style>
  h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .chart {
    max-width: 640px;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  svg {
    display: block;
    overflow: visible;
  }
  .label,
  .count {
    fill: var(--text);
    font-size: 15px;
  }
  .count {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .bar {
    fill: var(--chart-1);
  }
  .list {
    max-width: 640px;
    margin: 1rem 0 0;
    padding: 0;
    list-style: none;
  }
  .list li {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.4rem 0;
    border-bottom: 1px solid var(--border);
  }
  .list .count {
    fill: initial;
    font-size: inherit;
    font-variant-numeric: tabular-nums;
  }
  .muted {
    color: var(--muted);
  }
</style>
