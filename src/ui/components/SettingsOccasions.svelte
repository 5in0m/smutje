<!-- Section „Bundesland“ and „Anlässe“ of the household page: the state for the holidays, per kind name, recipe tags, lead days and words in titles; add and remove (not the kinds Smutje needs); only admin changes (T3, ADR-024). -->
<script lang="ts">
  import Plus from '../icons/Plus.svelte';
  import Trash from '../icons/Trash.svelte';
  import { de, fill } from '../i18n/de.ts';
  import {
    emptyOccasionRow,
    isRequiredType,
    MAX_OCCASION_TYPES,
    regionOptions,
    type OccasionTypeRow,
  } from '../settings-occasions.ts';
  import { tip } from '../tip.ts';

  let {
    region = $bindable(),
    rows = $bindable(),
    disabled,
    canAdd,
    errors,
  }: {
    region: string;
    rows: OccasionTypeRow[];
    disabled: boolean;
    canAdd: boolean;
    /** Texts at the fields, by path (`occasionTypes.2.leadDays`). */
    errors: Record<string, string>;
  } = $props();
</script>

<label>
  {de.settings.region}
  <select name="region" bind:value={region} {disabled}>
    {#each regionOptions() as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
</label>

<fieldset class="occasion-types">
  <legend>{de.settings.occasionTypes}</legend>
  {#each rows as row, index (index)}
    {@const label = fill(de.settings.entry, { list: de.settings.occasionTypes, n: index + 1 })}
    <fieldset class="type" aria-label={row.name === '' ? label : row.name}>
      <label>
        {de.settings.occasionName}
        <input
          bind:value={row.name}
          name={`occasion-name-${String(index)}`}
          maxlength="40"
          {disabled}
        />
      </label>
      <label>
        {de.settings.occasionTags}
        <input bind:value={row.tags} name={`occasion-tags-${String(index)}`} {disabled} />
      </label>
      <div class="pair">
        <label>
          {de.settings.occasionLead}
          <input
            type="text"
            inputmode="numeric"
            name={`occasion-lead-${String(index)}`}
            bind:value={row.leadDays}
            aria-invalid={errors[`occasionTypes.${String(index)}.leadDays`] ? 'true' : undefined}
            {disabled}
          />
          {#if errors[`occasionTypes.${String(index)}.leadDays`]}
            <span class="error" role="alert"
              >{errors[`occasionTypes.${String(index)}.leadDays`]}</span
            >
          {/if}
        </label>
        <label>
          {de.settings.occasionMatch}
          <input bind:value={row.match} name={`occasion-match-${String(index)}`} {disabled} />
        </label>
      </div>
      {#if !isRequiredType(row.id)}
        <div class="button-row">
          <button
            use:tip={de.tips.settings.removeOccasionType}
            type="button"
            class="secondary"
            {disabled}
            onclick={() => {
              rows = rows.filter((_, i) => i !== index);
            }}><Trash />{de.settings.occasionRemove}</button
          >
        </div>
      {/if}
    </fieldset>
  {/each}
  {#if canAdd}
    <div class="button-row">
      <button
        use:tip={de.tips.settings.addOccasionType}
        type="button"
        class="secondary"
        disabled={disabled || rows.length >= MAX_OCCASION_TYPES}
        onclick={() => {
          rows = [...rows, emptyOccasionRow()];
        }}><Plus />{de.settings.occasionAdd}</button
      >
    </div>
  {/if}
</fieldset>

<style>
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }
  fieldset.type {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 0.75rem;
  }
  .button-row > :global(button) {
    width: auto;
  }
  .error {
    color: var(--danger);
    font-weight: normal;
  }
</style>
