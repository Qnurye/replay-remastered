<script lang="ts">
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { clockLabels, clockRangeLabel } from '../../i18n/clock';
  import { listeningNotes } from '../../i18n/listening-notes';
  import { clockRange, clockSelection, peakPeriod } from '../../listening-insights';
  import { fontFamilies } from '../../styles/font-stacks';
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const hintId = $props.id();
  const CENTER = 120;
  const INNER = 60;
  const REACH = 52;
  const MIN_REACH = 3;
  const clock = $derived(report.listeningClock);
  const hours = $derived(report.insights?.hourlyMs ?? []);
  const headline = $derived(report.portrait.cues['listening-clock']!.line);
  const labels = $derived(clockLabels[i18n.locale]);
  const period = $derived(clock && peakPeriod(hours, clock.peakHour));
  const spokes = $derived.by(() => {
    const loudest = Math.max(...hours, 1);
    return hours.map((ms, hour) => {
      const angle = hour / 24 * Math.PI * 2;
      const outer = INNER + Math.max(MIN_REACH, ms / loudest * REACH);
      const point = (radius: number) => [CENTER + radius * Math.sin(angle), CENTER - radius * Math.cos(angle)] as const;
      const [x1, y1] = point(INNER);
      const [x2, y2] = point(outer);
      return { hour, x1, y1, x2, y2 };
    });
  });

  let picked = $state<number | null>(null);
  let steps = $state(0);
  let drag: { id: number; x: number; y: number; radius: number } | null = null;
  const anchor = $derived(picked ?? clock?.peakHour ?? 0);
  const cursor = $derived((anchor + steps + 24) % 24);
  const selected = $derived(clockRange(anchor, steps));
  const result = $derived(report.insights && clockSelection(report.insights, selected));
  const range = $derived(clockRangeLabel(selected, i18n.locale));
  const arcStart = $derived(selected[0] * 15 - 97.5);
  const minutes = (ms: number) => i18n.t('facts.minutesUnit', {
    value: ms > 0 && ms < 60000 ? '<1' : i18n.number(Math.round(ms / 60000)),
  });

  function select(hour: number) {
    picked = hour;
    steps = 0;
  }

  function extend(delta: number) {
    steps = Math.max(-23, Math.min(23, steps + delta));
  }

  function pointHour(event: PointerEvent) {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) < drag.radius * 0.32) return;
    return (Math.round(Math.atan2(dx, -dy) * 12 / Math.PI) + 24) % 24;
  }

  function begin(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (!event.isPrimary || event.button !== 0) return;
    const dial = event.currentTarget;
    const box = dial.getBoundingClientRect();
    drag = { id: event.pointerId, x: box.left + box.width / 2, y: box.top + box.height / 2, radius: box.width / 2 };
    const hour = pointHour(event);
    if (hour === undefined) {
      drag = null;
      return;
    }
    dial.setPointerCapture(event.pointerId);
    select(hour);
  }

  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const hour = pointHour(event);
    if (hour === undefined || hour === cursor) return;
    const distance = hour - cursor;
    extend(distance > 12 ? distance - 24 : distance < -12 ? distance + 24 : distance);
  }

  function end(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    move(event);
    drag = null;
  }

  function keydown(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const delta: Record<string, number> = {
      ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -cursor, End: 23 - cursor,
    };
    if (event.key === 'Escape') {
      picked = null;
      steps = 0;
    } else if (event.key in delta) {
      if (event.shiftKey) extend(delta[event.key]);
      else select((cursor + delta[event.key] + 24) % 24);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<div class="clock" style:--font-display={fontFamilies(i18n.locale).display}>
  <InsightSlide {headline} note={period ? listeningNotes[i18n.locale][period] : undefined}>
    {#snippet children()}
      {#if clock && result}
        <div class="selection">
          <div
            class="dial"
            role="slider"
            tabindex="0"
            data-gesture="clock-dial"
            aria-label={i18n.t('chapter.listening-clock')}
            aria-describedby={hintId}
            aria-valuemin="0"
            aria-valuemax="23"
            aria-valuenow={cursor}
            aria-valuetext={`${range}, ${minutes(result.ms)}`}
            onpointerdown={begin}
            onpointermove={move}
            onpointerup={end}
            {@attach interruptDrag(id => { if (drag?.id === id) drag = null; })}
            onkeydown={keydown}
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
              {#if selected.length < 24}
                {#each [arcStart, arcStart + selected.length * 15] as angle}
                  <circle class="grip" cx={CENTER + INNER - 10} cy={CENTER} r="2.6" transform={`rotate(${angle} ${CENTER} ${CENTER})`} />
                {/each}
              {/if}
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
                <path d="M3.2 -6.4a6.6 6.6 0 1 0 3.4 11.2A7.6 7.6 0 0 1 3.2 -6.4Z" />
              </g>
              <g class="mark" transform="translate(120 153)">
                <circle r="3.4" />
                {#each [0, 45, 90, 135, 180, 225, 270, 315] as turn (turn)}
                  <line y1="-6" y2="-8.4" transform={`rotate(${turn})`} />
                {/each}
              </g>
            </svg>
            <div class="readout">
              <strong class:wide={range.replace(/\s/g, '').length > 8}><RollingNumber value={range} order={anchor + steps} /></strong>
              <span><RollingNumber value={minutes(result.ms)} /></span>
            </div>
          </div>
          <span id={hintId} hidden>{labels.keyboard}</span>
          <div class="tracks" aria-live="polite" aria-atomic="true">
            {#if result.songs.length}
              <ol aria-label={labels.songs}>
                {#each result.songs as { song, ms }, index}
                  <li>
                    <span class="rank">0{index + 1}</span>
                    <div lang={catalogLang(i18n.locale, song.name, song.artistName)}>
                      <strong dir="auto" title={song.name}>{song.name}</strong>
                      <span dir="auto">{song.artistName || song.albumName}</span>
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
    --display-weight: 400;
    --display-tracking: -0.01em;
    --row: clamp(52px, 7dvh, 60px);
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
    border-radius: 50%;
    touch-action: none;
    cursor: grab;
    container-type: inline-size;
  }

  .dial:active {
    cursor: grabbing;
  }

  .dial:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  svg {
    display: block;
    width: 100%;
    fill: none;
    stroke-linecap: round;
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

  .grip {
    fill: currentColor;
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
    font-size: 3.6cqw;
  }

  p {
    margin: clamp(8px, 1.6dvh, 18px) 0;
    color: var(--text-secondary);
    font-size: 13px;
    text-wrap: balance;
  }

  .tracks {
    margin-top: clamp(14px, 3dvh, 30px);
    min-height: calc(3 * var(--row));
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
    border-top: 1px solid color-mix(in srgb, currentColor 15%, transparent);
    font-size: 13px;
  }

  .rank {
    font-family: var(--font-mono);
    color: var(--text-secondary);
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

  @media (max-width: 719px) and (max-height: 660px) {
    .clock {
      --insight-gap: 12px;
      --row: clamp(44px, 8dvh, 52px);
    }

    .tracks {
      margin-top: 10px;
    }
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
