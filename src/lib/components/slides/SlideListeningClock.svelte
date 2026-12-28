<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { clockHourLabel, clockLabels, clockRangeLabel } from '../../i18n/clock';
  import { listeningNotes } from '../../i18n/listening-notes';
  import {
    clockRange, clockSelection, clockSongUrl, dragClock, peakPeriod, placeClockEdge, type ClockEdge, type ClockSpan,
  } from '../../listening-insights';
  import { usePagePoster } from '../../poster/page';
  import { CENTER, INNER, MOON_PATH, chartMinutes, clockSpokes, listeningClockPoster } from '../../poster/pages/chart-clock';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const songsId = $props.id();
  const clock = $derived(report.listeningClock);
  const hours = $derived(report.insights?.hourlyMs ?? []);
  const headline = $derived(report.portrait.cues['listening-clock']!.line);
  const labels = $derived(clockLabels[i18n.locale]);
  const period = $derived(clock && peakPeriod(hours, clock.peakHour));
  const spokes = $derived(clockSpokes(hours));

  interface Drag {
    id: number;
    edge: ClockEdge;
    from: ClockSpan;
    before: ClockSpan | undefined;
    x: number;
    y: number;
    hub: number;
    angle: number;
    hours: number;
  }

  let picked = $state.raw<ClockSpan>();
  let drag: Drag | null = null;
  const span = $derived(picked ?? { start: clock?.peakHour ?? 0, length: 1 });
  const endHour = $derived((span.start + span.length) % 24);
  const selected = $derived(clockRange(span.start, span.length - 1));
  const result = $derived(report.insights && clockSelection(report.insights, selected));
  const range = $derived(clockRangeLabel(selected, i18n.locale));
  const arcStart = $derived(span.start * 15 - 97.5);
  const edges = $derived([
    { edge: 'start', name: labels.start, hour: span.start, text: clockHourLabel(span.start, i18n.locale) },
    { edge: 'end', name: labels.end, hour: endHour, text: span.length === 24 ? labels.day : clockHourLabel(endHour, i18n.locale) },
  ] as const);
  const minutes = (ms: number) => chartMinutes(ms, i18n.locale);

  usePagePoster('listening-clock', page => {
    if (!clock || !result) return;
    listeningClockPoster(page, {
      headline, period, peakHour: clock.peakHour, spokes, selected, range, arcStart, result,
    });
  });

  const hourAngle = (event: PointerEvent, x: number, y: number) =>
    Math.atan2(event.clientX - x, y - event.clientY) * 12 / Math.PI;

  function begin(event: PointerEvent & { currentTarget: HTMLElement }, edge: ClockEdge) {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    const box = event.currentTarget.parentElement!.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    drag = {
      id: event.pointerId, edge, from: span, before: picked, x, y,
      hub: box.width * 0.08, angle: hourAngle(event, x, y), hours: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < drag.hub) return;
    const angle = hourAngle(event, drag.x, drag.y);
    const turn = angle - drag.angle;
    const outward = drag.edge === 'end' ? 1 : -1;
    drag.angle = angle;
    drag.hours += turn - 24 * Math.round(turn / 24);
    const reach = drag.from.length + outward * drag.hours;
    if (reach > 48) drag.hours -= outward * 24;
    else if (reach < -23) drag.hours += outward * 24;
    const next = dragClock(drag.from, drag.edge, Math.round(drag.hours));
    if (next.start !== span.start || next.length !== span.length) picked = next;
  }

  function end(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    move(event);
    drag = null;
  }

  function cancel(id: number) {
    if (drag?.id !== id) return;
    picked = drag.before;
    drag = null;
  }

  function keydown(event: KeyboardEvent, edge: ClockEdge) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
    if (event.key === 'Escape') {
      picked = drag?.before;
      drag = null;
    } else if (drag) return;
    else if (event.key in steps) picked = dragClock(span, edge, steps[event.key]);
    else if (event.key === 'Home' || event.key === 'End') picked = placeClockEdge(span, edge, event.key === 'Home' ? 0 : 23);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<div class="clock">
  <InsightSlide {headline} note={period ? listeningNotes[i18n.locale][period] : undefined}>
    {#snippet children()}
      {#if clock && result}
        <div class="selection">
          <div
            class="dial"
            role="group"
            aria-label={i18n.t('chapter.listening-clock')}
            data-interactive
            style:--inside={span.length}
          >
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
            {#each edges as { edge, name, hour, text } (edge)}
              <span
                class="handle"
                class:start={edge === 'start'}
                role="slider"
                tabindex="0"
                data-gesture="clock-dial"
                aria-label={name}
                aria-valuemin="0"
                aria-valuemax="23"
                aria-valuenow={hour}
                aria-valuetext={text}
                style:--angle={`${hour * 15 - 7.5}deg`}
                onpointerdown={event => begin(event, edge)}
                onpointermove={move}
                onpointerup={end}
                onkeydown={event => keydown(event, edge)}
                {@attach interruptDrag(cancel)}
              ></span>
            {/each}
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
    --row: 60px;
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
    width: min(100%, 41dvh, 360px);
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

  .handle {
    --size: 48px;
    --half: calc(var(--size) / 2);
    --half-hour: 2.517cqw;
    --toward: calc(
      min(var(--half), var(--inside) * var(--half-hour)) + var(--half)
      - min(var(--half), (24 - var(--inside)) * var(--half-hour))
    );
    --before: var(--toward);
    position: absolute;
    top: 50%;
    left: 50%;
    width: var(--size);
    height: var(--size);
    transform-origin: 0 0;
    transform: rotate(var(--angle)) translate(calc(-1 * var(--before)), calc(-19.231cqw - var(--half)));
    touch-action: none;
    cursor: grab;
    outline: none;
  }

  .handle.start {
    --before: calc(var(--size) - var(--toward));
  }

  .handle:active {
    cursor: grabbing;
  }

  .handle::before {
    content: '';
    position: absolute;
    top: 50%;
    left: var(--before);
    width: 2.9cqw;
    height: 2.9cqw;
    margin: -1.45cqw;
    border-radius: 50%;
    background: currentColor;
    pointer-events: none;
    transition: transform 160ms var(--ease-editorial);
  }

  .handle:active::before {
    transform: scale(1.35);
  }

  .handle:focus-visible::before {
    outline: 2px solid currentColor;
    outline-offset: 3px;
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
    min-height: var(--row);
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
    padding-block: 4px;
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

    .handle::before {
      transition: none;
    }
  }
</style>
