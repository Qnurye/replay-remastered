<script lang="ts">
  import type { GenreCell, ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  let selectedName = $state<string | null>(null);

  const data = $derived(report.genreMap);
  const genres = $derived(data.genres);
  const selected = $derived(genres.find((genre) => genre.name === selectedName) ?? genres[0]);

  const coversFor = (genre: GenreCell) => {
    const urls = [...new Set(genre.songs.map((song) => song.artwork.url))];
    return urls.slice(0, genre.rect.w * genre.rect.h > 900 ? 4 : 1);
  };
  const percent = (share: number) => Math.round(share * 100);
  const pad = (value: number) => String(value).padStart(2, '0');
</script>

<article class="slide">
  <p class="kicker">流派地图</p>

  <h1 class="headline">{data.headline}</h1>

  <div class="map" data-interactive>
    {#each genres as genre (genre.name)}
      {@const covers = coversFor(genre)}
      <button
        type="button"
        class="cell"
        class:is-selected={genre.name === selected?.name}
        style={`left: ${genre.rect.x}%; top: ${genre.rect.y}%; width: ${genre.rect.w}%; height: ${genre.rect.h}%; --cell-bg: ${genre.dominantColor}; --cell-text: ${genre.textColor}`}
        aria-pressed={genre.name === selected?.name}
        aria-label={`${genre.name}，${percent(genre.share)}%`}
        onclick={() => (selectedName = genre.name)}
      >
        <span class="tiles" class:is-quad={covers.length > 1} aria-hidden="true">
          {#each covers as url (url)}
            <img src={url} alt="" loading="lazy" decoding="async" />
          {/each}
        </span>
        <span class="scrim" aria-hidden="true"></span>
        <span class="label">
          <span class="genre-name">{genre.name}</span>
          <span class="tabular genre-share">{percent(genre.share)}%</span>
        </span>
      </button>
    {/each}
  </div>

  {#if selected}
    <section class="detail" aria-live="polite">
      <header class="detail-head">
        <h2 class="detail-name">{selected.name}</h2>
        <span class="tabular detail-count">{selected.count} 首 · {percent(selected.share)}%</span>
      </header>
      <ol class="tracks">
        {#each selected.songs.slice(0, 5) as song (song.id)}
          <li>
            <a href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
              <span class="tabular rank">{pad(song.rank)}</span>
              <span class="track-name">{song.name}</span>
              <span class="track-artist">{song.artistName}</span>
            </a>
          </li>
        {/each}
      </ol>
    </section>
  {/if}

  <p class="judgment">{data.judgment}</p>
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
    font-size: 11px;
    letter-spacing: 0.16em;
    color: var(--text-muted);
  }

  .headline {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(26px, 7.6vw, 34px);
    line-height: 1.16;
  }

  .map {
    position: relative;
    width: 100%;
    aspect-ratio: 1 / 1.05;
    background: var(--bg-elevated);
  }

  .cell {
    position: absolute;
    padding: 0;
    border: 0;
    overflow: hidden;
    background: var(--cell-bg);
    color: var(--cell-text);
    text-align: left;
    cursor: pointer;
    box-shadow: inset 0 0 0 1px var(--bg);
  }

  .tiles {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: 1fr;
    opacity: 0.72;
    transition: opacity 300ms var(--ease-editorial);
  }

  .tiles.is-quad {
    grid-template-columns: 1fr 1fr;
    grid-auto-rows: 1fr;
  }

  .tiles img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    min-height: 0;
  }

  .scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      color-mix(in srgb, var(--cell-bg) 88%, transparent) 0%,
      color-mix(in srgb, var(--cell-bg) 30%, transparent) 55%,
      transparent 100%
    );
  }

  .label {
    position: absolute;
    left: 8px;
    right: 8px;
    bottom: 7px;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 6px;
  }

  .genre-name {
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .genre-share {
    font-size: 10px;
    opacity: 0.85;
  }

  .cell.is-selected .tiles,
  .cell:hover .tiles {
    opacity: 1;
  }

  .cell.is-selected {
    box-shadow:
      inset 0 0 0 1px var(--bg),
      inset 0 0 0 3px var(--text-primary);
  }

  .cell:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -4px;
  }

  .detail {
    border-top: 1px solid var(--border);
  }

  .detail-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 10px 0 6px;
  }

  .detail-name {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 22px;
  }

  .detail-count {
    font-size: 11px;
    color: var(--text-muted);
  }

  .tracks {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .tracks a {
    display: grid;
    grid-template-columns: 24px 1fr auto;
    gap: 10px;
    align-items: baseline;
    padding: 6px 0;
    border-bottom: 1px solid var(--border);
  }

  .rank {
    font-size: 10px;
    color: var(--text-muted);
  }

  .track-name,
  .track-artist {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .track-name {
    font-size: 13px;
  }

  .track-artist {
    max-width: 130px;
    font-size: 11px;
    color: var(--text-muted);
  }

  .tracks a:hover .track-name,
  .tracks a:focus-visible .track-name {
    color: var(--accent);
  }

  .tracks a:focus-visible {
    outline: none;
  }

  .judgment {
    margin: 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }
</style>
