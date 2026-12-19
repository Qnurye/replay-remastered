<script lang="ts">
  import type { PreviewPlayerSnapshot, ReplayReport } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { heroCover } from '../../motion/ribbon-drop';
  import { liquidGlass } from '../../ui/liquid-glass';
  import { i18n } from '../../i18n/store.svelte';
  import { clock, resolveSides } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    player: PreviewPlayerController;
  }

  let { report, player }: Props = $props();

  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  $effect(() => player.subscribe((next) => (snapshot = next)));

  const song = $derived(resolveSides(report).a);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const canPreview = $derived(report.source !== 'apple-music' || Boolean(song.previewUrl));
  const isActive = $derived(snapshot.activeSongId === song.id);
  const isPlaying = $derived(isActive && snapshot.isPlaying);
  const progress = $derived(isActive && snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0);
  const halo = $derived(isPlaying ? Math.min(1, Math.max(0, snapshot.amplitude)) : 0);

  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const releaseYear = $derived(song.releaseYear > 1900 ? song.releaseYear : null);
  const fold = (value: string | undefined) => value?.normalize('NFKC').trim().toLowerCase() ?? '';
  const workLine = $derived.by(() => {
    const work = song.workName?.trim();
    return work && !fold(song.name).includes(fold(work)) ? work : null;
  });
  const movementLine = $derived.by(() => {
    const movement = song.movementName?.trim();
    return movement && !fold(song.name).includes(fold(movement)) ? movement : null;
  });

  const tripleFirst = $derived.by(() => {
    if (report.portrait.lead.tripleFirst) return true;
    const key = (value: string | undefined) => value?.normalize('NFKC').trim().toLowerCase() ?? '';
    const artist = report.artistsAndAlbums.artists[0];
    const album = report.artistsAndAlbums.albums[0];
    return (
      !!artist &&
      !!album &&
      key(artist.name) === key(song.artistName) &&
      key(album.name) === key(song.albumName) &&
      key(album.artistName) === key(song.artistName)
    );
  });

  const rankLabel = $derived(
    song.rank === 1 ? i18n.t('slide02.topSong') : i18n.t('slide06.trackRank', { rank: song.rank }),
  );
  const appleMusic = $derived(i18n.t('common.appleMusic'));
  const quoted = $derived(i18n.locale === 'zh' ? `《${song.name}》` : song.name);

  const tag = $derived.by<{ label: string; value: string | null } | null>(() => {
    if (tripleFirst) return null;
    const others = tracks.filter((track) => track.id !== song.id);
    const length = clock(song.durationInMillis / 1000);
    const isShortest =
      report.portrait.lead.shortest ||
      (others.length > 0 && others.every((track) => track.durationInMillis > song.durationInMillis));
    if (isShortest) return { label: i18n.t('slide02.shortest'), value: length };
    const isLongest = others.length > 0 && others.every((track) => track.durationInMillis < song.durationInMillis);
    if (isLongest) return { label: i18n.t('slide02.longest'), value: length };
    const nextRank =
      report.portrait.lead.nextArtistRank ??
      tracks.slice(1, 10).find((track) => track.artistName === song.artistName)?.rank ??
      null;
    if (nextRank !== null) return { label: i18n.t('slide02.reappears', { rank: nextRank }), value: null };
    if (releaseYear !== null) return { label: String(releaseYear), value: null };
    return null;
  });
</script>

