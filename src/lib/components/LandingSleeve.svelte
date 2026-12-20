<script lang="ts">
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { RESTING_LIGHT, SLEEVE_FONTS, printSleeve, type Sleeve, type SleeveRenderOptions } from '../pressing';
  import { REPORT_YEAR } from '../season';
  import { createSpring, retargetSpring, stepSpring } from '../ui/rida-physics';

  interface Props {
    reducedMotion?: boolean;
  }

  interface Contact {
    x: number;
    y: number;
    pressed: boolean;
    anchor: number | null;
  }

  let { reducedMotion = false }: Props = $props();

  const inks = [
    '#ba492f', '#f4bd61', '#9caeaa', '#d5c1a4', '#283b45', '#d77e48', '#597562', '#f6e0ba',
    '#81382c', '#bd9c5d', '#e36942', '#69908d', '#3d4b4d', '#e8b49b', '#e7dbbe', '#6e4943',
  ];
  const sleeve: Sleeve = {
    rank: 1,
    year: REPORT_YEAR,
    side: 'A',
    colors: Array.from({ length: 100 }, (_, i) => inks[(i * 7 + Math.floor(i / 9) * 3) % inks.length]),
    label: '#d96440',
  };

  const tau = Math.PI * 2;
  const stageRatio = 1.36;
  const recordScale = 0.93;
  const restingStageLight = { x: RESTING_LIGHT.x / stageRatio, y: RESTING_LIGHT.y };
  const stillFrame: SleeveRenderOptions = {
    phase: 0,
    breathe: 0,
    pointerX: RESTING_LIGHT.x,
    pointerY: RESTING_LIGHT.y,
    energy: 0,
  };
  const breathPeriod = 6.4;
  const maxStep = 1 / 30;
  const tiltLimit = 7;
  const idleSpin = 9;
  const unveil = { dampingRatio: 0.72, response: 1.15 };
  const glide = { dampingRatio: 0.74, response: 0.62 };
  const settle = { dampingRatio: 0.95, response: 0.5 };
  const draw = { dampingRatio: 0.7, response: 0.72 };
  const channels = ['--intro', '--tilt-x', '--tilt-y', '--float', '--energy', '--pull', '--spin', '--sheen', '--light-x', '--light-y'];

  let figure = $state<HTMLElement>();
  let canvas = $state<HTMLCanvasElement>();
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
    return Promise.allSettled(SLEEVE_FONTS.map((font) => document.fonts.load(font)));
  }

  function holdStill(target: HTMLCanvasElement) {
    const ctx = target.getContext('2d');
    let live = true;
    const paint = () => {
      if (ctx && live) printSleeve(ctx, sleeve, 0, 0, target.width, stillFrame);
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

  function animate(stage: HTMLElement, target: HTMLCanvasElement) {
    const ctx = target.getContext('2d');
    const springs = {
      intro: createSpring(0),
      tiltX: createSpring(0),
      tiltY: createSpring(0),
      lightX: createSpring(restingStageLight.x),
      lightY: createSpring(restingStageLight.y),
      energy: createSpring(0),
      pull: createSpring(0),
    };
    retargetSpring(springs.intro, 1, unveil);

    let contact: Contact | null = null;
    let width = target.clientWidth;
    let frame = 0;
    let last = 0;
    let clock = 0;
    let phase = 0;
    let spin = 0;
    let spinRate = idleSpin;
    let sweepFrom: number | null = null;
    let breath = 0;
    let releaseBoost: (() => void) | undefined;

    const locate = (event: PointerEvent) => {
      const bounds = stage.getBoundingClientRect();
      return {
        x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
        y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
      };
    };

    const hover = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      contact = { ...locate(event), pressed: contact?.pressed ?? false, anchor: contact?.anchor ?? null };
    };

    const track = (event: PointerEvent) => {
      if (contact) Object.assign(contact, locate(event));
      else hover(event);
    };

    const press = (event: PointerEvent) => {
      const point = locate(event);
      contact = { ...point, pressed: true, anchor: point.x };
    };

    const lift = (event: PointerEvent) => {
      contact = event.pointerType === 'touch' || !contact ? null : { ...contact, pressed: false, anchor: null };
    };

    const leave = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') contact = null;
    };

    const cancel = () => {
      contact = null;
    };

    const step = (dt: number) => {
      clock += dt;
      breath = Math.sin((clock / breathPeriod) * tau);
      const drift = {
        x: restingStageLight.x + 0.05 * Math.sin(clock * 0.23),
        y: restingStageLight.y + 0.04 * Math.sin(clock * 0.31 + 1.3),
      };
      const focus = contact ?? drift;
      const pressed = contact?.pressed ?? false;
      const drag = contact?.anchor == null ? 0 : clamp((contact.x - contact.anchor) * 0.6, -0.04, 0.045);

      retargetSpring(springs.tiltX, contact ? (0.5 - contact.y) * 2 * tiltLimit : 1.1 * Math.sin(clock * 0.37), glide);
      retargetSpring(springs.tiltY, contact ? (contact.x - 0.5) * 2 * tiltLimit : 1.5 * Math.sin(clock * 0.29 + 0.6), glide);
      retargetSpring(springs.lightX, focus.x, settle);
      retargetSpring(springs.lightY, focus.y, settle);
      retargetSpring(springs.energy, contact ? (pressed ? 1 : 0.78) : 0, settle);
      retargetSpring(springs.pull, contact ? 0.065 + (pressed ? 0.02 : 0) + drag : 0, draw);
      for (const spring of Object.values(springs)) stepSpring(spring, dt);

      const energy = clamp(springs.energy.value, 0, 1);
      const sweep = contact && sweepFrom !== null && dt > 0 ? Math.abs(contact.x - sweepFrom) / dt : 0;
      sweepFrom = contact?.x ?? null;
      const targetRate = idleSpin + energy * 48 + Math.min(sweep * 60, 120);
      spinRate += (targetRate - spinRate) * (1 - Math.exp(-dt * 2.2));
      spin = (spin + spinRate * dt) % 360;
      phase = (phase + (0.055 + energy * 0.2) * dt) % tau;

      if (contact && !releaseBoost) releaseBoost = acquireProMotionBoost();
      else if (!contact && releaseBoost && energy < 0.02) {
        releaseBoost();
        releaseBoost = undefined;
      }
    };

    const render = () => {
      const intro = springs.intro.value;
      const energy = clamp(springs.energy.value, 0, 1);
      const pull = springs.pull.value;
      const light = { x: springs.lightX.value * stageRatio, y: springs.lightY.value };
      const recordCenter = stageRatio - recordScale / 2 + (pull - (1 - intro) * 0.24) * recordScale;
      const sheen = (Math.atan2(light.y - 0.5, light.x - recordCenter) * 180) / Math.PI + 90 + 6 * intro;
      const values: Record<string, number> = {
        '--intro': intro,
        '--tilt-x': springs.tiltX.value,
        '--tilt-y': springs.tiltY.value,
        '--float': breath,
        '--energy': energy,
        '--pull': pull,
        '--spin': spin,
        '--sheen': sheen,
        '--light-x': light.x,
        '--light-y': light.y,
      };
      for (const name of channels) stage.style.setProperty(name, values[name].toFixed(4));
      fitCanvas(target, width);
      if (ctx) {
        printSleeve(ctx, sleeve, 0, 0, target.width, {
          phase,
          breathe: 0.5 + 0.5 * breath,
          pointerX: light.x,
          pointerY: light.y,
          energy,
        });
      }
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

    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
    });
    const listeners = [
      ['pointerenter', hover],
      ['pointermove', track],
      ['pointerdown', press],
      ['pointerup', lift],
      ['pointerleave', leave],
      ['pointercancel', cancel],
    ] as const;

    observer.observe(target);
    for (const [name, listener] of listeners) stage.addEventListener(name, listener);
    document.addEventListener('visibilitychange', onVisibility);
    void sleeveFontsReady();
    step(0);
    render();
    start();

    return () => {
      stop();
      observer.disconnect();
      for (const [name, listener] of listeners) stage.removeEventListener(name, listener);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseBoost?.();
      for (const name of channels) stage.style.removeProperty(name);
    };
  }

  $effect(() => {
    if (!figure || !canvas) return;
    return animated ? animate(figure, canvas) : holdStill(canvas);
  });
