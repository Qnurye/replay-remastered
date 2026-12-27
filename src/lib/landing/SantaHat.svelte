<script lang="ts">
  import { onDestroy } from 'svelte';
  import { i18n } from '../i18n/store.svelte';
  import type { Locale } from '../i18n';
  import { hatFlight, hatTransform, restingHat, treePose, type HatPose } from './hat-motion';

  const labels = {
    zh: '把圣诞帽放回树上',
    'zh-TW': '把聖誕帽放回樹上',
    en: 'Return the Santa hat to the tree',
    ja: 'サンタ帽をツリーに戻す',
    ko: '산타 모자를 트리에 돌려놓기',
    fr: 'Remettre le bonnet sur le sapin',
    es: 'Devolver el gorro al árbol',
  } satisfies Record<Locale, string>;

  let { branch, active = $bindable(), reducedMotion }: {
    branch: HTMLSpanElement;
    active: boolean;
    reducedMotion: boolean;
  } = $props();

  let hat: HTMLButtonElement;
  let flight: Animation | undefined;
  let drag: { id: number; pose: HatPose; x: number; y: number } | undefined;

  function pose(): HatPose {
    const transform = getComputedStyle(hat).transform;
    if (transform === 'none') return restingHat;
    const matrix = new DOMMatrixReadOnly(transform);
    return {
      x: matrix.e,
      y: matrix.f,
      angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI,
      scale: Math.hypot(matrix.a, matrix.b),
    };
  }

  function stop() {
    flight?.cancel();
    flight = undefined;
    const id = drag?.id;
    drag = undefined;
    if (id !== undefined && hat.hasPointerCapture(id)) hat.releasePointerCapture(id);
    hat.style.removeProperty('transform');
  }

  function settle(on: boolean) {
    stop();
    hat.hidden = !on;
    branch.style.visibility = on ? 'hidden' : '';
  }

  function travel(on: boolean, reduced: boolean) {
    if (!on && document.activeElement === hat) branch.parentElement?.focus({ preventScroll: true });
    if (reduced) return settle(on);
    if (!flight && !drag && hat.hidden === !on) return;

    const home = hat.parentElement!.getBoundingClientRect();
    const tree = treePose(home, branch.getBoundingClientRect());
    const start = hat.hidden ? tree : pose();
    const { poses, duration } = hatFlight(start, on ? restingHat : tree, on);
    settle(true);
    const motion = hat.animate({ transform: poses.map(hatTransform) }, { duration, fill: 'both' });
    flight = motion;
    motion.onfinish = () => {
      if (flight === motion) settle(on);
    };
  }

  $effect(() => travel(active, reducedMotion));

  onDestroy(() => {
    flight?.cancel();
    branch.style.removeProperty('visibility');
  });

  function grab(event: PointerEvent) {
    if (!active || !event.isPrimary || event.button !== 0 || drag) return;
    const start = pose();
    stop();
    hat.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, pose: start, x: event.clientX, y: event.clientY };
    hat.style.transform = hatTransform(start);
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    hat.style.transform = hatTransform({
      ...drag.pose,
      x: drag.pose.x + event.clientX - drag.x,
      y: drag.pose.y + event.clientY - drag.y,
    });
  }

  function release(event: PointerEvent) {
    if (event.pointerId !== drag?.id) return;
    drag = undefined;
    active = false;
  }

  function cancel(event?: PointerEvent) {
    if (drag && (!event || drag.id === event.pointerId)) settle(active);
  }
</script>

<svelte:window onblur={() => cancel()} onkeydown={event => { if (event.key === 'Escape') cancel(); }} />

<button
  hidden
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
    background: var(--hat-art);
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
