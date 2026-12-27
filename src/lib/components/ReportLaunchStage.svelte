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
  import { crateSlotStyle, sleeveSize } from '../cover-geometry';
  import { i18n } from '../i18n/store.svelte';
  import {
    PART_ENTER_MS,
    launchProgress,
    partIndex,
    type LaunchPart,
    type LaunchProgress,
    type LaunchStage,
  } from '../motion/launch-progress';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import {
    CALM_FADE_MS,
    REVEAL_EASING,
    SHIMMER_PERIOD_MS,
    VEIL_DURATION_MS,
    hairlineRingOpacity,
    releaseLaunch,
    veilRadius,
    veilReach,
  } from '../motion/sonic-blast';
  import { DOCK_HEIGHT, DOCK_PROGRESS_WIDTH } from '../ui/dock-optics';
  import GlassLens from '../ui/GlassLens.svelte';
  import { PLAY_PAUSE_VIEWBOX, SKIP_VIEWBOX, playPausePath, skipPath } from '../ui/transport-glyphs';

  interface Props {
    active: boolean;
    origin?: BlastOrigin | null;
    label?: string;
    reducedMotion?: boolean;
    mode?: 'reveal' | 'abort';
    stage?: LaunchStage;
    hasPreviews?: boolean;
    onCovered?: () => void;
    onStopWaiting?: () => void;
    onOpenLogin?: () => void;
  }

  interface Run {
    id: number;
    x: number;
    y: number;
    startedAt: number;
    calm: boolean;
  }

  type Exit = 'reveal' | 'abort';

  let {
    active, origin = null, label, reducedMotion, mode = 'reveal', stage = 'opening', hasPreviews = false, onCovered, onStopWaiting, onOpenLogin,
  }: Props = $props();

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
  const SLOTS = SLEEVE_TONES.map((tone, offset) => ({
    offset,
    style: `${crateSlotStyle(offset)}; --tone: ${tone}`,
  }));
  const SKIP_GLYPH = skipPath(0);
  const PLAY_GLYPH = playPausePath(0);
  const LAUNCH_STYLE = `--dock-height: ${DOCK_HEIGHT}px; --progress-width: ${DOCK_PROGRESS_WIDTH}px; --shimmer-period: ${SHIMMER_PERIOD_MS}ms; --part-enter: ${PART_ENTER_MS}ms ${REVEAL_EASING}; --calm-fade: ${CALM_FADE_MS}ms ease-out`;

  let run = $state.raw<Run | null>(null);
  let exit = $state<Exit | null>(null);
  let entered = $state(0);
  let serial = 0;
  let progress: LaunchProgress | null = null;

  $effect(() => {
    if (active) untrack(ignite);
    else untrack(settle);
  });

  $effect(() => {
    const next = stage;
    untrack(() => progress?.reach(next));
  });

  $effect(() => () => {
    progress?.stop();
  });

  const shows = (part: LaunchPart) => entered > partIndex(part);

  function ignite() {
    progress?.stop();
    const point = origin ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.78 };
    exit = null;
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
    if (!run || exit) return;
    progress?.stop();
    exit = mode;
  }

  function launch(node: HTMLElement) {
    const current = untrack(() => run);
    if (!current) return;
    const crate = node.querySelector<HTMLElement>('.crate');
    const fit = () => {
      if (crate) crate.style.setProperty('--sleeve', `${sleeveSize(window.innerWidth, window.innerHeight, crate.clientWidth)}px`);
    };
    if (!current.calm && typeof node.animate === 'function') return unfold(node, current, fit);
    fit();
    return fadeIn(node, fit);
  }

  function fadeIn(node: HTMLElement, fit: () => void) {
    const fade = typeof node.animate === 'function'
      ? node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CALM_FADE_MS, easing: 'ease-out' })
      : null;
    if (fade) fade.onfinish = () => onCovered?.();
    window.addEventListener('resize', fit);
    return () => {
      fade?.cancel();
      window.removeEventListener('resize', fit);
    };
  }

  function unfold(node: HTMLElement, current: Run, fit: () => void) {
    const disc = node.querySelector<HTMLElement>('.blast')!;
    const rim = node.querySelector<HTMLElement>('.hairline')!;
    const veil = node.querySelector<HTMLElement>('.veil')!;
    const resize = () => {
      fit();
      const radius = veilReach(current.x, current.y, window.innerWidth, window.innerHeight);
      disc.style.width = disc.style.height = `${radius * 2}px`;
      disc.style.left = `${current.x - radius}px`;
      disc.style.top = `${current.y - radius}px`;
    };
    resize();
    const samples = Array.from({ length: 33 }, (_, i) => VEIL_DURATION_MS * i / 32);
    const grow = disc.animate(samples.map(t => ({ transform: `scale(${veilRadius(t, 1)})` })), VEIL_DURATION_MS);
    const edge = rim.animate(samples.map(t => ({ opacity: hairlineRingOpacity(t) })), VEIL_DURATION_MS);
    const enter = veil.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], VEIL_DURATION_MS);
    grow.onfinish = () => { disc.hidden = true; };
    enter.onfinish = () => onCovered?.();
    window.addEventListener('resize', resize);
    return () => {
      grow.cancel();
      edge.cancel();
      enter.cancel();
      window.removeEventListener('resize', resize);
    };
  }

  function depart(node: HTMLElement, style: Exit | null) {
    const current = untrack(() => run);
    if (!style || !current) return;
    return releaseLaunch(node, style, current, () => {
      if (run === current) run = null;
    });
  }
