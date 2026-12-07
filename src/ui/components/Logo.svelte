<!-- The logo of Smutje with fixed size, so that nothing jumps while it loads; the picture is round with transparent corners (ADR-021, ADR-055); on „Heute“ a festive picture by date (ADR-069). -->
<script lang="ts">
  import { de } from '../i18n/de.ts';

  let {
    size,
    src = '/logo-320.png',
    alt = de.brand.logo,
  }: { size: number; src?: string; alt?: string } = $props();
</script>

<img {src} {alt} width={size} height={size} />

<style>
  img {
    display: block;
    flex: none;
  }
</style>
