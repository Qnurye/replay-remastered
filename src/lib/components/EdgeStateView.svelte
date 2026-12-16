<script lang="ts">
  import type { ReportState } from '../types';

  type EdgeState = Extract<ReportState, { kind: 'empty' | 'error' }>;

  interface Props {
    state: EdgeState;
    onBackToLanding: () => void;
    onTryDemo: () => void;
    onRetry?: () => void;
  }

  let { state, onBackToLanding, onTryDemo, onRetry }: Props = $props();

  const ERROR_COPY = {
    'auth-cancelled': { eyebrow: '授权未完成', title: '你关闭了 Apple Music 授权窗口' },
    'auth-unavailable': { eyebrow: '授权不可用', title: '暂时无法连接 Apple Music' },
    network: { eyebrow: '网络', title: '没能取回你的年度数据' },
    'no-developer-token': { eyebrow: '本地演示模式', title: '这个环境还没有配置 developer token' },
  } as const;

  const copy = $derived(
    state.kind === 'empty'
      ? { eyebrow: '空状态', title: `${state.year} 年还没有可以讲述的 Replay` }
      : ERROR_COPY[state.code],
  );
  const code = $derived(state.kind === 'empty' ? `EMPTY ${state.year}` : state.code.toUpperCase());
</script>

<section class="edge">
  <header class="masthead">
    <span class="imprint">Replay, Rewritten</span>
    <span class="tabular code">{code}</span>
  </header>

  <div class="body">
    <p class="eyebrow">{copy.eyebrow}</p>
    <h1 class="title">{copy.title}</h1>
    <p class="message">{state.message}</p>
    <p class="detail">{state.detail}</p>
  </div>

  <div class="rule" aria-hidden="true">
    <span></span>
  </div>

  <div class="actions">
    <button type="button" class="primary" onclick={onTryDemo}>体验 2026 示例报告</button>
    {#if onRetry}
      <button type="button" class="secondary" onclick={onRetry}>重试</button>
    {/if}
    <button type="button" class="link" onclick={onBackToLanding}>返回首页</button>
  </div>

  <footer class="colophon">数据只在你的浏览器里计算 · 与 Apple 无关</footer>
</section>

<style>
  .edge {
    --bg: #11100f;
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #857c72;
    --border: rgba(241, 235, 226, 0.14);
    --accent: #d9a066;

    max-width: var(--stage-max-width);
    min-height: 100dvh;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 20px) 24px calc(env(safe-area-inset-bottom) + 20px);
    display: flex;
    flex-direction: column;
    gap: 32px;
    background: var(--bg);
    color: var(--text-primary);
  }

  .masthead {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .code {
    font-size: 10px;
  }

  .body {
    margin-top: 12vh;
  }

  .eyebrow {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.16em;
    color: var(--accent);
  }

  .title {
    margin: 12px 0 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(32px, 9vw, 42px);
    line-height: 1.12;
  }

  .message {
    margin: 18px 0 0;
    font-size: 16px;
    line-height: 1.65;
    color: var(--text-secondary);
  }

  .detail {
    margin: 10px 0 0;
    font-size: 13px;
    line-height: 1.7;
    color: var(--text-muted);
  }

  .rule {
    height: 1px;
    background: var(--border);
  }

  .rule span {
    display: block;
    width: 18%;
    height: 1px;
    background: var(--accent);
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .primary,
  .secondary {
    width: 100%;
    padding: 14px 18px;
    border-radius: 2px;
    font-family: var(--font-ui);
    font-size: 14px;
    letter-spacing: 0.04em;
    cursor: pointer;
    transition:
      background-color 200ms ease,
      border-color 200ms ease;
  }

  .primary {
    border: 1px solid var(--text-primary);
    background: var(--text-primary);
    color: var(--bg);
  }

  .primary:hover,
  .primary:focus-visible {
    background: #ffffff;
    outline: none;
  }

  .secondary {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text-primary);
  }

  .secondary:hover,
  .secondary:focus-visible {
    border-color: var(--text-secondary);
    outline: none;
  }

  .link {
    align-self: center;
    margin-top: 6px;
    padding: 0 0 2px;
    border: 0;
    border-bottom: 1px solid var(--border);
    background: none;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .link:hover,
  .link:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
  }

  .colophon {
    margin-top: auto;
    padding-top: 14px;
    border-top: 1px solid var(--border);
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.04em;
    text-align: center;
    color: var(--text-muted);
  }
</style>
