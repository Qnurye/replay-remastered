<script lang="ts">
  import type { RankedAlbum, RankedSong, ReplayReport } from '../../types';
  import { normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { i18n } from '../../i18n/store.svelte';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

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
  const eligibleCount = $derived(report.portrait.overlap.eligible.length || Math.min(50, tracks.length));
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const fanStep = $derived(spines.length > 1 ? 1 / (spines.length - 1) : 0);

  const kicker = $derived(i18n.t('slide04.kicker', { base: eligibleCount }));
  const countUnit = $derived(i18n.t('slide04.countUnit'));
  const appleMusic = $derived(i18n.t('common.appleMusic'));
  const albumTitle = $derived(heroAlbum ? (i18n.locale === 'zh' ? `《${heroAlbum.name}》` : heroAlbum.name) : '');

  const toggle = (panel: 'artists' | 'albums') => (expanded = expanded === panel ? null : panel);
</script>

{#snippet arrow()}
  <svg class="arrow" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide" data-locale={i18n.locale}>
  <section class="copy">
    <p class="kicker">{kicker}</p>
    <h1 class="stat tabular" aria-label={`${spines.length}${countUnit ? ` ${countUnit}` : ''}, ${kicker}`}>
      <span class="stat-big">{spines.length}</span>
      {#if countUnit}
        <span class="stat-unit">{countUnit}</span>
      {/if}
    </h1>
    {#if outlier}
      <p class="exception">{i18n.t('slide04.onlyOneException')}</p>
    {/if}
  </section>

  {#if heroAlbum}
    <figure class="stage">
      <div class="shelf" class:has-fan={spines.length > 0} class:has-loose={!!outlier}>
        {#if spines.length}
          <span class="fan" aria-hidden="true">
            {#each spines as song, index (song.id)}
              <span
                class="spine"
                style={`--at: ${(index * fanStep).toFixed(4)}; --layer: ${spines.length - index}; --tone: ${normalizeHex(song.artwork.bgColor)}`}
              ></span>
            {/each}
            <span class="count-chip tabular">{spines.length}</span>
          </span>
        {/if}
        <span class="jacket">
          <img
            class="sleeve"
            src={heroAlbum.artwork.url}
            alt={heroAlbum.name}
            width="288"
            height="288"
            decoding="async"
            use:heroCover={{
              key: heroAlbum.artwork.url,
              artworkUrl: heroAlbum.artwork.url,
              rank: spines[0]?.rank ?? 1,
              total: ribbonTotal,
              hex: heroAlbum.artwork.bgColor,
            }}
          />
        </span>
        {#if outlier}
          <span class="loose" aria-hidden="true">
            <span class="spine is-loose" style={`--tone: ${normalizeHex(outlier.artwork.bgColor)}`}></span>
            <span class="loose-rank tabular">#{outlier.rank}</span>
          </span>
        {/if}
      </div>
      <figcaption class="caption">
        <span class="caption-title">{albumTitle}</span>
        <span class="caption-meta">
          <span class="caption-artist">{heroAlbum.artistName}</span>
          {#if heroAlbum.recordLabel}
            <span class="label-pill">{heroAlbum.recordLabel}</span>
          {/if}
        </span>
      </figcaption>
    </figure>
  {/if}

  <div class="leaders">
    {#if artists.length}
      <div class="leader">
        <button type="button" class="leader-row" aria-expanded={expanded === 'artists'} onclick={() => toggle('artists')}>
          <span class="leader-label">{i18n.t('slide04.topArtist')}</span>
          <span class="leader-name">{artists[0].name}</span>
          <span class="chevron" class:is-open={expanded === 'artists'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'artists'}
          <ol class="list">
            {#each artists.slice(0, 5) as artist (artist.id)}
              <li>
                <a href={artist.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`${artist.name}, ${appleMusic}`}>
                  {@render arrow()}
                  <span class="rank tabular">{artist.rank}</span>
                  <span class="item-name">{artist.name}</span>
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
          <span class="leader-label">{i18n.t('slide04.topAlbum')}</span>
          <span class="leader-name">{albums[0].name}</span>
          <span class="chevron" class:is-open={expanded === 'albums'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'albums'}
          <ol class="list">
            {#each albums.slice(0, 5) as album (album.id)}
              <li>
                <a href={album.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`${album.name}, ${appleMusic}`}>
                  {@render arrow()}
                  <span class="rank tabular">{album.rank}</span>
                  <span class="item-name">{album.name}</span>
                  <span class="item-meta">{album.artistName}</span>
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
    gap: 22px;
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .slide[data-locale='en'] .kicker,
  .slide[data-locale='en'] .leader-label {
    letter-spacing: 0.03em;
  }

  .stat {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    font-weight: 400;
  }

  .stat-big {
    font-family: var(--font-display);
    font-size: clamp(72px, 22vw, 104px);
    line-height: 0.9;
    letter-spacing: -0.03em;
    color: var(--text-primary);
  }

  .stat-unit {
    font-family: var(--font-display);
    font-size: clamp(26px, 7vw, 32px);
    color: var(--text-secondary);
  }

  .exception {
    align-self: flex-start;
    margin: 2px 0 0;
    padding: 4px 11px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    line-height: 18px;
    color: var(--text-secondary);
  }

  .stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    margin: 0;
  }

  .shelf {
    --peek: 0px;
    --loose: 0px;
    --cover: min(288px, 72vw, calc(100vw - 48px - var(--peek) - var(--loose)));
    position: relative;
    display: flex;
    align-items: center;
    width: calc(var(--cover) + var(--peek) + var(--loose));
    height: var(--cover);
  }

  .shelf.has-fan {
    --peek: min(56px, 14vw);
  }

  .shelf.has-loose {
    --loose: 20px;
  }

  .jacket {
    position: relative;
    z-index: 2;
    flex: none;
    width: var(--cover);
    height: var(--cover);
    border-radius: 2px;
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.4),
      2px 0 0 rgba(255, 255, 255, 0.05),
      10px 0 18px -8px rgba(0, 0, 0, 0.65),
      0 36px 60px -26px rgba(0, 0, 0, 0.75),
      0 14px 22px -12px rgba(0, 0, 0, 0.45);
  }

  .jacket::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background:
      linear-gradient(135deg, rgba(255, 255, 255, 0.18), transparent 32%),
      linear-gradient(90deg, rgba(0, 0, 0, 0.22), transparent 4%, transparent 96%, rgba(0, 0, 0, 0.18));
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.28),
      inset 1px 0 0 rgba(255, 255, 255, 0.16),
      inset 0 0 0 1px rgba(255, 255, 255, 0.08);
    pointer-events: none;
  }

  .sleeve {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    object-fit: cover;
  }

  .fan {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--cover) - 14px);
    width: calc(var(--peek) + 14px);
    z-index: 1;
  }

  .spine {
    position: absolute;
    top: 3%;
    bottom: 3%;
    left: calc(var(--at) * (var(--peek) - 8px));
    z-index: var(--layer);
    width: 22px;
    border-radius: 0 2px 2px 0;
    background:
      repeating-linear-gradient(180deg, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 4px),
      linear-gradient(90deg, rgba(0, 0, 0, 0.35), transparent 30%, rgba(255, 255, 255, 0.22) 78%, rgba(0, 0, 0, 0.3)),
      var(--tone);
    box-shadow:
      1px 0 0 rgba(0, 0, 0, 0.45),
      inset -1px 0 0 rgba(255, 255, 255, 0.28),
      3px 0 6px -2px rgba(0, 0, 0, 0.4);
    transform: rotate(calc(var(--at) * 2.5deg));
    transform-origin: 0 100%;
  }

  .count-chip {
    position: absolute;
    top: 10px;
    right: -6px;
    z-index: 200;
    min-width: 26px;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--text-primary);
    box-shadow: 0 4px 10px -4px rgba(0, 0, 0, 0.6);
    font-family: var(--font-ui);
    font-size: 11px;
    line-height: 16px;
    text-align: center;
    color: var(--bg);
  }

  .loose {
    position: absolute;
    top: 3%;
    bottom: 3%;
    right: 0;
    width: 8px;
  }

  .spine.is-loose {
    top: 0;
    bottom: 0;
    left: 0;
    width: 8px;
    transform: rotate(-3deg);
  }

  .loose-rank {
    position: absolute;
    top: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    font-size: 10px;
    color: var(--text-muted);
  }

  .caption {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    text-align: center;
  }

  .caption-title {
    max-width: 100%;
    font-family: var(--font-display);
    font-size: clamp(18px, 5.2vw, 22px);
    line-height: 1.2;
    text-wrap: balance;
    overflow-wrap: anywhere;
    color: var(--text-primary);
  }

  .caption-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px;
    max-width: 100%;
  }

  .caption-artist {
    font-size: 14px;
    overflow-wrap: anywhere;
    color: var(--text-secondary);
  }

  .label-pill {
    max-width: 100%;
    padding: 2px 10px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.06em;
    line-height: 18px;
    overflow-wrap: anywhere;
    color: var(--text-muted);
  }

  .leaders {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .leader {
    overflow: hidden;
    border: 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .leader-row {
    display: grid;
    grid-template-columns: 76px minmax(0, 1fr) 12px;
    align-items: baseline;
    gap: 12px;
    width: 100%;
    padding: 13px 16px;
    border: 0;
    border-radius: inherit;
    background: none;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .leader-row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .leader-label {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .leader-name {
    font-size: 16px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: var(--text-primary);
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
    margin: 0 16px;
    padding: 4px 0 10px;
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .list a {
    display: grid;
    grid-template-columns: 11px 16px minmax(0, 1fr) auto;
    gap: 8px;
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

  .arrow {
    align-self: center;
    color: var(--text-muted);
  }

  .list a:hover .arrow,
  .list a:focus-visible .arrow {
    color: var(--text-primary);
  }

  .rank {
    font-size: 10px;
    color: var(--text-muted);
  }

  .item-name {
    overflow-wrap: anywhere;
  }

  .item-meta {
    max-width: 96px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    color: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .chevron {
      transition: none;
    }
  }
</style>
