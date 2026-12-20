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
  import { acquireProMotionBoost } from '../motion/promotion';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import {
    ABORT_MS,
    CALM_FADE_MS,
    CANVAS_END_MS,
    MIN_BLAST_MS,
    PULSE_EPOCH_MS,
    PULSE_PERIOD_MS,
    REVEAL_MS,
    crateSlot,
    createBlastScene,
    paintAura,
    paintSonicBlast,
    pulseLitDelay,
    sleeveSize,
    veilRadius,
    wakeDelay,
  } from '../motion/sonic-blast';
  import { PLAY_PAUSE_VIEWBOX, SKIP_VIEWBOX, playPausePath, skipPath } from '../ui/transport-glyphs';

  interface Props {
    active: boolean;
    origin?: BlastOrigin | null;
    label?: string;
    reducedMotion?: boolean;
    mode?: 'reveal' | 'abort';
  }

  interface Run {
    id: number;
    x: number;
    y: number;
    buttonWidth: number;
    buttonHeight: number;
    startedAt: number;
    calm: boolean;
  }

  interface Point {
    x: number;
    y: number;
  }

  type Exit = 'reveal' | 'abort';

  let { active, origin = null, label, reducedMotion, mode = 'reveal' }: Props = $props();

  const EASE_EDITORIAL = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const EASE_ABORT = 'cubic-bezier(0.4, 0, 0.2, 1)';
  const MAX_PIXEL_RATIO = 2;
  const BLOOM_SCALE = 1.012;
  const SWATCHES = ['#d9a066', '#d8643e', '#ba492f', '#9caeaa', '#f1ebe2'];
  const SLEEVE_TONES = ['#d9a066', '#d8643e', '#9caeaa', '#ba492f', '#c9a27a', '#7f8f8b', '#a8573a'];
  const RAIL_TONES = [
    '#d9a066', '#8a5a3c', '#d8643e', '#3d3a36', '#9caeaa', '#ba492f', '#c9b08a', '#5c4a3a',
    '#e3c59c', '#7f8f8b', '#a8573a', '#2f2b27', '#f1ebe2', '#6e5444', '#b98a5e', '#9caeaa',
    '#d8643e', '#4a403a', '#c47a4f', '#d9a066',
  ];
  const RAIL_GRADIENT = `linear-gradient(90deg, ${RAIL_TONES.map(
    (hex, index) => `${hex} ${((index / RAIL_TONES.length) * 100).toFixed(2)}% ${(((index + 1) / RAIL_TONES.length) * 100).toFixed(2)}%`,
  ).join(', ')})`;
  const SLOTS = SLEEVE_TONES.map((tone, offset) => {
    const slot = crateSlot(offset);
    return {
      offset,
      tone,
      stagger: offset * 34,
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
  const RHYTHM = `--pulse-period: ${PULSE_PERIOD_MS}ms; --pulse-epoch: ${PULSE_EPOCH_MS}ms`;

  let run = $state.raw<Run | null>(null);
  let exit = $state<Exit | null>(null);
  let released = $state(false);
  let armed = $state(false);
  let serial = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  $effect(() => {
    if (active) untrack(ignite);
    else untrack(settle);
  });

  $effect(() => () => clearTimers());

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
    const point = origin ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.78 };
    exit = null;
    released = false;
    armed = false;
    run = {
      id: ++serial,
      x: point.x,
      y: point.y,
      buttonWidth: point.width ?? 0,
      buttonHeight: point.height ?? 0,
      startedAt: performance.now(),
      calm: reducedMotion ?? prefersReducedMotion(),
    };
  }

  function settle() {
    const current = run;
    if (!current || released) return;
    released = true;
    const style: Exit = mode === 'abort' ? 'abort' : 'reveal';
    const hold = style === 'reveal' && !current.calm ? Math.max(0, MIN_BLAST_MS - (performance.now() - current.startedAt)) : 0;
    later(hold, () => {
      exit = style;
      later(style === 'abort' ? ABORT_MS : REVEAL_MS, () => {
        run = null;
        exit = null;
        released = false;
        armed = false;
      });
    });
  }

  function centerOf(element: Element | null): Point | null {
    if (!element) return null;
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  function prepare(canvas: HTMLCanvasElement | null, width: number, height: number, ratio: number) {
    const context = canvas?.getContext('2d') ?? null;
    if (!canvas || !context) return null;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    return context;
  }

  function stampWake(node: HTMLElement, current: Run, maxRadius: number, focus: Point) {
    for (const element of node.querySelectorAll<HTMLElement>('[data-wake]')) {
      const center = centerOf(element);
      if (!center) continue;
      const stagger = Number(element.dataset.wake) || 0;
      const fromOrigin = Math.hypot(center.x - current.x, center.y - current.y);
      const fromFocus = Math.hypot(center.x - focus.x, center.y - focus.y);
      element.style.setProperty('--wake-at', `${Math.round(wakeDelay(fromOrigin, maxRadius, stagger))}ms`);
      element.style.setProperty('--pulse-at', `${Math.round(pulseLitDelay(fromFocus))}ms`);
    }
  }

  function launch(node: HTMLElement) {
    const current = untrack(() => run);
    if (!current) return;
    const crate = node.querySelector<HTMLElement>('.crate');
    const fit = () => {
      if (crate) crate.style.setProperty('--sleeve', `${sleeveSize(window.innerWidth, window.innerHeight, crate.clientWidth)}px`);
    };
    fit();
    return current.calm ? fadeIn(node, fit) : detonate(node, current, fit);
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

  function detonate(node: HTMLElement, current: Run, fit: () => void) {
    const veil = node.querySelector<HTMLElement>('.veil');
    const blast = node.querySelector<HTMLCanvasElement>('canvas.blast');
    const aura = node.querySelector<HTMLCanvasElement>('canvas.aura');
    const hero = node.querySelector<HTMLElement>('.is-hero .rise');
    const width = window.innerWidth;
    const height = window.innerHeight;
    let focus = centerOf(hero) ?? { x: width / 2, y: height * 0.42 };
    const scene = createBlastScene({
      x: current.x,
      y: current.y,
      width,
      height,
      buttonWidth: current.buttonWidth,
      buttonHeight: current.buttonHeight,
      focusX: focus.x,
      focusY: focus.y,
      focusRadius: (hero?.offsetWidth ?? 212) * 0.9,
    });
    const at = `${current.x.toFixed(1)}px ${current.y.toFixed(1)}px`;
    const clipVeil = (radius: number) => {
      if (!veil) return;
      if (radius >= scene.maxRadius) veil.style.removeProperty('clip-path');
      else veil.style.clipPath = `circle(${radius.toFixed(1)}px at ${at})`;
    };

    clipVeil(0);
    stampWake(node, current, scene.maxRadius, focus);
    armed = true;

    const blastContext = prepare(blast, width, height, Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1));
    let auraBox = { width, height };
    let auraContext = prepare(aura, width, height, 1);
    let releaseBoost: (() => void) | null = acquireProMotionBoost();
    let blasting = true;
    let frame = requestAnimationFrame(step);

    function retireBlast() {
      blasting = false;
      clipVeil(scene.maxRadius);
      if (blast) {
        blast.width = 0;
        blast.height = 0;
      }
      releaseBoost?.();
      releaseBoost = null;
    }

    function step(now: number) {
      const elapsed = now - current.startedAt;
      if (blasting) {
        clipVeil(veilRadius(elapsed, scene.maxRadius));
        const live = blastContext ? paintSonicBlast(blastContext, scene, elapsed) : elapsed < CANVAS_END_MS;
        if (!live) retireBlast();
      }
      if (auraContext && elapsed >= PULSE_EPOCH_MS) {
        paintAura(auraContext, auraBox.width, auraBox.height, focus.x, focus.y, elapsed - PULSE_EPOCH_MS);
      }
      frame = requestAnimationFrame(step);
    }

    function resize() {
      fit();
      focus = centerOf(hero) ?? focus;
      auraBox = { width: window.innerWidth, height: window.innerHeight };
      auraContext = prepare(aura, auraBox.width, auraBox.height, 1);
    }

    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      releaseBoost?.();
      releaseBoost = null;
    };
  }

  function depart(node: HTMLElement, style: Exit | null) {
    if (!style || typeof node.animate !== 'function') return;
    const calm = untrack(() => run?.calm ?? true);
    const reveal = style === 'reveal';
    const timing: KeyframeAnimationOptions = {
      duration: reveal ? REVEAL_MS : ABORT_MS,
      easing: reveal ? EASE_EDITORIAL : EASE_ABORT,
      fill: 'forwards',
    };
    const motions = [node.animate([{ opacity: getComputedStyle(node).opacity }, { opacity: 0 }], timing)];
    const stage = node.querySelector<HTMLElement>('.stage');
    if (reveal && !calm && stage) {
      motions.push(stage.animate([{ transform: 'none' }, { transform: `scale(${BLOOM_SCALE})` }], timing));
    }
    return () => motions.forEach((motion) => motion.cancel());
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
      data-armed={armed ? '' : undefined}
      style={RHYTHM}
      {@attach launch}
      {@attach (node) => depart(node, exit)}
    >
      <div class="veil" aria-hidden="true">
        <div class="mesh"></div>
        {#if !run.calm}
          <canvas class="aura"></canvas>
        {/if}
        <div class="stage">
          <div class="thread">
            <span class="thread-bar">
              <span class="thread-spectrum"></span>
              <span class="thread-line"></span>
            </span>
          </div>

          <div class="chrome">
            <div class="chrome-left">
              <span class="bone year" data-wake="0"></span>
              <span class="bone badge" data-wake="30"></span>
              <span class="bone range" data-wake="60"></span>
            </div>
            <div class="method" data-wake="40">
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
                <circle cx="10" cy="10" r="8.5" stroke="currentColor" stroke-width="1.4" />
                <circle cx="10" cy="6.1" r="1" fill="currentColor" />
                <path d="M10 9v5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              </svg>
              <span class="bone method-label"></span>
            </div>
          </div>

          <div class="canvas">
            <div class="slide-frame">
              <div class="slide">
                <div class="copy">
                  <div class="copy-row">
                    <div class="mood">
                      <span class="mood-word" data-wake="0"><span class="bone"></span></span>
                      <span class="mood-word is-second" data-wake="50"><span class="bone"></span></span>
                    </div>
                    <div class="swatch-strip" data-wake="80">
                      {#each SWATCHES as hex, index (hex)}
                        <span class="swatch-dot" style:background={hex} style:--dot={index}></span>
                      {/each}
                    </div>
                  </div>
                </div>

                <div class="crate">
                  <div class="spotlight" data-wake="0"></div>
                  <div class="bin"></div>
                  <div class="row">
                    {#each SLOTS as slot (slot.offset)}
                      <div class="record" class:is-hero={slot.offset === 0} style={slot.style}>
                        <div class="rise" data-wake={slot.stagger}>
                          <span class="disc">
                            {#if slot.offset === 0}
                              <span class="disc-sheen"></span>
                            {/if}
                          </span>
                          <span class="sleeve-shadow"></span>
                          <span class="sleeve">
                            {#if slot.offset === 0}
                              <span class="sleeve-sheen"></span>
                            {/if}
                            <span class="lit"></span>
                            <span class="shade"></span>
                          </span>
                        </div>
                      </div>
                    {/each}
                  </div>
                </div>

                <div class="now-playing" data-wake="40">
                  <div class="meta">
                    <span class="line"><span class="bone title"></span></span>
                    <span class="line"><span class="bone subtitle"></span></span>
                  </div>
                  <div class="scrubber">
                    <span class="track"></span>
                    <span class="times">
                      <span class="bone"></span>
                      <span class="bone"></span>
                    </span>
                  </div>
                  <div class="transport">
                    <span class="control">
                      <svg class="glyph is-back" viewBox={SKIP_VIEWBOX}><path d={SKIP_GLYPH} fill="currentColor" /></svg>
                    </span>
                    <span class="control is-play">
                      <svg class="glyph" viewBox={PLAY_PAUSE_VIEWBOX}><path d={PLAY_GLYPH} fill="currentColor" /></svg>
                    </span>
                    <span class="control">
                      <svg class="glyph" viewBox={SKIP_VIEWBOX}><path d={SKIP_GLYPH} fill="currentColor" /></svg>
                    </span>
                  </div>
                  <span class="lit"></span>
                </div>

                <div class="rail-block" data-wake="70">
                  <div class="rail">
                    <span class="rail-strip" style:background={RAIL_GRADIENT}><span class="lit"></span></span>
                    <span class="thumb-track">
                      <span class="thumb glass"><span class="thumb-core"></span></span>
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

          <div class="dock-bar">
            <div class="dock-pill glass" data-wake="20">
              <svg class="dock-icon" viewBox="0 0 16 16" width="14" height="14">
                <path d="M2.5 4h1M6 4h7.5M2.5 8h1M6 8h7.5M2.5 12h1M6 12h7.5" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" />
              </svg>
              <span class="dock-count">
                <span class="dock-current">01</span>
                <span class="dock-slash">/</span>
                <span class="bone dock-total"></span>
              </span>
            </div>
            <div class="dock-menu glass" data-wake="50">
              <svg viewBox="0 0 24 24" width="18" height="18">
                <path d="M5 9h14M5 15h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>
      {#if !run.calm}
        <canvas class="blast" aria-hidden="true"></canvas>
      {/if}
      <span class="status" role="status" aria-live="polite">{label ?? ''}</span>
    </div>
  {/key}
{/if}

<style>
  .launch {
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #968c80;
    --bg: #11100f;
    --accent: #d9a066;
    --gutter: clamp(16px, 5vw, 24px);
    position: fixed;
    inset: 0;
    z-index: 50;
    overflow: hidden;
    isolation: isolate;
    contain: strict;
    color: var(--text-primary);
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
  }

  .mesh {
    position: absolute;
    inset: -80px;
    background-color: #11100f;
    background-image:
      radial-gradient(ellipse 78% 58% at 22% 16%, #3d2219 0%, transparent 64%),
      radial-gradient(ellipse 74% 62% at 84% 46%, #513e2b 0%, transparent 66%),
      radial-gradient(ellipse 80% 54% at 32% 88%, #2c2a28 0%, transparent 62%);
  }

  .aura,
  .blast {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .blast {
    z-index: 2;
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
    transform-origin: 50% 42%;
  }

  @media (min-width: 560px) {
    .stage {
      background-color: color-mix(in srgb, var(--bg) 32%, transparent);
      box-shadow:
        0 0 0 1px color-mix(in srgb, var(--text-primary) 10%, transparent),
        0 40px 120px -40px rgba(0, 0, 0, 0.5);
    }
  }

  .bone {
    position: relative;
    display: block;
    flex: none;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 13%, transparent);
  }

  .bone::after,
  .lit {
    content: '';
    position: absolute;
    inset: 0;
    opacity: 0;
    pointer-events: none;
  }

  .bone::after {
    background: linear-gradient(
      100deg,
      transparent 15%,
      rgba(241, 235, 226, 0.34) 45%,
      rgba(217, 160, 102, 0.3) 58%,
      transparent 85%
    );
  }

  .lit {
    border-radius: inherit;
    background: linear-gradient(
      115deg,
      transparent 20%,
      rgba(241, 235, 226, 0.16) 42%,
      rgba(217, 160, 102, 0.26) 52%,
      rgba(216, 100, 62, 0.14) 60%,
      transparent 80%
    );
  }

  .glass {
    position: relative;
    background: var(--lg-tone);
    box-shadow: var(--lg-shadow);
  }

  .glass::before,
  .now-playing::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    padding: 1px;
    background: var(--lg-rim);
    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask-composite: exclude;
    pointer-events: none;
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
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .thread-line {
    position: absolute;
    inset: 0;
    background: var(--text-primary);
    transform: scaleX(calc(1 / 11));
    transform-origin: left center;
  }

  .thread-spectrum {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 42%;
    background: linear-gradient(90deg, transparent, #d9a066 25%, #d8643e 50%, #9caeaa 75%, transparent);
    opacity: 0;
  }

  .chrome {
    position: relative;
    z-index: 7;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 44px;
    padding: env(safe-area-inset-top) var(--gutter) 0;
  }

  .chrome-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .year {
    width: 34px;
    height: 10px;
    border-radius: 3px;
  }

  .badge {
    width: 82px;
    height: 19px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .range {
    width: 76px;
    height: 9px;
  }

  .method {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    flex: none;
    min-width: 44px;
    min-height: 44px;
    margin: 0 -6px 0 0;
    padding: 0 6px;
    color: color-mix(in srgb, var(--text-secondary) 70%, transparent);
  }

  .method-label {
    width: 48px;
    height: 9px;
  }

  @media (max-width: 380px) {
    .method-label {
      display: none;
    }

    .method {
      margin-right: -12px;
    }
  }

  .canvas {
    position: relative;
    flex: 1;
    min-height: 0;
    display: grid;
    overflow: hidden;
    padding-bottom: calc(44px + max(12px, env(safe-area-inset-bottom)));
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
    background: color-mix(in srgb, var(--text-primary) 9%, transparent);
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 10%, transparent),
      0 2px 10px -4px rgba(0, 0, 0, 0.24);
  }

  .swatch-dot {
    flex: none;
    width: 11px;
    height: 11px;
    margin-left: -3px;
    border-radius: 50%;
    box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--bg) 78%, transparent);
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

  .spotlight {
    position: absolute;
    left: 50%;
    top: 46%;
    width: calc(var(--sleeve) * 1.45);
    height: calc(var(--sleeve) * 1.1);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 36%, transparent), transparent 74%);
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

  .rise {
    position: absolute;
    inset: 0;
    transform-origin: 50% 100%;
  }

  .sleeve-shadow {
    position: absolute;
    inset: 2px;
    border-radius: 3px;
    opacity: var(--lit, 0);
    box-shadow:
      0 28px 36px -14px rgba(0, 0, 0, 0.72),
      0 10px 18px -6px rgba(0, 0, 0, 0.42);
  }

  .sleeve {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 3px;
    background:
      radial-gradient(circle at 50% 50%, transparent 0 23.5%, rgba(0, 0, 0, 0.2) 24% 25.5%, rgba(255, 247, 232, 0.05) 26%, transparent 27%),
      linear-gradient(
        152deg,
        color-mix(in srgb, var(--tone) 38%, #1b1815) 0%,
        color-mix(in srgb, var(--tone) 16%, #151310) 56%,
        #100e0c 100%
      );
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.12),
      0 0 0 1px rgba(0, 0, 0, 0.3);
  }

  .is-hero .sleeve {
    background:
      radial-gradient(circle at 50% 50%, transparent 0 23.5%, rgba(0, 0, 0, 0.22) 24% 25.5%, rgba(255, 247, 232, 0.07) 26%, transparent 27%),
      linear-gradient(
        152deg,
        color-mix(in srgb, var(--tone) 52%, #1b1815) 0%,
        color-mix(in srgb, var(--tone) 22%, #171411) 54%,
        #120f0d 100%
      );
  }

  .sleeve::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(135deg, rgba(255, 255, 255, 0.16), transparent 38%),
      linear-gradient(90deg, rgba(0, 0, 0, 0.18), transparent 6%, transparent 94%, rgba(0, 0, 0, 0.18));
    pointer-events: none;
  }

  .sleeve-sheen {
    position: absolute;
    inset: 0 -60%;
    background: linear-gradient(
      105deg,
      transparent 30%,
      rgba(217, 160, 102, 0.16) 42%,
      rgba(241, 235, 226, 0.14) 48%,
      rgba(156, 174, 170, 0.1) 54%,
      rgba(216, 100, 62, 0.12) 60%,
      transparent 72%
    );
    transform: translate3d(-28%, 0, 0);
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
      radial-gradient(circle, var(--tone) 0 15%, #111 15.5% 17%, transparent 17.5%),
      repeating-radial-gradient(circle, #161616 0 1.5px, #0b0b0b 1.5px 3px);
    transform: translateX(calc(var(--peek) * 30%)) rotate(calc(var(--peek) * 40deg));
  }

  .disc-sheen {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: conic-gradient(
      from 20deg,
      transparent 0deg,
      rgba(255, 247, 232, 0.1) 24deg,
      transparent 52deg 180deg,
      rgba(217, 160, 102, 0.09) 206deg,
      transparent 236deg
    );
  }

  .now-playing {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px 18px 4px;
    border-radius: 22px;
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
    box-shadow: var(--lg-card-shadow);
  }

  .now-playing::before {
    background: var(--lg-card-rim);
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
    opacity: 0.7;
  }

  .scrubber {
    display: flex;
    flex-direction: column;
    margin-top: 6px;
    padding-top: 10px;
  }

  .track {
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
    background: color-mix(in srgb, var(--text-primary) 18%, transparent);
    transform: translateY(-50%);
  }

  .times {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 16.8px;
    padding-top: 3px;
  }

  .times .bone {
    width: 28px;
    height: 8px;
  }

  .transport {
    display: grid;
    grid-template-columns: repeat(3, 84px);
    justify-content: center;
    align-items: center;
    height: 68px;
    margin-top: 2px;
  }

  .control {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    justify-self: center;
    width: 62px;
    height: 62px;
    color: color-mix(in srgb, var(--text-primary) 28%, transparent);
  }

  .control.is-play {
    width: 68px;
    height: 68px;
    color: color-mix(in srgb, var(--text-primary) 40%, transparent);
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
    opacity: 0.72;
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.14),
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
  }

  .thumb-core {
    flex: 1;
    border-radius: 999px;
    background: var(--accent);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6);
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
    padding: 10px var(--gutter) max(12px, env(safe-area-inset-bottom));
  }

  .dock-pill,
  .dock-menu {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    opacity: 0.84;
  }

  .dock-pill {
    gap: 6px;
    height: 34px;
    padding: 0 12px 0 11px;
    border-radius: 999px;
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .dock-icon {
    flex-shrink: 0;
  }

  .dock-count {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .dock-current {
    color: var(--text-primary);
    font-weight: 500;
  }

  .dock-slash {
    color: var(--text-muted);
    opacity: 0.65;
  }

  .dock-total {
    width: 15px;
    height: 8px;
  }

  .dock-menu {
    width: 34px;
    height: 34px;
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

    .scrubber {
      margin-top: 2px;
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

  .launch[data-armed] [data-wake] {
    animation: wake 560ms var(--ease-editorial) var(--wake-at, 240ms) both;
  }

  .launch[data-armed] .rise {
    animation-name: rise;
    animation-duration: 680ms;
  }

  .launch[data-armed] .bone::after,
  .launch[data-armed] .lit {
    animation: lit var(--pulse-period) linear var(--pulse-at, var(--pulse-epoch)) infinite both;
  }

  .launch[data-armed] .spotlight {
    animation:
      wake 560ms var(--ease-editorial) var(--wake-at, 240ms) both,
      breathe var(--pulse-period) ease-in-out var(--pulse-epoch) infinite;
  }

  .launch[data-armed] .thread-spectrum {
    animation: thread-sweep var(--pulse-period) var(--ease-editorial) var(--pulse-epoch) infinite both;
  }

  .launch[data-armed] .swatch-dot {
    animation: swatch-beat var(--pulse-period) var(--ease-editorial) calc(var(--pulse-at, var(--pulse-epoch)) + var(--dot) * 70ms) infinite both;
  }

  .launch[data-armed] .sleeve-sheen {
    animation: drift calc(var(--pulse-period) * 2) ease-in-out var(--pulse-epoch) infinite alternate both;
  }

  .launch[data-armed] .disc-sheen {
    animation: spin 1800ms linear infinite;
  }

  .launch[data-armed] .thumb-track {
    animation: glide calc(var(--pulse-period) * 2) ease-in-out var(--pulse-epoch) infinite alternate both;
  }

  @keyframes wake {
    from {
      opacity: 0;
      translate: 0 12px;
      scale: 0.96;
    }
    to {
      opacity: 1;
      translate: 0 0;
      scale: 1;
    }
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translate3d(0, 40px, -70px) rotateX(-18deg) scale(0.82);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @keyframes lit {
    0% {
      opacity: 0;
      transform: translate3d(-100%, 0, 0);
    }
    10% {
      opacity: 1;
    }
    28%,
    100% {
      opacity: 0;
      transform: translate3d(100%, 0, 0);
    }
  }

  @keyframes breathe {
    0%,
    100% {
      opacity: 0.76;
    }
    12% {
      opacity: 1;
    }
  }

  @keyframes thread-sweep {
    0% {
      opacity: 0;
      transform: translate3d(-100%, 0, 0);
    }
    12% {
      opacity: 0.85;
    }
    62%,
    100% {
      opacity: 0;
      transform: translate3d(240%, 0, 0);
    }
  }

  @keyframes swatch-beat {
    0%,
    26%,
    100% {
      scale: 1;
    }
    8% {
      scale: 1.32;
    }
  }

  @keyframes drift {
    from {
      transform: translate3d(-28%, 0, 0);
    }
    to {
      transform: translate3d(28%, 0, 0);
    }
  }

  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }

  @keyframes glide {
    from {
      transform: translate3d(0.5%, 0, 0);
    }
    to {
      transform: translate3d(99.5%, 0, 0);
    }
  }
</style>
