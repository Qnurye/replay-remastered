<script lang="ts" generics="T">
  import { untrack, type Snippet } from 'svelte';
  import { createSpringRig } from '../motion/spring-rig';
  import { observeReducedMotion, prefersReducedMotion } from '../motion/reduced-motion';
  import type { Control } from '../interaction-fields';
  import GlassList from './GlassList.svelte';
  import type { GlassListProps } from './glass-list';

  type Props = Omit<GlassListProps<T>, 'header' | 'collapsed' | 'id' | 'disclosureProgress'> & {
    open: boolean;
    toggle: Control;
    ontoggle: () => void;
    summary: Snippet;
    sharedName?: boolean;
  };

  let { open, toggle, ontoggle, summary, sharedName = false, ...list }: Props = $props();

  const id = $props.id();
  const leader = $derived(list.items.find((item, index) => list.active?.(item, index)) ?? list.items[0]);
  let progress = $state(untrack(() => Number(open)));
  let reduced = $state(prefersReducedMotion());
  const rig = createSpringRig({ value: untrack(() => progress) }, ({ value }) => (progress = value));

  $effect(() => observeReducedMotion(value => (reduced = value)));
  $effect(() => {
    if (!sharedName) return;
    if (reduced) rig.set('value', Number(open));
    else rig.to('value', Number(open), { response: 0.24, dampingRatio: 1 });
  });
  $effect(() => () => rig.destroy());
</script>

{#snippet header()}
  <button
    type="button"
    class="toggle"
    data-action={toggle}
    aria-expanded={open}
    aria-controls={id}
    onclick={ontoggle}
  >
    <span class="summary">
      {@render summary()}
      {#if sharedName && leader !== undefined}
        <span class="name-slot" inert={open} style:grid-template-rows={`${1 - progress}fr`}>
          <span class="leader-name" lang={list.lang?.(leader)} style:opacity={progress === 0 ? 1 : 0}>{list.name(leader)}</span>
        </span>
      {/if}
    </span>
    <span class="chevron" class:is-open={open} aria-hidden="true"></span>
  </button>
{/snippet}

<GlassList {...list} {id} {header} collapsed={!open} disclosureProgress={sharedName ? progress : undefined} />

<style>
  .toggle {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 16px;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: var(--summary-inset, 13px) 16px;
    border: 0;
    border-radius: inherit;
    background: none;
    text-align: start;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .toggle:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }

  .summary {
    display: block;
    min-width: 0;
  }

  .name-slot {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .leader-name {
    min-height: 0;
    overflow: clip;
    width: calc(100% + 28px - var(--rank-space) - var(--link-space));
    max-width: 100%;
    font: var(--summary-font);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .chevron {
    justify-self: center;
    width: 7px;
    height: 7px;
    border-right: 1.25px solid var(--text-muted);
    border-bottom: 1.25px solid var(--text-muted);
    transform: translateY(-2px) rotate(45deg);
    transition: transform 200ms var(--ease-editorial);
  }

  .chevron.is-open {
    transform: translateY(2px) rotate(225deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .chevron {
      transition: none;
    }
  }
</style>
