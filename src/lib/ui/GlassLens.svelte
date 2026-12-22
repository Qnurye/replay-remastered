<script lang="ts">
  import type { BackdropKind } from './glass-backdrop';
  import { GLASS_SCALE, glassDisplacement, glassSource, watchNativeGlass, type GlassShape } from './glass-optics';
  import { LENS_CHROMA } from './lens-optics';
  import { glassLighting } from './liquid-glass';

  interface Props {
    backdrop?: BackdropKind;
    radius?: number;
    tone?: 'auto' | 'light' | 'dark';
    veil?: number;
    prominent?: boolean;
  }

  let { backdrop = 'surface', radius = 999, tone = 'auto', veil, prominent = false }: Props = $props();

  const id = $props.id();
  const neutral = 1 - LENS_CHROMA;
  let width = $state(0);
  let height = $state(0);
  let host = $state<HTMLElement>();
  let native = $state(false);

  const shape = $derived<GlassShape | null>(width && height ? { width: Math.round(width), height: Math.round(height), radius } : null);
  const map = $derived(shape ? glassSource(shape) : null);
  const displacement = $derived(shape ? glassDisplacement(shape) : null);

  $effect(() => watchNativeGlass((value) => (native = value)));

  $effect(() => {
    const owner = host?.parentElement;
    if (!owner) return;
    if (tone === 'auto') return glassLighting(owner, backdrop);
    owner.dataset.glassTone = tone;
    return () => delete owner.dataset.glassTone;
  });
</script>

<span
  bind:this={host}
  bind:clientWidth={width}
  bind:clientHeight={height}
  class="glass"
  class:prominent
  data-glass-lens
  data-optics={native ? 'backdrop' : undefined}
  style:--lens="url(#{id})"
  style:--veil={veil === undefined ? undefined : `${veil}%`}
  aria-hidden="true"
>
  {#if shape && map && displacement}
    <svg class="optics" width="0" height="0">
      <defs>
        <filter {id} x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
          <feImage href={map} x="0" y="0" width={shape.width} height={shape.height} preserveAspectRatio="none" result="field" />
          <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale={displacement.red} />
          <feColorMatrix values="{LENS_CHROMA} 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
          <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale={displacement.green} />
          <feColorMatrix values="{neutral} 0 0 0 0  0 1 0 0 0  0 0 {neutral} 0 0  0 0 0 1 0" result="green" />
          <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale={displacement.blue} />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 {LENS_CHROMA} 0 0  0 0 0 1 0" result="blue" />
          <feComposite in="red" in2="green" operator="arithmetic" k2="1" k3="1" result="rg" />
          <feComposite in="rg" in2="blue" operator="arithmetic" k2="1" k3="1" result="rim" />
          <feColorMatrix in="field" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 .96 0 0" result="center" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="4" edgeMode="duplicate" />
          <feComposite in2="center" operator="in" />
          <feComposite in2="rim" operator="over" />
        </filter>
      </defs>
    </svg>
  {/if}
  <span class="lens" class:ready={map !== null}>
    {#if shape}
      <canvas width={shape.width * GLASS_SCALE} height={shape.height * GLASS_SCALE} data-refraction></canvas>
    {/if}
  </span>
</span>

<style>
  .glass {
    --veil: var(--glass-clear-opacity);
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
  }

  .optics,
  .lens,
  .lens::after,
  canvas {
    position: absolute;
    inset: 0;
  }

  .lens {
    border-radius: inherit;
    overflow: hidden;
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
    background-color: color-mix(in srgb, var(--lg-base) 14%, transparent);
    transition: background-color var(--glass-tone-fade);
  }

  .lens::after {
    content: '';
    border-radius: inherit;
    color: color-mix(in srgb, var(--lg-base) var(--veil), transparent);
    transition: color var(--glass-tone-fade);
    background:
      linear-gradient(180deg, rgb(255 255 255 / 12%), transparent 20% 80%, rgb(255 255 255 / 9%)),
      radial-gradient(ellipse 64% 61% at center, currentColor 52%, transparent);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 46%),
      inset 0 -0.8px 0 rgb(255 255 255 / 32%),
      inset 0 0 0 0.5px rgb(255 255 255 / 13%),
      inset 0 -4px 8px -5px rgb(0 0 0 / 15%);
  }

  .prominent {
    --veil: 86%;
  }

  .prominent .lens::after {
    background:
      linear-gradient(180deg, rgb(255 255 255 / 18%), transparent 34% 70%, rgb(0 0 0 / 5%)),
      linear-gradient(currentColor, currentColor);
  }

  canvas {
    display: none;
    width: 100%;
    height: 100%;
  }

  :global([data-optics]) .ready {
    background: transparent;
  }

  :global([data-optics='backdrop']) .ready {
    backdrop-filter: var(--lens);
  }

  :global([data-optics='projection']) .ready canvas {
    display: block;
    filter: var(--lens);
  }

  :global([data-optics='scene']) .glass .lens {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    background: transparent;
  }

  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
    .lens {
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
