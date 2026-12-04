<!-- Fieldset „Enthält“: the 21 groups a food belongs to, ticked from the default; stored only when changed (M10, ADR-059). -->
<script lang="ts">
  import { ALLERGEN_CODES, type AllergenCode } from '../../domain/model/schema.ts';
  import { toggleAllergen } from '../allergen-form.ts';
  import { de } from '../i18n/de.ts';

  let {
    ticked = $bindable(),
    disabled,
  }: {
    ticked: AllergenCode[];
    disabled: boolean;
  } = $props();
</script>

<fieldset>
  <legend>{de.foods.allergens}</legend>
  <div class="grid">
    {#each ALLERGEN_CODES as code (code)}
      <label class="choice">
        <input
          type="checkbox"
          name={`allergen-${code}`}
          checked={ticked.includes(code)}
          {disabled}
          onchange={() => (ticked = toggleAllergen(ticked, code))}
        />
        {de.allergens[code]}
      </label>
    {/each}
  </div>
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0.75rem 1rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: 0.5rem;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
</style>
