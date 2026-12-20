<script lang="ts">
  import type { Control } from '../../interaction-fields';
  import type { MonthlyHighlight, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { animateDetails } from '../../motion/animate-details';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { fitReading } from '../../ui/reading-layout';
  import { liquidGlass } from '../../ui/liquid-glass';
  import { i18n } from '../../i18n/store.svelte';
  import type { Locale } from '../../i18n';
  import { trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const RETURNING_ARTIST_LIMIT = 4;
  const ROTATION_LIMIT = 4;
  const LABEL_LIMIT = 3;
  const LABEL_STACK = 3;
  const ORIGIN_LIMIT = 4;
  const QUALITY_LABELS: Record<Locale, Record<'hires' | 'lossless' | 'atmos', string>> = {
    zh: { hires: '高解析度无损', lossless: '无损', atmos: '杜比全景声' },
    'zh-TW': { hires: '高解析度無損', lossless: '無損', atmos: '杜比全景聲' },
    en: { hires: 'Hi-Res Lossless', lossless: 'Lossless', atmos: 'Dolby Atmos' },
    ja: { hires: 'ハイレゾロスレス', lossless: 'ロスレス', atmos: 'ドルビーアトモス' },
    ko: { hires: '고해상도 무손실', lossless: '무손실', atmos: 'Dolby Atmos' },
    fr: { hires: 'Lossless Haute Résolution', lossless: 'Lossless', atmos: 'Dolby Atmos' },
    es: { hires: 'Lossless de alta resolución', lossless: 'Lossless', atmos: 'Dolby Atmos' },
  };

  const canonical = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

  const pulse = $derived(report.portrait.pulse);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const totalTracks = $derived(tracks.length || report.summaryCounts.songs);
  const ribbonTotal = $derived(report.colorRibbon.length || tracks.length);

  const months = $derived([...pulse.monthly].sort((a, b) => a.month - b.month));
  const showMonths = $derived(months.length >= 2);
  const signals = $derived(pulse.signals);
  const showSignals = $derived(signals.ratingsAvailable || signals.libraryAvailable);
  const previous = $derived(pulse.previousYear);
  const rotation = $derived(pulse.recentRotation.slice(0, ROTATION_LIMIT));
  const craft = $derived(report.portrait.craft);
  const labels = $derived(craft.labels.slice(0, LABEL_LIMIT));
  const origins = $derived(craft.origins.slice(0, ORIGIN_LIMIT));
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const qualities = $derived.by(() => {
    const { trackedCount, hiResCount, losslessCount, atmosCount } = craft.audioQuality;
    if (trackedCount <= 0) return [];
    const labelsFor = QUALITY_LABELS[i18n.locale];
    return [
      { key: 'hires' as const, count: hiResCount },
      { key: 'lossless' as const, count: losslessCount },
      { key: 'atmos' as const, count: atmosCount },
    ]
      .filter((entry) => entry.count > 0)
      .map((entry) => ({ ...entry, label: labelsFor[entry.key], share: percent(entry.count / trackedCount) }));
  });
  const regionNames = $derived.by(() => {
    try {
      const tag = i18n.locale === 'zh' ? 'zh-Hans' : i18n.locale === 'zh-TW' ? 'zh-Hant' : i18n.meta.htmlLang;
      return new Intl.DisplayNames([tag], { type: 'region' });
    } catch {
      return null;
    }
  });
  const regionName = (code: string, fallback: string) => {
    if (!regionNames || !/^[A-Za-z]{2}$/.test(code)) return fallback;
    try {
      return regionNames.of(code.toUpperCase()) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const songTitle = (name: string) => i18n.quote(name);
  const chronicle = $derived(
    craft.multiYear.length >= 2
      ? [...craft.multiYear]
          .sort((a, b) => a.year - b.year)
          .map((entry) => ({ year: entry.year, name: entry.topArtistName ?? entry.topSongName ?? null }))
      : [],
  );
  const showCraft = $derived(labels.length > 0 || origins.length > 0 || qualities.length > 0 || chronicle.length > 0);
  const hasDetails = $derived(Boolean(showSignals || previous || rotation.length || showCraft));
  const firstDetail = $derived(showMonths ? null : showSignals ? 'signals' : previous ? 'previous' :
    rotation.length ? 'rotation' : labels.length ? 'labels' : origins.length ? 'origins' : qualities.length ? 'quality' : 'chronicle');

  const defaultMonth = $derived(
    [...months].reverse().find((entry) => entry.topSong)?.month ?? months[months.length - 1]?.month ?? null,
  );
  let pickedMonth = $state<number | null>(null);
  let touched = $state(false);
  let scrubbing = false;

  const activeMonth = $derived<MonthlyHighlight | undefined>(
    months.find((entry) => entry.month === (pickedMonth ?? defaultMonth)),
  );

  $effect(() => {
    const artwork = activeMonth?.topSong?.artwork;
    if (artwork) onTintOverride?.(buildSlidePalette(artwork));
  });

  $effect(() => () => onTintOverride?.(null));

  function annualMatch(song: MonthlyHighlight['topSong']): RankedSong | null {
    if (!song) return null;
    return (
      tracks.find((track) => track.id === song.id) ??
      tracks.find(
        (track) =>
          canonical(track.name) === canonical(song.name) && canonical(track.artistName) === canonical(song.artistName),
      ) ??
      null
    );
  }

  const activeMatch = $derived(annualMatch(activeMonth?.topSong));

  const unloved = $derived(signals.ratingsAvailable ? trackAt(report, signals.highestUnlovedRank) : null);
  const returningArtists = $derived(previous ? previous.returningArtists.slice(0, RETURNING_ARTIST_LIMIT) : []);

  function pickMonth(month: number) {
    touched = true;
    pickedMonth = month;
  }

  function monthAt(x: number, y: number): number | null {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-month]');
    const value = target ? Number(target.dataset.month) : NaN;
    return Number.isFinite(value) ? value : null;
  }

  function handlePointerDown(event: PointerEvent) {
    event.stopPropagation();
    scrubbing = true;
  }

  function handlePointerMove(event: PointerEvent) {
    if (!scrubbing) return;
    const month = monthAt(event.clientX, event.clientY);
    if (month !== null && month !== activeMonth?.month) pickMonth(month);
  }

  function endScrub() {
    scrubbing = false;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!activeMonth || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
    event.preventDefault();
    event.stopPropagation();
    const index = months.findIndex((entry) => entry.month === activeMonth.month);
    const next = months[Math.max(0, Math.min(months.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)))];
    if (!next) return;
    pickMonth(next.month);
    const node = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-month="${next.month}"]`);
    node?.focus();
  }

  const stop = (event: Event) => event.stopPropagation();
</script>

{#snippet arrow()}
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
  </svg>
{/snippet}

{#snippet summary(control: Control, title: string, value: string)}
  <summary data-action={control} class="label" data-interactive {@attach animateDetails}>
    <span>{title}</span>
    <span class="hint">{value}</span>
    <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
      <path d="M1 1.5L6 6.5L11 1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </summary>
{/snippet}

<article class="slide">
  <div class="overview">
    <header class="hero">
      <h1 class="hero-title">{i18n.t('pulse.kicker')}</h1>
    </header>

    {#if showMonths}
      <section class="block" aria-labelledby="pulse-months">
        <h2 class="label" id="pulse-months">{i18n.t('pulse.monthlyTitle')}</h2>
        <div
          class="months"
          role="radiogroup"
          aria-label={i18n.t('pulse.monthlyTitle')}
          tabindex="-1"
          data-interactive
          data-gesture="month-rail"
          onpointerdown={handlePointerDown}
          onpointermove={handlePointerMove}
          onpointerup={endScrub}
          onpointercancel={endScrub}
          onpointerleave={endScrub}
          onkeydown={handleKeydown}
        >
          {#each months as entry (entry.month)}
            {@const isActive = entry.month === activeMonth?.month}
            <button
              data-action="month-select"
              type="button"
              class="month"
              class:is-active={isActive}
              class:is-empty={!entry.topSong}
              role="radio"
              aria-checked={isActive}
              aria-label={entry.topSong
                ? `${i18n.t('pulse.monthTop', { month: i18n.month(entry.month) })}, ${entry.topSong.name}`
                : i18n.month(entry.month)}
              tabindex={isActive ? 0 : -1}
              data-month={entry.month}
              data-interactive
              onclick={() => pickMonth(entry.month)}
            >
              {#if entry.topSong}
                <img
                  class="month-cover"
                  src={entry.topSong.artwork.url}
                  alt=""
                  width="48"
                  height="48"
                  loading="lazy"
                  decoding="async"
                  draggable="false"
                  style={`background: ${normalizeHex(entry.topSong.artwork.bgColor)}`}
                />
              {:else}
                <span class="month-cover month-swatch" aria-hidden="true"></span>
              {/if}
              <span class="month-label tabular">{i18n.month(entry.month)}</span>
            </button>
          {/each}
        </div>

        {#if activeMonth}
          {#key activeMonth.month}
            <div class="readout" aria-live="polite" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
              {#if activeMonth.topSong}
                {@const song = activeMonth.topSong}
                <img
                  class="readout-cover"
                  src={song.artwork.url}
                  alt={song.albumName}
                  width="56"
                  height="56"
                  decoding="async"
                  style={`background: ${normalizeHex(song.artwork.bgColor)}`}
                  use:dropFromRibbon={{
                    rank: activeMatch?.rank ?? 1,
                    total: ribbonTotal,
                    hex: song.artwork.bgColor,
                    disabled: touched || !activeMatch,
                  }}
                />
                <div class="readout-text">
                  <span class="type">{i18n.t('pulse.monthTop', { month: i18n.month(activeMonth.month) })}</span>
                  <span class="value" {@attach node => fitReading(node, i18n.locale, '', 'title')}>{songTitle(song.name)}</span>
                  <span class="meta">
                    <span class="meta-artist">{song.artistName}</span>
                    {#if activeMatch}
                      <span class="badge tabular">{i18n.t('pulse.annualRank', { rank: activeMatch.rank })}</span>
                    {/if}
                  </span>
                </div>
                <a
                  data-action="song-link"
                  class="readout-link"
                  href={song.appleMusicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${i18n.t('common.appleMusic')}: ${song.name}`}
                  data-interactive
                  onpointerdown={stop}
                  use:liquidGlass={{ variant: 'pill' }}
                >
                  {@render arrow()}
                  <span>{i18n.t('common.appleMusic')}</span>
                </a>
              {:else if activeMonth.topArtist}
                <span class="readout-cover month-swatch" aria-hidden="true"></span>
                <div class="readout-text">
                  <span class="type">{i18n.month(activeMonth.month)}</span>
                  <span class="value">{activeMonth.topArtist.name}</span>
                </div>
              {:else}
                <span class="readout-cover month-swatch" aria-hidden="true"></span>
                <div class="readout-text">
                  <span class="type">{i18n.month(activeMonth.month)}</span>
                </div>
              {/if}
            </div>
          {/key}
        {/if}
      </section>
    {/if}
  </div>

  {#if hasDetails}
    <div class="details" {@attach node => fitReading(node, i18n.locale, '.row-title, .row-meta, .newcomer-name, .label-name', 'title')}>
      {#if showSignals}
        <details class="block" open={firstDetail === 'signals'}>
          {@render summary('pulse-library', i18n.t('pulse.libraryTitle'), `${signals.libraryAvailable ? signals.inLibraryRanks.length : signals.lovedRanks.length} / ${totalTracks}`)}
          <dl class="stats">
            {#if signals.ratingsAvailable}
              <div class="stat" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
                <dt class="type">{i18n.t('pulse.loved')}</dt>
                <dd class="stat-value tabular">{signals.lovedRanks.length}<span class="stat-of">/ {totalTracks}</span></dd>
              </div>
            {/if}
            {#if signals.libraryAvailable}
              <div class="stat" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
                <dt class="type">{i18n.t('pulse.inLibrary')}</dt>
                <dd class="stat-value tabular">{signals.inLibraryRanks.length}<span class="stat-of">/ {totalTracks}</span></dd>
              </div>
            {/if}
          </dl>
          {#if unloved}
            <a
              data-action="song-link"
              class="row highlight"
              href={unloved.appleMusicUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-interactive
              onpointerdown={stop}
              use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}
            >
              <img
                class="thumb"
                src={unloved.artwork.url}
                alt=""
                width="40"
                height="40"
                loading="lazy"
                decoding="async"
                style={`background: ${normalizeHex(unloved.artwork.bgColor)}`}
              />
              <span class="row-text">
                <span class="type">{i18n.t('pulse.unlovedHighest')}</span>
                <span class="row-title">{songTitle(unloved.name)}</span>
                <span class="row-meta">{unloved.artistName}</span>
              </span>
              <span class="badge tabular">{i18n.t('pulse.annualRank', { rank: unloved.rank })}</span>
            </a>
          {/if}
        </details>
      {/if}

      {#if previous}
        <details class="block" open={firstDetail === 'previous'}>
          {@render summary('pulse-previous', i18n.t('pulse.vsPrevTitle', { year: previous.year }), i18n.t('slide05.songsCount', { count: previous.returningSongRanks.length }))}
          <dl class="stats">
            <div class="stat" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
              <dt class="type">{i18n.t('pulse.returningSongs')}</dt>
              <dd class="stat-value tabular">{previous.returningSongRanks.length}</dd>
            </div>
            <div class="stat" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
              <dt class="type">{i18n.t('pulse.returningArtists')}</dt>
              <dd class="stat-value tabular">{previous.returningArtists.length}</dd>
            </div>
          </dl>
          {#if returningArtists.length}
            <div class="familiar" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
              <span class="type">{i18n.t('pulse.familiar')}</span>
              <ul class="pills">
                {#each returningArtists as name (name)}
                  <li class="pill">{name}</li>
                {/each}
              </ul>
            </div>
          {/if}
          {#if previous.highestNewArtist}
            <p class="newcomer" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
              <span class="type">{i18n.t('pulse.highestNewArtist')}</span>
              <span class="newcomer-name">{previous.highestNewArtist}</span>
            </p>
          {/if}
        </details>
      {/if}

      {#if rotation.length}
        <details class="block" open={firstDetail === 'rotation'}>
          {@render summary('pulse-recent', i18n.t('pulse.recentTitle'), rotation[0].artistName)}
          <ul class="rotation">
            {#each rotation as item (item.id)}
              <li>
                <a
                  data-action="song-link"
                  class="row"
                  href={item.appleMusicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-interactive
                  onpointerdown={stop}
                >
                  <img
                    class="thumb"
                    src={item.artwork.url}
                    alt=""
                    width="40"
                    height="40"
                    loading="lazy"
                    decoding="async"
                    style={`background: ${normalizeHex(item.artwork.bgColor)}`}
                  />
                  <span class="row-text">
                    <span class="row-title">{item.name}</span>
                    <span class="row-meta">{item.artistName}</span>
                  </span>
                  <span class="badge tabular" class:is-outside={item.inAnnualRank === null}>
                    {item.inAnnualRank !== null
                      ? i18n.t('pulse.annualRank', { rank: item.inAnnualRank })
                      : i18n.t('pulse.outsideTop', { total: totalTracks })}
                  </span>
                </a>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

      {#if labels.length}
        <details class="block" open={firstDetail === 'labels'}>
          {@render summary('pulse-labels', i18n.t('pulse.labelsTitle'), labels[0].name)}
          <ol class="labels">
            {#each labels as label, index (label.name)}
              {@const stack = label.artworks.slice(0, LABEL_STACK)}
              <li class="label-row">
                <span class="label-rank tabular">{String(index + 1).padStart(2, '0')}</span>
                <span class="stack" aria-hidden="true">
                  {#each stack as url, layer}
                    <img class="stack-cover" src={url} alt="" width="36" height="36" loading="lazy" decoding="async" style={`--layer: ${layer}`} />
                  {:else}
                    <span class="stack-cover month-swatch"></span>
                  {/each}
                </span>
                <span class="label-name">{label.name}</span>
                <span class="label-count tabular">{i18n.t('pulse.itemsUnit', { count: label.count })}</span>
              </li>
            {/each}
          </ol>
        </details>
      {/if}

      {#if origins.length}
        <details class="block" open={firstDetail === 'origins'}>
          {@render summary('pulse-origins', i18n.t('pulse.originsTitle'), regionName(origins[0].code, origins[0].name))}
          <div class="origin-bar" aria-hidden="true">
            {#each origins as origin, index (origin.code)}
              <span class="origin-segment" style={`flex-grow: ${Math.max(origin.share, 0.02)}; --tone: ${index}`}></span>
            {/each}
          </div>
          <ul class="origins">
            {#each origins as origin, index (origin.code)}
              <li class="origin" style={`--tone: ${index}`}>
                <span class="origin-key" aria-hidden="true"></span>
                <span class="origin-name">{regionName(origin.code, origin.name)}</span>
                <span class="origin-share tabular">{percent(origin.share)}</span>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

      {#if qualities.length}
        <details class="block" open={firstDetail === 'quality'}>
          {@render summary('pulse-audio', i18n.t('pulse.audioTitle'), qualities[0].label)}
          <ul class="qualities" style={`--quality-count: ${qualities.length}`}>
            {#each qualities as quality (quality.key)}
              <li class="quality">
                <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                  {#if quality.key === 'atmos'}
                    <circle cx="10" cy="10" r="2" fill="currentColor" />
                    <path d="M6 6.5a5 5 0 0 0 0 7M14 6.5a5 5 0 0 1 0 7M3.5 4a8.5 8.5 0 0 0 0 12M16.5 4a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
                  {:else if quality.key === 'hires'}
                    <path d="M2.5 10h2l1.5-5 2.5 10 2.5-12 2.5 12 1.5-5h2.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
                  {:else}
                    <path d="M2.5 10c1.6-4 3.4-4 5 0s3.4 4 5 0 3.4-4 5 0" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
                  {/if}
                </svg>
                <span class="quality-share tabular">{quality.share}</span>
                <span class="type">{quality.label}</span>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

      {#if chronicle.length}
        <details class="block" open={firstDetail === 'chronicle'}>
          {@render summary('pulse-history', i18n.t('pulse.historyTitle'), `${chronicle[0].year}–${chronicle[chronicle.length - 1].year}`)}
          <ol class="chronicle">
            {#each chronicle as entry (entry.year)}
              <li class="era" class:is-current={entry.year === report.year}>
                <span class="era-year tabular">{entry.year}</span>
                <span class="era-track" aria-hidden="true">
                  <span class="era-node"></span>
                  <span class="era-line"></span>
                </span>
                {#if entry.name}
                  <span class="era-name">{entry.name}</span>
                {/if}
              </li>
            {/each}
          </ol>
        </details>
      {/if}
    </div>
  {:else if !showMonths}
    <p class="empty">{i18n.t('landing.connect')}</p>
  {/if}
</article>

<style>
  .slide {
    --card-fill: color-mix(in srgb, var(--text-primary) 5.5%, transparent);
    --card-raised: rgba(255, 255, 255, 0.11);
    --hairline: color-mix(in srgb, var(--text-primary) 10%, transparent);
    --chip-fill: color-mix(in srgb, var(--text-primary) 8%, transparent);
    --press-fill: color-mix(in srgb, var(--text-primary) 5%, transparent);
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    -webkit-tap-highlight-color: transparent;
  }

  .slide :is(summary, button, a, .block, .row, .month, .readout-link) {
    -webkit-tap-highlight-color: transparent;
  }

  .slide :is(summary, button, a):focus:not(:focus-visible) {
    outline: none;
  }

  :global([data-surface='light']) .slide {
    --card-fill: rgba(255, 255, 255, 0.45);
    --card-raised: rgba(255, 255, 255, 0.72);
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 2px 4px 6px;
  }

  .hero-title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(38px, 11.5vw, 48px);
    line-height: 1.02;
    letter-spacing: -0.015em;
    color: var(--text-primary);
    text-wrap: balance;
  }

  .block {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding: 14px 16px 16px;
    border: 0;
    border-radius: 20px;
    background: var(--card-fill);
  }

  .overview,
  .details {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  details.block {
    display: block;
    overflow: clip;
    padding-block: 0;
  }

  details[open] {
    padding-bottom: 16px;
  }

  details[open] > :not(summary) {
    margin-top: 12px;
  }

  details[open]:not([data-closing]) .hint {
    opacity: 0;
  }

  summary svg {
    transition: transform 280ms var(--ease-editorial);
  }

  details[open]:not([data-closing]) summary svg {
    transform: rotate(180deg);
  }

  summary.label {
    display: grid;
    grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px;
    min-height: 46px;
    margin-inline: -10px;
    padding: 8px 10px;
    border: 0;
    border-radius: 14px;
    background: transparent;
    outline: none;
    cursor: pointer;
    list-style: none;
    overflow-wrap: anywhere;
    appearance: none;
    -webkit-appearance: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--dur-micro) ease;
  }

  summary.label:active {
    background: var(--press-fill);
  }

  summary.label:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary::marker {
    content: '';
  }

  .hint {
    transition: opacity 160ms ease;
    text-align: right;
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 400;
  }

  .label {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.01em;
    color: var(--text-primary);
  }

  .type {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .months {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 4px;
    margin: 0 -6px;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    outline: none;
  }

  .month {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    min-width: 0;
    min-height: 44px;
    padding: 5px 4px 6px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--dur-micro) ease;
  }

  .month:hover {
    background: var(--chip-fill);
  }

  .month:active {
    background: var(--press-fill);
  }

  .month:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .month.is-active {
    background: var(--card-raised);
    box-shadow:
      inset 0 0.5px 0 rgba(255, 255, 255, 0.22),
      0 2px 6px -2px rgba(0, 0, 0, 0.22);
  }

  .month-cover {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    border-radius: 6px;
    object-fit: cover;
    pointer-events: none;
  }

  .month-swatch {
    background: var(--chip-fill);
  }

  .month.is-empty .month-label {
    color: var(--text-muted);
  }

  .month-label {
    font-family: var(--font-ui);
    font-size: 10px;
    line-height: 1;
    white-space: nowrap;
    color: var(--text-secondary);
  }

  .month.is-active .month-label {
    color: var(--text-primary);
  }

  .readout {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    padding: 10px;
    border-radius: 18px;
    animation: reveal 260ms var(--ease-editorial);
  }

  @keyframes reveal {
    from {
      opacity: 0;
      transform: translate3d(0, 4px, 0);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  .readout-cover {
    display: block;
    width: 56px;
    height: 56px;
    border-radius: 8px;
    object-fit: cover;
    box-shadow: 0 4px 12px -4px rgba(0, 0, 0, 0.4);
  }

  .readout-text,
  .row-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .value {
    font-size: 16px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    min-width: 0;
  }

  .meta-artist {
    min-width: 0;
    font-size: 12px;
    line-height: 1.4;
    overflow-wrap: anywhere;
    color: var(--text-secondary);
  }

  .readout-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 34px;
    padding: 0 12px 0 10px;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.02em;
    white-space: nowrap;
    color: var(--text-primary);
    transition: transform 200ms var(--ease-tactile, ease);
  }

  .readout-link:active {
    transform: scale(0.95);
    background: var(--press-fill);
  }

  .readout-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .badge {
    flex-shrink: 0;
    padding: 2px 8px;
    border: 0;
    border-radius: 999px;
    background: var(--chip-fill);
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.02em;
    white-space: nowrap;
    color: var(--text-primary);
  }

  .badge.is-outside {
    background: transparent;
    color: var(--text-muted);
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 8px;
    margin: 0;
  }

  .stat {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 12px 14px;
    border-radius: 18px;
  }

  .stat-value {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin: 0;
    font-family: var(--font-display);
    font-size: 30px;
    line-height: 1.05;
    color: var(--text-primary);
  }

  .stat-of {
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-muted);
  }

  .row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    margin-inline: -10px;
    padding: 8px 10px;
    border-radius: 14px;
    color: var(--text-primary);
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--dur-micro) ease;
  }

  .row:not(.highlight):active {
    background: var(--press-fill);
  }

  .row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .highlight {
    --glass-press-scale: 1.015;
    margin-inline: 0;
    padding: 10px 12px;
    border-radius: 18px;
  }

  .thumb {
    display: block;
    width: 40px;
    height: 40px;
    border-radius: 6px;
    object-fit: cover;
  }

  .row-title,
  .row-meta {
    overflow-wrap: anywhere;
  }

  .row-title {
    font-size: 14px;
    line-height: 1.35;
    color: var(--text-primary);
  }

  .row-meta {
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-secondary);
  }

  .familiar {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 18px;
  }

  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .pill {
    max-width: 100%;
    overflow-wrap: anywhere;
    padding: 4px 11px;
    border: 0;
    border-radius: 999px;
    background: var(--chip-fill);
    font-size: 12px;
    color: var(--text-primary);
  }

  .newcomer {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 0;
    padding: 12px 14px;
    border-radius: 18px;
    overflow-wrap: anywhere;
  }

  .newcomer-name {
    font-size: 15px;
    color: var(--text-primary);
  }

  .rotation {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: -4px 0 -6px;
    padding: 0;
    list-style: none;
  }

  .labels {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: -2px 0 -4px;
    padding: 0;
    list-style: none;
  }

  .label-row {
    display: grid;
    grid-template-columns: 18px auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 6px 0;
  }

  .label-rank {
    font-family: var(--font-ui);
    font-size: 10px;
    color: var(--text-muted);
  }

  .stack {
    position: relative;
    width: 60px;
    height: 36px;
  }

  .stack-cover {
    position: absolute;
    top: 0;
    left: calc(var(--layer, 0) * 12px);
    z-index: calc(10 - var(--layer, 0));
    display: block;
    width: 36px;
    height: 36px;
    border-radius: 5px;
    object-fit: cover;
    box-shadow: 4px 0 10px -4px rgba(0, 0, 0, 0.5);
  }

  .label-name {
    min-width: 0;
    font-size: 14px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .label-count {
    font-family: var(--font-ui);
    font-size: 11px;
    white-space: nowrap;
    color: var(--text-secondary);
  }

  .origin-bar {
    display: flex;
    gap: 2px;
    height: 8px;
    overflow: hidden;
    border-radius: 999px;
  }

  .origin-segment,
  .origin-key {
    background: color-mix(in srgb, var(--text-primary) calc(88% - var(--tone) * 20%), transparent);
  }

  .origin-segment {
    flex-basis: 0;
    min-width: 4px;
  }

  .origins {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .origin {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .origin-key {
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }

  .origin-name {
    color: var(--text-primary);
  }

  .origin-share {
    font-family: var(--font-ui);
    font-size: 11px;
  }

  .qualities {
    display: grid;
    grid-template-columns: repeat(var(--quality-count), minmax(0, 1fr));
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .quality {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    color: var(--text-secondary);
  }

  .quality-share {
    font-family: var(--font-display);
    font-size: 28px;
    line-height: 1.05;
    color: var(--text-primary);
  }

  .chronicle {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .era {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding-right: 8px;
  }

  .era-year {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .era-track {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-right: -8px;
  }

  .era-node {
    flex-shrink: 0;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--text-primary) 28%, transparent);
  }

  .era-line {
    flex: 1;
    height: 1px;
    margin-right: 4px;
    background: var(--hairline);
  }

  .era:last-child .era-line {
    visibility: hidden;
  }

  .era.is-current .era-year {
    color: var(--text-primary);
  }

  .era.is-current .era-node {
    background: var(--text-primary);
  }

  .era-name {
    font-size: 13px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .empty {
    margin: 0;
    font-size: 14px;
    line-height: 1.6;
    color: var(--text-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .readout {
      animation: none;
    }

    .month,
    .row,
    summary.label,
    summary svg,
    .hint {
      transition: none;
    }
  }
  @media (max-width: 420px) {
    .readout-link span {
      display: none;
    }

    .readout-link {
      min-width: 40px;
      min-height: 40px;
      padding: 0;
    }
  }

  @media (min-width: 720px) {
    .slide {
      align-items: start;
    }

    .overview:only-child {
      grid-column: 1 / -1;
      width: min(100%, 520px);
      justify-self: center;
    }
  }
</style>
