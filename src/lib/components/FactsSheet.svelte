<script lang="ts">
  import PrivacyNotice from './PrivacyNotice.svelte';
  import type { FactsSheetRow, ReplayReport, SlideId } from '../types';
  import { chapterFacts } from '../chapter-facts';
  import { methods } from '../i18n/methods';
  import { historyStats, historyHint, busiestDayFact } from '../history-summary';
  import { i18n } from '../i18n/store.svelte';
  import { privacyPolicy } from '../i18n/privacy-policy';
  import { liquidGlass } from '../ui/liquid-glass';
  import NativeSheet from './NativeSheet.svelte';

  interface Props {
    open: boolean;
    report: ReplayReport;
    slide: SlideId;
    onClose: () => void;
    onOpenTierB?: () => void;
  }

  let { open, report, slide, onClose, onOpenTierB }: Props = $props();

  const chapter = $derived(chapterFacts(report, slide, i18n.locale));
  const sections = $derived(report.portrait.facts.filter(section => !section.local));
  const tierB = $derived(report.tierB);
  const coverage = $derived(tierB
    ? { label: i18n.t('facts.coverage'), value: `${tierB.firstPlayDate} – ${tierB.lastPlayDate}` }
    : null);
  const tierBRows = $derived(tierB
    ? [...historyStats(tierB, i18n.locale), busiestDayFact(tierB, i18n.locale)]
    : []);

  const months = $derived.by(() => {
    if (!tierB) return [];
    const years = new Set(tierB.monthlyTop.map((entry) => entry.month.slice(0, 4)));
    return tierB.monthlyTop.map((entry) => {
      const label = i18n.month(Number(entry.month.slice(5, 7)) || 1);
      return { ...entry, label: years.size > 1 ? `${entry.month.slice(0, 4)} ${label}` : label };
    });
  });
</script>

{#snippet rowList(rows: FactsSheetRow[])}
  <dl class="rows">
    {#each rows as row, index (`${row.label}-${index}`)}
      <div class="row" class:dates={row === coverage}>
        <dt>{row.label}</dt>
        <dd class="tabular">{row.value}</dd>
        {#if row.detail}
          <dd class="row-detail">{row.detail}</dd>
        {/if}
      </div>
    {/each}
  </dl>
{/snippet}

{#snippet monthList()}
  <h4 class="sub-title">{i18n.t('facts.monthlyTop')}</h4>
  <ol class="months">
    {#each months as month (month.month)}
      <li>
        <span class="tabular month">{month.label}</span>
        <span class="month-track">{month.topTrack}</span>
        <span class="month-artist">{month.topArtist}</span>
      </li>
    {/each}
  </ol>
{/snippet}

{#snippet tierBFooter()}
  <button data-action="history-open" type="button" class="tier-b" use:liquidGlass={{ variant: 'pill' }} onclick={onOpenTierB}>
    <span class="tier-b-label">{i18n.t(tierB ? 'facts.manageAction' : 'facts.importAction')}</span>
  </button>
{/snippet}

<NativeSheet analysisScreen="facts" {open} title={i18n.t('facts.title')} tint={72} blur={16} {onClose} footer={onOpenTierB ? tierBFooter : undefined}>
  <section class="block current">
    <h3 class="block-title">{chapter.title}</h3>
    <div class="card">
      {@render rowList(chapter.rows)}
    </div>
  </section>

  {#if tierB}
    <section class="block">
      <h3 class="block-title">{i18n.t('facts.localSection')}</h3>
      <div class="card">
        {@render rowList(coverage ? [coverage, ...tierBRows] : tierBRows)}
        {#if months.length > 0}
          {@render monthList()}
        {/if}
      </div>
      <p class="footnote">{historyHint(tierB, i18n.locale, true)}</p>
    </section>
  {/if}
  {#if sections.length}
    <details class="block">
      <summary data-action="facts-more">{methods[i18n.locale].more}</summary>
      {#each sections as section (section.title)}
        <section class="block">
          <h3 class="block-title">{section.title}</h3>
          <div class="card">
            {@render rowList(section.rows)}
          </div>
          {#if section.footnote}
            <p class="footnote">{section.footnote}</p>
          {/if}
        </section>
      {/each}
    </details>
  {/if}
  <section class="block">
    <h3 class="block-title">{privacyPolicy[i18n.locale].title}</h3>
    <PrivacyNotice compact />
  </section>
</NativeSheet>

<style>
  .tier-b:active {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .tier-b:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .block + .block {
    margin-top: 20px;
  }

  summary {
    padding: 12px 16px;
    cursor: pointer;
    font-size: 14px;
    color: var(--text-secondary);
  }

  .block {
    overflow-wrap: anywhere;
  }

  .current .block-title {
    margin-bottom: 12px;
    font-size: 20px;
    font-weight: 600;
    color: var(--text-primary);
    letter-spacing: -0.02em;
  }

  .current .row .row-detail {
    font-size: 13px;
    color: var(--text-secondary);
  }

  .block-title {
    margin: 6px 16px 7px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .card {
    padding: 2px 16px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .rows {
    margin: 0;
  }

  .row {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) fit-content(66%);
    column-gap: 16px;
    padding: 11px 0;
    font-size: 14px;
    line-height: 1.45;
  }

  .row + .row::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    transform: scaleY(0.5);
    transform-origin: top;
  }

  .row dt {
    color: var(--text-secondary);
  }

  .row dd {
    margin: 0;
    text-align: right;
    color: var(--text-primary);
  }

  @media (max-width: 420px) {
    .row.dates {
      grid-template-columns: 1fr;
      gap: 2px;
    }

    .row.dates dd {
      text-align: left;
    }
  }

  .row .row-detail {
    grid-column: 1 / -1;
    margin-top: 2px;
    text-align: left;
    font-size: 12px;
    color: var(--text-muted);
  }

  .footnote {
    margin: 7px 16px 0;
    font-size: 12px;
    line-height: 1.55;
    color: var(--text-muted);
  }

  .sub-title {
    position: relative;
    margin: 0;
    padding: 12px 0 6px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .sub-title::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: -16px;
    height: 1px;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    transform: scaleY(0.5);
    transform-origin: top;
  }

  .months {
    list-style: none;
    margin: 0;
    padding: 0 0 8px;
  }

  .months li {
    display: grid;
    grid-template-columns: 64px 1fr;
    column-gap: 12px;
    padding: 5px 0;
    font-size: 12px;
  }

  .month {
    grid-row: span 2;
    color: var(--text-muted);
  }

  .month-track {
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .month-artist {
    color: var(--text-secondary);
  }

  .tier-b {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 50px;
    margin: 0;
    padding: 0 16px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 15px;
    font-weight: 500;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }
</style>
