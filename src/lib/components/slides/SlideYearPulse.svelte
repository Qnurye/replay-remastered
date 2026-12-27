<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import { artworkThumb } from '../../api/apple-artwork';
  import { canonical } from '../../catalog-name';
  import type { ReplayReport, SlideTintHandler } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { hasYearShape, monthlySongs, monthStory, peakMonth } from '../../listening-insights';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import GlassPanel from '../../ui/GlassPanel.svelte';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import MonthTicks from '../../ui/MonthTicks.svelte';
  import { leaderNames, monthlyWinners } from '../../monthly-leaders';
  import { monthlySpotlights, type MonthlySpotlight } from '../../monthly-spotlight';
  import { prefersReducedMotion } from '../../motion/reduced-motion';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { monthName } from '../../i18n/listening-copy';
  import { monthNote } from '../../i18n/listening-notes';
  import { usePagePoster } from '../../poster/page';
  import { yearPulsePoster } from '../../poster/pages/charts';

  interface Props {
    report: ReplayReport;
    onTintOverride?: SlideTintHandler;
  }

  let { report, onTintOverride }: Props = $props();

  const MIN_LEVEL = 0.03;

  const shape = $derived(hasYearShape(report.insights) ? report.insights : null);
  const peak = $derived(shape && peakMonth(shape));
  const highlights = $derived(monthlySongs(report.portrait.pulse.monthly, report.analysis.tracks, shape ?? undefined));
  const winners = $derived(monthlyWinners(report.analysis.tracks, report.portrait.pulse.monthly));
  const leaders = $derived(leaderNames(winners));
  const spotlights = $derived(monthlySpotlights(winners, highlights));
  const hasArtist = $derived(leaders.some(month => month.artist));
  const hasAlbum = $derived(leaders.some(month => month.album));
  const selectable = $derived(spotlights.flatMap((winner, month) => winner ? [month] : []));
  const levels = $derived.by(() => {
    if (!shape) return [];
    const loudest = Math.max(...shape.monthlyMs);
    return shape.monthlyMs.map(ms => ms > 0 ? Math.max(MIN_LEVEL, ms / loudest) : 0);
  });
  const headline = $derived(report.portrait.cues['year-pulse']!.line);
  const story = $derived(shape && peak !== null ? monthStory(shape.monthlyMs, peak, highlights.has(peak)) : null);

  const defaultMonth = $derived(peak !== null && spotlights[peak] ? peak : selectable.at(-1) ?? null);
  let picked = $state<number | null>(null);
  const activeMonth = $derived(picked !== null && spotlights[picked] ? picked : defaultMonth);
  const active = $derived(activeMonth === null ? undefined : highlights.get(activeMonth));
  const note = $derived(story ? monthNote(story, i18n.locale) : undefined);
  const hideNote = $derived(story?.kind === 'song' && activeMonth !== peak);

  usePagePoster('year-pulse', page => {
    const month = activeMonth ?? peak;
    if (month === null) return;
    yearPulsePoster(page, {
      headline, note: hideNote ? undefined : note, levels, peak, month,
      ms: shape?.monthlyMs[month], leader: leaders[month], highlights, spotlights,
    });
  });

  const activeMatch = $derived.by(() => {
    const song = active;
    if (!song) return;
    const tracks = report.portrait.tracks;
    const exact = song.id && tracks.find(track => track.id === song.id);
    if (exact) return exact;
    const matches = tracks.filter(track =>
      canonical(track.name) === canonical(song.name) && canonical(track.artistName) === canonical(song.artistName));
    if (matches.length === 1) return matches[0];
  });

  let timeline = $state<HTMLElement>();
  let scrub: { left: number; width: number; moved: boolean } | null = null;

  $effect(() => () => onTintOverride?.(null));

  $effect(() => {
    const art = active?.artwork ?? (activeMonth !== null && spotlights[activeMonth]?.artwork);
    onTintOverride?.(art ? buildSlidePalette(art) : null, activeMatch);
  });

  $effect(() => {
    const card = timeline?.querySelector<HTMLElement>(`[data-month="${activeMonth}"]`);
    if (!timeline || !card) return;
    timeline.scrollTo({
      left: card.offsetLeft - (timeline.clientWidth - card.offsetWidth) / 2,
      behavior: picked === null || prefersReducedMotion() ? 'instant' : 'smooth',
    });
  });

  function select(month: number) {
    if (spotlights[month]) picked = month;
  }

  function beginScrub(event: PointerEvent & { currentTarget: HTMLElement }) {
    event.stopPropagation();
    if (!event.isPrimary || event.button !== 0) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    scrub = { left, width, moved: false };
  }

  function scrubTo(event: PointerEvent) {
    if (!scrub?.width) return;
    const month = Math.min(11, Math.max(0, Math.floor((event.clientX - scrub.left) / scrub.width * 12)));
    if (month === activeMonth || !spotlights[month]) return;
    scrub.moved = true;
    select(month);
  }

  function endScrub(event: PointerEvent) {
    if (!scrub?.moved) scrubTo(event);
    scrub = null;
  }

  function cancelScrub() {
    scrub = null;
  }

  function step(event: KeyboardEvent) {
    if (activeMonth === null || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
    event.preventDefault();
    event.stopPropagation();
    const index = selectable.indexOf(activeMonth);
    const next = selectable[Math.max(0, Math.min(selectable.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)))];
    if (next === undefined) return;
    select(next);
    timeline?.querySelector<HTMLElement>(`[data-month="${next}"]`)?.focus({ preventScroll: true });
  }

  const monthLabel = (month: number) => {
    const song = highlights.get(month);
    const minutes = shape && Math.round(shape.monthlyMs[month] / 60000);
    const duration = minutes ? i18n.t('facts.minutesUnit', { value: minutes }) : '';
    const parts = [monthName(month, i18n.locale), duration, song?.name, leaders[month].artist, leaders[month].album];
    return catalogLabel(parts.filter(Boolean).join(', '));
  };
  const stop = (event: Event) => event.stopPropagation();
