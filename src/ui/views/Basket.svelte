<!-- The basket in the shop: scan what goes into the cart, also without network; „Korb bestätigen“ books it at once or when the connection is back, and ticks off the shopping list (ADR-017, ADR-028). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Cart from '../icons/Cart.svelte';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import BasketForm from '../components/BasketForm.svelte';
  import { de } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import type { PullResult } from '../offline/sync.ts';

  let {
    notify,
    store,
    device,
    offline,
    onPull,
  }: {
    notify: Notify;
    store: LocalStore;
    device: DeviceState;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  /** A new, empty basket after confirming. */
  let round = $state(0);
</script>

{#key round}
  <BasketForm
    origin="basket"
    title={de.basket.title}
    empty={de.basket.empty}
    bookedText={de.basket.sent}
    confirmText={de.basket.confirm}
    {notify}
    {store}
    {device}
    {offline}
    {onPull}
    onDone={() => {
      round += 1;
    }}
  />
{/key}
<a use:tip={de.tips.shopping.toList} class="button ghost" href="/einkauf"
  ><Cart />{de.shopping.title}</a
>
