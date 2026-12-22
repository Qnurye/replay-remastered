<script lang="ts" module>
  import type { SlidePalette } from '../types';
  import { contrastRatio } from '../color';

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
</script>

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import { hexToRgb, normalizeHex } from '../color';

  import { concreteThemeColor, syncThemeColor } from '../theme-color';

  interface Props {
    palette: SlidePalette;
    reducedMotion?: boolean;
  }

  let { palette, reducedMotion }: Props = $props();

  function mixHex(first: string, second: string, ratio: number): string {
    const a = hexToRgb(normalizeHex(first));
    const b = hexToRgb(normalizeHex(second));
    const t = Math.min(1, Math.max(0, ratio));
    const r = Math.round(a.r * t + b.r * (1 - t));
    const g = Math.round(a.g * t + b.g * (1 - t));
    const bl = Math.round(a.b * t + b.b * (1 - t));
    return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
  }

  type Stops = readonly [bg: string, a: string, b: string, c: string];

  function gradientStops(target: SlidePalette): Stops {
    const bg = concreteThemeColor(target.bg);
    const a = mixHex(target.sourceBg || target.accent, bg, 0.44);
    const b = mixHex(target.accent, bg, 0.32);
    const c = mixHex(bg, target.isDark ? '#ffffff' : '#000000', 0.78);
    return [bg, a, b, c];
  }

  function buildGradientStyle([bg, a, b, c]: Stops) {
    return `background-color: ${bg}; background-image: linear-gradient(to bottom, transparent 54%, ${bg} 82%), radial-gradient(ellipse 78% 58% at 22% 16%, ${a} 0%, transparent 64%), radial-gradient(ellipse 74% 62% at 84% 46%, ${b} 0%, transparent 66%), radial-gradient(ellipse 80% 48% at 30% 70%, ${c} 0%, transparent 62%);`;
  }

  const background = $derived(concreteThemeColor(palette.bg));
  const isDark = $derived(palette.isDark);

  $effect(() => {
    syncThemeColor(background, isDark);
  });

  const stops = $derived(gradientStops(palette));
  let base = $state.raw<Stops>(untrack(() => stops));
  let top = $state.raw<Stops | null>(null);
  let topLayer: HTMLDivElement;
  let fade: Animation | undefined;

  function transitionTo(next: Stops, instant: boolean) {
    if (instant || !topLayer?.animate) {
      fade?.cancel();
      fade = undefined;
      base = next;
      top = null;
      return;
    }
    const target = top ?? base;
    if (target.every((value, i) => value === next[i])) {
      if (fade && fade.playbackRate < 0) fade.reverse();
      return;
    }
    if (fade && base.every((value, i) => value === next[i])) {
      if (fade.playbackRate > 0) fade.reverse();
      return;
    }
    if (fade && top) {
      const progress = fade.effect?.getComputedTiming().progress ?? 1;
      const blend = (i: number) => mixHex(target[i], base[i], progress);
      base = [blend(0), blend(1), blend(2), blend(3)];
      fade.cancel();
    }
    top = next;
    const motion = topLayer.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 420,
      easing: 'cubic-bezier(0.32, 0, 0.24, 1)',
      fill: 'both',
    });
    fade = motion;
    motion.onfinish = () => {
      if (fade !== motion) return;
      if (motion.playbackRate > 0) base = next;
      top = null;
      motion.cancel();
      fade = undefined;
    };
  }

  $effect.pre(() => {
    const target = stops;
    const instant = reducedMotion ?? prefersReducedMotion();
    untrack(() => transitionTo(target, instant));
  });

  onDestroy(() => fade?.cancel());
</script>

<div class="ambient-mesh" aria-hidden="true">
  <div class="mesh-layer" style={buildGradientStyle(base)}></div>
  <div bind:this={topLayer} class="mesh-layer mesh-top" style={top ? buildGradientStyle(top) : undefined}></div>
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

  .mesh-layer {
    position: absolute;
    inset: 0;
    will-change: opacity;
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
