<!-- One line of the shopping list: a checkbox with box and tick (the state is not only the strike-through), one accessible name, the menu „⋯“ with 44 px; read-only in the archive (P22, ADR-013, ADR-014). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import { longPress } from '../long-press.ts';
  import type { Snippet } from 'svelte';
  import type { Food, Product } from '../../domain/model/schema.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LineView } from '../offline/shopping-local.ts';
  import { lineAmountText, lineLabel, linePriceText, unavailable } from '../shopping-view.ts';

  let {
    view,
    products,
    foods,
    currency,
    day,
    storeName,
    readonly,
    menuOpen,
    onTap,
    onHold,
    onToggleMenu,
    menu,
  }: {
    view: LineView;
    products: readonly Product[];
    foods: readonly Food[];
    currency: string;
    day: string;
    /** The store the line was planned at elsewhere, if the device knows it. */
    storeName: string | undefined;
    /** In the archive tapping the line does nothing. */
    readonly: boolean;
    menuOpen: boolean;
    onTap: () => void;
    /** Long press or right click: „nicht gekauft“, and back (E13). */
    onHold: () => void;
    onToggleMenu: () => void;
    menu: Snippet;
  } = $props();

  const amount = $derived(lineAmountText(view.line, foods));
  const price = $derived(linePriceText(view.line, products, currency));
  const bought = $derived(view.status === 'bought');
  const done = $derived(bought || view.status === 'discarded');
  /** Planned lines are ticked, conflicts opened, an own unsent tick taken back. */
  const tappable = $derived(
    !readonly &&
      (view.status === 'planned' || view.status === 'conflict' || (bought && view.unsent)),
  );
  const holdable = $derived(
    !readonly && (view.status === 'planned' || view.status === 'not-bought'),
  );
  const metaId = $derived(`line-meta-${encodeURIComponent(view.line.key)}`);
  const hasMeta = $derived(
    storeName !== undefined ||
      view.line.keep === true ||
      view.line.productName !== undefined ||
      view.line.inPantry ||
      unavailable(view.line, foods, day),
  );
</script>

<li class="card" class:done class:bought data-key={view.line.key}>
  <div class="line">
    <button
      use:tip={de.tips.shopping.check}
      use:longPress={{ enabled: holdable, onHold }}
      type="button"
      role="checkbox"
      class="tap"
      aria-checked={bought}
      aria-disabled={tappable ? undefined : 'true'}
      aria-label={lineLabel(view, amount, price)}
      aria-describedby={hasMeta ? metaId : undefined}
      onclick={() => {
        if (tappable) onTap();
      }}
    >
      <span class="box" aria-hidden="true">{bought ? '✓' : ''}</span>
      <span class="body">
        <span class="name" aria-hidden="true">{view.line.name}</span>
        {#if amount}<span class="amount" aria-hidden="true">{amount}</span>{/if}
        {#if price}<span class="price" aria-hidden="true">{price}</span>{/if}
        {#if view.status !== 'planned'}
          <span class={`pill ${view.status}`} aria-hidden="true">
            {de.shopping.status[view.status]}
          </span>
        {/if}
        {#if view.unsent}<span class="pill unsent" aria-hidden="true">{de.shopping.unsent}</span
          >{/if}
        {#if hasMeta}
          <span class="metas" id={metaId}>
            {#if storeName !== undefined}
              <span class="pill store-pill">
                {fill(de.shopping.elsewhereAt, { laden: storeName })}
              </span>
            {/if}
            {#if view.line.keep === true}<span class="meta">{de.shopping.keepLine}</span>{/if}
            {#if view.line.productName}<span class="meta">{view.line.productName}</span>{/if}
            {#if view.line.inPantry}<span class="meta">{de.shopping.pantryOther}</span>{/if}
            {#if unavailable(view.line, foods, day)}
              <span class="meta">{de.shopping.unavailable}</span>
            {/if}
          </span>
        {/if}
      </span>
    </button>
    <button
      use:tip={de.tips.shopping.more}
      type="button"
      class="more"
      aria-label={fill(de.shopping.menu.open, { name: view.line.name })}
      aria-expanded={menuOpen}
      onclick={onToggleMenu}
    >
      ⋯
    </button>
  </div>
  {#if view.line.inPantry && view.line.foodId !== undefined}
    <p class="hint">
      <a href={`/lebensmittel/${encodeURIComponent(view.line.foodId)}`}
        >{de.shopping.measureMissing}</a
      >
    </p>
  {/if}
  {#if menuOpen}{@render menu()}{/if}
</li>

<style>
  li {
    padding: 0 var(--space-2) 0 0;
  }
  .line {
    display: flex;
    align-items: stretch;
  }
  .tap {
    flex: 1;
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    min-height: 3.5rem;
    padding: 0.75rem 1rem;
    border: 0;
    background: transparent;
    text-align: left;
    -webkit-touch-callout: none;
    user-select: none;
  }
  .tap[aria-disabled='true'] {
    cursor: default;
  }
  .box {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    border: 2px solid var(--text);
    border-radius: 0.25rem;
    font-weight: 700;
    line-height: 1;
  }
  .done .box {
    border-color: var(--muted);
  }
  .bought .box {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }
  .body {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
  }
  .more {
    align-self: center;
    min-width: 2.75rem;
    min-height: 2.75rem;
    border: 0;
    background: transparent;
    font-size: 1.4rem;
  }
  .done .name,
  .done .amount,
  .done .price {
    color: var(--muted);
  }
  .done .name {
    text-decoration: line-through;
  }
  .name {
    font-weight: 600;
  }
  .amount,
  .price {
    color: var(--text);
  }
  .metas {
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
  }
  .hint {
    margin: 0;
    padding: 0 0 0.5rem 3.25rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .meta {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .pill {
    padding: 0 0.5rem;
    border-radius: 999px;
    font-size: 0.85rem;
    font-weight: 600;
    background: var(--soon);
    color: var(--on-soon);
  }
  .pill.conflict,
  .pill.unsent {
    background: var(--accent);
    color: var(--on-accent);
  }
  .pill.store-pill {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
  }
</style>
