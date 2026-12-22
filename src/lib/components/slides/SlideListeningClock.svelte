<script lang="ts">
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const SIZE = 240;
  const CENTER = SIZE / 2;
  const INNER = 60;
  const REACH = 52;
  const MIN_REACH = 3;

  const clock = $derived(report.listeningClock);
  const hours = $derived(report.insights?.hourlyMs ?? []);
  const headline = $derived(report.portrait.cues['listening-clock']!.line);
  const spokes = $derived.by(() => {
    const loudest = Math.max(...hours, 1);
    return hours.map((ms, hour) => {
      const angle = hour / 24 * Math.PI * 2;
      const outer = INNER + Math.max(MIN_REACH, ms / loudest * REACH);
      const point = (radius: number) => [CENTER + radius * Math.sin(angle), CENTER - radius * Math.cos(angle)] as const;
      const [x1, y1] = point(INNER);
      const [x2, y2] = point(outer);
      return { hour, x1, y1, x2, y2 };
    });
  });
</script>

<InsightSlide {headline}>
  {#snippet children(headingId)}
    {#if clock}
      <figure class="clock">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-labelledby={headingId}>
          <circle class="face" cx={CENTER} cy={CENTER} r={INNER - 10} />
          {#each spokes as spoke (spoke.hour)}
            <line
              class="spoke"
              class:is-peak={spoke.hour === clock.peakHour}
              x1={spoke.x1.toFixed(2)}
              y1={spoke.y1.toFixed(2)}
              x2={spoke.x2.toFixed(2)}
              y2={spoke.y2.toFixed(2)}
              style:--delay={`${spoke.hour * 24}ms`}
            />
          {/each}
          <g class="mark" transform={`translate(${CENTER} ${CENTER - INNER + 26})`}>
            <path d="M3.2 -6.4a6.6 6.6 0 1 0 3.4 11.2A7.6 7.6 0 0 1 3.2 -6.4Z" />
          </g>
          <g class="mark" transform={`translate(${CENTER} ${CENTER + INNER - 26})`}>
            <circle r="3.4" />
            {#each [0, 45, 90, 135, 180, 225, 270, 315] as turn (turn)}
              <line y1="-6" y2="-8.4" transform={`rotate(${turn})`} />
            {/each}
          </g>
        </svg>
      </figure>
    {/if}
  {/snippet}
</InsightSlide>

<style>
  .clock {
    width: min(100%, 360px, 44dvh);
    margin: 0 auto;
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .face {
    fill: none;
    stroke: color-mix(in srgb, var(--text-primary) 14%, transparent);
    stroke-width: 1;
  }

  .spoke {
    stroke: color-mix(in srgb, var(--text-primary) 34%, transparent);
    stroke-width: 7;
    stroke-linecap: round;
    transform-box: view-box;
    transform-origin: 50% 50%;
    animation: spoke-in 560ms var(--ease-editorial) var(--delay) both;
  }

  .spoke.is-peak {
    stroke: var(--text-primary);
  }

  .mark {
    fill: none;
    stroke: var(--text-primary);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    animation: fade-in 520ms ease 420ms both;
  }

  @keyframes spoke-in {
    from {
      opacity: 0;
      transform: scale(0.8);
    }
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spoke,
    .mark {
      animation: none;
    }
  }

  @media (min-width: 720px) {
    .clock {
      width: min(100%, 400px, 56dvh);
    }
  }
</style>
