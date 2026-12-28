<script lang="ts" module>
  import type { SlidePalette } from '../types';
  import { contrastRatio } from '../color-rgb';

  const STAGE_BG = '#11100f';
  const STAGE_TEXT_PRIMARY = '#f1ebe2';
  const STAGE_TEXT_SECONDARY = '#c4baad';

  export function stagePalette(accent: string): SlidePalette {
    return {
      bg: STAGE_BG,
      bgElevated: '#1c1a18',
      bgSubtle: 'rgba(241, 235, 226, 0.06)',
      textPrimary: STAGE_TEXT_PRIMARY,
      textSecondary: STAGE_TEXT_SECONDARY,
      textMuted: '#968c80',
      accent,
      border: 'rgba(241, 235, 226, 0.14)',
      isDark: true,
      contrastPrimary: contrastRatio(STAGE_BG, STAGE_TEXT_PRIMARY),
      contrastSecondary: contrastRatio(STAGE_BG, STAGE_TEXT_SECONDARY),
      sourceBg: STAGE_BG,
    };
  }

  const swell: Keyframe[] = [
    { transform: 'translate(0, 0) scale(1)' },
    { transform: 'translate(-2.4%, 1.6%) scale(1.09)' },
    { transform: 'translate(1.4%, -1%) scale(1.04)' },
    { transform: 'translate(3%, -2.8%) scale(1.12)' },
    { transform: 'translate(0, 0) scale(1)' },
  ].map(pose => ({ ...pose, easing: 'ease-in-out' }));
  const breath: KeyframeAnimationOptions = { duration: 24_000, iterations: Infinity, easing: 'steps(288)' };
</script>

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import { buildGradientStyle, gradientStops, mixHex, type Stops } from '../ambient';
  import { concreteThemeColor, syncThemeColor } from '../theme-color';

  interface Props {
    palette: SlidePalette;
    reducedMotion?: boolean;
    breathing?: boolean;
    held?: boolean;
  }

  let { palette, reducedMotion, breathing = false, held = false }: Props = $props();

  const background = $derived(concreteThemeColor(palette.bg));
  const isDark = $derived(palette.isDark);

  $effect(() => {
    syncThemeColor(background, isDark);
  });

  const stops = $derived(gradientStops(palette));
  let base = $state.raw<Stops>(untrack(() => stops));
  let top = $state.raw<Stops | null>(null);
  let field: HTMLDivElement;
  let topLayer: HTMLDivElement;
  let fade: Animation | undefined;

  function settle(next: Stops) {
    fade?.cancel();
    fade = undefined;
    base = next;
    top = null;
  }

  function transitionTo(next: Stops, instant: boolean) {
    if (instant || !topLayer?.animate) return settle(next);
    const atBase = base.every((value, i) => value === next[i]);
    if (fade && top) {
      const progress = fade.effect?.getComputedTiming().progress ?? 0;
      const atTop = top.every((value, i) => value === next[i]);
      if (atBase || atTop) {
        if (atBase ? progress <= 0 : progress >= 1) return settle(next);
        fade.updatePlaybackRate(atBase ? -1 : 1);
        return;
      }
      const source = top;
      const blend = (i: number) => mixHex(source[i], base[i], progress);
      base = [blend(0), blend(1), blend(2), blend(3)];
      fade.cancel();
    } else if (atBase) return;
    top = next;
    const motion = topLayer.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 420,
      easing: 'cubic-bezier(0.32, 0, 0.24, 1)',
      fill: 'both',
    });
    fade = motion;
    motion.onfinish = () => {
      if (fade === motion) settle(stops);
    };
  }

  $effect.pre(() => {
    const target = stops;
    const instant = reducedMotion ?? prefersReducedMotion();
    untrack(() => transitionTo(target, instant));
  });

  let breathe = $state.raw<Animation>();

  $effect(() => {
    if (!breathing || !field.animate) return;
    const animation = field.animate(swell, breath);
    breathe = animation;
    return () => animation.cancel();
  });

  $effect(() => {
    if (!breathing) return;
    if (held) breathe?.pause();
    else breathe?.play();
  });

  onDestroy(() => fade?.cancel());
</script>

<div class="ambient-mesh" aria-hidden="true">
  <div bind:this={field} class="mesh-field" class:is-breathing={breathing}>
    <div class="mesh-layer" style={buildGradientStyle(base)}></div>
    <div bind:this={topLayer} class="mesh-layer mesh-top" style={top ? buildGradientStyle(top) : undefined}></div>
  </div>
</div>
<div class="theme-edge top" aria-hidden="true"></div>
<div class="theme-edge bottom" aria-hidden="true"></div>

<style>
  .ambient-mesh {
    position: fixed;
    inset: 0;
    z-index: 0;
    contain: strict;
    pointer-events: none;
  }

  .mesh-field,
  .mesh-layer {
    position: absolute;
    inset: 0;
  }

  .mesh-field.is-breathing {
    will-change: transform;
  }

  .mesh-layer {
    will-change: opacity;
    transition-property: none;
  }

  .theme-edge {
    display: none;
  }

  @supports (-webkit-touch-callout: none) and (-webkit-background-clip: text) {
    .theme-edge {
      display: block;
      position: fixed;
      inset-inline: 0;
      z-index: 50;
      height: 12px;
      pointer-events: none;
      background-color: var(--bg);
      -webkit-background-clip: text;
      background-clip: text;
    }

    .theme-edge.top {
      top: 0;
    }

    .theme-edge.bottom {
      bottom: 0;
    }
  }
</style>
