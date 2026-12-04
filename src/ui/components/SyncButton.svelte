<!-- Button to sync one area: a round button with arrows, beside it the area with news badge and the stand below; error or "abgeglichen" after the tap; a tip on the button (ADR-017, ADR-050, X2). -->
<script lang="ts">
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { de, fill } from '../i18n/de.ts';
  import Sync from '../icons/Sync.svelte';
  import type { DeviceState } from '../offline/device.ts';
  import { formatStand } from '../offline/format-stand.ts';
  import { tip } from '../tip.ts';
  import { pullFailureText } from '../offline/pull-all.ts';
  import type { PullResult } from '../offline/sync.ts';

  let {
    area,
    device,
    onPull,
    detail = '',
  }: {
    area: SyncArea;
    device: DeviceState;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** Shown after the stand, e.g. "7 auf dem Gerät". */
    detail?: string;
  } = $props();

  let error = $state('');
  let done = $state(false);

  const name = $derived(de.sync.areas[area]);
  const info = $derived(device.areas[area]);
  const running = $derived(device.pulling[area] === true);
  const newCount = $derived(device.news?.[area].count ?? 0);
  const badge = $derived.by(() => {
    if (info === undefined) return '';
    if (!device.complete) return de.sync.newsMany;
    return newCount > 0 ? fill(de.sync.news, { count: newCount }) : '';
  });
  const stand = $derived(
    info === undefined
      ? de.sync.never
      : fill(de.sync.stand, {
          when: formatStand(
            info.pulledAt,
            new Date().toISOString(),
            Intl.DateTimeFormat().resolvedOptions().timeZone,
          ),
        }),
  );

  async function pull(): Promise<void> {
    error = '';
    done = false;
    const result = await onPull(area);
    if (result.ok) done = true;
    else error = pullFailureText(result);
  }
</script>

<div class="sync">
  <div class="row">
    <button
      type="button"
      class="round icon-button"
      class:running
      onclick={pull}
      disabled={running}
      aria-label={running ? de.sync.running : fill(de.sync.pullArea, { area: name })}
      use:tip={de.tips.sync.pull}
    >
      <Sync />
    </button>
    <div class="text">
      <p class="name">
        {name}
        {#if badge && !running}<span class="badge">{badge}</span>{/if}
      </p>
      <p class="stand">{detail ? `${stand} · ${detail}` : stand}</p>
    </div>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <p class="done" role="status">{done && !running ? fill(de.sync.done, { area: name }) : ''}</p>
</div>

<style>
  .row {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
  }
  .round {
    flex: none;
    width: 44px;
    height: 44px;
    min-width: 44px;
    padding: 0;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--primary);
  }
  .round :global(.icon) {
    width: 22px;
    height: 22px;
  }
  .round.running :global(.icon) {
    animation: spin 1s linear infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .round.running :global(.icon) {
      animation: none;
    }
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .text {
    min-width: 0;
  }
  .name {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    font-weight: 600;
  }
  .badge {
    display: inline-block;
    padding: 0.15rem 0.6rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.85rem;
    font-weight: 600;
  }
  p {
    margin: 0.35rem 0 0;
  }
  .stand {
    margin-top: 0.1rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  /* Keeps its line even when empty, so the list below does not jump (X7, X9). */
  .done {
    min-height: 1.5em;
    font-weight: 600;
  }
</style>
