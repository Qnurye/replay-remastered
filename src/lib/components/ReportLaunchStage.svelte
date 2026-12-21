<script lang="ts" module>
  export interface BlastOrigin {
    x: number;
    y: number;
    width?: number;
    height?: number;
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { i18n } from '../i18n/store.svelte';
  import {
    PART_ENTER_MS,
    launchProgress,
    partIndex,
    type LaunchPart,
    type LaunchProgress,
    type LaunchStage,
  } from '../motion/launch-progress';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import {
    ABORT_MS,
    CALM_FADE_MS,
    REVEAL_MS,
    SHIMMER_PERIOD_MS,
    VEIL_DURATION_MS,
    crateSlot,
    hairlineRingOpacity,
    revealHoldDelay,
    sleeveSize,
    veilRadius,
    veilReach,
  } from '../motion/sonic-blast';
  import { PLAY_PAUSE_VIEWBOX, SKIP_VIEWBOX, playPausePath, skipPath } from '../ui/transport-glyphs';

  interface Props {
    active: boolean;
    origin?: BlastOrigin | null;
    label?: string;
    reducedMotion?: boolean;
    mode?: 'reveal' | 'abort';
    stage?: LaunchStage;
    hasPreviews?: boolean;
  }

  interface Run {
    id: number;
    x: number;
    y: number;
    startedAt: number;
    calm: boolean;
  }

  type Exit = 'reveal' | 'abort';

  let { active, origin = null, label, reducedMotion, mode = 'reveal', stage = 'opening', hasPreviews = false }: Props = $props();

  const EASE_EDITORIAL = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const EASE_ABORT = 'cubic-bezier(0.4, 0, 0.2, 1)';
  const SWATCHES = ['#3a3a3c', '#2e2e30', '#48484a', '#262628', '#525254'];
  const SLEEVE_TONES = ['#1c1c1e', '#222224', '#262629', '#18181a', '#202022', '#1a1a1c', '#242426'];
  const RAIL_TONES = [
    '#2c2c2e', '#242426', '#323234', '#1f1f21', '#3a3a3c', '#262628', '#2e2e30', '#1d1d1f',
    '#363638', '#222224', '#2c2c2e', '#1f1f21', '#38383a', '#242426', '#303032', '#202022',
    '#343436', '#28282a', '#2e2e30', '#242426',
  ];
  const RAIL_GRADIENT = `linear-gradient(90deg, ${RAIL_TONES.map(
    (hex, index) => `${hex} ${((index / RAIL_TONES.length) * 100).toFixed(2)}% ${(((index + 1) / RAIL_TONES.length) * 100).toFixed(2)}%`,
  ).join(', ')})`;
  const SLOTS = SLEEVE_TONES.map((tone, offset) => {
    const slot = crateSlot(offset);
    return {
      offset,
      style: [
        `transform: translate3d(calc(var(--sleeve) * ${slot.shift.toFixed(4)}), 0, ${slot.depth.toFixed(2)}px) rotateY(${slot.rotateY.toFixed(2)}deg) scale(${slot.scale.toFixed(4)})`,
        `z-index: ${slot.zIndex}`,
        `opacity: ${slot.opacity.toFixed(3)}`,
        `--shade: ${slot.shade.toFixed(3)}`,
        `--peek: ${slot.peek.toFixed(3)}`,
        `--lit: ${slot.lit.toFixed(3)}`,
        `--tone: ${tone}`,
      ].join('; '),
    };
  });
  const SKIP_GLYPH = skipPath(0);
  const PLAY_GLYPH = playPausePath(0);
  const LAUNCH_STYLE = `--shimmer-period: ${SHIMMER_PERIOD_MS}ms; --part-enter: ${PART_ENTER_MS}ms ${EASE_EDITORIAL}; --calm-fade: ${CALM_FADE_MS}ms ease-out`;

  let run = $state.raw<Run | null>(null);
  let exit = $state<Exit | null>(null);
  let released = $state(false);
  let entered = $state(0);
  let serial = 0;
  let progress: LaunchProgress | null = null;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  $effect(() => {
    if (active) untrack(ignite);
    else untrack(settle);
  });

  $effect(() => {
    const next = stage;
    untrack(() => progress?.reach(next));
  });

  $effect(() => () => {
    clearTimers();
    progress?.stop();
  });

  const shows = (part: LaunchPart) => entered > partIndex(part);

  function later(delay: number, task: () => void) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      task();
    }, delay);
    timers.add(timer);
  }

  function clearTimers() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  function ignite() {
    clearTimers();
    progress?.stop();
    const point = origin ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.78 };
    exit = null;
    released = false;
    entered = 0;
    run = {
      id: ++serial,
      x: point.x,
      y: point.y,
      startedAt: performance.now(),
      calm: reducedMotion ?? prefersReducedMotion(),
    };
    progress = launchProgress(stage, count => (entered = count));
  }

  function settle() {
    const current = run;
    if (!current || released) return;
    released = true;
    progress?.stop();
    const style: Exit = mode === 'abort' ? 'abort' : 'reveal';
    const hold = style === 'reveal' ? revealHoldDelay(performance.now() - current.startedAt, current.calm) : 0;
    later(hold, () => {
      exit = style;
      later(style === 'abort' ? ABORT_MS : REVEAL_MS, () => {
        run = null;
        exit = null;
        released = false;
      });
    });
  }

  function launch(node: HTMLElement) {
    const current = untrack(() => run);
    if (!current) return;
    const crate = node.querySelector<HTMLElement>('.crate');
    const fit = () => {
      if (crate) crate.style.setProperty('--sleeve', `${sleeveSize(window.innerWidth, window.innerHeight, crate.clientWidth)}px`);
    };
    fit();
    return current.calm ? fadeIn(node, fit) : unfold(node, current, fit);
  }

  function fadeIn(node: HTMLElement, fit: () => void) {
    const fade = typeof node.animate === 'function'
      ? node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CALM_FADE_MS, easing: 'ease-out' })
      : null;
    window.addEventListener('resize', fit);
    return () => {
      fade?.cancel();
      window.removeEventListener('resize', fit);
    };
  }

  function unfold(node: HTMLElement, current: Run, fit: () => void) {
    const veil = node.querySelector<HTMLElement>('.veil');
    const hairline = node.querySelector<SVGSVGElement>('.hairline');
    const ring = hairline?.querySelector<SVGCircleElement>('circle') ?? null;
    let maxRadius = veilReach(current.x, current.y, window.innerWidth, window.innerHeight);
    const at = `${current.x.toFixed(1)}px ${current.y.toFixed(1)}px`;

    if (veil) veil.style.clipPath = `circle(0px at ${at})`;

    let releaseBoost: (() => void) | null = acquireProMotionBoost();
    let frame = 0;

    function finish() {
      veil?.style.removeProperty('clip-path');
      if (hairline) hairline.style.display = 'none';
      releaseBoost?.();
      releaseBoost = null;
      frame = 0;
    }

    function step(now: number) {
      const elapsed = now - current.startedAt;
      if (elapsed >= VEIL_DURATION_MS) {
        finish();
        return;
      }
      const radius = veilRadius(elapsed, maxRadius);
      if (veil) veil.style.clipPath = `circle(${radius.toFixed(1)}px at ${at})`;
      if (ring) {
        ring.setAttribute('r', radius.toFixed(1));
        ring.setAttribute('stroke-opacity', hairlineRingOpacity(elapsed).toFixed(4));
      }
      frame = requestAnimationFrame(step);
    }

    function resize() {
      fit();
      maxRadius = veilReach(current.x, current.y, window.innerWidth, window.innerHeight);
    }

    frame = requestAnimationFrame(step);
    window.addEventListener('resize', resize);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      releaseBoost?.();
      releaseBoost = null;
    };
  }

  function depart(node: HTMLElement, style: Exit | null) {
    if (!style || typeof node.animate !== 'function') return;
    const reveal = style === 'reveal';
    const motion = node.animate([{ opacity: getComputedStyle(node).opacity }, { opacity: 0 }], {
      duration: reveal ? REVEAL_MS : ABORT_MS,
      easing: reveal ? EASE_EDITORIAL : EASE_ABORT,
      fill: 'forwards',
    });
    return () => motion.cancel();
  }
