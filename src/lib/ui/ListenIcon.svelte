<script lang="ts">
  let { on }: { on: boolean } = $props();
</script>

<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M11 17V4c.6 2.7 2.7 4.2 6 4.6M11 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0" />
  {#if !on}
    <path d="m4 4 16 16" />
  {/if}
</svg>
