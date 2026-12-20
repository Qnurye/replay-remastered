<script lang="ts" module>
  let nativeSheet: Promise<typeof import('./NativeSheet.svelte')> | undefined;

  function loadNativeSheet() {
    nativeSheet ??= import('./NativeSheet.svelte').catch((error: unknown) => {
      nativeSheet = undefined;
      throw error;
    });
    return nativeSheet;
  }
</script>

<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import type { TierBEnrichment } from '../types';
  import { i18n } from '../i18n/store.svelte';
  import { privacyPolicy } from '../i18n/privacy-policy';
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

  onMount(() => {
    let idle: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      idle = setTimeout(() => {
        loadNativeSheet().then((module) => (SheetComponent ??= module.default), () => {});
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(idle);
    };
  });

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
      {#if onDisconnectAppleMusic}
        <button
          data-action="sign-out"
          type="button"
          class="session-chip"
          disabled={isLoading}
          aria-label={`${i18n.t('common.sessionSaved')} · ${i18n.t('common.signOut')}`}
          onclick={disconnectApple}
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
    <footer>
      <button
        data-action="privacy-open"
        type="button"
        class="privacy"
        aria-haspopup="dialog"
        aria-expanded={privacyOpen}
        onclick={() => void openSheet('privacy')}
      >
        <svg class="privacy-lock" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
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
    <div class="group">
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

  footer {
    display: flex;
    justify-content: center;
    padding: 6px 0 2px;
  }

  .privacy {
    --lift: 0;
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    max-width: 100%;
    min-height: 34px;
    padding: 7px 11px 7px 12px;
    border: 0.5px solid color-mix(in srgb, var(--text-primary) calc(15% + var(--lift) * 9%), transparent);
    border-radius: 999px;
    background-color: color-mix(in srgb, var(--text-primary) calc(6% + var(--lift) * 4%), transparent);
    -webkit-backdrop-filter: blur(14px) saturate(150%);
    backdrop-filter: blur(14px) saturate(150%);
    color: color-mix(in srgb, var(--text-secondary), var(--text-primary) calc(var(--lift) * 100%));
    font-family: var(--font-ui);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: 0.01em;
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
    color: color-mix(in srgb, var(--accent) calc(55% + var(--lift) * 45%), currentColor);
    transition: color 320ms var(--ease-chip);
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

  .session-chip {
    --armed: 0;
    --linked: #7fc79a;
    --unlinked: #ff8a7a;
    --tone: color-mix(in srgb, var(--linked), var(--unlinked) calc(var(--armed) * 100%));
    position: relative;
    align-self: center;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 34px;
    margin-top: 8px;
    padding: 0 14px 0 11px;
    border: 0.5px solid color-mix(in srgb, var(--tone) calc(30% + var(--armed) * 14%), transparent);
    border-radius: 999px;
    background-color: color-mix(in srgb, var(--tone) calc(9% + var(--armed) * 5%), transparent);
    color: color-mix(in srgb, var(--text-secondary), var(--text-primary) calc(var(--armed) * 100%));
    font-family: var(--font-ui);
    font-size: 12.5px;
    font-weight: 500;
    letter-spacing: 0.01em;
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

  button.session-chip:focus-visible {
    --armed: 1;
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 3px;
  }

  button.session-chip:active:not(:disabled) {
    --armed: 1;
    scale: 0.96;
    transition-duration: 360ms, 360ms, 360ms, 90ms;
  }

  @media (hover: hover) {
    button.session-chip:hover:not(:disabled) {
      --armed: 1;
    }
  }

  button.session-chip:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .chain {
    flex-shrink: 0;
    overflow: visible;
    color: var(--tone);
    transition: color 360ms var(--ease-chip);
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
    overflow: hidden;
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
