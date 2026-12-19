<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { ReportAction } from '../../metrics';
  import { calendarReminder } from '../../reminder';
  import type { PosterVariant, ReplayReport, SlidePalette } from '../../types';
  import type { Locale } from '../../i18n';
  import { buildSlidePalette } from '../../color';
  import { tiltCard } from '../../motion/transition';
  import {
    POSTER_HEIGHT,
    POSTER_WIDTH,
    posterSides,
    posterSilhouette,
    renderSharePoster,
    type PosterShape,
  } from '../../poster/render-poster';
  import PosterSkeleton from '../../poster/PosterSkeleton.svelte';
  import { canvasToPngBlob, downloadBlob, downloadPosterBlob, sharePosterBlob } from '../../poster/share';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { i18n } from '../../i18n/store.svelte';

  interface Props {
    report: ReplayReport;
    onRestart?: () => void;
    onBackToLanding?: () => void;
    onOpenTierB?: () => void;
    onConnectAppleMusic: () => void;
    onReportAction: (event: ReportAction) => void;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  interface PosterPrint {
    id: number;
    report: ReplayReport;
    variant: PosterVariant;
    locale: Locale;
    palette: SlidePalette;
    shapes: PosterShape[];
    description: string;
  }

  type PrintPhase = 'pending' | 'skeleton' | 'quick' | 'drawn';

  const REVEAL_DELAY = 150;
  const CROSSFADE = 480;

  let { report, onRestart, onBackToLanding, onOpenTierB, onConnectAppleMusic, onReportAction, onTintOverride }: Props = $props();
  const demo = $derived(report.source === 'demo');
  const sides = $derived(posterSides(report));
  onMount(() => onReportAction('report_end'));
  const editions = $derived<Array<{ value: PosterVariant; label: string }>>([
    { value: 'a-front', label: i18n.t('slide10.mostPlayed') },
    { value: 'b-front', label: i18n.t(sides.bByAge ? 'slide10.ageSong' : 'slide10.alsoPlayed') },
  ]);

  let variant = $state<PosterVariant>('a-front');
  const preview = $derived({ report, variant: sides.canFlip ? variant : 'a-front' } as const);

  $effect(() => {
    const frontSong = preview.variant === 'b-front' && sides.b ? sides.b : sides.a;
    onTintOverride?.(buildSlidePalette(frontSong.artwork));
  });

  $effect(() => () => onTintOverride?.(null));

  let prints = $state.raw<PosterPrint[]>([]);
  let phases = $state<Record<number, PrintPhase>>({});
  let serial = 0;
  const current = $derived(prints.at(-1));
  const drawn = $derived(current !== undefined && (phases[current.id] === 'quick' || phases[current.id] === 'drawn'));
  let readyCanvas = $state<HTMLCanvasElement>();
  let exporting = $state(false);
  let status = $state<'idle' | 'busy' | 'failed'>('idle');
  const statusText = $derived(
    status === 'busy' ? i18n.t('slide10.saving') : status === 'failed' ? i18n.t('common.retry') : '',
  );

  $effect(() => {
    const { report: source, variant: chosen } = preview;
    const locale = i18n.locale;
    untrack(() => queuePrint(source, chosen, locale));
  });

  function queuePrint(source: ReplayReport, chosen: PosterVariant, locale: Locale) {
    const print = { id: ++serial, report: source, variant: chosen, locale, ...posterSilhouette(source, chosen, locale) };
    phases[print.id] = 'pending';
    prints = [...prints, print];
    readyCanvas = undefined;
    if (!exporting) status = 'idle';
  }

  function retire(id: number) {
    const kept = prints.filter((print) => print.id >= id);
    if (kept.length === prints.length) return;
    for (const print of prints) if (print.id < id) delete phases[print.id];
    prints = kept;
  }

  function paint(print: PosterPrint) {
    return (canvas: HTMLCanvasElement) => untrack(() => {
      let live = true;
      const latest = () => live && prints.at(-1) === print;
      const reveal = setTimeout(() => {
        if (latest() && phases[print.id] === 'pending') phases[print.id] = 'skeleton';
      }, REVEAL_DELAY);
      renderSharePoster(canvas, print.report, print.variant, print.locale).then(() => {
        if (!latest()) return;
        clearTimeout(reveal);
        phases[print.id] = phases[print.id] === 'skeleton' ? 'drawn' : 'quick';
        readyCanvas = canvas;
        setTimeout(() => retire(print.id), CROSSFADE);
      }).catch(() => {
        if (latest()) status = 'failed';
      });
      return () => {
        live = false;
        clearTimeout(reveal);
      };
    });
  }

  function chooseEdition(value: string) {
    const next = editions.find((edition) => edition.value === value);
    if (next && !exporting) variant = next.value;
  }

  function remind() {
    const file = new Blob([calendarReminder(i18n.locale)], { type: 'text/calendar;charset=utf-8' });
    downloadBlob(file, 'replay-2027.ics');
    onReportAction('remind');
  }

  async function exportPoster(action: 'download' | 'share') {
    if (!readyCanvas || exporting) return;
    const canvas = readyCanvas;
    const fileName = `replay-rewritten-${report.year}-${preview.variant}.png`;
    exporting = true;
    status = 'idle';
    const slow = setTimeout(() => (status = 'busy'), REVEAL_DELAY);
    try {
      const blob = await canvasToPngBlob(canvas);
      clearTimeout(slow);
      status = 'idle';
      const result = action === 'share'
        ? await sharePosterBlob(blob, fileName, `${i18n.t('app.title')} ${report.year}`)
        : downloadPosterBlob(blob, fileName);
      if (result.method === 'web-share') onReportAction('poster_share');
      if (result.method === 'download') onReportAction('poster_save');
    } catch {
      clearTimeout(slow);
      if (canvas === readyCanvas) status = 'failed';
    } finally {
      exporting = false;
    }
  }
</script>

<section class="poster" class:demo aria-label={i18n.t('chapter.share-poster')}>
  {#if sides.canFlip}
    <LiquidLensSegmented options={editions} value={variant} ariaLabel={i18n.t('slide10.toggleAria')} onChange={chooseEdition} />
  {/if}

  <div class="preview">
    <div class="print" use:tiltCard={{ maxDeg: 4 }} data-interactive aria-busy={!drawn}>
      <div class="stack" style:background-color={prints[0]?.palette.bg}>
        {#each prints as print (print.id)}
          {@const phase = phases[print.id]}
          <div class="sheet" data-phase={phase} aria-hidden={print !== current} style:background-color={print.palette.bg}>
            <div class="face">
              <PosterSkeleton shapes={print.shapes} ink={print.palette.textPrimary} settled={phase === 'quick' || phase === 'drawn'} />
              <canvas {@attach paint(print)} width={POSTER_WIDTH} height={POSTER_HEIGHT} aria-label={print.description}></canvas>
            </div>
          </div>
        {/each}
      </div>
    </div>
  </div>

  {#if demo}
    <button type="button" class="make-mine" data-interactive onclick={onConnectAppleMusic}>
      {i18n.t('slide10.makeMine')}
    </button>
  {/if}

  <div class="actions" data-interactive>
    <button type="button" data-interactive disabled={!readyCanvas || exporting} onclick={() => exportPoster('download')}>
      {i18n.t('slide10.save')}
    </button>
    <button
      type="button"
      class="share"
      data-interactive
      disabled={!readyCanvas || exporting}
      onclick={() => exportPoster('share')}
      use:liquidGlass={{ variant: 'control' }}
    >
      <span>{i18n.t('slide10.share')}</span>
    </button>
  </div>

  <p role="status">{statusText}</p>

  <div class="navigation" data-interactive>
    <button type="button" data-interactive onclick={onRestart}>{i18n.t('slide10.rewatch')}</button>
    {#if !demo}
      <button type="button" class="remind" data-interactive onclick={remind}>
        <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
            <rect x="2.5" y="4" width="15" height="13.5" rx="3" />
            <path d="M6 2v4m8-4v4M3 8.5h14M10 11v4m-2-2h4" />
          </g>
        </svg>
        {i18n.t('slide10.remind')}
      </button>
    {/if}
    {#if !report.tierB && onOpenTierB}
      <button type="button" data-interactive onclick={onOpenTierB}>{i18n.t(demo ? 'landing.importHistory' : 'slide10.richerReport')}</button>
    {:else}
      <button type="button" data-interactive onclick={onBackToLanding}>{i18n.t('common.home')}</button>
    {/if}
  </div>
</section>

<style>
  .poster {
    width: 100%;
    max-width: var(--stage-max-width);
    height: max(360px, calc(100dvh - 164px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));
    max-height: 100%;
    margin-inline: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    font-family: var(--font-ui);
    color: var(--text-primary);
  }

  .navigation, .actions {
    display: flex;
    justify-content: center;
  }

  button {
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    font-size: 14px;
    min-height: 44px;
    padding: 0 16px;
    cursor: pointer;
  }

  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }

  button:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .preview {
    flex: 1;
    width: 100%;
    container-type: size;
    display: grid;
    place-items: center;
    margin-block: clamp(10px, 2dvh, 22px);
  }

  .print {
    position: relative;
    width: min(100cqw, 56.25cqh);
    aspect-ratio: 9 / 16;
    border: 0;
    border-radius: 14px;
    box-shadow: 0 22px 54px -18px rgba(0, 0, 0, 0.34), 0 4px 14px -4px rgba(0, 0, 0, 0.14);
    transition: transform var(--dur-micro) var(--ease-tactile);
  }

  .stack {
    position: absolute;
    inset: 0;
    clip-path: inset(0 round 14px);
  }

  .sheet {
    position: absolute;
    inset: -1px;
    opacity: 0;
    transition: opacity 420ms var(--ease-editorial);
  }

  .face {
    position: absolute;
    inset: 1px;
  }

  .sheet:not([data-phase='pending']) {
    opacity: 1;
  }

  canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    opacity: 0;
  }

  [data-phase='quick'] canvas {
    opacity: 1;
  }

  [data-phase='drawn'] canvas {
    opacity: 1;
    transition: opacity 420ms var(--ease-editorial);
  }

  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .print::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      background: linear-gradient(125deg, transparent 38%, rgb(255 255 255 / 16%) 50%, transparent 62%);
      background-size: 200% 200%;
      background-position: calc(100% - var(--tilt-gx, 50%)) calc(100% - var(--tilt-gy, 50%));
      opacity: 0;
      transition: opacity var(--dur-micro);
    }

    .print:hover::after {
      opacity: 1;
    }
  }

  .actions {
    width: min(100%, 342px);
    gap: 12px;
  }

  .actions button {
    flex: 1;
    padding: 4px;
    font-weight: 500;
    color: var(--text-primary);
    border: 0;
    border-radius: 24px;
    transition: opacity 200ms var(--ease-editorial), transform 200ms var(--ease-tactile);
  }

  .actions button:disabled {
    transition-delay: 150ms;
  }

  .make-mine, .poster:not(.demo) .actions button:first-child {
    color: var(--bg);
    background: var(--text-primary);
  }

  .make-mine {
    width: min(100%, 342px);
    border-radius: 24px;
    font-weight: 500;
    font-size: 16px;
    margin-bottom: 10px;
  }

  .demo .actions button:first-child {
    border: 1px solid var(--border);
  }

  .actions .share {
    border: 0;
    background: transparent;
  }

  .actions .share:active {
    transform: scale(0.96);
  }

  p {
    margin: 6px 0 0;
    font-size: 12px;
    line-height: 18px;
    color: var(--text-secondary);
    text-align: center;
  }

  .navigation button {
    padding: 0 clamp(5px, 2vw, 10px);
    font-size: 13px;
    text-wrap: balance;
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-color: var(--border);
  }

  .remind {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
  }

  .remind svg {
    flex-shrink: 0;
  }
</style>
