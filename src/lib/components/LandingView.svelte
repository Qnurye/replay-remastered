<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { i18n } from '../i18n/store.svelte';
  import { privacyPolicy } from '../i18n/privacy-policy';
  import { observeReducedMotion, prefersReducedMotion } from '../motion/reduced-motion';
  import { loadNativeSheet, scheduleWarm } from '../preload';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import CoverRibbon from './CoverRibbon.svelte';
  import type { BlastOrigin } from './ReportLaunchStage.svelte';
  import { trackPress } from '../ui/track-press';
  import LanguagePicker from '../ui/LanguagePicker.svelte';
  import PrivacyNotice from './PrivacyNotice.svelte';
  import Wordmark from '../ui/Wordmark.svelte';
  import GlassLens from '../ui/GlassLens.svelte';

  interface Props {
    isLoading: boolean;
    onConnectAppleMusic: (origin?: BlastOrigin) => void;
    onOpenTierB: () => void;
    onLoadError: (error: unknown) => void;
    onWarmReport?: () => void;
    appleConnected?: boolean;
    onDisconnectAppleMusic?: () => void;
  }

  let {
    isLoading,
    onConnectAppleMusic,
    onOpenTierB,
    onLoadError,
    onWarmReport,
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  const ACCENT = '#8f8a84';

  let menuOpen = $state(false);
  let privacyOpen = $state(false);
  let disconnectArmed = $state(false);
  let sessionChipEl = $state<HTMLButtonElement | null>(null);
  let pitchEl = $state<HTMLElement>();
  let landingEl = $state<HTMLElement>();
  let questionEl = $state<HTMLElement>();
  let fits = $state(true);
  let SheetComponent = $state.raw<Component<any> | null>(null);
  let reducedMotion = $state(prefersReducedMotion());

  onMount(() => scheduleWarm(() => {
    void loadNativeSheet().then((module) => (SheetComponent ??= module.default), () => {});
  }));

  async function openSheet(kind: 'menu' | 'privacy') {
    if (!SheetComponent) {
      const module = await loadNativeSheet().catch(onLoadError);
      if (!module) return;
      SheetComponent = module.default;
    }
    menuOpen = kind === 'menu';
    privacyOpen = kind === 'privacy';
  }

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

<section bind:this={landingEl} class="landing" class:fits data-surface="dark" aria-busy={isLoading} {@attach trackPress}>
  <header class="masthead">
    <p class="wordmark"><Wordmark /></p>
    <button
      data-action="menu-open"
      type="button"
      class="icon-button"
      aria-label={i18n.t('common.menu')}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      onclick={() => void openSheet('menu')}
    >
      <GlassLens backdrop="floating" veil={44} />
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M5 9h14M5 15h14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
      </svg>
    </button>
  </header>

  <CoverRibbon anchor={pitchEl} surface={landingEl} headline={questionEl} {reducedMotion} />

  <div class="hero">
    <div bind:this={pitchEl} class="pitch">
      <h1 bind:this={questionEl} class="question" lang={i18n.meta.htmlLang}>{question}</h1>
    </div>
  </div>

  <div class="controls">
    <div class="actions">
      <button
        data-action={appleConnected ? 'reconnect' : 'connect'}
        type="button"
        class="primary"
        disabled={isLoading}
        aria-label={isLoading ? i18n.t(appleConnected ? 'landing.loading' : 'landing.connecting') : primaryLabel}
        onpointerenter={() => onWarmReport?.()}
        onfocus={() => onWarmReport?.()}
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
        onpointerenter={() => onWarmReport?.()}
        onfocus={() => onWarmReport?.()}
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
        onclick={() => void openSheet('privacy')}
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
</section>

{#snippet chain()}
  <svg class="chain" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path class="chain-upper" d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path class="chain-lower" d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      <path class="chain-spark" d="M3 9h2.5M9 3v2.5M15 18.5V21M18.5 15H21" />
    </g>
  </svg>
{/snippet}

{#snippet chevron()}
  <svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

{#if SheetComponent}
<div class="sheet-palette">
  <SheetComponent analysisScreen="privacy" open={privacyOpen} title={privacyPolicy[i18n.locale].title} onClose={() => (privacyOpen = false)}>
    <PrivacyNotice />
  </SheetComponent>

  <SheetComponent analysisScreen="menu" open={menuOpen} title={i18n.t('common.menu')} tint={68} blur={14} onClose={() => (menuOpen = false)}>
    <div class="group group-picker">
      <LanguagePicker />
    </div>

    <ul class="group group-spaced">
      <li>
        <button data-action="history-open" type="button" class="option" aria-haspopup="dialog" disabled={isLoading} onclick={openTierB}>
          <span class="option-title">{i18n.t('tierB.title')}</span>
          {@render chevron()}
        </button>
      </li>
    </ul>

    {#if appleConnected && onDisconnectAppleMusic}
      <ul class="group group-spaced">
        <li>
          <button data-action="sign-out" type="button" class="option option-destructive" disabled={isLoading} onclick={disconnectApple}>
            <span class="option-title">{i18n.t('common.signOut')}</span>
          </button>
        </li>
      </ul>
    {/if}
  </SheetComponent>
</div>
{/if}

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
    justify-content: space-between;
    min-height: 48px;
  }

  .wordmark {
    margin: 0;
    font-size: clamp(19px, 5.6vw, 22px);
  }

  .icon-button {
    position: relative;
    isolation: isolate;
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
    transition: transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .icon-button:active {
    transform: scale(1.06);
    transition: transform var(--dur-glass-rise) var(--ease-glass-rise);
  }

  .icon-button:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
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
  }

  .question:global([data-painted]) {
    -webkit-text-fill-color: transparent;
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
    transition:
      color 320ms var(--ease-chip),
      scale 320ms var(--ease-chip);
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
    scale: 0.96;
    transition-duration: 90ms;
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


  .primary:active:not(:disabled),
  .secondary:active:not(:disabled) {
    transform: scale(1.04);
    transition-duration: 160ms;
  }

  .primary:focus-visible,
  .secondary:focus-visible {
    outline: 2px solid var(--text-primary);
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
    transition:
      color 360ms var(--ease-chip),
      scale 360ms var(--ease-chip);
  }

  button.session-chip {
    cursor: pointer;
  }

  button.session-chip.is-armed {
    --armed: 1;
  }

  button.session-chip:focus-visible {
    --lift: 1;
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 3px;
  }

  button.session-chip:active:not(:disabled) {
    scale: 0.96;
    transition-duration: 360ms, 90ms;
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

  .group {
    list-style: none;
    margin: 0;
    padding: 6px;
    overflow: hidden;
    border-radius: 20px;
    background: color-mix(in srgb, var(--text-primary) 5.5%, transparent);
    box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .group-picker {
    padding: 4px;
  }

  .group-spaced {
    margin-top: 12px;
  }

  .group li {
    position: relative;
  }

  .option {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 46px;
    padding: 10px 14px;
    border: 0;
    border-radius: 14px;
    background: transparent;
    text-align: left;
    font-family: var(--font-ui);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms ease;
  }

  .option:hover,
  .option:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 8%, transparent);
    outline: none;
  }

  .option:active:not(:disabled) {
    background-color: color-mix(in srgb, var(--text-primary) 14%, transparent);
    transition-duration: 0ms;
  }

  .option:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .option-title {
    flex: 1;
    min-width: 0;
    font-size: 15px;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .option-destructive .option-title {
    text-align: center;
    color: #ff8a7a;
  }

  .chevron {
    flex-shrink: 0;
    margin-left: -4px;
    color: color-mix(in srgb, var(--text-primary) 36%, transparent);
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
    .question:lang(zh) { font-size: clamp(60px, 6.4vw, 112px); max-width: none; }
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
