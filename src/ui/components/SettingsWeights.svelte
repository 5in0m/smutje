<!-- Section "Vorschläge" of the household page: the weights of the suggestions as number fields and „Auf Vorgabe zurücksetzen“; only admin changes (M3, ADR-018). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Undo from '../icons/Undo.svelte';
  import type { PlanWeights } from '../../domain/model/schema.ts';
  import { de } from '../i18n/de.ts';
  import { SHOWN_WEIGHTS } from '../settings-household.ts';

  let {
    weights = $bindable(),
    disabled,
    onReset,
  }: { weights: PlanWeights; disabled: boolean; onReset: () => void } = $props();
</script>

<fieldset>
  <legend>{de.settings.weights}</legend>
  <p class="help">{de.settings.weightsHint}</p>
  <div class="grid">
    {#each SHOWN_WEIGHTS as [key, max] (key)}
      <label>
        {de.settings.weight[key]}
        <input
          type="number"
          min="0"
          {max}
          step="1"
          name={`weight-${key}`}
          bind:value={weights[key]}
          {disabled}
        />
      </label>
    {/each}
  </div>
  <button
    use:tip={de.tips.settings.weightsReset}
    type="button"
    class="secondary"
    {disabled}
    onclick={onReset}
    ><Undo />
    {de.settings.weightsReset}
  </button>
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
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: 0.75rem 1rem;
  }
  label {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.25rem;
    font-weight: 600;
  }
  label input {
    font-weight: normal;
  }
  button {
    align-self: flex-start;
  }
</style>
