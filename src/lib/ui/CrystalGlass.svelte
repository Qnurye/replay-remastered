<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import {
    CRYSTAL_MARGIN,
    CRYSTAL_OPTICS_DEFAULTS,
    normalizeCrystalConfig,
    shouldUseCrystalGlass,
    type CrystalGlassConfig,
    type CrystalWorkerMessage,
  } from './crystal-glass.worker';

  interface Props {
    rim?: Uint8Array;
    radius?: number;
    bezel?: number;
    edgeScale?: number;
    edgeFalloff?: number;
    chromaticAberration?: number;
    fringeReach?: number;
    reducedMotion?: boolean;
  }

  let {
    rim,
    radius = 22,
    bezel = CRYSTAL_OPTICS_DEFAULTS.bezel,
    edgeScale = CRYSTAL_OPTICS_DEFAULTS.edgeScale,
    edgeFalloff = CRYSTAL_OPTICS_DEFAULTS.edgeFalloff,
    chromaticAberration = CRYSTAL_OPTICS_DEFAULTS.chromaticAberration,
    fringeReach = CRYSTAL_OPTICS_DEFAULTS.fringeReach,
    reducedMotion = false,
  }: Props = $props();

  let shellEl = $state<HTMLSpanElement>();
  let canvasEl = $state<HTMLCanvasElement>();
  let live = $state(false);
  let supported = $state(true);
  let hostWidth = $state(0);
  let hostHeight = $state(0);
  let hostDark = $state(true);
  let hostBg = $state('');
  let hostDpr = $state(1);

  let worker: Worker | undefined;
  let initialized = false;

  function queryEnvironment() {
    if (typeof window === 'undefined') return false;
    return shouldUseCrystalGlass({
      hasWindow: true,
      hasOffscreenCanvas: typeof OffscreenCanvas !== 'undefined',
      hasWorker: typeof Worker !== 'undefined',
      canTransfer: typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function',
      reducedMotion: reducedMotion || prefersReducedMotion(),
      reducedTransparency: window.matchMedia('(prefers-reduced-transparency: reduce)').matches,
      highContrast: window.matchMedia('(prefers-contrast: more)').matches,
    });
  }

  function lightingHost() {
    const parent = shellEl?.parentElement;
    return parent?.hasAttribute('data-glass-lens') ? parent.parentElement : parent;
  }

  function readHostContext() {
    if (!shellEl || typeof window === 'undefined') return;
    hostWidth = shellEl.clientWidth;
    hostHeight = shellEl.clientHeight;
    hostDpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const surface = shellEl.closest<HTMLElement>('[data-surface]');
    hostDark = (lightingHost()?.dataset.glassTone ?? surface?.dataset.surface) !== 'light';
    const computed = getComputedStyle(shellEl);
    hostBg = computed.getPropertyValue('--bg').trim();
  }

  function currentConfig(): CrystalGlassConfig {
    return normalizeCrystalConfig({
      width: hostWidth,
      height: hostHeight,
      dpr: hostDpr,
      radius,
      bezel,
      edgeScale,
      edgeFalloff,
      chromaticAberration,
      fringeReach,
      isDark: hostDark,
      bgColor: hostBg || undefined,
      reducedChroma: false,
    });
  }

  function teardownWorker() {
    if (worker) {
      try {
        worker.postMessage({ type: 'dispose' } satisfies CrystalWorkerMessage);
      } catch {}
      worker.terminate();
      worker = undefined;
    }
    initialized = false;
    live = false;
  }

  function mountWorker() {
    if (initialized || !canvasEl || !supported || hostWidth < 2 || hostHeight < 2) return;
    try {
      const offscreen = canvasEl.transferControlToOffscreen();
      const nextWorker = new Worker(new URL('./crystal-glass.worker.ts', import.meta.url), { type: 'module' });
      nextWorker.onmessage = ({ data }: MessageEvent<string>) => {
        if (worker !== nextWorker) return;
        if (data === 'ready') live = true;
        else if (data === 'failed') {
          supported = false;
          teardownWorker();
        }
      };
      nextWorker.onerror = () => {
        if (worker !== nextWorker) return;
        supported = false;
        teardownWorker();
      };
      worker = nextWorker;
      initialized = true;
      nextWorker.postMessage({ type: 'init', canvas: offscreen, config: currentConfig() } satisfies CrystalWorkerMessage, [offscreen]);
    } catch {
      supported = false;
      teardownWorker();
    }
  }

  onMount(() => {
    supported = queryEnvironment();
    readHostContext();

    const queries = [
      window.matchMedia('(prefers-reduced-motion: reduce)'),
      window.matchMedia('(prefers-reduced-transparency: reduce)'),
      window.matchMedia('(prefers-contrast: more)'),
    ];
    const onMediaChange = () => {
      const allowed = queryEnvironment();
      supported = allowed;
      if (!allowed) teardownWorker();
    };
    for (const query of queries) query.addEventListener('change', onMediaChange);

    const resizeObserver = typeof ResizeObserver !== 'undefined' && shellEl
      ? new ResizeObserver(() => readHostContext())
      : undefined;
    if (resizeObserver && shellEl) resizeObserver.observe(shellEl);

    const surfaceHost = shellEl?.closest<HTMLElement>('[data-surface]');
    const mutationObserver = typeof MutationObserver !== 'undefined' && surfaceHost
      ? new MutationObserver(() => readHostContext())
      : undefined;
    if (mutationObserver && surfaceHost) {
      mutationObserver.observe(surfaceHost, { attributes: true, attributeFilter: ['data-surface', 'style', 'class'] });
      const host = lightingHost();
      if (host) {
        mutationObserver.observe(host, { attributes: true, attributeFilter: ['data-glass-tone'] });
      }
    }

    const onResize = () => readHostContext();
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      for (const query of queries) query.removeEventListener('change', onMediaChange);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      teardownWorker();
    };
  });

  $effect(() => {
    const allowed = queryEnvironment();
    supported = allowed;
    if (!allowed) teardownWorker();
  });

  $effect(() => {
    if (!supported || !canvasEl || hostWidth < 2 || hostHeight < 2) return;
    if (!initialized) {
      mountWorker();
      return;
    }
    worker?.postMessage({ type: 'config', config: currentConfig() } satisfies CrystalWorkerMessage);
  });

  $effect(() => {
    if (live && rim) worker?.postMessage({ type: 'light', rim } satisfies CrystalWorkerMessage);
  });
</script>

<span class="cg-shell" class:is-live={live} style:--cg-margin="{CRYSTAL_MARGIN}px" aria-hidden="true" bind:this={shellEl}>
  {#if supported}
    <canvas class="cg-canvas" bind:this={canvasEl}></canvas>
  {/if}
</span>

<style>
  .cg-shell {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .cg-canvas {
    position: absolute;
    inset: calc(var(--cg-margin) * -1);
    width: calc(100% + var(--cg-margin) * 2);
    height: calc(100% + var(--cg-margin) * 2);
    background: transparent;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--glass-tone-fade);
  }

  .cg-shell.is-live .cg-canvas {
    opacity: 1;
  }
</style>
