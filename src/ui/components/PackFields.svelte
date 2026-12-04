<!-- Pack unit and fill of a product in its editor: „Packung“ (Flasche, Tüte …) and „Inhalt“ (750 ml) with help texts (ADR-012, ADR-048). -->
<script lang="ts">
  import { PACK_UNITS, type UnitCode } from '../../domain/model/units.ts';
  import { de } from '../i18n/de.ts';
  import { unitLabel } from '../pantry-form.ts';
  import { packUnitText, type ProductField, type ProductForm } from '../product-form.ts';

  let {
    form = $bindable(),
    errors,
  }: {
    form: ProductForm;
    errors: Partial<Record<ProductField, string>>;
  } = $props();

  /** The units of a fill; a unit stored before K2 stays choosable. */
  const FILL_UNITS: readonly UnitCode[] = ['g', 'kg', 'ml', 'l', 'stueck'];
  const fillUnits = $derived(
    form.packUnit === '' || FILL_UNITS.includes(form.packUnit)
      ? FILL_UNITS
      : [...FILL_UNITS, form.packUnit],
  );

  const describedBy = (field: ProductField, help: string): string =>
    errors[field] ? `error-${field} ${help}` : help;
</script>

{#snippet fieldError(field: ProductField)}
  {#if errors[field]}<span class="error" id={`error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<div class="field">
  <label for="pack-kind">{de.products.field.packKind}</label>
  <select
    id="pack-kind"
    bind:value={form.packKind}
    name="pack-kind"
    aria-describedby={describedBy('packKind', 'help-pack-kind')}
  >
    {#each PACK_UNITS as unit (unit)}<option value={unit}>{packUnitText(unit, 1)}</option>{/each}
  </select>
  <span class="hint" id="help-pack-kind">{de.products.field.packKindHelp}</span>
  {@render fieldError('packKind')}
</div>

<fieldset>
  <div class="pair">
    <label>
      {de.products.field.packAmount}
      <input
        bind:value={form.packAmount}
        name="pack-amount"
        inputmode="decimal"
        autocomplete="off"
        aria-describedby={describedBy('packAmount', 'help-fill')}
      />
      {@render fieldError('packAmount')}
    </label>
    <label>
      {de.products.field.packUnit}
      <select
        bind:value={form.packUnit}
        name="pack-unit"
        aria-describedby={describedBy('packUnit', 'help-fill')}
      >
        <option value="">–</option>
        {#each fillUnits as unit (unit)}<option value={unit}>{unitLabel(unit)}</option>{/each}
      </select>
      {@render fieldError('packUnit')}
    </label>
  </div>
  <span class="hint" id="help-fill">{de.products.field.fillHelp}</span>
</fieldset>

<style>
  .field,
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.875rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
