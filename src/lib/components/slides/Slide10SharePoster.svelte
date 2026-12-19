<script lang="ts">
  import type { PosterVariant, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette } from '../../color';
  import { tiltCard } from '../../motion/transition';
  import { POSTER_HEIGHT, POSTER_WIDTH, posterSides, posterText, renderSharePoster } from '../../poster/render-poster';
  import { downloadPosterPng, sharePosterPng } from '../../poster/share';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { i18n } from '../../i18n/store.svelte';

  interface Props {
    report: ReplayReport;
    onRestart?: () => void;
    onBackToLanding?: () => void;
    onOpenTierB?: () => void;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onRestart, onBackToLanding, onOpenTierB, onTintOverride }: Props = $props();
  const editions = $derived<Array<{ value: PosterVariant; label: string }>>([
    { value: 'a-front', label: i18n.t('slide10.aFront') },
    { value: 'b-front', label: i18n.t('slide10.bFront') },
  ]);

  let variant = $state<PosterVariant>('a-front');
  const sides = $derived(posterSides(report));
  const preview = $derived({ report, variant: sides.canFlip ? variant : 'a-front' } as const);

  $effect(() => {
    const frontSong = preview.variant === 'b-front' && sides.b ? sides.b : sides.a;
    onTintOverride?.(buildSlidePalette(frontSong.artwork));
  });

  $effect(() => () => onTintOverride?.(null));
  const description = $derived(posterText([
    report.year, report.portrait.verdict.title || report.identity.label,
    sides.a.name, sides.a.artistName, sides.b?.name, sides.b?.artistName,
  ].filter(Boolean).join(' ')));
  let readyCanvas = $state<HTMLCanvasElement>();
  let exporting = $state(false);
  let status = $state<'idle' | 'busy' | 'failed'>('idle');
  const statusText = $derived(
    status === 'busy' ? i18n.t('slide10.saving') : status === 'failed' ? i18n.t('common.retry') : '',
  );

  function draw(canvas: HTMLCanvasElement) {
    void i18n.locale;
    let active = true;
    readyCanvas = undefined;
    status = 'busy';
    renderSharePoster(canvas, preview.report, preview.variant).then(() => {
      if (!active) return;
      readyCanvas = canvas;
      status = 'idle';
    }).catch(() => {
      if (active) status = 'failed';
    });
    return () => { active = false; };
  }

  function chooseEdition(value: string) {
    const next = editions.find((edition) => edition.value === value);
    if (next && !exporting) variant = next.value;
  }

  async function exportPoster(action: 'download' | 'share') {
    if (!readyCanvas || exporting) return;
    const canvas = readyCanvas;
    const fileName = `replay-rewritten-${report.year}-${preview.variant}.png`;
    exporting = true;
    status = 'busy';
    try {
      if (action === 'share') await sharePosterPng(canvas, fileName, `${i18n.t('app.title')} ${report.year}`);
      else await downloadPosterPng(canvas, fileName);
      if (canvas === readyCanvas) status = 'idle';
    } catch {
      if (canvas === readyCanvas) status = 'failed';
    } finally {
      exporting = false;
    }
  }
</script>

<section class="poster" aria-label={i18n.t('chapter.share-poster')}>
  {#if sides.canFlip}
    <LiquidLensSegmented options={editions} value={variant} ariaLabel={i18n.t('slide10.toggleAria')} onChange={chooseEdition} />
  {/if}

  <div class="preview">
    <div class="print" use:tiltCard={{ maxDeg: 4 }} data-interactive>
      {#key preview}
        <canvas
          {@attach draw}
          width={POSTER_WIDTH}
          height={POSTER_HEIGHT}
          aria-label={description}
        ></canvas>
      {/key}
    </div>
  </div>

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
    {#if !report.tierB && onOpenTierB}
      <button type="button" data-interactive onclick={onOpenTierB}>{i18n.t('slide10.richerReport')}</button>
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
    overflow: hidden;
    box-shadow: 0 22px 54px -18px rgba(0, 0, 0, 0.34), 0 4px 14px -4px rgba(0, 0, 0, 0.14);
    transition: transform var(--dur-micro) var(--ease-tactile);
  }

  canvas {
    display: block;
    width: 100%;
    height: auto;
    border-radius: inherit;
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
  }

  .actions button:first-child {
    color: var(--bg);
    background: var(--text-primary);
  }

  .actions .share {
    border: 0;
    background: transparent;
    transition: transform 200ms var(--ease-tactile);
  }

  .actions .share:active {
    transform: scale(0.96);
  }

  p {
    margin: 6px 0 0;
    min-height: 18px;
    font-size: 12px;
    line-height: 18px;
    color: var(--text-secondary);
    text-align: center;
  }

  .navigation button {
    font-size: 13px;
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-color: var(--border);
  }
</style>
