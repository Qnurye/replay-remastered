<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import { playFilterLabel } from '../history-summary';
  import type { TierBEnrichment } from '../types';
  import LiquidLensSegmented from '../ui/LiquidLensSegmented.svelte';
  import GlassLens from '../ui/GlassLens.svelte';

  interface Props {
    history?: TierBEnrichment;
    options: number[];
    minimum: number;
    count: number;
    onChange: (minimum: number) => void;
    onOpen: () => void;
  }

  let { history, options, minimum, count, onChange, onOpen }: Props = $props();
  const unit = $derived(history ? playFilterLabel(history, i18n.locale) : i18n.t('analysis.all'));
  const choices = $derived(options.map(value => ({
    value: String(value), label: value === 1 ? i18n.t('analysis.all') : `${value}+`,
  })));
  const total = $derived(i18n.t('slide05.songsCount', { count: i18n.number(count) }));
</script>

<div class="filter" data-interactive>
  {#if choices.length > 1}
    <div class="choices">
      <LiquidLensSegmented
        compact fill
        options={choices}
        value={String(minimum)}
        ariaLabel={unit}
        onChange={(value) => {
          if (Number(value) === minimum) return 'reselect';
          onChange(Number(value));
          return 'switch';
        }}
      />
    </div>
  {/if}
  <button
    type="button" data-action="analysis-tracks" aria-haspopup="dialog"
    aria-label={history ? `${unit} ${minimum === 1 ? i18n.t('analysis.all') : '≥ ' + minimum}, ${total}` : total} onclick={onOpen}
  >
    <GlassLens backdrop="floating" />
    <span>
      <span class="unit">{unit}</span>
      <span aria-live="polite" class="tabular">{total}</span>
    </span>
    <svg aria-hidden="true" width="6" height="10" viewBox="0 0 6 10" fill="none">
      <path d="m1 1 4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>
</div>

<style>
  .filter {
    display: flex;
    width: 100%;
    max-width: 372px;
    gap: 8px;
    align-items: center;
    pointer-events: auto;
    font-family: var(--font-ui);
  }

  .choices {
    min-width: 0;
    flex: 1;
  }

  button {
    position: relative;
    isolation: isolate;
    background: none;
    display: inline-flex;
    align-items: center;
    flex: none;
    gap: 5px;
    border-radius: 999px;
    border: 0;
    height: var(--help-size);
    padding: 0 11px;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.1;
    color: var(--text-primary);
    cursor: pointer;
    white-space: nowrap;
  }

  .unit {
    display: block;
    max-width: min(26vw, 125px);
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-secondary);
    font-size: 10px;
    font-weight: 500;
    margin-bottom: 2px;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  @media (max-width: 375px) {
    .filter { gap: 5px; }
    button { font-size: 11px; padding: 0 8px; gap: 3px; }
  }
</style>
