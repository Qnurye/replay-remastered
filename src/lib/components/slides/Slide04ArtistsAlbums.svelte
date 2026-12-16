<script lang="ts">
  import type { RankedAlbum, RankedSong, ReplayReport } from '../../types';
  import { normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const SPINE_SPAN = 44;

  let expanded = $state<'artists' | 'albums' | null>(null);

  const canonical = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const albums = $derived(report.artistsAndAlbums.albums);
  const artists = $derived(report.artistsAndAlbums.artists);
  const heroAlbum = $derived<RankedAlbum | undefined>(albums[0]);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);

  const matchIndex = (song: RankedSong, pool: RankedAlbum[]) =>
    pool.findIndex((album) =>
      song.albumId
        ? album.id === song.albumId
        : canonical(album.name) === canonical(song.albumName) && canonical(album.artistName) === canonical(song.artistName),
    );

  const overlap = $derived.by(() => {
    const { overlap: computed } = report.portrait;
    const resolve = (ranks: number[]) => ranks.map((rank) => trackAt(report, rank)).filter((song): song is RankedSong => !!song);
    if (computed.eligible.length) {
      const counts = computed.byAlbum.map((entry) => ({ albumRank: entry.albumRank, songs: resolve(entry.songRanks) }));
      return { counts, misses: resolve(computed.misses), hits: resolve(computed.hits) };
    }
    const pool = albums.slice(0, 10);
    const eligible = tracks.slice(0, 50);
    const counts = pool.map((album) => ({ albumRank: album.rank, songs: [] as RankedSong[] }));
    const misses: RankedSong[] = [];
    const hits: RankedSong[] = [];
    for (const song of eligible) {
      const index = matchIndex(song, pool);
      if (index < 0) misses.push(song);
      else {
        counts[index].songs.push(song);
        hits.push(song);
      }
    }
    return { counts, misses, hits };
  });

  const spines = $derived(overlap.counts.find((entry) => entry.albumRank === heroAlbum?.rank)?.songs ?? []);
  const outlier = $derived(overlap.misses.length === 1 && overlap.hits.length > 1 ? overlap.misses[0] : null);
  const spineWidth = $derived(spines.length ? Math.max(2, Math.min(6, SPINE_SPAN / spines.length)) : 0);

  const eligibleCount = $derived(report.portrait.overlap.eligible.length || Math.min(50, tracks.length));
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const nearlyAll = $derived(!!outlier && spines.length === eligibleCount - 1);

  const toggle = (panel: 'artists' | 'albums') => (expanded = expanded === panel ? null : panel);
</script>

