<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { DOCK_DISPLACEMENT, DOCK_HEIGHT, DOCK_SCALE, lensSource } from './dock-optics';
  import { LENS_CHROMA } from './lens-optics';

  let { width, children }: { width: number; children: Snippet } = $props();
  const id = $props.id();
  const neutral = 1 - LENS_CHROMA;
  let map = $state<string | null>(null);

  onMount(() => {
    map = lensSource(width);
  });
</script>

<span class="glass" style:width="{width}px" style:height="{DOCK_HEIGHT}px" style:--lens="url(#{id})">
  {#if map}
    <svg class="optics" width="0" height="0" aria-hidden="true">
      <defs>
        <filter {id} x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
          <feImage href={map} x="0" y="0" {width} height={DOCK_HEIGHT} preserveAspectRatio="none" result="field" />
          <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale={DOCK_DISPLACEMENT.red} />
          <feColorMatrix values="{LENS_CHROMA} 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
          <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale={DOCK_DISPLACEMENT.green} />
          <feColorMatrix values="{neutral} 0 0 0 0  0 1 0 0 0  0 0 {neutral} 0 0  0 0 0 1 0" result="green" />
          <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale={DOCK_DISPLACEMENT.blue} />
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
  <span class="lens" class:ready={map !== null} aria-hidden="true">
    <canvas width={width * DOCK_SCALE} height={DOCK_HEIGHT * DOCK_SCALE} data-refraction></canvas>
  </span>
  <span class="ink">{@render children()}</span>
</span>

<style>
  .glass {
    --veil: var(--glass-clear-opacity);
    position: relative;
    display: inline-grid;
    place-items: center;
    border-radius: 999px;
    isolation: isolate;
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

  .ink {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    color: var(--lg-ink);
    text-shadow: 0 1px 3px var(--lg-base);
    transition: color var(--glass-ink-fade), text-shadow var(--glass-tone-fade);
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
