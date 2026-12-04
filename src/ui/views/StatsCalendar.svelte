<!-- Tab "Kalender": one square per day of the year, darker with more purchases, as an own SVG; below the days with purchases as a list (ADR-035). -->
<script lang="ts">
  import { dailyCounts, heatmapGrid } from '../../domain/model/stats.ts';
  import type { Purchase } from '../../domain/model/schema.ts';
  import { de, fill } from '../i18n/de.ts';
  import {
    HEAT_CELL,
    HEAT_GAP,
    HEAT_TOP,
    dateText,
    heatSize,
    heatSquares,
    monthMarks,
    weekdayNames,
  } from '../stats-chart.ts';

  let {
    purchases,
    year,
    weekStart,
  }: { purchases: readonly Purchase[]; year: number; weekStart: number } = $props();

  const counts = $derived(
    dailyCounts(purchases, { from: `${String(year)}-01-01`, to: `${String(year)}-12-31` }),
  );
  const grid = $derived(heatmapGrid(counts, year, weekStart));
  const squares = $derived(heatSquares(grid.weeks));
  const size = $derived(heatSize(grid.weeks.length));
  const days = $derived(Object.keys(counts).sort());
  const total = $derived(Object.values(counts).reduce((sum, n) => sum + n, 0));
</script>

<h3>{de.stats.calendar.title}</h3>
{#if days.length === 0}
  <p class="muted">{de.stats.emptyYear}</p>
{:else}
  <div class="scroll">
    <svg
      width={size.width}
      height={size.height}
      role="img"
      aria-label={fill(de.stats.calendar.day, { datum: String(year), n: total })}
      data-testid="stats-calendar"
    >
      {#each monthMarks(grid.weeks) as mark (mark.x)}
        <text class="axis" x={mark.x} y={HEAT_TOP - 6}>{mark.text}</text>
      {/each}
      {#each weekdayNames(weekStart) as name, row (row)}
        {#if row % 2 === 0}
          <text class="axis" x="0" y={HEAT_TOP + row * (HEAT_CELL + HEAT_GAP) + HEAT_CELL - 2}
            >{name}</text
          >
        {/if}
      {/each}
      {#each squares as square (square.date)}
        <rect
          class={`heat-${String(square.level)}`}
          x={square.x}
          y={square.y}
          width={HEAT_CELL}
          height={HEAT_CELL}
          rx="2"
        >
          <title>{square.text}</title>
        </rect>
      {/each}
    </svg>
  </div>
  <h3 class="below">{de.stats.calendar.listTitle}</h3>
  <ul class="list" data-testid="stats-calendar-list">
    {#each days as day (day)}
      <li>
        <span>{dateText(day)}</span>
        <span class="count">{fill(de.stats.count, { n: counts[day] ?? 0 })}</span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .below {
    margin-top: 1rem;
  }
  .scroll {
    overflow-x: auto;
    max-width: 100%;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  svg {
    display: block;
  }
  .axis {
    fill: var(--muted);
    font-size: 11px;
  }
  .heat-0 {
    fill: var(--chart-heat-0);
  }
  .heat-1 {
    fill: var(--chart-heat-1);
  }
  .heat-2 {
    fill: var(--chart-heat-2);
  }
  .heat-3 {
    fill: var(--chart-heat-3);
  }
  .heat-4 {
    fill: var(--chart-heat-4);
  }
  .list {
    max-width: 640px;
    margin: 0;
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
  .count {
    font-variant-numeric: tabular-nums;
  }
  .muted {
    color: var(--muted);
  }
</style>
