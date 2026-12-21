<script lang="ts">
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import type { ReportState } from '../types';
  import type { MessageKey } from '../i18n';
  import { i18n } from '../i18n/store.svelte';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import { liquidGlass } from '../ui/liquid-glass';

  type EdgeState = Extract<ReportState, { kind: 'empty' | 'error' }>;
  type ErrorCode = Extract<EdgeState, { kind: 'error' }>['code'];
  type EdgeCopy = { title: MessageKey; line?: MessageKey; retry: boolean; accent: string };

  interface Props {
    state: EdgeState;
    onBackToLanding: () => void;
    onOpenSample: () => void;
    onRetry?: () => void;
    onOpenHistory?: () => void;
  }

  let { state: edgeState, onBackToLanding, onRetry, onOpenSample, onOpenHistory }: Props = $props();

  const EMPTY_COPY: EdgeCopy = {
    title: 'edge.emptyTitle',
    line: 'edge.emptyDetail',
    retry: false,
    accent: '#8a8178',
  };

  const ERROR_COPY: Record<ErrorCode, EdgeCopy> = {
    'auth-cancelled': { title: 'edge.authCancelled', retry: true, accent: '#a4492f' },
    'auth-unavailable': {
      title: 'edge.authUnavailable',
      line: 'edge.popupHint',
      retry: true,
      accent: '#7e8f99',
    },
    network: { title: 'edge.networkError', retry: true, accent: '#5b6b7f' },
    'no-developer-token': { title: 'edge.noToken', retry: false, accent: '#b8862f' },
  };

  const copy = $derived(edgeState.kind === 'empty' ? EMPTY_COPY : ERROR_COPY[edgeState.code]);
  const showRetry = $derived(copy.retry && Boolean(onRetry));
  const palette = $derived(stagePalette(copy.accent));
  let copied = $state(false);
  let manualLink = $state('');

  async function copyHome() {
    const link = `${location.origin}/`;
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      manualLink = link;
    }
  }
</script>

<AmbientMesh {palette} />

<section class="edge">
  <header class="masthead">
    <span class="wordmark">{i18n.t('app.title')}</span>
  </header>

  <div class="body" role="status">
    <span class="sleeve" aria-hidden="true"></span>
    <h1 class="title" {@attach node => fitReading(node, i18n.locale, '', 'title')}>{i18n.t(copy.title)}</h1>
    {#if copy.line}
      <p class="line" {@attach node => fitReading(node, i18n.locale)}><ReadingText text={i18n.t(copy.line)} /></p>
    {/if}
    {#if edgeState.kind === 'error' && edgeState.code === 'auth-unavailable'}
      {#if manualLink}
        <label class="manual">
          {i18n.t('edge.copyManually')}
          <input readonly value={manualLink} onfocus={(event) => event.currentTarget.select()} />
        </label>
      {:else}
        <button data-action="copy-link" type="button" class="link copy" onclick={copyHome}>
          {i18n.t(copied ? 'edge.copied' : 'edge.copyHome')}
        </button>
      {/if}
    {/if}
  </div>

  <div class="actions">
    {#if showRetry}
      <button data-action="retry" type="button" class="primary" onclick={onRetry}>{i18n.t('common.retry')}</button>
      {#if onOpenHistory}
        <button data-action="history-open" type="button" class="secondary" use:liquidGlass={{ variant: 'control' }} onclick={onOpenHistory}>
          <span class="secondary-label">{i18n.t('landing.importHistory')}</span>
        </button>
      {/if}
    {:else if onOpenHistory}
      <button data-action="history-open" type="button" class="primary" onclick={onOpenHistory}>{i18n.t('landing.importHistory')}</button>
    {/if}
    <div class="alternatives">
      <button data-action="try-demo" type="button" class="link" onclick={onOpenSample}>{i18n.t('edge.tryDemo')}</button>
      <button data-action="home" type="button" class="link" onclick={onBackToLanding}>{i18n.t('edge.backHome')}</button>
    </div>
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
    font-family: var(--font-wordmark);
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
    border-radius: var(--sleeve-radius);
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(30px, 8.4vw, 38px);
    line-height: 1.18;
    text-wrap: balance;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }

  .title:lang(zh) {
    word-break: normal;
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
    --glass-press-scale: 1.047, 1.073;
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

  .alternatives {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
  }

  .link {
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

  .link.copy {
    padding: 0;
    font-size: 15px;
    color: var(--text-primary);
    text-decoration: underline;
    text-underline-offset: 4px;
  }

  .manual {
    display: grid;
    gap: 6px;
    margin-top: 12px;
    font-size: 14px;
  }

  .manual input {
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: #0002;
    font-size: 16px;
    color: inherit;
  }

  @media (max-height: 680px) {
    .edge { gap: 16px; }
    .body { margin-top: 0; }
    .sleeve { display: none; }
  }
</style>
