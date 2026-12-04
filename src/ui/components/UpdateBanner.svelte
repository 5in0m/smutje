<!-- Note at the top when a new version of Smutje waits; it takes over only after "Jetzt laden" (ADR-017). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Sync from '../icons/Sync.svelte';
  import { de } from '../i18n/de.ts';

  let { onUpdate }: { onUpdate: () => void } = $props();
</script>

<div class="banner" role="status">
  <span>{de.offline.updateReady}</span>
  <button use:tip={de.tips.common.updateNow} class="secondary" type="button" onclick={onUpdate}
    ><Sync />{de.offline.updateNow}</button
  >
</div>

<style>
  .banner {
    position: sticky;
    top: 0;
    z-index: 30;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.5rem 1rem;
    padding: calc(env(safe-area-inset-top) + 0.5rem) 1rem 0.5rem;
    background: var(--primary);
    color: var(--on-primary);
    font-weight: 600;
  }
  button {
    background: var(--on-primary);
    border-color: var(--on-primary);
    color: var(--primary);
    font-weight: 600;
  }
  button:focus-visible {
    outline-color: var(--on-primary);
  }
  :global(html[data-mode='zentrale']) .banner {
    margin-left: var(--nav-width);
  }
</style>
