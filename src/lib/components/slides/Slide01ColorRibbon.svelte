<script lang="ts">
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  let peekIndex = $state<number | null>(null);

  const stops = $derived(report.colorRibbon);
  const verdict = $derived(report.ribbonVerdict);
  const peek = $derived(stops[peekIndex ?? 0]);
  const gradient = $derived(
    stops.length > 1
      ? `linear-gradient(to right, ${stops.map((stop, index) => `${stop.hex} ${((index / (stops.length - 1)) * 100).toFixed(2)}%`).join(', ')})`
      : (stops[0]?.hex ?? 'var(--bg-elevated)'),
  );
  const lightnessPercent = $derived(Math.round(verdict.averageLightness <= 1 ? verdict.averageLightness * 100 : verdict.averageLightness));
</script>

<article class="slide">
  <header class="masthead">
    <p class="kicker">Replay, Rewritten</p>
    <h1 class="year tabular">{report.year}</h1>
  </header>

  <div class="ribbon-wrap" data-interactive>
    <div class="ribbon-blend" style={`background: ${gradient}`} aria-hidden="true"></div>
    <div class="ribbon" role="group" aria-label="由前 {stops.length} 首歌的封面主色织成的色带">
      {#each stops as stop, index (stop.songId)}
        <button
          type="button"
          class="stripe"
          class:is-peek={peekIndex === index}
          style={`--stripe: ${stop.hex}`}
          aria-label={`第 ${stop.rank} 名 ${stop.songName}，${stop.artistName}，${stop.hex}`}
          onpointerenter={() => (peekIndex = index)}
          onfocus={() => (peekIndex = index)}
          onclick={() => (peekIndex = index)}
        ></button>
      {/each}
    </div>
  </div>

  {#if peek}
    <p class="peek" aria-live="polite">
      <span class="peek-swatch" style={`background: ${peek.hex}`}></span>
      <span class="tabular peek-rank">{String(peek.rank).padStart(3, '0')}</span>
      <span class="peek-song">{peek.songName}</span>
      <span class="peek-artist">{peek.artistName}</span>
      <span class="tabular peek-hex">{peek.hex}</span>
    </p>
  {/if}

  <section class="verdict">
    <h2 class="headline">{verdict.headline}</h2>
    <p class="detail">{verdict.detail}</p>
  </section>

  <dl class="meta">
    <div>
      <dt>主色调</dt>
      <dd>{verdict.dominantTone}</dd>
    </div>
    <div>
      <dt>冷暖</dt>
      <dd>{verdict.temperatureLabel}</dd>
    </div>
    <div>
      <dt>平均明度</dt>
      <dd class="tabular">{lightnessPercent}%</dd>
    </div>
    <div>
      <dt>色带取样</dt>
      <dd class="tabular">{stops.length} 首</dd>
    </div>
  </dl>

  {#if report.tierB}
    <p class="footnote">
      深度模式：今年共收听 <span class="tabular">{report.tierB.totalMinutes.toLocaleString('zh-CN')}</span> 分钟
    </p>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .masthead {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    border-bottom: 1px solid var(--border);
    padding-bottom: 10px;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-display);
    font-style: italic;
    font-size: 17px;
    color: var(--text-secondary);
  }

  .year {
    margin: 0;
    font-size: 13px;
    font-weight: 400;
    letter-spacing: 0.24em;
    color: var(--text-muted);
  }

  .ribbon-wrap {
    position: relative;
    height: min(46vh, 340px);
    min-height: 220px;
    overflow: hidden;
    border-radius: 2px;
  }

  .ribbon-blend {
    position: absolute;
    inset: 0;
    filter: saturate(1.05);
  }

  .ribbon {
    position: absolute;
    inset: 0;
    display: flex;
  }

  .stripe {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: var(--stripe);
    opacity: 0;
    cursor: crosshair;
    transition:
      opacity 240ms var(--ease-editorial),
      transform 240ms var(--ease-editorial);
  }

  .stripe.is-peek,
  .stripe:focus-visible {
    opacity: 1;
    transform: scaleY(1.04);
    box-shadow:
      -1px 0 0 var(--text-primary),
      1px 0 0 var(--text-primary);
    outline: none;
    z-index: 1;
  }

  .peek {
    display: grid;
    grid-template-columns: 10px auto 1fr auto;
    grid-template-areas:
      'swatch rank song hex'
      'swatch rank artist hex';
    column-gap: 12px;
    align-items: center;
    margin: -8px 0 0;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
    min-height: 44px;
  }

  .peek-swatch {
    grid-area: swatch;
    width: 10px;
    height: 28px;
  }

  .peek-rank {
    grid-area: rank;
    color: var(--text-muted);
    font-size: 11px;
  }

  .peek-song {
    grid-area: song;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .peek-artist {
    grid-area: artist;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .peek-hex {
    grid-area: hex;
    font-size: 11px;
    color: var(--text-secondary);
    text-transform: uppercase;
  }

  .headline {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(30px, 8.4vw, 38px);
    line-height: 1.12;
    letter-spacing: -0.01em;
  }

  .detail {
    margin: 12px 0 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }

  .meta {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    margin: 0;
    border-top: 1px solid var(--border);
  }

  .meta div {
    padding: 10px 0;
    border-bottom: 1px solid var(--border);
  }

  .meta dt {
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.12em;
    color: var(--text-muted);
  }

  .meta dd {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--text-primary);
  }

  .footnote {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-muted);
  }

  .footnote .tabular {
    color: var(--accent);
  }
</style>
