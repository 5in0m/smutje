<!-- Camera picture with the barcode reader, and below it a field to type the code; without a camera only the field (ADR-026). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Scan from '../icons/Scan.svelte';
  import { onMount } from 'svelte';
  import { de } from '../i18n/de.ts';
  import { startScanner, type Scanner } from '../scan/scanner.ts';

  let { onScan }: { onScan: (raw: string) => void } = $props();

  let video = $state<HTMLVideoElement | undefined>(undefined);
  let camera = $state<'starting' | 'on' | 'none'>('starting');
  let typed = $state('');

  onMount(() => {
    let scanner: Scanner | undefined;
    let gone = false;
    if (video === undefined) {
      camera = 'none';
      return;
    }
    void startScanner(video, (raw) => {
      onScan(raw);
    }).then((started) => {
      if (started === 'no-camera') {
        camera = 'none';
        return;
      }
      if (gone) started.stop();
      else {
        scanner = started;
        camera = 'on';
      }
    });
    return () => {
      gone = true;
      scanner?.stop();
    };
  });

  function apply(event: SubmitEvent): void {
    event.preventDefault();
    if (typed.trim() === '') return;
    onScan(typed);
    typed = '';
  }
</script>

<div class="scan">
  <video
    bind:this={video}
    class:hidden={camera === 'none'}
    aria-label={de.scan.camera}
    muted
    playsinline
    autoplay
  ></video>
  {#if camera === 'none'}<p class="hint" role="status">{de.scan.noCamera}</p>{/if}
  <form onsubmit={apply} novalidate>
    <label>
      {de.scan.manual}
      <input bind:value={typed} name="code" inputmode="numeric" autocomplete="off" />
    </label>
    <button use:tip={de.tips.pantry.scanApply} class="secondary" type="submit"
      ><Scan />{de.scan.apply}</button
    >
  </form>
</div>

<style>
  .scan {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  video {
    width: 100%;
    max-height: 40vh;
    object-fit: cover;
    border-radius: 0.5rem;
    background: var(--surface);
  }
  .hidden {
    display: none;
  }
  form {
    display: flex;
    align-items: flex-end;
    gap: 0.75rem;
  }
  label {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
  }
  button {
    width: auto;
  }
  .hint {
    color: var(--muted);
  }
</style>
