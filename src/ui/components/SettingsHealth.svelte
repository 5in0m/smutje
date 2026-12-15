<!-- Section "Gesund planen" of the household page: the health rules of the week as a switch and number fields; only admin changes (M8, ADR-051). -->
<script lang="ts">
  import { parseDecimal } from '../../domain/model/decimal.ts';
  import { de } from '../i18n/de.ts';
  import type { HealthForm } from '../settings-household.ts';

  let {
    health = $bindable(),
    disabled,
    errors,
  }: {
    health: HealthForm;
    disabled: boolean;
    /** Texts at the fields, by path (`health.fishMin`). */
    errors: Record<string, string>;
  } = $props();

  const FIELDS = [
    ['meatMax', de.settings.healthMeatMax],
    ['fishMin', de.settings.healthFishMin],
    ['fishMax', de.settings.healthFishMax],
    ['legumesMin', de.settings.healthLegumesMin],
    ['minGrams', de.settings.healthMinGrams],
  ] as const;
  const fishRange = $derived(
    (parseDecimal(health.fishMin) ?? 0) > (parseDecimal(health.fishMax) ?? 0),
  );
</script>

<fieldset>
  <legend>{de.settings.health}</legend>
  <p class="help">{de.settings.healthHint}</p>
  <label class="choice">
    <input type="checkbox" name="health-on" bind:checked={health.on} {disabled} />
    {de.settings.healthOn}
  </label>
  <div class="grid">
    {#each FIELDS as [key, label] (key)}
      {@const error = errors[`health.${key}`]}
      <label>
        {label}
        <input
          type="text"
          inputmode="numeric"
          name={`health-${key}`}
          bind:value={health[key]}
          aria-invalid={error || (key === 'fishMin' && fishRange) ? 'true' : undefined}
          {disabled}
        />
        {#if error}<span class="error" role="alert">{error}</span>{/if}
        {#if key === 'fishMin' && fishRange}
          <span class="error" role="alert">{de.settings.error.fishRange}</span>
        {/if}
      </label>
    {/each}
  </div>
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  legend {
    padding: 0 0.25rem;
    font-weight: 600;
  }
  .help {
    margin: 0;
    color: var(--muted);
  }
  label.choice {
    display: flex;
    flex-direction: row;
    align-items: center;
    min-height: 44px;
    font-weight: 600;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: 0.75rem 1rem;
  }
  .grid label {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.25rem;
    font-weight: 600;
  }
  .grid input {
    font-weight: normal;
  }
  .error {
    color: var(--danger);
    font-weight: normal;
  }
</style>
