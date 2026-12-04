<!-- Small round label: "good" in green (season, approved), "attention" in the warning colour (to review); step C1. -->
<script lang="ts">
  let { tone, text }: { tone: 'good' | 'attention'; text: string } = $props();
</script>

<span class="badge {tone}">{text}</span>

<style>
  .badge {
    padding: 0 0.5rem;
    border-radius: 999px;
    font-size: 0.85rem;
    font-weight: 600;
  }
  .good {
    background: var(--sage);
    color: var(--on-sage);
  }
  .attention {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
