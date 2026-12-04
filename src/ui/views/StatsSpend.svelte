<!-- Tab "Ausgaben": spending per week or month of the year as bars in an own SVG, below the sums as a list; purchases without price are named, not counted (ADR-035). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import type { Purchase } from '../../domain/model/schema.ts';
  import { spendPerPeriod } from '../../domain/model/stats.ts';
  import { de, fill } from '../i18n/de.ts';
  import { BAR_HEIGHT, ROW_HEIGHT, chartHeight, spendBars } from '../stats-chart.ts';

  let {
    purchases,
    year,
    weekStart,
    currency,
  }: { purchases: readonly Purchase[]; year: number; weekStart: number; currency: string } =
    $props();

  let by = $state<'week' | 'month'>('month');

  const periods = $derived(
    spendPerPeriod(
      purchases,
      { from: `${String(year)}-01-01`, to: `${String(year)}-12-31` },
      by,
      weekStart,
    ),
  );
  const bars = $derived(spendBars(periods, by, currency));
  const unknown = $derived(periods.reduce((sum, period) => sum + period.unknown, 0));
  const hasPurchases = $derived(
    purchases.some((purchase) => purchase.date.startsWith(`${String(year)}-`)),
  );
</script>

<h3>{de.stats.spend.title}</h3>
{#if !hasPurchases}
  <p class="muted">{de.stats.emptyYear}</p>
{:else}
  <div class="segmented by" role="group" aria-label={de.stats.spend.periodLabel}>
    {#each ['week', 'month'] as const as option (option)}
      <button
        use:tip={de.tips.stats.spend}
        type="button"
        aria-pressed={by === option}
        onclick={() => (by = option)}
      >
        {de.stats.spend[option]}
      </button>
    {/each}
  </div>
  <div class="chart">
    <svg
      width="100%"
      height={chartHeight(bars.length)}
      role="img"
      aria-label={bars.map((bar) => bar.text).join(' ')}
      data-testid="stats-spend"
    >
      {#each bars as bar (bar.from)}
        <g>
          <title>{bar.text}</title>
          <text class="label" x="0" y={bar.y + ROW_HEIGHT / 2} dominant-baseline="central">
            {bar.label}
          </text>
          <svg x="22%" width="54%" y={bar.y} height={ROW_HEIGHT} overflow="visible">
            <rect
              class="bar"
              x="0"
              y={(ROW_HEIGHT - BAR_HEIGHT) / 2}
              width={`${String(bar.widthPercent)}%`}
              height={BAR_HEIGHT}
              rx="3"
            />
          </svg>
          <text
            class="sum"
            x="100%"
            y={bar.y + ROW_HEIGHT / 2}
            text-anchor="end"
            dominant-baseline="central"
          >
            {bar.sumText}
          </text>
        </g>
      {/each}
    </svg>
  </div>
  <ul class="list" data-testid="stats-spend-list">
    {#each bars as bar (bar.from)}
      <li><span>{bar.label}</span><span class="sum">{bar.sumText}</span></li>
    {/each}
  </ul>
  {#if unknown > 0}<p class="muted">{fill(de.stats.spend.unknown, { n: unknown })}</p>{/if}
{/if}

<style>
  h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .by {
    margin-bottom: 1rem;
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
  .chart .label,
  .chart .sum {
    fill: var(--text);
    font-size: 15px;
  }
  .chart .sum {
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
  .list .sum {
    font-variant-numeric: tabular-nums;
  }
  .muted {
    color: var(--muted);
  }
</style>