</script>

<figure bind:this={figure} class="landing-sleeve" class:live={animated} aria-hidden="true">
  <div class="float">
    <div class="assembly">
      <div class="record">
        <div class="aura"></div>
        <div class="vinyl">
          <div class="sheen"></div>
          <div class="label">
            <span class="strobe"></span>
            <span class="mark">?</span>
          </div>
        </div>
      </div>
      <div class="sleeve">
        <canvas bind:this={canvas} width="900" height="900"></canvas>
        <div class="glare"></div>
        <div class="prism"></div>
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
    --float: 0;
    --energy: 0;
    --pull: 0;
    --spin: 0;
    --sheen: -57;
    --light-x: 0.3;
    --light-y: 0.2;
    position: relative;
    width: calc(var(--size) * 1.36);
    height: var(--size);
    margin: 0;
    perspective: calc(var(--size) * 4.2);
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }

  .float,
  .assembly {
    position: absolute;
    inset: 0;
  }

  .float {
    opacity: clamp(0, calc(var(--intro) * 2.4), 1);
    transform:
      translate3d(0, calc(var(--float) * var(--size) * -0.014), 0)
      rotateX(calc(var(--tilt-x) * 1deg))
      rotateY(calc(var(--tilt-y) * 1deg))
      scale(calc(1 + var(--float) * 0.006 + var(--energy) * 0.016));
  }

  .live .float {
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

  .aura {
    position: absolute;
    inset: -24%;
    border-radius: 50%;
    background: radial-gradient(
      closest-side,
      rgb(226 132 82 / 34%),
      rgb(217 160 102 / 14%) 52%,
      rgb(217 160 102 / 0%)
    );
    opacity: calc(0.62 + var(--float) * 0.16 + var(--energy) * 0.3);
    transform: scale(calc(1 + var(--float) * 0.04 + var(--energy) * 0.07));
  }

  .vinyl {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border: 2px solid #131213;
    border-radius: 50%;
    background:
      radial-gradient(circle closest-side, transparent 38%, #1e1d1f 38.6% 41%, transparent 41.6%),
      radial-gradient(circle closest-side, transparent 93.6%, #2a292b 94.2% 95%, transparent 95.6%),
      repeating-radial-gradient(circle, #090809 0 1.5px, #262627 1.8px 2.5px);
    box-shadow: inset 0 0 0 1px #fff2, 2px 12px 24px -4px #0009;
  }

  .sheen {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: conic-gradient(
      rgb(255 244 224 / 42%),
      rgb(255 206 168 / 16%) 16deg,
      transparent 44deg 136deg,
      rgb(204 232 220 / 14%) 164deg,
      rgb(255 244 224 / 42%) 180deg,
      rgb(255 206 168 / 16%) 196deg,
      transparent 224deg 316deg,
      rgb(204 232 220 / 14%) 344deg,
      rgb(255 244 224 / 42%)
    );
    -webkit-mask: radial-gradient(circle closest-side, transparent 41.6%, #000 43% 93%, transparent 94.2%);
    mask: radial-gradient(circle closest-side, transparent 41.6%, #000 43% 93%, transparent 94.2%);
    mix-blend-mode: screen;
    opacity: calc(0.5 + var(--energy) * 0.5);
    transform: rotate(calc(var(--sheen) * 1deg));
  }

  .label {
    position: absolute;
    inset: 32%;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: #d8643e;
    box-shadow:
      0 0 0 calc(var(--size) * 0.023) #111,
      0 0 0 calc(var(--size) * 0.027) #fff3;
    color: #221711;
    font: italic calc(var(--size) * 0.23) / 1 var(--font-display);
  }

  .strobe {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: repeating-conic-gradient(rgb(34 23 17 / 36%) 0 1.6deg, transparent 1.6deg 7.5deg);
    -webkit-mask: radial-gradient(circle closest-side, transparent 80%, #000 81.5% 88%, transparent 89.5%);
    mask: radial-gradient(circle closest-side, transparent 80%, #000 81.5% 88%, transparent 89.5%);
    transform: rotate(calc(var(--spin) * 1deg));
  }

  .mark {
    position: relative;
  }

  .sleeve {
    position: absolute;
    top: 0;
    left: 0;
    width: var(--size);
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 1.3%;
    background: #f3ebd9;
    box-shadow:
      0 24px 36px -12px rgb(0 0 0 / 60%),
      0 5px 8px -2px rgb(0 0 0 / 45%);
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
    background: linear-gradient(90deg, #402c1944, #ffffff55 1%, #0001 2%, transparent 3%);
    box-shadow:
      inset -1px -1px 2px #34231450,
      inset 1px 1px 2px #fffe;
  }

  .glare,
  .prism {
    position: absolute;
    inset: -50%;
    pointer-events: none;
  }

  .glare {
    background: radial-gradient(
      circle closest-side,
      rgb(255 250 238 / 72%),
      rgb(255 238 212 / 24%) 32%,
      rgb(255 238 212 / 0%) 68%
    );
    mix-blend-mode: screen;
    opacity: calc(0.34 + var(--energy) * 0.66);
    transform: translate(calc((var(--light-x) - 0.5) * 50%), calc((var(--light-y) - 0.5) * 50%));
  }

  .prism {
    background: linear-gradient(
      112deg,
      transparent 34%,
      rgb(255 190 150 / 30%) 43%,
      rgb(255 236 200 / 34%) 50%,
      rgb(176 214 204 / 26%) 57%,
      transparent 66%
    );
    mix-blend-mode: overlay;
    opacity: calc(0.2 + var(--energy) * 0.62);
    transform: translate(calc((0.5 - var(--light-x)) * 22%), calc((0.5 - var(--light-y)) * 12%));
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
