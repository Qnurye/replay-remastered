<script lang="ts">
  import { glassLighting } from './liquid-glass';

  let { active = true }: { active?: boolean } = $props();

  function light(node: HTMLElement) {
    if (active) return glassLighting(node, 'artwork');
  }
</script>

<span aria-hidden="true" class="cover-glass" {@attach light}></span>
