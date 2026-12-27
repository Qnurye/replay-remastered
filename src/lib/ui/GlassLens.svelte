<script lang="ts">
  import type { BackdropKind } from './glass-backdrop';
  import { glassDisplacement, watchNativeGlass, GLASS_SCALE, type GlassShape } from './glass-optics';
  import { LENS_CHROMA } from './lens-optics';
  import { surfaceRadius } from './glass-surface';
  import { useSurfaceEffects } from './surface-effects.svelte';

  interface Props {
    backdrop?: BackdropKind;
    tone?: 'auto' | 'light' | 'dark';
    veil?: number;
    prominent?: boolean;
    refraction?: (shape: GlassShape) => string | null;
  }

  let { backdrop = 'surface', tone = 'auto', veil, prominent = false, refraction }: Props = $props();

  const effects = useSurfaceEffects();
  const id = $props.id();
  const neutral = 1 - LENS_CHROMA;
  let host = $state<HTMLElement>();
  let native = $state(false);
  let enabled = $state(false);
  let rim = $state.raw<Uint8Array>();
  const refractive = $derived(!!refraction);
  const project = $derived(refractive && enabled && !native);
  let bounds = $state.raw<GlassShape | null>(null);

  const shape = $derived(native || project ? bounds : null);
  const map = $derived(shape && native ? refraction?.(shape) : null);
  const displacement = $derived(shape && native ? glassDisplacement(shape) : null);

  $effect(() => watchNativeGlass((value, allowed) => {
    native = value;
    enabled = allowed;
  }, refractive));

  $effect(() => {
    if ((!native && !project) || !host) return;
    const sizes = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      if (!width || !height) {
        bounds = null;
        return;
      }
      const radius = surfaceRadius(getComputedStyle(entry.target).borderTopLeftRadius, width, height);
      if (bounds?.width !== width || bounds.height !== height || bounds.radius !== radius) {
        bounds = { width, height, radius };
      }
    });
    sizes.observe(host);
    return () => sizes.disconnect();
  });

  $effect(() => {
    const owner = host?.parentElement;
    if (!owner) return;
    const light = (value: Uint8Array) => rim = value;
    if (tone === 'auto') return effects.light?.(owner, backdrop, light);
    owner.dataset.glassTone = tone;
    const stop = effects.light?.(owner, 'surface', light);
    return () => {
      stop?.();
      delete owner.dataset.glassTone;
    };
  });
</script>

<span
  bind:this={host}
  class="glass"
  class:prominent
  class:refractive
  data-glass-lens
  data-optics={native ? 'backdrop' : project ? 'projection' : undefined}
  style:--lens={native ? `url(#${id})` : undefined}
  style:--glass-body-opacity={veil === undefined ? undefined : veil / 100}
  aria-hidden="true"
>
  {#if shape && map && displacement}
    <svg class="optics" width="0" height="0">
      <defs>
        <filter {id} x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
          <feImage href={map} x="0" y="0" width={shape.width} height={shape.height} preserveAspectRatio="none" result="field" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.35" edgeMode="duplicate" result="soft" />
          <feDisplacementMap in="soft" in2="field" xChannelSelector="R" yChannelSelector="G" scale={displacement.red} />
          <feColorMatrix values="{LENS_CHROMA} 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
          <feDisplacementMap in="soft" in2="field" xChannelSelector="R" yChannelSelector="G" scale={displacement.green} />
          <feColorMatrix values="{neutral} 0 0 0 0  0 1 0 0 0  0 0 {neutral} 0 0  0 0 0 1 0" result="green" />
          <feDisplacementMap in="soft" in2="field" xChannelSelector="R" yChannelSelector="G" scale={displacement.blue} />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 {LENS_CHROMA} 0 0  0 0 0 1 0" result="blue" />
          <feComposite in="red" in2="green" operator="arithmetic" k2="1" k3="1" result="rg" />
          <feComposite in="rg" in2="blue" operator="arithmetic" k2="1" k3="1" result="refracted" />
          <feColorMatrix in="field" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="depth" />
          <feGaussianBlur in="refracted" stdDeviation="2.2" edgeMode="duplicate" />
          <feComposite in2="depth" operator="in" />
          <feComposite in2="refracted" operator="over" />
        </filter>
      </defs>
    </svg>
  {/if}
  <span class="lens" class:ready={!!map}>
    {#if project && shape}
      <canvas data-refraction width={shape.width * GLASS_SCALE} height={shape.height * GLASS_SCALE}></canvas>
    {/if}
  </span>
  {#if enabled && effects.Renderer}
    <effects.Renderer {rim} bezel={12} />
  {/if}
</span>

<style>
  .glass {
    --face: var(--glass-face, var(--lg-base));
    --glass-body-opacity: 0.42;
    position: absolute;
    inset: 0;
    z-index: -1;
    display: block;
    border-radius: inherit;
    pointer-events: none;
  }

  :global([data-glass-tone]) > .glass {
    --face: var(--lg-base);
  }

  :global([data-glass-mixed]) .glass {
    --glass-body-opacity: 0.54;
  }

  .optics,
  .lens,
  .lens::after {
    position: absolute;
    inset: 0;
  }

  .lens {
    border-radius: inherit;
    overflow: hidden;
    -webkit-backdrop-filter: blur(2.6px);
    backdrop-filter: blur(2.6px);
  }

  .lens::after {
    content: '';
    border-radius: inherit;
    color: color-mix(in srgb, var(--face) calc(100% * var(--glass-body-opacity)), transparent);
    transition: color var(--glass-tone-fade), opacity var(--glass-tone-fade);
    background-color: currentColor;
    box-shadow: var(--glass-soft-edge);
  }

  .refractive {
    --glass-body-opacity: 0.10;
  }

  .refractive::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    opacity: var(--glass-shadow-opacity, 0);
    box-shadow:
      0 1px 3px rgb(22 25 30 / 9%),
      0 4px 11px -3px rgb(22 25 30 / 10%),
      inset 0 0 3px -0.5px rgb(0 0 0 / 9%),
      inset 0 -1px 3px -1px rgb(0 0 0 / 6%);
    transition: opacity var(--glass-tone-fade);
  }

  :global([data-glass-mixed]) .glass.refractive {
    --glass-body-opacity: 0.36;
  }

  .refractive .lens {
    -webkit-backdrop-filter: blur(2.6px) saturate(135%);
    backdrop-filter: blur(2.6px) saturate(135%);
  }

  .refractive .lens::after {
    background-image: linear-gradient(180deg, rgb(255 255 255 / 7%), transparent 55%, rgb(255 255 255 / 4%));
  }

  .glass:has(> :global(.glass-material.is-live)) .lens::after {
    opacity: 0;
  }

  canvas {
    width: 100%;
    height: 100%;
    display: block;
    opacity: 0;
    transition: opacity 160ms ease;
  }

  canvas:global([data-painted]) {
    opacity: 1;
  }

  .prominent {
    --glass-body-opacity: 0.86;
  }

  .prominent .lens::after {
    background:
      linear-gradient(180deg, rgb(255 255 255 / 18%), transparent 34% 70%, rgb(0 0 0 / 5%)),
      linear-gradient(currentColor, currentColor);
  }

  .glass:global([data-optics='backdrop']) .ready {
    -webkit-backdrop-filter: var(--lens);
    backdrop-filter: var(--lens);
  }

  :global([data-optics='scene']) .glass .lens {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    background: transparent;
  }

  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
    .glass .lens {
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
      background: var(--lg-base);
      border: 1px solid currentColor;
    }

    .lens::after,
    .refractive::after {
      display: none;
    }
  }
</style>
