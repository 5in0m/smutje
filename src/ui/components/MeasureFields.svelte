<!-- Fields „Umrechnung“: 1 ml and 1 Stück / Zehe / Bund / Scheibe weigh … g, the default in grey; empty means the default (K7, ADR-057). -->
<script lang="ts">
  import { BUY_UNITS, MEASURE_COUNT_UNITS } from '../../domain/model/schema.ts';
  import type { UnitCode } from '../../domain/model/units.ts';
  import { de, fill } from '../i18n/de.ts';
  import { unitLabel } from '../pantry-form.ts';
  import type { MeasuresForm } from '../measures-form.ts';

  const FIELDS = [
    'gPerMl',
    'stueck',
    'zehe',
    'bund',
    'scheibe',
    'zweig',
    'blatt',
    'stange',
  ] as const;

  let {
    form = $bindable(),
    placeholders,
    defaults,
    disabled,
    bad,
  }: {
    form: MeasuresForm;
    /** The defaults that count without an own value. */
    placeholders: MeasuresForm;
    /** The defaults of the two choices (K13). */
    defaults: { bare: UnitCode; buy: UnitCode | undefined };
    disabled: boolean;
    /** The field whose value is out of range. */
    bad: keyof MeasuresForm | undefined;
  } = $props();
</script>

<fieldset>
  <legend>{de.foods.measures.title}</legend>
  <div class="grid">
    {#each FIELDS as field (field)}
      <label>
        {de.foods.measures[field]}
        <input
          bind:value={form[field]}
          name={`measure-${field}`}
          inputmode="decimal"
          autocomplete="off"
          placeholder={placeholders[field]}
          {disabled}
          aria-invalid={bad === field ? 'true' : undefined}
          aria-describedby="measures-help"
        />
      </label>
    {/each}
  </div>
  <div class="grid">
    <label>
      {de.foods.measures.bare}
      <select bind:value={form.bare} name="measure-bare" {disabled}>
        <option value=""
          >{fill(de.foods.measures.preset, { unit: unitLabel(defaults.bare) })}</option
        >
        {#each MEASURE_COUNT_UNITS as unit (unit)}<option value={unit}>{unitLabel(unit)}</option
          >{/each}
      </select>
    </label>
    <label>
      {de.foods.measures.buy}
      <select bind:value={form.buy} name="measure-buy" {disabled}>
        <option value=""
          >{defaults.buy === undefined
            ? de.foods.measures.presetNone
            : fill(de.foods.measures.preset, { unit: unitLabel(defaults.buy) })}</option
        >
        {#each BUY_UNITS as unit (unit)}<option value={unit}>{unitLabel(unit)}</option>{/each}
      </select>
    </label>
    <label>
      {de.foods.measures.pieceOne}
      <input
        bind:value={form.pieceOne}
        name="measure-piece-one"
        maxlength="20"
        autocomplete="off"
        placeholder={placeholders.pieceOne || 'Stück'}
        {disabled}
        aria-invalid={bad === 'pieceOne' ? 'true' : undefined}
      />
    </label>
    <label>
      {de.foods.measures.pieceMany}
      <input
        bind:value={form.pieceMany}
        name="measure-piece-many"
        maxlength="20"
        autocomplete="off"
        placeholder={placeholders.pieceMany || 'Stück'}
        {disabled}
        aria-invalid={bad === 'pieceMany' ? 'true' : undefined}
      />
    </label>
  </div>
  <p class="hint">{de.foods.measures.unitsHint}</p>
  <p class="hint" id="measures-help">{de.foods.measures.hint}</p>
  {#if bad !== undefined}
    <span class="error" role="alert"
      >{bad === 'pieceOne' || bad === 'pieceMany'
        ? de.foods.measures.pieceBad
        : de.foods.measures.bad}</span
    >
  {/if}
</fieldset>

<style>
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin: 0;
    padding: 0.75rem 1rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 1rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
