<script lang="ts">
  import type { PosterVariant, ReplayReport } from '../../types';
  import { tiltCard } from '../../motion/transition';
  import { POSTER_HEIGHT, POSTER_WIDTH, posterSides, posterText, renderSharePoster } from '../../poster/render-poster';
  import { downloadPosterPng, sharePosterPng } from '../../poster/share';
  import { liquidGlass } from '../../ui/liquid-glass';

  interface Props {
    report: ReplayReport;
    onRestart?: () => void;
    onBackToLanding?: () => void;
  }

  let { report, onRestart, onBackToLanding }: Props = $props();
  const editions = [
    { value: 'a-front', label: 'A 在前' },
    { value: 'b-front', label: 'B 在前' },
  ] as const;

  let variant = $state<PosterVariant>('a-front');
  const sides = $derived(posterSides(report));
  const preview = $derived({ report, variant: sides.canFlip ? variant : 'a-front' } as const);
  const description = $derived(posterText([
    report.year, report.portrait.verdict.title || report.identity.label,
    sides.a.name, sides.a.artistName, sides.b?.name, sides.b?.artistName,
  ].filter(Boolean).join(' ')));
  let readyCanvas = $state<HTMLCanvasElement>();
  let exporting = $state(false);
  let status = $state('');

  function draw(canvas: HTMLCanvasElement) {
    let active = true;
    readyCanvas = undefined;
    status = '正在生成海报…';
    renderSharePoster(canvas, preview.report, preview.variant).then(() => {
      if (!active) return;
      readyCanvas = canvas;
      status = '';
    }).catch(() => {
      if (active) status = '海报生成失败';
    });
    return () => { active = false; };
  }

  async function exportPoster(action: 'download' | 'share') {
    if (!readyCanvas || exporting) return;
    const canvas = readyCanvas;
    const fileName = `replay-rewritten-${report.year}-${preview.variant}.png`;
    exporting = true;
    status = '正在准备图片…';
    try {
      const result = action === 'share'
        ? await sharePosterPng(canvas, fileName, `Replay, Rewritten ${report.year}`)
        : await downloadPosterPng(canvas, fileName);
      if (canvas !== readyCanvas) return;
      if (result.method === 'cancelled') status = '已取消分享';
      else if (result.method === 'web-share') status = '已分享';
      else status = action === 'download' ? '已开始下载' : '此浏览器不支持分享，已开始下载';
    } catch {
      if (canvas === readyCanvas) status = '导出失败，请重试';
    } finally {
      exporting = false;
    }
  }
</script>

<section class="poster" aria-label="年度分享海报">
  {#if sides.canFlip}
    <div class="editions" role="group" aria-label="正面封面" data-interactive use:liquidGlass={{ variant: 'control' }}>
      <span class="seg-thumb" aria-hidden="true" style={`transform: translate3d(${variant === 'b-front' ? '100%' : '0%'}, 0, 0)`}></span>
      {#each editions as edition}
        <button
          type="button"
          data-interactive
          aria-pressed={variant === edition.value}
          disabled={exporting}
          onclick={() => variant = edition.value}
        >{edition.label}</button>
      {/each}
    </div>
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
      保存图片
    </button>
    <button
      type="button"
      class="share"
      data-interactive
      disabled={!readyCanvas || exporting}
      onclick={() => exportPoster('share')}
      use:liquidGlass={{ variant: 'control' }}
    >
      <span>系统分享</span>
    </button>
  </div>

  <p role="status">{status}</p>

  <div class="navigation" data-interactive>
    <button type="button" data-interactive onclick={onRestart}>重看</button>
    <button type="button" data-interactive onclick={onBackToLanding}>回到首页</button>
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

  .editions {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 3px;
    border-radius: 999px;
    background: transparent;
  }

  .editions > .seg-thumb {
    grid-row: 1;
    grid-column: 1;
    align-self: stretch;
    border-radius: 999px;
    background: var(--text-primary);
    box-shadow:
      0 3px 10px -3px rgba(0, 0, 0, 0.4),
      inset 0 1px 0 rgba(255, 255, 255, 0.38),
      inset 0 0 0 0.5px rgba(255, 255, 255, 0.24);
    pointer-events: none;
    will-change: transform;
    transition: transform 340ms cubic-bezier(0.32, 1.15, 0.48, 1);
  }

  .editions button {
    grid-row: 1;
    min-width: 96px;
    min-height: 38px;
    border-radius: 999px;
    font-weight: 500;
    letter-spacing: 0.08em;
    color: var(--text-primary);
    transition:
      color 260ms ease,
      opacity 160ms ease;
  }

  .editions button:first-of-type {
    grid-column: 1;
  }

  .editions button:last-of-type {
    grid-column: 2;
  }

  .editions button:active {
    opacity: 0.72;
  }

  .editions [aria-pressed='true'] {
    color: var(--bg);
  }

  @media (prefers-reduced-motion: reduce) {
    .editions > .seg-thumb,
    .editions button {
      transition: none;
    }
  }

  .editions button:focus-visible {
    outline-offset: -3px;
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
    box-shadow: 0 16px 32px -10px rgb(0 0 0 / 32%), 0 0 0 1px var(--border);
    transition: transform var(--dur-micro) var(--ease-tactile);
  }

  canvas {
    display: block;
    width: 100%;
    height: auto;
  }

  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .print::after {
      content: '';
      position: absolute;
      inset: 0;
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
    border: 1px solid currentColor;
    border-radius: 24px;
  }

  .actions button:first-child {
    color: var(--bg);
    background: var(--text-primary);
    border-color: var(--text-primary);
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
