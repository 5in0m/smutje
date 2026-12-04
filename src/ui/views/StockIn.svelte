<!-- Stock-in at home: scan or type codes, adjust packs, location and best-before, then book everything as purchases and pantry items with undo; without network it waits on the device (ADR-012, ADR-026, ADR-028). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import BasketForm from '../components/BasketForm.svelte';
  import { de } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import type { PullResult } from '../offline/sync.ts';

  let {
    notify,
    navigate,
    store,
    device,
    offline,
    onPull,
  }: {
    notify: Notify;
    navigate: (path: string) => void;
    store: LocalStore;
    device: DeviceState;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();
</script>

<BasketForm
  origin="stock-in"
  title={de.stockIn.title}
  empty={de.stockIn.empty}
  bookedText={de.stockIn.booked}
  confirmText={de.stockIn.book}
  {notify}
  {store}
  {device}
  {offline}
  {onPull}
  onDone={() => {
    navigate('/vorrat');
  }}
/>
<a use:tip={de.tips.common.leave} class="button ghost" href="/vorrat"><Close />{de.editor.cancel}</a
>
