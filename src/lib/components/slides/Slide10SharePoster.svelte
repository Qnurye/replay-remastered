<script lang="ts">
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { flushSync, onMount, untrack } from 'svelte';
  import { fly } from 'svelte/transition';
  import type { ReportAction } from '../../metrics';
  import type { PosterVariant, ReplayReport, SlideTintHandler } from '../../types';
  import type { Locale } from '../../i18n';
  import { springValue } from '../../motion/spring-value.svelte';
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
  import PosterSavePreview from '../../poster/PosterSavePreview.svelte';
  import { beginExport, canvasToPngBlob, exportPoster } from '../../poster/share';
  import GlassLens from '../../ui/GlassLens.svelte';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { interactions } from '../../interactions';
  import { i18n } from '../../i18n/store.svelte';
  import { GITHUB_REPO, REPORT_YEAR } from '../../season';

  interface Props {
    report: ReplayReport;
    onRestart?: () => void;
    onBackToLanding?: () => void;
    onOpenTierB?: () => void;
    onConnectAppleMusic: () => void;
    onReportAction: (event: ReportAction) => void;
    onTintOverride?: SlideTintHandler;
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

  const SHARE_PAINT = {
    dark: { fill: '#000', ink: '#fff' },
    light: { fill: '#fff', ink: '#000' },
  } as const;
  const REVEAL_DELAY = 150;
  const wipe = springValue();

  let { report, onRestart, onBackToLanding, onOpenTierB, onConnectAppleMusic, onReportAction, onTintOverride }: Props = $props();
  const demo = $derived(report.source === 'demo');
  const sides = $derived(posterSides(report));
  onMount(() => onReportAction('report_end'));
  const editions = $derived<Array<{ value: PosterVariant; label: string }>>([
    { value: 'a-front', label: sides.a.rank === 1 ? i18n.t('slide10.coverOne') : i18n.t('pulse.annualRank', { rank: sides.a.rank }) },
    { value: 'b-front', label: i18n.t(report.analysis.sides.match === 'rank' ? 'slide10.alternateCover' : 'slide10.coverTwo') },
  ]);

  let variant = $state<PosterVariant>('a-front');
  const preview = $derived({ report, variant: sides.canFlip ? variant : 'a-front' } as const);
  let savePreview = $state.raw<{ blob: Blob; fileName: string }>();

  let prints = $state.raw<PosterPrint[]>([]);
  let current = $state.raw<PosterPrint>();
  const loadImage = createImageLoader();
  const shareTone = $derived((current?.layout.palette ?? report.sharePalette).isDark ? 'light' : 'dark');
  const drawn = $derived(current?.phase === 'quick' || current?.phase === 'drawn');
  const readyPrint = $derived(
    current?.report === report && current.variant === preview.variant && current.locale === i18n.locale
      ? current.ready : undefined,
  );
  let viewer: HTMLDialogElement;
  let zoomed = $state<HTMLDivElement>();
  let zoom: Animation | undefined;
  let scrim: Animation | undefined;
  let enlarged = $state.raw<HTMLCanvasElement>();
  let imageUrl = $state<string>();

  $effect(() => {
    if (current) onTintOverride?.(current.layout.palette, current.variant === 'b-front' ? sides.b : sides.a);
  });

  $effect(() => () => onTintOverride?.(null));

  $effect(() => {
    if (!enlarged) return;
    const close = interactions()?.overlay('poster-preview');
    let active = true;
    let url: string | undefined;
    void canvasToPngBlob(enlarged, () => active).then(blob => {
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
  let shareButton: HTMLButtonElement;
  let exporting = $state(false);
  let status = $state<'idle' | 'busy' | 'failed' | 'exported'>('idle');
  const showInvite = $derived(status === 'exported' && !savePreview);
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
    wipe.set(0);
    current = new PosterPrint(source, chosen, locale);
    prints = previous ? [previous, current] : [current];
  }

  $effect(() => {
    const active = current;
    if (!active || prints.length < 2 || !drawn) return;
    const target = active === prints[1] ? 1 : 0;
    wipe.to(target);
    if (wipe.current === target) prints = [active];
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
        const png = await canvasToPngBlob(sign(), () => live && print === current).catch(() => null);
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

  function dismissInvite() {
    status = 'idle';
    shareButton.focus({ preventScroll: true });
  }

  function reportExport(action: ReportAction) {
    if (action === 'poster_share' || action === 'poster_save') status = 'exported';
    onReportAction(action);
  }

  async function sharePoster() {
    if (!readyPrint || exporting) return;
    const print = readyPrint;
    const finish = beginExport('share', 'share-poster', 'final', reportExport);
    const fileName = `replay-remastered-${report.year}-share-poster.png`;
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
      const result = await exportPoster('share', blob, fileName, shareTitle, reportExport, finish);
      if (result === 'preview') savePreview = { blob, fileName };
      if (result === 'failed' && print === readyPrint) status = 'failed';
    } catch (error) {
      finish('failed');
      clearTimeout(slow);
      onReportAction({ event: 'poster_export_error', stage: 'render', ...diagnostics('poster', error) });
      if (print === readyPrint) status = 'failed';
    } finally {
      exporting = false;
    }
  }
</script>

<section class="poster" aria-label={i18n.t('chapter.share-poster')}>
  {#if sides.canFlip}
    <LiquidLensSegmented bar="share-poster" options={editions} value={variant} ariaLabel={i18n.t('slide10.toggleAria')} onChange={chooseEdition} />
  {/if}

  <div class="preview">
    <div class="proof" use:tiltCard={{ maxDeg: 4 }} data-interactive>
      <div class="print" aria-busy={!drawn} style:background-color={prints[0]?.layout.palette.bg}>
        {#each prints as print (print)}
          {@const phase = print.phase}
          {@const layout = print.layout}
          <div class="sheet" class:reverse={print.variant === 'a-front'} style:--hidden={print === prints[1] ? (1 - wipe.current) * 100 + '%' : undefined} data-phase={phase} aria-hidden={print !== current} style:background-color={layout.palette.bg}>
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
        <GlassLens tone="dark" />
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

  <div class="navigation" data-interactive>
    <button data-action="rewatch" class="icon" type="button" aria-label={i18n.t('slide10.rewatch')} title={i18n.t('slide10.rewatch')} onclick={onRestart}>
      <GlassLens />
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3.5 9a8.5 8.5 0 1 1 .5 7M3.5 3.5V9H9" />
      </svg>
    </button>
    <button
      bind:this={shareButton}
      data-action="poster-share"
      type="button"
      class="share"
      style:--lg-base={SHARE_PAINT[shareTone].fill}
      style:--lg-ink={SHARE_PAINT[shareTone].ink}
      aria-busy={exporting}
      disabled={!readyPrint || exporting}
      onclick={sharePoster}
    >
      <GlassLens tone={shareTone} prominent />
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 15V2.5m-4 4 4-4 4 4M8 10H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V12a2 2 0 0 0-2-2h-2" />
      </svg>
      {statusText || i18n.t('slide10.share')}
    </button>
    <button data-action="home" class="icon" type="button" aria-label={i18n.t('common.home')} title={i18n.t('common.home')} onclick={onBackToLanding}>
      <GlassLens />
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m2.5 11 8.2-7.1a2 2 0 0 1 2.6 0l8.2 7.1M5 9v10a1.5 1.5 0 0 0 1.5 1.5H10v-6h4v6h3.5A1.5 1.5 0 0 0 19 19V9" />
      </svg>
    </button>
  </div>
  <div class="poster-footer" data-interactive>
    {#if demo || (!report.tierB && onOpenTierB)}
      <div class="secondary-actions" inert={showInvite}>
        {#if demo}
          <button data-action="poster-connect" type="button" onclick={onConnectAppleMusic}>{i18n.t('landing.connect')}</button>
        {/if}
        {#if !report.tierB && onOpenTierB}
          <button data-action="history-open" type="button" aria-haspopup="dialog" onclick={onOpenTierB}>{i18n.t('slide10.richerReport')}</button>
        {/if}
      </div>
    {/if}
    <div class="feedback" role="status">
      {#if showInvite}
        <div class="invite" in:fly={{ y: 4, duration: prefersReducedMotion() ? 0 : 180 }}>
          <a data-action="github-star" href={GITHUB_REPO} target="_blank" rel="noopener noreferrer">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m12 2 3 6.4 7 .9-5.1 4.9 1.3 7L12 18l-6.2 3.2 1.3-7L2 9.3l7-.9Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
            </svg>
            <span>
              <span class="invite-prompt">{i18n.t('github.invite')}</span>
              {i18n.t('github.star')}
            </span>
          </a>
          <button data-action="github-dismiss" type="button" aria-label={i18n.t('common.close')} onclick={dismissInvite}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8m0-8-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      {/if}
    </div>
  </div>
</section>

{#if savePreview}
  <PosterSavePreview {...savePreview} screen="share-poster" label={i18n.t('chapter.share-poster')} onReportAction={reportExport} onClose={() => (savePreview = undefined)} />
{/if}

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

  button {
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    font-size: 14px;
    min-height: 44px;
    padding: 0 16px;
    cursor: pointer;
  }

  button:focus-visible,
  .invite a:focus-visible {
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
    border-radius: var(--radius-md);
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
    clip-path: inset(0 round var(--radius-md));
  }

  .sheet {
    position: absolute;
    inset: 0;
  }

  .sheet + .sheet {
    clip-path: inset(0 0 0 var(--hidden));
  }

  .sheet + .sheet.reverse {
    clip-path: inset(0 var(--hidden) 0 0);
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

  .poster-footer {
    flex: none;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    width: min(100%, 342px);
    min-height: 44px;
  }

  .poster-footer > * {
    grid-area: 1 / 1;
  }

  .secondary-actions[inert] {
    visibility: hidden;
  }

  .feedback:empty {
    display: none;
  }

  .invite {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 44px;
    align-items: center;
    border-radius: 18px;
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
  }

  .invite a {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 4px 0 4px 14px;
    border-radius: 18px;
    color: var(--text-primary);
    font: 600 13px/1.25 var(--font-ui);
    text-align: start;
    overflow-wrap: anywhere;
  }

  .invite a svg {
    flex: none;
  }

  .invite-prompt {
    display: block;
    color: var(--text-secondary);
    font: 500 12px/1.3 var(--font-ui);
  }

  .invite a:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .invite button {
    display: grid;
    place-items: center;
    padding: 0;
    border-radius: 50%;
  }

  .navigation {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) 44px;
    align-items: center;
    width: min(100%, 342px);
    gap: clamp(10px, 3.5vw, 14px);
  }

  .navigation button {
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-pill);
    color: var(--lg-ink);
    padding: 0;
    -webkit-tap-highlight-color: transparent;
  }

  .navigation .icon {
    width: 44px;
    height: 44px;
  }

  .navigation .share {
    min-height: 50px;
    gap: 8px;
    font-size: 16px;
    font-weight: 600;
  }

  .navigation .share::after {
    content: '';
    position: absolute;
    inset: 1px;
    z-index: -1;
    border-radius: inherit;
    background: var(--lg-base);
    pointer-events: none;
  }

  .secondary-actions {
    display: flex;
    justify-content: center;
    align-items: center;
    width: min(100%, 342px);
    gap: 12px;
  }

  .secondary-actions button {
    min-width: 0;
    padding: 4px 0;
    font: 500 13px/1.3 var(--font-ui);
    text-wrap: balance;
  }

  .secondary-actions button:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }

  @media (min-width: 720px), (min-width: 425px) and (max-height: 520px) {
    .poster {
      --preview-width: calc(50% - 12px);
      position: relative;
      box-sizing: border-box;
      justify-content: center;
      padding-left: calc(var(--preview-width) + 24px);
      gap: 14px;
    }

    .preview {
      position: absolute;
      inset: 0 auto 0 0;
      width: var(--preview-width);
      height: 100%;
      margin-block: 0;
    }
  }

  @media (min-width: 425px) and (max-height: 520px) {
    .poster {
      --preview-width: 34%;
      height: max(184px, calc(100dvh - 124px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));
      gap: 6px;
    }

    .enlarge .zoom-icon, .enlarge:enabled .zoom-icon { display: none; }
    .poster :global(.lens-opt) { padding-inline: 7px; }
    .invite-prompt { display: none; }
    .navigation .share { min-height: 44px; }
  }
</style>
