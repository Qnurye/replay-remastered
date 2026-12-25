<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { fitReading } from '../../ui/reading-layout';
  import type { PreviewPlayerSnapshot, ReplayReport, SlideTintHandler } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import GlassLens from '../../ui/GlassLens.svelte';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { resolveSides } from '../../report-tracks';
  import { usePagePoster } from '../../poster/page';
  import { topSongNote } from '../../i18n/song-note';
  import { topSongPoster } from '../../poster/pages/library';

  interface Props {
    report: ReplayReport;
    player: PreviewPlayerController;
    onTintOverride?: SlideTintHandler;
  }

  let { report, player, onTintOverride }: Props = $props();

  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  $effect(() => player.subscribe((next) => (snapshot = next)));

  const song = $derived(resolveSides(report.portrait).a);
  const songTitle = $derived(catalogLabel(song.name));
  const artistName = $derived(catalogLabel(song.artistName));
  const songLang = $derived(catalogLang(i18n.locale, song.name, song.artistName));
  const canPreview = $derived((report.source !== 'apple-music' && report.source !== 'local') || Boolean(song.previewUrl));
  const isActive = $derived(snapshot.activeSongId === song.id);
  const isPlaying = $derived(isActive && snapshot.isPlaying);
  const progress = $derived(isActive && snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0);
  const halo = $derived(isPlaying ? Math.min(1, Math.max(0, snapshot.amplitude)) : 0);

  $effect(() => {
    onTintOverride?.(buildSlidePalette(song.artwork), song);
  });

  $effect(() => () => onTintOverride?.(null));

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
    song.rank === 1
      ? i18n.t('slide02.topSong')
      : song.rank === 2
        ? i18n.t('slide02.secondSong')
        : song.rank === 3
          ? i18n.t('slide02.thirdSong')
          : i18n.t('slide02.nthSong', { rank: song.rank }),
  );
  const openAppleMusic = $derived(i18n.t('slide02.openAppleMusic'));
  const quoted = $derived(i18n.quote(songTitle));

  const note = $derived(topSongNote(report, song, i18n.locale));

  usePagePoster('top-song', page => topSongPoster(page, song, rankLabel, tripleFirst, note));
</script>