{#snippet external()}
  <svg class="external-arrow" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide">
  <p class="masthead">
    <a
      class="corner-link"
      href={song.appleMusicUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${song.name}, ${appleMusic}`}
      use:liquidGlass={{ variant: 'pill' }}
    >
      {@render external()}
      <span>{appleMusic}</span>
    </a>
  </p>

  <div class="sleeve-row">
    <figure
      class="sleeve"
      class:is-playing={isPlaying}
      style={`--halo: ${halo.toFixed(3)}`}
      use:heroCover={{
        key: song.artwork.url,
        artworkUrl: song.artwork.url,
        rank: song.rank,
        total: ribbonTotal,
        hex: song.artwork.bgColor,
      }}
    >
      {#if canPreview}
        <button
          type="button"
          class="cover"
          aria-pressed={isPlaying}
          aria-label={`${i18n.t(isPlaying ? 'slide02.pause' : 'slide02.play')} ${song.name}`}
          data-interactive
          onclick={() => player.toggle(song)}
        >
          <img src={song.artwork.url} alt="" width="340" height="340" decoding="async" />
          <span
            class="play-glyph"
            class:is-playing={isPlaying}
            aria-hidden="true"
            use:liquidGlass={{ variant: 'pill', radius: 999, blur: 6, tint: 18, strength: 14 }}
          ></span>
        </button>
      {:else}
        <span class="cover">
          <img src={song.artwork.url} alt={song.albumName} width="340" height="340" decoding="async" />
        </span>
      {/if}
      <span class="hairline" style={`transform: scaleX(${progress})`} aria-hidden="true"></span>
    </figure>
  </div>

  {#if tripleFirst}
    <header class="title-block">
      <h1 class="title is-artist">{song.artistName}</h1>
      <ul class="pills">
        <li class="pill">{i18n.t('slide02.tripleSong')}</li>
        <li class="pill">{i18n.t('slide02.tripleAlbum')}</li>
        <li class="pill">{i18n.t('slide02.tripleArtist')}</li>
      </ul>
      <div class="credit">
        <p class="credit-title">{quoted}</p>
        {#if workLine}
          <p class="credit-line">{workLine}</p>
        {/if}
        {#if movementLine}
          <p class="credit-line">{movementLine}</p>
        {/if}
        {#if releaseYear !== null}
          <span class="credit-year tabular">{releaseYear}</span>
        {/if}
      </div>
    </header>
  {:else}
    <header class="title-block">
      <h1 class="title is-song">{song.name}</h1>
      <ul class="pills">
        <li class="pill is-solid">{rankLabel}</li>
        <li class="artist">{song.artistName}</li>
        {#if tag}
          <li class="pill">
            <span>{tag.label}</span>
            {#if tag.value}
              <span class="pill-value tabular">{tag.value}</span>
            {/if}
          </li>
        {/if}
      </ul>
    </header>
  {/if}

  <div class="status" aria-live="polite">
    {#if !canPreview}
      <a class="listen-link" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer" use:liquidGlass={{ variant: 'pill' }}>
        {@render external()}
        <span>{appleMusic}</span>
      </a>
    {:else if isActive && snapshot.mode === 'synth'}
      <span class="synth-tag">{i18n.t('common.demo')}</span>
    {/if}
  </div>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .masthead {
    display: flex;
    align-items: baseline;
    justify-content: flex-end;
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.14em;
  }

  .corner-link,
  .listen-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    padding: 0 12px 0 10px;
    border-radius: 999px;
    background: transparent;
    color: var(--text-primary);
    transition:
      color 200ms ease,
      transform 200ms var(--ease-tactile, ease);
  }

  .corner-link:hover,
  .listen-link:hover {
    transform: translateY(-1px);
  }

  .corner-link:focus-visible,
  .listen-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .external-arrow {
    flex: none;
  }

  .sleeve-row {
    display: flex;
    justify-content: center;
  }

  .sleeve {
    position: relative;
    width: min(340px, 100%);
    aspect-ratio: 1;
    margin: 0;
  }

  .cover {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: var(--bg-elevated);
    cursor: pointer;
    isolation: isolate;
    box-shadow: 0 30px 60px -30px rgba(0, 0, 0, 0.6);
  }

  .cover::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: color-mix(in srgb, var(--accent) 30%, transparent);
    box-shadow: 0 0 22px 4px color-mix(in srgb, var(--accent) 36%, transparent);
    opacity: 0;
    transform: scale(1);
    pointer-events: none;
    will-change: transform, opacity;
    transition:
      transform 90ms linear,
      opacity 220ms ease;
  }

  .sleeve.is-playing .cover::before {
    opacity: calc(0.55 + var(--halo, 0) * 0.45);
    transform: scale(calc(1.008 + var(--halo, 0) * 0.03));
  }

  span.cover {
    cursor: default;
  }

  .cover:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .play-glyph {
    position: absolute;
    right: 14px;
    bottom: 14px;
    --glass-paper: #0b0b0c;
    --glass-ink: #ffffff;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: transparent;
    transition: transform 200ms var(--ease-tactile, ease);
  }

  .cover:hover .play-glyph,
  .cover:focus-visible .play-glyph {
    transform: scale(1.06);
  }

  .cover:active .play-glyph {
    transform: scale(0.94);
  }

  .play-glyph::before {
    content: '';
    position: absolute;
    z-index: 1;
    top: 14px;
    left: 16px;
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
    border-left: 10px solid #fff;
  }

  .play-glyph.is-playing::before {
    top: 14px;
    left: 15px;
    width: 3px;
    height: 12px;
    border: 0;
    background: #fff;
    box-shadow: 7px 0 0 #fff;
  }

  .hairline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: var(--accent);
    transform-origin: left center;
  }

  .title-block {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    line-height: 0.98;
    letter-spacing: -0.015em;
    overflow-wrap: anywhere;
  }

  .title.is-artist {
    font-size: clamp(40px, 12vw, 56px);
  }

  .title.is-song {
    font-size: clamp(34px, 10vw, 48px);
  }

  .pills {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 11px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    line-height: 18px;
    white-space: nowrap;
    color: var(--text-primary);
  }

  .pill.is-solid {
    background: var(--text-primary);
    color: var(--bg);
  }

  .pill-value {
    font-weight: 400;
    color: var(--text-secondary);
  }

  .artist {
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
    font-size: 14px;
    color: var(--text-secondary);
  }

  .credit {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }

  .credit p {
    margin: 0;
    max-width: 100%;
    white-space: normal;
    overflow: visible;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .credit-title {
    font-family: var(--font-display);
    font-size: clamp(18px, 5.4vw, 22px);
    line-height: 1.25;
    color: var(--text-primary);
  }

  .credit-line {
    font-size: 13px;
    line-height: 1.45;
    color: var(--text-secondary);
  }

  .credit-year {
    padding: 2px 9px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.08em;
    line-height: 18px;
    color: var(--text-secondary);
  }

  .status {
    min-height: 18px;
    font-family: var(--font-ui);
  }

  .synth-tag {
    font-size: 10px;
    letter-spacing: 0.12em;
    color: var(--text-muted);
  }

  .listen-link {
    font-size: 12px;
    letter-spacing: 0.06em;
  }

  @media (prefers-reduced-motion: reduce) {
    .cover::before {
      transition: none;
    }

    .sleeve.is-playing .cover::before {
      opacity: 1;
      transform: scale(1.006);
    }
  }
</style>
