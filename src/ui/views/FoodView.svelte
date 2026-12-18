<!-- Food as a read-only card; editing behind the button (U21) (ADR-022, ADR-051, ADR-053, ADR-017). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { foodGroupOf } from '../../domain/foods/group.ts';
  import {
    MEASURE_COUNT_UNITS,
    type Food,
    type MeasureCountUnit,
  } from '../../domain/model/schema.ts';
  import type { UnitCode } from '../../domain/model/units.ts';
  import { monthsLabel } from '../food-list.ts';
  import { allergensOf } from '../../domain/foods/allergens.ts';
  import { measuresOf } from '../../domain/foods/measures.ts';
  import { nutrientsOf, nutrientsSourceOf } from '../../domain/foods/nutrients/index.ts';
  import { nutritionValues } from '../nutrition-format.ts';
  import { de, fill } from '../i18n/de.ts';
  import Pencil from '../icons/Pencil.svelte';
  import type { LocalStore } from '../local/store.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { unitLabel } from '../pantry-form.ts';
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';

  let { id, store }: { id: string; store: LocalStore } = $props();

  let food = $state<Food | undefined>(undefined);
  let locations = $state<{ id: string; name: string }[]>([]);
  let status = $state<'loading' | 'ready' | 'missing' | 'no-device'>('loading');

  const keepText = $derived.by(() => {
    const keep = food?.keep;
    if (keep === undefined) return '';
    if (keep.min === undefined || keep.unit === undefined) return de.keep.neverEmpty;
    return `${String(keep.min).replace('.', ',')} ${unitLabel(keep.unit)}`;
  });
  /** „Enthält: Gluten, Milch“; nothing for a food without groups (M10). */
  const allergenText = $derived(
    food === undefined
      ? ''
      : allergensOf(food)
          .map((code) => de.allergens[code])
          .join(', '),
  );
  /** Nutrients per 100 g and their source: own values before the BLS (M16). */
  const nutrientRows = $derived.by(() => {
    if (food === undefined || food.household === true) return undefined;
    const values = nutrientsOf(food);
    if (values === undefined) return { line: '', source: de.foods.nutrientsNone };
    return {
      line: fill(de.foods.nutrientsLine, nutritionValues(values)),
      source: nutrientsSourceOf(food) === 'own' ? de.foods.nutrientsOwn : de.foods.nutrientsBls,
    };
  });
  /** The measures that count, a value that is not the food's own marked as „Richtwert“. */
  const measureRows = $derived.by(() => {
    if (food === undefined) return [];
    const counted = measuresOf(food);
    const own = food.measures;
    const line = (label: string, value: number, isOwn: boolean): string => {
      const shown = fill(de.foods.measures.view, { label, value: String(value).replace('.', ',') });
      return isOwn ? shown : `${shown} ${de.foods.measures.default}`;
    };
    const labelOf = (field: 'gPerMl' | MeasureCountUnit): string =>
      de.foods.measures[field].replace(' … g', '');
    const rows: string[] = [];
    if (counted.gPerMl !== undefined) {
      rows.push(line(labelOf('gPerMl'), counted.gPerMl, own?.gPerMl !== undefined));
    }
    for (const unit of MEASURE_COUNT_UNITS) {
      const value = counted.gPerUnit?.[unit];
      if (value !== undefined) {
        rows.push(line(labelOf(unit), value, own?.gPerUnit?.[unit] !== undefined));
      }
    }
    const unitName = (unit: UnitCode): string => unitLabel(unit);
    const mark = (shown: string, isOwn: boolean): string =>
      isOwn ? shown : `${shown} ${de.foods.measures.default}`;
    rows.push(
      mark(
        fill(de.foods.measures.bareView, { unit: unitName(counted.bare ?? 'stueck') }),
        own?.bare !== undefined,
      ),
    );
    if (counted.buy !== undefined) {
      rows.push(
        mark(
          fill(de.foods.measures.buyView, { unit: unitName(counted.buy) }),
          own?.buy !== undefined,
        ),
      );
    }
    if (counted.piece !== undefined) {
      rows.push(
        mark(
          fill(de.foods.measures.pieceView, {
            one: counted.piece.one,
            many: counted.piece.many,
          }),
          own?.piece !== undefined,
        ),
      );
    }
    return rows;
  });
  const locationName = $derived(
    locations.find((location) => location.id === food?.locationId)?.name ?? '',
  );

  /** Counts the reads; a failed read shows the hint instead of „Lädt …“ forever (X5). */
  let loadRun = 0;
  let loadFailed = $state(false);

  async function load(): Promise<void> {
    const run = ++loadRun;
    loadFailed = false;
    try {
      await loadOnce();
    } catch {
      if (run === loadRun) loadFailed = true;
    }
  }

  async function loadOnce(): Promise<void> {
    const snapshot = await readRecipeSnapshot(store);
    if (snapshot === undefined) {
      status = 'no-device';
      return;
    }
    const found = snapshot.foods.find((entry) => entry.id === id);
    if (found === undefined) {
      status = 'missing';
      return;
    }
    locations = snapshot.settings.locations;
    food = found;
    status = 'ready';
  }

  $effect(() => {
    untrack(() => void load());
  });
