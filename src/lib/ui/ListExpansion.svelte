<script lang="ts">
  import type { Snippet } from 'svelte';

  let { id, open, children }: { id: string; open: boolean; children: Snippet } = $props();
  let content = $state<DOMRectReadOnly>();
</script>

<div
  {id}
  class="list-expansion"
  inert={!open}
  style:height={open ? content && `${content.height}px` : '0px'}
>
  <div class="content" bind:contentRect={content}>
    {@render children()}
  </div>
</div>

<style>
  .list-expansion {
    min-width: 0;
    overflow: clip;
    transition:
      height 380ms cubic-bezier(0.25, 0.7, 0.25, 1),
      opacity 300ms ease;
  }

  .list-expansion[inert] {
    opacity: 0;
  }

  .content {
    display: flow-root;
    transition: transform 380ms var(--ease-editorial);
  }

  .list-expansion[inert] .content {
    transform: translateY(-8px);
  }

  @media (prefers-reduced-motion: reduce) {
    .list-expansion,
    .content {
      transition: none;
    }
  }
</style>
