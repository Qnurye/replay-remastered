<script lang="ts">
  import type { Snippet } from 'svelte';
  import { springValue } from '../motion/spring-value.svelte';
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
  const size = springValue(0, 'px');
  let initialized = false;
  $effect.pre(() => {
    if (contentHeight === undefined || progress !== undefined) return;
    const target = open ? contentHeight : 0;
    if (initialized) size.to(target);
    else size.set(target);
    initialized = true;
  });
  const height = $derived(contentHeight === undefined
    ? (open ? undefined : '0px')
    : (progress === undefined ? size.current : contentHeight * progress) + 'px');
</script>

<svelte:element
  this={as}
  {id}
  class="list-expansion"
  inert={!open}
  style:overflow={allowOverflow ? 'visible' : undefined}
  style:opacity={allowOverflow ? Number((progress ?? size.current) > 0) : undefined}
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
</style>
