<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { clockHourLabel, clockLabels, clockRangeLabel } from '../../i18n/clock';
  import { listeningNotes } from '../../i18n/listening-notes';
  import { clockRange, clockSelection, clockSongUrl, moveClockStart, peakPeriod, type ClockSpan } from '../../listening-insights';
  import { usePagePoster } from '../../poster/page';
  import { CENTER, INNER, MOON_PATH, chartMinutes, clockSpokes, listeningClockPoster } from '../../poster/pages/chart-clock';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import GlassLens from '../../ui/GlassLens.svelte';
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const songsId = $props.id();
  const dayHours = Array.from({ length: 24 }, (_, hour) => hour);
  const clock = $derived(report.listeningClock);
  const hours = $derived(report.insights?.hourlyMs ?? []);
  const headline = $derived(report.portrait.cues['listening-clock']!.line);
  const labels = $derived(clockLabels[i18n.locale]);
  const period = $derived(clock && peakPeriod(hours, clock.peakHour));
  const spokes = $derived(clockSpokes(hours));

  let picked = $state.raw<ClockSpan>();
  const span = $derived(picked ?? { start: clock?.peakHour ?? 0, length: 1 });
  const endHour = $derived((span.start + span.length) % 24);
  const selected = $derived(clockRange(span.start, span.length - 1));
  const result = $derived(report.insights && clockSelection(report.insights, selected));
  const range = $derived(clockRangeLabel(selected, i18n.locale));
  const arcStart = $derived(span.start * 15 - 97.5);
  const startOptions = $derived(dayHours.map(hour => ({
    value: hour, label: clockHourLabel(hour, i18n.locale),
    disabled: hour === endHour && span.length > 1 && span.length < 24,
  })));
  const endOptions = $derived(dayHours.map(offset => ({
    value: offset + 1,
    label: offset === 23 ? labels.day : clockHourLabel((span.start + offset + 1) % 24, i18n.locale),
  })));
  const minutes = (ms: number) => chartMinutes(ms, i18n.locale);

  usePagePoster('listening-clock', page => {
    if (!clock || !result) return;
    listeningClockPoster(page, {
      headline, period, peakHour: clock.peakHour, spokes, selected, range, arcStart, result,
    });
  });
</script>

