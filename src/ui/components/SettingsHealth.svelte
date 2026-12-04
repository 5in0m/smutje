<!-- Section "Gesund planen" of the household page: the health rules of the week as a switch and number fields; only admin changes (M8, ADR-051). -->
<script lang="ts">
  import type { HealthSettings } from '../../domain/model/schema.ts';
  import { de } from '../i18n/de.ts';

  let { health = $bindable(), disabled }: { health: HealthSettings; disabled: boolean } = $props();

  const FIELDS = [
    ['meatMax', de.settings.healthMeatMax, 14],
    ['fishMin', de.settings.healthFishMin, 14],
    ['fishMax', de.settings.healthFishMax, 14],
    ['legumesMin', de.settings.healthLegumesMin, 14],
    ['minGrams', de.settings.healthMinGrams, 200],
  ] as const;
  const fishRange = $derived(health.fishMin > health.fishMax);
</script>

<fieldset>
  <legend>{de.settings.health}</legend>
  <p class="help">{de.settings.healthHint}</p>
  <label class="choice">
    <input type="checkbox" name="health-on" bind:checked={health.on} {disabled} />
    {de.settings.healthOn}
  </label>
  <div class="grid">
    {#each FIELDS as [key, label, max] (key)}
      <label>
        {label}
        <input
          type="number"
          min="0"
          {max}
          step="1"
          name={`health-${key}`}
          bind:value={health[key]}
          aria-invalid={key === 'fishMin' && fishRange ? 'true' : undefined}
          {disabled}
        />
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
