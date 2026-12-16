<script lang="ts">
  import type { SlidePalette } from '../types';

  interface Props {
    palette: SlidePalette;
    reducedMotion?: boolean;
  }

  let { palette }: Props = $props();
</script>

<div class="ambient-mesh" style={`--mesh-bg: ${palette.bg}; --mesh-accent: ${palette.accent};`} aria-hidden="true"></div>

<style>
  .ambient-mesh {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 0;
    background: var(--mesh-bg);
  }
</style>
