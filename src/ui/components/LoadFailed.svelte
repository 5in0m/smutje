<!-- X5: hint "Das ließ sich nicht laden." with "Erneut versuchen" where a page would otherwise stay on "Lädt …" forever, because its copy on the device could not be read. -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import { de } from '../i18n/de.ts';

  let { onRetry }: { onRetry: () => void } = $props();
</script>

<div role="alert" class="load-failed">
  <p>{de.errors.loadFailed}</p>
  <div class="button-row">
    <button type="button" class="button" use:tip={de.tips.errors.retry} onclick={onRetry}
      >{de.errors.retry}</button
    >
  </div>
</div>
