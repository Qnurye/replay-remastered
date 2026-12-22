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
    --text-primary: var(--lg-ink);
    --text-secondary: color-mix(in srgb, var(--lg-ink) 94%, var(--lg-base));
    --text-muted: color-mix(in srgb, var(--lg-ink) 88%, var(--lg-base));
    display: block;
    width: 100%;
    min-width: 0;
    border: 0;
  }
</style>