</script>

{#if run}
  {#key run.id}
    <div
      class="launch"
      class:is-calm={run.calm}
      class:is-released={!!exit}
      data-surface="dark"
      data-locale={i18n.locale}
      style={LAUNCH_STYLE}
      {@attach launch}
      {@attach (node) => depart(node, exit)}
    >
      {#if !run.calm}
        <div class="blast" aria-hidden="true"><span class="hairline"></span></div>
      {/if}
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
            <div class="dock-pager">
              <div class="dock-pill">
                <span class="dock-count">
                  <span class="dock-current">1</span>
                  <span class="dock-slash">/</span>
                  <span class="bone dock-total"></span>
                </span>
                <span class="bone dock-track"></span>
              </div>
              <div class="dock-button">
                <svg viewBox="0 0 24 24" width="23" height="23">
                  <path d="M4 12h16m-7-7 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </div>
            </div>
            <div class="dock-button dock-menu">
              <svg viewBox="0 0 24 24" width="23" height="23">
                <path d="M4 9h16M4 15h16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {#if active && onStopWaiting}
        <div class="waiting">
          <p role="status">{i18n.t(onOpenLogin ? 'landing.continueHint' : 'landing.awaitingApple')}</p>
          {#if onOpenLogin}
            <button type="button" data-action="connect-continue" onclick={onOpenLogin}>
              <GlassLens tone="light" prominent />
              {i18n.t('landing.openLogin')}
            </button>
          {/if}
          <button type="button" data-action="connect-cancel" class:secondary={!!onOpenLogin} onclick={onStopWaiting}>
            {#if !onOpenLogin}<GlassLens />{/if}
            {i18n.t('landing.stopWaiting')}
          </button>
        </div>
      {:else}
        <span class="status" role="status" aria-live="polite">{label ?? ''}</span>
      {/if}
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
    pointer-events: auto;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .veil {
    position: absolute;
    inset: 0;
    background-color: var(--veil-bg);
  }

  .blast {
    position: absolute;
    border-radius: 50%;
    background: var(--veil-bg);
    pointer-events: none;
  }

  .hairline {
    position: absolute;
    inset: 0;
    border: 1px solid white;
    border-radius: inherit;
    opacity: 0;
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

  .waiting {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    padding: var(--gutter);
    background: rgb(18 18 19 / 88%);
    color: #f4f4f6;
    text-align: center;
    transition: opacity 180ms ease-out;
  }

  @starting-style {
    .waiting {
      opacity: 0;
    }
  }

  .waiting p {
    margin: 0;
    max-width: 22em;
    font-size: 16px;
    line-height: 1.5;
    text-wrap: balance;
  }

  .waiting button.secondary {
    color: inherit;
    font-size: 15px;
    margin-top: -12px;
  }

  .waiting button {
    position: relative;
    isolation: isolate;
    min-height: 48px;
    padding: 0 24px;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--lg-ink, white);
    font: inherit;
    cursor: pointer;
    transition: transform 160ms ease;
  }

  .launch:not(.is-calm) .waiting button:active {
    transform: scale(1.05);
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

  .sleeve,
  .sleeve-shadow {
    position: absolute;
    inset: 0;
    border-radius: var(--sleeve-radius);
  }

  .sleeve-shadow {
    opacity: var(--lit, 0);
    box-shadow:
      0 28px 36px -16px rgba(0, 0, 0, 0.65),
      0 10px 18px -8px rgba(0, 0, 0, 0.36);
  }

  .sleeve {
    overflow: hidden;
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
    border-radius: var(--radius-player);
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
    opacity: 0;
    transform: translateY(-4px);
    transition: transform var(--part-enter), opacity var(--part-enter);
  }

  .seek-slot.available {
    transform: none;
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
    padding: calc(var(--rail-thumb-inset) - 1px);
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
    gap: 8px;
    padding: 8px var(--gutter) max(8px, env(safe-area-inset-bottom));
  }

  .dock-pager,
  .dock-button {
    display: inline-flex;
    height: var(--dock-height);
    align-items: center;
    justify-content: center;
  }

  .dock-pager,
  .dock-menu {
    color: rgba(255, 255, 255, 0.36);
    background: rgba(255, 255, 255, 0.045);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.07);
    border-radius: 999px;
  }

  .dock-pager {
    width: var(--progress-width);
  }

  .dock-pill {
    flex: 1;
    display: grid;
    justify-items: center;
    gap: 5px;
    font: 500 13px/15px var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .dock-track {
    width: 92px;
    height: 4px;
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

  .dock-button {
    width: var(--dock-height);
  }

  .dock-menu {
    margin-inline-start: auto;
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
      margin-block: -16px 48px;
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
