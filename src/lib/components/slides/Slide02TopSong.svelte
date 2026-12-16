<script lang="ts">
  import type { PreviewPlayerSnapshot, ReplayReport } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { cueFor, resolveSides } from './Slide05ReleaseEra.svelte';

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
  const halo = $derived(isPlaying ? 1 + Math.min(1, Math.max(0, snapshot.amplitude)) * 5 : 0);

  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const meta = $derived(
    [song.artistName, song.albumName, song.releaseYear > 1900 ? `${song.releaseYear} 年发行` : '']
      .filter(Boolean)
      .join(' · '),
  );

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

  const cue = $derived(cueFor(report, 'top-song'));
  const fallbackLine = $derived.by(() => {
    if (tripleFirst) return `年度单曲、专辑、艺人三个榜的第一名，全都是 ${song.artistName}。`;
    const others = tracks.filter((track) => track.id !== song.id);
    const isShortest =
      report.portrait.lead.shortest ||
      (others.length > 0 && others.every((track) => track.durationInMillis > song.durationInMillis));
    if (isShortest) return `年度前 ${tracks.length} 首单曲里，最短的一首排在第一。`;
    const nextRank =
      report.portrait.lead.nextArtistRank ??
      tracks.slice(1, 10).find((track) => track.artistName === song.artistName)?.rank ??
      null;
    if (nextRank !== null) return `年度单曲第 ${nextRank} 名，还是 ${song.artistName}。`;
    if (song.releaseYear > 1900 && song.releaseYear < report.year) return `${song.releaseYear} 年发行的歌，成了你 ${report.year} 年听得最多的一首。`;
    return `${report.year} 年发行的新歌，也是你今年听得最多的一首。`;
  });
  const line = $derived(cue && !/头名|三张榜|A 面/.test(cue.line) ? cue.line : fallbackLine);
</script>

<article class="slide">
  <p class="masthead">
    <span class="kicker">年度单曲第 {song.rank} 名</span>
    <a class="corner-link" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">Apple Music</a>
  </p>

  <div class="sleeve-row">
    <figure
      class="sleeve"
      class:is-playing={isPlaying}
      style={`--halo: ${halo}px`}
      use:dropFromRibbon={{ rank: song.rank, total: ribbonTotal, hex: song.artwork.bgColor }}
    >
      {#if canPreview}
        <button
          type="button"
          class="cover"
          aria-pressed={isPlaying}
          aria-label={isPlaying ? `暂停 ${song.name}` : `试听 ${song.name} 30 秒`}
          data-interactive
          onclick={() => player.toggle(song)}
        >
          <img src={song.artwork.url} alt="" width="340" height="340" decoding="async" />
          <span class="play-glyph" class:is-playing={isPlaying} aria-hidden="true"></span>
        </button>
      {:else}
        <span class="cover">
          <img src={song.artwork.url} alt={`${song.albumName} 封面`} width="340" height="340" decoding="async" />
        </span>
      {/if}
      <span class="hairline" style={`transform: scaleX(${progress})`} aria-hidden="true"></span>
    </figure>
  </div>

  <header class="title-block">
    <h1 class="title">{song.name}</h1>
    <p class="byline">{meta}</p>
  </header>

  <p class="line">{line}</p>

  <div class="status" aria-live="polite">
    {#if !canPreview}
      <a class="listen-link" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">去 Apple Music 听</a>
    {:else if isActive && snapshot.mode === 'synth'}
      <span class="synth-tag">合成示范</span>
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
    justify-content: space-between;
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.14em;
  }

  .kicker {
    color: var(--text-muted);
  }

  .corner-link {
    color: var(--text-muted);
    border-bottom: 1px solid transparent;
    transition:
      color 200ms ease,
      border-color 200ms ease;
  }

  .corner-link:hover,
  .corner-link:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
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
    box-shadow:
      0 0 0 var(--halo) color-mix(in srgb, var(--accent) 28%, transparent),
      0 0 calc(var(--halo) * 4) color-mix(in srgb, var(--accent) 34%, transparent),
      0 30px 60px -30px rgba(0, 0, 0, 0.6);
    transition: box-shadow 90ms linear;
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
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.42);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
  }

  .play-glyph::before {
    content: '';
    position: absolute;
    top: 11px;
    left: 13px;
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
    border-left: 10px solid #fff;
  }

  .play-glyph.is-playing::before {
    top: 11px;
    left: 12px;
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
    gap: 6px;
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(32px, 9vw, 42px);
    line-height: 1.08;
    letter-spacing: -0.01em;
  }

  .byline {
    margin: 0;
    font-size: 14px;
    line-height: 1.45;
    color: var(--text-secondary);
  }

  .line {
    margin: 0;
    font-size: 17px;
    line-height: 1.5;
    color: var(--text-primary);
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
    color: var(--text-secondary);
    border-bottom: 1px solid var(--border);
  }

  .listen-link:hover,
  .listen-link:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .cover {
      transition: none;
      box-shadow: 0 30px 60px -30px rgba(0, 0, 0, 0.6);
    }

    .sleeve.is-playing .cover {
      box-shadow:
        0 0 0 1px var(--accent),
        0 30px 60px -30px rgba(0, 0, 0, 0.6);
    }
  }
</style>
