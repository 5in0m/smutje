<!-- The lines of a basket or a stock-in: name or new product (or its code to an existing product, V5), packs, location, best-before, photo, remove; a hint for lines the shopping list ticks off (ADR-026, ADR-028, ADR-038). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Trash from '../icons/Trash.svelte';
  import Plus from '../icons/Plus.svelte';
  import Minus from '../icons/Minus.svelte';
  import Search from '../icons/Search.svelte';
  import type { BasketLine } from '../../domain/model/basket.ts';
  import type { Food, Product, Settings } from '../../domain/model/schema.ts';
  import { today } from '../clock.ts';
  import { de } from '../i18n/de.ts';
  import { productsMatching, toExisting, withNewName } from '../offline/basket-local.ts';
  import { QUICK_DATES, quickDate, showsBestBefore } from '../pantry-form.ts';
  import LinePhoto from './LinePhoto.svelte';
  import FoodAssign from './FoodAssign.svelte';
  import ProductLookup from './ProductLookup.svelte';
  import { canLookup, type LookupPick } from '../product-lookup.ts';
  import { PACK_UNITS, type UnitCode } from '../../domain/model/units.ts';
  import { unitLabel } from '../pantry-form.ts';
  import { packUnitText } from '../product-form.ts';
  import {
    lineFoodId,
    packsButton,
    packsLabel,
    packTextOf,
    withBestBefore,
    withLookup,
    withNewFill,
    withFood,
    withNewPackKind,
    withPacks,
  } from '../stock-in-form.ts';

  let {
    lines,
    locations,
    products,
    foods = [],
    onList,
    onChange,
    onRemove,
    photos = new Map(),
    onPhoto,
    onPhotoRemove,
    lookup,
    fillErrors = {},
    onFillText,
  }: {
    lines: readonly BasketLine[];
    locations: Settings['locations'];
    products: readonly Product[];
    /** Foods of the device: a household article has no „Haltbar bis“ (D2). */
    foods?: readonly Pick<Food, 'id' | 'name' | 'household'>[];
    /** Event ids of lines that tick off a line of the shopping list. */
    onList: ReadonlySet<string>;
    onChange: (eventId: string, update: (line: BasketLine) => BasketLine) => void;
    onRemove: (eventId: string) => void;
    /** Photos waiting on the device, by pending id. */
    photos?: ReadonlyMap<string, string>;
    /** Without it the lines take no photos. */
    onPhoto?: (eventId: string, file: File) => void;
    onPhotoRemove?: (eventId: string) => void;
    /** Open Food Facts for lines with a new product and a code: the household's switch and the connection (V13, ADR-056). */
    lookup?: { enabled: boolean; offline: boolean } | undefined;
    /** Text at the „Inhalt“ field by event id, for a typed amount that does not read (Q3). */
    fillErrors?: Readonly<Record<string, string>>;
    /** Tells the form what is typed in „Inhalt“, so it can check before sending. */
    onFillText?: (eventId: string, text: string) => void;
  } = $props();

  /** The new-product line whose picker „Zu vorhandenem Produkt“ is open, and its search. */
  let picking = $state<string | undefined>(undefined);
  let query = $state('');
  /** What is typed in „Inhalt“ of a new product, by event id (a text like „0,“ must survive typing). */
  let fillTexts = $state<Record<string, string>>({});
  let fillUnits = $state<Record<string, UnitCode>>({});
  const FILL_UNITS: readonly UnitCode[] = ['g', 'kg', 'ml', 'l', 'stueck'];

  const day = today();
</script>

