<!-- The logo of Smutje with fixed size, so that nothing jumps while it loads; the picture is round with transparent corners (ADR-021, ADR-055). -->
<script lang="ts">
  import { de } from '../i18n/de.ts';

  let { size }: { size: number } = $props();
</script>

<img src="/logo-320.png" alt={de.brand.logo} width={size} height={size} />

<style>
  img {
    display: block;
    flex: none;
  }
</style>
