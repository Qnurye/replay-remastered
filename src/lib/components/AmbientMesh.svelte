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
  interface Props {
    palette: SlidePalette;
    reducedMotion?: boolean;
  }

  let { palette, reducedMotion }: Props = $props();

  const meshVars = $derived(
    [
      `--mesh-bg: ${palette.bg}`,
      `--mesh-a: color-mix(in oklch, ${palette.accent} 34%, ${palette.bg})`,
      `--mesh-b: color-mix(in oklch, ${palette.bg} 84%, ${palette.isDark ? '#ffffff' : '#000000'})`,
      `--mesh-c: color-mix(in oklch, ${palette.textSecondary} 18%, ${palette.bg})`,
    ].join('; '),
  );
</script>

<div class="ambient-mesh" class:reduced={reducedMotion} style={meshVars} aria-hidden="true"></div>

<style>
  @property --mesh-a {
    syntax: '<color>';
    inherits: false;
    initial-value: transparent;
  }

  @property --mesh-b {
    syntax: '<color>';
    inherits: false;
    initial-value: transparent;
  }

  @property --mesh-c {
    syntax: '<color>';
    inherits: false;
    initial-value: transparent;
  }

  .ambient-mesh {
    position: fixed;
    inset: 0;
    z-index: 0;
    contain: strict;
    pointer-events: none;
    background-color: var(--mesh-bg);
    background-image:
      radial-gradient(circle at 18% 12%, var(--mesh-a) 0%, transparent 56%),
      radial-gradient(circle at 86% 42%, var(--mesh-b) 0%, transparent 58%),
      radial-gradient(circle at 28% 88%, var(--mesh-c) 0%, transparent 52%);
  }

  @media (prefers-reduced-motion: no-preference) {
    .ambient-mesh:not(.reduced) {
      transition:
        background-color 520ms var(--ease-color),
        --mesh-a 520ms var(--ease-color),
        --mesh-b 520ms var(--ease-color),
        --mesh-c 520ms var(--ease-color);
    }
  }
</style>
