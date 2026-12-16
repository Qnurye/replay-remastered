<script lang="ts">
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const AXIS_TITLES = {
    format: '形态',
    recency: '时间',
    focus: '集中度',
  } as const;

  const identity = $derived(report.identity);
  const position = (value: number) => `${Math.max(0, Math.min(1, value)) * 100}%`;
  const score = (value: number) => value.toFixed(2);
</script>

<article class="slide">
  <p class="kicker">你是哪一类听众</p>

  <header class="identity">
    <h1 class="label">{identity.label}</h1>
    <p class="subtitle">{identity.subtitle}</p>
  </header>

  <section class="rules" aria-label="身份标签的计算规则">
    <h2 class="rules-title">规则表</h2>
    {#each identity.axes as axis (axis.id)}
      <div class="axis">
        <div class="axis-head">
          <span class="axis-name">{AXIS_TITLES[axis.id]}</span>
          <span class="axis-chosen">{axis.chosenLabel}</span>
        </div>
        <div class="poles">
          <span class:is-chosen={axis.chosenLabel === axis.rightLabel}>{axis.rightLabel}</span>
          <span class:is-chosen={axis.chosenLabel === axis.leftLabel}>{axis.leftLabel}</span>
        </div>
        <div class="scale">
          <span class="threshold" style={`left: ${position(axis.threshold)}`}></span>
          <span class="score" style={`left: ${position(axis.score)}`}></span>
        </div>
        <div class="numbers tabular">
          <span>得分 {score(axis.score)}</span>
          <span>阈值 {score(axis.threshold)}</span>
        </div>
        <p class="metric">{axis.metricText}</p>
        <p class="formula tabular">{axis.formulaText}</p>
      </div>
    {/each}
    <p class="summary">{identity.ruleSummary}</p>
  </section>

  {#if report.tierB}
    <section class="tier-b" aria-label="深度模式">
      <h2 class="rules-title">深度模式</h2>
      <dl class="tier-b-stats">
        <div>
          <dt>最长连续收听</dt>
          <dd class="tabular">{report.tierB.longestStreakDays} 天</dd>
        </div>
        <div>
          <dt>跳过率</dt>
          <dd class="tabular">{Math.round(report.tierB.skipRate * 100)}%</dd>
        </div>
        <div>
          <dt>总播放</dt>
          <dd class="tabular">{report.tierB.totalPlays.toLocaleString('zh-CN')}</dd>
        </div>
      </dl>
      {#if report.tierB.monthlyTop.length > 0}
        <ol class="months">
          {#each report.tierB.monthlyTop as month (month.month)}
            <li>
              <span class="tabular month">{month.month}</span>
              <span class="month-track">{month.topTrack}</span>
              <span class="month-artist">{month.topArtist}</span>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.16em;
    color: var(--text-muted);
  }

  .label {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(42px, 12vw, 56px);
    line-height: 1.02;
    letter-spacing: -0.01em;
  }

  .subtitle {
    margin: 12px 0 0;
    font-size: 15px;
    line-height: 1.6;
    color: var(--text-secondary);
  }

  .rules {
    border-top: 1px solid var(--text-secondary);
  }

  .rules-title {
    margin: 8px 0 4px;
    font-family: var(--font-ui);
    font-weight: 400;
    font-size: 10px;
    letter-spacing: 0.16em;
    color: var(--text-muted);
  }

  .axis {
    padding: 12px 0 14px;
    border-bottom: 1px solid var(--border);
  }

  .axis-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }

  .axis-name {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .axis-chosen {
    font-family: var(--font-display);
    font-size: 20px;
    color: var(--accent);
  }

  .poles {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    font-size: 12px;
    color: var(--text-muted);
  }

  .poles .is-chosen {
    color: var(--text-primary);
  }

  .scale {
    position: relative;
    height: 1px;
    margin: 10px 0 8px;
    background: var(--border);
  }

  .threshold {
    position: absolute;
    top: -6px;
    width: 1px;
    height: 13px;
    background: var(--text-muted);
  }

  .score {
    position: absolute;
    top: -4px;
    width: 9px;
    height: 9px;
    margin-left: -4.5px;
    border-radius: 50%;
    background: var(--accent);
  }

  .numbers {
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: var(--text-muted);
  }

  .metric {
    margin: 10px 0 0;
    font-size: 13px;
    line-height: 1.55;
    color: var(--text-secondary);
  }

  .formula {
    margin: 6px 0 0;
    font-size: 11px;
    line-height: 1.55;
    color: var(--text-muted);
    word-break: break-word;
  }

  .summary {
    margin: 14px 0 0;
    font-size: 13px;
    line-height: 1.65;
    color: var(--text-secondary);
  }

  .tier-b {
    border-top: 1px solid var(--border);
  }

  .tier-b-stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin: 8px 0 12px;
  }

  .tier-b-stats dt {
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .tier-b-stats dd {
    margin: 4px 0 0;
    font-size: 17px;
  }

  .months {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .months li {
    display: grid;
    grid-template-columns: 64px 1fr auto;
    gap: 10px;
    align-items: baseline;
    padding: 5px 0;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
  }

  .month {
    font-size: 10px;
    color: var(--text-muted);
  }

  .month-track,
  .month-artist {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .month-artist {
    max-width: 120px;
    font-size: 11px;
    color: var(--text-muted);
  }
</style>
