<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { fitReading } from '../../ui/reading-layout';
  import type { PreviewPlayerSnapshot, ReplayReport, SlideTintHandler } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import ReadingText from '../../ui/ReadingText.svelte';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { resolveSides } from '../../report-tracks';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import { usePagePoster } from '../../poster/page';
  import { topSongNote } from '../../i18n/song-note';
  import { topSongPoster } from '../../poster/pages/library';

  interface Props {
    report: ReplayReport;
    player: PreviewPlayerController;
    onTintOverride?: SlideTintHandler;
  }

  let { report, player, onTintOverride }: Props = $props();

  const TITLE_HEIGHT = 144;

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
  const albumTitle = $derived(catalogLabel(song.albumName));
  const topAlbum = $derived(report.artistsAndAlbums.albums.find(album => album.rank === 1));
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

  const tripleFirst = $derived(report.portrait.lead.tripleFirst);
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

  const note = $derived(topSongNote(report, song, i18n.locale));

  usePagePoster('top-song', page => topSongPoster(page, song, rankLabel, tripleFirst, note));
</script>

{#snippet songLink()}
  <a data-action="song-link" {...appleMusicLink(song.appleMusicUrl)} aria-label={`${songTitle}, ${openAppleMusic}`}>{songTitle}</a>
{/snippet}

<article class="slide" class:is-brief={!note}>
  <header class="title-block" {@attach node => fitReading(node, i18n.locale, '.artist, .winner', 'title')}>
    <p class="rank-kicker report-lead">{tripleFirst ? i18n.t('slide02.tripleLead') : rankLabel}</p>
    <h1 class="title report-result" lang={songLang}>
      <span class="title-copy" {@attach node => fitReading(node, i18n.locale, '', 'title', TITLE_HEIGHT)}>
        {#if tripleFirst}{artistName}{:else}{@render songLink()}{/if}
      </span>
    </h1>
    {#if tripleFirst}
      <dl class="winners">
        <dt>{i18n.t('slide02.songLabel')}</dt>
        <dd class="winner" lang={songLang}>{@render songLink()}</dd>
        <dt>{i18n.t('slide02.albumLabel')}</dt>
        <dd class="winner" lang={songLang}>
          {#if appleMusicLink(topAlbum?.appleMusicUrl).href}
            <a data-action="album-link" {...appleMusicLink(topAlbum?.appleMusicUrl)} aria-label={`${albumTitle}, ${openAppleMusic}`}>{albumTitle}</a>
          {:else}
            {albumTitle}
          {/if}
        </dd>
      </dl>
    {:else if artistName}
      <p class="artist" lang={songLang}>{artistName}</p>
    {/if}
  </header>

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
          <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt={albumTitle} width="340" height="340" decoding="async" />
          <SleeveGlass />
          <span class="hairline" style={`transform: scaleX(${progress})`} aria-hidden="true"></span>
        </span>
      {/if}
    </figure>
  </div>

  {#if note}
    <p class="note" {@attach node => fitReading(node, i18n.locale, '', 'caption')}><ReadingText text={note} /></p>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 22px;
    padding-block-start: 10px;
  }

  .sleeve-row {
    --cover-size: min(320px, 100%);
    display: flex;
    justify-content: center;
  }

  .sleeve {
    position: relative;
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
    min-width: 0;
  }

  .rank-kicker {
    margin: 0;
    text-wrap: balance;
  }

  .title {
    margin: 0;
    font-weight: 400;
    letter-spacing: -0.015em;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .title-copy {
    display: block;
    font-size: var(--reading-size, inherit);
  }

  a {
    border-radius: 4px;
  }

  a:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }

  @media (hover: hover) {
    a[href]:hover {
      text-decoration: underline from-font;
      text-underline-offset: 0.14em;
    }
  }

  @media (max-width: 719px) {
    .slide {
      container-type: inline-size;
    }

    :global([data-edition='programme']) .sleeve-row {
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

  @media (max-width: 719px) {
    :global([data-genre='rock']) .sleeve-row {
      --cover-size: min(90cqi, 39dvh);
    }

    :global([data-genre='rock']) .sleeve {
      rotate: -4deg;
    }

    :global([data-genre='pop']) .sleeve-row {
      --cover-size: min(82cqi, 41dvh);
      justify-content: end;
    }
  }

  @media (max-width: 719px) and (max-height: 760px) {
    .slide {
      height: 100%;
      gap: clamp(10px, 5dvh - 20px, 18px);
    }

    .sleeve-row {
      container-type: size;
      flex: 1 0 140px;
      max-height: min(var(--cover-size), 100cqi);
      align-items: start;
    }

    .sleeve {
      max-width: 100cqh;
    }
  }

  .artist, .winners {
    margin: 8px 0 0;
    font: 500 18px/1.4 var(--font-ui);
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .winners {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: baseline;
    gap: 6px 12px;
  }

  .winners a {
    padding-block: 6px;
  }

  dt {
    font-size: 15px;
    font-weight: 400;
    color: color-mix(in srgb, var(--text-primary) 76%, transparent);
  }

  dd {
    margin: 0;
    min-width: 0;
  }

  .note {
    margin: 0;
    font: 400 16px/1.5 var(--font-ui);
    text-wrap: pretty;
    overflow-wrap: anywhere;
    color: color-mix(in srgb, var(--text-primary) 84%, transparent);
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
      grid-area: 1 / 2;
      align-self: end;
    }

    .is-brief .title-block {
      grid-row: 1 / 3;
      align-self: center;
    }

    .note {
      grid-area: 2 / 2;
    }
  }
</style>
