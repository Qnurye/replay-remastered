<script lang="ts">
  import { artworkThumb } from '../../api/apple-artwork';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { catalogLabel } from '../../copy/display-text';
  import { catalogLang } from '../../i18n/catalog-language';
  import { i18n } from '../../i18n/store.svelte';
  import { leaderCover, monthlyViews, type MonthlyViewKind, type MonthRow } from '../../monthly-chart';
  import { usePagePoster } from '../../poster/page';
  import { yearPulsePoster } from '../../poster/pages/charts';
  import type { ReplayReport, SlideTintHandler } from '../../types';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import GlassPanel from '../../ui/GlassPanel.svelte';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: SlideTintHandler;
  }

  const linkActions = { artists: 'artist-link', songs: 'song-link', albums: 'album-link' } as const;

  let { report, onTintOverride }: Props = $props();
  const headline = $derived(i18n.t('chapter.year-pulse'));
  const missing = $derived(i18n.t('pulse.missing'));
  const views = $derived(monthlyViews(report, i18n.locale));
  const options = $derived(views.map(({ kind }) => ({ value: kind, label: i18n.t(`pulse.${kind}`) })));
  let chosen = $state<MonthlyViewKind>();
  const view = $derived(views.find(({ kind }) => kind === chosen) ?? views[0]);
  const recorded = $derived(view?.rows.filter(row => row.time ?? row.leader) ?? []);
  const peak = $derived(views[0]?.rows.find(row => row.time?.fraction === 1)?.month);
  let picked = $state<number>();
  const active = $derived(rowAt(recorded, picked) ?? rowAt(recorded, peak) ?? recorded.at(-1));
  const cover = $derived([view, ...views].map(item => leaderCover(item && rowAt(item.rows, active?.month)?.leader)).find(Boolean));

  usePagePoster('year-pulse', page => {
    if (view) yearPulsePoster(page, { headline, title: i18n.t(`pulse.${view.kind}`), view, missing, month: active?.month });
  });

  $effect(() => () => onTintOverride?.(null));

  $effect(() => onTintOverride?.(cover ? buildSlidePalette(cover) : null));

  function rowAt(rows: MonthRow[], month?: number) {
    return rows.find(row => row.month === month);
  }

  function show(value: string) {
    if (value === view.kind) return 'reselect';
    chosen = value as MonthlyViewKind;
    return 'switch';
  }

  function describe(...parts: (string | undefined)[]) {
    return catalogLabel(parts.filter(Boolean).join(', '));
  }

  function step(event: KeyboardEvent) {
    const index = active ? recorded.indexOf(active) : 0;
    let next: number;
    switch (event.key) {
      case 'ArrowUp': next = (index + recorded.length - 1) % recorded.length; break;
      case 'ArrowDown': next = (index + 1) % recorded.length; break;
      case 'Home': next = 0; break;
      case 'End': next = recorded.length - 1; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    picked = recorded[next].month;
    const group = event.currentTarget as HTMLElement;
    group.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next].focus();
  }
</script>