<ul class="rows">
  {#each lines as line (line.eventId)}
    {@const known = products.find((p) => p.id === line.productId)}
    {@const packText = packTextOf(known)}
    {@const dated = showsBestBefore(lineFoodId(line, products), foods)}
    <li>
      {#if line.newProduct !== undefined}
        <p class="name">{de.stockIn.newProduct} · <span class="code">{line.code}</span></p>
        <p class="hint">{de.basket.unknownOnDevice}</p>
        <label>
          {de.stockIn.newProductName}
          <input
            value={line.newProduct.name ?? ''}
            name="new-name"
            autocomplete="off"
            oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
              const value = event.currentTarget.value;
              onChange(line.eventId, (l) => withNewName(l, value));
            }}
          />
        </label>
        <label>
          {de.stockIn.newPackKind}
          <select
            value={line.newProduct.packUnit ?? 'packung'}
            name="new-pack-kind"
            onchange={(event) => {
              const value = event.currentTarget.value;
              const kind = PACK_UNITS.find((unit) => unit === value) ?? 'packung';
              onChange(line.eventId, (l) => withNewPackKind(l, kind));
            }}
          >
            {#each PACK_UNITS as unit (unit)}
              <option value={unit}>{packUnitText(unit, 1)}</option>
            {/each}
          </select>
        </label>
        <div class="pair">
          <label>
            {de.stockIn.newFill}
            <input
              value={fillTexts[line.eventId] ?? ''}
              name="new-fill"
              inputmode="decimal"
              autocomplete="off"
              aria-invalid={fillErrors[line.eventId] === undefined ? undefined : 'true'}
              aria-describedby={fillErrors[line.eventId] === undefined
                ? undefined
                : `fill-error-${line.eventId}`}
              oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
                const value = event.currentTarget.value;
                fillTexts[line.eventId] = value;
                onFillText?.(line.eventId, value);
                onChange(line.eventId, (l) =>
                  withNewFill(l, value, fillUnits[line.eventId] ?? 'g'),
                );
              }}
            />
          </label>
          <label>
            {de.stockIn.newFillUnit}
            <select
              value={fillUnits[line.eventId] ?? 'g'}
              name="new-fill-unit"
              onchange={(event) => {
                const value = event.currentTarget.value;
                const unit = FILL_UNITS.find((u) => u === value) ?? 'g';
                fillUnits[line.eventId] = unit;
                onChange(line.eventId, (l) => withNewFill(l, fillTexts[line.eventId] ?? '', unit));
              }}
            >
              {#each FILL_UNITS as unit (unit)}
                <option value={unit}>{unitLabel(unit)}</option>
              {/each}
            </select>
          </label>
        </div>
        {#if fillErrors[line.eventId] !== undefined}
          <p class="error" id="fill-error-{line.eventId}" role="alert">
            {fillErrors[line.eventId]}
          </p>
        {/if}
        {#if line.foodId !== undefined}
          <p class="food">{foods.find((food) => food.id === line.foodId)?.name ?? line.foodId}</p>
        {/if}
        <FoodAssign
          text={line.newProduct.name ?? line.name}
          foodId={line.foodId ?? null}
          {foods}
          scope="all"
          aiReady={false}
          allowNone={true}
          offline={lookup?.offline ?? false}
          onChoose={(id: string | null) => {
            onChange(line.eventId, (l) => withFood(l, id));
          }}
          onCreated={(food: { id: string; name: string }) => {
            onChange(line.eventId, (l) => withFood(l, food.id));
          }}
          onIgnored={() => {}}
        />
        {#if lookup !== undefined && line.code !== undefined && canLookup( { offline: lookup.offline, enabled: lookup.enabled, codes: 1 } )}
          <ProductLookup
            target={{
              kind: 'draft',
              code: line.code,
              current: {
                name: line.newProduct.name ?? '',
                ...(line.newProduct.pack === undefined ? {} : { pack: line.newProduct.pack }),
                ...(line.foodId === undefined ? {} : { foodId: line.foodId }),
              },
              onPick: (pick: LookupPick) => {
                if (pick.pack !== undefined) {
                  fillTexts[line.eventId] = String(pick.pack.amount).replace('.', ',');
                  onFillText?.(line.eventId, fillTexts[line.eventId] ?? '');
                  const unit = FILL_UNITS.find((u) => u === pick.pack?.unit);
                  if (unit !== undefined) fillUnits[line.eventId] = unit;
                }
                onChange(line.eventId, (l) => withLookup(l, pick));
              },
            }}
            {foods}
            disabled={false}
          />
        {/if}
        {#if picking === line.eventId}
          <label>
            {de.basket.toExisting}
            <input type="search" bind:value={query} name="existing-search" autocomplete="off" />
          </label>
          <ul class="pick">
            {#each productsMatching(products, query) as product (product.id)}
              <li>
                <button
                  use:tip={de.tips.basket.pickProduct}
                  class="secondary"
                  type="button"
                  onclick={() => {
                    picking = undefined;
                    onChange(line.eventId, (l) => toExisting(l, product));
                  }}>{product.name}</button
                >
              </li>
            {/each}
          </ul>
        {:else if products.length > 0}
          <button
            use:tip={de.tips.basket.toExisting}
            class="secondary"
            type="button"
            onclick={() => {
              picking = line.eventId;
              query = '';
            }}><Search />{de.basket.toExisting}</button
          >
        {/if}
      {:else if line.productId === undefined && line.code === undefined}
        <label>
          {de.pantry.field.name}
          <input
            value={line.name === de.photo.take ? '' : line.name}
            placeholder={de.photo.take}
            name="line-name"
            autocomplete="off"
            oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
              const typed = event.currentTarget.value.trim().slice(0, 200);
              onChange(line.eventId, (l) => ({ ...l, name: typed === '' ? de.photo.take : typed }));
            }}
          />
        </label>
      {:else}
        <p class="name">
          {line.name}{#if packText}<span class="pack">{` · ${packText}`}</span>{/if}
          {#if line.addCode === true}<span class="code">{` · + ${line.code ?? ''}`}</span>{/if}
        </p>
      {/if}
      {#if onList.has(line.eventId)}<p class="on-list">{de.basket.onList}</p>{/if}

      <div class="packs">
        <span>{packsLabel(line, known)}</span>
        <button
          use:tip={de.tips.basket.fewer}
          class="secondary icon-button"
          type="button"
          aria-label={packsButton(de.pantry.fewer, line, known)}
          disabled={(line.packs ?? 1) <= 1}
          onclick={() => {
            onChange(line.eventId, (l) => withPacks(l, -1));
          }}><Minus /></button
        >
        <output aria-live="polite">{line.packs ?? 1}</output>
        <button
          use:tip={de.tips.basket.more}
          class="secondary icon-button"
          type="button"
          aria-label={packsButton(de.pantry.more, line, known)}
          onclick={() => {
            onChange(line.eventId, (l) => withPacks(l, 1));
          }}><Plus /></button
        >
      </div>

      <label>
        {de.pantry.field.location}
        <select
          value={line.locationId}
          name="location"
          onchange={(event) => {
            const value = event.currentTarget.value;
            onChange(line.eventId, (l) => ({ ...l, locationId: value }));
          }}
        >
          {#each locations as location (location.id)}
            <option value={location.id}>{location.name}</option>
          {/each}
        </select>
      </label>

      {#if dated}
        <label>
          {de.pantry.field.bestBefore}
          <input
            type="date"
            value={line.bestBefore ?? ''}
            name="best-before"
            onchange={(event) => {
              const value = event.currentTarget.value;
              onChange(line.eventId, (l) => withBestBefore(l, value));
            }}
          />
        </label>
      {/if}
      {#if onPhoto !== undefined}
        <LinePhoto
          base64={line.photoPendingId === undefined ? undefined : photos.get(line.photoPendingId)}
          onPick={(file: File) => {
            onPhoto(line.eventId, file);
          }}
          onRemove={() => onPhotoRemove?.(line.eventId)}
        />
      {/if}

      <div class="quick">
        {#each dated ? QUICK_DATES : [] as quick (quick.label)}
          <button
            use:tip={de.tips.pantry.quickDate}
            class="secondary"
            type="button"
            onclick={() => {
              onChange(line.eventId, (l) => withBestBefore(l, quickDate(day, quick)));
            }}>{quick.label}</button
          >
        {/each}
        <button
          use:tip={de.tips.basket.remove}
          type="button"
          class="danger"
          onclick={() => {
            onRemove(line.eventId);
          }}><Trash />{de.scan.remove}</button
        >
      </div>
    </li>
  {/each}
</ul>

<style>
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  li {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
  }
  .name,
  .food,
  .hint,
  .on-list {
    margin: 0;
  }
  .name {
    font-weight: 600;
  }
  .pack,
  .code,
  .hint {
    font-weight: 400;
    color: var(--muted);
  }
  .on-list {
    font-weight: 600;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .packs {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  .packs button {
    width: 44px;
  }
  .packs output {
    min-width: 2ch;
    text-align: center;
    font-weight: 600;
  }
  .pick {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .pick li {
    padding: 0;
    border: none;
  }
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .quick button {
    width: auto;
  }
</style>
