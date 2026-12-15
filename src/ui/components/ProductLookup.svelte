<!-- Button „Bei Open Food Facts nachschlagen“ at a product, or at a line or form with a code and no product yet (V13), and the sheet with the found fields as ticks; only on a tap, only the code goes out (ADR-027, ADR-056, ADR-062). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Search from '../icons/Search.svelte';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import {
    lookupPreviewResponse,
    setPriceResponse,
    type LookupPreview,
  } from '../../domain/contract/products.ts';
  import type { Product } from '../../domain/model/schema.ts';
  import { sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import {
    applyBody,
    lookupChoices,
    lookupError,
    pickedFields,
    type LookupChoice,
    type LookupField,
    type LookupPick,
  } from '../product-lookup.ts';

  /** `product`: a stored product, „Übernehmen“ saves it; `draft`: a code with nothing stored, „Übernehmen“ only hands the fields on. */
  type Target =
    | {
        kind: 'product';
        product: Product;
        version: number;
        onApplied: (tx: number) => void;
        /** Status and body of a failed apply (409, 422 …). */
        onFailed: (status: number, body: unknown) => void;
      }
    | {
        kind: 'draft';
        code: string;
        current: LookupPick & { name: string };
        onPick: (pick: LookupPick) => void;
      };

  let {
    target,
    foods,
    disabled,
  }: {
    target: Target;
    foods: readonly { id: string; name: string }[];
    disabled: boolean;
  } = $props();

  let phase = $state<'idle' | 'working' | 'ready'>('idle');
  // Raw: the preview is only replaced, never changed, and hands on plain data (V16).
  let preview = $state.raw<LookupPreview | undefined>(undefined);
  let choices = $state<LookupChoice[]>([]);
  let message = $state('');
  let busy = $state(false);

  const path = (end: string, product: Product) =>
    `/api/products/${encodeURIComponent(product.id)}/lookup${end}`;

  async function ask(): Promise<void> {
    phase = 'working';
    message = '';
    const t = target;
    const result =
      t.kind === 'product'
        ? await sendJson('POST', path('', t.product), {}, lookupPreviewResponse)
        : await sendJson('POST', '/api/products/lookup', { code: t.code }, lookupPreviewResponse);
    if (!result.ok) {
      phase = 'idle';
      message = lookupError(result.error);
      return;
    }
    preview = result.value;
    choices = lookupChoices(result.value, t.kind === 'product' ? t.product : t.current, foods);
    phase = 'ready';
    // Open Food Facts knows the code but has nothing the product lacks.
    if (choices.length === 0) {
      phase = 'idle';
      message = de.products.lookupNotFound;
    }
  }

  async function apply(): Promise<void> {
    if (preview === undefined) return;
    const ticked = new Set<LookupField>(choices.filter((c) => c.checked).map((c) => c.field));
    const t = target;
    if (t.kind === 'draft') {
      phase = 'idle';
      t.onPick(pickedFields(preview, ticked));
      return;
    }
    const body = applyBody(preview, ticked, t.version);
    if (body === undefined) {
      phase = 'idle';
      return;
    }
    busy = true;
    const result = await sendJson('POST', path('/apply', t.product), body, setPriceResponse);
    busy = false;
    phase = 'idle';
    if (result.ok) {
      if (result.value.tx !== null) t.onApplied(result.value.tx);
    } else {
      t.onFailed(result.status, result.body);
    }
  }
</script>

<section class="lookup" aria-label={de.products.lookup}>
  {#if phase === 'ready'}
    <h3>{de.products.lookup}</h3>
    {#if preview?.brand !== undefined}<p class="brand">{preview.brand}</p>{/if}
    <ul>
      {#each choices as choice (choice.field)}
        <li>
          <label class="choice">
            <input type="checkbox" bind:checked={choice.checked} name={`lookup-${choice.field}`} />
            <span><span class="label">{choice.label}</span> {choice.value}</span>
          </label>
        </li>
      {/each}
    </ul>
    <div class="button-row">
      <button
        use:tip={de.tips.pantry.lookupApply}
        type="button"
        class="primary"
        disabled={busy || disabled}
        onclick={apply}><Check />{de.products.lookupApply}</button
      >
      <button
        use:tip={de.tips.common.cancel}
        class="secondary"
        type="button"
        disabled={busy}
        onclick={() => {
          phase = 'idle';
        }}><Close />{de.editor.cancel}</button
      >
    </div>
    <p class="source">
      {fill(de.products.lookupSource, {
        quelle: de.products.sources[preview?.source ?? 'off'],
      })}, {de.products.lookupLicense}
    </p>
  {:else}
    <button
      use:tip={de.tips.pantry.lookup}
      class="secondary"
      type="button"
      disabled={disabled || phase === 'working'}
      onclick={ask}
      ><Search />
      {phase === 'working' ? de.products.lookupWorking : de.products.lookup}
    </button>
    {#if message !== ''}<p class="message" role="status">{message}</p>{/if}
  {/if}
</section>

<style>
  .lookup {
    margin-top: 1.5rem;
  }
  h3 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
  }
  ul {
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
  }
  label.choice {
    display: flex;
    flex-direction: row;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  .label {
    font-weight: 600;
  }
  .brand,
  .source {
    color: var(--muted);
    margin: 0 0 0.5rem;
  }
  .source {
    font-size: 0.85rem;
    margin-top: 0.75rem;
  }
  .message {
    font-weight: 600;
    margin: 0.5rem 0 0;
  }
</style>
