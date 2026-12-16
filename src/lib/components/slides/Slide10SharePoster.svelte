<script lang="ts">
  import type { PosterVariant, ReplayReport } from '../../types';
  import { POSTER_HEIGHT, POSTER_WIDTH, renderSharePoster } from '../../poster/render-poster';
  import { downloadPosterPng, sharePosterPng } from '../../poster/share';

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
  let preview = $derived({ report, variant });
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
      status = `${POSTER_WIDTH} × ${POSTER_HEIGHT}  ·  PNG`;
    }).catch(() => {
      if (active) status = '海报生成失败，请切换版式重试';
    });
    return () => { active = false; };
  }

  async function exportPoster(action: 'download' | 'share') {
    if (!readyCanvas || exporting) return;
    const canvas = readyCanvas;
    const fileName = `replay-rewritten-${report.year}-${variant}.png`;
    exporting = true;
    status = '正在导出 PNG…';
    try {
      const result = action === 'share'
        ? await sharePosterPng(canvas, fileName, `Replay, Rewritten · ${report.year}`)
        : await downloadPosterPng(canvas, fileName);
      if (canvas !== readyCanvas) return;
      if (result.cancelled) status = '已取消分享';
      else if (result.method === 'web-share') status = '已完成系统分享';
      else status = action === 'download' ? '已开始下载' : '此浏览器不支持文件分享，已开始下载';
    } catch {
      if (canvas === readyCanvas) status = '导出失败，请重试';
    } finally {
      exporting = false;
    }
  }
</script>

<section class="poster" aria-label="年度分享海报">
  <div class="editions" role="group" aria-label="海报版式" data-interactive>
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

  <div class="preview">
    {#key preview}
      <canvas
        {@attach draw}
        width={POSTER_WIDTH}
        height={POSTER_HEIGHT}
        aria-label="{report.year} 年度海报，{report.identity.label}"
      ></canvas>
    {/key}
  </div>

  <div class="actions" data-interactive>
    <button type="button" data-interactive disabled={!readyCanvas || exporting} onclick={() => exportPoster('download')}>
      下载 9:16 海报 PNG
    </button>
    <button type="button" data-interactive disabled={!readyCanvas || exporting} onclick={() => exportPoster('share')}>
      系统分享 / 存入相册
    </button>
  </div>

  <p role="status">{status}</p>

  <div class="navigation" data-interactive>
    <button type="button" data-interactive onclick={onRestart}>重看故事</button>
    <button type="button" data-interactive onclick={onBackToLanding}>返回首页</button>
  </div>
</section>

<style>
  .poster {
    width: 100%;
    max-width: var(--stage-max-width);
    height: max(360px, calc(100dvh - 200px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));
    max-height: 100%;
    margin-inline: auto;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto auto;
    font-family: var(--font-ui);
    color: var(--text-primary);
  }

  .editions, .navigation, .actions {
    display: flex;
    justify-content: center;
    gap: 12px;
  }

  button {
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    font-size: 14px;
    min-height: 44px;
    padding: 0 12px;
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

  .editions button {
    letter-spacing: 0.12em;
    border-bottom: 2px solid transparent;
  }

  .editions [aria-pressed='true'] {
    border-color: currentColor;
    color: var(--text-primary);
  }

  .preview {
    container-type: size;
    display: grid;
    place-items: center;
    margin-block: clamp(8px, 2dvh, 20px);
  }

  canvas {
    width: min(100%, 56.25cqh);
    height: auto;
    aspect-ratio: 9 / 16;
    filter: drop-shadow(0 6px 12px rgb(0 0 0 / 22%));
  }

  .actions button {
    flex: 1;
    padding: 4px;
    font-size: clamp(12px, 3.5vw, 14px);
    font-weight: 500;
    color: var(--text-primary);
    border: 1px solid currentColor;
    border-radius: 4px;
  }

  .actions button:first-child {
    color: var(--bg);
    background: var(--text-primary);
    border-color: var(--text-primary);
  }

  p {
    margin: 10px 0 0;
    font: 12px/18px var(--font-mono);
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
