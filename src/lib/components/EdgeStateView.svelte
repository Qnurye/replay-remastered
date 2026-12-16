<script lang="ts">
  import type { ReportState } from '../types';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';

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
      title: 'Apple Music 这会儿没应声。',
      line: '允许弹出窗口后再试一次。',
      retry: true,
      accent: '#7e8f99',
    },
    network: {
      title: '网断了一下，歌单没取回来。',
      line: '换个网络再试，或先翻一张示例。',
      retry: true,
      accent: '#5b6b7f',
    },
    'no-developer-token': {
      title: '当前版本仅开放示例。',
      line: '三位示例听众，已经在唱片架上等你。',
      retry: false,
      accent: '#b8862f',
    },
  };

  const copy = $derived(
    state.kind === 'empty'
      ? { title: `${state.year} 的歌单还空着。`, line: '多听几首再回来，先翻一张示例也行。', retry: false, accent: '#8a8178' }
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
      <button type="button" class="secondary" onclick={onRetry}>再试一次</button>
    {/if}
    <button type="button" class="link" onclick={onBackToLanding}>回到首页</button>
  </div>

  <footer class="colophon">仅在本机计算 · 与 Apple 无关</footer>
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
    padding: calc(env(safe-area-inset-top) + 8px) 24px calc(env(safe-area-inset-bottom) + 16px);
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
    margin-top: 14vh;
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
    min-height: 48px;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 15px;
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .primary {
    border: 0;
    background: var(--text-primary);
    color: #11100f;
  }

  .secondary {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text-primary);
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

  .colophon {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.06em;
    text-align: center;
    color: var(--text-muted);
  }
</style>
