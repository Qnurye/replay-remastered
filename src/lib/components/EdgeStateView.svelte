<script lang="ts">
  import { embeddedBrowser } from '../embedded-browser';
  import CopyHomeLink from './CopyHomeLink.svelte';
  import type { ReportState } from '../types';
  import { i18n } from '../i18n/store.svelte';
  import { readingUnits } from '../i18n/typography';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import GlassLens from '../ui/GlassLens.svelte';
  import { trackPress } from '../ui/track-press';
  import Wordmark from '../ui/Wordmark.svelte';

  type EdgeState = Extract<ReportState, { kind: 'empty' | 'error' }>;
  type ErrorCode = Extract<EdgeState, { kind: 'error' }>['code'];

  interface Props {
    state: EdgeState;
    offerBrowser?: boolean;
    help?: string;
    onBackToLanding: () => void;
    onOpenSample: () => void;
    onRetry?: () => void;
    onOpenHistory?: () => void;
  }

  let { state: edgeState, offerBrowser, help, onBackToLanding, onRetry, onOpenSample, onOpenHistory }: Props = $props();

  const glyphs: Record<ErrorCode | 'empty', string> = {
    'auth-cancelled': 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 9h18M10 12l4 4M14 12l-4 4',
    'auth-unavailable': 'M12.5 6.5l2.1-2.1a3.54 3.54 0 0 1 5 5l-2.1 2.1M11.5 17.5l-2.1 2.1a3.54 3.54 0 0 1-5-5l2.1-2.1M8 3.5V6M3.5 8H6M16 20.5V18M20.5 16H18',
    network: 'M3 3l18 18M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2-1.5M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5',
    'no-developer-token': 'M4 5l16 16M12 17.5V3.5L18 7M12 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
    empty: 'M4 20h16M7 16v-3M12 16V8M17 16v-5',
  };
  const icons = {
    home: 'M4 11l8-7 8 7M6 9.5V19a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.5M10 20v-5.5h4V20',
    retry: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4.5V9H15',
    history: 'M12 4v10.5M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
    sample: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM14.75 12a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0Z',
  };
  const palette = stagePalette('#8f8a84');
  const embedded = embeddedBrowser(navigator.userAgent);
  const failure = $derived(edgeState.kind === 'error' ? edgeState.code : undefined);
  const cause = $derived(edgeState.kind === 'empty' ? i18n.t('edge.emptyTitle') : edgeState.detail || edgeState.message);
  const retry = $derived(failure && failure !== 'no-developer-token' ? onRetry : undefined);
</script>

