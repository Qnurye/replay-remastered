<script lang="ts">
  import { historyNote, historySpan, historyStats } from '../history-summary';
  import { i18n } from '../i18n/store.svelte';
  import type { TierBEnrichment } from '../types';
  import GlassLens from '../ui/GlassLens.svelte';
  import ReadingText from '../ui/ReadingText.svelte';
  import RollingNumber from '../ui/RollingNumber.svelte';

  interface Props {
    existing: TierBEnrichment;
    expanded: boolean;
    isParsing: boolean;
    catalogAvailable: boolean;
    loadingCatalog: boolean;
    catalogProgress: string;
    onFillCatalog: (byName: boolean) => void;
    onConnectAppleMusic: () => void;
    onClearTierB: () => void;
  }

  let {
    existing, expanded = $bindable(), isParsing, catalogAvailable, loadingCatalog, catalogProgress,
    onFillCatalog, onConnectAppleMusic, onClearTierB,
  }: Props = $props();

  const id = $props.id();
  let confirming = $state(false);

  const chart = $derived(existing.chart);
  const stats = $derived(historyStats(existing, i18n.locale).filter(({ value }) => value !== '-'));
  const headlines = $derived(existing.totalMinutes === null ? 1 : 2);
  const canConnect = $derived(catalogAvailable && chart?.shared === undefined);
  const canLookUp = $derived(expanded && catalogAvailable && !!(chart?.canRetry || chart?.canSearch));
  const notes = $derived([
    historyNote(existing, i18n.locale),
    chart && i18n.t('tierB.coverage', {
      covers: i18n.number(chart.covers), details: i18n.number(chart.details), total: i18n.number(chart.total),
    }),
    chart?.equivalents && i18n.t('tierB.equivalents', { n: i18n.number(chart.equivalents) }),
    chart?.searched && i18n.t('tierB.searched', { n: i18n.number(chart.searched) }),
    chart?.shared !== undefined && i18n.t('tierB.shared', {
      shared: i18n.number(chart.shared), apple: i18n.number(chart.officialTotal!), local: i18n.number(chart.total),
    }),
  ].filter(note => !!note) as string[]);
</script>

