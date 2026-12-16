<script lang="ts">
  import { expoOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { FactsSheetSection, TierBEnrichment } from '../types';
  import { dialogFocus, observeReducedMotion } from '../motion/transition';
  import { liquidGlass } from '../ui/liquid-glass';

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
          .join('，'),
      },
    ];
  });

  function slideUp(_node: Element): TransitionConfig {
    return {
      duration: reducedMotion ? 0 : 220,
      easing: expoOut,
      css: (_t, u) => `transform: translate3d(0, calc(${(u * 100).toFixed(2)}% + ${(u * 24).toFixed(2)}px), 0)`,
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
      <div class="sheet-glass" aria-hidden="true" use:liquidGlass={{ variant: 'sheet', radius: 30, tint: 72, blur: 16 }}></div>
      <span class="grabber" aria-hidden="true"></span>
      <header class="sheet-head">
        <h2 class="sheet-title">怎么算的</h2>
        <button type="button" class="close" aria-label="关闭" use:liquidGlass={{ variant: 'pill' }} onclick={onClose}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
          </svg>
        </button>
      </header>

      <div class="sheet-body">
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

        {#if onOpenTierB}
          <button type="button" class="tier-b" use:liquidGlass={{ variant: 'pill' }} onclick={onOpenTierB}>
            <span class="tier-b-label">{tierB ? '管理本机记录' : '导入本机记录'}</span>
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
    background: rgba(0, 0, 0, 0.44);
    cursor: default;
  }

  .sheet {
    position: relative;
    width: min(calc(100% - 20px), calc(var(--stage-max-width) - 20px));
    max-height: min(84dvh, 720px);
    margin: 0 10px calc(env(safe-area-inset-bottom) + 10px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 30px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    outline: none;
  }

  .sheet {
    isolation: isolate;
  }

  .sheet-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .sheet > :not(.sheet-glass) {
    position: relative;
    z-index: 1;
  }

  .grabber {
    display: block;
    flex-shrink: 0;
    width: 36px;
    height: 4.5px;
    margin: 6px auto 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 26%, transparent);
  }

  .sheet-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 14px 8px 20px;
  }

  .sheet-title {
    margin: 0;
    font-family: var(--font-ui);
    font-weight: 600;
    font-size: 20px;
    letter-spacing: -0.01em;
  }

  .close {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      color 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .close:hover {
    color: var(--text-primary);
  }

  .close:active {
    transform: scale(0.9);
    transition-duration: 90ms;
  }

  .tier-b:active {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .close:focus-visible,
  .tier-b:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .sheet-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 2px 16px calc(env(safe-area-inset-bottom) + 18px);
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
    margin-top: 20px;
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