{#snippet icon(path: string)}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={path} /></svg>
{/snippet}

<AmbientMesh {palette} />

<main class="edge" data-surface="dark" {@attach trackPress}>
  <header class="masthead">
    <span class="wordmark"><Wordmark /></span>
    <button data-action="home" type="button" class="home" aria-label={i18n.t('edge.backHome')} onclick={onBackToLanding}>
      <GlassLens backdrop="floating" veil={44} />
      {@render icon(icons.home)}
    </button>
  </header>

  <div class="feedback">
    <div class="cause" role="status">
      <span class="glyph">{@render icon(glyphs[failure ?? 'empty'])}</span>
      <h1 class="title">{readingUnits(cause)}</h1>
      {#if help}
        <p class="help">{readingUnits(help)}</p>
      {/if}
    </div>
    {#if retry}
      <div class="recovery">
        <button data-action="retry" type="button" class="primary" onclick={retry}>
          <GlassLens tone="light" prominent />
          {@render icon(icons.retry)}
          {i18n.t('common.retry')}
        </button>
        {#if offerBrowser || (embedded && failure !== 'network')}
          <CopyHomeLink />
        {/if}
      </div>
    {:else if onOpenHistory}
      <button data-action="history-open" type="button" class="primary" onclick={onOpenHistory}>
        <GlassLens tone="light" prominent />
        {@render icon(icons.history)}
        {i18n.t('landing.importHistory')}
      </button>
    {/if}
  </div>

  <div class="options">
    {#if retry && onOpenHistory}
      <button data-action="history-open" type="button" class="option" onclick={onOpenHistory}>
        <GlassLens veil={62} />
        {@render icon(icons.history)}
        {i18n.t('landing.importHistory')}
      </button>
    {/if}
    <button data-action="try-demo" type="button" class="option" onclick={onOpenSample}>
      <GlassLens veil={62} />
      {@render icon(icons.sample)}
      {i18n.t('edge.tryDemo')}
    </button>
  </div>
</main>

<style>
  .edge {
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --border: rgba(241, 235, 226, 0.14);

    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
    min-height: 100dvh;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 4px) clamp(16px, 5vw, 24px) calc(env(safe-area-inset-bottom) + 12px);
    display: flex;
    flex-direction: column;
    gap: 16px;
    color: var(--text-primary);
  }

  .masthead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 48px;
  }

  .wordmark {
    font-size: clamp(17px, 8vw - 9px, 22px);
  }

  button {
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--lg-ink);
    font-family: var(--font-ui);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  button:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  svg {
    flex: none;
    width: 18px;
    height: 18px;
    stroke-width: 1.65;
  }

  .home {
    width: 44px;
    height: 44px;
    padding: 0;
  }

  .feedback,
  .cause {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .feedback {
    flex: 1;
    justify-content: center;
    gap: clamp(24px, 4.5dvh, 40px);
  }

  .cause {
    gap: clamp(16px, 3dvh, 28px);
  }

  .glyph svg {
    display: block;
    width: clamp(72px, 14dvh, 112px);
    height: auto;
    stroke-width: 1.25;
  }

  .title {
    margin: 0;
    font-family: var(--font-body);
    font-weight: 900;
    font-size: clamp(28px, 8.4vw, 38px);
    line-height: 1.12;
    letter-spacing: -0.035em;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }

  .title:lang(zh),
  .title:lang(ja),
  .title:lang(ko) {
    line-height: 1.24;
    letter-spacing: -0.01em;
    word-break: keep-all;
  }

  .title:lang(zh) {
    font-weight: 600;
  }

  .help {
    margin: 0;
    max-width: 34ch;
    color: var(--text-secondary);
    font: 400 15px/1.45 var(--font-ui);
    text-wrap: balance;
  }

  .help:lang(ko) {
    word-break: keep-all;
  }

  .recovery {
    display: grid;
    gap: 8px;
    width: min(100%, 220px);
  }

  .primary {
    gap: 10px;
    min-width: min(100%, 220px);
    min-height: 52px;
    padding: 8px 26px;
    font-size: 16px;
    font-weight: 600;
  }

  .primary svg {
    width: 20px;
    height: 20px;
    stroke-width: 2;
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }

  .option {
    color: var(--text-secondary);
    font-size: 13px;
    font-weight: 500;
    gap: 7px;
    min-height: 44px;
    padding: 0 12px;
  }

  .option svg {
    width: 17px;
    height: 17px;
  }

  @media (hover: hover) {
    .option:hover {
      color: var(--text-primary);
    }
  }

  @media (max-height: 480px) {
    .edge {
      max-width: 720px;
      gap: 8px;
    }

    .feedback {
      gap: 20px;
    }

    .cause {
      gap: 12px;
    }

    .glyph svg {
      width: 56px;
    }

    .title {
      font-size: 26px;
    }
  }

  @media (min-width: 880px) and (min-height: 580px) {
    .edge {
      max-width: 1200px;
      padding: 24px clamp(40px, 6vw, 80px) 48px;
      gap: 32px;
    }

    .wordmark {
      font-size: 24px;
    }

    .feedback {
      flex: none;
      margin-top: auto;
    }

    .title {
      max-width: 14em;
      font-size: clamp(44px, 4.4vw, 60px);
    }

    .options {
      margin-bottom: auto;
    }
  }
</style>
