<script lang="ts">
  import { historyNote, historyStats } from '../history-summary';
  import { i18n } from '../i18n/store.svelte';
  import type { TierBEnrichment } from '../types';
  import GlassLens from '../ui/GlassLens.svelte';
  import ReadingText from '../ui/ReadingText.svelte';
  import RollingNumber from '../ui/RollingNumber.svelte';

  interface Props {
    existing: TierBEnrichment;
    isParsing: boolean;
    catalogAvailable: boolean;
    loadingCatalog: boolean;
    catalogProgress: string;
    onFillCatalog: (byName: boolean) => void;
    onConnectAppleMusic: () => void;
  }

  let {
    existing, isParsing, catalogAvailable, loadingCatalog, catalogProgress, onFillCatalog, onConnectAppleMusic,
  }: Props = $props();

  const chart = $derived(existing.chart);
  const stats = $derived(historyStats(existing, i18n.locale));
  const note = $derived(historyNote(existing, i18n.locale));
</script>

<section class="existing" aria-label={existing.sourceFileName}>
  <p class="existing-file">{existing.sourceFileName}</p>
  <p class="date-range">{existing.firstPlayDate} – {existing.lastPlayDate}</p>
  <dl class="stats">
    {#each stats as stat (stat.label)}
      <div class="stat">
        <dt>{stat.label}</dt>
        <dd><RollingNumber value={stat.value} /></dd>
      </div>
    {/each}
  </dl>
  {#if note}
    <p class="history-note"><ReadingText text={note} /></p>
  {/if}
  {#if chart}
    <div class="chart-summary">
      <p class="coverage"><RollingNumber value={i18n.t('tierB.coverage', {
        covers: i18n.number(chart.covers), details: i18n.number(chart.details), total: i18n.number(chart.total),
      })} /></p>
      {#if chart.equivalents}
        <p><RollingNumber value={i18n.t('tierB.equivalents', { n: i18n.number(chart.equivalents) })} /></p>
      {/if}
      {#if chart.searched}
        <p><RollingNumber value={i18n.t('tierB.searched', { n: i18n.number(chart.searched) })} /></p>
      {/if}
      {#if loadingCatalog}
        <p class="tabular" role="status">{i18n.t('tierB.loadingCatalog')} <RollingNumber value={catalogProgress} /></p>
      {:else if catalogAvailable}
        {#if chart.canRetry}
          <button data-action="import-lookup" type="button" class="lookup" disabled={isParsing}
            onclick={() => onFillCatalog(false)}>
            <GlassLens />
            {i18n.t('tierB.retryCatalog')}
          </button>
        {/if}
        {#if chart.canSearch}
          <p>{i18n.t('tierB.titlePrivacy')}</p>
          <button data-action="import-lookup" type="button" class="lookup" disabled={isParsing}
            onclick={() => onFillCatalog(true)}>
            <GlassLens />
            {i18n.t('tierB.lookup')}
          </button>
        {/if}
      {/if}
      {#if chart.shared !== undefined}
        <p class="overlap"><RollingNumber value={i18n.t('tierB.shared', {
          shared: i18n.number(chart.shared), apple: i18n.number(chart.officialTotal!), local: i18n.number(chart.total),
        })} /></p>
      {:else if catalogAvailable}
        <button data-action="connect" type="button" class="primary-btn" disabled={isParsing} onclick={onConnectAppleMusic}>
          <GlassLens tone="light" prominent />
          {i18n.t('tierB.connect')}
        </button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .existing {
    --summary-inset: 16px;
    --summary-action-radius: var(--radius-sm);
    padding: 14px var(--summary-inset) var(--summary-inset);
    border-radius: calc(var(--summary-inset) + var(--summary-action-radius));
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .existing-file {
    margin: 0;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  .date-range {
    margin: 5px 0 0;
    font-family: var(--font-mono);
    font-size: 12px;
  }

  .history-note {
    margin: 14px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px 16px;
    margin: 12px 0 0;
  }

  .stat dt {
    font-size: 12px;
    color: var(--text-secondary);
  }

  .stat dd {
    margin: 3px 0 0;
    font-size: 17px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }

  .chart-summary {
    --number-space: normal;
    display: grid;
    gap: 10px;
    margin-top: 16px;
    padding-top: 14px;
  }

  .chart-summary p {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .lookup {
    position: relative;
    isolation: isolate;
    background: none;
    min-height: 40px;
    padding: 6px 12px;
    border: 0;
    border-radius: var(--summary-action-radius);
    color: var(--text-primary);
    cursor: pointer;
    font: inherit;
    font-size: 14px;
  }

  .primary-btn {
    position: relative;
    isolation: isolate;
    min-height: 50px;
    padding: 0 18px;
    border: 0;
    border-radius: var(--sheet-action-radius);
    background: none;
    color: var(--lg-ink);
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 500;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .primary-btn:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .chart-summary .primary-btn {
    border-radius: var(--summary-action-radius);
    min-height: 40px;
    font-size: 14px;
  }
</style>
