<!-- Page "Auswertung": tabs "Häufigste" (time range), "Kalender", "Produkt × Monat" and "Ausgaben" (year); loads the purchases of the chosen range from the server, needs a connection (ADR-012, ADR-035). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import ChevronRight from '../icons/ChevronRight.svelte';
  import ChevronLeft from '../icons/ChevronLeft.svelte';
  import { purchasesResponse } from '../../domain/contract/stats.ts';
  import type { Purchase } from '../../domain/model/schema.ts';
  import { defaultSettings } from '../../domain/model/settings.ts';
  import {
    RANGE_KINDS,
    rangeOf,
    topItems,
    type Range,
    type RangeKind,
  } from '../../domain/model/stats.ts';
  import { getJson } from '../api/client.ts';
  import { today } from '../clock.ts';
  import { de, fill } from '../i18n/de.ts';
  import { TOP_LIMIT } from '../stats-chart.ts';
  import StatsByMonth from './StatsByMonth.svelte';
  import StatsCalendar from './StatsCalendar.svelte';
  import StatsSpend from './StatsSpend.svelte';
  import StatsTop from './StatsTop.svelte';

  let { offline }: { offline: boolean } = $props();

  const TABS = ['top', 'calendar', 'byMonth', 'spend'] as const;
  type Tab = (typeof TABS)[number];

  const thisYear = Number(today().slice(0, 4));
  let tab = $state<Tab>('top');
  let kind = $state<RangeKind>('30d');
  let year = $state(thisYear);
  /** `undefined` while loading. */
  let purchases = $state<Purchase[] | undefined>(undefined);
  let range = $state<Range>(rangeOf('30d', today()));
  let truncated = $state(false);
  let failed = $state(false);

  /** Wochenbeginn and currency of the household come from the defaults; the evaluation has no route for the settings. */
  const { weekStart, currency } = defaultSettings;

  /** Only the answer of the latest choice counts. */
  let asked = 0;
  async function load(wanted: Range): Promise<void> {
    asked += 1;
    const mine = asked;
    purchases = undefined;
    failed = false;
    const result = await getJson(
      `/api/stats/purchases?from=${wanted.from}&to=${wanted.to}`,
      purchasesResponse,
    );
    if (mine !== asked) return;
    range = wanted;
    if (!result.ok) {
      failed = true;
      purchases = [];
      return;
    }
    truncated = result.value.truncated;
    purchases = result.value.purchases;
  }

  $effect(() => {
    if (offline) return;
    void load(
      tab === 'top'
        ? rangeOf(kind, today())
        : { from: `${String(year)}-01-01`, to: `${String(year)}-12-31` },
    );
  });
</script>

<section aria-labelledby="stats-title" class="page">
  <h2 id="stats-title">{de.stats.title}</h2>

  {#if offline}
    <p class="message" role="status">{de.stats.needOnline}</p>
  {:else}
    <div class="segmented tabs" role="tablist" aria-label={de.stats.tabsLabel}>
      {#each TABS as option (option)}
        <button
          use:tip={de.tips.stats.tab}
          type="button"
          role="tab"
          id={`stats-tab-${option}`}
          aria-selected={tab === option}
          aria-controls="stats-panel"
          onclick={() => (tab = option)}
        >
          {de.stats.tab[option]}
        </button>
      {/each}
    </div>

    {#if tab === 'top'}
      <div class="segmented ranges" role="group" aria-label={de.stats.rangeLabel}>
        {#each RANGE_KINDS as option (option)}
          <button
            use:tip={de.tips.stats.range}
            type="button"
            aria-pressed={kind === option}
            onclick={() => (kind = option)}
          >
            {de.stats.range[option]}
          </button>
        {/each}
      </div>
    {:else}
      <div class="years">
        <button
          use:tip={de.tips.stats.yearPrev}
          class="secondary icon-button"
          type="button"
          aria-label={de.stats.yearPrev}
          onclick={() => (year -= 1)}><ChevronLeft /></button
        >
        <span class="year" aria-live="polite">{fill(de.stats.year, { jahr: year })}</span>
        <button
          use:tip={de.tips.stats.yearNext}
          class="secondary icon-button"
          type="button"
          aria-label={de.stats.yearNext}
          disabled={year >= thisYear}
          onclick={() => (year += 1)}><ChevronRight /></button
        >
      </div>
    {/if}

    <div id="stats-panel" role="tabpanel" aria-labelledby={`stats-tab-${tab}`}>
      {#if purchases === undefined}
        <p class="muted" role="status">{de.recipes.loading}</p>
      {:else if failed}
        <p class="message" role="alert">{de.errors.network}</p>
      {:else}
        {#if tab === 'top'}
          <StatsTop items={topItems(purchases, range, TOP_LIMIT)} />
        {:else if tab === 'calendar'}
          <StatsCalendar {purchases} {year} {weekStart} />
        {:else if tab === 'byMonth'}
          <StatsByMonth {purchases} {year} />
        {:else}
          <StatsSpend {purchases} {year} {weekStart} {currency} />
        {/if}
        {#if truncated}<p class="muted">{de.stats.truncated}</p>{/if}
      {/if}
    </div>
  {/if}
</section>

<style>
  .tabs,
  .ranges {
    margin-bottom: 1rem;
  }
  .years {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  .year {
    min-width: 6rem;
    text-align: center;
    font-weight: 600;
  }
  .muted {
    color: var(--muted);
  }
</style>
