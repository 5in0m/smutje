<!-- „Kaufe ich bei“: one tick per store in the editor of a product, food or household article; applies with the editor's „Speichern“ (L4, ADR-076). -->
<script lang="ts">
  import type { Store } from '../../domain/model/schema.ts';
  import { de } from '../i18n/de.ts';

  let {
    stores,
    chosen = $bindable(),
    disabled,
  }: { stores: Store[]; chosen: string[]; disabled: boolean } = $props();

  const sorted = $derived([...stores].sort((a, b) => a.name.localeCompare(b.name, 'de')));

  function toggle(storeId: string, on: boolean): void {
    chosen = on ? [...chosen, storeId] : chosen.filter((other) => other !== storeId);
  }
</script>

<fieldset>
  <legend>{de.buyHere.legend}</legend>
  {#if sorted.length === 0}
    <p class="empty">{de.buyHere.none} <a href="/laeden">{de.buyHere.toStores}</a></p>
  {:else}
    <ul>
      {#each sorted as store (store.id)}
        <li>
          <label class="choice">
            <input
              type="checkbox"
              checked={chosen.includes(store.id)}
              {disabled}
              onchange={(event) => {
                toggle(store.id, event.currentTarget.checked);
              }}
            />
            {store.name}
          </label>
        </li>
      {/each}
    </ul>
  {/if}
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  legend {
    margin-bottom: 0.5rem;
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  label.choice {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    height: 1.25rem;
    margin: 0;
  }
  .empty {
    color: var(--muted);
  }
</style>
