<script lang="ts">
  export interface LiquidLensOption {
    value: string;
    label: string;
    dot?: string;
  }

  interface Props {
    options: LiquidLensOption[];
    value: string;
    ariaLabel: string;
    onChange: (value: string) => void;
    compact?: boolean;
  }

  let { options, value, ariaLabel, onChange, compact = false }: Props = $props();

  const activeIndex = $derived(Math.max(0, options.findIndex((item) => item.value === value)));
  const count = $derived(Math.max(1, options.length));
</script>

<div
  class="lens-seg lg-surface lg-control"
  class:is-compact={compact}
  role="group"
  aria-label={ariaLabel}
  data-interactive
  style={`--seg-count: ${count}`}
>
  <span class="seg-thumb" aria-hidden="true" style={`transform: translate3d(${activeIndex * 100}%, 0, 0)`}></span>
  {#each options as option (option.value)}
    <button
      type="button"
      class="lens-opt"
      aria-pressed={option.value === value}
      onclick={() => onChange(option.value)}
    >
      {#if option.dot}
        <span class="lens-dot" style={`background: ${option.dot}`} aria-hidden="true"></span>
      {/if}
      <span>{option.label}</span>
    </button>
  {/each}
</div>

<style>
  .lens-seg {
    position: relative;
    display: inline-grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    padding: 3px;
    border-radius: 999px;
  }

  .seg-thumb {
    position: absolute;
    inset: 3px auto 3px 3px;
    width: calc((100% - 6px) / var(--seg-count, 2));
    border-radius: 999px;
    background: var(--text-primary);
    transition: transform 280ms var(--ease-tactile);
    pointer-events: none;
  }

  .lens-opt {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 14px;
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    white-space: nowrap;
  }

  .lens-opt[aria-pressed='true'] {
    color: var(--bg);
    font-weight: 500;
  }

  .is-compact .lens-opt {
    min-height: 32px;
    padding: 0 11px;
    font-size: 12px;
  }

  .lens-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }
</style>
