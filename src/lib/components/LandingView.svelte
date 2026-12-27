<script lang="ts">
  import { GITHUB_REPO, isChristmasSeason } from '../season';
  import { embeddedBrowser } from '../embedded-browser';
  import { i18n } from '../i18n/store.svelte';
  import { observeReducedMotion, prefersReducedMotion } from '../motion/reduced-motion';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import CoverRibbon from './CoverRibbon.svelte';
  import type { RibbonCover } from '../landing/ribbon-artwork';
  import NativeSheet from './NativeSheet.svelte';
  import type { BlastOrigin } from './ReportLaunchStage.svelte';
  import { trackPress } from '../ui/track-press';
  import { usePageReload } from '../ui/page-reload.svelte';
  import SheetMenu from '../ui/SheetMenu.svelte';
  import Wordmark from '../ui/Wordmark.svelte';
  import GlassLens from '../ui/GlassLens.svelte';

  const reload = usePageReload();

  interface Props {
    covers?: readonly RibbonCover[];
    isLoading: boolean;
    importOpen: boolean;
    onLoadError?: (error: unknown) => void;
    onConnectAppleMusic: (origin?: BlastOrigin) => void;
    onOpenTierB: () => void;
    appleConnected?: boolean;
    onDisconnectAppleMusic?: () => void;
  }

  let {
    covers,
    isLoading,
    importOpen,
    onLoadError,
    onConnectAppleMusic,
    onOpenTierB,
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  const ACCENT = '#8f8a84';
  const embedded = embeddedBrowser(navigator.userAgent);
  const showTree = isChristmasSeason(new Date(), location.search);
  let christmas = $state(false);
  let branch = $state<HTMLSpanElement>();
  let hat = $state.raw<Promise<typeof import('../landing/SantaHat.svelte')>>();

  function toggleChristmas() {
    hat ??= import('../landing/SantaHat.svelte');
    christmas = !christmas;
  }

  let menuOpen = $state(false);
  let privacyOpen = $state(false);
  const covered = $derived(menuOpen || privacyOpen || importOpen || isLoading);
  let privacyContent = $state.raw<Promise<typeof import('./PrivacyNotice.svelte')>>();
  const measuring = import.meta.env.VITE_ENABLE_COUNTERS === 'true';

  function openPrivacy() {
    privacyContent = import('./PrivacyNotice.svelte');
    privacyOpen = true;
  }

  let disconnectArmed = $state(false);
  let sessionChipEl = $state<HTMLButtonElement | null>(null);
  let pitchEl = $state<HTMLElement>();
  let landingEl = $state<HTMLElement>();
  let questionEl = $state<HTMLElement>();
  let fits = $state(true);
  let reducedMotion = $state(prefersReducedMotion());

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    const landing = landingEl;
    if (!landing) return;
    const measure = () => (fits = landing.offsetHeight <= window.innerHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(landing);
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  });

  const meshPalette = $derived(stagePalette(ACCENT));

  const question = $derived(i18n.t('landing.questionFallback')
    .replace(/(\p{L})-(\p{L})/gu, '$1\u2011$2')
    .replace(/[，、]/u, '$&\n'));
  const apple = $derived(Math.max(0, question.indexOf('Apple')));
  const primaryLabel = $derived(i18n.t(appleConnected ? 'landing.openMine' : 'landing.connect'));

  function openTierB() {
    menuOpen = false;
    onOpenTierB();
  }

  $effect(() => {
    if (!appleConnected || isLoading || menuOpen || privacyOpen) disconnectArmed = false;
  });

  $effect(() => {
    if (!disconnectArmed) return;
    const controller = new AbortController();
    const { signal } = controller;
    const reset = () => {
      disconnectArmed = false;
    };
    const resetOutside = (event: Event) => {
      if (event.target instanceof Node && !sessionChipEl?.contains(event.target)) reset();
    };
    window.addEventListener('pointerdown', resetOutside, { capture: true, signal });
    window.addEventListener('focusin', resetOutside, { capture: true, signal });
    window.addEventListener('blur', reset, { signal });
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      reset();
    }, { signal });
    return () => controller.abort();
  });

  function disconnectApple() {
    menuOpen = false;
    disconnectArmed = false;
    onDisconnectAppleMusic?.();
  }

  function handleSessionChipClick() {
    if (!disconnectArmed) {
      disconnectArmed = true;
      return;
    }
    disconnectApple();
  }

  function handleConnect(event: MouseEvent) {
    const rect = (event.currentTarget as HTMLButtonElement).getBoundingClientRect();
    onConnectAppleMusic({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height,
    });
  }
