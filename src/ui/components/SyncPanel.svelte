<!-- "Abgleich" on Heute: one button per built area with the count on the device, "Alles abgleichen" right of the heading from two areas on; it sends waiting baskets first (ADR-017, ADR-028, U15). -->
<script lang="ts">
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { pullAll } from '../offline/pull-all.ts';
  import { BUILT_AREAS, type PullResult } from '../offline/sync.ts';
  import Sync from '../icons/Sync.svelte';
  import { tip } from '../tip.ts';
  import SyncButton from './SyncButton.svelte';

  let {
    device,
    onPull,
    onSend,
  }: {
    device: DeviceState;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** Sends what waits on the device first (confirmed baskets); `false` stops. */
    onSend?: () => Promise<boolean>;
  } = $props();

  const anyRunning = $derived(BUILT_AREAS.some((area) => device.pulling[area] === true));

  async function pullAllAreas(): Promise<void> {
    await pullAll(BUILT_AREAS, onPull, onSend);
  }
</script>

<section class="panel" aria-labelledby="sync-title">
  <div class="head">
    <h3 id="sync-title">{de.sync.title}</h3>
    {#if BUILT_AREAS.length >= 2}
      <button
        class="secondary compact"
        type="button"
        onclick={pullAllAreas}
        disabled={anyRunning}
        use:tip={de.tips.sync.pullAll}><Sync />{de.sync.pullAll}</button
      >
    {/if}
  </div>
  <ul>
    {#each BUILT_AREAS as area (area)}
      {@const info = device.areas[area]}
      <li>
        <SyncButton
          {area}
          {device}
          {onPull}
          detail={info === undefined ? '' : fill(de.sync.onDevice, { count: info.count })}
        />
      </li>
    {/each}
  </ul>
</section>

<style>
  .panel {
    margin: 1.5rem 0;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  h3 {
    margin: 0;
    font-size: 1rem;
  }
  /* Slim by its sides and text; 44 px high like every tap target (P22). */
  .compact {
    padding: 0 var(--space-3);
    font-size: 0.9rem;
  }
  ul {
    margin: 0.75rem 0 0;
    padding: 0;
    list-style: none;
  }
  li + li {
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
  }
</style>
