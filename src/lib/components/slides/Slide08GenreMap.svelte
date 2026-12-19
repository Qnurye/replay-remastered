<script lang="ts">
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette } from '../../color';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { i18n } from '../../i18n/store.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { countLabel } from './Slide07Composers.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const CARD_LIMIT = 6;
  const OTHER_KEY = '__other__';
  const LONG_NAME = 11;

  interface Genre {
    key: string;
    name: string;
    count: number;
    songs: RankedSong[];
    color: string;
  }

  let selectedKey = $state<string | null>(null);

  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);

  const allGenres = $derived.by<Genre[]>(() => {
    const cells = report.genreMap.genres;
    const colorOf = (name: string, songs: RankedSong[]) =>
      cells.find((cell) => cell.name === name)?.dominantColor ?? songs[0]?.artwork.bgColor ?? 'var(--text-muted)';
    const groups = report.portrait.territories.groups;
    if (groups.length) {
      return groups
        .map((group) => {
          const songs = group.ranks.map((rank) => trackAt(report, rank)).filter((song): song is RankedSong => !!song);
          return { key: group.name, name: group.name, count: group.ranks.length, songs, color: colorOf(group.name, songs) };
        })
        .sort((a, b) => b.count - a.count || (a.songs[0]?.rank ?? Infinity) - (b.songs[0]?.rank ?? Infinity));
    }
    return [...cells]
      .sort((a, b) => b.count - a.count)
      .map((cell) => ({
        key: cell.name,
        name: cell.name,
        count: cell.count,
        songs: [...cell.songs].sort((a, b) => a.rank - b.rank),
        color: cell.dominantColor,
      }));
  });

  const genres = $derived.by<Genre[]>(() => {
    if (allGenres.length <= CARD_LIMIT + 1) return allGenres;
    const head = allGenres.slice(0, CARD_LIMIT);
    const rest = allGenres.slice(CARD_LIMIT);
    const songs = rest.flatMap((genre) => genre.songs).sort((a, b) => a.rank - b.rank);
    const count = rest.reduce((sum, genre) => sum + genre.count, 0);
    return [
      ...head,
      { key: OTHER_KEY, name: i18n.t('slide08.other'), count, songs, color: 'color-mix(in srgb, var(--text-muted) 70%, transparent)' },
    ];
  });

  const counted = $derived(allGenres.reduce((sum, genre) => sum + genre.count, 0));
  const total = $derived(Math.max(tracks.length, counted, 1));
  const percent = (count: number) => Math.round((count / total) * 100);
  const selected = $derived(genres.find((genre) => genre.key === selectedKey) ?? null);

  const lead = $derived<Genre | undefined>(allGenres[0]);
  const leadIsLong = $derived((lead?.name.length ?? 0) > LONG_NAME);

  const island = $derived.by(() => {
    const found = report.portrait.territories.island;
    if (found) return found;
    const lone = allGenres.find((genre) => genre.count === 1 && genre.songs.length === 1);
    return lone ? { name: lone.name, rank: lone.songs[0].rank } : null;
  });
  const islandTrack = $derived(island ? (trackAt(report, island.rank) ?? tracks.find((song) => song.rank === island.rank) ?? null) : null);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const songTitle = (name: string) => (i18n.locale === 'zh' ? `《${name}》` : name);

  const coversOf = (genre: Genre) => {
    const seen = new Set<string>();
    const covers: RankedSong[] = [];
    for (const song of genre.songs) {
      if (seen.has(song.artwork.url)) continue;
      seen.add(song.artwork.url);
      covers.push(song);
      if (covers.length === 3) break;
    }
    return covers;
  };

  function choose(genre: Genre) {
    const next = selectedKey === genre.key ? null : genre.key;
    selectedKey = next;
    const first = genre.songs[0];
    onTintOverride?.(next && first ? buildSlidePalette(first.artwork) : null);
  }

  $effect(() => () => onTintOverride?.(null));
</script>