{#snippet external()}
  <svg class="external-arrow" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide">
  <div class="sleeve-row">
    <figure
      class="sleeve"
      class:is-playing={isPlaying}
      style={`--halo: ${halo.toFixed(3)}`}
      use:heroCover={{
        key: song.artwork.url,
        artworkUrl: song.artwork.url,
        rank: song.rank,
        hex: song.artwork.bgColor,
      }}
    >
      {#if canPreview}
        <button
          data-action="preview-toggle"
          type="button"
          class="cover"
          aria-pressed={isPlaying}
          aria-label={`${i18n.t(isPlaying ? 'slide02.pause' : 'slide02.play')} ${songTitle}`}
          data-interactive
          onclick={() => player.toggle(song)}
        >
          <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt="" width="340" height="340" decoding="async" />
          <SleeveGlass />
          <span class="hairline" style={`transform: scaleX(${progress})`} aria-hidden="true"></span>
          <CoverPlayButton playing={isPlaying} />
        </button>
      {:else}
        <span class="cover">
          <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt={catalogLabel(song.albumName)} width="340" height="340" decoding="async" />
          <SleeveGlass />
          <span class="hairline" style={`transform: scaleX(${progress})`} aria-hidden="true"></span>
        </span>
      {/if}
    </figure>
  </div>

  {#if tripleFirst}
    <header class="title-block" {@attach node => fitReading(node, i18n.locale, '.title, .credit-title, .artist', 'title')}>
      <h1 class="title is-artist" lang={songLang}>{artistName}</h1>
      <ul class="pills">
        <li class="pill is-solid">{i18n.t('slide02.tripleSong')}</li>
        <li class="pill">{i18n.t('slide02.tripleAlbum')}</li>
        <li class="pill">{i18n.t('slide02.tripleArtist')}</li>
      </ul>
      <p class="credit-title" lang={songLang}>{quoted}</p>
      {#if note}<p class="note">{note}</p>{/if}
    </header>
  {:else}
    <header class="title-block" {@attach node => fitReading(node, i18n.locale, '.title, .credit-title, .artist', 'title')}>
      <p class="rank-kicker">{rankLabel}</p>
      <h1 class="title is-song" lang={songLang}>{songTitle}</h1>
      <p class="artist" lang={songLang}>{artistName}</p>
      {#if note}<p class="note">{note}</p>{/if}
    </header>
  {/if}

  <div class="footer-action">
    <a
      data-action="song-link"
      class="listen-link"
      href={song.appleMusicUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${songTitle}, ${openAppleMusic}`}
    >
      <GlassLens />
      {@render external()}
      <span>{openAppleMusic}</span>
    </a>
  </div>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding-top: 8px;
  }

  .sleeve-row {
    display: flex;
    justify-content: center;
  }

  .sleeve {
    position: relative;
    --cover-size: min(340px, 100%);
    width: var(--cover-size);
    border-radius: var(--sleeve-radius);
    box-shadow: 0 30px 60px -30px rgba(0, 0, 0, 0.6);
    aspect-ratio: 1;
    margin: 0;
  }

  @supports (width: round(nearest, 2.5px, 1px)) {
    .sleeve {
      width: round(nearest, var(--cover-size), 1px);
    }
  }

  .cover {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: inherit;
    overflow: hidden;
    background: var(--bg-elevated);
    cursor: pointer;
    isolation: isolate;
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
    gap: 10px;
    min-width: 0;
  }

  .rank-kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    line-height: 1;
    letter-spacing: -0.015em;
    overflow-wrap: anywhere;
  }

  .title.is-artist {
    font-size: clamp(40px, 12vw, 56px);
  }

  .title.is-song {
    font-size: clamp(34px, 10vw, 48px);
  }

  :global([data-heavy]) .title {
    line-height: 1.05;
    text-wrap: balance;
  }

  :global([data-heavy]) .artist {
    font-size: 18px;
    font-weight: 600;
  }

  :global([data-edition='programme']) .title {
    line-height: 1.14;
    text-wrap: pretty;
  }

  @media (max-width: 719px) {
    :global([data-edition='gatefold']) .title-block {
      order: -1;
    }

    :global([data-edition='gatefold']) .sleeve-row {
      justify-content: flex-start;
    }

    :global([data-edition='programme']) .sleeve {
      --cover-size: min(74vw, 35dvh, 310px);
    }
  }

  :global(:is([data-genre='rock'], [data-genre='metal'])) .title {
    transform: skewX(-9deg);
    transform-origin: left bottom;
    width: 95%;
  }

  :global([data-genre='hipHop']) .title {
    width: fit-content;
    max-width: 100%;
    color: var(--bg);
    background: var(--text-primary);
    padding: 0.09em 0.14em 0.12em;
    letter-spacing: -0.05em;
  }

  :global([data-genre='electronic']) .title {
    letter-spacing: -0.055em;
    text-shadow: 0 0.1em 0 color-mix(in srgb, currentColor 22%, transparent);
  }

  :global([data-genre='jazz']) .title,
  :global([data-genre='soul']) .title {
    font-size: clamp(40px, 14vw, 72px);
    line-height: 1.05;
    letter-spacing: -0.02em;
  }

  @media (max-width: 719px) {
    :global(:is([data-genre='hipHop'], [data-genre='electronic'], [data-genre='metal'])) .title-block {
      order: -1;
    }

    :global([data-genre='rock']) .sleeve {
      --cover-size: min(90%, 39dvh);
      rotate: -4deg;
    }

    :global([data-genre='pop']) .sleeve-row {
      justify-content: end;
    }

    :global([data-genre='pop']) .sleeve {
      --cover-size: min(82%, 41dvh);
    }
  }

  .pills {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 2px 0 0;
    padding: 0;
    list-style: none;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    padding: 4px 11px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 9%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.02em;
    line-height: 18px;
    white-space: nowrap;
    color: var(--text-primary);
  }

  .pill.is-solid {
    background: var(--text-primary);
    color: var(--bg);
  }

  .artist {
    margin: 0;
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
    font-size: 15px;
    color: var(--text-secondary);
  }

  .credit-title {
    margin: 2px 0 0;
    max-width: 100%;
    overflow-wrap: anywhere;
    text-wrap: balance;
    font-family: var(--font-display);
    font-size: clamp(19px, 5.4vw, 23px);
    line-height: 1.25;
    color: var(--text-secondary);
  }

  .note {
    margin: 6px 0 0;
    font-size: clamp(16px, 4.2vw, 20px);
    font-weight: 500;
    line-height: 1.4;
    text-wrap: balance;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .footer-action {
    display: flex;
    align-items: center;
    padding-top: 2px;
  }

  .listen-link {
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 14px 0 12px;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.03em;
    color: var(--text-primary);
  }

  .listen-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .external-arrow {
    flex: none;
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

  @media (min-width: 720px) {
    .sleeve-row {
      grid-area: 1 / 1 / 3 / 2;
      align-self: center;
    }

    .sleeve {
      --cover-size: min(100%, 50dvh);
    }

    .title-block {
      align-self: end;
    }
  }
</style>
