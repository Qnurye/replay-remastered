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
  import { liquidGlass } from '../ui/liquid-glass';
  import LanguagePicker from '../ui/LanguagePicker.svelte';
  import PrivacyNotice from './PrivacyNotice.svelte';
  import Wordmark from '../ui/Wordmark.svelte';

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
      use:liquidGlass={{ variant: 'pill' }}
      onclick={() => void openSheet('menu')}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M5 9h14M5 15h14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
      </svg>
    </button>
  </header>

  <CoverRibbon anchor={pitchEl} surface={landingEl} {reducedMotion} />

  <div class="hero">
    <div bind:this={pitchEl} class="pitch">
      <h1 class="question" lang={i18n.meta.htmlLang}>{question}</h1>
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
        use:liquidGlass={{ variant: 'control' }}
        onpointerenter={() => onWarmReport?.()}
        onfocus={() => onWarmReport?.()}
        onclick={onOpenTierB}
      >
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
            {@render chain()}
            <span class="session-labels">
              <span class="session-label is-linked">{i18n.t('common.sessionSaved')}</span>
              <span class="session-label is-unlinking" aria-hidden="true">{i18n.t('common.signOut')}</span>
            </span>
          </button>
        {:else}
          <span class="session-chip" role="status">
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
    --glass-press-scale: 1.08;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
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

  .pitch::before,
  .controls::before,
  .masthead::before {
    content: '';
    position: absolute;
    z-index: -1;
    pointer-events: none;
  }

  .pitch::before {
    inset: -55% -18%;
    background: radial-gradient(closest-side, rgb(14 13 12 / 82%), rgb(14 13 12 / 62%) 52%, rgb(14 13 12 / 0%));
  }

  .controls::before {
    inset: -40% -14% -30%;
    background: radial-gradient(closest-side, rgb(14 13 12 / 78%), rgb(14 13 12 / 56%) 55%, rgb(14 13 12 / 0%));
  }

  .masthead::before {
    position: fixed;
    inset: 0 0 auto;
    height: calc(env(safe-area-inset-top) + 112px);
    background: linear-gradient(rgb(14 13 12 / 86%), rgb(14 13 12 / 54%) 48%, rgb(14 13 12 / 0%));
  }

  .question {
    margin: 0;
    font-family: var(--font-lead);
    font-weight: 400;
    font-size: clamp(28px, min(8vw, 4.7dvh), 35px);
    line-height: 1.16;
    text-wrap: balance;
  }

  .hero:lang(zh) {
    align-self: stretch;
    grid-template-columns: minmax(0, 1fr);
  }

  .pitch:lang(zh) {
    width: 100%;
  }

  .question:lang(zh) {
    font-size: clamp(24px, min(7.9vw, 4.5dvh), 32px);
    line-height: 1.32;
    white-space: pre-line;
  }

  .question:lang(ja) {
    font-size: clamp(20px, min(6.5vw, 4.4dvh), 31px);
    line-height: 1.35;
    white-space: pre-line;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }

  .question:lang(ko) {
    word-break: keep-all;
    line-height: 1.32;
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
    border: 0.5px solid color-mix(in srgb, var(--text-primary) calc(14% + var(--lift) * 10%), transparent);
    border-radius: 999px;
    background-color: color-mix(in srgb, rgba(24, 24, 26, 0.52) 64%, color-mix(in srgb, var(--text-primary) calc(6% + var(--lift) * 5%), transparent));
    box-shadow: inset 0 0.5px 0 rgba(255, 255, 255, 0.14);
    -webkit-backdrop-filter: blur(18px) saturate(170%);
    backdrop-filter: blur(18px) saturate(170%);
    color: color-mix(in srgb, var(--text-secondary), var(--text-primary) calc(var(--lift) * 100%));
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
      background-color 320ms var(--ease-chip),
      border-color 320ms var(--ease-chip),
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
    min-height: 52px;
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
    background: var(--text-primary);
    color: #11100f;
    box-shadow: 0 0 0 0 rgb(241 235 226 / 0%), 0 10px 26px -14px rgb(0 0 0 / 0%);
    transition:
      opacity 180ms ease,
      transform 280ms cubic-bezier(0.32, 0.72, 0, 1),
      box-shadow 260ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  @media (hover: hover) {
    .primary:hover:not(:disabled) {
      box-shadow: 0 0 0 1px rgb(241 235 226 / 26%), 0 14px 32px -12px rgb(0 0 0 / 60%);
    }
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

  .secondary {
    --glass-press-scale: 1.03;
    background: transparent;
    color: var(--text-primary);
  }

  .primary:active:not(:disabled) {
    transform: scale(0.955);
    box-shadow: 0 0 0 6px rgb(241 235 226 / 20%);
    transition-duration: 90ms;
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
    border: 0.5px solid color-mix(in srgb, var(--text-primary) calc(14% + var(--lift) * 10%), transparent);
    border-radius: 999px;
    background-color: color-mix(in srgb, rgba(24, 24, 26, 0.52) 64%, color-mix(in srgb, var(--text-primary) calc(6% + var(--lift) * 5%), transparent));
    box-shadow: inset 0 0.5px 0 rgba(255, 255, 255, 0.14);
    -webkit-backdrop-filter: blur(18px) saturate(170%);
    backdrop-filter: blur(18px) saturate(170%);
    color: color-mix(in srgb, var(--text-secondary), var(--text-primary) calc(max(var(--lift), var(--armed)) * 100%));
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.005em;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 360ms var(--ease-chip),
      border-color 360ms var(--ease-chip),
      color 360ms var(--ease-chip),
      scale 360ms var(--ease-chip);
  }

  button.session-chip {
    cursor: pointer;
  }

  button.session-chip.is-armed {
    --armed: 1;
    border-color: transparent;
    background-color: var(--text-primary);
    color: var(--bg);
  }

  button.session-chip:focus-visible {
    --lift: 1;
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 3px;
  }

  button.session-chip:active:not(:disabled) {
    scale: 0.96;
    transition-duration: 360ms, 360ms, 360ms, 90ms;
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

    .question { font-size: clamp(52px, 4.8vw, 68px); }
    .question:lang(zh) { font-size: min(3.65vw, 44px); }

    .controls {
      grid-row: 4;
      width: min(100%, 384px);
    }
  }
</style>