{#snippet linkIcon()}
  <svg class="link-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
    <path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5L7 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide">
  <header class="hero">
    <p class="kicker">{i18n.t('slide08.kicker')}</p>
    {#if lead}
      <h1 class="hero-genre" class:is-long={leadIsLong}>{lead.name}</h1>
      <div class="hero-figure">
        <p class="hero-share tabular">
          <span class="hero-number">{percent(lead.count)}</span><span class="hero-unit">%</span>
        </p>
        <p class="hero-meta tabular">
          <span>{countLabel('slide08.genresCount', { count: allGenres.length })}</span>
          <span>{countLabel('slide08.songsCount', { count: total })}</span>
        </p>
      </div>
    {:else}
      <h1 class="hero-empty">{i18n.t('slide08.empty')}</h1>
    {/if}
  </header>

  {#if genres.length}
    <div class="bar" role="group" aria-label={i18n.t('chapter.genre-map')} data-interactive>
      {#each genres as genre (genre.key)}
        <button
          type="button"
          class="segment"
          class:is-dim={selected !== null && selected.key !== genre.key}
          style={`flex: ${genre.count} 1 0; background: ${genre.color}`}
          aria-label={`${genre.name}, ${countLabel('slide08.songsCount', { count: genre.count })}, ${percent(genre.count)}%`}
          aria-pressed={selected?.key === genre.key}
          onclick={() => choose(genre)}
        ></button>
      {/each}
    </div>

    <ul class="genres">
      {#each genres as genre (genre.key)}
        {@const covers = coversOf(genre)}
        {@const open = selected?.key === genre.key}
        <li class="genre" class:is-open={open} class:is-dim={selected !== null && !open}>
          <button
            type="button"
            class="card"
            aria-expanded={open}
            data-interactive
            onclick={() => choose(genre)}
          >
            <span class="facts">
              <span class="name-row">
                <span class="dot" style={`background: ${genre.color}`} aria-hidden="true"></span>
                <span class="genre-name">{genre.name}</span>
              </span>
              <span class="genre-count tabular">
                <span>{countLabel('slide08.songsCount', { count: genre.count })}</span>
                <span class="genre-percent">{percent(genre.count)}%</span>
              </span>
              <span class="meter" aria-hidden="true">
                <span class="meter-fill" style={`width: ${Math.max(2, percent(genre.count))}%; background: ${genre.color}`}></span>
              </span>
            </span>
            <span class="stack" style={`--n: ${covers.length}`} aria-hidden="true">
              {#each covers as song, index (song.artwork.url)}
                <span class="sleeve" style={`--i: ${index}`}>
                  <img src={song.artwork.url} alt="" width="34" height="34" loading="lazy" decoding="async" />
                </span>
              {/each}
            </span>
          </button>

          {#if open}
            <ol class="strip" aria-label={genre.name}>
              {#each genre.songs.slice(0, 3) as song (song.id)}
                <li>
                  <a href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer" data-interactive>
                    <img src={song.artwork.url} alt="" width="40" height="40" loading="lazy" decoding="async" />
                    <span class="track">
                      <span class="track-name">{song.name}</span>
                      <span class="track-meta track-meta-row">
                        <span class="tabular">#{song.rank}</span>
                        <span class="track-artist">{song.artistName}</span>
                      </span>
                    </span>
                    <span class="track-link">
                      {@render linkIcon()}
                      <span>{i18n.t('common.appleMusic')}</span>
                    </span>
                  </a>
                </li>
              {/each}
            </ol>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if island && islandTrack}
    <section class="island" aria-label={i18n.t('slide08.loneTrack', { genre: island.name })}>
      <p class="island-label">{i18n.t('slide08.loneTrack', { genre: island.name })}</p>
      <a class="island-body" href={islandTrack.appleMusicUrl} target="_blank" rel="noopener noreferrer" data-interactive>
        <img
          class="island-cover"
          src={islandTrack.artwork.url}
          alt={islandTrack.name}
          width="48"
          height="48"
          decoding="async"
          use:dropFromRibbon={{ rank: island.rank, total: ribbonTotal, hex: islandTrack.artwork.bgColor, delay: 120 }}
        />
        <span class="track">
          <span class="island-name">{songTitle(islandTrack.name)}</span>
          <span class="track-meta track-meta-row">
            <span class="tabular">{i18n.t('pulse.annualRank', { rank: island.rank })}</span>
            <span class="track-artist">{islandTrack.artistName}</span>
          </span>
        </span>
        <span class="track-link">
          {@render linkIcon()}
          <span>{i18n.t('common.appleMusic')}</span>
        </span>
      </a>
    </section>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.12em;
    color: var(--text-secondary);
  }

  .hero-genre {
    margin: 2px 0 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(50px, 16vw, 68px);
    line-height: 0.98;
    letter-spacing: -0.02em;
    color: var(--text-primary);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .hero-genre.is-long {
    font-size: clamp(36px, 11vw, 48px);
    line-height: 1.04;
  }

  .hero-empty {
    margin: 2px 0 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 30px;
    line-height: 1.15;
    color: var(--text-secondary);
  }

  .hero-figure {
    display: flex;
    align-items: flex-end;
    gap: 16px;
    min-width: 0;
  }

  .hero-share {
    display: flex;
    align-items: baseline;
    margin: 0;
    line-height: 1;
    color: var(--text-primary);
  }

  .hero-number {
    font-family: var(--font-display);
    font-size: clamp(54px, 17vw, 72px);
    letter-spacing: -0.04em;
  }

  .hero-unit {
    margin-left: 2px;
    font-family: var(--font-display);
    font-size: 28px;
    color: var(--text-secondary);
  }

  .hero-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0 0 8px;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.04em;
    line-height: 1.4;
    color: var(--text-secondary);
  }

  .bar {
    display: flex;
    gap: 2px;
    height: 12px;
    border-radius: 999px;
    overflow: hidden;
  }

  .segment {
    min-width: 4px;
    height: 100%;
    padding: 0;
    border: 0;
    cursor: pointer;
    transition: opacity var(--dur-micro) ease;
  }

  .segment.is-dim {
    opacity: 0.35;
  }

  .segment:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .genres {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
  }

  .genre {
    border: 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 5.5%, transparent);
    overflow: hidden;
    transition:
      opacity var(--dur-micro) ease,
      background-color var(--dur-micro) ease;
  }

  .genre.is-open {
    background: rgba(255, 255, 255, 0.11);
    box-shadow: 0 10px 28px -14px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.08);
  }

  :global([data-surface='light']) .genre.is-open {
    background: rgba(255, 255, 255, 0.42);
    box-shadow: 0 10px 28px -14px rgba(0, 0, 0, 0.18), 0 1px 3px rgba(0, 0, 0, 0.05);
  }

  .genre.is-dim {
    opacity: 0.62;
  }

  .card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 12px 12px 12px 16px;
    border: 0;
    background: none;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .card:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    border-radius: inherit;
  }

  .facts {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .name-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .dot {
    flex-shrink: 0;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  .genre-name {
    font-size: 15px;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .genre-count {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }

  .genre-percent {
    color: var(--text-muted);
  }

  .meter {
    position: relative;
    display: block;
    height: 3px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    overflow: hidden;
  }

  .meter-fill {
    position: absolute;
    top: 0;
    left: 0;
    bottom: 0;
    border-radius: 999px;
  }

  .stack {
    display: flex;
    align-items: center;
    padding: 4px 2px;
  }

  .sleeve {
    position: relative;
    z-index: calc(10 - var(--i));
    width: 34px;
    height: 34px;
    margin-left: -10px;
    border: 0;
    border-radius: 4px;
    overflow: hidden;
    box-shadow: 0 4px 10px -2px rgba(0, 0, 0, 0.34);
  }

  .sleeve:first-child {
    margin-left: 0;
  }

  .sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .strip {
    list-style: none;
    display: flex;
    flex-direction: column;
    margin: 0 12px 0 16px;
    padding: 0 0 6px;
    border-top: 0.5px solid color-mix(in srgb, var(--text-primary) 14%, transparent);
  }

  .strip li + li {
    border-top: 0.5px solid color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .strip a,
  .island-body {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    padding: 8px 0;
  }

  .strip a:hover .track-name,
  .strip a:focus-visible .track-name,
  .island-body:hover .island-name,
  .island-body:focus-visible .island-name {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .strip a:focus-visible,
  .island-body:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: 8px;
  }

  .strip img {
    width: 40px;
    height: 40px;
    object-fit: cover;
    border-radius: 6px;
  }

  .track {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .track-name,
  .track-meta {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .island-name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    line-height: 1.35;
  }

  .track-meta-row {
    display: flex;
    gap: 8px;
    min-width: 0;
  }

  .track-artist {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .track-name,
  .island-name {
    font-size: 14px;
  }

  .track-meta {
    font-size: 11px;
    color: var(--text-muted);
  }

  .track-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .link-icon {
    flex: none;
    display: block;
  }

  .island {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 12px 6px 16px;
    border: 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 5.5%, transparent);
  }

  .island-label {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-secondary);
  }

  .island-cover {
    width: 48px;
    height: 48px;
    object-fit: cover;
    border: 0;
    border-radius: 6px;
    box-shadow: 0 6px 14px -4px rgba(0, 0, 0, 0.36);
  }

  @media (prefers-reduced-motion: reduce) {
    .segment,
    .genre {
      transition: none;
    }
  }
</style>