</script>

{#if run}
  {#key run.id}
    <div
      class="launch"
      class:is-calm={run.calm}
      class:is-released={released}
      data-surface="dark"
      data-locale={i18n.locale}
      style={LAUNCH_STYLE}
      {@attach launch}
      {@attach (node) => depart(node, exit)}
    >
      <div class="veil" aria-hidden="true">
        <div class="stage">
          <div class="thread part" class:is-in={shows('chrome')}>
            <span class="thread-bar">
              <span class="thread-line"></span>
            </span>
          </div>

          <div class="chrome part" class:is-in={shows('chrome')}>
            <span class="bone wordmark"></span>
            <span class="chrome-icon"></span>
          </div>

          <div class="canvas">
            <div class="slide-frame">
              <div class="slide">
                <div class="copy part" class:is-in={shows('title')}>
                  <div class="copy-row">
                    <div class="mood">
                      <span class="mood-word"><span class="bone"></span></span>
                      <span class="mood-word is-second"><span class="bone"></span></span>
                    </div>
                    <div class="swatch-strip">
                      {#each SWATCHES as hex (hex)}
                        <span class="swatch-dot" style:background={hex}></span>
                      {/each}
                    </div>
                  </div>
                </div>

                <div class="crate part" class:is-in={shows('crate')}>
                  <div class="bin"></div>
                  <div class="row">
                    {#each SLOTS as slot (slot.offset)}
                      <div class="record" style={slot.style}>
                        <span class="disc"></span>
                        <span class="sleeve-shadow"></span>
                        <span class="sleeve">
                          {#if slot.offset === 0}
                            <span class="shimmer-band"></span>
                          {/if}
                          <span class="shade"></span>
                        </span>
                      </div>
                    {/each}
                  </div>
                </div>

                <div class="now-playing part" class:is-in={shows('player')}>
                  <div class="meta">
                    <span class="line"><span class="bone title"></span></span>
                    <span class="line"><span class="bone subtitle"></span></span>
                  </div>
                  <div class="seek-slot" class:available={hasPreviews}>
                    <div class="scrubber">
                      <span class="track"></span>
                      <span class="times">
                        <span class="bone"></span>
                        <span class="bone"></span>
                      </span>
                    </div>
                  </div>
                  <div class="transport">
                    <span class="control">
                      <svg class="glyph is-back" viewBox={SKIP_VIEWBOX}><path d={SKIP_GLYPH} fill="currentColor" /></svg>
                    </span>
                    <span class="control is-play">
                      {#if hasPreviews}
                        <svg class="glyph" viewBox={PLAY_PAUSE_VIEWBOX}><path d={PLAY_GLYPH} fill="currentColor" /></svg>
                      {:else}
                        <span class="bone rank"></span>
                      {/if}
                    </span>
                    <span class="control">
                      <svg class="glyph" viewBox={SKIP_VIEWBOX}><path d={SKIP_GLYPH} fill="currentColor" /></svg>
                    </span>
                  </div>
                </div>

                <div class="rail-block part" class:is-in={shows('rail')}>
                  <div class="rail">
                    <span class="rail-strip" style:background={RAIL_GRADIENT}><span class="shimmer-band"></span></span>
                    <span class="thumb-track">
                      <span class="thumb"><span class="thumb-core"></span></span>
                    </span>
                  </div>
                  <div class="rail-scale">
                    <span class="bone"></span>
                    <span class="bone"></span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="dock-bar part" class:is-in={shows('dock')}>
            <div class="dock-pill">
              <svg class="dock-icon" viewBox="0 0 18 18" width="18" height="18">
                <path d="M2 4h.25M6 4h10M2 9h.25M6 9h10M2 14h.25M6 14h10" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
              </svg>
              <span class="bone dock-track"></span>
              <span class="dock-count">
                <span class="dock-current">01</span>
                <span class="dock-slash">/</span>
                <span class="bone dock-total"></span>
              </span>
            </div>
            <div class="dock-menu">
              <svg viewBox="0 0 24 24" width="23" height="23">
                <path d="M4 9h16M4 15h16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {#if !run.calm}
        <svg class="hairline" aria-hidden="true">
          <circle cx={run.x} cy={run.y} r="0" fill="none" stroke="rgb(255, 255, 255)" stroke-width="1" stroke-opacity="0" />
        </svg>
      {/if}

      <span class="status" role="status" aria-live="polite">{label ?? ''}</span>
    </div>
  {/key}
{/if}

<style>
  .launch {
    --veil-bg: #121213;
    --gutter: clamp(16px, 5vw, 24px);
    position: fixed;
    inset: 0;
    z-index: 50;
    overflow: hidden;
    isolation: isolate;
    contain: strict;
    color: rgba(255, 255, 255, 0.72);
    font-family: var(--font-ui);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .launch.is-released {
    pointer-events: none;
  }

  .veil {
    position: absolute;
    inset: 0;
    background-color: var(--veil-bg);
  }

  .hairline {
    position: absolute;
    inset: 0;
    z-index: 2;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .status {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .stage {
    --stage-max-width: 430px;
    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
    height: 100%;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
  }

  @media (min-width: 560px) {
    .stage {
      background-color: var(--veil-bg);
      box-shadow:
        0 0 0 1px rgba(255, 255, 255, 0.06),
        0 40px 120px -40px rgba(0, 0, 0, 0.5);
    }
  }

  .bone {
    position: relative;
    display: block;
    flex: none;
    overflow: hidden;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.03);
  }

  .bone::after,
  .chrome-icon::after,
  .shimmer-band {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(
      105deg,
      rgba(255, 255, 255, 0) 15%,
      rgba(255, 255, 255, 0.045) 50%,
      rgba(255, 255, 255, 0) 85%
    );
    animation: calm-shimmer var(--shimmer-period, 2200ms) ease-in-out infinite;
  }

  .part {
    --rise: 12px;
    opacity: 0;
    translate: 0 var(--rise);
    transition:
      opacity var(--part-enter),
      translate var(--part-enter);
  }

  .thread.part,
  .chrome.part {
    --rise: -6px;
  }

  .part.is-in {
    opacity: 1;
    translate: none;
  }

  .launch.is-calm .part {
    translate: none;
    transition: opacity var(--calm-fade);
  }

  .launch.is-calm .bone {
    background: rgba(255, 255, 255, 0.055);
  }

  .launch.is-calm .bone::after,
  .launch.is-calm .chrome-icon::after,
  .launch.is-calm .shimmer-band {
    animation: none;
    opacity: 0;
  }

  .thread {
    position: relative;
    flex: none;
    height: 3px;
  }

  .thread-bar {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.08);
  }

  .thread-line {
    position: absolute;
    inset: 0;
    background: rgba(255, 255, 255, 0.22);
    transform: scaleX(calc(1 / 11));
    transform-origin: left center;
  }

  .chrome {
    position: relative;
    z-index: 7;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: max(3px, env(safe-area-inset-top)) var(--gutter) 3px;
  }

  .wordmark {
    width: 156px;
    height: 14px;
    border-radius: 6px;
  }

  .chrome-icon {
    position: relative;
    flex: none;
    overflow: hidden;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.07);
  }

  .canvas {
    position: relative;
    flex: 1;
    min-height: 0;
    display: grid;
    overflow: hidden;
    padding-bottom: calc(56px + max(8px, env(safe-area-inset-bottom)));
  }

  .slide-frame {
    grid-area: 1 / 1;
    min-width: 0;
    padding: 2px var(--gutter) 12px;
  }

  .slide {
    display: flex;
    flex-direction: column;
    gap: clamp(7px, calc(12svh - 80px), 16px);
  }

  .copy {
    display: flex;
    flex-direction: column;
    container-type: inline-size;
  }

  .copy-row {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
  }

  .mood {
    display: flex;
    flex-direction: column;
    font-family: var(--font-display);
    font-size: clamp(38px, 11vw, 52px);
    line-height: 1.04;
  }

  .mood-word {
    display: flex;
    align-items: center;
    height: 1.04em;
  }

  .mood-word .bone {
    width: 2.1em;
    height: 0.7em;
    border-radius: 0.1em;
  }

  .mood-word.is-second .bone {
    width: 3.12em;
    opacity: 0.72;
  }

  .launch:is([data-locale='en'], [data-locale='fr'], [data-locale='es']) .mood {
    font-size: min(clamp(34px, 10vw, 48px), 13cqi);
  }

  .launch:is([data-locale='en'], [data-locale='fr'], [data-locale='es']) .mood-word .bone {
    width: 2.6em;
  }

  .launch:is([data-locale='en'], [data-locale='fr'], [data-locale='es']) .mood-word.is-second .bone {
    width: 4.4em;
  }

  .swatch-strip {
    position: absolute;
    right: 0;
    bottom: 4px;
    z-index: 12;
    display: inline-flex;
    align-items: center;
    padding: 6px 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.07);
  }

  .swatch-dot {
    flex: none;
    width: 11px;
    height: 11px;
    margin-left: -3px;
    border-radius: 50%;
    box-shadow: 0 0 0 1.5px var(--veil-bg);
  }

  .swatch-dot:first-child {
    margin-left: 0;
  }

  .crate {
    --sleeve: 212px;
    position: relative;
    height: calc(var(--sleeve) + clamp(46px, 100svh - 690px, 72px));
    margin: -6px -24px;
    overflow-x: clip;
    overflow-y: visible;
    perspective: 820px;
    perspective-origin: 50% 42%;
  }

  .bin {
    position: absolute;
    left: 14%;
    right: 14%;
    bottom: clamp(2px, 100svh - 744px, 18px);
    height: 22px;
    border-radius: 50%;
    background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.28) 0%, transparent 72%);
  }

  .row {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
  }

  .record {
    position: absolute;
    top: 20px;
    left: calc(50% - var(--sleeve) / 2);
    width: var(--sleeve);
    height: var(--sleeve);
    transform-style: preserve-3d;
  }

  .sleeve-shadow {
    position: absolute;
    inset: 2px;
    border-radius: 3px;
    opacity: var(--lit, 0);
    box-shadow:
      0 28px 36px -14px rgba(0, 0, 0, 0.65),
      0 10px 18px -6px rgba(0, 0, 0, 0.36);
  }

  .sleeve {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 3px;
    background: var(--tone);
    border: 1px solid rgba(255, 255, 255, 0.06);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.34);
  }

  .sleeve::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(145deg, rgba(255, 255, 255, 0.045), transparent 44%),
      linear-gradient(90deg, rgba(0, 0, 0, 0.16), transparent 6%, transparent 94%, rgba(0, 0, 0, 0.16));
    pointer-events: none;
  }

  .shade {
    position: absolute;
    inset: 0;
    background: #000;
    opacity: var(--shade);
  }

  .disc {
    position: absolute;
    top: 4%;
    left: 4%;
    width: 92%;
    height: 92%;
    overflow: hidden;
    border-radius: 50%;
    background:
      radial-gradient(circle, #2a2a2c 0 15%, #141416 15.5% 17%, transparent 17.5%),
      repeating-radial-gradient(circle, #18181a 0 1.5px, #111113 1.5px 3px);
    transform: translateX(calc(var(--peek) * 30%)) rotate(calc(var(--peek) * 40deg));
  }

  .now-playing {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px 18px 6px;
    border-radius: 22px;
    background: rgba(255, 255, 255, 0.045);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.07);
  }

  .meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .line {
    display: flex;
    align-items: center;
    height: 22px;
  }

  .title {
    width: 62%;
    height: 13px;
    border-radius: 5px;
  }

  .subtitle {
    width: 42%;
    height: 12px;
    border-radius: 5px;
    opacity: 0.72;
  }

  .seek-slot {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition: grid-template-rows 280ms var(--ease-editorial), opacity var(--part-enter);
  }

  .seek-slot.available {
    grid-template-rows: 1fr;
    opacity: 1;
  }

  .launch.is-calm .seek-slot {
    transition: none;
  }

  .scrubber {
    min-height: 0;
    overflow: hidden;
  }

  .rank {
    width: 24px;
    height: 12px;
  }

  .track {
    margin-top: 16px;
    position: relative;
    display: block;
    height: 12px;
  }

  .track::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 0;
    right: 0;
    height: 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    transform: translateY(-50%);
  }

  .times {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 17.2px;
    padding-top: 4px;
  }

  .times .bone {
    width: 28px;
    height: 8px;
  }

  .transport {
    display: grid;
    grid-template-columns: repeat(3, 80px);
    justify-content: center;
    align-items: center;
    height: 62px;
    margin-top: 2px;
  }

  .control {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    justify-self: center;
    width: 56px;
    height: 56px;
    color: rgba(255, 255, 255, 0.2);
  }

  .control.is-play {
    width: 62px;
    height: 62px;
    color: rgba(255, 255, 255, 0.28);
  }

  .glyph {
    display: block;
    width: 36px;
    height: 22.5px;
    overflow: visible;
  }

  .glyph.is-back {
    transform: scaleX(-1);
  }

  .control.is-play .glyph {
    width: 38px;
    height: 38px;
  }

  .rail-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 2px;
  }

  .rail {
    position: relative;
    height: 28px;
    padding: 3px 0;
  }

  .rail-strip {
    position: relative;
    display: block;
    overflow: hidden;
    width: 100%;
    height: 100%;
    border-radius: 6px;
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.06),
      0 2px 8px rgba(0, 0, 0, 0.22);
  }

  .thumb-track {
    position: absolute;
    inset: -5px 0;
    transform: translate3d(0.5%, 0, 0);
  }

  .thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -11px;
    display: flex;
    width: 22px;
    padding: 4px 5px;
    border-radius: 999px;
    background: rgba(28, 28, 30, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.34);
  }

  .thumb-core {
    flex: 1;
    border-radius: 999px;
    background: #636366;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
  }

  .rail-scale {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 14px;
  }

  .rail-scale .bone {
    width: 46px;
    height: 8px;
    opacity: 0.8;
  }

  .dock-bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 8;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px var(--gutter) max(8px, env(safe-area-inset-bottom));
  }

  .dock-pill,
  .dock-menu {
    display: inline-flex;
    height: 48px;
    align-items: center;
    justify-content: center;
    color: rgba(255, 255, 255, 0.36);
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.07);
  }

  .dock-pill {
    gap: 9px;
    width: 148px;
    border-radius: 999px;
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .dock-icon {
    flex-shrink: 0;
  }

  .dock-track {
    width: 44px;
    height: 5px;
  }

  .dock-count {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .dock-current {
    color: rgba(255, 255, 255, 0.56);
    font-weight: 500;
  }

  .dock-slash {
    color: rgba(255, 255, 255, 0.24);
  }

  .dock-total {
    width: 15px;
    height: 8px;
  }

  .dock-menu {
    width: 48px;
    border-radius: 50%;
  }

  @media (min-width: 720px) {
    .stage {
      --stage-max-width: 932px;
      width: calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right));
    }

    .slide-frame {
      align-self: center;
    }

    .slide {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: clamp(28px, 5vw, 56px);
      align-content: center;
    }

    .crate {
      grid-area: 1 / 1 / 3 / 2;
      align-self: center;
      margin-inline: -12px;
    }

    .rail-block {
      grid-column: 1 / -1;
      margin-top: 12px;
    }

    .copy {
      align-self: end;
    }
  }

  @media (min-width: 720px) and (max-height: 560px) {
    .slide {
      row-gap: 8px;
      grid-template-rows: auto auto;
    }

    .crate {
      grid-row: 1 / 3;
      align-self: center;
      transform: translateY(-24px);
    }

    .rail-block {
      grid-area: 2 / 1;
      align-self: end;
      margin-top: 0;
    }

    .copy {
      grid-area: 1 / 2;
    }

    .mood {
      flex-direction: row;
      gap: 0.18em;
      font-size: 32px;
    }
  }

  @media (max-height: 700px) {
    .mood {
      font-size: clamp(34px, 10vw, 44px);
    }

    .now-playing {
      padding: 12px 16px 2px;
    }

    .line {
      height: 20px;
    }

    .title {
      height: 12px;
    }

    .track {
      margin-top: 12px;
    }

    .transport {
      height: 58px;
    }

    .control {
      width: 54px;
      height: 54px;
    }

    .control.is-play {
      width: 58px;
      height: 58px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .part {
      translate: none;
      transition: opacity var(--calm-fade);
    }

    .bone {
      background: rgba(255, 255, 255, 0.055);
    }

    .bone::after,
    .chrome-icon::after,
    .shimmer-band {
      animation: none;
      opacity: 0;
    }
  }

  @keyframes calm-shimmer {
    0% {
      opacity: 0;
      transform: translate3d(-100%, 0, 0);
    }
    25% {
      opacity: 1;
    }
    75% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate3d(100%, 0, 0);
    }
  }
</style>