{#snippet hourSelect(label: string, hour: number, value: number, options: { value: number; label: string; disabled?: boolean }[], choose: (value: number) => void)}
  <label class="hour-select">
    <GlassLens />
    <span class="edge">{label}</span>
    <span class="hour" aria-hidden="true">{clockHourLabel(hour, i18n.locale)}</span>
    <svg viewBox="0 0 10 14" aria-hidden="true"><path d="M2 5l3-3 3 3M2 9l3 3 3-3" /></svg>
    <select data-page-swipe {value} onchange={event => choose(Number(event.currentTarget.value))}>
      {#each options as option (option.value)}
        <option value={option.value} disabled={option.disabled}>{option.label}</option>
      {/each}
    </select>
  </label>
{/snippet}

<div class="clock">
  <InsightSlide {headline} note={period ? listeningNotes[i18n.locale][period] : undefined}>
    {#snippet children()}
      {#if clock && result}
        <div class="selection">
          <div class="dial" data-interactive>
            <svg viewBox="-10 -10 260 260" aria-hidden="true">
              <g class="ticks">
                <text x="120" y="-3">00</text>
                <text x="243" y="120">06</text>
                <text x="120" y="243">12</text>
                <text x="-3" y="120">18</text>
              </g>
              <circle class="face" cx={CENTER} cy={CENTER} r={INNER - 10} />
              <circle
                class="arc"
                cx={CENTER} cy={CENTER} r={INNER - 10}
                pathLength="24"
                stroke-dasharray={`${selected.length} 24`}
                transform={`rotate(${arcStart} ${CENTER} ${CENTER})`}
              />
              {#each spokes as spoke (spoke.hour)}
                <line
                  class="spoke"
                  class:chosen={selected.includes(spoke.hour)}
                  x1={spoke.x1.toFixed(2)}
                  y1={spoke.y1.toFixed(2)}
                  x2={spoke.x2.toFixed(2)}
                  y2={spoke.y2.toFixed(2)}
                  style:--delay={`${spoke.hour * 18}ms`}
                />
              {/each}
              <g class="mark" transform="translate(120 87)">
                <path d={MOON_PATH} />
              </g>
              <g class="mark" transform="translate(120 153)">
                <circle r="3.4" />
                {#each [0, 45, 90, 135, 180, 225, 270, 315] as turn (turn)}
                  <line y1="-6" y2="-8.4" transform={`rotate(${turn})`} />
                {/each}
              </g>
            </svg>
            <div class="readout" aria-live="polite" aria-atomic="true">
              <strong class:wide={range.replace(/\s/g, '').length > 8}><RollingNumber value={range} order={span.start + span.length / 25} /></strong>
              <span><RollingNumber value={minutes(result.ms)} /></span>
            </div>
          </div>
          <div class="hours" role="group" aria-label={i18n.t('chapter.listening-clock')}>
            {@render hourSelect(labels.from, span.start, span.start, startOptions, start => picked = moveClockStart(span, start))}
            {@render hourSelect(labels.to, endHour, span.length, endOptions, length => picked = { ...span, length })}
          </div>
          <div class="tracks" aria-live="polite" aria-atomic="true">
            {#if result.songs.length}
              <h2 id={songsId}>{labels.songs}</h2>
              <ol aria-labelledby={songsId}>
                {#each result.songs as { song, ms }, index}
                  {@const songTitle = catalogLabel(song.name)}
                  {@const link = appleMusicLink(clockSongUrl(song, report.analysis.tracks))}
                  <li>
                    <span class="rank">0{index + 1}</span>
                    <div lang={catalogLang(i18n.locale, song.name, song.artistName)}>
                      <strong dir="auto" title={songTitle}>
                        {#if link.href}<a data-action="song-link" draggable="false" {...link}>{songTitle}</a>{:else}{songTitle}{/if}
                      </strong>
                      <span dir="auto">{catalogLabel(song.artistName || song.albumName)}</span>
                    </div>
                    <span class="time"><RollingNumber value={minutes(ms)} /></span>
                  </li>
                {/each}
              </ol>
            {:else}
              <p>{result.ms ? labels.unknown : labels.empty}</p>
            {/if}
          </div>
        </div>
      {/if}
    {/snippet}
  </InsightSlide>
</div>

<style>
  .clock {
    --row: clamp(46px, 6.2dvh, 56px);
    --insight-gap: clamp(12px, 2.6dvh, 24px);
  }

  @media (max-width: 719px) {
    .clock {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-height: calc(100svh - 130px);
      align-items: center;
    }
  }

  .selection {
    width: min(100%, 372px);
    margin: 0 auto;
    text-align: center;
    font-family: var(--font-ui);
    color: var(--text-primary);
  }

  .dial {
    position: relative;
    width: min(100%, 40dvh, 340px);
    margin: 0 auto;
    container-type: inline-size;
  }

  svg {
    display: block;
    fill: none;
    stroke-linecap: round;
  }

  .dial svg {
    width: 100%;
  }

  .ticks {
    fill: var(--text-secondary);
    text-anchor: middle;
    dominant-baseline: central;
    font: 500 9.5px var(--font-mono);
  }

  .face {
    stroke: currentColor;
    opacity: 0.15;
  }

  .arc {
    stroke: currentColor;
    stroke-width: 1.8;
  }

  .spoke {
    stroke: color-mix(in srgb, currentColor 34%, transparent);
    stroke-width: 7;
    transform-box: view-box;
    transform-origin: 50% 50%;
    animation: spoke-in 480ms var(--ease-editorial) var(--delay) both;
  }

  .spoke.chosen {
    stroke: currentColor;
  }

  .mark {
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linejoin: round;
  }

  .readout {
    position: absolute;
    inset: 0;
    display: grid;
    align-content: center;
    gap: 1cqw;
    font-size: 4.1cqw;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  .readout strong {
    font: 600 4.9cqw/5.9cqw var(--font-ui);
    letter-spacing: -0.02em;
    white-space: nowrap;
  }

  .readout strong.wide {
    font-size: 3.8cqw;
  }

  .hours {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-top: clamp(8px, 1.4dvh, 14px);
  }

  .hour-select {
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 16px;
    border-radius: var(--radius-pill);
    color: var(--lg-ink);
    font-size: 15px;
    line-height: 1.2;
    text-align: start;
    white-space: nowrap;
  }

  .hour-select:has(select:focus-visible) {
    outline: 2px solid var(--text-primary);
    outline-offset: 2px;
  }

  .edge {
    opacity: 0.72;
  }

  .hour {
    flex: 1;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .hour-select svg {
    flex: none;
    width: 10px;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linejoin: round;
  }

  select {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    border: 0;
    border-radius: inherit;
    opacity: 0;
    background: #fff;
    color: #111;
    font: 16px var(--font-ui);
    cursor: pointer;
  }

  p {
    margin: 0;
    color: var(--text-secondary);
    font-size: 13px;
    text-align: start;
    text-wrap: balance;
  }

  .tracks {
    margin-top: clamp(16px, 3.2dvh, 32px);
    min-height: calc(3 * var(--row) + 28px);
  }

  h2 {
    margin: 0 0 8px;
    color: var(--text-primary);
    font: 600 15px/20px var(--font-ui);
    letter-spacing: normal;
    text-align: start;
  }

  ol {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    text-align: start;
    height: var(--row);
    font-size: 13px;
  }

  .rank {
    font-family: var(--font-mono);
    color: var(--text-secondary);
  }

  li div {
    position: relative;
    display: grid;
    align-content: center;
    align-self: stretch;
    min-width: 0;
  }

  a::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-xs);
  }

  a:hover,
  a:focus-visible {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  a:focus-visible {
    outline: none;
  }

  a:focus-visible::after {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  li strong {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font: 500 clamp(14px, 1.8dvh, 15px)/1.15 var(--font-body);
  }

  li div span {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    margin-top: 2px;
    line-height: 1.1;
    color: var(--text-secondary);
  }

  .time {
    font-variant-numeric: tabular-nums;
  }

  @keyframes spoke-in {
    from {
      opacity: 0;
      transform: scale(0.8);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spoke {
      animation: none;
    }
  }
</style>
