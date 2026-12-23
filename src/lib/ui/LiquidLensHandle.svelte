<script lang="ts">
  import { onMount } from 'svelte';
  import { lightingStyle, lumaOfColor, seamLighting } from './glass-lighting';
  import LiquidGlassRenderer from './LiquidGlassRenderer.svelte';

  interface Props {
    leftColor: string;
    rightColor: string;
    dragging?: boolean;
    seamPercent?: number;
  }

  let { leftColor, rightColor, dragging = false, seamPercent = 50 }: Props = $props();

  let renderer: ReturnType<typeof LiquidGlassRenderer>;
  let handle: HTMLSpanElement;
  let active = $state(false);
  let lens = $state.raw<ReturnType<typeof renderer.connect>>();

  let pressed = $state(false);
  let live = { seamPercent: 50, velocity: 0 };

  export function track(percent: number, velocity: number) {
    live = { seamPercent: percent, velocity };
    lens?.update();
  }

  const lighting = $derived(
    seamLighting(lumaOfColor(leftColor, 0) ?? 0.5, lumaOfColor(rightColor, 0) ?? 0.5, seamPercent),
  );

  onMount(() => {
    const slider = handle.closest<HTMLElement>('[role="slider"]');
    lens = renderer.connect(
      handle,
      () => ({ mode: 'handle', leftColor, rightColor, dragging: dragging || pressed, ...live }),
      (ready) => active = ready,
    );
    function press(event: PointerEvent) {
      if (event.target instanceof Element && event.target.hasAttribute('data-page-swipe')) return;
      if (event.isPrimary && event.button === 0) pressed = true;
    }
    function release(event: PointerEvent | FocusEvent) {
      if ('isPrimary' in event && !event.isPrimary) return;
      pressed = false;
    }
    slider?.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', release);
    return () => {
      slider?.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('blur', release);
      lens?.destroy();
    };
  });

  $effect(() => lens?.update());
</script>

<span
  bind:this={handle}
  class="lens-handle"
  class:lg-surface={!active}
  class:lg-pill={!active}
  class:active
  class:is-dragging={dragging}
  style={active ? undefined : lightingStyle(lighting.corners)}
  aria-hidden="true"
>
  <LiquidGlassRenderer mode="handle" bind:this={renderer} />
  <svg viewBox="0 0 24 24" width="18" height="18">
    <path
      d="M9.5 7.5L5 12l4.5 4.5M14.5 7.5L19 12l-4.5 4.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</span>

<style>
  .lens-handle {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    width: 34px;
    height: 48px;
    border-radius: 999px;
    color: #fff;
    background: rgba(255, 255, 255, 0.04);
    -webkit-backdrop-filter: blur(2px) saturate(165%) brightness(1.08);
    backdrop-filter: blur(2px) saturate(165%) brightness(1.08);
    transform: translate3d(-50%, -50%, 0);
    transition: transform 180ms var(--ease-tactile);
    pointer-events: none;
  }

  .lens-handle :global(.lens-canvas) {
    position: absolute;
    inset: -14px;
    width: 62px;
    height: 76px;
    opacity: 0;
    pointer-events: none;
  }

  .lens-handle.active {
    background: transparent;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .active :global(.lens-canvas) {
    opacity: 1;
  }

  .lens-handle svg {
    position: relative;
    z-index: 2;
    pointer-events: none;
    filter: drop-shadow(0 1px 2px #0009);
  }

  .lens-handle.is-dragging:not(.active) {
    transform: translate3d(-50%, -50%, 0) scale(1.1);
  }

  @media (prefers-reduced-motion: reduce) {
    .lens-handle.is-dragging:not(.active) {
      transform: translate3d(-50%, -50%, 0);
    }
  }
</style>
