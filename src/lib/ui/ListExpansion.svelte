<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    id?: string;
    open?: boolean;
    as?: 'div' | 'span';
    children: Snippet;
  }

  let { id, open = true, as = 'div', children }: Props = $props();
  let content = $state<DOMRectReadOnly>();
</script>

<svelte:element
  this={as}
  {id}
  class="list-expansion"
  inert={!open}
  style:height={open ? content && `${content.height}px` : '0px'}
>
  <svelte:element this={as} class="content" bind:contentRect={content}>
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
    .list-expansion {
      transition: height 360ms cubic-bezier(0.32, 0.08, 0.22, 1);
    }
  }
</style>
