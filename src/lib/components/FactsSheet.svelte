<script lang="ts">
  import type { FactsSheetSection, TierBEnrichment } from '../types';
  import { liquidGlass } from '../ui/liquid-glass';
  import NativeSheet from './NativeSheet.svelte';

  interface Props {
    open: boolean;
    sections: FactsSheetSection[];
    tierB?: TierBEnrichment;
    onClose: () => void;
    onOpenTierB?: () => void;
  }

  let { open, sections, tierB, onClose, onOpenTierB }: Props = $props();

  const numberFormat = new Intl.NumberFormat('zh-CN');
  const percentFormat = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

  const hasTierBSection = $derived(sections.some((section) => section.title === '本机播放记录'));
  const tierBRows = $derived.by(() => {
    if (!tierB) return [];
    const busiest = tierB.busiestDay;
    return [
      { label: '总时长', value: `${numberFormat.format(Math.round(tierB.totalMinutes))} 分钟` },
      { label: '总播放', value: `${numberFormat.format(tierB.totalPlays)} 次` },
      { label: '跳过率', value: percentFormat.format(tierB.skipRate) },
      { label: '最长连听', value: `${numberFormat.format(tierB.longestStreakDays)} 天` },
      {
        label: '最忙的一天',
        value: busiest.date,
        detail: [`${numberFormat.format(Math.round(busiest.minutes))} 分钟`, `${numberFormat.format(busiest.plays)} 次`, busiest.topTrack]
          .filter(Boolean)
          .join('，'),
      },
    ];
  });
</script>

{#snippet rowList(rows: { label: string; value: string; detail?: string }[])}
  <dl class="rows">
    {#each rows as row, index (`${row.label}-${index}`)}
      <div class="row">
        <dt>{row.label}</dt>
        <dd class="tabular">{row.value}</dd>
        {#if row.detail}
          <dd class="row-detail">{row.detail}</dd>
        {/if}
      </div>
    {/each}
  </dl>
{/snippet}

{#snippet monthList(months: TierBEnrichment['monthlyTop'])}
  <h4 class="sub-title">每月第一</h4>
  <ol class="months">
    {#each months as month (month.month)}
      <li>
        <span class="tabular month">{month.month}</span>
        <span class="month-track">{month.topTrack}</span>
        <span class="month-artist">{month.topArtist}</span>
      </li>
    {/each}
  </ol>
{/snippet}

{#snippet tierBFooter()}
  <button type="button" class="tier-b" use:liquidGlass={{ variant: 'pill' }} onclick={onOpenTierB}>
    <span class="tier-b-label">{tierB ? '管理本机记录' : '导入本机记录'}</span>
  </button>
{/snippet}

<NativeSheet {open} title="怎么算的" tint={72} blur={16} {onClose} footer={onOpenTierB ? tierBFooter : undefined}>
  {#each sections as section (section.title)}
    <section class="block">
      <h3 class="block-title">{section.title}</h3>
      <div class="card">
        {@render rowList(section.rows)}
        {#if section.title === '本机播放记录' && tierB && tierB.monthlyTop.length > 0}
          {@render monthList(tierB.monthlyTop)}
        {/if}
      </div>
      {#if section.footnote}
        <p class="footnote">{section.footnote}</p>
      {/if}
    </section>
  {/each}

  {#if tierB && !hasTierBSection}
    <section class="block">
      <h3 class="block-title">本机播放记录</h3>
      <div class="card">
        {@render rowList(tierBRows)}
        {#if tierB.monthlyTop.length > 0}
          {@render monthList(tierB.monthlyTop)}
        {/if}
      </div>
      <p class="footnote">来自 {tierB.sourceFileName}，共 {numberFormat.format(tierB.rowCount)} 行，仅在本机解析。</p>
    </section>
  {/if}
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
    grid-template-columns: 1fr auto;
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
    right: -16px;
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
