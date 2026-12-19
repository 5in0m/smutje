<!-- The amount of a shopping line: field, − and + (E17, E23, ADR-075). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { invalidResponse, writeResponse } from '../../domain/contract/recipes.ts';
  import type { ShoppingListEntry } from '../../domain/contract/shopping.ts';
  import type { ShoppingLine } from '../../domain/model/schema.ts';
  import { parseAmountField } from '../../domain/model/shopping-input.ts';
  import { sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import { fieldText, packsHint, planAmountText, stepAmount } from '../shopping-amount.ts';

  let {
    line,
    entry,
    offline,
    onChanged,
    onCancel,
  }: {
    line: ShoppingLine;
    entry: ShoppingListEntry;
    offline: boolean;
    /** After the change on the server; `tx` is `null` when nothing was written. */
    onChanged: (tx: number | null, area: 'shopping') => Promise<void>;
    onCancel: () => void;
  } = $props();

  /** The amount of the line as typed, without packs, so that saving reads it back (E17). */
  let amount = $state(
    untrack(() => (line.amount === undefined ? '' : fieldText(line.amount, line.unit))),
  );
  let busy = $state(false);
  let message = $state('');
  let invalid = $state(false);

  const more = $derived(stepAmount(line, amount, 1));
  const less = $derived(stepAmount(line, amount, -1));
  const hint = $derived(packsHint(line, amount));
  const planText = $derived(planAmountText(line));

  function say(text: string, field = false): void {
    message = text;
    invalid = field;
  }

  async function send(
    body: { amount: number | null; unit: string | null },
    field: boolean,
  ): Promise<void> {
    busy = true;
    const result = await sendJson(
      'POST',
      `/api/shopping/lists/${encodeURIComponent(entry.list.id)}/lines/amount`,
      { version: entry.version, key: line.key, ...body },
      writeResponse,
    );
    busy = false;
    if (!result.ok) {
      const found = invalidResponse.safeParse(result.body);
      const duplicate =
        found.success && found.data.findings.some((f) => f.code === 'duplicate-line');
      if (duplicate) say(de.shopping.duplicateLine, field);
      else say(result.status === 0 ? de.shopping.needOnline : de.shopping.failed);
      return;
    }
    await onChanged(result.value.tx, 'shopping');
  }

  async function saveAmount(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const parsed = parseAmountField(amount);
    if (parsed === undefined) {
      say(de.shopping.amountInvalid, true);
      return;
    }
    await send(parsed, true);
  }

  async function toPlanAmount(): Promise<void> {
    if (line.planAmount === undefined) return;
    await send(
      { amount: line.planAmount.amount ?? null, unit: line.planAmount.unit ?? null },
      false,
    );
  }
</script>

<form onsubmit={saveAmount} novalidate>
  <div class="field">
    {#if more !== undefined}
      <button
        type="button"
        class="secondary step"
        aria-label={de.shopping.amountLess}
        use:tip={de.tips.shopping.amountLess}
        disabled={less === undefined}
        onclick={() => (amount = less ?? amount)}>−</button
      >
    {/if}
    <label>
      {de.shopping.amountLabel}
      <input
        bind:value={amount}
        inputmode="text"
        autocomplete="off"
        aria-invalid={invalid ? 'true' : undefined}
        aria-describedby={invalid ? 'shopping-amount-error' : undefined}
      />
      {#if invalid}<span class="error" id="shopping-amount-error">{message}</span>{/if}
    </label>
    {#if more !== undefined}
      <button
        type="button"
        class="secondary step"
        aria-label={de.shopping.amountMore}
        use:tip={de.tips.shopping.amountMore}
        onclick={() => (amount = more)}>+</button
      >
    {/if}
  </div>
  {#if hint !== ''}<p class="hint" aria-live="polite">{hint}</p>{/if}
  {#if planText !== undefined}
    <p class="hint">{planText}</p>
    <button
      type="button"
      class="secondary"
      use:tip={de.tips.shopping.toPlanAmount}
      disabled={offline || busy}
      onclick={toPlanAmount}>{de.shopping.toPlanAmount}</button
    >
  {/if}
  <div class="row">
    <button use:tip={de.tips.common.save} type="submit" class="primary" disabled={offline || busy}
      ><Check />
      {de.shopping.save}
    </button>
    <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={onCancel}
      ><Close />{de.shopping.cancel}</button
    >
  </div>
  {#if message && !invalid}<p class="message" role="alert">{message}</p>{/if}
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: 100%;
  }
  .field {
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
  }
  label {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
  }
  .step {
    min-width: 2.75rem;
    min-height: 2.75rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .message {
    margin: 0;
    color: var(--danger);
    font-weight: 600;
  }
</style>
