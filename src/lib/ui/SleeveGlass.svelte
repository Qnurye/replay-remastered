<script lang="ts">
  import LiquidGlassRenderer from './LiquidGlassRenderer.svelte';
  import { glassLighting } from './liquid-glass';

  let { active = true }: { active?: boolean } = $props();

  let rim = $state.raw<Uint8Array>();

  function light(node: HTMLElement) {
    if (active) return glassLighting(node, 'artwork', value => rim = value);
  }
</script>

<span aria-hidden="true" class="cover-glass" {@attach light}>
  {#if active}
    <LiquidGlassRenderer {rim} bezel={3} />
  {/if}
</span>
