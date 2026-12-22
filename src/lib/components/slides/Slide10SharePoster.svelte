<script lang="ts">
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { flushSync, onMount, untrack } from 'svelte';
  import type { ReportAction } from '../../metrics';
  import type { PosterVariant, ReplayReport, SlidePalette } from '../../types';
  import type { Locale } from '../../i18n';
  import { createImageLoader } from '../../poster/images';
  import { prefersReducedMotion, tiltCard } from '../../motion/transition';
  import {
    POSTER_HEIGHT,
    POSTER_WIDTH,
    posterSides,
    posterSilhouette,
    renderSharePoster,
  } from '../../poster/render-poster';
  import PosterSkeleton from '../../poster/PosterSkeleton.svelte';
  import { diagnostics } from '../../diagnostics';
  import { canvasToPngBlob, downloadPosterBlob, sharePosterBlob } from '../../poster/share';
  import GlassLens from '../../ui/GlassLens.svelte';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { interactions } from '../../interactions';
  import { i18n } from '../../i18n/store.svelte';
  import { REPORT_YEAR } from '../../season';

  interface Props {
    report: ReplayReport;
    onRestart?: () => void;
    onBackToLanding?: () => void;
    onOpenTierB?: () => void;
    onConnectAppleMusic: () => void;
    onReportAction: (event: ReportAction) => void;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  interface ReadyPrint {
    preview: HTMLCanvasElement;
    sign: () => HTMLCanvasElement;
    png: Blob | null;
    clippedText: string[];
  }

  type PrintPhase = 'pending' | 'skeleton' | 'quick' | 'drawn';

  class PosterPrint {
    phase = $state<PrintPhase>('pending');
    ready = $state.raw<ReadyPrint>();
    stale = false;
    readonly report: ReplayReport;
    readonly variant: PosterVariant;
    readonly locale: Locale;
    readonly layout: ReturnType<typeof posterSilhouette>;

    constructor(report: ReplayReport, variant: PosterVariant, locale: Locale) {
      this.report = report;
      this.variant = variant;
      this.locale = locale;
      this.layout = posterSilhouette(report, variant, locale);
    }
  }

  const REVEAL_DELAY = 150;
  const WIPE_MS = 360;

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
  const frontSong = $derived(preview.variant === 'b-front' && sides.b ? sides.b : sides.a);

  let prints = $state.raw<PosterPrint[]>([]);
  let current = $state.raw<PosterPrint>();
  const loadImage = createImageLoader();
  const drawn = $derived(current?.phase === 'quick' || current?.phase === 'drawn');
  const readyPrint = $derived(current?.ready);
  let viewer: HTMLDialogElement;
  let zoomed = $state<HTMLDivElement>();
  let zoom: Animation | undefined;
  let scrim: Animation | undefined;
  let enlarged = $state.raw<HTMLCanvasElement>();
  let imageUrl = $state<string>();

  $effect(() => {
    if (current) onTintOverride?.(current.layout.palette);
  });

  $effect(() => () => onTintOverride?.(null));

  $effect(() => {
    if (!enlarged) return;
    const close = interactions()?.overlay('poster-preview');
    let active = true;
    let url: string | undefined;
    void canvasToPngBlob(enlarged).then(blob => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      imageUrl = url;
    }).catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
      imageUrl = undefined;
      close?.();
    };
  });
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
    if (!exporting) status = 'idle';
    const cached = prints.find(print =>
      !print.stale && print.report === source && print.variant === chosen && print.locale === locale);
    if (cached) {
      current = cached;
      return;
    }
    const previous = current && drawn ? current : prints.find(print => print.phase !== 'pending');
    current = new PosterPrint(source, chosen, locale);
    prints = previous ? [previous, current] : [current];
  }

  $effect(() => {
    const active = current;
    if (!active || prints.length < 2 || !drawn) return;
    const retirement = setTimeout(() => (prints = [active]), prefersReducedMotion() ? 0 : WIPE_MS + 80);
    return () => clearTimeout(retirement);
  });

  function paint(print: PosterPrint) {
    return (canvas: HTMLCanvasElement) => untrack(() => {
      let live = true;
      const reveal = setTimeout(() => {
        if (live && print === current && !prints.some(sheet => sheet !== print && sheet.ready)) print.phase = 'skeleton';
      }, REVEAL_DELAY);
      const refreshFonts = () => {
        print.stale = true;
        if (live && print === current) queuePrint(print.report, print.variant, print.locale);
      };
      renderSharePoster(canvas, print.report, print.variant, print.locale, loadImage, refreshFonts).then(async ({ clippedText, sign }) => {
        if (!live) return;
        clearTimeout(reveal);
        print.phase = print.phase === 'skeleton' ? 'drawn' : 'quick';
        const png = await canvasToPngBlob(sign()).catch(() => null);
        if (live) print.ready = { preview: canvas, sign, png, clippedText };
      }).catch(error => {
        if (!live) return;
        clearTimeout(reveal);
        print.stale = true;
        if (print !== current) return;
        print.phase = 'skeleton';
        status = 'failed';
        onReportAction({ event: 'poster_export_error', stage: 'render', ...diagnostics('poster', error) });
      });
      return () => {
        live = false;
        clearTimeout(reveal);
      };
    });
  }

  function chooseEdition(value: string) {
    const next = editions.find((edition) => edition.value === value);
    if (!next || exporting || !sides.canFlip) return 'blocked';
    if (next.value === variant) return 'reselect';
    variant = next.value;
    if (variant === 'b-front') onReportAction('poster_flip');
    return 'switch';
  }

  function enlarge() {
    const source = readyPrint?.preview;
    if (!source) return;
    if (viewer.open) {
      if (zoom && zoom.playbackRate < 0) reverseZoom();
      return;
    }
    if (enlarged) closed();
    flushSync(() => (enlarged = source));
    viewer.showModal();
    if (!zoomed || prefersReducedMotion()) return;
    const start = source.getBoundingClientRect();
    const end = zoomed.getBoundingClientRect();
    const x = start.left - end.left + (start.width - end.width) / 2;
    const y = start.top - end.top + (start.height - end.height) / 2;
    const transform = `translate(${x}px, ${y}px) scale(${start.width / end.width})`;
    const timing: KeyframeAnimationOptions = { duration: 220, easing: 'ease-out', fill: 'both' };
    scrim = viewer.animate({ backgroundColor: ['transparent', '#000'] }, timing);
    zoom = zoomed.animate({ transform: [transform, 'none'] }, timing);
    zoom.onfinish = () => {
      if (zoom && zoom.playbackRate < 0) viewer.close();
    };
  }

  function reverseZoom() {
    zoom?.reverse();
    scrim?.reverse();
  }

  function dismiss(event: Event) {
    event.preventDefault();
    if (!zoom || prefersReducedMotion()) viewer.close();
    else if (zoom.playbackRate > 0) reverseZoom();
  }

  function closed() {
    if (viewer.open) return;
    zoom?.cancel();
    scrim?.cancel();
    zoom = undefined;
    scrim = undefined;
    enlarged = undefined;
  }

  function reprint(source: HTMLCanvasElement) {
    return (canvas: HTMLCanvasElement) => {
      canvas.getContext('2d')?.drawImage(source, 0, 0);
    };
  }

  async function exportPoster(action: 'download' | 'share') {
    if (!readyPrint || exporting) return;
    const print = readyPrint;
    const fileName = `replay-remastered-${report.year}-rank-${String(frontSong.rank).padStart(2, '0')}.png`;
    const shareTitle = report.year === REPORT_YEAR
      ? i18n.t('app.title')
      : `${i18n.t('app.title')} ${report.year}`;
    exporting = true;
    status = 'idle';
    const slow = setTimeout(() => (status = 'busy'), REVEAL_DELAY);
    try {
      const blob = print.png ?? await canvasToPngBlob(print.sign());
      clearTimeout(slow);
      status = 'idle';
      const result = action === 'share'
        ? await sharePosterBlob(blob, fileName, shareTitle)
        : downloadPosterBlob(blob, fileName);
      if (result.method === 'web-share') onReportAction('poster_share');
      if (result.method === 'download') onReportAction('poster_save');
      if (result.method === 'failed') {
        onReportAction({ event: 'poster_export_error', stage: result.stage, ...result.details });
        if (print === readyPrint) status = 'failed';
      }
    } catch (error) {
      clearTimeout(slow);
      onReportAction({ event: 'poster_export_error', stage: 'render', ...diagnostics('poster', error) });
      if (print === readyPrint) status = 'failed';
    } finally {
      exporting = false;
    }
  }