</script>

{#snippet arrow()}
  <svg viewBox="0 0 12 12" width="16" height="16" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
  </svg>
{/snippet}

{#snippet spotlight({ kind, name, artistName, artwork }: MonthlySpotlight, month: number)}
  {@const lang = catalogLang(i18n.locale, name, artistName)}
  {@const label = catalogLabel(name)}
  <span class="month-label">{i18n.month(month + 1)}</span>
  <span class="month" class:is-active={month === activeMonth}>
    {#if artwork}
      <img class="month-cover" src={artworkThumb(artwork.url)} alt="" width="80" height="80" loading="lazy" decoding="async" draggable="false" style:background={normalizeHex(artwork.bgColor)} />
    {:else}
      <span class="month-cover is-initial" aria-hidden="true">{Array.from(label)[0]}</span>
    {/if}
  </span>
  <span class="winner" {lang}>{kind === 'song' ? i18n.quote(label) : label}</span>
  {#if kind !== 'song'}
    <span class="winner-detail">{i18n.t(kind === 'artist' ? 'pulse.artist' : 'pulse.album')}</span>
  {:else if artistName}
    <span class="winner-detail" {lang}>{catalogLabel(artistName)}</span>
  {/if}
{/snippet}

<InsightSlide {headline} {note} {hideNote}>
  {#snippet children(headingId)}
    <div class="body">
      {#if shape}
        <figure class="chart">
          <div
            class="bars"
            role="img"
            aria-labelledby={headingId}
            data-interactive={selectable.length ? '' : undefined}
            data-gesture={selectable.length ? 'month-rail' : undefined}
            onpointerdown={selectable.length ? beginScrub : undefined}
            onpointermove={scrubTo}
            onpointerup={endScrub}
            {@attach interruptDrag(cancelScrub)}
            onpointerleave={cancelScrub}
          >
            {#each levels as level, month (month)}
              <span class="column" class:is-active={month === activeMonth} class:is-selectable={Boolean(spotlights[month])}>
                <span class="bar" class:is-peak={month === peak} style:--level={level} style:--delay={`${month * 40}ms`}></span>
              </span>
            {/each}
          </div>
          <MonthTicks at={month => (month + 0.5) / 12} />
        </figure>
      {/if}

      {#if selectable.length}
        <div
          bind:this={timeline}
          class="timeline"
          role="radiogroup"
          aria-labelledby={headingId}
          tabindex="-1"
          data-local-drag
          onkeydown={step}
        >
          {#each spotlights as winner, month (month)}
            {#if winner}
              <button
                data-action="month-select"
                type="button"
                class="card"
                class:is-active={month === activeMonth}
                role="radio"
                aria-checked={month === activeMonth}
                aria-label={monthLabel(month)}
                tabindex={month === activeMonth ? 0 : -1}
                data-month={month}
                data-interactive
                onclick={() => select(month)}
              >
                {@render spotlight(winner, month)}
              </button>
            {/if}
          {/each}
        </div>
      {/if}

      {#if activeMonth !== null}
        {@const leader = leaders[activeMonth]}
        {@const title = i18n.t('pulse.monthTop', { month: monthName(activeMonth, i18n.locale) })}
        <GlassPanel as="section" label={title}>
          <div class="month-result" style:--result-height={hasArtist && hasAlbum ? '169px' : hasArtist || hasAlbum ? '143px' : undefined} aria-live="polite" aria-atomic="true">
            {#if active}
              {@const song = active}
              {@const songTitle = catalogLabel(song.name)}
              <div class="readout">
                <img
                  class="readout-cover"
                  src={song.artwork.url}
                  alt={catalogLabel(song.albumName)}
                  width="56"
                  height="56"
                  decoding="async"
                  style:background={normalizeHex(song.artwork.bgColor)}
                  use:dropFromRibbon={{ rank: activeMatch?.rank ?? 1, hex: song.artwork.bgColor, disabled: picked !== null || !activeMatch }}
                />
                <div class="readout-text">
                  <span class="caption"><RollingNumber value={title} /></span>
                  <span class="title" lang={catalogLang(i18n.locale, song.name, song.artistName)} title={songTitle}>{i18n.quote(songTitle)}</span>
                  {#if song.artistName}
                    <span class="artist" lang={catalogLang(i18n.locale, song.name, song.artistName)}>{catalogLabel(song.artistName)}</span>
                  {/if}
                </div>
                <a
                  data-action="song-link"
                  class="readout-link"
                  {...appleMusicLink(song.appleMusicUrl)}
                  aria-label={`${i18n.t('common.appleMusic')}: ${songTitle}`}
                  data-interactive
                  onpointerdown={stop}
                >
                  <span>{i18n.t('common.appleMusic')}</span>
                  {@render arrow()}
                </a>
              </div>
            {:else}
              <div class="readout">{title}</div>
            {/if}
            {#if leader.artist || leader.album}
              <dl class="leaders">
                {#if leader.artist}
                  {@const artistName = catalogLabel(leader.artist)}
                  <dt>{i18n.t('pulse.artist')}</dt>
                  <dd lang={catalogLang(i18n.locale, leader.artist)} title={artistName}>{artistName}</dd>
                {/if}
                {#if leader.album}
                  {@const albumName = catalogLabel(leader.album)}
                  <dt>{i18n.t('pulse.album')}</dt>
                  <dd lang={catalogLang(i18n.locale, leader.album)} title={albumName}>{albumName}</dd>
                {/if}
              </dl>
            {/if}
          </div>
        </GlassPanel>
      {/if}
    </div>
  {/snippet}
</InsightSlide>

<style>
  .body {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 18px;
    container-type: inline-size;
  }

  .chart {
    margin: 0;
  }

  .column,
  .card {
    --month-radius: var(--radius-sm);
    --month-inset: clamp(4px, 1.7cqi, 7px);
    --mark-radius: max(0px, calc(var(--month-radius) - var(--month-inset)));
  }

  .bars {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 2px;
    height: clamp(72px, 14svh, 132px);
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }

  .column {
    position: relative;
    isolation: isolate;
    display: block;
    min-width: 0;
    height: 100%;
  }

  .column.is-selectable {
    cursor: pointer;
  }

  .column,
  .month {
    border-radius: var(--month-radius);
    transition: background-color 180ms var(--ease-editorial);
  }

  .column.is-active,
  .month.is-active {
    background-color: color-mix(in srgb, currentColor 12%, transparent);
  }

  .bar {
    position: absolute;
    inset-inline: var(--month-inset);
    bottom: var(--month-inset);
    height: calc((100% - 2 * var(--month-inset)) * var(--level));
    border-radius: var(--mark-radius);
    background: color-mix(in srgb, var(--text-primary) 30%, transparent);
    transform-origin: 50% 100%;
    animation: bar-in 640ms var(--ease-editorial) var(--delay) both;
  }

  .bar.is-peak {
    background: var(--text-primary);
  }

  @keyframes bar-in {
    from {
      opacity: 0;
      transform: scaleY(0);
    }
  }

  .timeline {
    position: relative;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    touch-action: pan-x pan-y;
    outline: none;
  }

  .timeline::-webkit-scrollbar {
    display: none;
  }

  .card {
    flex: 0 0 clamp(90px, 28cqi, 112px);
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: start;
    -webkit-tap-highlight-color: transparent;
    cursor: pointer;
  }

  .card:focus-visible {
    outline: none;
  }

  .card:focus-visible .month {
    outline: 2px solid var(--text-primary);
    outline-offset: -2px;
  }

  .month {
    display: block;
    padding: var(--month-inset);
  }

  .month-cover {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 1;
    border-radius: var(--mark-radius);
    object-fit: cover;
    pointer-events: none;
  }

  .month-cover.is-initial {
    display: grid;
    place-items: center;
    background: color-mix(in srgb, currentColor 12%, transparent);
    font: 500 28px/1 var(--font-ui);
  }

  .month-label,
  .winner,
  .winner-detail {
    overflow: hidden;
    margin-inline: var(--month-inset);
    font-family: var(--font-ui);
  }

  .month-label,
  .winner-detail {
    font-size: 12px;
    line-height: 17px;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-secondary);
  }

  .card.is-active .month-label {
    font-weight: 600;
    color: var(--text-primary);
  }

  .winner {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 13px;
    font-weight: 500;
    line-height: 17px;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .month-result {
    min-height: var(--result-height, 100px);
    padding-inline: 14px;
  }

  .leaders {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-content: start;
    align-items: center;
    gap: 6px 16px;
    margin: 0;
    padding: 10px 0 12px;
    font-size: 13px;
    line-height: 20px;
  }

  .leaders dt {
    color: var(--text-muted);
  }

  .leaders dd {
    color: var(--text-primary);
    margin: 0;
    text-align: end;
    font-weight: 500;
  }

  .leaders dd,
  .artist {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .readout {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    height: 100px;
  }

  .readout-cover {
    display: block;
    width: 56px;
    height: 56px;
    margin-inline-end: 12px;
    border-radius: var(--sleeve-radius);
    object-fit: cover;
  }

  .readout-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .caption {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-weight: 550;
    font-size: 16px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .artist {
    font-size: 12px;
    line-height: 1.4;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .readout-link {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
    min-width: 44px;
    min-height: 44px;
    padding-inline-start: 12px;
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.02em;
    white-space: nowrap;
    color: var(--text-primary);
    transition: opacity 160ms ease;
  }

  .readout-link[aria-disabled='true'] {
    opacity: 0.4;
  }

  .readout-link[href]:active {
    opacity: 0.65;
  }

  .readout-link:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: -2px;
  }

  @container (max-width: 390px) {
    .readout-link span {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: none;
    }

    .column,
    .month,
    .readout-link {
      transition: none;
    }
  }

  @media (max-width: 719px) {
    .timeline {
      --bleed: clamp(16px, 5vw, 24px);
      margin-inline: calc(-1 * var(--bleed));
      padding-inline: var(--bleed);
    }
  }

  @media (min-width: 720px) {
    .bars {
      height: clamp(112px, 20dvh, 200px);
    }
  }
</style>
