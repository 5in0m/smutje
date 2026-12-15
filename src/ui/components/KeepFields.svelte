<!-- Fields „Darf nie leer sein“ with minimum, unit and own location, shared by the editors of foods and household articles (P34, step V11, ADR-053). -->
<script lang="ts">
  import type { UnitCode } from '../../domain/model/units.ts';
  import { de } from '../i18n/de.ts';
  import type { KeepFinding, KeepForm } from '../keep-form.ts';
  import { unitLabel } from '../pantry-form.ts';

  let {
    form = $bindable(),
    units,
    locations,
    disabled,
    finding,
  }: {
    form: KeepForm;
    /** The choice for „Einheit“, count units of the products first. */
    units: readonly UnitCode[];
    locations: readonly { id: string; name: string }[];
    disabled: boolean;
    finding: KeepFinding | undefined;
  } = $props();
</script>

<fieldset>
  <label class="check">
    <input type="checkbox" bind:checked={form.neverEmpty} name="keep-never-empty" {disabled} />
    {de.keep.neverEmpty}
  </label>
  {#if form.neverEmpty}
    <div class="pair">
      <label>
        {de.keep.min}
        <input
          bind:value={form.min}
          name="keep-min"
          inputmode="decimal"
          autocomplete="off"
          {disabled}
          aria-invalid={finding === 'badMin' ? 'true' : undefined}
          aria-describedby="keep-help"
        />
      </label>
      <label>
        {de.keep.unit}
        <select
          bind:value={form.unit}
          name="keep-unit"
          {disabled}
          aria-invalid={finding === 'needUnit' ? 'true' : undefined}
        >
          <option value=""></option>
          {#each units as unit (unit)}<option value={unit}>{unitLabel(unit)}</option>{/each}
        </select>
      </label>
    </div>
    <span class="hint" id="keep-help">{de.keep.help}</span>
    {#if finding !== undefined}
      <span class="error" role="alert"
        >{finding === 'badMin' ? de.findings.amount : de.keep.needUnit}</span
      >
    {/if}
  {/if}
  <label>
    {de.keep.location}
    <select bind:value={form.locationId} name="keep-location" {disabled}>
      <option value="">{de.keep.locationAuto}</option>
      {#each locations as location (location.id)}
        <option value={location.id}>{location.name}</option>
      {/each}
    </select>
  </label>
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
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .check {
    flex-direction: row;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
  }
  .check input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0;
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 1rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
