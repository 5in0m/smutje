<!-- Pantry item of a product in packs: „Flaschen“ with −/+ and, with a fill, „Angebrochen, Rest in ml“ (ADR-048). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import Minus from '../icons/Minus.svelte';
  import type { PackUnit } from '../../domain/model/units.ts';
  import { de, fill } from '../i18n/de.ts';
  import { unitLabel } from '../pantry-form.ts';
  import { stepPacks, type PackState } from '../pantry-packs.ts';
  import { packUnitText } from '../product-form.ts';

  let {
    packState = $bindable(),
    packUnit,
    amountError,
    openError,
  }: {
    packState: PackState;
    packUnit: PackUnit;
    /** A finding of the server on the amount, e.g. 0 packs. */
    amountError: string | undefined;
    openError: string | undefined;
  } = $props();

  const one = $derived(packUnitText(packUnit, 1));

  /** Whole numbers ≥ 0 only; anything else keeps the last count. */
  function typed(text: string): void {
    const value = Number(text.trim());
    if (Number.isInteger(value) && value >= 0) packState = { ...packState, packs: value };
  }
</script>

<div class="packs">
  <label for="pantry-packs"
    >{fill(de.pantry.field.packs, { einheit: packUnitText(packUnit, 2) })}</label
  >
  <div class="stepper">
    <button
      use:tip={de.tips.pantry.fewerPacks}
      class="secondary icon-button"
      type="button"
      aria-label={fill(de.pantry.fewer, { einheit: one })}
      disabled={packState.packs <= 0}
      onclick={() => {
        packState = stepPacks(packState, -1);
      }}><Minus /></button
    >
    <input
      id="pantry-packs"
      name="packs"
      value={String(packState.packs)}
      inputmode="numeric"
      autocomplete="off"
      aria-describedby={amountError ? 'error-amount' : undefined}
      oninput={(event) => {
        typed(event.currentTarget.value);
      }}
    />
    <button
      use:tip={de.tips.pantry.morePacks}
      class="secondary icon-button"
      type="button"
      aria-label={fill(de.pantry.more, { einheit: one })}
      onclick={() => {
        packState = stepPacks(packState, 1);
      }}><Plus /></button
    >
  </div>
  {#if amountError}<span class="error" id="error-amount">{amountError}</span>{/if}
</div>

{#if packState.mode.kind === 'fill'}
  <label>
    {fill(de.pantry.field.open, { einheit: unitLabel(packState.mode.unit) })}
    <input
      bind:value={packState.open}
      name="open"
      inputmode="decimal"
      autocomplete="off"
      aria-invalid={openError ? 'true' : undefined}
      aria-describedby={openError ? 'error-open' : undefined}
    />
    {#if openError}<span class="error" id="error-open">{openError}</span>{/if}
  </label>
{/if}

<style>
  .packs,
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  .stepper button {
    width: 44px;
    flex: none;
  }
  .stepper input {
    width: 5rem;
    text-align: center;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
