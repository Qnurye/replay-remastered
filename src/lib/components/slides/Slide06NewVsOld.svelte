<script lang="ts">
  import type { RankedSong, ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const STANCES = [
    { id: 'fresh', label: '追新' },
    { id: 'balanced', label: '新旧并置' },
    { id: 'archival', label: '守旧' },
  ] as const;

  const data = $derived(report.newVsOld);
  const recentIncludesCurrent = $derived(
    data.currentYearShare + data.recentFiveYearsShare + data.catalogShare > 1.001,
  );
  const recentOnlyShare = $derived(
    recentIncludesCurrent ? Math.max(0, data.recentFiveYearsShare - data.currentYearShare) : data.recentFiveYearsShare,
  );
  const recentOnlyCount = $derived(
    recentIncludesCurrent ? Math.max(0, data.recentFiveYearsCount - data.currentYearCount) : data.recentFiveYearsCount,
  );
  const segments = $derived.by(() => {
    const parts = [
      { key: 'current', label: `${report.year} 年发行`, share: data.currentYearShare, count: data.currentYearCount },
      { key: 'recent', label: '近五年', share: recentOnlyShare, count: recentOnlyCount },
      { key: 'catalog', label: '五年以前', share: data.catalogShare, count: data.catalogCount },
    ];
    const total = parts.reduce((sum, part) => sum + part.share, 0) || 1;
    return parts.map((part) => ({ ...part, width: (part.share / total) * 100 }));
  });
  const representatives = $derived(
    [
      { label: '新', song: data.representativeNew },
      { label: '旧', song: data.representativeOld },
    ].filter((entry): entry is { label: string; song: RankedSong } => entry.song !== undefined),
  );

  const percent = (share: number) => Math.round(share * 100);
</script>

<article class="slide">
  <p class="kicker">新歌 vs 老歌</p>

  <div class="stances" role="list" aria-label="倾向">
    {#each STANCES as stance (stance.id)}
      <span role="listitem" class="stance" class:is-chosen={stance.id === data.stance}>{stance.label}</span>
    {/each}
  </div>

  <h1 class="headline">{data.headline}</h1>

  <section class="split" aria-label="发行时间构成">
    <div class="bar">
      {#each segments as segment (segment.key)}
        <span class="segment segment-{segment.key}" style={`width: ${segment.width}%`}></span>
      {/each}
    </div>
    <dl class="legend">
      {#each segments as segment (segment.key)}
        <div>
          <dt><span class="key segment-{segment.key}"></span>{segment.label}</dt>
          <dd>
            <span class="tabular share">{percent(segment.share)}%</span>
            <span class="tabular count">{segment.count} 首</span>
          </dd>
        </div>
      {/each}
    </dl>
  </section>

  {#if representatives.length > 0}
    <div class="pair">
      {#each representatives as entry (entry.label)}
        <a class="rep" href={entry.song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
          <img src={entry.song.artwork.url} alt="" loading="lazy" decoding="async" />
          <span class="rep-label">{entry.label} · <span class="tabular">{entry.song.releaseYear}</span></span>
          <span class="rep-name">{entry.song.name}</span>
          <span class="rep-artist">{entry.song.artistName}</span>
        </a>
      {/each}
    </div>
  {/if}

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

  .stances {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border);
  }

  .stance {
    font-family: var(--font-display);
    font-size: 20px;
    color: var(--text-muted);
    opacity: 0.55;
  }

  .stance.is-chosen {
    font-size: 44px;
    line-height: 1;
    color: var(--text-primary);
    opacity: 1;
  }

  .headline {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(24px, 7vw, 30px);
    line-height: 1.2;
  }

  .bar {
    display: flex;
    height: 14px;
    gap: 2px;
  }

  .segment {
    display: block;
    min-width: 2px;
    transition: width var(--duration-slide) var(--ease-editorial);
  }

  .segment-current {
    background: var(--accent);
  }

  .segment-recent {
    background: var(--text-secondary);
  }

  .segment-catalog {
    background: var(--text-muted);
    opacity: 0.6;
  }

  .legend {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin: 12px 0 0;
  }

  .legend dt {
    display: flex;
    align-items: center;
    gap: 6px;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .key {
    width: 8px;
    height: 8px;
  }

  .legend dd {
    display: flex;
    flex-direction: column;
    margin: 6px 0 0;
  }

  .share {
    font-size: 24px;
    color: var(--text-primary);
  }

  .count {
    font-size: 11px;
    color: var(--text-muted);
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }

  .rep {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .rep img {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    object-fit: cover;
    border: 1px solid var(--border);
    margin-bottom: 6px;
  }

  .rep-label {
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .rep-name,
  .rep-artist {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rep-name {
    font-size: 14px;
  }

  .rep-artist {
    font-size: 12px;
    color: var(--text-muted);
  }

  .rep:hover .rep-name,
  .rep:focus-visible .rep-name {
    color: var(--accent);
  }

  .rep:focus-visible {
    outline: none;
  }

  .judgment {
    margin: 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }
</style>
