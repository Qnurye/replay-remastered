<script lang="ts">
  import type { RankedAlbum, RankedSong, ReplayReport } from '../../types';
  import { normalizeHex } from '../../color';
  import { cueFor, trackAt } from './Slide05ReleaseEra.svelte';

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

  const cue = $derived(cueFor(report, 'artists-albums'));
  const fallback = $derived.by(() => {
    if (!heroAlbum) return { line: '这期没有专辑榜。', proof: null };
    if (outlier) return { line: '就它一首，溜出了专辑前十。', proof: `#${outlier.rank} ${outlier.name}` };
    if (overlap.hits.length === 1) {
      const only = overlap.hits[0];
      return { line: '两张榜，只碰了一次头。', proof: `#${only.rank} ${only.name} · ${only.albumName}` };
    }
    const ranked = [...overlap.counts].sort((a, b) => b.songs.length - a.songs.length);
    const [first, second] = ranked;
    if (first && second && first.songs.length > 1 && first.songs.length === second.songs.length) {
      const names = [first, second].map((entry) => albums.find((album) => album.rank === entry.albumRank)?.name ?? '');
      return { line: `这两张，打了个 ${first.songs.length} 比 ${first.songs.length}。`, proof: names.join(' · ') };
    }
    if (!spines.length) return { line: '最爱的专辑，没进歌曲前五十。', proof: heroAlbum.name };
    return { line: `头号专辑，带走了 ${spines.length} 首。`, proof: `${heroAlbum.name} · ${spines.length}` };
  });
  const line = $derived(cue?.line ?? fallback.line);
  const proof = $derived(cue ? cue.proof : fallback.proof);

  const toggle = (panel: 'artists' | 'albums') => (expanded = expanded === panel ? null : panel);
</script>

{#snippet arrow()}
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
  </svg>
{/snippet}

<article class="slide">
  <section class="copy">
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">{proof}</p>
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
        <span>{heroAlbum.name}</span>
        {#if spines.length}
          <span class="tabular">{spines.length} 首在前 50</span>
        {/if}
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
    gap: 8px;
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 28px;
    line-height: 1.2;
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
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

  .caption {
    display: flex;
    gap: 10px;
    max-width: 100%;
    font-size: 12px;
    color: var(--text-muted);
  }

  .caption span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
