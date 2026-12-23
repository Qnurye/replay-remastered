<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { connectLens, type LensSettings } from './liquid-lens-client';
  import { liquidGlass, type LiquidGlassVariant } from './liquid-glass';
  import { watchNativeGlass } from './glass-optics';
  import { lensCanvas, reportLensPool } from './lens-pool';
  import { CRYSTAL_MARGIN } from './glass-surface';
  import { connectSurface, createGlassWorker, onGlassPaint } from './glass-surface-client';

  interface Props {
    mode?: 'segmented' | 'handle' | 'surface';
    variant?: LiquidGlassVariant;
    rim?: Uint8Array;
    bezel?: number;
    reducedMotion?: boolean;
    stretch?: boolean;
  }

  let { mode = 'surface', variant, rim, bezel, reducedMotion = false, stretch = false }: Props = $props();
  const pool = reportLensPool();
  let material = $state<HTMLSpanElement>()!;
  let allowed = $state(false);
  let live = $state(false);
  let surface: ReturnType<typeof connectSurface> | undefined;
  let lighting: Uint8Array | undefined;

  export function connect(
    owner: HTMLElement,
    settings: () => LensSettings,
    show: (active: boolean) => void,
    rasterize?: (dpr: number) => ImageBitmap | undefined,
  ) {
    if (mode === 'surface') throw new Error('Expected an interactive lens');
    const kind = mode;
    const cached = pool?.take(kind);
    const canvas = cached?.canvas ?? lensCanvas();
    canvas.dataset.glassRenderer = mode;
    owner.prepend(canvas);
    const connection = connectLens(canvas, createGlassWorker, settings, onGlassPaint(canvas, show), rasterize, pool && {
      worker: cached?.worker,
      release: worker => pool.park(kind, { canvas, worker }),
    });
    return {
      ...connection,
      destroy() {
        connection.destroy();
        canvas.remove();
      },
    };
  }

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
    const reveal = onGlassPaint(node, ready => live = ready);
    surface = connectSurface(node, reveal, { bezel, rim: untrack(() => rim) ?? lighting });
    return () => {
      surface?.destroy();
      surface = undefined;
      reveal(false);
    };
  }

  $effect(() => {
    if (rim) surface?.light(rim);
  });
</script>

{#if mode === 'surface'}
  <span class="glass-material" bind:this={material} class:is-live={live} aria-hidden="true" style:--margin="{CRYSTAL_MARGIN}px">
    {#if allowed && !reducedMotion}
      {#key stretch}
        <canvas data-glass-renderer={mode} data-glass-slice={stretch ? 'top' : undefined} {@attach renderSurface}></canvas>
        {#if stretch}
          <canvas data-glass-slice="middle"></canvas>
          <canvas data-glass-slice="bottom"></canvas>
        {/if}
      {/key}
    {/if}
  </span>
{/if}

<style>
  .glass-material {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .glass-material canvas {
    margin-inline: calc(-1 * var(--margin));
    width: calc(100% + 2 * var(--margin));
    min-height: 0;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--glass-tone-fade);
  }

  .glass-material canvas:first-child {
    margin-top: calc(-1 * var(--margin));
  }

  .glass-material canvas:last-child {
    margin-bottom: calc(-1 * var(--margin));
  }

  .glass-material canvas:only-child,
  .glass-material [data-glass-slice='middle'] {
    flex: 1 0 0;
  }

  .glass-material.is-live canvas {
    opacity: 1;
  }
</style>
