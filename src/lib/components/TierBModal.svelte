<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import type { TierBEnrichment } from '../types';
  import { liquidGlass } from '../ui/liquid-glass';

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

  const sheetMotion = $derived({ y: reducedMotion ? 0 : 40, opacity: 1, duration: reducedMotion ? 0 : 360, easing: cubicOut });
  const fadeMotion = $derived({ duration: reducedMotion ? 0 : 240 });
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="overlay">
    <button type="button" class="scrim" aria-label="关闭本机播放记录" tabindex="-1" onclick={onClose} transition:fade={fadeMotion}></button>

    <div
      class="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tier-b-title"
      transition:fly={sheetMotion}
    >
      <div class="sheet-glass" aria-hidden="true" use:liquidGlass={{ variant: 'sheet', radius: 30, tint: 74, blur: 16 }}></div>
      <span class="grabber" aria-hidden="true"></span>
      <header class="head">
        <p class="eyebrow">本机播放记录</p>
        <button
          type="button"
          class="close"
          aria-label="关闭"
          bind:this={closeButton}
          use:liquidGlass={{ variant: 'pill' }}
          onclick={onClose}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
          </svg>
        </button>
      </header>

      <div class="sheet-scroll">

        <h2 class="title" id="tier-b-title">导入隐私导出，补上播放时长</h2>
        <p class="lede">
          官方 Replay 接口不含播放次数与分钟数。这里只读取 Apple Media Services 导出包里的
          <span class="file-name">Apple Music - Play History Daily Tracks.csv</span>。
        </p>

        <ol class="steps">
          <li><span class="tabular">01</span>在 privacy.apple.com 申请数据副本，通常约一周送达</li>
          <li><span class="tabular">02</span>直接拖入下载的 ZIP，或解压出上述 CSV</li>
          <li><span class="tabular">03</span>全部解析都在本机完成，文件不上传</li>
        </ol>

        <label class="drop" class:is-dragging={isDragging} class:is-busy={isParsing} {@attach dropTarget}>
          <input type="file" accept={ACCEPT} disabled={isParsing} onchange={handleInput} />
          <span class="drop-title">{isParsing ? '正在本机解析' : '拖入 ZIP 或 CSV，或点击选择文件'}</span>
          <span class="drop-hint">.zip / .csv</span>
        </label>

        <button type="button" class="sample" disabled={isParsing} onclick={onLoadSampleCsv}>
          载入示例播放记录
        </button>

        {#if errorMessage}
          <p class="error" role="alert">{errorMessage}</p>
        {/if}

        {#if existing}
          <section class="existing" aria-label="已载入的播放记录">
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

        <p class="privacy">文件不离开本机，与 Apple 无关</p>
      </div>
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
    background: rgba(6, 5, 5, 0.48);
    cursor: default;
  }

  .sheet {
    --bg: #161412;
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #8f867b;
    --border: rgba(241, 235, 226, 0.14);
    --accent: #d9a066;

    position: relative;
    display: flex;
    flex-direction: column;
    width: min(calc(100% - 20px), calc(var(--stage-max-width) - 20px));
    max-height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 32px);
    margin: 0 10px calc(env(safe-area-inset-bottom) + 10px);
    overflow: hidden;
    border-radius: 30px;
    color: var(--text-primary);
    font-family: var(--font-ui);
  }

  @media (min-width: 560px) {
    .overlay {
      align-items: center;
    }
  }

  .sheet {
    isolation: isolate;
  }

  .sheet-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .sheet > :not(.sheet-glass) {
    position: relative;
    z-index: 1;
  }

  .grabber {
    display: block;
    flex-shrink: 0;
    width: 36px;
    height: 4.5px;
    margin: 6px auto 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 26%, transparent);
  }

  .head {
    display: flex;
    flex-shrink: 0;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 6px 14px 4px 20px;
  }

  .eyebrow {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--accent);
  }

  .close {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      color 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .close:hover {
    color: var(--text-primary);
  }

  .close:active {
    transform: scale(0.9);
    transition-duration: 90ms;
  }

  .close:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .sheet-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 4px 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .title {
    margin: 0 4px;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 26px;
    line-height: 1.18;
  }

  .lede {
    margin: 0 4px;
    font-size: 14px;
    line-height: 1.65;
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
    padding: 0 16px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .steps li {
    position: relative;
    display: grid;
    grid-template-columns: 28px 1fr;
    padding: 11px 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .steps li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: -16px;
    height: 1px;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    transform: scaleY(0.5);
    transform-origin: top;
  }

  .steps .tabular {
    font-size: 11px;
    line-height: 1.75;
    color: var(--text-muted);
  }

  .drop {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 24px 16px;
    border: 1px dashed color-mix(in srgb, var(--text-primary) 32%, transparent);
    border-radius: 16px;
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
    background-color: rgba(217, 160, 102, 0.08);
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
    font-size: 11px;
    color: var(--text-muted);
  }

  .sample {
    min-height: 50px;
    padding: 0 16px;
    border: 0;
    border-radius: 999px;
    background: var(--text-primary);
    color: var(--bg);
    font-family: var(--font-ui);
    font-size: 15px;
    font-weight: 500;
    letter-spacing: 0.02em;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .sample:hover:not(:disabled),
  .sample:focus-visible {
    background-color: #ffffff;
    outline: none;
  }

  .sample:active:not(:disabled) {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .sample:disabled {
    opacity: 0.5;
    cursor: progress;
  }

  .error {
    margin: 0;
    padding: 10px 14px;
    border-radius: 14px;
    background: rgba(181, 87, 75, 0.16);
    font-size: 12px;
    line-height: 1.6;
    color: #e8aea4;
  }

  .existing {
    padding: 12px 16px 14px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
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
    min-height: 32px;
    padding: 0 4px;
    border: 0;
    background: none;
    font-family: var(--font-ui);
    font-size: 13px;
    color: #ff8a7a;
    cursor: pointer;
  }

  .clear:hover,
  .clear:focus-visible {
    color: #ffb1a5;
    outline: none;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin: 8px 0 0;
  }

  .stats dt {
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .stats dd {
    margin: 4px 0 0;
    font-size: 14px;
  }

  .privacy {
    margin: 0;
    font-size: 11px;
    letter-spacing: 0.02em;
    text-align: center;
    color: var(--text-muted);
  }
</style>
