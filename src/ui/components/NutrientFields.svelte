<!-- Fields „Nährwerte je 100 g“: eight values, the BLS value in grey; all or none (M16, ADR-065). -->
<script lang="ts">
  import { NUTRIENT_KEYS, type NutrientsPer100g } from '../../domain/foods/nutrients/index.ts';
  import { de } from '../i18n/de.ts';
  import { formatNutrient } from '../nutrition-format.ts';
  import type { NutrientsForm } from '../nutrients-form.ts';

  let {
    form = $bindable(),
    bls,
    disabled,
    error,
  }: {
    form: NutrientsForm;
    /** The BLS values that count without own ones; `undefined` for a food without. */
    bls: NutrientsPer100g | undefined;
    disabled: boolean;
    error: 'partial' | 'range' | undefined;
  } = $props();
</script>

<fieldset>
  <legend>{de.foods.nutrientsTitle}</legend>
  <div class="grid">
    {#each NUTRIENT_KEYS as key (key)}
      <label>
        {de.foods.nutrientFields[key]}
        <input
          bind:value={form[key]}
          name={`nutrient-${key}`}
          inputmode="decimal"
          autocomplete="off"
          placeholder={bls === undefined
            ? ''
            : formatNutrient(bls[key], key === 'kcal' ? 'kcal' : 'g')}
          {disabled}
          aria-invalid={error === undefined ? undefined : 'true'}
          aria-describedby="nutrients-help"
        />
      </label>
    {/each}
  </div>
  <p class="hint" id="nutrients-help">{de.foods.nutrientsHint}</p>
  {#if error !== undefined}
    <span class="error" role="alert">
      {error === 'partial' ? de.foods.nutrientsPartial : de.foods.nutrientsRange}
    </span>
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
