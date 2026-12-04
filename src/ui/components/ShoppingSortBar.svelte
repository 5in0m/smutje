<!-- The sorting of the shopping list as a segment of buttons with aria-pressed: aisle, A–Z, recipe; the choice holds per device (P22). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import { de } from '../i18n/de.ts';
  import type { ShoppingSort } from '../local/store.ts';
  import { SHOPPING_SORTS } from '../shopping-view.ts';

  let { sort, onChoose }: { sort: ShoppingSort; onChoose: (sort: ShoppingSort) => void } = $props();
</script>

<div class="segmented" role="group" aria-label={de.shopping.sortLabel}>
  {#each SHOPPING_SORTS as choice (choice)}
    <button
      use:tip={de.tips.shopping.sort}
      type="button"
      aria-pressed={sort === choice}
      onclick={() => {
        onChoose(choice);
      }}
    >
      {de.shopping.sort[choice]}
    </button>
  {/each}
</div>
