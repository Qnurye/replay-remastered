<script lang="ts">
  import type { Snippet } from 'svelte';
  import { measuredHeight } from './measured-height';

  interface Props {
    id?: string;
    open?: boolean;
    progress?: number;
    allowOverflow?: boolean;
    as?: 'div' | 'span';
    children: Snippet;
  }

  let { id, open = true, progress, allowOverflow = false, as = 'div', children }: Props = $props();
  let contentHeight = $state<number>();
  const measure = measuredHeight(value => contentHeight = value);
  const fraction = $derived(progress ?? Number(open));
  const height = $derived(!fraction ? '0px' : contentHeight === undefined ? undefined : `${contentHeight * fraction}px`);
</script>

<svelte:element
  this={as}
  {id}
  class="list-expansion"
  class:is-driven={progress !== undefined}
  inert={!open}
  style:overflow={allowOverflow ? 'visible' : undefined}
  style:opacity={allowOverflow ? Number(fraction > 0) : undefined}
  style:height
>
  <svelte:element this={as} class="content" bind:contentRect={null, measure}>
    {@render children()}
  </svelte:element>
</svelte:element>

<style>
  .list-expansion {
    display: block;
    width: 100%;
    min-width: 0;
    overflow: clip;
    overflow-anchor: none;
  }

  .content {
    display: flow-root;
  }

  @media (prefers-reduced-motion: no-preference) {
    .list-expansion:not(.is-driven) {
      transition: height 360ms cubic-bezier(0.32, 0.08, 0.22, 1);
    }
  }
</style>
