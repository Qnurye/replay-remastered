<script lang="ts">
  import { artworkThumb } from '../../api/apple-artwork';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { catalogLabel } from '../../copy/display-text';
  import { catalogLang } from '../../i18n/catalog-language';
  import { i18n } from '../../i18n/store.svelte';
  import { monthlyChart, type MonthRow } from '../../monthly-chart';
  import { usePagePoster } from '../../poster/page';
  import { yearPulsePoster } from '../../poster/pages/charts';
  import type { ReplayReport, SlideTintHandler } from '../../types';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import GlassPanel from '../../ui/GlassPanel.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: SlideTintHandler;
  }

  let { report, onTintOverride }: Props = $props();
  const headline = $derived(i18n.t('chapter.year-pulse'));
  const rows = $derived(monthlyChart(report, i18n.locale));
  const timed = $derived(rows.some(row => row.hours));
  const peak = $derived(rows.find(row => row.fraction === 1) ?? rows.at(-1));
  let picked = $state<number>();
  const active = $derived(rows.find(row => row.month === picked) ?? peak);
  const headingId = $props.id();

  usePagePoster('year-pulse', page => yearPulsePoster(page, { headline, rows, month: active?.month }));

  $effect(() => () => onTintOverride?.(null));

  $effect(() => {
    const artwork = active?.pick?.artwork;
    const song = active?.pick?.kind === 'song' && active.link
      ? report.portrait.tracks.find(track => track.appleMusicUrl === active?.link)
      : undefined;
    onTintOverride?.(artwork && !artwork.isPlaceholder ? buildSlidePalette(artwork) : null, song);
  });

  function monthLabel({ label, pick, hours }: MonthRow) {
    const kind = pick?.kind === 'artist' ? i18n.t('pulse.artist') : pick?.kind === 'album' ? i18n.t('pulse.album') : undefined;
    return catalogLabel([label, kind, pick?.name, pick?.artistName, hours].filter(Boolean).join(', '));
  }

  function step(event: KeyboardEvent) {
    const index = active ? rows.indexOf(active) : 0;
    let next: number;
    switch (event.key) {
      case 'ArrowUp': next = (index + rows.length - 1) % rows.length; break;
      case 'ArrowDown': next = (index + 1) % rows.length; break;
      case 'Home': next = 0; break;
      case 'End': next = rows.length - 1; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    picked = rows[next].month;
    const group = event.currentTarget as HTMLElement;
    group.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next].focus();
  }
</script>

