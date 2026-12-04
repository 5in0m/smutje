<!-- Note at the top of „Plan“: „{n} Änderungen aus dem Kalender warten auf dich.“ with a link to /plan/aenderungen; only with connection, never on the device (T6, P13, ADR-040). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { calendarChangesResponse } from '../../domain/contract/connections.ts';
  import { getJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import { tip } from '../tip.ts';

  let { offline }: { offline: boolean } = $props();
  let count = $state(0);

  $effect(() => {
    if (offline) return;
    untrack(() => {
      void getJson('/api/calendar/changes', calendarChangesResponse).then((result) => {
        count = result.ok ? result.value.changes.length : 0;
      });
    });
  });
</script>

{#if count > 0 && !offline}
  <p class="changes-banner" role="status">
    <a href="/plan/aenderungen" use:tip={de.tips.plan.changes}
      >{fill(de.plan.changesBanner, { n: count })}</a
    >
  </p>
{/if}

<style>
  .changes-banner {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    background: var(--surface-2, var(--surface));
    border: 1px solid var(--accent, var(--primary));
    font-weight: 600;
  }
</style>
