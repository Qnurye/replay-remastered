<script lang="ts">
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const data = $derived(report.composers);
  const items = $derived(data.items.slice(0, 8));
  const coveragePercent = $derived(Math.round(Math.max(0, Math.min(1, data.coverageRatio)) * 100));

  const pad = (value: number) => String(value).padStart(2, '0');
</script>

<article class="slide">
  <p class="kicker">作曲者榜</p>

  <h1 class="headline">{data.headline}</h1>

  <section class="coverage" aria-label="作曲者信息覆盖率">
    <div class="coverage-row">
      <span class="coverage-label">作曲者署名覆盖</span>
      <span class="tabular coverage-value">{data.coveredCount} / {data.totalCount}</span>
    </div>
    <div class="coverage-track">
      <span class="coverage-fill" style={`width: ${coveragePercent}%`}></span>
    </div>
    <span class="tabular coverage-percent">{coveragePercent}%</span>
  </section>

  {#if items.length > 0}
    <ol class="sheet">
      {#each items as composer (composer.name)}
        <li class="entry">
          <span class="tabular rank">{pad(composer.rank)}</span>
          <img src={composer.artwork.url} alt="" width="44" height="44" loading="lazy" decoding="async" />
          <span class="body">
            <span class="name">{composer.name}</span>
            <span class="works">{composer.topSongs.slice(0, 2).map((song) => song.name).join(' / ')}</span>
          </span>
          <span class="counts tabular">
            <span>{composer.songCount} 首</span>
            <span class="muted">{composer.albumCount} 张</span>
          </span>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="empty">今年的歌曲里，作曲者署名还不足以排出一张榜单。</p>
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
    font-size: clamp(28px, 8vw, 36px);
    line-height: 1.14;
  }

  .coverage {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 8px 12px;
  }

  .coverage-row {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--text-muted);
  }

  .coverage-label {
    font-family: var(--font-ui);
    letter-spacing: 0.08em;
  }

  .coverage-value {
    color: var(--text-secondary);
  }

  .coverage-track {
    position: relative;
    height: 1px;
    background: var(--border);
  }

  .coverage-fill {
    position: absolute;
    left: 0;
    top: -1px;
    height: 3px;
    background: var(--accent);
  }

  .coverage-percent {
    font-size: 12px;
    color: var(--accent);
  }

  .sheet {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .entry {
    display: grid;
    grid-template-columns: 22px 44px 1fr auto;
    gap: 12px;
    align-items: center;
    padding: 10px 0;
    border-bottom: 1px solid var(--border);
  }

  .rank {
    font-size: 11px;
    color: var(--text-muted);
  }

  .entry:first-child .rank {
    color: var(--accent);
  }

  .entry img {
    display: block;
    width: 44px;
    height: 44px;
    object-fit: cover;
    border: 1px solid var(--border);
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name {
    font-family: var(--font-display);
    font-size: 19px;
    line-height: 1.15;
  }

  .works {
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .counts {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    font-size: 11px;
  }

  .muted {
    color: var(--text-muted);
  }

  .empty {
    margin: 0;
    padding: 18px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    font-size: 14px;
    color: var(--text-secondary);
  }

  .judgment {
    margin: 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }
</style>
