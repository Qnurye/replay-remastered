<script lang="ts">
  import { onMount } from 'svelte';
  import { connectLens } from './liquid-lens.worker';

  interface Props {
    leftColor: string;
    rightColor: string;
    dragging?: boolean;
    velocity?: number;
    seamPercent?: number;
  }

  let { leftColor, rightColor, dragging = false, velocity = 0, seamPercent = 50 }: Props = $props();

  let canvas: HTMLCanvasElement;
  let active = $state(false);
  let lens = $state.raw<ReturnType<typeof connectLens>>();

  onMount(() => {
    lens = connectLens(canvas,
      () => new Worker(new URL('./liquid-lens.worker.ts', import.meta.url), { type: 'module' }),
      () => ({ mode: 'handle', leftColor, rightColor, dragging, velocity, seamPercent }),
      (ready) => active = ready,
    );
    return lens.destroy;
  });

  $effect(() => lens?.update());
</script>

<span
  class="lens-handle"
  class:lg-surface={!active}
  class:lg-pill={!active}
  class:active
  class:is-dragging={dragging}
  aria-hidden="true"
>
  <canvas bind:this={canvas} class="lens-canvas" aria-hidden="true"></canvas>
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

  .lens-handle .lens-canvas {
    position: absolute;
    inset: -5px;
    width: 44px;
    height: 58px;
    opacity: 0;
    pointer-events: none;
  }

  .active .lens-canvas {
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
