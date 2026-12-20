<script lang="ts">
  import type { Component } from 'svelte';
  import type { TierBEnrichment } from '../types';
  import { i18n } from '../i18n/store.svelte';
  import { historyHint } from '../history-summary';
  import { observeReducedMotion, tiltCard } from '../motion/reduced-motion';
  import { printSleeve } from '../pressing';
  import { REPORT_YEAR } from '../season';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import { trackPress } from '../ui/track-press';
  import { liquidGlass } from '../ui/liquid-glass';
  import LanguagePicker from '../ui/LanguagePicker.svelte';
  import PrivacyNotice from './PrivacyNotice.svelte';

  interface Props {
    isLoading: boolean;
    onConnectAppleMusic: () => void;
    onOpenTierB: () => void;
    onLoadError: (error: unknown) => void;
    onWarmReport?: () => void;
    tierB?: TierBEnrichment | null;
    appleConnected?: boolean;
    onDisconnectAppleMusic?: () => void;
  }

  let {
    isLoading,
    onConnectAppleMusic,
    onOpenTierB,
    onLoadError,
    onWarmReport,
    tierB = null,
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  const LANDING_THEME_COLOR = '#11100f';
  const ACCENT = '#d9a066';
  const inks = [
    '#ba492f', '#f4bd61', '#9caeaa', '#d5c1a4', '#283b45', '#d77e48', '#597562', '#f6e0ba',
    '#81382c', '#bd9c5d', '#e36942', '#69908d', '#3d4b4d', '#e8b49b', '#e7dbbe', '#6e4943',
  ];
  const colors = Array.from({ length: 100 }, (_, i) => inks[(i * 7 + Math.floor(i / 9) * 3) % inks.length]);

  function drawSleeve(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const paint = () => printSleeve(ctx, { rank: 1, year: REPORT_YEAR, side: 'A', colors, label: '#d96440' }, 0, 0, canvas.width);
    paint();
    void document.fonts.ready.then(() => {
      if (canvas.isConnected) paint();
    });
  }

  let menuOpen = $state(false);
  let privacyOpen = $state(false);
  let SheetComponent = $state.raw<Component<any> | null>(null);
  let reducedMotion = $state(false);

  async function openSheet(kind: 'menu' | 'privacy') {
    if (!SheetComponent) {
      const module = await import('./NativeSheet.svelte').catch(onLoadError);
      if (!module) return;
      SheetComponent = module.default;
    }
    menuOpen = kind === 'menu';
    privacyOpen = kind === 'privacy';
  }

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', LANDING_THEME_COLOR);
    document.documentElement.style.setProperty('--bg', LANDING_THEME_COLOR);
    document.documentElement.style.backgroundColor = LANDING_THEME_COLOR;
    document.body.style.backgroundColor = LANDING_THEME_COLOR;
  });

  const meshPalette = $derived(stagePalette(ACCENT));

  const question = $derived(i18n.t('landing.questionFallback')
    .replace(/(\p{L})-(\p{L})/gu, '$1\u2011$2')
    .replace('，', '，\n'));
  const primaryLabel = $derived(i18n.t(appleConnected ? 'landing.openMine' : 'landing.connect'));

  function openTierB() {
    menuOpen = false;
    onOpenTierB();
  }

  function disconnectApple() {
    menuOpen = false;
    onDisconnectAppleMusic?.();
  }
</script>

<AmbientMesh palette={meshPalette} {reducedMotion} />

