<script lang="ts">
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const data = $derived(report.artistsAndAlbums);
  const albums = $derived(data.albums.slice(0, 5));
  const artists = $derived(data.artists.slice(0, 5));
  const overlapPercent = $derived(Math.round(Math.max(0, Math.min(1, data.overlapRatio)) * 100));
  const top50Base = $derived(Math.min(50, report.summaryCounts.songs || 50));

  const pad = (value: number) => String(value).padStart(2, '0');
</script>

<article class="slide">
  <p class="kicker">歌手与专辑</p>

  <h1 class="headline">{data.headline}</h1>

  <section class="gauge" aria-label="专辑榜与歌曲榜的重合度">
    <div class="gauge-scale">
      <span class:is-chosen={!data.isAlbumListener}>单曲型</span>
      <span class="tabular gauge-value">{overlapPercent}%</span>
      <span class:is-chosen={data.isAlbumListener}>专辑型</span>
    </div>
    <div class="gauge-track">
      <span class="gauge-fill" style={`width: ${overlapPercent}%`}></span>
      <span class="gauge-mark" style={`left: ${overlapPercent}%`}></span>
    </div>
    <p class="gauge-note">
      前 10 首歌里有 <span class="tabular">{data.top10InTop5Albums}</span> 首来自前 5 张专辑；前
      <span class="tabular">{top50Base}</span> 首里有 <span class="tabular">{data.top50InTop10Albums}</span> 首来自前 10 张专辑。
    </p>
  </section>

  <div class="columns">
    <section>
      <h2 class="column-title">Top 专辑</h2>
      <ol class="albums">
        {#each albums as album (album.id)}
          <li>
            <a href={album.appleMusicUrl} target="_blank" rel="noopener noreferrer" class="album">
              <img src={album.artwork.url} alt="" width="48" height="48" loading="lazy" decoding="async" />
              <span class="album-text">
                <span class="album-name">{album.name}</span>
                <span class="album-meta">{album.artistName}</span>
              </span>
              <span class="tabular rank">{pad(album.rank)}</span>
            </a>
          </li>
        {/each}
      </ol>
    </section>

    <section>
      <h2 class="column-title">Top 歌手</h2>
      <ol class="artists">
        {#each artists as artist (artist.id)}
          <li>
            <a href={artist.appleMusicUrl} target="_blank" rel="noopener noreferrer" class="artist">
              <span class="tabular rank">{pad(artist.rank)}</span>
              <span class="artist-name">{artist.name}</span>
            </a>
          </li>
        {/each}
      </ol>
    </section>
  </div>

  <p class="judgment">{data.judgment}</p>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 20px;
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
    font-size: clamp(28px, 8vw, 36px);
    line-height: 1.14;
  }

  .gauge {
    padding: 14px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }

  .gauge-scale {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .gauge-scale .is-chosen {
    color: var(--text-primary);
  }

  .gauge-value {
    font-size: 22px;
    letter-spacing: 0;
    color: var(--accent);
  }

  .gauge-track {
    position: relative;
    height: 1px;
    margin: 12px 0;
    background: var(--border);
  }

  .gauge-fill {
    position: absolute;
    left: 0;
    top: 0;
    height: 1px;
    background: var(--accent);
  }

  .gauge-mark {
    position: absolute;
    top: -5px;
    width: 1px;
    height: 11px;
    background: var(--text-primary);
  }

  .gauge-note {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--text-secondary);
  }

  .columns {
    display: grid;
    grid-template-columns: 1.5fr 1fr;
    gap: 18px;
  }

  .column-title {
    margin: 0 0 8px;
    font-family: var(--font-ui);
    font-weight: 400;
    font-size: 10px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .album {
    display: grid;
    grid-template-columns: 40px 1fr auto;
    gap: 10px;
    align-items: center;
    padding: 6px 0;
  }

  .album img {
    display: block;
    width: 40px;
    height: 40px;
    object-fit: cover;
    border: 1px solid var(--border);
  }

  .album-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .album-name,
  .album-meta,
  .artist-name {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .album-name {
    font-size: 13px;
  }

  .album-meta {
    font-size: 11px;
    color: var(--text-muted);
  }

  .rank {
    font-size: 10px;
    color: var(--text-muted);
  }

  .artists li {
    border-bottom: 1px solid var(--border);
  }

  .artist {
    display: grid;
    grid-template-columns: 22px 1fr;
    align-items: baseline;
    padding: 12px 0 10px;
  }

  .artist-name {
    font-family: var(--font-display);
    font-size: 18px;
  }

  .album:hover .album-name,
  .album:focus-visible .album-name,
  .artist:hover .artist-name,
  .artist:focus-visible .artist-name {
    color: var(--accent);
  }

  .album:focus-visible,
  .artist:focus-visible {
    outline: none;
  }

  .judgment {
    margin: 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }
</style>
