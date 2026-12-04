<!-- Fields „Umrechnung“: 1 ml and 1 Stück / Zehe / Bund / Scheibe weigh … g, the default in grey; empty means the default (K7, ADR-057). -->
<script lang="ts">
  import { de } from '../i18n/de.ts';
  import type { MeasuresForm } from '../measures-form.ts';

  const FIELDS = ['gPerMl', 'stueck', 'zehe', 'bund', 'scheibe'] as const;

  let {
    form = $bindable(),
    placeholders,
    disabled,
    bad,
  }: {
    form: MeasuresForm;
    /** The defaults that count without an own value. */
    placeholders: MeasuresForm;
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
  <p class="hint" id="measures-help">{de.foods.measures.hint}</p>
  {#if bad !== undefined}
    <span class="error" role="alert">{de.foods.measures.bad}</span>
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
