<script lang="ts">
  import { expoOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { FactsSheetSection, TierBEnrichment } from '../types';
  import { dialogFocus, observeReducedMotion } from '../motion/transition';

  interface Props {
    open: boolean;
    sections: FactsSheetSection[];
    tierB?: TierBEnrichment;
    onClose: () => void;
    onOpenTierB?: () => void;
  }

  let { open, sections, tierB, onClose, onOpenTierB }: Props = $props();

  let reducedMotion = $state(false);

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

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
          .join(' · '),
      },
    ];
  });

  function slideUp(_node: Element): TransitionConfig {
    return {
      duration: reducedMotion ? 0 : 220,
      easing: expoOut,
      css: (t, u) => `transform: translate3d(0, ${(u * 100).toFixed(2)}%, 0); opacity: ${0.4 + 0.6 * t}`,
    };
  }

  function fade(_node: Element): TransitionConfig {
    return {
      duration: reducedMotion ? 0 : 220,
      css: (t) => `opacity: ${t}`,
    };
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!open || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="facts-layer">
    <button type="button" class="backdrop" tabindex="-1" aria-label="关闭" onclick={onClose} transition:fade></button>
    <div
      class="sheet"
      role="dialog"
      aria-modal="true"
      aria-label="怎么算的"
      tabindex="-1"
      {@attach dialogFocus}
      transition:slideUp
    >
      <header class="sheet-head">
        <span class="grip" aria-hidden="true"></span>
        <h2 class="sheet-title">怎么算的</h2>
        <button type="button" class="close" onclick={onClose}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
          <span class="visually-hidden">关闭</span>
        </button>
      </header>

      <div class="sheet-body">
        {#each sections as section (section.title)}
          <section class="block">
            <h3 class="block-title">{section.title}</h3>
            <dl class="rows">
              {#each section.rows as row, index (`${row.label}-${index}`)}
                <div class="row">
                  <dt>{row.label}</dt>
                  <dd class="tabular">{row.value}</dd>
                  {#if row.detail}
                    <dd class="row-detail">{row.detail}</dd>
                  {/if}
                </div>
              {/each}
            </dl>
            {#if section.footnote}
              <p class="footnote">{section.footnote}</p>
            {/if}
            {#if section.title === '本机播放记录' && tierB && tierB.monthlyTop.length > 0}
              <h4 class="sub-title">每月第一</h4>
              <ol class="months">
                {#each tierB.monthlyTop as month (month.month)}
                  <li>
                    <span class="tabular month">{month.month}</span>
                    <span class="month-track">{month.topTrack}</span>
                    <span class="month-artist">{month.topArtist}</span>
                  </li>
                {/each}
              </ol>
            {/if}
          </section>
        {/each}

        {#if tierB && !hasTierBSection}
          <section class="block">
            <h3 class="block-title">本机播放记录</h3>
            <dl class="rows">
              {#each tierBRows as row (row.label)}
                <div class="row">
                  <dt>{row.label}</dt>
                  <dd class="tabular">{row.value}</dd>
                  {#if row.detail}
                    <dd class="row-detail">{row.detail}</dd>
                  {/if}
                </div>
              {/each}
            </dl>
            {#if tierB.monthlyTop.length > 0}
              <h4 class="sub-title">每月第一</h4>
              <ol class="months">
                {#each tierB.monthlyTop as month (month.month)}
                  <li>
                    <span class="tabular month">{month.month}</span>
                    <span class="month-track">{month.topTrack}</span>
                    <span class="month-artist">{month.topArtist}</span>
                  </li>
                {/each}
              </ol>
            {/if}
            <p class="footnote">来自 {tierB.sourceFileName} · {numberFormat.format(tierB.rowCount)} 行，仅在本机解析。</p>
          </section>
        {/if}

        {#if onOpenTierB}
          <button type="button" class="tier-b" onclick={onOpenTierB}>
            {tierB ? '管理本机记录' : '导入本机记录'}
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .facts-layer {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    justify-content: center;
    align-items: flex-end;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    border: 0;
    padding: 0;
    background: rgba(5, 5, 5, 0.56);
    cursor: default;
  }

  .sheet {
    position: relative;
    width: 100%;
    max-width: var(--stage-max-width);
    max-height: min(82dvh, 720px);
    display: flex;
    flex-direction: column;
    border-radius: 18px 18px 0 0;
    background: var(--bg-elevated, #1c1a18);
    color: var(--text-primary);
    box-shadow: 0 -24px 60px -24px rgba(0, 0, 0, 0.6);
    font-family: var(--font-ui);
    outline: none;
  }

  .sheet-head {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 8px 4px 24px;
  }

  .grip {
    position: absolute;
    top: 7px;
    left: 50%;
    width: 36px;
    height: 4px;
    margin-left: -18px;
    border-radius: 2px;
    background: var(--border);
  }

  .sheet-title {
    margin: 0;
    font-family: var(--font-display);
    font-style: italic;
    font-weight: 400;
    font-size: 22px;
  }

  .close {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .close:hover,
  .close:focus-visible {
    color: var(--text-primary);
    background: var(--bg-subtle);
    outline: none;
  }

  .sheet-body {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 4px 24px calc(env(safe-area-inset-bottom) + 24px);
  }

  .block {
    padding: 16px 0;
    border-top: 1px solid var(--border);
  }

  .block:first-child {
    border-top: 0;
  }

  .block-title {
    margin: 0 0 10px;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.12em;
    color: var(--text-muted);
  }

  .rows {
    margin: 0;
  }

  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: 16px;
    padding: 6px 0;
    font-size: 13px;
    line-height: 1.5;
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
    text-align: left;
    font-size: 12px;
    color: var(--text-muted);
  }

  .footnote {
    margin: 10px 0 0;
    font-size: 11px;
    line-height: 1.6;
    color: var(--text-muted);
  }

  .sub-title {
    margin: 14px 0 6px;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .months {
    list-style: none;
    margin: 0;
    padding: 0;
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
    width: 100%;
    min-height: 44px;
    margin-top: 8px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: transparent;
    font-size: 13px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .tier-b:hover,
  .tier-b:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-muted);
    outline: none;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