</script>

<section class="poster" class:demo aria-label={i18n.t('chapter.share-poster')}>
  {#if sides.canFlip}
    <LiquidLensSegmented bar="share-poster" options={editions} value={variant} ariaLabel={i18n.t('slide10.toggleAria')} onChange={chooseEdition} />
  {/if}

  <div class="preview">
    <div class="proof" use:tiltCard={{ maxDeg: 4 }} data-interactive>
      <div class="print" aria-busy={!drawn} style:--wipe="{WIPE_MS}ms" style:background-color={prints[0]?.layout.palette.bg}>
        {#each prints as print (print)}
          {@const phase = print.phase}
          {@const layout = print.layout}
          <div class="sheet" class:reverse={print.variant === 'a-front'} data-phase={phase} aria-hidden={print !== current} style:background-color={layout.palette.bg}>
            {#if phase === 'skeleton' || phase === 'drawn'}
              <PosterSkeleton shapes={layout.shapes} ink={layout.palette.textPrimary} settled={phase === 'drawn'} />
            {/if}
            <canvas {@attach paint(print)} width={POSTER_WIDTH} height={POSTER_HEIGHT} aria-label={layout.description}></canvas>
          </div>
        {/each}
      </div>
      <SleeveGlass />
      <button data-action="poster-enlarge" class="enlarge" type="button" aria-label={i18n.t('slide10.enlarge')} aria-haspopup="dialog" disabled={!readyPrint} onclick={enlarge}>
        <span class="zoom-icon">
          <GlassLens />
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
      </button>
    </div>
  </div>

  <dialog data-surface="dark" bind:this={viewer} aria-label={i18n.t('slide10.enlarge')} oncancel={dismiss} onclose={closed}>
    <button data-action="poster-close" class="dismiss" type="button" aria-label={i18n.t('common.close')} onclick={dismiss}>
      <span class="dismiss-icon">
        <GlassLens />
        <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
          <path d="M12 12l12 12m0-12L12 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      </span>
    </button>
    {#if enlarged}
      <div class="zoomed" bind:this={zoomed}>
        <canvas {@attach reprint(enlarged)} width={POSTER_WIDTH} height={POSTER_HEIGHT} aria-hidden={!!imageUrl} aria-label={current?.layout.description}></canvas>
        {#if imageUrl}
          <img src={imageUrl} alt={current?.layout.description ?? ''} width={POSTER_WIDTH} height={POSTER_HEIGHT} />
        {/if}
      </div>
      {#if readyPrint?.clippedText.length}
        <div class="transcript">
          {#each readyPrint.clippedText as line}
            <div>{line}</div>
          {/each}
        </div>
      {/if}
    {/if}
  </dialog>

  {#if demo}
    <button data-action="poster-connect" type="button" class="make-mine" data-interactive onclick={onConnectAppleMusic}>
      <GlassLens tone="light" prominent radius={24} />
      {i18n.t('landing.connect')}
    </button>
  {/if}

  <div class="actions" data-interactive>
    <button data-action="poster-save" type="button" data-interactive disabled={!readyPrint || exporting} onclick={() => exportPoster('download')}>
      <GlassLens tone={demo ? 'auto' : 'light'} prominent={!demo} radius={24} />
      {i18n.t('slide10.save')}
    </button>
    <button
      data-action="poster-share"
      type="button"
      class="share"
      data-interactive
      disabled={!readyPrint || exporting}
      onclick={() => exportPoster('share')}
    >
      <GlassLens radius={24} />
      <span>{i18n.t('slide10.share')}</span>
    </button>
  </div>

  <p role="status">{statusText}</p>

  <div class="navigation" data-interactive>
    <button data-action="rewatch" type="button" data-interactive onclick={onRestart}>
      <GlassLens />
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3.5 9a8.5 8.5 0 1 1 .5 7M3.5 3.5V9H9" />
      </svg>
      {i18n.t('slide10.rewatch')}
    </button>
    {#if !report.tierB && onOpenTierB}
      <button data-action="history-open" type="button" data-interactive aria-haspopup="dialog" onclick={onOpenTierB}>
        <GlassLens />
        {i18n.t('slide10.richerReport')}
      </button>
    {:else}
      <button data-action="home" type="button" data-interactive onclick={onBackToLanding}><GlassLens />{i18n.t('common.home')}</button>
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

  .proof {
    position: relative;
    width: min(100cqw, 56.25cqh);
    aspect-ratio: 9 / 16;
    border: 0;
    border-radius: 14px;
    box-shadow: 0 22px 54px -18px rgba(0, 0, 0, 0.34), 0 4px 14px -4px rgba(0, 0, 0, 0.14);
    transition: transform var(--dur-micro) var(--ease-tactile);
  }

  .poster:has(dialog[open]) .proof {
    visibility: hidden;
  }

  .enlarge {
    position: absolute;
    inset: 0;
    padding: 0;
    border-radius: inherit;
    cursor: zoom-in;
    -webkit-tap-highlight-color: transparent;
  }

  .zoom-icon {
    display: none;
  }

  .dismiss-icon,
  .zoom-icon {
    isolation: isolate;
    border-radius: 999px;
    color: var(--lg-ink);
  }

  @container (min-aspect-ratio: 3/4) and (min-width: 320px) {
    .enlarge:enabled .zoom-icon {
      display: grid;
      place-items: center;
      position: absolute;
      width: 32px;
      height: 32px;
      bottom: 0;
      left: calc(100% + 8px);
    }
  }

  dialog {
    box-sizing: border-box;
    width: 100%;
    height: 100dvh;
    max-width: none;
    max-height: none;
    padding: calc(48px + env(safe-area-inset-top)) env(safe-area-inset-right) calc(8px + env(safe-area-inset-bottom)) env(safe-area-inset-left);
    margin: 0;
    border: 0;
    background: #000;
  }

  dialog[open] {
    display: grid;
    place-items: center;
    container-type: size;
  }

  dialog:has(.transcript) .zoomed {
    width: min(100cqw, 42cqh, 1080px);
  }

  .transcript {
    position: relative;
    width: min(92%, 550px);
    max-height: 20cqh;
    padding-block: 8px;
    overflow: auto;
    overflow-wrap: anywhere;
    font-size: 14px;
    color: #fff;
    line-height: 1.45;
  }

  dialog::backdrop {
    background: transparent;
  }

  .dismiss {
    position: absolute;
    inset: 0;
    cursor: zoom-out;
  }

  .dismiss-icon {
    position: absolute;
    display: grid;
    right: calc(10px + env(safe-area-inset-right));
    top: calc(6px + env(safe-area-inset-top));
  }

  .dismiss:focus-visible {
    outline: none;
  }

  .dismiss:focus-visible .dismiss-icon {
    outline: 2px solid white;
    border-radius: 50%;
  }

  .zoomed {
    position: relative;
    width: min(100cqw, 56.25cqh, 1080px);
  }

  .zoomed canvas, .zoomed img {
    display: block;
    width: 100%;
    height: auto;
  }

  .zoomed img {
    position: absolute;
    inset: 0;
    -webkit-touch-callout: default;
  }

  .print {
    position: absolute;
    inset: 0;
    clip-path: inset(0 round 14px);
  }

  .sheet {
    position: absolute;
    inset: 0;
  }

  .sheet + .sheet {
    --hidden: inset(0 0 0 100%);
    clip-path: inset(0);
    transition: clip-path var(--wipe) var(--ease-editorial);
  }

  .sheet + .sheet.reverse {
    --hidden: inset(0 100% 0 0);
  }

  .sheet + .sheet:is([data-phase='pending'], [aria-hidden='true']) {
    clip-path: var(--hidden);
  }

  .sheet canvas {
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

  @media (prefers-reduced-motion: reduce) {
    .print,
    .print .sheet,
    .sheet canvas {
      transition: none;
    }
  }

  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .proof::after {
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

    .proof:hover::after {
      opacity: 1;
    }
  }

  .actions {
    width: min(100%, 342px);
    gap: 12px;
  }

  .actions button {
    position: relative;
    isolation: isolate;
    flex: 1;
    padding: 4px;
    font-weight: 500;
    color: var(--text-primary);
    border: 0;
    border-radius: 24px;
    transition: opacity 200ms var(--ease-editorial), transform 200ms var(--ease-tactile), var(--glass-color-transition);
  }

  .actions button:disabled {
    transition-delay: 150ms;
  }

  .make-mine, .poster:not(.demo) .actions button:first-child {
    color: var(--lg-ink);
  }

  .make-mine {
    position: relative;
    isolation: isolate;
    width: min(100%, 342px);
    border-radius: 24px;
    font-weight: 500;
    font-size: 16px;
    margin-bottom: 10px;
  }

  .navigation {
    width: min(100%, 342px);
    align-items: center;
    gap: clamp(14px, 5vw, 24px);
    margin-top: 8px;
  }

  p {
    margin: 6px 0 0;
    font-size: 12px;
    line-height: 18px;
    color: var(--text-secondary);
    text-align: center;
  }

  .navigation button {
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 6px 14px;
    font-size: 13px;
    text-wrap: balance;
    border-radius: 999px;
    color: var(--lg-ink);
  }

  .navigation button:first-child {
    flex: none;
  }

  .navigation button:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-color: var(--border);
  }

  @media (min-width: 425px) and (max-height: 500px) {
    .poster {
      height: max(184px, calc(100dvh - 124px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));
      display: grid;
      grid-template-columns: 34% 1fr;
      grid-template-rows: repeat(5, auto);
      gap: 6px 14px;
      align-content: center;
      justify-items: center;
    }

    .preview {
      grid-area: 1 / 1 / -1;
      height: 100%;
      margin-block: 0;
    }

    .enlarge .zoom-icon, .enlarge:enabled .zoom-icon, p:empty {
      display: none;
    }

    .poster :global(.lens-opt) {
      padding-inline: 7px;
    }

    .actions {
      gap: 6px;
    }

    .make-mine {
      margin: 0;
      font-size: 15px;
    }

    .navigation button {
      padding-inline: 10px;
      font-size: 12px;
    }
  }

  @media (min-width: 720px) {
    .poster {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-rows: 1fr repeat(3, auto) 1fr;
      gap: 14px 24px;
      justify-items: center;
    }

    .preview {
      grid-area: 1 / 1 / -1 / 2;
      height: 100%;
      margin-block: 0;
    }

    .poster :global(.lens-seg) {
      align-self: end;
    }

    .navigation {
      align-self: start;
    }

    .make-mine {
      margin: 0;
    }

    @media (max-height: 520px) {
      .poster {
        row-gap: 6px;
      }
    }
  }
</style>