</script>

<AmbientMesh palette={meshPalette} {reducedMotion} />

<main bind:this={landingEl} class="landing" class:fits data-surface="dark" aria-busy={isLoading} inert={isLoading} {@attach trackPress}>
  <header class="masthead">
    <p class="wordmark"><Wordmark /></p>
    {#if showTree}
      <button
        data-action="christmas-toggle"
        type="button"
        class="icon-button tree"
        aria-label={i18n.t('landing.christmas')}
        title={i18n.t('landing.christmas')}
        aria-pressed={christmas}
        onclick={toggleChristmas}
      >
        <GlassLens backdrop="floating" veil={44} />
        <span class="globe" aria-hidden="true">
          <span class="tree-hat" bind:this={branch}></span>
        </span>
      </button>
    {/if}
    <a
      data-action="github-open"
      class="icon-button"
      href={GITHUB_REPO}
      aria-label={i18n.t('github.open')}
      target="_blank"
      rel="noopener noreferrer"
    >
      <GlassLens backdrop="floating" veil={44} />
      <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.4 7.4 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
      </svg>
    </a>
    <button
      data-action="menu-open"
      type="button"
      class="icon-button"
      aria-label={i18n.t('common.menu')}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      onclick={() => (menuOpen = true)}
    >
      <GlassLens backdrop="floating" veil={44} />
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M5 9h14M5 15h14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
      </svg>
    </button>
  </header>

  <CoverRibbon {covers} anchor={pitchEl} surface={landingEl} headline={questionEl} {reducedMotion} {covered} />

  <div class="hero">
    <div bind:this={pitchEl} class="pitch">
      <h1 bind:this={questionEl} class="question" lang={i18n.meta.htmlLang} aria-label={question}>
        {question.slice(0, apple)}<span class="apple">{question.slice(apple)}
          {#if hat && branch}
            <span class="hat-home">
              {#await hat then { default: SantaHat }}
                <SantaHat {branch} {covered} {reducedMotion} bind:active={christmas} />
              {:catch}
                {#if christmas}
                  <button
                    type="button"
                    class="still-hat"
                    data-action="hat-return"
                    aria-label={i18n.t('landing.christmas')}
                    aria-pressed="true"
                    onclick={toggleChristmas}
                  ></button>
                {/if}
              {/await}
            </span>
          {/if}
        </span>
      </h1>
    </div>
  </div>

  <div class="controls">
    {#if embedded && !appleConnected}
      <p class="browser-hint" id="browser-hint">{i18n.t('landing.browserHint')}</p>
    {/if}
    <div class="actions">
      <button
        data-action={appleConnected ? 'reconnect' : 'connect'}
        type="button"
        class="primary"
        disabled={isLoading}
        aria-describedby={embedded && !appleConnected ? 'browser-hint' : undefined}
        aria-label={isLoading ? i18n.t(appleConnected ? 'landing.loading' : 'landing.connecting') : primaryLabel}
        onclick={handleConnect}
      >
        <GlassLens tone="light" prominent />
        {#if isLoading}
          <span class="spinner" aria-hidden="true"></span>
        {:else}
          {primaryLabel}
        {/if}
      </button>
      <button
        data-action="history-open"
        type="button"
        class="secondary"
        disabled={isLoading}
        aria-haspopup="dialog"
        aria-expanded={importOpen}
        onclick={onOpenTierB}
      >
        <GlassLens veil={40} />
        <span class="secondary-label">{i18n.t('landing.importHistory')}</span>
      </button>
    </div>

    <footer>
      {#if appleConnected}
        {#if onDisconnectAppleMusic}
          <button
            bind:this={sessionChipEl}
            data-action={disconnectArmed ? 'sign-out' : 'sign-out-arm'}
            type="button"
            class="session-chip"
            class:is-armed={disconnectArmed}
            disabled={isLoading}
            aria-pressed={disconnectArmed}
            aria-label={disconnectArmed ? i18n.t('common.signOut') : `${i18n.t('common.sessionSaved')}, ${i18n.t('common.signOut')}`}
            onclick={handleSessionChipClick}
          >
            <GlassLens tone={disconnectArmed ? 'light' : 'auto'} prominent={disconnectArmed} veil={disconnectArmed ? undefined : 62} />
            {@render chain()}
            <span class="session-labels">
              <span class="session-label is-linked">{i18n.t('common.sessionSaved')}</span>
              <span class="session-label is-unlinking" aria-hidden="true">{i18n.t('common.signOut')}</span>
            </span>
          </button>
        {:else}
          <span class="session-chip" role="status">
            <GlassLens veil={62} />
            {@render chain()}
            <span class="session-label">{i18n.t('common.sessionSaved')}</span>
          </span>
        {/if}
      {/if}
      <button
        data-action="privacy-open"
        type="button"
        class="privacy"
        aria-haspopup="dialog"
        aria-expanded={privacyOpen}
        onclick={openPrivacy}
      >
        <GlassLens veil={62} />
        <svg class="privacy-lock" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-width="1.3">
            <rect x="3.5" y="6.8" width="9" height="7.2" rx="2" />
            <path d="M5.3 6.8V4.5a2.7 2.7 0 0 1 5.4 0v2.3" />
          </g>
        </svg>
        <span class="privacy-label">{i18n.t('landing.private')}</span>
        <svg class="privacy-arrow" viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
          <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </footer>
  </div>
</main>

{#snippet privacySummary()}
  <div class="policy-summary">
    <p>{i18n.t('landing.data')}</p>
    {#if measuring}<p>{i18n.t('landing.counts')}</p>{/if}
  </div>
{/snippet}

{#snippet chain()}
  <svg class="chain" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path class="chain-upper" d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path class="chain-lower" d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      <path class="chain-spark" d="M3 9h2.5M9 3v2.5M15 18.5V21M18.5 15H21" />
    </g>
  </svg>
{/snippet}

<div class="sheet-palette" data-surface="dark">
  {#if privacyContent}
    <NativeSheet analysisScreen="privacy" open={privacyOpen} title={i18n.t('privacy.title')} onClose={() => (privacyOpen = false)}>
      {#await privacyContent}
        {@render privacySummary()}
      {:then { default: PrivacyNotice }}
        <PrivacyNotice />
      {:catch}
        {@render privacySummary()}
        <p role="alert">{i18n.t('common.loadFailed')}</p>
        <button data-action="reload-confirm" type="button" class="policy-reload" disabled={reload.pending} aria-busy={reload.pending} onclick={reload.request}>
          {i18n.t(reload.pending ? 'landing.loading' : 'common.reload')}
        </button>
      {/await}
    </NativeSheet>
  {/if}

  <NativeSheet analysisScreen="menu" open={menuOpen} title={i18n.t('common.menu')} onClose={() => (menuOpen = false)}>
    <SheetMenu
      {onLoadError}
      onHistory={openTierB}
      onSignOut={appleConnected && onDisconnectAppleMusic ? disconnectApple : undefined}
      disabled={!menuOpen || isLoading}
    />
  </NativeSheet>
</div>

<style>
  .landing,
  .sheet-palette {
    --bg: #11100f;
    --bg-elevated: #1c1a18;
    --bg-subtle: rgba(241, 235, 226, 0.06);
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #968c80;
    --border: rgba(241, 235, 226, 0.14);
    --ease-chip: cubic-bezier(0.32, 0.72, 0, 1);
  }

  .sheet-palette {
    display: contents;
  }

  .landing {
    --focus-ring: var(--text-primary);
    --hat-art: url('../landing/santa-hat.svg?no-inline') center / contain no-repeat;
    --column: var(--stage-max-width);
    --gutter: clamp(16px, 5vw, 24px);
    position: relative;
    z-index: 1;
    min-height: 100dvh;
    padding: calc(env(safe-area-inset-top) + 4px) 0 calc(env(safe-area-inset-bottom) + 4px);
    padding-inline: calc(max(0px, (100% - var(--column)) / 2) + var(--gutter));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(12px, 2.5dvh, 20px);
    overflow: clip;
    color: var(--text-primary);
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }

  .landing.fits {
    touch-action: pinch-zoom;
  }

  .masthead {
    align-self: stretch;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
  }

  .wordmark {
    margin: 0;
    margin-inline-end: auto;
    font-size: clamp(17px, 8vw - 9px, 22px);
  }

  .icon-button {
    position: relative;
    isolation: isolate;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--lg-ink);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .icon-button:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  @media (max-width: 419px) {
    .masthead:has(.tree) .wordmark {
      font-size: clamp(13px, 9vw - 15.8px, 22px);
    }
  }

  .tree {
    padding: 9px;
  }

  .globe {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
  }

  .globe::before {
    content: '';
    position: absolute;
    width: 22.5px;
    height: 24px;
    left: 50%;
    top: 11.5px;
    translate: -50% 0;
    background: url('../landing/christmas-tree.svg?no-inline') center / contain no-repeat;
  }

  .tree-hat {
    position: absolute;
    width: 18px;
    aspect-ratio: 132 / 106;
    top: 8px;
    left: 10px;
    background: var(--hat-art);
    pointer-events: none;
  }

  .globe::after {
    content: '';
    position: absolute;
    pointer-events: none;
    inset: -100% 0 0;
    opacity: 0.88;
    background:
      radial-gradient(circle at 22% 8%, #fff 0.85px, transparent 1.35px),
      radial-gradient(circle at 68% 14%, #fff9 0.55px, transparent 1px),
      radial-gradient(circle at 88% 19%, #fffb 0.6px, transparent 1px),
      radial-gradient(circle at 40% 30%, #fff 0.65px, transparent 1.1px),
      radial-gradient(circle at 83% 37%, #fff 1px, transparent 1.45px),
      radial-gradient(circle at 12% 46%, #fffc 0.6px, transparent 1px),
      radial-gradient(circle at 64% 62%, #fffc 0.65px, transparent 1px),
      radial-gradient(circle at 28% 71%, #fff 0.9px, transparent 1.3px),
      radial-gradient(circle at 14% 82%, #fffb 0.7px, transparent 1.15px),
      radial-gradient(circle at 92% 81%, #fffd 0.65px, transparent 1px),
      radial-gradient(circle at 53% 90%, #fffd 0.5px, transparent 1px);
    background-size: 100% 50%;
  }

  @media (prefers-reduced-motion: no-preference) {
    .globe::after {
      animation: snow 4.5s linear infinite;
    }
  }

  @keyframes snow {
    50% { transform: translate(1.5px, 25%); }
    to { transform: translateY(50%); }
  }

  .landing :global(.landing-snow) {
    position: absolute;
    z-index: 1;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    animation: snowfall-in 620ms ease-out;
  }

  @keyframes snowfall-in {
    from { opacity: 0; }
  }

  .hero {
    flex: 1;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: clamp(20px, 5.2dvh, 50px);
  }

  .pitch {
    position: relative;
    text-align: center;
  }

  .question {
    margin: 0;
    font-family: var(--font-heavy);
    font-weight: 900;
    font-size: clamp(42px, 13.4vw, 60px);
    font-synthesis: none;
    line-height: 0.98;
    letter-spacing: -0.045em;
    text-wrap: balance;
    text-shadow: 0 0 30px rgb(9 8 7 / 72%);
  }

  .apple {
    position: relative;
  }

  .hat-home {
    position: absolute;
    z-index: 2;
    pointer-events: none;
    left: -0.4em;
    top: -0.44em;
    width: 1.17em;
    aspect-ratio: 132 / 106;
  }

  .landing:has(.still-hat) .tree-hat {
    visibility: hidden;
  }

  .still-hat {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background: var(--hat-art);
    border: none;
    padding: 0;
    pointer-events: auto;
    cursor: pointer;
  }

  @media (max-height: 579px), (min-aspect-ratio: 2 / 1) {
    .hat-home {
      left: -0.135em;
      top: -0.18em;
      width: 0.75em;
    }
  }

  .hero:lang(zh) {
    align-self: stretch;
    grid-template-columns: minmax(0, 1fr);
  }

  .pitch:lang(zh) {
    width: 100%;
  }

  .question:lang(zh) {
    font-size: clamp(38px, 12.6vw, 56px);
    line-height: 1.08;
    letter-spacing: -0.02em;
    white-space: pre-line;
  }

  .question:lang(ja) {
    font-size: clamp(30px, 9.6vw, 46px);
    line-height: 1.12;
    letter-spacing: -0.02em;
    white-space: pre-line;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }

  .question:lang(ko) {
    font-size: clamp(32px, 10.4vw, 50px);
    line-height: 1.1;
    letter-spacing: -0.02em;
    word-break: keep-all;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 8px 0 2px;
  }

  .policy-summary {
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .policy-reload {
    color: var(--text-primary);
    background: transparent;
    border: 0;
    font: inherit;
    min-height: 44px;
    cursor: pointer;
  }

  .privacy {
    --lift: 0;
    position: relative;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-height: 32px;
    padding: 5px 7px 5px 8px;
    isolation: isolate;
    border: 0;
    border-radius: 999px;
    background: none;
    color: color-mix(in srgb, var(--lg-ink) calc(74% + var(--lift) * 26%), transparent);
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: 0.005em;
    white-space: nowrap;
    text-align: center;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 320ms var(--ease-chip);
  }

  .privacy::before,
  button.session-chip::before {
    content: '';
    position: absolute;
    inset: -6px -4px;
  }

  .privacy-lock {
    flex-shrink: 0;
  }

  .privacy-label {
    min-width: 0;
  }

  .privacy-arrow {
    flex-shrink: 0;
    opacity: calc(0.55 + var(--lift) * 0.45);
    translate: calc(var(--lift) * 2px) 0;
    transition:
      opacity 320ms var(--ease-chip),
      translate 320ms var(--ease-chip);
  }

  .privacy:focus-visible {
    --lift: 1;
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 3px;
  }

  .privacy:active {
    --lift: 1;
  }

  @media (hover: hover) {
    .privacy:hover {
      --lift: 1;
    }
  }

  .controls {
    position: relative;
    align-self: stretch;
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .browser-hint {
    margin: 0 0 6px;
    font-size: 13px;
    line-height: 1.4;
    text-align: center;
    text-wrap: balance;
    color: rgba(255, 255, 255, 0.9);
    text-shadow: 0 1px 5px rgba(0, 0, 0, 0.65);
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .primary,
  .secondary {
    position: relative;
    isolation: isolate;
    min-height: 52px;
    background: none;
    color: var(--lg-ink);
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 500;
    letter-spacing: 0.015em;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
  }

  .spinner {
    width: 20px;
    height: 20px;
    border: 2px solid color-mix(in srgb, currentColor 24%, transparent);
    border-top-color: currentColor;
    border-radius: 50%;
    animation: landing-spin 720ms linear infinite;
  }

  @keyframes landing-spin {
    to {
      transform: rotate(360deg);
    }
  }


  .primary:focus-visible,
  .secondary:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 3px;
  }

  .primary:disabled,
  .secondary:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .session-chip {
    --armed: 0;
    --lift: 0;
    position: relative;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-height: 32px;
    margin-top: 0;
    padding: 5px 8px 5px 7px;
    isolation: isolate;
    border: 0;
    border-radius: 999px;
    background: none;
    color: color-mix(in srgb, var(--lg-ink) calc(74% + max(var(--lift), var(--armed)) * 26%), transparent);
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.005em;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
    transition: color 360ms var(--ease-chip);
  }

  button.session-chip {
    cursor: pointer;
  }

  button.session-chip.is-armed {
    --armed: 1;
  }

  button.session-chip:focus-visible {
    --lift: 1;
    outline: 2px solid color-mix(in srgb, var(--focus-ring) 70%, transparent);
    outline-offset: 3px;
  }


  @media (hover: hover) {
    button.session-chip:hover:not(:disabled) {
      --lift: 1;
    }
  }

  button.session-chip:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .chain {
    flex-shrink: 0;
    overflow: visible;
  }

  .chain-upper,
  .chain-lower,
  .chain-spark {
    transition:
      translate 360ms var(--ease-chip),
      opacity 240ms var(--ease-chip),
      scale 360ms var(--ease-chip);
  }

  .chain-upper {
    translate: calc(var(--armed) * 1.6px) calc(var(--armed) * -1.6px);
  }

  .chain-lower {
    translate: calc(var(--armed) * -1.6px) calc(var(--armed) * 1.6px);
  }

  .chain-spark {
    transform-origin: 12px 12px;
    opacity: var(--armed);
    scale: calc(0.4 + var(--armed) * 0.6);
  }

  .session-labels {
    display: grid;
    justify-items: center;
    overflow-x: visible;
    overflow-y: clip;
  }

  .session-label {
    grid-area: 1 / 1;
    white-space: nowrap;
    transition:
      opacity 260ms var(--ease-chip),
      translate 360ms var(--ease-chip);
  }

  .session-label.is-linked {
    opacity: calc(1 - var(--armed));
    translate: 0 calc(var(--armed) * -80%);
  }

  .session-label.is-unlinking {
    opacity: var(--armed);
    translate: 0 calc((1 - var(--armed)) * 80%);
  }

  @media (prefers-reduced-motion: reduce) {
    .privacy-arrow,
    .chain-upper,
    .chain-lower,
    .chain-spark,
    .session-label {
      translate: none;
    }
  }

  @media (min-width: 440px) {
    footer {
      gap: 8px;
    }

    .privacy,
    .session-chip {
      min-height: 34px;
      font-size: 12px;
      gap: 6px;
    }

    .privacy {
      padding: 6px 10px 6px 11px;
    }

    .session-chip {
      padding: 6px 11px 6px 9px;
    }
  }

  @media (max-height: 630px) {
    .primary, .secondary { min-height: 46px; }
  }

  @media (min-width: 880px) and (min-height: 580px) {
    .landing {
      --column: 1200px;
      --gutter: clamp(40px, 6vw, 80px);
      padding-block: 24px 48px;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto 1fr auto auto 1fr;
      justify-items: center;
      row-gap: clamp(18px, 3.8vh, 40px);
    }

    .masthead {
      justify-self: stretch;
    }

    .wordmark { font-size: 24px; }
    .hero { display: contents; }

    .pitch,
    .pitch:lang(zh) {
      grid-row: 3;
      width: auto;
      text-align: center;
    }

    .question { font-size: clamp(72px, 7.6vw, 132px); max-width: 15ch; }
    .question:lang(zh) { font-size: clamp(60px, 6.4vw, min(112px, 14.5dvh)); max-width: none; }
    .question:lang(ja) { font-size: clamp(48px, 5vw, 84px); max-width: none; }
    .question:lang(ko) { font-size: clamp(52px, 5.4vw, 92px); max-width: 13em; }

    .controls {
      grid-row: 4;
      width: auto;
      align-items: center;
      gap: 14px;
    }

    .actions {
      flex-direction: row;
      gap: 12px;
    }

    .primary,
    .secondary {
      min-width: 228px;
      padding-inline: 28px;
    }
  }
</style>