<section class="landing" data-surface="dark" aria-busy={isLoading} {@attach trackPress}>
  <header class="masthead">
    <p class="wordmark">{i18n.t('app.title')}</p>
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

  <div class="hero">
    <figure class="sleeve-wrap" aria-hidden="true" use:tiltCard={{ maxDeg: 6, disabled: reducedMotion }}>
      <div class="vinyl"><span>?</span></div>
      <div class="sleeve">
        <canvas width="900" height="900" {@attach drawSleeve}></canvas>
      </div>
    </figure>
    <div class="pitch">
      <h1 class="question" lang={i18n.meta.htmlLang}>{question}</h1>
      <p>{i18n.t('landing.record')}</p>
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
        onclick={onConnectAppleMusic}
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

    {#if appleConnected}
      <p class="session" role="status">
        <span class="session-dot" aria-hidden="true"></span>
        <span class="session-text">{i18n.t('common.sessionSaved')}</span>
        {#if onDisconnectAppleMusic}
          <button data-action="sign-out" type="button" class="session-exit" disabled={isLoading} onclick={disconnectApple}>
            {i18n.t('common.signOutShort')}
          </button>
        {/if}
      </p>
    {/if}
    <footer>
      <button data-action="privacy-open" type="button" class="privacy" aria-haspopup="dialog" onclick={() => void openSheet('privacy')}>
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-width="1.3">
            <rect x="3.5" y="6.8" width="9" height="7.2" rx="2" />
            <path d="M5.3 6.8V4.5a2.7 2.7 0 0 1 5.4 0v2.3" />
          </g>
        </svg>
        {i18n.t('landing.private')}
      </button>
    </footer>
  </div>
</section>

{#snippet chevron()}
  <svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

{#if SheetComponent}
<div class="sheet-palette">
  <SheetComponent analysisScreen="privacy" open={privacyOpen} title={i18n.t('common.methodology')} onClose={() => (privacyOpen = false)}>
    <PrivacyNotice />
  </SheetComponent>

  <SheetComponent analysisScreen="menu" open={menuOpen} title={i18n.t('common.menu')} tint={68} blur={14} onClose={() => (menuOpen = false)}>
    <div class="group">
      <LanguagePicker />
    </div>

    <ul class="group group-spaced">
      <li>
        <button data-action="history-open" type="button" class="option option-stack" disabled={isLoading} onclick={openTierB}>
          <span class="option-copy">
            <span class="option-top">
              <span class="option-title">{i18n.t('common.localHistory')}</span>
              <span class="option-value" class:is-loaded={Boolean(tierB)}>
                {i18n.t(tierB ? 'common.loaded' : 'common.import')}
              </span>
            </span>
            <span class="option-sub">{historyHint(tierB, i18n.locale)}</span>
          </span>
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
  }

  .sheet-palette {
    display: contents;
  }

  .landing {
    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
    min-height: 100dvh;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 4px) clamp(16px, 5vw, 24px) calc(env(safe-area-inset-bottom) + 4px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(12px, 2.5dvh, 20px);
    overflow-x: clip;
    color: var(--text-primary);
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
    font-family: var(--font-display);
    font-style: italic;
    font-size: 21px;
    letter-spacing: -0.01em;
  }

  .icon-button {
    --glass-press-scale: 1.1;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-secondary);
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

  .sleeve-wrap {
    --size: min(258px, 62vw, 32dvh);
    position: relative;
    width: calc(var(--size) * 1.36);
    height: var(--size);
    margin: 0;
    transition: transform 280ms var(--ease-tactile);
  }

  .sleeve, .vinyl {
    position: absolute;
    width: var(--size);
    aspect-ratio: 1;
    box-shadow: 0 24px 36px -12px rgb(0 0 0 / 60%), 0 5px 8px -2px rgb(0 0 0 / 45%);
  }

  .sleeve {
    border-radius: 1.3%;
    overflow: hidden;
    transform: rotate(-6deg);
    background: #f3ebd9;
  }

  .sleeve canvas {
    width: 100%;
    height: 100%;
    display: block;
  }

  .sleeve::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(90deg, #402c1944, #ffffff55 1%, #0001 2%, transparent 3%),
      radial-gradient(ellipse at var(--tilt-gx, 40%) var(--tilt-gy, 20%), #fff2, transparent 65%);
    box-shadow: inset -1px -1px 2px #34231450, inset 1px 1px 2px #fffe;
  }

  .vinyl {
    display: grid;
    place-items: center;
    top: 1%;
    right: 0;
    height: 98%;
    width: auto;
    border-radius: 50%;
    background:
      conic-gradient(from 3deg, #fff0, #fff3 16%, #fff1 21%, #fff0 25%, #fff0 38%, #fff2 44%, #fff0 54%, #fff2 75%, #fff0 84%),
      repeating-radial-gradient(circle, #090809 0 1.5px, #262627 1.8px 2.5px);
    border: 2px solid #131213;
    box-shadow: inset 0 0 0 1px #fff2, 2px 12px 24px -4px #0009;
  }

  .vinyl span {
    width: 36%;
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: #d8643e;
    font: italic calc(var(--size) * .23) / 1 var(--font-display);
    color: #221711;
    box-shadow: 0 0 0 6px #111, 0 0 0 7px #fff3;
  }

  @media (prefers-reduced-motion: no-preference) {
    .sleeve {
      animation: uncover 1450ms var(--ease-editorial) both;
    }

    .vinyl {
      animation: draw-record 1550ms var(--ease-editorial) both;
      transition: translate 680ms var(--ease-editorial);
    }

    .sleeve-wrap:active .vinyl {
      translate: 10% 0;
    }
  }

  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    .sleeve-wrap:hover .vinyl {
      translate: 10% 0;
    }
  }

  @keyframes uncover {
    0%, 10% { transform: translateX(18%) rotate(0deg); }
    65% { transform: translateX(-1%) rotate(-7deg); }
    100% { transform: rotate(-6deg); }
  }

  @keyframes draw-record {
    0%, 10% { transform: translateX(-18%) rotate(-65deg); }
    65% { transform: translateX(2%) rotate(4deg); }
    100% { transform: none; }
  }

  .pitch {
    text-align: center;
  }

  .question {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(28px, min(8vw, 4.7dvh), 35px);
    line-height: 1.16;
    text-wrap: balance;
  }

  .question:lang(zh) {
    font-size: clamp(24px, min(7.9vw, 4.5dvh), 32px);
    line-height: 1.32;
    white-space: pre-line;
  }

  .pitch p {
    margin: clamp(8px, 1.6dvh, 14px) 0 0;
    color: var(--text-secondary);
    font-size: clamp(13px, 3.5vw, 15px);
    line-height: 1.5;
    text-wrap: balance;
  }

  .privacy {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 100%;
    min-height: 40px;
    padding: 0;
    color: var(--text-secondary);
    border: none;
    background: none;
    font-size: 12px;
    cursor: pointer;
  }

  .privacy:hover,
  .privacy:focus-visible {
    color: var(--text-primary);
  }

  .controls {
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
    --glass-press-scale: 1.047, 1.073;
    background: transparent;
    color: var(--text-primary);
  }

  .primary:active:not(:disabled) {
    transform: scale(0.97);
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

  .session {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin: -4px 0 0;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
  }

  .session-dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #7fc79a;
  }

  .session-text {
    min-width: 0;
  }

  .session-exit {
    min-height: 44px;
    padding: 0 6px;
    border: 0;
    background: none;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-primary);
    text-decoration: underline;
    text-decoration-color: var(--border);
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .session-exit:hover,
  .session-exit:focus-visible {
    text-decoration-color: currentColor;
    outline: none;
  }

  .session-exit:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .group {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .group-spaced {
    margin-top: 16px;
  }

  .group li {
    position: relative;
  }

  .option {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 50px;
    padding: 12px 16px;
    border: 0;
    background: transparent;
    text-align: left;
    font-family: var(--font-ui);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms ease;
  }

  .option:hover,
  .option:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    outline: none;
  }

  .option:active:not(:disabled) {
    background-color: color-mix(in srgb, var(--text-primary) 12%, transparent);
    transition-duration: 0ms;
  }

  .option:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .option-copy {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .option-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .option-title {
    flex: 1;
    min-width: 0;
    font-size: 15px;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .option-sub {
    font-size: 12px;
    line-height: 1.45;
    color: var(--text-muted);
  }

  .option-value {
    flex-shrink: 0;
    font-size: 13px;
    color: var(--text-muted);
  }

  .option-value.is-loaded {
    color: #7fc79a;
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

  @media (max-height: 630px) {
    .sleeve-wrap { --size: min(50vw, 28dvh); }
    .primary, .secondary { min-height: 46px; }
    .pitch p { font-size: 12px; }
  }

  @media (min-width: 880px) and (min-height: 580px) {
    .landing {
      max-width: 1200px;
      padding: 24px clamp(40px, 6vw, 80px) 48px;
      display: grid;
      grid-template-columns: 53% 40%;
      grid-template-rows: auto 1fr auto auto 1fr;
      column-gap: 7%;
      row-gap: clamp(18px, 3.8vh, 40px);
    }

    .masthead {
      grid-column: 1 / -1;
    }

    .wordmark { font-size: 27px; }
    .hero { display: contents; }

    .sleeve-wrap {
      --size: min(33vw, 49vh, 398px);
      grid-row: 2 / -1;
      justify-self: center;
    }

    .pitch {
      grid-column: 2;
      grid-row: 3;
      text-align: left;
    }

    .question { font-size: clamp(52px, 4.8vw, 68px); }
    .question:lang(zh) { font-size: min(3.65vw, 44px); }
    .pitch p { font-size: 16px; }

    .controls {
      grid-column: 2;
      grid-row: 4;
      width: min(100%, 362px);
    }
  }
</style>
