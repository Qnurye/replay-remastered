<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import type { TierBEnrichment } from '../types';

  interface Props {
    open: boolean;
    existing: TierBEnrichment | null;
    isParsing: boolean;
    errorMessage: string | null;
    onClose: () => void;
    onSelectFile: (file: File) => void;
    onLoadSampleCsv: () => void;
    onClearTierB: () => void;
  }

  let { open, existing, isParsing, errorMessage, onClose, onSelectFile, onLoadSampleCsv, onClearTierB }: Props =
    $props();

  const ACCEPT = '.zip,.csv,application/zip,text/csv';

  let isDragging = $state(false);
  let reducedMotion = $state(false);
  let closeButton = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  $effect(() => {
    if (open) closeButton?.focus();
  });

  function accept(file: File | undefined) {
    if (!file || isParsing) return;
    onSelectFile(file);
  }

  function handleInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    accept(input.files?.[0]);
    input.value = '';
  }

  function dropTarget(node: HTMLElement) {
    const over = (event: DragEvent) => {
      event.preventDefault();
      isDragging = true;
    };
    const leave = () => (isDragging = false);
    const drop = (event: DragEvent) => {
      event.preventDefault();
      isDragging = false;
      accept(event.dataTransfer?.files[0]);
    };
    node.addEventListener('dragover', over);
    node.addEventListener('dragleave', leave);
    node.addEventListener('drop', drop);
    return () => {
      node.removeEventListener('dragover', over);
      node.removeEventListener('dragleave', leave);
      node.removeEventListener('drop', drop);
    };
  }

  function handleKeydown(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }

  const sheetMotion = $derived({ y: reducedMotion ? 0 : 40, duration: reducedMotion ? 0 : 360, easing: cubicOut });
  const fadeMotion = $derived({ duration: reducedMotion ? 0 : 240 });
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="overlay" transition:fade={fadeMotion}>
    <button type="button" class="scrim" aria-label="关闭深度模式" tabindex="-1" onclick={onClose}></button>

    <div
      class="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tier-b-title"
      transition:fly={sheetMotion}
    >
      <header class="head">
        <p class="eyebrow">深度模式 · Tier B</p>
        <button type="button" class="close" bind:this={closeButton} onclick={onClose}>关闭</button>
      </header>

      <h2 class="title" id="tier-b-title">用你自己的隐私导出，补上分钟数</h2>
      <p class="lede">
        官方 Replay 接口不提供播放次数和收听时长。你可以在 privacy.apple.com 申请 Apple Media Services
        数据，约一周后收到 ZIP。拖进这里，我们只读取其中的
        <span class="file-name">Apple Music - Play History Daily Tracks.csv</span>。
      </p>

      <ol class="steps">
        <li><span class="tabular">01</span>在 privacy.apple.com 申请数据副本</li>
        <li><span class="tabular">02</span>下载 ZIP，或解压出其中的 CSV</li>
        <li><span class="tabular">03</span>拖入下方，文件在 Web Worker 中本地解析，不上传</li>
      </ol>

      <label class="drop" class:is-dragging={isDragging} class:is-busy={isParsing} {@attach dropTarget}>
        <input type="file" accept={ACCEPT} disabled={isParsing} onchange={handleInput} />
        <span class="drop-title">{isParsing ? '正在本地解析' : '拖入 ZIP 或 CSV，或点击选择文件'}</span>
        <span class="drop-hint">.zip · .csv</span>
      </label>

      <button type="button" class="sample" disabled={isParsing} onclick={onLoadSampleCsv}>
        载入示例 CSV 体验深度模式
      </button>

      {#if errorMessage}
        <p class="error" role="alert">{errorMessage}</p>
      {/if}

      {#if existing}
        <section class="existing" aria-label="已载入的深度数据">
          <div class="existing-head">
            <span class="existing-file">{existing.sourceFileName}</span>
            <button type="button" class="clear" onclick={onClearTierB}>移除</button>
          </div>
          <dl class="stats">
            <div>
              <dt>总分钟数</dt>
              <dd class="tabular">{existing.totalMinutes.toLocaleString('zh-CN')}</dd>
            </div>
            <div>
              <dt>最长连续</dt>
              <dd class="tabular">{existing.longestStreakDays} 天</dd>
            </div>
            <div>
              <dt>跳过率</dt>
              <dd class="tabular">{Math.round(existing.skipRate * 100)}%</dd>
            </div>
            <div>
              <dt>记录行数</dt>
              <dd class="tabular">{existing.rowCount.toLocaleString('zh-CN')}</dd>
            </div>
          </dl>
        </section>
      {/if}

      <p class="privacy">文件不会离开你的浏览器 · 与 Apple 无关</p>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }

  .scrim {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: rgba(8, 7, 6, 0.62);
    backdrop-filter: blur(6px);
    cursor: default;
  }

  .sheet {
    --bg: #161412;
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #857c72;
    --border: rgba(241, 235, 226, 0.14);
    --accent: #d9a066;

    position: relative;
    width: 100%;
    max-width: var(--stage-max-width);
    max-height: 92dvh;
    overflow-y: auto;
    padding: 18px 24px calc(env(safe-area-inset-bottom) + 20px);
    display: flex;
    flex-direction: column;
    gap: 16px;
    border-top: 1px solid var(--border);
    background: var(--bg);
    color: var(--text-primary);
  }

  @media (min-width: 560px) {
    .overlay {
      align-items: center;
    }

    .sheet {
      border: 1px solid var(--border);
      box-shadow: 0 40px 120px -30px rgba(0, 0, 0, 0.7);
    }
  }

  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .eyebrow {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.16em;
    color: var(--accent);
  }

  .close {
    padding: 4px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: none;
    font-family: var(--font-ui);
    font-size: 11px;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .close:hover,
  .close:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-muted);
    outline: none;
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 28px;
    line-height: 1.15;
  }

  .lede {
    margin: 0;
    font-size: 14px;
    line-height: 1.7;
    color: var(--text-secondary);
  }

  .file-name {
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--text-primary);
  }

  .steps {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .steps li {
    display: grid;
    grid-template-columns: 28px 1fr;
    padding: 8px 0;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
    color: var(--text-secondary);
  }

  .steps .tabular {
    font-size: 10px;
    line-height: 1.9;
    color: var(--text-muted);
  }

  .drop {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 26px 16px;
    border: 1px dashed var(--text-muted);
    text-align: center;
    cursor: pointer;
    transition:
      border-color 200ms ease,
      background-color 200ms ease;
  }

  .drop input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .drop:hover,
  .drop.is-dragging,
  .drop:has(input:focus-visible) {
    border-color: var(--accent);
    background: rgba(217, 160, 102, 0.06);
  }

  .drop.is-busy {
    cursor: progress;
    opacity: 0.7;
  }

  .drop-title {
    font-size: 14px;
  }

  .drop-hint {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-muted);
  }

  .sample {
    padding: 12px 16px;
    border: 1px solid var(--text-primary);
    border-radius: 2px;
    background: var(--text-primary);
    color: var(--bg);
    font-family: var(--font-ui);
    font-size: 13px;
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .sample:hover:not(:disabled),
  .sample:focus-visible {
    background: #ffffff;
    outline: none;
  }

  .sample:disabled {
    opacity: 0.5;
    cursor: progress;
  }

  .error {
    margin: 0;
    padding: 8px 0;
    border-top: 1px solid #b5574b;
    border-bottom: 1px solid #b5574b;
    font-size: 12px;
    line-height: 1.6;
    color: #e3a59b;
  }

  .existing {
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }

  .existing-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }

  .existing-file {
    min-width: 0;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .clear {
    padding: 0;
    border: 0;
    border-bottom: 1px solid var(--border);
    background: none;
    font-family: var(--font-ui);
    font-size: 11px;
    color: var(--text-muted);
    cursor: pointer;
  }

  .clear:hover,
  .clear:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin: 10px 0 0;
  }

  .stats dt {
    font-family: var(--font-ui);
    font-size: 9px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .stats dd {
    margin: 4px 0 0;
    font-size: 14px;
  }

  .privacy {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.04em;
    text-align: center;
    color: var(--text-muted);
  }
</style>