<article class="slide">
  <h1 id={headingId}>{headline}</h1>
  <GlassPanel as="section" label={headline}>
    <div class="month-result" class:timed role="radiogroup" tabindex="-1" aria-labelledby={headingId} onkeydown={step}>
      {#each rows as row, index (row.month)}
        {@const { pick, month, fraction, hours } = row}
        {@const activeRow = month === active?.month}
        {@const artwork = pick?.artwork}
        {@const name = catalogLabel(pick?.name ?? '')}
        <div class="entry">
          <button
            type="button"
            class="row"
            data-action="month-select"
            data-month={month}
            data-interactive
            role="radio"
            aria-checked={activeRow}
            aria-label={monthLabel(row)}
            tabindex={activeRow ? 0 : -1}
            onclick={() => picked = month}
          >
            <span class="month" class:portrait={row.portrait}>
              {#if artwork?.url && !artwork.isPlaceholder}
                <img class="month-cover" src={artworkThumb(artwork.url)} alt="" width="80" height="80"
                  decoding="async" draggable="false" style:background={normalizeHex(artwork.bgColor)} />
              {:else if name}
                <span class="month-cover initial" aria-hidden="true">{Array.from(name)[0]}</span>
              {/if}
            </span>
            <span class="month-label">{row.label}</span>
            <span class="column">
              <span
                class:bar={fraction > 0}
                class:is-peak={fraction === 1}
                style:width={fraction > 0 ? `${fraction * 100}%` : undefined}
                style:--delay={`${index * 30}ms`}
              >
                <span class="winner" lang={catalogLang(i18n.locale, name, pick?.artistName)} title={name}>{name}</span>
              </span>
            </span>
            {#if timed}<span class="duration">{hours}</span>{/if}
          </button>
          {#if activeRow && pick && appleMusicLink(row.link).href}
            <a class="open" data-action={pick.kind === 'artist' ? 'artist-link' : pick.kind === 'album' ? 'album-link' : 'song-link'}
              {...appleMusicLink(row.link)} aria-label={`${i18n.t('common.appleMusic')}: ${name}`} data-interactive></a>
          {/if}
        </div>
      {/each}
    </div>
  </GlassPanel>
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

  h1, .slide :global(.glass-panel) {
    grid-column: 1 / -1;
  }

  h1 {
    margin: clamp(10px, 2.4svh, 24px) 0 0;
    font: var(--display-weight, 400) clamp(27px, 8vw, 37px)/1.16 var(--font-display);
    letter-spacing: var(--display-tracking, -0.015em);
    text-wrap: balance;
  }

  .month-result {
    --pitch: clamp(44px, calc((100svh - 248px) / 12), 57px);
    --side: min(44px, var(--pitch) - 4px);
    --label: clamp(33px, 9vw, 46px);
    --space: clamp(5px, 1.7vw, 12px);
    padding: 10px clamp(10px, 3vw, 18px);
    font: 500 clamp(13px, 3.5vw, 16px)/1.16 var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .month-result:lang(fr), .month-result:lang(es) {
    --label: 46px;
  }

  .entry {
    position: relative;
  }

  .row {
    display: grid;
    grid-template-columns: var(--side) var(--label) minmax(0, 1fr);
    align-items: center;
    gap: var(--space);
    width: 100%;
    height: var(--pitch);
    border: 0;
    padding: 0;
    color: inherit;
    background: none;
    font: inherit;
    font-variant-numeric: inherit;
    text-align: start;
    border-radius: 10px;
    cursor: pointer;
    transition: transform 160ms var(--ease-editorial);
  }

  .timed .row {
    grid-template-columns: var(--side) var(--label) minmax(0, 1fr) 3.65em;
  }

  .row:active {
    transform: scale(1.015);
  }

  .month {
    padding: 3px;
    border-radius: 10px;
    width: var(--side);
    height: var(--side);
    transition: background 220ms ease;
  }

  .month-cover {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 7px;
  }

  .portrait, .portrait .month-cover {
    border-radius: 50%;
  }

  .initial {
    display: grid;
    place-items: center;
    background: color-mix(in srgb, currentColor 12%, transparent);
  }

  .month-label, .duration {
    font-size: 0.93em;
    white-space: nowrap;
    opacity: 0.8;
  }

  .duration {
    text-align: end;
  }

  .column {
    min-width: 0;
    height: var(--side);
    border-radius: 8px;
  }

  .column > span {
    display: flex;
    align-items: center;
    height: 100%;
    overflow: hidden;
    border-radius: inherit;
  }

  .bar {
    background: color-mix(in srgb, currentColor 15%, transparent);
    transition: background 230ms ease;
    animation: fill 460ms var(--ease-editorial) var(--delay) both;
  }

  .winner {
    margin-inline: min(8px, 12%);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .row[aria-checked='true'] {
    font-weight: 650;
  }

  .row[aria-checked='true'] .bar, .row[aria-checked='true'] .month {
    background: color-mix(in srgb, currentColor 24%, transparent);
  }

  .row[aria-checked='true'] :is(.month-label, .duration) {
    opacity: 1;
  }

  .open {
    position: absolute;
    inset: 0 auto 0 0;
    width: 44px;
    border-radius: 10px;
  }

  @keyframes fill {
    from { opacity: 0; clip-path: inset(0 100% 0 0 round 8px); }
    to { opacity: 1; clip-path: inset(0 round 8px); }
  }

  @media (max-width: 359px) {
    .month-result {
      --space: 4px;
      padding-inline: 8px;
    }

    .winner {
      margin-inline: min(5px, 12%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .row, .month, .bar {
      animation: none;
      transition: none;
    }
  }
</style>
