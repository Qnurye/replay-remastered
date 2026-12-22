<script lang="ts">
  import type { BackdropKind } from './glass-backdrop';
  import { glassDisplacement, glassSource, watchNativeGlass, GLASS_SCALE, type GlassShape } from './glass-optics';
  import { LENS_CHROMA } from './lens-optics';
  import CrystalGlass from './CrystalGlass.svelte';
  import { glassLighting } from './liquid-glass';

  interface Props {
    backdrop?: BackdropKind;
    radius?: number;
    tone?: 'auto' | 'light' | 'dark';
    veil?: number;
    prominent?: boolean;
    refractive?: boolean;
  }

  let { backdrop = 'surface', radius = 999, tone = 'auto', veil, prominent = false, refractive = false }: Props = $props();

  const id = $props.id();
  const neutral = 1 - LENS_CHROMA;
  let host = $state<HTMLElement>();
  let native = $state(false);
  let enabled = $state(false);
  let rim = $state.raw<Uint8Array>();
  const project = $derived(refractive && enabled && !native);
  let width = $state(0);
  let height = $state(0);

  const shape = $derived<GlassShape | null>((native || project) && width && height ? { width, height, radius } : null);
  const map = $derived(shape && glassSource(shape));
  const displacement = $derived(shape && glassDisplacement(shape));

  $effect(() => watchNativeGlass((value, allowed) => {
    native = value;
    enabled = allowed;
  }));

  $effect(() => {
    if ((!native && !project) || !host) return;
    const sizes = new ResizeObserver(([entry]) => {
      width = Math.round(entry.contentRect.width);
      height = Math.round(entry.contentRect.height);
    });
    sizes.observe(host);
    return () => sizes.disconnect();
  });

  $effect(() => {
    const owner = host?.parentElement;
    if (!owner) return;
    if (tone === 'auto') return backdrop === 'surface' ? undefined : glassLighting(owner, backdrop, refractive ? value => (rim = value) : undefined);
    owner.dataset.glassTone = tone;
    return () => delete owner.dataset.glassTone;
  });
</script>

<span
  bind:this={host}
  class="glass"
  class:prominent
  class:refractive
  data-glass-lens
  data-optics={native ? 'backdrop' : project ? 'projection' : undefined}
  style:--lens={native || project ? `url(#${id})` : undefined}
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
          <feColorMatrix in="field" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="center" />
          <feGaussianBlur in="SourceGraphic" stdDeviation={refractive ? 6 : 4} edgeMode="duplicate" />
          <feComposite in2="center" operator="in" />
          <feComposite in2="rim" operator="over" />
        </filter>
      </defs>
    </svg>
  {/if}
  <span class="lens" class:ready={!!map}>
    {#if project && shape && map}
      <canvas data-refraction width={shape.width * GLASS_SCALE} height={shape.height * GLASS_SCALE}></canvas>
    {/if}
  </span>
  {#if refractive && enabled}
    <CrystalGlass {rim} radius={height / 2} bezel={12} />
  {/if}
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
  .lens::after {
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

  .refractive {
    --lg-spec-x: inherit;
    --lg-spec-y: inherit;
    --edge-x: var(--lg-spec-x, 24%);
    --edge-y: var(--lg-spec-y, 0%);
    box-shadow:
      0 0 0 0.5px rgb(0 0 0 / 13%),
      0 3px 8px -2px rgb(0 0 0 / 13%),
      0 9px 22px -7px rgb(0 0 0 / 16%);
  }

  .refractive::before {
    content: '';
    position: absolute;
    inset: -2px;
    border-radius: inherit;
    background:
      radial-gradient(ellipse 46% 48% at var(--edge-x) var(--edge-y), rgb(255 255 255 / 45%), transparent),
      radial-gradient(ellipse 38% 43% at calc(100% - var(--edge-x)) calc(100% - var(--edge-y)), rgb(255 255 255 / 36%), transparent);
    filter: blur(2px);
    opacity: 0.78;
  }

  .refractive .lens::after {
    background:
      radial-gradient(ellipse 90% 70% at var(--edge-x) var(--edge-y), rgb(255 255 255 / 14%), transparent 62%),
      radial-gradient(ellipse 72% 80%, currentColor 16%, transparent 90%);
    box-shadow:
      inset 0 0 0 0.65px rgb(255 255 255 / 34%),
      inset 0 1.5px 1px -1px rgb(255 255 255 / 76%),
      inset 0 -2px 2px -1.5px rgb(255 255 255 / 52%);
  }

  .glass[data-optics='projection'] .lens {
    -webkit-backdrop-filter: blur(5px) saturate(1.4);
    backdrop-filter: blur(5px) saturate(1.4);
  }

  canvas {
    width: 100%;
    height: 100%;
    display: block;
    filter: var(--lens);
    opacity: 0;
    transition: opacity 140ms ease;
  }

  canvas:global([data-painted]) {
    opacity: 0.92;
  }

  .prominent {
    --veil: 86%;
  }

  .prominent .lens::after {
    background:
      linear-gradient(180deg, rgb(255 255 255 / 18%), transparent 34% 70%, rgb(0 0 0 / 5%)),
      linear-gradient(currentColor, currentColor);
  }

  :global([data-optics]) .ready {
    background: transparent;
  }

  :global([data-optics='backdrop']) .ready {
    backdrop-filter: var(--lens);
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

    .refractive::before,
    .lens::after {
      display: none;
    }
  }
</style>
