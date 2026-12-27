<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import { canonical } from '../../catalog-name';
  import type { ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { hasYearShape, monthlySongs, monthStory, peakMonth } from '../../listening-insights';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import GlassPanel from '../../ui/GlassPanel.svelte';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import MonthTicks from '../../ui/MonthTicks.svelte';
  import { monthlyLeaders } from '../../monthly-leaders';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { monthName } from '../../i18n/listening-copy';
  import { monthNote } from '../../i18n/listening-notes';
  import { usePagePoster } from '../../poster/page';
  import { yearPulsePoster } from '../../poster/pages/charts';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const MIN_LEVEL = 0.03;

  const shape = $derived(hasYearShape(report.insights) ? report.insights : null);
  const peak = $derived(shape && peakMonth(shape));
  const highlights = $derived(monthlySongs(report.portrait.pulse.monthly, report.analysis.tracks, shape ?? undefined));
  const leaders = $derived(monthlyLeaders(report.analysis.tracks, report.portrait.pulse.monthly));
  const hasArtist = $derived(leaders.some(month => month.artist));
  const hasAlbum = $derived(leaders.some(month => month.album));
  const selectable = $derived([...highlights.keys()].sort((a, b) => a - b));
  const levels = $derived.by(() => {
    if (!shape) return [];
    const loudest = Math.max(...shape.monthlyMs);
    return shape.monthlyMs.map(ms => ms > 0 ? Math.max(MIN_LEVEL, ms / loudest) : 0);
  });
  const headline = $derived(report.portrait.cues['year-pulse']!.line);
  const story = $derived(shape && peak !== null ? monthStory(shape.monthlyMs, peak, highlights.has(peak)) : null);

  const defaultMonth = $derived(peak !== null && highlights.has(peak) ? peak : selectable.at(-1) ?? null);
  let picked = $state<number | null>(null);
  const activeMonth = $derived(picked !== null && highlights.has(picked) ? picked : defaultMonth);
  const active = $derived(activeMonth === null ? undefined : highlights.get(activeMonth));
  const note = $derived(story ? monthNote(story, i18n.locale) : undefined);
  const hideNote = $derived(story?.kind === 'song' && activeMonth !== peak);

  usePagePoster('year-pulse', page => {
    const month = activeMonth ?? peak;
    if (month === null) return;
    yearPulsePoster(page, {
      headline, note: hideNote ? undefined : note, levels, peak, month,
      ms: shape?.monthlyMs[month], leader: leaders[month], highlights, selectable,
    });
  });

  const activeMatch = $derived.by(() => {
    const song = active;
    if (picked !== null || !song) return null;
    const tracks = report.portrait.tracks;
    return tracks.find(track => track.id === song.id)
      ?? tracks.find(track => canonical(track.name) === canonical(song.name) && canonical(track.artistName) === canonical(song.artistName))
      ?? null;
  });

  let rail = $state<HTMLElement>();
  let scrub: { left: number; width: number; moved: boolean } | null = null;

  $effect(() => () => onTintOverride?.(null));

  function tint() {
    const artwork = active?.artwork;
    if (artwork) onTintOverride?.(buildSlidePalette(artwork));
  }

  function select(month: number, settle = true) {
    if (!highlights.has(month)) return;
    picked = month;
    if (settle) tint();
  }

  function beginScrub(event: PointerEvent) {
    event.stopPropagation();
    if (!rail || !event.isPrimary || event.button !== 0) return;
    const box = rail.getBoundingClientRect();
    scrub = { left: box.left, width: box.width, moved: false };
  }

  function moveScrub(event: PointerEvent) {
    if (!scrub || !scrub.width) return;
    const month = Math.min(11, Math.max(0, Math.floor((event.clientX - scrub.left) / scrub.width * 12)));
    if (month === activeMonth || !highlights.has(month)) return;
    scrub.moved = true;
    select(month, false);
  }

  function endScrub() {
    if (scrub?.moved) {
      tint();
      if (rail?.contains(document.activeElement)) {
        rail.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
      }
    }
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
    rail?.querySelector<HTMLElement>(`[data-month="${next}"]`)?.focus();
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

<InsightSlide {headline} {note} {hideNote}>
  {#snippet children(headingId)}
    <div class="body">
      {#if shape}
        <figure class="chart">
          <div
            bind:this={rail}
            class="bars"
            role={selectable.length ? 'radiogroup' : 'img'}
            aria-labelledby={headingId}
            tabindex="-1"
            data-interactive={selectable.length ? '' : undefined}
            data-gesture={selectable.length ? 'month-rail' : undefined}
            onpointerdown={selectable.length ? beginScrub : undefined}
            onpointermove={moveScrub}
            onpointerup={endScrub}
            {@attach interruptDrag(endScrub)}
            onpointerleave={endScrub}
            onkeydown={step}
          >
            {#each levels as level, month (month)}
              {#if highlights.has(month)}
                <button
                  data-action="month-select"
                  type="button"
                  class="column"
                  class:is-active={month === activeMonth}
                  role="radio"
                  aria-checked={month === activeMonth}
                  aria-label={monthLabel(month)}
                  tabindex={month === activeMonth ? 0 : -1}
                  data-month={month}
                  onclick={() => select(month)}
                >
                  <span class="bar" class:is-peak={month === peak} style:--level={level} style:--delay={`${month * 40}ms`}></span>
                </button>
              {:else}
                <span class="column">
                  <span class="bar" class:is-peak={month === peak} style:--level={level} style:--delay={`${month * 40}ms`}></span>
                </span>
              {/if}
            {/each}
          </div>
          <MonthTicks at={month => (month + 0.5) / 12} />
        </figure>
      {:else if selectable.length}
        <div class="covers" role="radiogroup" aria-labelledby={headingId} tabindex="-1" bind:this={rail} onkeydown={step}>
          {#each selectable as month (month)}
            {@const song = highlights.get(month)!}
            <button
              data-action="month-select"
              type="button"
              class="month"
              class:is-active={month === activeMonth}
              role="radio"
              aria-checked={month === activeMonth}
              aria-label={monthLabel(month)}
              tabindex={month === activeMonth ? 0 : -1}
              data-month={month}
              data-interactive
              onclick={() => select(month)}
            >
              <img class="month-cover" src={song.artwork.url} alt="" width="48" height="48" loading="lazy" decoding="async" draggable="false" style:background={normalizeHex(song.artwork.bgColor)} />
              <span class="month-label">{i18n.month(month + 1)}</span>
            </button>
          {/each}
        </div>
      {/if}

      {#if active && activeMonth !== null}
        {@const song = active}
        {@const songTitle = catalogLabel(song.name)}
        {@const leader = leaders[activeMonth]}
        <GlassPanel as="section" label={i18n.t('pulse.monthTop', { month: monthName(activeMonth, i18n.locale) })}>
          <div class="month-result" style:--result-height={hasArtist && hasAlbum ? '169px' : hasArtist || hasAlbum ? '143px' : undefined} aria-live="polite" aria-atomic="true">
            <div class="readout">
              <img
                class="readout-cover"
                src={song.artwork.url}
                alt={catalogLabel(song.albumName)}
                width="56"
                height="56"
                decoding="async"
                style:background={normalizeHex(song.artwork.bgColor)}
                use:dropFromRibbon={{ rank: activeMatch?.rank ?? 1, hex: song.artwork.bgColor, disabled: !activeMatch }}
              />
              <div class="readout-text">
                <span class="caption"><RollingNumber value={i18n.t('pulse.monthTop', { month: monthName(activeMonth, i18n.locale) })} /></span>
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
            {#if hasArtist || hasAlbum}
              <dl class="leaders">
                {#if leader.artist}
                  {@const artistName = catalogLabel(leader.artist)}
                  <dt>{i18n.t('slide04.topArtist')}</dt>
                  <dd lang={catalogLang(i18n.locale, leader.artist)} title={artistName}>{artistName}</dd>
                {/if}
                {#if leader.album}
                  {@const albumName = catalogLabel(leader.album)}
                  <dt>{i18n.t('slide04.topAlbum')}</dt>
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
  .month {
    --month-radius: var(--radius-sm);
    --month-inset: clamp(4px, 1.7cqi, 7px);
    --mark-radius: max(0px, calc(var(--month-radius) - var(--month-inset)));
    border-radius: var(--month-radius);
  }

  .bars {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 2px;
    height: clamp(116px, 25svh, 220px);
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    outline: none;
  }

  .column {
    position: relative;
    isolation: isolate;
    display: block;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  span.column {
    cursor: default;
  }

  .column,
  .month {
    transition: background-color 180ms var(--ease-editorial);
  }

  .column.is-active,
  .month.is-active {
    background-color: color-mix(in srgb, currentColor 12%, transparent);
  }

  .column:focus-visible,
  .month:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: -2px;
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

  .covers {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 4px;
    margin: 0 -6px;
    outline: none;
  }

  .month {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    min-width: 0;
    padding: var(--month-inset);
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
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

  .month-label {
    font-family: var(--font-ui);
    font-size: 10px;
    line-height: 1;
    white-space: nowrap;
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

  @media (min-width: 720px) {
    .bars {
      height: clamp(180px, 32dvh, 260px);
    }
  }
</style>
