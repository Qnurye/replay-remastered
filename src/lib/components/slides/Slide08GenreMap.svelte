<script lang="ts">
  import type { GenreCell, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette } from '../../color';
  import { cueFor, resolveSides } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  let selectedName = $state<string | null>(null);

  const genres = $derived(report.genreMap.genres);
  const sides = $derived(resolveSides(report));
  const territory = $derived(report.portrait.territories);
  const cellOf = (rank: number | undefined, named: string | null) =>
    genres.find((genre) => genre.name === named) ??
    (rank === undefined ? undefined : genres.find((genre) => genre.songs.some((song) => song.rank === rank)));
  const cellA = $derived(cellOf(sides.a.rank, territory.aGenre));
  const cellB = $derived(sides.b ? cellOf(sides.b.rank, territory.bGenre) : undefined);
  const selected = $derived(genres.find((genre) => genre.name === selectedName) ?? null);

  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const genreOf = (song: RankedSong) =>
    song.genreNames.map((name) => name.trim()).find((name) => name && !/^(music|音乐|音樂)$/i.test(name)) ?? null;
  const countOf = (name: string) => tracks.filter((song) => genreOf(song) === name).length;
  const nameA = $derived(territory.aGenre ?? genreOf(sides.a));
  const nameB = $derived(sides.b ? (territory.bGenre ?? genreOf(sides.b)) : null);

  const cue = $derived(cueFor(report, 'genre-map'));
  const fallback = $derived.by(() => {
    const [first, second] = genres;
    if (!first) return { line: '这张榜，没写流派。', proof: null };
    if (nameA && nameB) {
      const proof = `A ${nameA} · B ${nameB}`;
      if (nameA === nameB) return { line: `两面都坐在${nameA}。`, proof };
      const countA = countOf(nameA);
      if (countA === countOf(nameB)) return { line: `两边各 ${countA} 首，刚好一边一面。`, proof };
      return { line: `${nameA}和${nameB}，一边一面。`, proof };
    }
    const island = territory.island ?? null;
    if (island) return { line: `唯一一首${island.name}，排第 ${island.rank} 名。`, proof: null };
    if (second && first.count === second.count) {
      return { line: `${first.count} 比 ${second.count}，两家平分。`, proof: `${first.name} · ${second.name}` };
    }
    return { line: `${first.name}坐了 ${first.count} 席。`, proof: null };
  });
  const line = $derived(cue?.line ?? fallback.line);
  const proof = $derived(cue ? cue.proof : fallback.proof);

  const coversFor = (genre: GenreCell) => {
    const urls = [...new Set(genre.songs.map((song) => song.artwork.url))];
    return urls.slice(0, genre.rect.w * genre.rect.h > 1400 && urls.length >= 4 ? 4 : 1);
  };

  function choose(genre: GenreCell) {
    const next = selectedName === genre.name ? null : genre.name;
    selectedName = next;
    onTintOverride?.(next ? buildSlidePalette(genre.songs[0].artwork) : null);
  }

  $effect(() => () => onTintOverride?.(null));
</script>

<article class="slide">
  <section class="copy">
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>

  <div class="collage" class:has-selection={selected !== null} data-interactive>
    {#each genres as genre (genre.name)}
      {@const covers = coversFor(genre)}
      <button
        type="button"
        class="cell"
        class:is-selected={genre.name === selected?.name}
        style={`left: ${genre.rect.x}%; top: ${genre.rect.y}%; width: ${genre.rect.w}%; height: ${genre.rect.h}%; background: ${genre.dominantColor}`}
        aria-pressed={genre.name === selected?.name}
        aria-label={`${genre.name}，${genre.count} 首`}
        onclick={() => choose(genre)}
      >
        <span class="tiles" class:is-quad={covers.length > 1} aria-hidden="true">
          {#each covers as url (url)}
            <img src={url} alt="" loading="lazy" decoding="async" />
          {/each}
        </span>
        <span class="label">
          <span class="genre-name">{genre.name}</span>
          <span class="tabular genre-count">{genre.count}</span>
        </span>
        {#if genre === cellA || genre === cellB}
          <span class="notches" aria-hidden="true">
            {#if genre === cellA}<span class="notch">A</span>{/if}
            {#if genre === cellB}<span class="notch">B</span>{/if}
          </span>
        {/if}
      </button>
    {/each}
  </div>

  {#if selected}
    <ol class="strip" aria-label={`${selected.name}代表曲`}>
      {#each selected.songs.slice(0, 3) as song (song.id)}
        <li>
          <a href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
            <img src={song.artwork.url} alt="" width="44" height="44" loading="lazy" decoding="async" />
            <span class="track">
              <span class="track-name">{song.name}</span>
              <span class="track-meta"><span class="tabular">#{song.rank}</span> {song.artistName}</span>
            </span>
          </a>
        </li>
      {/each}
    </ol>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 20px;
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

  .collage {
    position: relative;
    height: 360px;
    margin: 0 -24px;
    overflow: hidden;
  }

  .cell {
    position: absolute;
    padding: 0;
    border: 0;
    overflow: hidden;
    cursor: pointer;
    transition:
      filter 320ms var(--ease-editorial),
      opacity 320ms var(--ease-editorial);
  }

  .collage.has-selection .cell:not(.is-selected) {
    filter: saturate(0.35) brightness(0.55);
  }

  .cell:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -3px;
    z-index: 1;
  }

  .tiles {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  }

  .tiles.is-quad {
    grid-template: repeat(2, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr));
  }

  .tiles img {
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    object-fit: cover;
    transition: transform 520ms var(--ease-editorial);
  }

  .cell.is-selected .tiles img {
    transform: scale(1.04);
  }

  .label {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 24px 10px 8px;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.68), transparent);
    color: #fff;
    text-align: left;
  }

  .genre-name {
    min-width: 0;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .genre-count {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.85);
  }

  .notches {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
  }

  .notch {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    background: var(--bg);
    font-family: var(--font-display);
    font-size: 13px;
    color: var(--text-primary);
  }

  .strip {
    list-style: none;
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .strip li {
    border-bottom: 1px solid var(--border);
  }

  .strip a {
    display: grid;
    grid-template-columns: 44px 1fr;
    gap: 12px;
    align-items: center;
    padding: 8px 0;
  }

  .strip a:hover .track-name,
  .strip a:focus-visible .track-name {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .strip a:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .strip img {
    width: 44px;
    height: 44px;
    object-fit: cover;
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

  .track-name {
    font-size: 14px;
  }

  .track-meta {
    font-size: 11px;
    color: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .cell,
    .tiles img {
      transition: none;
    }
  }
</style>
