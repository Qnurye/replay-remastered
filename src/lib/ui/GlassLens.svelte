<script lang="ts">
  import type { BackdropKind } from './glass-backdrop';
  import { glassDisplacement, glassSource, watchNativeGlass, GLASS_SCALE, type GlassShape } from './glass-optics';
  import { LENS_CHROMA } from './lens-optics';
  import { surfaceRadius } from './glass-surface';
  import LiquidGlassRenderer from './LiquidGlassRenderer.svelte';
  import { glassLighting } from './liquid-glass';

  interface Props {
    backdrop?: BackdropKind;
    tone?: 'auto' | 'light' | 'dark';
    veil?: number;
    prominent?: boolean;
    refractive?: boolean;
  }

  let { backdrop = 'surface', tone = 'auto', veil, prominent = false, refractive = false }: Props = $props();

  const id = $props.id();
  const neutral = 1 - LENS_CHROMA;
  let host = $state<HTMLElement>();
  let native = $state(false);
  let enabled = $state(false);
  let rim = $state.raw<Uint8Array>();
  const project = $derived(refractive && enabled && !native);
  let bounds = $state.raw<GlassShape | null>(null);

  const shape = $derived(native || project ? bounds : null);
  const map = $derived(shape && native ? glassSource(shape) : null);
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
    if (tone === 'auto') return glassLighting(owner, backdrop, light);
    owner.dataset.glassTone = tone;
    const stop = glassLighting(owner, 'surface', light);
    return () => {
      stop();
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
  style:--veil={veil === undefined ? undefined : `${veil}%`}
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
  {#if enabled}
    <LiquidGlassRenderer {rim} bezel={12} />
  {/if}
</span>

<style>
  .glass {
    --veil: var(--glass-clear-opacity);
    --glass-body-opacity: 0.42;
    position: absolute;
    inset: 0;
    z-index: -1;
    display: block;
    border-radius: inherit;
    box-shadow:
      0 0 0 0.5px rgb(0 0 0 / 14%),
      0 2px 4px rgb(0 0 0 / 5%),
      0 6px 16px -5px rgb(0 0 0 / 18%);
    pointer-events: none;
  }

  :global([data-glass-mixed]) .glass {
    --veil: 46%;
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
    background-color: color-mix(in srgb, var(--lg-base) 14%, transparent);
    transition: background-color var(--glass-tone-fade);
  }

  .lens::after {
    content: '';
    border-radius: inherit;
    color: color-mix(in srgb, var(--lg-base) var(--veil), transparent);
    transition: color var(--glass-tone-fade), opacity var(--glass-tone-fade);
    background: linear-gradient(180deg, rgb(255 255 255 / 7%), transparent 55%, rgb(255 255 255 / 4%)) currentColor;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 46%),
      inset 0 -0.8px 0 rgb(255 255 255 / 32%),
      inset 0 0 0 0.5px rgb(255 255 255 / 13%),
      inset 0 -4px 8px -5px rgb(0 0 0 / 15%);
  }

  .refractive {
    --veil: 22%;
    --glass-body-opacity: 0.22;
    box-shadow:
      0 0 0 0.5px rgb(0 0 0 / 13%),
      0 3px 8px -2px rgb(0 0 0 / 13%),
      0 9px 22px -7px rgb(0 0 0 / 16%);
  }

  :global([data-glass-mixed]) .glass.refractive {
    --veil: 36%;
    --glass-body-opacity: 0.36;
  }

  .refractive .lens {
    -webkit-backdrop-filter: blur(2.6px) saturate(135%);
    backdrop-filter: blur(2.6px) saturate(135%);
  }

  .refractive .lens::after {
    box-shadow:
      inset 0 0 0 0.65px rgb(255 255 255 / 34%),
      inset 0 1.5px 1px -1px rgb(255 255 255 / 76%),
      inset 0 -2px 2px -1.5px rgb(255 255 255 / 52%);
  }

  .glass:has(> :global(.glass-material.is-live)) {
    box-shadow: none;
  }

  .glass:has(> :global(.glass-material.is-live)) .lens {
    background-color: transparent;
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
    --veil: 86%;
    --glass-body-opacity: 0.86;
  }

  .prominent .lens::after {
    background:
      linear-gradient(180deg, rgb(255 255 255 / 18%), transparent 34% 70%, rgb(0 0 0 / 5%)),
      linear-gradient(currentColor, currentColor);
  }

  :global([data-optics]) .ready {
    background: transparent;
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

    .lens::after {
      display: none;
    }
  }
</style>
