<script lang="ts" generics="T">
  import type { Snippet } from 'svelte';
  import type { Control } from '../interaction-fields';
  import GlassList from './GlassList.svelte';
  import type { GlassListProps } from './glass-list';

  type Props = Omit<GlassListProps<T>, 'header' | 'collapsed' | 'id'> & {
    open: boolean;
    toggle: Control;
    ontoggle: () => void;
    summary: Snippet;
  };

  let { open, toggle, ontoggle, summary, ...list }: Props = $props();

  const id = $props.id();
</script>

{#snippet header()}
  <button
    type="button"
    class="toggle"
    data-action={toggle}
    aria-expanded={open}
    aria-controls={open ? id : undefined}
    onclick={ontoggle}
  >
    <span class="summary">{@render summary()}</span>
    <span class="chevron" class:is-open={open} aria-hidden="true"></span>
  </button>
{/snippet}

<GlassList {...list} {id} {header} collapsed={!open} />

<style>
  .toggle {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 16px;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 13px 16px;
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