{#snippet coverIcon()}
  <rect x="4" y="4" width="16" height="16" rx="3.5" />
  <circle cx="9.2" cy="9.2" r="1.4" />
  <path d="m4.5 17 4.4-4.4 2.9 2.9 3.7-4.4 4 4.6" />
{/snippet}

{#snippet trackIcon()}
  <path d="M4 7h9M4 12h6M4 17h5M16.5 16.5V7l3.5 1.6" />
  <circle cx="14.3" cy="16.5" r="2.2" />
{/snippet}

{#snippet gauge(label: string, count: number, total: number, icon: typeof coverIcon)}
  <div class="gauge">
    <dt>
      <svg class="ring" viewBox="0 0 40 40" aria-hidden="true">
        <circle class="track" cx="20" cy="20" r="18.5" />
        {#if count}
          <circle cx="20" cy="20" r="18.5" pathLength="100" stroke-dasharray={count < total ? `${count / total * 100} 100` : undefined} transform="rotate(-90 20 20)" />
        {/if}
        <g transform="translate(9.5 9.5) scale(0.875)">{@render icon()}</g>
      </svg>
      {label}
    </dt>
    <dd><RollingNumber value={`${i18n.number(count)} / ${i18n.number(total)}`} /></dd>
  </div>
{/snippet}

{#snippet lookup(label: string, byName: boolean)}
  <button data-action="import-lookup" type="button" class="option" disabled={isParsing} onclick={() => onFillCatalog(byName)}>
    <svg viewBox="0 0 24 24" aria-hidden="true">{@render coverIcon()}</svg>
    <span>
      {label}
      {#if byName}<small>{i18n.t('tierB.titlePrivacy')}</small>{/if}
    </span>
  </button>
{/snippet}

<section class="existing" aria-label={existing.sourceFileName}>
  <div class="source">
    <div>
      <p class="existing-file">{existing.sourceFileName}</p>
      <p class="date-range">{historySpan(existing, i18n.locale)}</p>
    </div>
    <button
      data-action="import-clear-arm"
      type="button"
      class="clear"
      aria-label={i18n.t('tierB.clear')}
      aria-expanded={confirming}
      aria-controls={confirming ? `${id}-clear` : undefined}
      disabled={isParsing}
      onclick={() => confirming = !confirming}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if confirming}
          <path d="M7 7l10 10M17 7L7 17" />
        {:else}
          <path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.5 11v5M13.5 11v5" />
        {/if}
      </svg>
    </button>
  </div>

  {#if confirming}
    <div class="confirm" id={`${id}-clear`}>
      <p>{i18n.t('tierB.clearNote')}</p>
      <button data-action="import-clear" type="button" class="confirm-btn" disabled={isParsing} onclick={onClearTierB}>
        <GlassLens tone="light" prominent />
        {i18n.t('tierB.clear')}
      </button>
    </div>
  {/if}

  <dl class="headline">
    {#each stats.slice(0, headlines) as stat (stat.label)}
      <div>
        <dt>{stat.label}</dt>
        <dd><RollingNumber value={stat.value} /></dd>
      </div>
    {/each}
  </dl>

  {#if chart}
    <dl class="coverage">
      {@render gauge(i18n.t('tierB.covers'), chart.covers, chart.total, coverIcon)}
      {@render gauge(i18n.t('tierB.trackInfo'), chart.details, chart.total, trackIcon)}
    </dl>
  {/if}

  <button
    data-action="facts-more"
    type="button"
    class="more"
    aria-expanded={expanded}
    aria-controls={expanded ? `${id}-more` : undefined}
    onclick={() => expanded = !expanded}
  >
    {i18n.t('tierB.more')}
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
  </button>

  {#if expanded}
    <div class="details" id={`${id}-more`}>
      <dl class="stats">
        {#each stats.slice(headlines) as stat (stat.label)}
          <div>
            <dt>{stat.label}</dt>
            <dd><RollingNumber value={stat.value} /></dd>
          </div>
        {/each}
      </dl>
      {#each notes as note (note)}
        <p><ReadingText text={note} /></p>
      {/each}
    </div>
  {/if}
</section>

{#if loadingCatalog || canLookUp || canConnect}
  <div class="chart-summary">
    {#if loadingCatalog}
      <p class="option" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true">{@render coverIcon()}</svg>
        <span>{i18n.t('tierB.loadingCatalog')} <RollingNumber value={catalogProgress} /></span>
      </p>
    {:else if canLookUp}
      {#if chart?.canRetry}{@render lookup(i18n.t('tierB.retryCatalog'), false)}{/if}
      {#if chart?.canSearch}{@render lookup(i18n.t('tierB.lookup'), true)}{/if}
    {/if}
    {#if canConnect}
      <button data-action="connect" type="button" class="option" disabled={isParsing} onclick={onConnectAppleMusic}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9.5 17.5v-11l9-2v11" />
          <circle cx="7" cy="17.5" r="2.5" />
          <circle cx="16" cy="15.5" r="2.5" />
        </svg>
        <span>{i18n.t('tierB.connect')}</span>
      </button>
    {/if}
  </div>
{/if}

<style>
  .existing,
  .chart-summary {
    --card-inset: 4px;
    --card-radius: calc(var(--radius-panel) - var(--card-inset));
    border-radius: var(--radius-panel);
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
  }

  .existing {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 22px;
    padding: 16px 16px 6px;
  }

  p,
  dl,
  dd {
    margin: 0;
  }

  svg {
    display: block;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  button {
    font-family: var(--font-ui);
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  button:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  button:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: -2px;
  }

  .source {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 44px;
    gap: 8px;
    margin-inline-end: -16px;
  }

  .existing-file {
    font-size: 14px;
    font-weight: 500;
    line-height: 1.4;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .date-range {
    margin-top: 2px;
    font-size: 13px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  .clear {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin-top: -16px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-panel);
    background: none;
  }

  .clear svg {
    width: 20px;
    height: 20px;
  }

  .confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;
    margin-top: -8px;
    font-size: 13px;
    line-height: 1.5;
    text-wrap: balance;
    color: var(--text-secondary);
  }

  .confirm-btn {
    position: relative;
    isolation: isolate;
    min-height: 44px;
    padding: 0 18px;
    border: 0;
    border-radius: var(--radius-pill);
    background: none;
    color: var(--lg-ink);
    font-size: 14px;
    font-weight: 500;
  }

  .headline,
  .coverage {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  dt {
    font-size: 13px;
    line-height: 1.4;
    color: var(--text-muted);
  }

  .headline dd {
    margin-top: 2px;
    font-size: clamp(22px, 6.4vw, 28px);
    font-weight: 500;
    line-height: 1.2;
    letter-spacing: -0.02em;
    color: var(--text-primary);
  }

  .gauge {
    position: relative;
    display: grid;
    align-content: center;
    min-height: 40px;
    padding-inline-start: 52px;
  }

  .gauge dd {
    font-size: 15px;
    font-weight: 500;
    line-height: 1.35;
    color: var(--text-primary);
  }

  .ring {
    position: absolute;
    inset-block-start: calc(50% - 20px);
    inset-inline-start: 0;
    width: 40px;
    height: 40px;
    stroke-width: 2;
    stroke-linecap: butt;
    color: var(--text-primary);
  }

  .ring g {
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  .track {
    opacity: 0.18;
  }

  .more {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    gap: 6px;
    min-height: 44px;
    margin-top: -14px;
    padding: 0;
    border: 0;
    background: none;
    font-size: 13px;
    color: var(--text-secondary);
  }

  .more svg {
    width: 11px;
    height: 11px;
    stroke-width: 2;
  }

  .more[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }

  .details {
    display: grid;
    gap: 12px;
    margin-top: -16px;
    padding-bottom: 10px;
  }

  .stats {
    display: grid;
    gap: 8px;
    margin-bottom: 6px;
  }

  .stats div {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 16px;
  }

  .stats dd {
    font-size: 14px;
    line-height: 1.4;
    color: var(--text-primary);
  }

  .details p {
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-secondary);
    text-wrap: pretty;
  }

  .chart-summary {
    display: grid;
    padding: var(--card-inset);
  }

  .option {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    min-height: 48px;
    padding: 10px 14px;
    border: 0;
    border-radius: var(--card-radius);
    background: none;
    text-align: start;
    font-size: 15px;
    line-height: 1.4;
  }

  .option svg {
    width: 22px;
    height: 22px;
  }

  .option span {
    min-width: 0;
    text-wrap: balance;
  }

  .option small {
    display: block;
    margin-top: 1px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-muted);
  }

  button:is(.clear, .option):hover:enabled {
    background-color: color-mix(in srgb, currentColor 7%, transparent);
  }

  button:is(.clear, .option):active:enabled {
    background-color: color-mix(in srgb, currentColor 13%, transparent);
  }
</style>
