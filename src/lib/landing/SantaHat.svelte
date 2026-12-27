<script lang="ts">
  import { onDestroy } from 'svelte';
  import { i18n } from '../i18n/store.svelte';
  import type { Locale } from '../i18n';
  import { mountSnowfall } from './snowfall';
  import { hatFlight, hatTransform, recoverHat, restingHat, treePose, type HatPose } from './hat-motion';

  const labels = {
    zh: '把圣诞帽放回树上',
    'zh-TW': '把聖誕帽放回樹上',
    en: 'Return the Santa hat to the tree',
    ja: 'サンタ帽をツリーに戻す',
    ko: '산타 모자를 트리에 돌려놓기',
    fr: 'Remettre le bonnet sur le sapin',
    es: 'Devolver el gorro al árbol',
  } satisfies Record<Locale, string>;

  let { branch, active = $bindable(), covered, reducedMotion }: {
    branch: HTMLSpanElement;
    active: boolean;
    covered: boolean;
    reducedMotion: boolean;
  } = $props();

  let hat: HTMLButtonElement;
  let flight: Animation | undefined;
  let snow: ReturnType<typeof mountSnowfall>;
  let perched = $state(false);
  let flick = 0;
  let drag: { id: number; pose: HatPose; x: number; y: number; lastX: number; time: number } | undefined;

  function pose(): HatPose {
    const transform = getComputedStyle(hat).transform;
    if (transform === 'none') return restingHat;
    const matrix = new DOMMatrixReadOnly(transform);
    const scale = Math.hypot(matrix.a, matrix.b);
    return {
      x: matrix.e,
      y: matrix.f,
      angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI,
      scale,
      stretch: Math.hypot(matrix.c, matrix.d) / scale,
    };
  }

  function stop() {
    perched = false;
    flick = 0;
    flight?.cancel();
    flight = undefined;
    const id = drag?.id;
    drag = undefined;
    if (id !== undefined && hat.hasPointerCapture(id)) hat.releasePointerCapture(id);
    hat.style.removeProperty('transform');
  }

  function settle(on: boolean) {
    stop();
    perched = on;
    hat.hidden = !on;
    branch.style.visibility = on ? 'hidden' : '';
  }

  function travel(on: boolean, reduced: boolean) {
    if (!on && document.activeElement === hat) branch.closest('button')?.focus({ preventScroll: true });
    if (reduced) return settle(on);
    if (!flight && !drag && hat.hidden === !on) return;

    const home = hat.parentElement!.getBoundingClientRect();
    const tree = treePose(home, branch.getBoundingClientRect());
    const start = hat.hidden ? tree : pose();
    const { keys, duration } = on && drag
      ? recoverHat(start)
      : hatFlight(start, on ? restingHat : tree, on, home.width, flick);
    stop();
    hat.hidden = false;
    branch.style.visibility = 'hidden';
    const frames = keys.map(({ pose, offset, easing }) => ({ transform: hatTransform(pose), offset, easing }));
    const motion = hat.animate(frames, { duration, fill: 'both' });
    flight = motion;
    motion.onfinish = () => {
      if (flight === motion) settle(on);
    };
  }

  $effect(() => travel(active, reducedMotion));

  function clearSnow() {
    snow?.destroy();
    snow = undefined;
  }

  $effect(() => {
    if (reducedMotion) return clearSnow();
    if (active) snow ??= mountSnowfall(hat.closest('main')!, hat.closest('h1')!, clearSnow);
    snow?.update(active, covered);
  });

  onDestroy(() => {
    clearSnow();
    flight?.cancel();
    branch.style.removeProperty('visibility');
  });

  function grab(event: PointerEvent) {
    if (!active || !event.isPrimary || event.button !== 0 || drag) return;
    const start = pose();
    stop();
    hat.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, pose: start, x: event.clientX, y: event.clientY, lastX: event.clientX, time: event.timeStamp };
    hat.style.transform = hatTransform(start);
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const speed = (event.clientX - drag.lastX) / Math.max(8, event.timeStamp - drag.time);
    flick = 0.35 * flick + 0.65 * speed;
    drag.lastX = event.clientX;
    drag.time = event.timeStamp;
    hat.style.transform = hatTransform({
      ...drag.pose,
      angle: drag.pose.angle - (reducedMotion ? 0 : Math.max(-22, Math.min(22, flick * 10))),
      x: drag.pose.x + event.clientX - drag.x,
      y: drag.pose.y + event.clientY - drag.y,
    });
  }

  function release(event: PointerEvent) {
    if (event.pointerId !== drag?.id) return;
    if (event.timeStamp - drag.time > 90) flick = 0;
    drag = undefined;
    active = false;
  }

  function cancel(event?: PointerEvent) {
    if (drag && (!event || drag.id === event.pointerId)) travel(active, reducedMotion);
  }
</script>

<svelte:window onblur={() => cancel()} onkeydown={event => { if (event.key === 'Escape') cancel(); }} />

<button
  hidden
  class:perched={perched && !reducedMotion && !covered}
  bind:this={hat}
  type="button"
  data-action="hat-return"
  aria-label={labels[i18n.locale]}
  tabindex={active ? 0 : -1}
  onpointerdown={grab}
  onpointermove={move}
  onpointerup={release}
  onpointercancel={cancel}
  onlostpointercapture={cancel}
  onclick={event => { if (!event.detail) active = false; }}
></button>

<style>
  button {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: none;
    padding: 0;
    border-radius: 40%;
    background: none;
    font: inherit;
    transform: none;
    transition: none;
    touch-action: none;
    cursor: grab;
    -webkit-tap-highlight-color: transparent;
  }

  button[tabindex='0'] {
    pointer-events: auto;
  }

  button::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--hat-art);
    transform-origin: 64% 77%;
  }

  @media (prefers-reduced-motion: no-preference) {
    button.perched::before {
      animation: breathe 3.2s cubic-bezier(0.45, 0, 0.55, 1) infinite;
    }
  }

  @keyframes breathe {
    46% { transform: rotate(-2.4deg) scale(1.012, 1.045); }
    76% { transform: rotate(0.6deg) scale(0.996, 0.99); }
  }

  button::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    width: max(100%, 44px);
    height: max(100%, 44px);
  }

  button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 4px;
  }

  button:active {
    cursor: grabbing;
  }
</style>
