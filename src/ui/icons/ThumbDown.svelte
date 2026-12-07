<!-- Icon: thumb down for a rating; the thumb up turned by 180 degrees, filled in the current text colour when set, hidden from screen readers (step U28, ADR-050, ADR-068). -->
<script lang="ts">
  let { filled = false }: { filled?: boolean } = $props();
</script>

<svg
  class="icon"
  viewBox="0 0 24 24"
  fill={filled ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width="1.75"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  <g transform="rotate(180 12 12)">
    <path d="M7 10v10H4V10z" />
    <path
      d="M7 10l4-7c1.4 0 2.4 1.2 2.1 2.6L12.5 9h5.9a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.2 20H7"
    />
  </g>
</svg>

<style>
  .icon {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
  }
</style>
