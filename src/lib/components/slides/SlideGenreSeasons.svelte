<script lang="ts">
  import InsightSlide from '../../ui/InsightSlide.svelte';
  import { STICKER_FRAME, streamAlbums, streamBands, streamLayout, streamTakeover } from '../../genre-stream';
  import { coverColor, genreShift } from '../../listening-insights';
  import { genreLabel } from '../../i18n/listening-copy';
  import { i18n } from '../../i18n/store.svelte';
  import { usePagePoster } from '../../poster/page';
  import { genreSeasonsPoster } from '../../poster/pages/charts';
  import { bandTones, type BandTone } from '../../ui/band-tones';
  import MonthTicks from '../../ui/MonthTicks.svelte';
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  let width = $state(0);
  let height = $state(0);
  let duelHeight = $state(0);
  let labelWidths = $state<number[]>([]);
  const LABEL_ROOM = 0.06;
  const MONO_FILLS = [16, 30];

  const view = $derived(report.genreSeasons);
  const bands = $derived(view?.bands ?? null);
  const headline = $derived(report.portrait.cues['genre-seasons']!.line);
  const tones = $derived(bands && view ? bandTones(bands.genres.map(genre => coverColor(genre.cover)), view.palette.bg) : []);
  const shift = $derived(bands && genreShift(bands));
  const albums = $derived(streamAlbums(report.analysis.tracks));
  const series = $derived(bands ? [...bands.genres, null].map((genre, index) => ({
    key: genre?.key ?? 'other',
    name: genre ? genreLabel(genre, i18n.locale) : i18n.t('slide08.other'),
    share: genre?.share ?? bands.other,
    tone: tones[index],
    mono: genre ? MONO_FILLS[index % 2] : 8,
    albums: genre ? albums.get(genre.key) : undefined,
    minRoom: genre ? 0 : LABEL_ROOM,
  })) : []);
  const shapes = $derived(width && height ? streamBands(series.map(item => item.share), width, height) : []);
  const takeover = $derived(shift && width && duelHeight
    ? streamTakeover(shift.from.share, shift.to.share, shift.month, width, duelHeight) : null);
  const layout = $derived(streamLayout(shapes, labelWidths, series.map(item => item.albums), width, height, takeover?.x));
  const layers = $derived(shapes.map((shape, index) => {
    const item = series[index];
    return {
      key: item.key,
      name: item.name,
      path: shape.path,
      fill: fillOf(item),
      ink: item.tone?.ink ?? 'var(--text-primary)',
      label: layout.labels[index],
      covers: layout.stickers[index],
      labelled: shape.label.room >= item.minRoom * height,
    };
  }));

  const duel = $derived(shift && takeover
    ? (['from', 'to'] as const).map(side => ({
      side, path: takeover[side], fill: fillOf(series.find(item => item.key === shift[side].key)!),
    })) : []);

  function fillOf({ tone, mono }: { tone?: BandTone | null; mono: number }) {
    return tone?.fill ?? `color-mix(in srgb, var(--text-primary) ${mono}%, transparent)`;
  }

  usePagePoster('genre-seasons', page => genreSeasonsPoster(page, headline, series, labelWidths, shift));
</script>

<InsightSlide {headline}>
  {#snippet children(headingId)}
    {#if bands}
      <figure class="chart" class:has-shift={!!shift}>
        <div class="graph">
          <div
            class="plot"
            bind:clientWidth={width}
            bind:clientHeight={height}
            style:--sticker-radius="{STICKER_FRAME.radius}px"
            style:--sticker-border="{STICKER_FRAME.inset}px"
          >
            <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-labelledby={headingId}>
              {#each layers as layer, index (layer.key)}
                <path class="band" d={layer.path} style:--fill={layer.fill} style:--delay={`${index * 90}ms`} />
              {/each}
            </svg>
            {#each layers as layer, index (layer.key)}
              {#if layer.labelled}
                <span
                  class="band-label"
                  aria-hidden="true"
                  bind:offsetWidth={labelWidths[index]}
                  style:visibility={layer.label ? 'visible' : 'hidden'}
                  style:left={`${layer.label?.x ?? 0}px`}
                  style:top={`${layer.label?.y ?? 0}px`}
                  style:color={layer.ink}
                  style:--delay={`${index * 90 + 260}ms`}
                >{layer.name}</span>
              {/if}
              {#each layer.covers as cover, order (cover.url)}
                <img
                  class="sticker"
                  src={cover.url}
                  alt=""
                  decoding="async"
                  draggable="false"
                  width={cover.side}
                  height={cover.side}
                  style:left={`${cover.x}px`}
                  style:top={`${cover.y}px`}
                  style:--tilt={`${cover.tilt}deg`}
                  style:--delay={`${index * 90 + 520 + order * 60}ms`}
                  onerror={event => event.currentTarget.setAttribute('hidden', '')}
                />
              {/each}
            {/each}
          </div>
          {#if shift}
            <div class="duel" bind:clientHeight={duelHeight} aria-hidden="true">
              <svg viewBox={`0 0 ${width} ${duelHeight}`} preserveAspectRatio="none">
                <g class="rivals" style:--delay={`${layers.length * 90}ms`}>
                  {#each duel as { side, path, fill } (side)}
                    <path data-side={side} d={path} style:fill />
                  {/each}
                  <path class="edges" d={takeover?.edges} />
                </g>
              </svg>
            </div>
            <span class="cut" style:left={`${takeover?.x ?? 0}px`} style:--delay={`${layers.length * 90 + 420}ms`} aria-hidden="true"></span>
          {/if}
        </div>
        <MonthTicks at={month => month / 11} mark={shift?.month} />
      </figure>
    {/if}
  {/snippet}
</InsightSlide>

<style>
  .chart {
    margin: 0;
    min-width: 0;
  }

  .graph {
    position: relative;
  }

  .plot {
    position: relative;
    height: clamp(220px, 38dvh, 340px);
  }

  .has-shift .plot {
    height: clamp(176px, 29dvh, 260px);
  }

  .duel {
    height: clamp(56px, 10dvh, 88px);
    margin-top: 10px;
  }

  .cut {
    position: absolute;
    inset-block: -8px -6px;
    width: 2px;
    margin-left: -1px;
    border-radius: 1px;
    background: var(--text-primary);
    box-shadow: 0 0 0 2px var(--bg);
    transform-origin: 50% 0;
    pointer-events: none;
    animation: cut-in 520ms var(--ease-editorial) var(--delay) both;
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

  .rivals {
    transform-box: view-box;
    transform-origin: 50% 100%;
    animation: band-in 720ms var(--ease-editorial) var(--delay) both;
  }

  .edges {
    fill: none;
    stroke: var(--bg);
    stroke-width: 2;
    stroke-linejoin: round;
  }

  .sticker {
    position: absolute;
    box-sizing: border-box;
    object-fit: cover;
    border: var(--sticker-border) solid #fffaf1;
    border-radius: var(--sticker-radius);
    box-shadow: 0 2px 5px rgb(0 0 0 / 24%);
    transform: translate(-50%, -50%) rotate(var(--tilt));
    pointer-events: none;
    animation: fade-in 350ms ease var(--delay) both;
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

  @keyframes cut-in {
    from {
      opacity: 0;
      transform: scaleY(0);
    }
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .band,
    .rivals,
    .sticker,
    .band-label,
    .cut {
      animation: none;
    }
  }

  @media (min-width: 720px) {
    .plot {
      height: clamp(260px, 46dvh, 380px);
    }

    .has-shift .plot {
      height: clamp(200px, 35dvh, 290px);
    }
  }
</style>
