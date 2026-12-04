<!-- Page "Daten": every recipe as one file in the exchange format; the browser downloads it straight from the server (ADR-010, ADR-032). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Download from '../icons/Download.svelte';
  import { de } from '../i18n/de.ts';
</script>

<section aria-labelledby="data-title" class="page">
  <h2 id="data-title">{de.settings.data}</h2>
  <p class="hint" id="export-hint">{de.settings.exportHint}</p>
  <p>
    <a
      use:tip={de.tips.settings.exportRecipes}
      class="button primary"
      href="/api/export/recipes"
      download
      aria-describedby="export-hint"
      ><Download />
      {de.settings.exportRecipes}
    </a>
  </p>
</section>

<style>
  .hint {
    color: var(--muted);
  }
</style>
