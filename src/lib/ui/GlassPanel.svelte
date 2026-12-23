<script lang="ts">
  import type { Snippet } from 'svelte';
  import LiquidGlassRenderer from './LiquidGlassRenderer.svelte';

  interface Props {
    as?: 'div' | 'section';
    label?: string;
    active?: boolean;
    interactive?: boolean;
    stretch?: boolean;
    header?: Snippet;
    children?: Snippet;
  }

  let { as = 'div', label, active = false, interactive = false, stretch = false, header, children }: Props = $props();
</script>

<svelte:element
  this={as}
  class="glass-panel"
  class:is-active={active}
  aria-label={label}
  data-interactive={interactive ? '' : undefined}
>
  <LiquidGlassRenderer variant="card" {stretch} />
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
