<script lang="ts">
  import { POSTER_HEIGHT, POSTER_WIDTH, type PosterShape } from './render-poster';

  interface Props {
    shapes: PosterShape[];
    ink: string;
    settled: boolean;
  }

  let { shapes, ink, settled }: Props = $props();
  const uid = $props.id();
</script>

<svg
  class="skeleton"
  class:settled
  viewBox="0 0 {POSTER_WIDTH} {POSTER_HEIGHT}"
  preserveAspectRatio="none"
  aria-hidden="true"
>
  <defs>
    <linearGradient id="{uid}-sheen" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color={ink} stop-opacity="0" />
      <stop offset="0.5" stop-color={ink} stop-opacity="0.11" />
      <stop offset="1" stop-color={ink} stop-opacity="0" />
    </linearGradient>
    <mask id="{uid}-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={POSTER_WIDTH} height={POSTER_HEIGHT}>
      {#each shapes as shape, index (index)}
        <rect
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          rx={shape.radius}
          fill="white"
          style:--arrive="{Math.floor(shape.y / 300) * 90}ms"
        />
      {/each}
    </mask>
  </defs>
  <g mask="url(#{uid}-mask)">
    <rect width={POSTER_WIDTH} height={POSTER_HEIGHT} fill={ink} fill-opacity="0.1" />
    <rect class="sheen" x="-900" y="0" width="900" height={POSTER_HEIGHT} fill="url(#{uid}-sheen)" />
  </g>
</svg>

<style>
  .skeleton {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transition: opacity 240ms var(--ease-editorial) 360ms;
  }

  .skeleton.settled {
    opacity: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .skeleton mask rect {
      animation: arrive 460ms var(--ease-editorial) var(--arrive) backwards;
    }

    .sheen {
      animation: sweep 1700ms cubic-bezier(0.45, 0, 0.35, 1) infinite;
    }

    .settled .sheen {
      animation-play-state: paused;
    }
  }

  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(24px);
    }
  }

  @keyframes sweep {
    from {
      transform: translateX(0) skewX(-14deg);
    }
    to {
      transform: translateX(2340px) skewX(-14deg);
    }
  }
</style>
