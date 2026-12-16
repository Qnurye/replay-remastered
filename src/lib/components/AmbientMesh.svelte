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
  import { observeReducedMotion } from '../motion/transition';

  interface Props {
    palette: SlidePalette;
    reducedMotion?: boolean;
  }

  let { palette, reducedMotion }: Props = $props();

  let systemReduced = $state(false);
  let documentHidden = $state(false);

  $effect(() => observeReducedMotion((value) => (systemReduced = value)));

  $effect(() => {
    const sync = () => (documentHidden = document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  });

  const paused = $derived((reducedMotion ?? systemReduced) || documentHidden);
  const meshVars = $derived(
    [
      `--mesh-bg: ${palette.bg}`,
      `--mesh-a: color-mix(in oklch, ${palette.accent} 34%, ${palette.bg})`,
      `--mesh-b: color-mix(in oklch, ${palette.bg} 84%, ${palette.isDark ? '#ffffff' : '#000000'})`,
      `--mesh-c: color-mix(in oklch, ${palette.textSecondary} 18%, ${palette.bg})`,
    ].join('; '),
  );
</script>

<div class="ambient-mesh" class:is-paused={paused} style={meshVars} aria-hidden="true">
  <span class="blob blob-accent"></span>
  <span class="blob blob-bg"></span>
  <span class="blob blob-text"></span>
</div>

<style>
  .ambient-mesh {
    position: fixed;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    background-color: var(--mesh-bg);
    transition: background-color 680ms var(--ease-color);
    contain: strict;
  }

  .blob {
    position: absolute;
    width: 72vmax;
    height: 72vmax;
    border-radius: 50%;
    filter: blur(72px);
    opacity: 0.42;
    will-change: transform;
    transition: background-color 680ms var(--ease-color);
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
    animation-direction: alternate;
  }

  .blob-accent {
    top: -28vmax;
    left: -18vmax;
    background-color: var(--mesh-a);
    animation-name: drift-a;
    animation-duration: 18s;
  }

  .blob-bg {
    top: 22vmax;
    right: -30vmax;
    background-color: var(--mesh-b);
    opacity: 0.5;
    animation-name: drift-b;
    animation-duration: 22s;
  }

  .blob-text {
    bottom: -36vmax;
    left: 4vmax;
    background-color: var(--mesh-c);
    opacity: 0.3;
    animation-name: drift-c;
    animation-duration: 16s;
  }

  .is-paused .blob {
    animation-play-state: paused;
  }

  @keyframes drift-a {
    from {
      transform: translate3d(0, 0, 0) scale(1);
    }
    to {
      transform: translate3d(6vmax, 4vmax, 0) scale(1.08);
    }
  }

  @keyframes drift-b {
    from {
      transform: translate3d(0, 0, 0) scale(1.04);
    }
    to {
      transform: translate3d(-5vmax, -3vmax, 0) scale(0.96);
    }
  }

  @keyframes drift-c {
    from {
      transform: translate3d(0, 0, 0) scale(0.98);
    }
    to {
      transform: translate3d(4vmax, -5vmax, 0) scale(1.06);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .blob {
      animation: none;
    }
  }
</style>
