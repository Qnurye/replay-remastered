<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import type { Locale } from '../i18n';
  import { observeReducedMotion, prefersReducedMotion } from '../motion/reduced-motion';
  import { hatFlight, hatTransform, restingHat, type HatPose } from './hat-motion';

  const labels = {
    zh: '抛起圣诞帽',
    'zh-TW': '拋起聖誕帽',
    en: 'Toss the Santa hat',
    ja: 'サンタ帽を投げる',
    ko: '산타 모자 던지기',
    fr: 'Lancer le bonnet de Noël',
    es: 'Lanzar el gorro de Navidad',
  } satisfies Record<Locale, string>;

  let hat: HTMLButtonElement;
  let dust: HTMLSpanElement;
  let reduced = prefersReducedMotion();
  let flight: Animation | undefined;
  let drag: {
    id: number;
    pose: HatPose;
    x: number;
    y: number;
    time: number;
    vx: number;
    vy: number;
    moved: boolean;
  } | undefined;

  function stop() {
    const id = drag?.id;
    drag = undefined;
    if (id !== undefined && hat.hasPointerCapture(id)) hat.releasePointerCapture(id);
    flight?.cancel();
    flight = undefined;
    for (const spark of dust.getAnimations({ subtree: true })) spark.cancel();
    hat.style.removeProperty('transform');
  }

  $effect(() => {
    const unwatch = observeReducedMotion(value => {
      reduced = value;
      if (value) stop();
    });
    return () => {
      unwatch();
      stop();
    };
  });

  function burst(x: number, y: number, size: number, delay: number) {
    Array.from(dust.children).forEach((spark, i) => {
      const angle = (i / (dust.childElementCount - 1) * 1.4 - 0.7) * Math.PI;
      const reach = size * (0.65 + (i * 7 % 5) * 0.14);
      const dx = Math.sin(angle) * reach;
      const dy = -Math.cos(angle) * reach;
      const path = (t: number) => `translate(${x + dx * t}px, ${y + dy * t + size * t * t * 0.34}px) rotate(${t * 105}deg)`;
      spark.animate([
        { transform: path(0.22) + ' scale(0.4)', opacity: 0 },
        { transform: path(0.68), opacity: 1, offset: 0.24 },
        { transform: path(1) + ' scale(0.25)', opacity: 0 },
      ], { delay: delay + i % 3 * 22, duration: 380 + (i % 4) * 44, easing: 'ease-out' });
    });
  }

  function toss(start = restingHat, flick: { x: number; y: number } | null = null) {
    stop();
    if (reduced) {
      flight = hat.animate([{ opacity: 0.55 }, { opacity: 1 }], 180);
      return;
    }
    const home = hat.parentElement!.getBoundingClientRect();
    const motion = hatFlight(home, innerWidth, start, flick);
    flight = hat.animate(motion.frames, motion.duration);
    if (motion.fly) burst(start.x, start.y, home.width, 55);
    burst(home.width * 0.12, home.height * 0.15, home.width * 0.94, motion.landing);
  }

  function grab(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    const transform = getComputedStyle(hat).transform;
    const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
    const pose = { x: matrix.e, y: matrix.f, angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI };
    stop();
    hat.setPointerCapture(event.pointerId);
    drag = {
      id: event.pointerId, pose, x: event.clientX, y: event.clientY,
      time: event.timeStamp, vx: 0, vy: 0, moved: false,
    };
    hat.style.transform = hatTransform(pose);
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    const dt = Math.max(8, event.timeStamp - drag.time);
    drag.vx = 0.3 * drag.vx + 0.7 * dx / dt;
    drag.vy = 0.3 * drag.vy + 0.7 * dy / dt;
    drag.moved = true;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.time = event.timeStamp;
    drag.pose.x += dx;
    drag.pose.y += dy;
    const tilt = Math.max(-24, Math.min(24, -drag.vx * 12));
    drag.pose.angle = reduced ? 0 : drag.pose.angle + (tilt - drag.pose.angle) * 0.35;
    hat.style.transform = hatTransform(drag.pose, reduced ? 1 : 1.07);
  }

  function release(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const paused = event.timeStamp - drag.time > 90;
    const speed = { x: paused ? 0 : drag.vx, y: paused ? 0 : drag.vy };
    toss(drag.pose, drag.moved ? speed : null);
  }

  function cancel(event: PointerEvent) {
    if (drag?.id === event.pointerId) stop();
  }
</script>

<svelte:window onblur={stop} onkeydown={event => { if (event.key === 'Escape') stop(); }} />

<button
  bind:this={hat}
  type="button"
  data-action="hat-toss"
  aria-label={labels[i18n.locale]}
  onpointerdown={grab}
  onpointermove={move}
  onpointerup={release}
  onpointercancel={cancel}
  onlostpointercapture={cancel}
  onclick={event => { if (!event.detail) toss(); }}
></button>
<span class="dust" aria-hidden="true" bind:this={dust}>
  {#each Array(9) as _}<i></i>{/each}
</span>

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
    pointer-events: auto;
    touch-action: none;
    cursor: grab;
    -webkit-tap-highlight-color: transparent;
  }

  button::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--hat-art);
    transform-origin: 63% 77%;
    filter: drop-shadow(0 0.04em 0.035em rgb(25 5 0 / 36%));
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
    outline: 2px solid #ffdf89;
    outline-offset: 4px;
  }

  button:active {
    cursor: grabbing;
  }

  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    button:hover:not(:active)::before {
      animation: hello 420ms ease-out;
    }
  }

  @keyframes hello {
    30% { rotate: -10deg; translate: 0 -6%; }
    65% { rotate: 5deg; }
  }

  .dust {
    position: absolute;
    top: 50%;
    left: 50%;
    pointer-events: none;
    filter: drop-shadow(0 0 4px #ffbe52a8);
  }

  i {
    position: absolute;
    width: clamp(3px, 0.07em, 6px);
    aspect-ratio: 1;
    border-radius: 50%;
    background: #fff9e9;
    opacity: 0;
  }

  i:nth-child(odd) {
    width: clamp(9px, 0.22em, 18px);
    background: #ffe69c;
    clip-path: polygon(50% 0, 62% 37%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 37%);
  }
</style>
