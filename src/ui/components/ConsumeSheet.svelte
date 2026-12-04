<!-- „Verbraucht“ / „Weggeworfen“ at one pantry item: all, a quarter, half or three quarters left, or an amount left; one tap sends it, then „Rückgängig“; only with connection (ARCHITECTURE.md §8, ADR-011). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { onMount } from 'svelte';
  import { consumeResponse } from '../../domain/contract/consume.ts';
  import type { PantryItem, Product } from '../../domain/model/schema.ts';
  import type { UnitCode } from '../../domain/model/units.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { sendJson } from '../api/client.ts';
  import {
    consumeOffer,
    packOffer,
    consumeProblem,
    leftChoice,
    unitChoices,
    type ConsumeChoiceBody,
  } from '../consume-form.ts';
  import { de } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { unitLabel } from '../pantry-form.ts';

  let {
    item,
    product,
    version,
    waste,
    notify,
    onPull,
    onClose,
  }: {
    item: PantryItem;
    /** The product of the item, for „1 Flasche“ and the open pack (K4). */
    product?: Product | undefined;
    version: number;
    /** `true` for „Weggeworfen“: the server also notes what went. */
    waste: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    onClose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let busy = $state(false);
  let message = $state('');
  let leftText = $state('');
  let leftUnit = $state<UnitCode | undefined>(undefined);
  const offer = $derived(consumeOffer(item));
  const packs = $derived(packOffer(item, product));
  const units = $derived(unitChoices(item.unit));
  const title = $derived(waste ? de.consume.wasted : de.consume.used);

  onMount(() => {
    leftUnit = item.unit;
    dialog?.showModal();
  });

  async function send(choice: ConsumeChoiceBody): Promise<void> {
    busy = true;
    message = '';
    const path = `/api/pantry/${encodeURIComponent(item.id)}/consume`;
    const result = await sendJson('POST', path, { version, choice, waste }, consumeResponse);
    busy = false;
    if (!result.ok) {
      if (result.status === 409 || result.status === 404) await onPull('pantry');
      message = result.status === 422 ? consumeProblem(result.body) : de.errors.network;
      return;
    }
    notify(waste ? de.consume.doneWasted : de.consume.doneUsed, result.value.tx, 'pantry');
    await onPull('pantry');
    dialog?.close();
    onClose();
  }

  async function sendLeft(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const choice = leftUnit === undefined ? undefined : leftChoice(leftText, leftUnit);
    if (choice === undefined) {
      message = de.consume.invalid;
      return;
    }
    await send(choice);
  }

  function close(): void {
    dialog?.close();
    onClose();
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="consume-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  <h2 id="consume-title">{title}: {item.name}</h2>
  <div class="choices">
    {#if packs !== undefined}
      <button
        use:tip={de.tips.pantry.consumePack}
        type="button"
        class="primary"
        disabled={busy}
        onclick={() => void send({ kind: 'packs', n: 1 })}>{packs.label}</button
      >
    {/if}
    <button
      use:tip={de.tips.pantry.consumeAll}
      type="button"
      class={packs === undefined ? 'primary' : 'secondary'}
      disabled={busy}
      onclick={() => void send({ kind: 'all' })}>{de.consume.all}</button
    >
  </div>
  {#if packs?.fillOpen === true && offer.fractions}
    <p class="open-pack">{de.consume.openPack}</p>
  {/if}
  <div class="choices">
    {#if offer.fractions}
      <button
        use:tip={de.tips.pantry.consumeQuarter}
        class="secondary"
        type="button"
        disabled={busy}
        onclick={() => void send({ kind: 'fraction', left: 0.25 })}>{de.consume.quarter}</button
      >
      <button
        use:tip={de.tips.pantry.consumeHalf}
        class="secondary"
        type="button"
        disabled={busy}
        onclick={() => void send({ kind: 'fraction', left: 0.5 })}>{de.consume.half}</button
      >
      <button
        use:tip={de.tips.pantry.consumeThreeQuarters}
        class="secondary"
        type="button"
        disabled={busy}
        onclick={() => void send({ kind: 'fraction', left: 0.75 })}
        >{de.consume.threeQuarters}</button
      >
    {/if}
  </div>
  {#if offer.amount && leftUnit !== undefined}
    <form onsubmit={sendLeft} novalidate>
      <label>
        {de.consume.leftAmount}
        <span class="amount">
          <input bind:value={leftText} name="left-amount" inputmode="decimal" autocomplete="off" />
          <select bind:value={leftUnit} name="left-unit" aria-label={de.consume.unit}>
            {#each units as unit (unit)}
              <option value={unit}>{unitLabel(unit)}</option>
            {/each}
          </select>
        </span>
      </label>
      <button use:tip={de.tips.pantry.consumeApply} class="secondary" type="submit" disabled={busy}
        ><Check />{de.consume.apply}</button
      >
    </form>
  {/if}
  {#if message}<p class="message" role="status">{message}</p>{/if}
  <div class="button-row">
    <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={close}
      ><Close />{de.consume.cancel}</button
    >
  </div>
</dialog>

<style>
  dialog {
    width: min(28rem, calc(100vw - 2rem));
  }
  h2 {
    margin-top: 0;
    font-size: 1.1rem;
  }
  .choices,
  .open-pack {
    margin: 0.75rem 0 0.25rem;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 1rem 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .amount {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .amount input {
    width: 8rem;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
</style>
