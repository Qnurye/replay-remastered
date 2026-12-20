<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import type { ReportAction } from '../../metrics';
  import type { PosterVariant, ReplayReport, SlidePalette } from '../../types';
  import type { Locale } from '../../i18n';
  import { buildSlidePalette } from '../../color';
  import { createImageLoader } from '../../poster/images';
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
  import { diagnostics } from '../../diagnostics';
  import { canvasToPngBlob, downloadPosterBlob, sharePosterBlob } from '../../poster/share';
  import { liquidGlass } from '../../ui/liquid-glass';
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
  const frontSong = $derived(preview.variant === 'b-front' && sides.b ? sides.b : sides.a);

  $effect(() => {
    onTintOverride?.(buildSlidePalette(frontSong.artwork));
  });

  $effect(() => () => onTintOverride?.(null));

  let prints = $state.raw<PosterPrint[]>([]);
  let phases = $state<Record<number, PrintPhase>>({});
  const loadImage = createImageLoader();
  let serial = 0;
  const current = $derived(prints.at(-1));
  const drawn = $derived(current !== undefined && (phases[current.id] === 'quick' || phases[current.id] === 'drawn'));
  let readyPrint = $state.raw<{ canvas: HTMLCanvasElement; png: Blob | null; clippedText: string[] }>();
  let viewer: HTMLDialogElement;
  let imageUrl = $state<string>();

  $effect(() => {
    if (imageUrl) return interactions()?.overlay('poster-preview');
  });
  onDestroy(releaseImage);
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
    readyPrint = undefined;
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
      renderSharePoster(canvas, print.report, print.variant, print.locale, loadImage).then(async clippedText => {
        if (!latest()) return;
        clearTimeout(reveal);
        phases[print.id] = phases[print.id] === 'skeleton' ? 'drawn' : 'quick';
        setTimeout(() => retire(print.id), CROSSFADE);
        const png = await canvasToPngBlob(canvas).catch(() => null);
        if (latest()) readyPrint = { canvas, png, clippedText };
      }).catch(error => {
        if (!latest()) return;
        clearTimeout(reveal);
        phases[print.id] = 'skeleton';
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
    if (!readyPrint?.png || viewer.open) return;
    imageUrl = URL.createObjectURL(readyPrint.png);
    viewer.showModal();
  }

  function releaseImage() {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = undefined;
  }

  async function exportPoster(action: 'download' | 'share') {
    if (!readyPrint || exporting) return;
    const print = readyPrint;
    const fileName = `replay-remastered-${report.year}-rank-${String(frontSong.rank).padStart(2, '0')}.png`;
    const shareTitle = report.year === REPORT_YEAR
      ? i18n.t('app.title')
      : `${i18n.t('app.title')} · ${report.year}`;
    exporting = true;
    status = 'idle';
    const slow = setTimeout(() => (status = 'busy'), REVEAL_DELAY);
    try {
      const blob = print.png ?? await canvasToPngBlob(print.canvas);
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
      <div class="print" aria-busy={!drawn} style:background-color={prints[0]?.palette.bg}>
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
      <button data-action="poster-enlarge" class="enlarge" type="button" aria-label={i18n.t('slide10.enlarge')} aria-haspopup="dialog" disabled={!readyPrint?.png} onclick={enlarge}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>
  </div>

  <dialog bind:this={viewer} aria-label={i18n.t('slide10.enlarge')} onclose={releaseImage}>
    <button data-action="poster-close" class="dismiss" type="button" aria-label={i18n.t('common.close')} onclick={() => viewer.close()}>
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="18" fill="white" fill-opacity=".14" />
        <path d="M12 12l12 12m0-12L12 24" stroke="white" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>
    {#if imageUrl}
      <img src={imageUrl} width={POSTER_WIDTH} height={POSTER_HEIGHT} alt={current?.description ?? ''} />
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
      {i18n.t('landing.connect')}
    </button>
  {/if}

  <div class="actions" data-interactive>
    <button data-action="poster-save" type="button" data-interactive disabled={!readyPrint || exporting} onclick={() => exportPoster('download')}>
      {i18n.t('slide10.save')}
    </button>
    <button
      data-action="poster-share"
      type="button"
      class="share"
      data-interactive
      disabled={!readyPrint || exporting}
      onclick={() => exportPoster('share')}
      use:liquidGlass={{ variant: 'control' }}
    >
      <span>{i18n.t('slide10.share')}</span>
    </button>
  </div>

  <p role="status">{statusText}</p>

  <div class="navigation" data-interactive>
    <button data-action="rewatch" type="button" data-interactive onclick={onRestart}>{i18n.t('slide10.rewatch')}</button>
    {#if !report.tierB && onOpenTierB}
      <button data-action="history-open" type="button" data-interactive aria-haspopup="dialog" onclick={onOpenTierB}>
        {i18n.t('slide10.richerReport')}
      </button>
    {:else}
      <button data-action="home" type="button" data-interactive onclick={onBackToLanding}>{i18n.t('common.home')}</button>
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

  .enlarge {
    position: absolute;
    inset: 0;
    padding: 0;
    border-radius: inherit;
    cursor: zoom-in;
    -webkit-tap-highlight-color: transparent;
  }

  .enlarge svg {
    display: none;
  }

  @container (min-aspect-ratio: 2/3) {
    .enlarge:enabled svg {
      display: block;
      position: absolute;
      bottom: 2px;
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
    background: transparent;
  }

  dialog[open] {
    display: grid;
    place-items: center;
    container-type: size;
  }

  dialog:has(.transcript) img {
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
    background: rgb(0 0 0 / 92%);
  }

  .dismiss {
    position: absolute;
    inset: 0;
    cursor: zoom-out;
  }

  .dismiss svg {
    position: absolute;
    right: calc(10px + env(safe-area-inset-right));
    top: calc(6px + env(safe-area-inset-top));
  }

  .dismiss:focus-visible {
    outline: none;
  }

  .dismiss:focus-visible svg {
    outline: 2px solid white;
    border-radius: 50%;
  }

  dialog img {
    position: relative;
    display: block;
    width: min(100cqw, 56.25cqh, 1080px);
    height: auto;
    -webkit-touch-callout: default;
  }

  @media (prefers-reduced-motion: no-preference) {
    dialog[open] img {
      animation: enlarge-print 240ms var(--ease-editorial);
    }
  }

  @keyframes enlarge-print {
    from { opacity: 0; transform: scale(.92); }
    to { opacity: 1; transform: scale(1); }
  }

  .print {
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

    .enlarge svg, .enlarge:enabled svg, p:empty {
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
      padding-inline: 5px;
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
