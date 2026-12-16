<script lang="ts">
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  let spotlightIndex = $state(0);

  const songs = $derived(report.topSongs.slice(0, 10));
  const spotlight = $derived(songs[Math.min(spotlightIndex, songs.length - 1)]);

  const pad = (value: number) => String(value).padStart(2, '0');
  const duration = (millis: number) => {
    const seconds = Math.round(millis / 1000);
    return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
  };
</script>

<article class="slide">
  <p class="kicker">Top 歌曲</p>

  {#if spotlight}
    <figure class="spotlight" style={`--spot: ${spotlight.palette.accent}`}>
      {#key spotlight.id}
        <img class="cover" src={spotlight.artwork.url} alt={`${spotlight.albumName} 封面`} decoding="async" />
      {/key}
      <figcaption>
        <span class="tabular spot-rank">{pad(spotlight.rank)}</span>
        <span class="spot-title">{spotlight.name}</span>
        <span class="spot-meta">{spotlight.albumName} · <span class="tabular">{spotlight.releaseYear}</span></span>
      </figcaption>
    </figure>
  {/if}

  <ol class="tracklist" data-interactive>
    {#each songs as song, index (song.id)}
      <li class:is-spot={index === spotlightIndex}>
        <button
          type="button"
          class="row"
          aria-pressed={index === spotlightIndex}
          onpointerenter={() => (spotlightIndex = index)}
          onfocus={() => (spotlightIndex = index)}
          onclick={() => (spotlightIndex = index)}
        >
          <span class="tabular rank">{pad(song.rank)}</span>
          <span class="names">
            <span class="name">{song.name}</span>
            <span class="artist">{song.artistName}</span>
          </span>
          <span class="tabular length">{duration(song.durationInMillis)}</span>
        </button>
        <a
          class="open"
          href={song.appleMusicUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`在 Apple Music 中打开 ${song.name}`}
        >
          打开
        </a>
      </li>
    {/each}
  </ol>

  <p class="verdict">{report.topSongsVerdict}</p>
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

  .spotlight {
    display: grid;
    grid-template-columns: 132px 1fr;
    gap: 16px;
    align-items: end;
    margin: 0;
  }

  .cover {
    display: block;
    width: 132px;
    height: 132px;
    object-fit: cover;
    border: 1px solid var(--border);
    box-shadow: 0 20px 40px -24px rgba(0, 0, 0, 0.6);
    animation: reveal 360ms var(--ease-editorial);
  }

  @keyframes reveal {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }

  figcaption {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding-bottom: 2px;
    border-bottom: 2px solid var(--spot);
    transition: border-color 360ms var(--ease-editorial);
  }

  .spot-rank {
    font-size: 11px;
    color: var(--text-muted);
  }

  .spot-title {
    font-family: var(--font-display);
    font-size: 24px;
    line-height: 1.12;
  }

  .spot-meta {
    padding-bottom: 8px;
    font-size: 12px;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tracklist {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .tracklist li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    border-bottom: 1px solid var(--border);
  }

  .row {
    display: grid;
    grid-template-columns: 28px 1fr auto;
    gap: 12px;
    align-items: center;
    padding: 9px 0;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }

  .row:focus-visible {
    outline: none;
  }

  .rank {
    font-size: 11px;
    color: var(--text-muted);
    transition: color 200ms ease;
  }

  .names {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    font-size: 14px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color 200ms ease;
  }

  .artist {
    font-size: 12px;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .length {
    font-size: 11px;
    color: var(--text-muted);
  }

  .is-spot .rank {
    color: var(--accent);
  }

  .is-spot .name {
    color: var(--text-primary);
  }

  .open {
    margin-left: 14px;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.06em;
    color: var(--text-muted);
    transition: color 200ms ease;
  }

  .open:hover,
  .open:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  .verdict {
    margin: 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }
</style>
