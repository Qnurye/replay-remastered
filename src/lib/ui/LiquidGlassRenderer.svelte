<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { connectLens, type LensSettings } from './liquid-lens-client';
  import { liquidGlass, type LiquidGlassVariant } from './liquid-glass';
  import { watchNativeGlass } from './glass-optics';
  import { CRYSTAL_MARGIN } from './glass-surface';
  import { connectSurface, createGlassWorker } from './glass-surface-client';

  interface Props {
    mode?: 'segmented' | 'handle' | 'surface';
    variant?: LiquidGlassVariant;
    rim?: Uint8Array;
    radius?: number;
    bezel?: number;
    reducedMotion?: boolean;
  }

  let { mode = 'surface', variant, rim, radius, bezel, reducedMotion = false }: Props = $props();
  let canvas = $state<HTMLCanvasElement>()!;
  let material = $state<HTMLSpanElement>()!;
  let allowed = $state(false);
  let live = $state(false);
  let surface: ReturnType<typeof connectSurface> | undefined;

  export function connect(
    settings: () => LensSettings,
    show: (active: boolean) => void,
    rasterize?: (dpr: number) => ImageBitmap | undefined,
  ) {
    return connectLens(canvas, createGlassWorker, settings, show, rasterize);
  }

  let lighting: Uint8Array | undefined;

  onMount(() => {
    if (mode !== 'surface') return;
    const glass = variant && liquidGlass(material.parentElement!, {
      variant,
      onRim: next => {
        lighting = next;
        surface?.light(next);
      },
    });
    const stop = watchNativeGlass((_, enabled) => {
      allowed = enabled && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
        && typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function';
    });
    return () => {
      stop();
      glass?.destroy();
    };
  });

  function renderSurface(node: HTMLCanvasElement) {
    surface = connectSurface(node, ready => live = ready, { radius, bezel, rim: untrack(() => rim) ?? lighting });
    return () => {
      surface?.destroy();
      surface = undefined;
      live = false;
    };
  }

  $effect(() => {
    if (rim) surface?.light(rim);
  });
</script>

{#if mode === 'surface'}
  <span class="glass-material" bind:this={material} class:is-live={live} aria-hidden="true" style:--margin="{CRYSTAL_MARGIN}px">
    {#if allowed && !reducedMotion}
      <canvas data-glass-renderer={mode} {@attach renderSurface}></canvas>
    {/if}
  </span>
{:else}
  <canvas bind:this={canvas} class="lens-canvas" data-glass-renderer={mode} aria-hidden="true"></canvas>
{/if}

<style>
  .glass-material {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .glass-material canvas {
    position: absolute;
    inset: calc(-1 * var(--margin));
    width: calc(100% + 2 * var(--margin));
    height: calc(100% + 2 * var(--margin));
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--glass-tone-fade);
  }

  .glass-material.is-live canvas {
    opacity: 1;
  }
</style>
