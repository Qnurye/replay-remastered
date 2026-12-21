<script lang="ts">
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { SLEEVE_FONTS, printSleeve, type Sleeve } from '../pressing';
  import { REPORT_YEAR } from '../season';
  import { createSpring, retargetSpring, stepSpring } from '../ui/rida-physics';

  interface Props {
    reducedMotion?: boolean;
  }

  interface Point {
    x: number;
    y: number;
  }

  interface VelocitySample {
    deg: number;
    time: number;
  }

  let { reducedMotion = false }: Props = $props();

  const sleeve: Sleeve = {
    rank: 1,
    year: REPORT_YEAR,
    side: 'A',
    colors: ['#2d3a40', '#87978f', '#b85c3e', '#d6aa68', '#5e554d'],
    label: '#b85c3e',
  };

  const tau = Math.PI * 2;
  const maxStep = 1 / 30;
  const idleSpinRate = 21;
  const maxCoastRate = 920;
  const hoverBrushGain = 0.7;
  const hoverFollow = 12;
  const coastFriction = 2.6;
  const idleTorque = 2.8;
  const sleeveTiltLimit = 3.8;
  const vinylTiltLimit = 1.6;
  const hoverVinylPull = 0.018;
  const scratchPull = 0.055;
  const sampleWindowMs = 80;
  const releaseGraceMs = 65;

  const unveil = { dampingRatio: 0.86, response: 0.92 };
  const tiltTuning = { dampingRatio: 0.84, response: 0.48 };
  const pullTuning = { dampingRatio: 0.78, response: 0.46 };
  const channels = ['--intro', '--tilt-x', '--tilt-y', '--pull', '--spin'] as const;

  const collarTicks = Array.from({ length: 24 }, (_, index) => {
    const angle = (index * tau) / 24;
    const major = index % 6 === 0;
    const inner = major ? 31.3 : 32.3;
    const outer = 34.7;
    return {
      x1: (100 + Math.cos(angle) * inner).toFixed(2),
      y1: (100 + Math.sin(angle) * inner).toFixed(2),
      x2: (100 + Math.cos(angle) * outer).toFixed(2),
      y2: (100 + Math.sin(angle) * outer).toFixed(2),
      major,
    };
  });

  let figure = $state<HTMLElement>();
  let canvas = $state<HTMLCanvasElement>();
  let vinylEl = $state<HTMLElement>();
  let scratching = $state(false);
  const animated = $derived(!reducedMotion && !prefersReducedMotion());

  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

  function fitCanvas(target: HTMLCanvasElement, width: number) {
    const side = Math.max(1, Math.round((width || 450) * Math.min(window.devicePixelRatio || 1, 2)));
    if (target.width === side && target.height === side) return false;
    target.width = side;
    target.height = side;
    return true;
  }

  function sleeveFontsReady() {
    return Promise.allSettled(SLEEVE_FONTS.map((font) => document.fonts?.load(font)));
  }

  function mountSleeveCanvas(target: HTMLCanvasElement) {
    const ctx = target.getContext('2d');
    let live = true;
    const paint = () => {
      if (ctx && live) printSleeve(ctx, sleeve, 0, 0, target.width);
    };
    fitCanvas(target, target.clientWidth);
    paint();
    const observer = new ResizeObserver(([entry]) => {
      if (fitCanvas(target, entry.contentRect.width)) paint();
    });
    observer.observe(target);
    void sleeveFontsReady().then(paint);
    return () => {
      live = false;
      observer.disconnect();
    };
  }

  function animate(stage: HTMLElement, platter: HTMLElement) {
    const springs = {
      intro: createSpring(0),
      tiltX: createSpring(0),
      tiltY: createSpring(0),
      pull: createSpring(0),
    };
    retargetSpring(springs.intro, 1, unveil);

    let frame = 0;
    let last = 0;
    let spin = 18;
    let spinTarget = 18;
    let spinRate = idleSpinRate;
    let hovering = false;
    let overVinyl = false;
    let dragging = false;
    let coasting = false;
    let coastStartedAt = 0;
    let scratchId: number | null = null;
    let dragAngle = 0;
    let lastHoverPoint: Point | null = null;
    let sleevePoint: Point | null = null;
    let releaseBoost: (() => void) | undefined;
    const samples: VelocitySample[] = [];

    const platterMetrics = () => {
      const rect = platter.getBoundingClientRect();
      return {
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
        radius: Math.max(rect.width, rect.height) / 2,
      };
    };

    const locateStage = (event: PointerEvent): Point => {
      const rect = stage.getBoundingClientRect();
      return {
        x: clamp((event.clientX - rect.left) / Math.max(rect.width, 1), 0, 1),
        y: clamp((event.clientY - rect.top) / Math.max(rect.height, 1), 0, 1),
      };
    };

    const isInside = (element: HTMLElement, x: number, y: number) => {
      const rect = element.getBoundingClientRect();
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    };

    const onStageEnter = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      hovering = true;
      overVinyl = event.target instanceof Node && platter.contains(event.target);
      lastHoverPoint = { x: event.clientX, y: event.clientY };
      sleevePoint = locateStage(event);
      if (!dragging && !coasting) {
        spinRate = 0;
        spinTarget = spin;
      }
    };

    const onStageMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || dragging) return;
      if (!hovering) {
        onStageEnter(event);
        return;
      }
      overVinyl = event.target instanceof Node && platter.contains(event.target);
      sleevePoint = locateStage(event);
      if (lastHoverPoint) {
        const dx = event.clientX - lastHoverPoint.x;
        const dy = event.clientY - lastHoverPoint.y;
        const { cx, cy, radius } = platterMetrics();
        const rx = event.clientX - cx;
        const ry = event.clientY - cy;
        const minR = Math.max(radius * 0.42, 24);
        const denom = Math.max(rx * rx + ry * ry, minR * minR);
        const dRad = (rx * dy - ry * dx) / denom;
        const dDeg = clamp((dRad * 180) / Math.PI, -45, 45);
        if (Math.abs(dDeg) > 0.01) {
          if (coasting) {
            if (performance.now() - coastStartedAt > 280 && Math.abs(dDeg) > 1.2) {
              coasting = false;
              spinTarget = spin + dDeg * hoverBrushGain;
            }
          } else {
            spinTarget += dDeg * hoverBrushGain;
          }
        }
      }
      lastHoverPoint = { x: event.clientX, y: event.clientY };
    };

    const onStageLeave = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || dragging) return;
      hovering = false;
      overVinyl = false;
      lastHoverPoint = null;
      sleevePoint = null;
    };

    const onVinylDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.pointerType !== 'touch') event.preventDefault();
      scratchId = event.pointerId;
      dragging = true;
      scratching = true;
      coasting = false;
      spinRate = 0;
      samples.length = 0;
      const { cx, cy } = platterMetrics();
      dragAngle = Math.atan2(event.clientY - cy, event.clientX - cx);
      if (event.pointerType === 'touch') {
        hovering = false;
        overVinyl = false;
        sleevePoint = null;
      } else {
        hovering = true;
        overVinyl = true;
      }
      try {
        platter.setPointerCapture(event.pointerId);
      } catch {}
    };

    const onVinylMove = (event: PointerEvent) => {
      if (!dragging || event.pointerId !== scratchId) return;
      const { cx, cy, radius } = platterMetrics();
      const angle = Math.atan2(event.clientY - cy, event.clientX - cx);
      let delta = angle - dragAngle;
      if (delta > Math.PI) delta -= tau;
      else if (delta < -Math.PI) delta += tau;
      const dist = Math.hypot(event.clientX - cx, event.clientY - cy);
      const scale = clamp(dist / Math.max(radius * 0.16, 12), 0, 1);
      const dDeg = ((delta * 180) / Math.PI) * scale;
      spin += dDeg;
      spinTarget = spin;
      dragAngle = angle;
      const now = performance.now();
      samples.push({ deg: dDeg, time: now });
      while (samples.length > 0 && now - samples[0].time > sampleWindowMs) samples.shift();
    };

    const finishScratch = (event: PointerEvent, cancelled: boolean) => {
      if (!dragging || event.pointerId !== scratchId) return;
      const now = performance.now();
      while (samples.length > 0 && now - samples[0].time > sampleWindowMs) samples.shift();
      if (!cancelled && samples.length > 0 && now - samples[samples.length - 1].time <= releaseGraceMs) {
        let total = 0;
        for (const item of samples) total += item.deg;
        const span = Math.max((now - samples[0].time) / 1000, 0.016);
        spinRate = clamp(total / span, -maxCoastRate, maxCoastRate);
      } else {
        spinRate = 0;
      }
      samples.length = 0;
      dragging = false;
      scratching = false;
      scratchId = null;
      coasting = Math.abs(spinRate) > 3;
      coastStartedAt = coasting ? now : 0;
      spinTarget = spin;
      try {
        if (platter.hasPointerCapture(event.pointerId)) platter.releasePointerCapture(event.pointerId);
      } catch {}
      if (event.pointerType === 'touch') {
        hovering = false;
        overVinyl = false;
        lastHoverPoint = null;
        sleevePoint = null;
      } else {
        const insideStage = isInside(stage, event.clientX, event.clientY);
        hovering = insideStage;
        overVinyl = insideStage && isInside(platter, event.clientX, event.clientY);
        lastHoverPoint = insideStage ? { x: event.clientX, y: event.clientY } : null;
        sleevePoint = insideStage ? locateStage(event) : null;
      }
    };

    const onVinylUp = (event: PointerEvent) => finishScratch(event, false);
    const onVinylCancel = (event: PointerEvent) => finishScratch(event, true);

    const step = (dt: number) => {
      const tiltLimit = overVinyl ? vinylTiltLimit : sleeveTiltLimit;
      const targetTiltX = !dragging && sleevePoint ? (0.5 - sleevePoint.y) * 2 * tiltLimit : 0;
      const targetTiltY = !dragging && sleevePoint ? (sleevePoint.x - 0.5) * 2 * tiltLimit : 0;
      const targetPull = dragging ? scratchPull : overVinyl ? hoverVinylPull : 0;

      retargetSpring(springs.tiltX, targetTiltX, tiltTuning);
      retargetSpring(springs.tiltY, targetTiltY, tiltTuning);
      retargetSpring(springs.pull, targetPull, pullTuning);
      for (const spring of Object.values(springs)) stepSpring(spring, dt);

      if (!dragging) {
        if (hovering) {
          if (coasting) {
            spin += spinRate * dt;
            spinRate *= Math.exp(-dt * coastFriction);
            spinTarget = spin;
            if (Math.abs(spinRate) < 2) {
              spinRate = 0;
              coasting = false;
            }
          } else {
            const delta = (spinTarget - spin) * (1 - Math.exp(-dt * hoverFollow));
            spin += delta;
            spinRate = dt > 0 ? delta / dt : 0;
          }
        } else {
          const blend = coasting ? coastFriction : idleTorque;
          spinRate += (idleSpinRate - spinRate) * (1 - Math.exp(-dt * blend));
          spin += spinRate * dt;
          spinTarget = spin;
          if (coasting && Math.abs(spinRate - idleSpinRate) < 1.5) coasting = false;
        }
      }

      if (Math.abs(spin) > 36000) {
        const turns = Math.trunc(spin / 360) * 360;
        spin -= turns;
        spinTarget -= turns;
      }

      const activeMotion = dragging || hovering || coasting || Math.abs(spinRate - idleSpinRate) > 1;
      if (activeMotion && !releaseBoost) {
        releaseBoost = acquireProMotionBoost();
      } else if (!activeMotion && releaseBoost) {
        releaseBoost();
        releaseBoost = undefined;
      }
    };

    const render = () => {
      const normalizedSpin = ((spin % 360) + 360) % 360;
      const values: Record<(typeof channels)[number], number> = {
        '--intro': springs.intro.value,
        '--tilt-x': springs.tiltX.value,
        '--tilt-y': springs.tiltY.value,
        '--pull': springs.pull.value,
        '--spin': normalizedSpin,
      };
      for (const name of channels) stage.style.setProperty(name, values[name].toFixed(4));
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      step(clamp((now - last) / 1000, 0, maxStep));
      last = now;
      render();
    };

    const start = () => {
      if (frame || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const onVisibility = () => (document.hidden ? stop() : start());

    const stageListeners = [
      ['pointerenter', onStageEnter],
      ['pointermove', onStageMove],
      ['pointerleave', onStageLeave],
    ] as const;

    const vinylListeners = [
      ['pointerdown', onVinylDown],
      ['pointermove', onVinylMove],
      ['pointerup', onVinylUp],
      ['pointercancel', onVinylCancel],
    ] as const;

    for (const [name, listener] of stageListeners) stage.addEventListener(name, listener);
    for (const [name, listener] of vinylListeners) platter.addEventListener(name, listener);
    document.addEventListener('visibilitychange', onVisibility);
    step(0);
    render();
    start();

    return () => {
      stop();
      scratching = false;
      for (const [name, listener] of stageListeners) stage.removeEventListener(name, listener);
      for (const [name, listener] of vinylListeners) platter.removeEventListener(name, listener);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseBoost?.();
      for (const name of channels) stage.style.removeProperty(name);
    };
  }

  $effect(() => {
    if (!canvas) return;
    return mountSleeveCanvas(canvas);
  });

  $effect(() => {
    if (!figure || !vinylEl || !animated) return;
    return animate(figure, vinylEl);
  });
</script>

<figure bind:this={figure} class="landing-sleeve" class:live={animated} aria-hidden="true">
  <div class="stage-tilt">
    <div class="assembly">
      <div class="record">
        <div bind:this={vinylEl} class="vinyl" class:scratching>
          <div class="grooves"></div>
          <div class="platter">
            <svg class="platter-art" viewBox="0 0 200 200" aria-hidden="true">
              <g fill="none">
                <circle cx="100" cy="100" r="90.5" stroke="rgba(255, 250, 242, 0.11)" stroke-width="0.95" stroke-dasharray="22 34 11 46 29 40" />
                <circle cx="100" cy="100" r="81" stroke="rgba(255, 250, 242, 0.1)" stroke-width="0.85" stroke-dasharray="16 28 24 48 10 36" />
                <circle cx="100" cy="100" r="70" stroke="rgba(255, 250, 242, 0.12)" stroke-width="0.9" stroke-dasharray="24 40 14 30 19 50" />
                <circle cx="100" cy="100" r="59.5" stroke="rgba(255, 250, 242, 0.1)" stroke-width="0.85" stroke-dasharray="12 24 20 38 16 32" />
                <circle cx="100" cy="100" r="49" stroke="rgba(255, 250, 242, 0.12)" stroke-width="0.8" stroke-dasharray="17 30 10 27 22 35" />
                <circle cx="100" cy="100" r="85" stroke="rgba(0, 0, 0, 0.48)" stroke-width="1.4" stroke-dasharray="28 56 18 44" />
                <circle cx="100" cy="100" r="64.5" stroke="rgba(0, 0, 0, 0.44)" stroke-width="1.3" stroke-dasharray="22 48 16 38" />
                <circle cx="100.7" cy="99.5" r="41.2" stroke="rgba(255, 250, 242, 0.16)" stroke-width="0.6" />
                <circle cx="100" cy="100" r="43.4" stroke="rgba(255, 248, 236, 0.28)" stroke-width="0.7" stroke-dasharray="3.2 2 1.6 2 4.2 2 2.2 250" />
              </g>
              <g>
                <circle cx="100" cy="100" r="37.4" fill="#121111" stroke="rgba(255, 255, 255, 0.08)" stroke-width="0.5" />
                <circle cx="100" cy="100" r="35.6" fill="#ebe3d5" />
                <circle cx="100" cy="100" r="30.6" fill="#b85c3e" />
                <circle cx="100" cy="100" r="25.2" fill="none" stroke="rgba(24, 20, 17, 0.3)" stroke-width="0.55" />
                <path d="M 100 79 A 21 21 0 0 1 120.7 96.4" fill="none" stroke="rgba(239, 232, 219, 0.54)" stroke-width="0.95" stroke-linecap="round" />
                {#each collarTicks as tick}
                  <line
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    stroke={tick.major ? '#1c1916' : 'rgba(28, 25, 22, 0.42)'}
                    stroke-width={tick.major ? '1.1' : '0.6'}
                    stroke-linecap="round"
                  />
                {/each}
                <circle cx="126.2" cy="106.8" r="1.95" fill="#1b1815" />
                <circle cx="128.4" cy="100" r="1.15" fill="#f2ede4" />
                <line x1="71.2" y1="100" x2="77.2" y2="100" stroke="#1b1815" stroke-width="1.35" stroke-linecap="round" />
                <line x1="100" y1="126.2" x2="100" y2="129.6" stroke="#f2ede4" stroke-width="1.1" stroke-linecap="round" />
                <line x1="97.2" y1="71.2" x2="102.8" y2="71.2" stroke="rgba(24, 20, 17, 0.65)" stroke-width="0.95" stroke-linecap="round" />
                <circle cx="100" cy="100" r="5.5" fill="rgba(20, 17, 15, 0.28)" />
                <circle cx="100" cy="100" r="3.8" fill="#11100f" stroke="rgba(255, 255, 255, 0.14)" stroke-width="0.55" />
              </g>
            </svg>
          </div>
          <div class="sheen"></div>
        </div>
      </div>
      <div class="sleeve">
        <canvas bind:this={canvas} width="900" height="900"></canvas>
        <div class="paper-light"></div>
      </div>
    </div>
  </div>
</figure>

<style>
  .landing-sleeve {
    --size: min(258px, 62vw, 32dvh);
    --intro: 1;
    --tilt-x: 0;
    --tilt-y: 0;
    --pull: 0;
    --spin: 18;
    position: relative;
    width: calc(var(--size) * 1.36);
    height: var(--size);
    margin: 0;
    perspective: calc(var(--size) * 4.5);
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }

  .stage-tilt,
  .assembly {
    position: absolute;
    inset: 0;
  }

  .stage-tilt {
    opacity: clamp(0, calc(var(--intro) * 2.4), 1);
    transform:
      rotateX(calc(var(--tilt-x) * 1deg))
      rotateY(calc(var(--tilt-y) * 1deg));
  }

  .live .stage-tilt {
    will-change: transform, opacity;
  }

  .assembly {
    transform: rotate(calc(var(--intro) * -6deg));
  }

  .record {
    position: absolute;
    top: 50%;
    right: 0;
    width: calc(var(--size) * 0.93);
    aspect-ratio: 1;
    transform: translate(calc((var(--pull) - (1 - var(--intro)) * 0.24) * 100%), -50%);
  }

  .vinyl {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border: 1.5px solid #161516;
    border-radius: 50%;
    background: #0c0b0c;
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 7%),
      4px 16px 28px -6px rgb(0 0 0 / 72%),
      0 2px 6px rgb(0 0 0 / 48%);
    touch-action: none;
    cursor: grab;
  }

  .vinyl.scratching {
    cursor: grabbing;
  }

  .grooves,
  .platter,
  .platter-art,
  .sheen {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    pointer-events: none;
  }

  .grooves {
    background:
      radial-gradient(circle closest-side, transparent 37.5%, #161517 38.2% 43.2%, transparent 43.8%),
      radial-gradient(circle closest-side, transparent 56.5%, #19181a 57% 57.6%, transparent 58.2%),
      radial-gradient(circle closest-side, transparent 71.5%, #19181a 72% 72.6%, transparent 73.2%),
      radial-gradient(circle closest-side, transparent 84.5%, #19181a 85% 85.6%, transparent 86.2%),
      radial-gradient(circle closest-side, transparent 94.2%, #242326 95% 96.4%, #100f10 97.4%),
      repeating-radial-gradient(circle, #0a090a 0 1.3px, #1e1d1f 1.55px 2.15px);
  }

  .platter {
    transform: rotate(calc(var(--spin) * 1deg));
  }

  .live .platter {
    will-change: transform;
  }

  .platter-art {
    display: block;
    width: 100%;
    height: 100%;
  }

  .sheen {
    background: conic-gradient(
      rgb(255 251 244 / 30%) 0deg,
      rgb(250 245 236 / 12%) 15deg,
      transparent 38deg,
      rgb(225 230 236 / 4%) 90deg,
      transparent 142deg,
      rgb(250 245 236 / 12%) 165deg,
      rgb(255 251 244 / 30%) 180deg,
      rgb(250 245 236 / 12%) 195deg,
      transparent 218deg,
      rgb(225 230 236 / 4%) 270deg,
      transparent 322deg,
      rgb(250 245 236 / 12%) 345deg,
      rgb(255 251 244 / 30%) 360deg
    );
    -webkit-mask: radial-gradient(circle closest-side, transparent 37.6%, #000 40.2% 94.5%, transparent 96.2%);
    mask: radial-gradient(circle closest-side, transparent 37.6%, #000 40.2% 94.5%, transparent 96.2%);
    mix-blend-mode: screen;
    transform: rotate(-36deg);
  }

  .sleeve {
    --shadow-x: calc(4px - var(--tilt-y) * 1.5px);
    --shadow-y: calc(20px + var(--tilt-x) * 1.5px);
    position: absolute;
    top: 0;
    left: 0;
    width: var(--size);
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: var(--sleeve-radius);
    background: #f2ede4;
    box-shadow:
      var(--shadow-x) var(--shadow-y) 34px -10px rgb(0 0 0 / 58%),
      0 4px 10px -2px rgb(0 0 0 / 46%);
    touch-action: pan-y pinch-zoom;
    transform: translateX(calc((1 - var(--intro)) * 18%));
  }

  .sleeve canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  .sleeve::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    background: linear-gradient(
      90deg,
      rgb(36 28 20 / 22%) 0%,
      rgb(255 253 248 / 36%) 1.1%,
      rgb(0 0 0 / 6%) 2%,
      transparent 3.2%
    );
    box-shadow:
      inset -1px -1px 2px rgb(34 25 17 / 28%),
      inset 1px 1px 1.5px rgb(255 253 248 / 70%);
  }

  .paper-light {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(
      138deg,
      rgb(255 251 242 / 14%) 0%,
      rgb(255 251 242 / 4%) 34%,
      transparent 56%,
      rgb(14 11 8 / 9%) 100%
    );
    opacity: clamp(0.45, calc(0.72 + (var(--tilt-x) - var(--tilt-y)) * 0.045), 1);
  }

  @media (max-height: 630px) {
    .landing-sleeve {
      --size: min(50vw, 28dvh);
    }
  }

  @media (min-width: 880px) and (min-height: 580px) {
    .landing-sleeve {
      --size: min(33vw, 49vh, 398px);
      grid-row: 2 / -1;
      align-self: center;
      justify-self: center;
    }
  }
</style>
