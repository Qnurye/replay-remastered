<script lang="ts">
  import type { Snippet } from 'svelte';
  import { liquidGlass } from './liquid-glass';

  interface Props {
    as?: 'div' | 'section';
    label?: string;
    active?: boolean;
    interactive?: boolean;
    header?: Snippet;
    children?: Snippet;
  }

  let { as = 'div', label, active = false, interactive = false, header, children }: Props = $props();
</script>

<svelte:element
  this={as}
  class="glass-panel"
  class:is-active={active}
  aria-label={label}
  data-interactive={interactive ? '' : undefined}
  use:liquidGlass={{ variant: 'card' }}
>
  {@render header?.()}
  {@render children?.()}
</svelte:element>

<style>
  .glass-panel {
    display: block;
    width: 100%;
    min-width: 0;
    border: 0;
  }
</style>
