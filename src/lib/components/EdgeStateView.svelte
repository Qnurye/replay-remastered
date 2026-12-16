<script lang="ts">
  import type { ReportState } from '../types';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import { liquidGlass } from '../ui/liquid-glass';

  type EdgeState = Extract<ReportState, { kind: 'empty' | 'error' }>;
  type ErrorCode = Extract<EdgeState, { kind: 'error' }>['code'];

  interface Props {
    state: EdgeState;
    onBackToLanding: () => void;
    onTryDemo: () => void;
    onRetry?: () => void;
  }

  let { state, onBackToLanding, onTryDemo, onRetry }: Props = $props();

  const ERROR_COPY: Record<ErrorCode, { title: string; line: string; retry: boolean; accent: string }> = {
    'auth-cancelled': {
      title: '已取消连接。',
      line: '想好了随时再连，先翻一张示例也行。',
      retry: true,
      accent: '#a4492f',
    },
    'auth-unavailable': {
      title: '暂时连不上 Apple Music。',
      line: '允许弹出窗口后再试一次。',
      retry: true,
      accent: '#7e8f99',
    },
    network: {
      title: '网络中断，没有取回歌单。',
      line: '换个网络再试，或先看示例。',
      retry: true,
      accent: '#5b6b7f',
    },
    'no-developer-token': {
      title: '当前版本仅开放示例。',
      line: '可以直接翻看三位示例听众的年度榜。',
      retry: false,
      accent: '#b8862f',
    },
  };

  const copy = $derived(
    state.kind === 'empty'
      ? { title: `${state.year} 的歌单还空着。`, line: '积累更多播放记录后再试，也可以先看示例。', retry: false, accent: '#8a8178' }
      : ERROR_COPY[state.code],
  );
  const showRetry = $derived(copy.retry && Boolean(onRetry));
  const palette = $derived(stagePalette(copy.accent));
</script>

<AmbientMesh {palette} />

<section class="edge">
  <header class="masthead">
    <span class="wordmark">Replay, Rewritten</span>
  </header>

  <div class="body" role="status">
    <span class="sleeve" aria-hidden="true"></span>
    <h1 class="title">{copy.title}</h1>
    <p class="line">{copy.line}</p>
  </div>

  <div class="actions">
    <button type="button" class="primary" onclick={onTryDemo}>翻开示例</button>
    {#if showRetry}
      <button type="button" class="secondary" use:liquidGlass={{ variant: 'control' }} onclick={onRetry}>
        <span class="secondary-label">再试一次</span>
      </button>
    {/if}
    <button type="button" class="link" onclick={onBackToLanding}>回到首页</button>
  </div>
</section>

<style>
  .edge {
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #968c80;
    --border: rgba(241, 235, 226, 0.14);

    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
    min-height: 100dvh;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 8px) clamp(16px, 5vw, 24px) calc(env(safe-area-inset-bottom) + 24px);
    display: flex;
    flex-direction: column;
    gap: 28px;
    color: var(--text-primary);
  }

  .masthead {
    display: flex;
    align-items: center;
    min-height: 48px;
  }

  .wordmark {
    font-family: var(--font-display);
    font-style: italic;
    font-size: 21px;
  }

  .body {
    margin-top: clamp(32px, 12dvh, 120px);
  }

  .sleeve {
    display: block;
    width: 72px;
    height: 72px;
    margin-bottom: 28px;
    border: 1px dashed var(--border);
    border-radius: 3px;
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(30px, 8.4vw, 38px);
    line-height: 1.18;
    text-wrap: balance;
  }

  .line {
    margin: 14px 0 0;
    font-size: 15px;
    line-height: 1.65;
    color: var(--text-secondary);
  }

  .actions {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .primary,
  .secondary {
    position: relative;
    min-height: 50px;
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 500;
    letter-spacing: 0.02em;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .primary {
    background: var(--text-primary);
    color: #11100f;
  }

  .secondary {
    background: transparent;
    color: var(--text-primary);
  }

  .primary:active,
  .secondary:active {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .primary:focus-visible,
  .secondary:focus-visible,
  .link:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .link {
    align-self: center;
    min-height: 44px;
    padding: 0 16px;
    border: 0;
    background: none;
    font-family: var(--font-ui);
    font-size: 13px;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .link:hover {
    color: var(--text-primary);
  }
</style>