{#snippet leaderText({ name, artistName }: NonNullable<MonthRow['leader']>)}
  <span class="winner">{catalogLabel(name)}</span>
  {#if artistName}<span class="credit">{catalogLabel(artistName)}</span>{/if}
{/snippet}

<article class="slide">
  <h1 class="report-lead">{headline}</h1>
  {#if view && options.length > 1}
    <div class="views">
      <LiquidLensSegmented bar="year-pulse" {options} value={view.kind} ariaLabel={headline} onChange={show} fill />
    </div>
  {/if}
  {#if view}
    <GlassPanel as="section" label={headline}>
      {#key view.kind}
        <div
          class="month-result"
          class:timed={view.kind === 'time'}
          class:round={view.kind === 'artists'}
          role="radiogroup"
          tabindex="-1"
          aria-label={i18n.t(`pulse.${view.kind}`)}
          onkeydown={step}
        >
          {#each view.rows as row, index (row.month)}
            {@const { month, label, time, leader } = row}
            {@const checked = month === active?.month}
            <div class="entry" class:checked>
              {#if time || leader}
                {@const artwork = leaderCover(leader)}
                <button
                  type="button"
                  class="row"
                  data-action="month-select"
                  data-month={month}
                  data-interactive
                  role="radio"
                  aria-checked={checked}
                  aria-label={describe(label, time?.hours, leader?.name, leader?.artistName)}
                  tabindex={checked ? 0 : -1}
                  onclick={() => picked = month}
                >
                  <span class="month-label">{label}</span>
                  {#if time}
                    <span class="column" style:--fraction={time.fraction}>
                      <span class="bar" style:--delay={`${index * 30}ms`}></span>
                      <span class="duration">{time.hours}</span>
                    </span>
                  {:else}
                    <span class="month">
                      {#if artwork}
                        <img class="month-cover" src={artworkThumb(artwork.url)} alt="" width="80" height="80"
                          decoding="async" draggable="false" style:background={normalizeHex(artwork.bgColor)} />
                      {:else if leader}
                        <span class="month-cover initial" aria-hidden="true">{Array.from(catalogLabel(leader.name))[0]}</span>
                      {/if}
                    </span>
                  {/if}
                </button>
                {#if leader && view.kind !== 'time'}
                  {@const link = appleMusicLink(leader.appleMusicUrl)}
                  {@const lang = catalogLang(i18n.locale, leader.name, leader.artistName)}
                  {#if link.href}
                    <a
                      class="leader"
                      data-action={linkActions[view.kind]}
                      data-interactive
                      draggable="false"
                      href={link.href}
                      target={link.target}
                      rel={link.rel}
                      {lang}
                      title={catalogLabel(leader.name)}
                      aria-label={`${i18n.t('common.appleMusic')}: ${describe(leader.name, leader.artistName)}`}
                      tabindex={checked ? 0 : -1}
                    >{@render leaderText(leader)}</a>
                  {:else}
                    <span class="leader" {lang} title={catalogLabel(leader.name)} aria-hidden="true">{@render leaderText(leader)}</span>
                  {/if}
                {/if}
              {:else}
                <div class="row">
                  <span class="month-label">{label}</span>
                  {#if view.kind !== 'time'}
                    <span class="month"><span class="month-cover initial"></span></span>
                  {/if}
                  <span class="missing">{missing}</span>
                </div>
              {/if}
            </div>
          {/each}
        </div>
      {/key}
    </GlassPanel>
  {/if}
</article>

<style>
  .slide {
    width: min(100%, 568px);
    margin-inline: auto;
    display: grid;
    gap: clamp(12px, 2svh, 24px);
    color: var(--text-primary);
    -webkit-tap-highlight-color: transparent;
  }

  h1, .views, .slide :global(.glass-panel) {
    grid-column: 1 / -1;
  }

  h1 {
    margin: clamp(10px, 2.4svh, 24px) 0 0;
    text-wrap: balance;
  }

  .views {
    --text-primary: var(--lg-ink);
    --text-secondary: var(--text-primary);
    width: min(100%, 420px);
    margin-inline: auto;
    font-family: var(--font-ui);
  }

  :global([data-surface='dark']) .views :global(.lens-seg) {
    --glass-fill: var(--lg-tone);
  }

  .month-result {
    --pitch: clamp(44px, calc((100svh - 290px) / 12), 57px);
    --side: min(44px, var(--pitch) - 4px);
    --label: clamp(33px, 9vw, 46px);
    --space: clamp(8px, 2.6vw, 14px);
    padding: 10px clamp(12px, 3.6vw, 20px);
    font: 500 clamp(14px, 3.7vw, 16px)/1.2 var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .month-result:lang(fr), .month-result:lang(es) {
    --label: 46px;
  }

  .entry, .row {
    display: grid;
    grid-template-columns: var(--label) var(--side) minmax(0, 1fr);
    align-items: center;
    column-gap: var(--space);
  }

  .timed :is(.entry, .row) {
    grid-template-columns: var(--label) minmax(0, 1fr);
  }

  .entry {
    height: var(--pitch);
    transition: transform 160ms var(--ease-editorial);
  }

  .entry:has(> button:active) {
    transform: scale(1.015);
  }

  .row {
    grid-area: 1 / 1 / 2 / -1;
    width: 100%;
    height: 100%;
    border: 0;
    padding: 0;
    color: inherit;
    background: none;
    font: inherit;
    font-variant-numeric: inherit;
    text-align: start;
    border-radius: 10px;
  }

  button.row {
    cursor: pointer;
  }

  .month {
    --corner: 6px;
    padding: 3px;
    width: var(--side);
    height: var(--side);
    border-radius: calc(var(--corner) + 3px);
    transition: background 220ms ease;
  }

  .month-cover {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: var(--corner);
  }

  .round :is(.month, .month-cover) {
    border-radius: 50%;
  }

  .initial {
    display: grid;
    place-items: center;
    background: color-mix(in srgb, currentColor 12%, transparent);
  }

  .month-label {
    font-size: 0.93em;
    white-space: nowrap;
    opacity: 0.8;
  }

  .column {
    --value: 3.9em;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .bar {
    flex: none;
    width: calc(var(--fraction) * (100% - var(--value) - 10px));
    min-width: 3px;
    height: clamp(20px, calc(var(--pitch) * 0.52), 28px);
    border-radius: 7px;
    background: color-mix(in srgb, currentColor 22%, transparent);
    transition: background 230ms ease;
    animation: fill 460ms var(--ease-editorial) var(--delay) both;
  }

  .duration {
    white-space: nowrap;
  }

  .leader {
    position: relative;
    grid-area: 1 / 3;
    justify-self: start;
    display: grid;
    align-content: center;
    gap: 2px;
    max-width: 100%;
    height: 100%;
    border-radius: 8px;
  }

  span.leader {
    pointer-events: none;
  }

  .winner, .credit {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .credit {
    font-size: 0.8em;
    font-weight: 400;
    color: var(--text-secondary);
  }

  .missing {
    font-weight: 400;
    opacity: 0.72;
  }

  .month, .leader, .missing {
    animation: arrive 260ms ease both;
  }

  .checked :is(.month-label, .winner, .duration) {
    font-weight: 650;
    opacity: 1;
  }

  .checked .bar {
    background: color-mix(in srgb, currentColor 46%, transparent);
  }

  .checked .month {
    background: color-mix(in srgb, currentColor 24%, transparent);
  }

  @keyframes fill {
    from { opacity: 0; clip-path: inset(0 100% 0 0 round 7px); }
    to { opacity: 1; clip-path: inset(0 round 7px); }
  }

  @keyframes arrive {
    from { opacity: 0; }
  }

  @media (hover: hover) {
    a.leader:hover .winner {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }

  @media (max-width: 359px) {
    .month-result {
      --space: 7px;
      padding-inline: 10px;
    }

    .views:lang(ja) :global(.lens-opt) {
      font-size: 11px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .entry, .month, .leader, .missing, .bar {
      animation: none;
      transition: none;
    }
  }
</style>