</script>

{#snippet row(label: string, value: string)}
  {#if value}
    <div class="row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  {/if}
{/snippet}

<section aria-labelledby="food-title" class="page">
  <p class="back"><a href="/lebensmittel">← {de.foods.title}</a></p>
  {#if loadFailed}
    <h2 id="food-title">{de.foods.title}</h2>
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <h2 id="food-title">{de.foods.title}</h2>
    <p>{de.recipes.loading}</p>
  {:else if status === 'no-device'}
    <h2 id="food-title">{de.foods.title}</h2>
    <p class="empty">{de.foods.noDevice}</p>
  {:else if status === 'missing' || food === undefined}
    <h2 id="food-title">{de.foods.title}</h2>
    <p role="alert">{de.foods.notFound}</p>
  {:else}
    <div class="page-head head">
      <h2 id="food-title">{food.name}</h2>
      <a
        use:tip={de.tips.foods.edit}
        class="button secondary"
        href={`/lebensmittel/${encodeURIComponent(id)}/bearbeiten`}><Pencil />{de.foods.edit}</a
      >
    </div>
    <dl>
      {@render row(de.foods.aisle, de.aisles[food.aisle])}
      {@render row(de.foods.diet, de.diets[food.diet])}
      {@render row(de.foods.group, food.household === true ? '' : de.groups[foodGroupOf(food)])}
      {#if allergenText !== ''}
        <div class="row">
          <dd>{fill(de.foods.allergensView, { list: allergenText })}</dd>
        </div>
      {/if}
      {@render row(de.foods.season, monthsLabel(food.season))}
      {@render row(de.keep.neverEmpty, keepText)}
      {@render row(de.keep.location, locationName)}
      {#if measureRows.length > 0}
        <div class="row">
          <dt>{de.foods.measures.title}</dt>
          <dd>
            {#each measureRows as line (line)}<span class="measure">{line}</span>{/each}
          </dd>
        </div>
      {/if}
      {#if nutrientRows !== undefined}
        <div class="row">
          <dd>
            {#if nutrientRows.line !== ''}<span class="measure">{nutrientRows.line}</span>{/if}
            <span class="measure">{nutrientRows.source}</span>
          </dd>
        </div>
      {/if}
      {@render row(de.foods.synonyms, food.synonyms.join(', '))}
      {@render row(de.foods.learned, (food.learned ?? []).join(', '))}
    </dl>
  {/if}
</section>

<style>
  .back {
    margin: 0.5rem 0 0;
  }
  .head {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  dl {
    margin: 1rem 0 0;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .row dt {
    color: var(--muted);
    font-size: 0.875rem;
  }
  .measure {
    display: block;
  }
  .row dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .empty {
    color: var(--muted);
  }
</style>
