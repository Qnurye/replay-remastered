<script lang="ts">
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import { streamBands } from '../../genre-stream';
  import { coverColor } from '../../listening-insights';
  import { genreLabel } from '../../i18n/listening-copy';
  import { i18n } from '../../i18n/store.svelte';
  import { bandTones } from '../../ui/band-tones';
  import MonthTicks from '../../ui/MonthTicks.svelte';
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const WIDTH = 1100;
  const HEIGHT = 600;
  const LABEL_ROOM = 0.06;
  const MONO_FILLS = [16, 30];

  const view = $derived(report.genreSeasons);
  const bands = $derived(view?.bands ?? null);
  const headline = $derived(report.portrait.cues['genre-seasons']!.line);
  const tones = $derived(bands && view ? bandTones(bands.genres.map(genre => coverColor(genre.cover)), view.palette.bg) : []);
  const layers = $derived.by(() => {
    if (!bands) return [];
    const shapes = streamBands([...bands.genres.map(genre => genre.share), bands.other], WIDTH, HEIGHT);
    return shapes.map((shape, index) => {
      const genre = bands.genres[index];
      const tone = genre ? tones[index] : null;
      const mono = `color-mix(in srgb, var(--text-primary) ${genre ? MONO_FILLS[index % 2] : 8}%, transparent)`;
      return {
        key: genre?.key ?? 'other',
        name: genre ? genreLabel(genre, i18n.locale) : i18n.t('slide08.other'),
        path: shape.path,
        fill: tone?.fill ?? mono,
        ink: tone?.ink ?? 'var(--text-primary)',
        label: shape.label,
        labelled: !!genre || shape.label.room >= LABEL_ROOM * HEIGHT,
      };
    });
  });
</script>

<InsightSlide {headline}>
  {#snippet children(headingId)}
    {#if bands}
      <figure class="chart">
        <div class="plot">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-labelledby={headingId}>
            {#each layers as layer, index (layer.key)}
              <path class="band" d={layer.path} style:--fill={layer.fill} style:--delay={`${index * 90}ms`} />
            {/each}
          </svg>
          {#each layers as layer, index (layer.key)}
            {#if layer.labelled}
              <span
                class="band-label"
                aria-hidden="true"
                style:left={`clamp(min(23%, 52px), ${(layer.label.x / WIDTH * 100).toFixed(3)}%, max(77%, 100% - 52px))`}
                style:top={`${(layer.label.y / HEIGHT * 100).toFixed(3)}%`}
                style:color={layer.ink}
                style:--delay={`${index * 90 + 260}ms`}
              >{layer.name}</span>
            {/if}
          {/each}
        </div>
        <MonthTicks at={month => month / 11} />
      </figure>
    {/if}
  {/snippet}
</InsightSlide>

<style>
  .chart {
    margin: 0;
    min-width: 0;
  }

  .plot {
    position: relative;
    height: clamp(220px, 38dvh, 340px);
  }

  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  .band {
    fill: var(--fill);
    stroke: var(--bg);
    stroke-width: 2;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
    transform-box: view-box;
    transform-origin: 50% 50%;
    animation: band-in 720ms var(--ease-editorial) var(--delay) both;
  }

  .band-label {
    position: absolute;
    transform: translate(-50%, -50%);
    max-width: 46%;
    padding-inline: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.01em;
    white-space: nowrap;
    pointer-events: none;
    animation: fade-in 420ms ease var(--delay) both;
  }

  @keyframes band-in {
    from {
      opacity: 0;
      transform: scaleY(0.55);
    }
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .band,
    .band-label {
      animation: none;
    }
  }

  @media (min-width: 720px) {
    .plot {
      height: clamp(260px, 46dvh, 380px);
    }
  }
</style>