{#snippet arrow()}
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
  </svg>
{/snippet}

<article class="slide">
  <section class="copy">
    <p class="kicker tabular">前 {eligibleCount} 单曲 · 同一张专辑</p>
    {#if heroAlbum}
      <h1 class="ratio tabular" aria-label={`前 ${eligibleCount} 首单曲里有 ${spines.length} 首来自同一张专辑`}>
        {#if nearlyAll}
          <span class="ratio-big">{spines.length} / {eligibleCount}</span>
          <span class="ratio-note">仅 1 首例外</span>
        {:else}
          <span class="ratio-big">{spines.length}</span>
          <span class="ratio-note">/ {eligibleCount} 首</span>
        {/if}
      </h1>
    {:else}
      <h1 class="ratio">
        <span class="ratio-big">0</span>
        <span class="ratio-note">没有专辑榜数据</span>
      </h1>
    {/if}
  </section>

  {#if heroAlbum}
    <figure class="stage">
      <div class="shelf">
        <img
          class="sleeve"
          src={heroAlbum.artwork.url}
          alt={`${heroAlbum.name} 封面`}
          width="264"
          height="264"
          decoding="async"
          use:heroCover={{
            key: heroAlbum.artwork.url,
            artworkUrl: heroAlbum.artwork.url,
            rank: spines[0]?.rank ?? 1,
            total: ribbonTotal,
            hex: heroAlbum.artwork.bgColor,
          }}
        />
        {#if spines.length}
          <span class="spines" aria-hidden="true">
            {#each spines as song (song.id)}
              <span class="spine" style={`width: ${spineWidth}px; background: ${normalizeHex(song.artwork.bgColor)}`}></span>
            {/each}
          </span>
        {/if}
        {#if outlier}
          <span class="loose" aria-hidden="true">
            <span class="spine is-loose" style={`background: ${normalizeHex(outlier.artwork.bgColor)}`}></span>
            <span class="loose-rank tabular">{outlier.rank}</span>
          </span>
        {/if}
      </div>
      <figcaption class="caption">
        <span class="caption-title">《{heroAlbum.name}》 · {heroAlbum.artistName}</span>
      </figcaption>
    </figure>
  {/if}

  <div class="leaders">
    {#if artists.length}
      <div class="leader">
        <button type="button" class="leader-row" aria-expanded={expanded === 'artists'} onclick={() => toggle('artists')}>
          <span class="leader-label">艺人第 1</span>
          <span class="leader-name">{artists[0].name}</span>
          <span class="chevron" class:is-open={expanded === 'artists'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'artists'}
          <ol class="list">
            {#each artists.slice(0, 5) as artist (artist.id)}
              <li>
                <a href={artist.appleMusicUrl} target="_blank" rel="noopener noreferrer">
                  <span class="rank tabular">{artist.rank}</span>
                  <span class="item-name">{artist.name}</span>
                  {@render arrow()}
                </a>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {/if}
    {#if albums.length}
      <div class="leader">
        <button type="button" class="leader-row" aria-expanded={expanded === 'albums'} onclick={() => toggle('albums')}>
          <span class="leader-label">专辑第 1</span>
          <span class="leader-name">{albums[0].name}</span>
          <span class="chevron" class:is-open={expanded === 'albums'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'albums'}
          <ol class="list">
            {#each albums.slice(0, 5) as album (album.id)}
              <li>
                <a href={album.appleMusicUrl} target="_blank" rel="noopener noreferrer">
                  <span class="rank tabular">{album.rank}</span>
                  <span class="item-name">{album.name}</span>
                  <span class="item-meta">{album.artistName}</span>
                  {@render arrow()}
                </a>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {/if}
  </div>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .ratio {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 10px;
    margin: 0;
    font-weight: 400;
  }

  .ratio-big {
    font-family: var(--font-display);
    font-size: clamp(42px, 12vw, 56px);
    line-height: 1;
    letter-spacing: -0.02em;
    white-space: nowrap;
    color: var(--text-primary);
  }

  .ratio-note {
    font-family: var(--font-ui);
    font-size: 13px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    margin: 0;
  }

  .shelf {
    display: flex;
    align-items: center;
    height: 264px;
  }

  .sleeve {
    position: relative;
    z-index: 1;
    display: block;
    width: 264px;
    height: 264px;
    object-fit: cover;
    box-shadow:
      6px 0 14px -6px rgba(0, 0, 0, 0.55),
      0 28px 56px -28px rgba(0, 0, 0, 0.6);
  }

  .spines {
    display: flex;
    height: 94%;
  }

  .spine {
    display: block;
    height: 100%;
    box-shadow:
      inset 1px 0 0 rgba(255, 255, 255, 0.16),
      inset -1px 0 0 rgba(0, 0, 0, 0.28);
  }

  .loose {
    position: relative;
    display: flex;
    height: 94%;
    margin-left: 12px;
  }

  .spine.is-loose {
    width: 6px;
  }

  .loose-rank {
    position: absolute;
    top: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    font-size: 10px;
    color: var(--text-muted);
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .caption {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    text-align: center;
  }

  .caption-title {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    color: var(--text-primary);
  }

  .leaders {
    border-top: 1px solid var(--border);
  }

  .leader {
    border-bottom: 1px solid var(--border);
  }

  .leader-row {
    display: grid;
    grid-template-columns: 64px 1fr 12px;
    align-items: baseline;
    gap: 12px;
    width: 100%;
    padding: 12px 0;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }

  .leader-row:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -1px;
  }

  .leader-label {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .leader-name {
    font-size: 16px;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chevron {
    width: 7px;
    height: 7px;
    border-right: 1px solid var(--text-muted);
    border-bottom: 1px solid var(--text-muted);
    transform: translateY(-3px) rotate(45deg);
    transition: transform 200ms var(--ease-editorial);
  }

  .chevron.is-open {
    transform: translateY(1px) rotate(225deg);
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0 0 10px 76px;
  }

  .list a {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto 12px;
    gap: 10px;
    align-items: baseline;
    padding: 5px 0;
    font-size: 13px;
    color: var(--text-secondary);
  }

  .list a:hover,
  .list a:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  .rank {
    font-size: 10px;
    color: var(--text-muted);
  }

  .item-name,
  .item-meta {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .item-meta {
    max-width: 96px;
    font-size: 11px;
    color: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .chevron {
      transition: none;
    }
  }
</style>
