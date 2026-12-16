<script lang="ts">
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette } from '../../color';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { cueFor, trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const CARD_LIMIT = 6;
  const OTHER = '其他';

  interface Genre {
    name: string;
    count: number;
    songs: RankedSong[];
    color: string;
  }

  let selectedName = $state<string | null>(null);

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
          return { name: group.name, count: group.ranks.length, songs, color: colorOf(group.name, songs) };
        })
        .sort((a, b) => b.count - a.count || (a.songs[0]?.rank ?? Infinity) - (b.songs[0]?.rank ?? Infinity));
    }
    return [...cells]
      .sort((a, b) => b.count - a.count)
      .map((cell) => ({ name: cell.name, count: cell.count, songs: [...cell.songs].sort((a, b) => a.rank - b.rank), color: cell.dominantColor }));
  });

  const genres = $derived.by<Genre[]>(() => {
    if (allGenres.length <= CARD_LIMIT + 1) return allGenres;
    const head = allGenres.slice(0, CARD_LIMIT);
    const rest = allGenres.slice(CARD_LIMIT);
    const songs = rest.flatMap((genre) => genre.songs).sort((a, b) => a.rank - b.rank);
    const count = rest.reduce((sum, genre) => sum + genre.count, 0);
    return [...head, { name: OTHER, count, songs, color: 'color-mix(in srgb, var(--text-muted) 70%, transparent)' }];
  });

  const counted = $derived(allGenres.reduce((sum, genre) => sum + genre.count, 0));
  const total = $derived(Math.max(tracks.length, counted, 1));
  const percent = (count: number) => Math.round((count / total) * 100);
  const selected = $derived(genres.find((genre) => genre.name === selectedName) ?? null);

  const cue = $derived(cueFor(report, 'genre-map'));
  const line = $derived.by(() => {
    if (cue && !cue.line.trim().startsWith('唯一一首')) return cue.line;
    const first = allGenres[0];
    if (!first) return '这份榜单没有流派信息。';
    return `今年听得最多的是「${first.name}」，占了全部单曲的 ${percent(first.count)}%。`;
  });
  const proof = $derived(allGenres.length ? [`${allGenres.length} 种流派`, `${total} 首单曲`] : null);

  const island = $derived.by(() => {
    const found = report.portrait.territories.island;
    if (found) return found;
    const lone = allGenres.find((genre) => genre.count === 1 && genre.songs.length === 1);
    return lone ? { name: lone.name, rank: lone.songs[0].rank } : null;
  });
  const islandTrack = $derived(island ? (trackAt(report, island.rank) ?? tracks.find((song) => song.rank === island.rank) ?? null) : null);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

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
    const next = selectedName === genre.name ? null : genre.name;
    selectedName = next;
    const lead = genre.songs[0];
    onTintOverride?.(next && lead ? buildSlidePalette(lead.artwork) : null);
  }

  $effect(() => () => onTintOverride?.(null));
</script>

{#snippet linkIcon()}
  <svg class="link-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
    <path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5L7 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide">
  <p class="kicker">今年最常听的音乐流派</p>

  <section class="copy">
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">
        {#each proof as part, index (index)}
          <span>{part}</span>
        {/each}
      </p>
    {/if}
  </section>

  {#if genres.length}
    <div class="bar" role="group" aria-label="流派占比" data-interactive>
      {#each genres as genre (genre.name)}
        <button
          type="button"
          class="segment"
          class:is-dim={selected !== null && selected.name !== genre.name}
          style={`flex: ${genre.count} 1 0; background: ${genre.color}`}
          aria-label={`${genre.name}，${genre.count} 首，${percent(genre.count)}%`}
          aria-pressed={selected?.name === genre.name}
          onclick={() => choose(genre)}
        ></button>
      {/each}
    </div>

    <ul class="genres">
      {#each genres as genre (genre.name)}
        {@const covers = coversOf(genre)}
        {@const open = selected?.name === genre.name}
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
                <span>{genre.count} 首</span>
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
            <ol class="strip" aria-label={`${genre.name} 代表单曲`}>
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
                      <span>Apple Music</span>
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
    <section class="island" aria-label={`唯一的「${island.name}」`}>
      <p class="island-label">唯一的「{island.name}」</p>
      <a class="island-body" href={islandTrack.appleMusicUrl} target="_blank" rel="noopener noreferrer" data-interactive>
        <img
          class="island-cover"
          src={islandTrack.artwork.url}
          alt={`${islandTrack.name} 封面`}
          width="48"
          height="48"
          decoding="async"
          use:dropFromRibbon={{ rank: island.rank, total: ribbonTotal, hex: islandTrack.artwork.bgColor, delay: 120 }}
        />
        <span class="track">
          <span class="island-name">《{islandTrack.name}》</span>
          <span class="track-meta">{islandTrack.artistName}</span>
          <span class="track-meta tabular">年度单曲 #{island.rank}</span>
        </span>
        <span class="track-link">
          {@render linkIcon()}
          <span>Apple Music</span>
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
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.1em;
    color: var(--text-secondary);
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
    font-size: 26px;
    line-height: 1.25;
  }

  .proof {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .bar {
    display: flex;
    height: 14px;
    border-radius: 999px;
    overflow: hidden;
    background: rgba(0, 0, 0, 0.6);
    box-shadow: 0 0 0 1px var(--border);
  }

  .segment {
    min-width: 4px;
    height: 100%;
    padding: 0;
    border: 0;
    border-right: 2px solid rgba(10, 10, 10, 0.85);
    cursor: pointer;
    transition: opacity var(--dur-micro) ease;
  }

  .segment:last-child {
    border-right: 0;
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
    border: 1px solid var(--border);
    border-radius: 12px;
    background: color-mix(in srgb, var(--bg-elevated) 70%, transparent);
    overflow: hidden;
    transition:
      opacity var(--dur-micro) ease,
      border-color var(--dur-micro) ease;
  }

  .genre.is-open {
    border-color: var(--text-primary);
    background: var(--bg-elevated);
  }

  .genre.is-dim {
    opacity: 0.6;
  }

  .card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 12px 12px 12px 14px;
    border: 0;
    background: none;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
  }

  .card:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -3px;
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
    box-shadow: 0 0 0 1px var(--border);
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
    padding: 6px 8px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .sleeve {
    position: relative;
    z-index: calc(10 - var(--i));
    width: 34px;
    height: 34px;
    margin-left: -10px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 2px;
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.4);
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
    margin: 0;
    padding: 0 12px 6px 14px;
    border-top: 1px solid var(--border);
  }

  .strip li + li {
    border-top: 1px solid var(--border);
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
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .strip img {
    width: 40px;
    height: 40px;
    object-fit: cover;
    border-radius: 2px;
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
    gap: 2px;
    padding: 10px 14px 4px;
    border: 1px dashed color-mix(in srgb, var(--text-primary) 30%, transparent);
    border-radius: 12px;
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
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 2px;
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.45);
  }

  @media (prefers-reduced-motion: reduce) {
    .segment,
    .genre {
      transition: none;
    }
  }
</style>
