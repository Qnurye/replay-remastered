<script lang="ts">
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const CHART_WIDTH = 382;
  const CHART_HEIGHT = 150;
  const BASELINE = CHART_HEIGHT - 18;

  let inspectedYear = $state<number | null>(null);

  const era = $derived(report.releaseEra);
  const buckets = $derived([...era.buckets].sort((a, b) => a.year - b.year));
  const firstYear = $derived(buckets[0]?.year ?? era.averageYear);
  const lastYear = $derived(buckets.at(-1)?.year ?? era.averageYear);
  const span = $derived(Math.max(1, lastYear - firstYear));
  const maxCount = $derived(Math.max(1, ...buckets.map((bucket) => bucket.count)));
  const xFor = (year: number) => 8 + ((year - firstYear) / span) * (CHART_WIDTH - 16);
  const heightFor = (count: number) => (count / maxCount) * (BASELINE - 12);
  const slotWidth = $derived(Math.max(100 / (span + 1), 2.4));
  const inspected = $derived(
    buckets.find((bucket) => bucket.year === (inspectedYear ?? era.peakYear.year)) ?? buckets[0],
  );
  const percent = (share: number) => Math.round(share * 100);
</script>

<article class="slide">
  <p class="kicker">你的音乐生在哪一年</p>

  <h1 class="headline">{era.headline}</h1>

  <figure class="chart" data-interactive>
    <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} role="img" aria-label="发行年份分布">
      <line class="axis" x1="0" x2={CHART_WIDTH} y1={BASELINE} y2={BASELINE} />
      <line
        class="average"
        x1={xFor(era.averageYear)}
        x2={xFor(era.averageYear)}
        y1="4"
        y2={BASELINE}
      />
      {#each buckets as bucket (bucket.year)}
        <line
          class="stem"
          class:is-peak={bucket.year === era.peakYear.year}
          class:is-inspected={bucket.year === inspected?.year}
          x1={xFor(bucket.year)}
          x2={xFor(bucket.year)}
          y1={BASELINE}
          y2={BASELINE - heightFor(bucket.count)}
        />
        <circle
          class="cap"
          class:is-peak={bucket.year === era.peakYear.year}
          cx={xFor(bucket.year)}
          cy={BASELINE - heightFor(bucket.count)}
          r={bucket.year === inspected?.year ? 3 : 1.6}
        />
      {/each}
      <text class="tick" x="0" y={CHART_HEIGHT - 3}>{firstYear}</text>
      <text class="tick" x={CHART_WIDTH} y={CHART_HEIGHT - 3} text-anchor="end">{lastYear}</text>
      <text class="tick average-label" x={xFor(era.averageYear)} y={CHART_HEIGHT - 3} text-anchor="middle">
        平均 {era.averageYear}
      </text>
    </svg>

    <div class="hit-layer">
      {#each buckets as bucket (bucket.year)}
        <button
          type="button"
          class="hit"
          style={`left: ${(xFor(bucket.year) / CHART_WIDTH) * 100 - slotWidth / 2}%; width: ${slotWidth}%`}
          aria-label={`${bucket.year} 年，${bucket.count} 首`}
          onpointerenter={() => (inspectedYear = bucket.year)}
          onfocus={() => (inspectedYear = bucket.year)}
          onclick={() => (inspectedYear = bucket.year)}
        ></button>
      {/each}
    </div>
  </figure>

  {#if inspected}
    <div class="inspect" aria-live="polite">
      <span class="tabular inspect-year">{inspected.year}</span>
      <span class="inspect-body">
        <span class="inspect-count tabular">{inspected.count} 首 · {percent(inspected.share)}%</span>
        <span class="inspect-song">{inspected.topSong.name} — {inspected.topSong.artistName}</span>
      </span>
    </div>
  {/if}

  <dl class="stats">
    <div>
      <dt>峰值年代</dt>
      <dd><span>{era.peakDecade.decade}</span> <span class="tabular muted">{percent(era.peakDecade.share)}%</span></dd>
    </div>
    <div>
      <dt>中位年份</dt>
      <dd class="tabular">{era.medianYear}</dd>
    </div>
    <div>
      <dt>峰值年份</dt>
      <dd class="tabular">{era.peakYear.year} <span class="muted">· {era.peakYear.count}</span></dd>
    </div>
  </dl>

  <div class="anchors">
    {#each [{ label: '最早', song: era.oldestSong }, { label: '最新', song: era.newestSong }] as anchor (anchor.label)}
      <a class="anchor" href={anchor.song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
        <img src={anchor.song.artwork.url} alt="" width="44" height="44" loading="lazy" decoding="async" />
        <span class="anchor-text">
          <span class="anchor-label">{anchor.label} <span class="tabular">{anchor.song.releaseYear}</span></span>
          <span class="anchor-song">{anchor.song.name}</span>
        </span>
      </a>
    {/each}
  </div>

  <p class="judgment">{era.judgment}</p>

  {#if report.tierB}
    <p class="tier-b">
      <span class="tier-b-label">深度模式：收听最多的一天</span>
      <span class="tabular">{report.tierB.busiestDay.date}</span>
      <span class="tabular">{report.tierB.busiestDay.minutes} 分钟 · {report.tierB.busiestDay.plays} 次播放</span>
      {#if report.tierB.busiestDay.topTrack}
        <span class="tier-b-track">{report.tierB.busiestDay.topTrack}</span>
      {/if}
    </p>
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

  .chart {
    position: relative;
    margin: 0;
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .axis {
    stroke: var(--border);
    stroke-width: 1;
  }

  .average {
    stroke: var(--text-muted);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }

  .stem {
    stroke: var(--text-secondary);
    stroke-width: 1;
    transition: stroke 200ms ease;
  }

  .stem.is-inspected {
    stroke: var(--text-primary);
    stroke-width: 1.6;
  }

  .stem.is-peak {
    stroke: var(--accent);
    stroke-width: 2;
  }

  .cap {
    fill: var(--text-secondary);
    transition: r 200ms ease;
  }

  .cap.is-peak {
    fill: var(--accent);
  }

  .tick {
    font-family: var(--font-mono);
    font-size: 9px;
    fill: var(--text-muted);
  }

  .average-label {
    font-family: var(--font-ui);
  }

  .hit-layer {
    position: absolute;
    inset: 0 0 18px;
  }

  .hit {
    position: absolute;
    top: 0;
    bottom: 0;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: crosshair;
  }

  .hit:focus-visible {
    outline: 1px solid var(--accent);
  }

  .inspect {
    display: flex;
    gap: 14px;
    align-items: baseline;
    padding: 10px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }

  .inspect-year {
    font-size: 22px;
    color: var(--accent);
  }

  .inspect-body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .inspect-count {
    font-size: 11px;
    color: var(--text-muted);
  }

  .inspect-song {
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
    margin: 0;
  }

  .stats dt {
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.12em;
    color: var(--text-muted);
  }

  .stats dd {
    margin: 4px 0 0;
    font-size: 15px;
  }

  .muted {
    color: var(--text-muted);
    font-size: 11px;
  }

  .anchors {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
  }

  .anchor {
    display: grid;
    grid-template-columns: 44px 1fr;
    gap: 10px;
    align-items: center;
    min-width: 0;
  }

  .anchor img {
    display: block;
    width: 44px;
    height: 44px;
    object-fit: cover;
    border: 1px solid var(--border);
  }

  .anchor-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .anchor-label {
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .anchor-song {
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .anchor:hover .anchor-song,
  .anchor:focus-visible .anchor-song {
    color: var(--accent);
  }

  .anchor:focus-visible {
    outline: none;
  }

  .judgment {
    margin: 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }

  .tier-b {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 0;
    padding-top: 10px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--text-secondary);
  }

  .tier-b-label {
    width: 100%;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.12em;
    color: var(--accent);
  }

  .tier-b-track {
    color: var(--text-primary);
  }
</style>
