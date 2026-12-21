<script lang="ts" module>
  const STORAGE_KEY = 'replay-remastered:entry-notice:v1';

  type FullscreenRoot = Partial<Pick<HTMLElement, 'requestFullscreen'>> & { webkitRequestFullscreen?: () => Promise<void> | void };

  function isImmersive() {
    return Boolean(
      document.fullscreenElement ||
      (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement ||
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone
    );
  }

  function isIPhoneOrIPod() {
    return /iPhone|iPod/i.test(navigator.userAgent);
  }

  export function canRequestFullscreen(): boolean {
    if (isImmersive() || isIPhoneOrIPod()) return false;
    const root = document.documentElement as FullscreenRoot;
    return Boolean((root.requestFullscreen || root.webkitRequestFullscreen) && (document.fullscreenEnabled ?? true));
  }

  let dismissedThisPage = false;

  export function entryNoticeDue(): boolean {
    if (dismissedThisPage) return false;
    try {
      return sessionStorage.getItem(STORAGE_KEY) === null;
    } catch {
      return true;
    }
  }

  function rememberDismissal() {
    dismissedThisPage = true;
    try {
      sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {}
  }
</script>

<script lang="ts">
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import { reportEntry } from '../i18n/report-entry';
  import { i18n } from '../i18n/store.svelte';
  import { interactions } from '../interactions';
  import { observeReducedMotion } from '../motion/reduced-motion';
  import { lockScroll } from '../motion/scroll-lock';
  import { sheetEase } from '../motion/sheet-physics';
  import { dialogFocus } from '../motion/transition';
  import { liquidGlass } from '../ui/liquid-glass';

  interface Props {
    open: boolean;
    onDismiss: () => void;
  }

  let { open, onDismiss }: Props = $props();

  const uid = $props.id();
  const copy = $derived(reportEntry[i18n.locale]);
  let reducedMotion = $state(false);

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    if (open) return interactions()?.overlay('entry-notice');
  });

  $effect(() => {
    if (open) return lockScroll();
  });

  function dismiss() {
    rememberDismissal();
    onDismiss();
  }

  let offerFullscreen = $state(false);
  let showIosTip = $state(false);

  $effect(() => {
    if (!open) return;
    function updateOptions() {
      offerFullscreen = canRequestFullscreen();
      showIosTip = isIPhoneOrIPod() && !isImmersive();
    }
    updateOptions();
    document.addEventListener('fullscreenchange', updateOptions);
    document.addEventListener('webkitfullscreenchange', updateOptions);
    return () => {
      document.removeEventListener('fullscreenchange', updateOptions);
      document.removeEventListener('webkitfullscreenchange', updateOptions);
    };
  });

  async function enterFullscreen() {
    const root = document.documentElement as FullscreenRoot;
    try {
      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
      else await root.webkitRequestFullscreen?.();
    } catch {}
    dismiss();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!open || event.key !== 'Escape') return;
    event.preventDefault();
    dismiss();
  }

  function veil(_node: Element): TransitionConfig {
    return { duration: reducedMotion ? 0 : 320, easing: sheetEase, css: (t) => `opacity: ${t}` };
  }

  function lift(_node: Element): TransitionConfig {
    return {
      duration: reducedMotion ? 0 : 460,
      easing: sheetEase,
      css: (t, u) => `opacity: ${t}; transform: translate3d(0, ${(u * 16).toFixed(2)}px, 0) scale(${(0.96 + t * 0.04).toFixed(4)})`,
    };
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="entry" transition:veil>
    <div class="entry-backdrop" aria-hidden="true"></div>
    <div
      class="entry-card"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="{uid}-title"
      aria-describedby="{uid}-body"
      tabindex="-1"
      transition:lift
      {@attach dialogFocus}
    >
      <div class="entry-glass" aria-hidden="true" use:liquidGlass={{ variant: 'sheet', radius: 28, tint: 64, blur: 16 }}></div>
      <svg class="entry-icon" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.7" />
        <path
          d="M12 2.75v2.5M12 18.75v2.5M2.75 12h2.5M18.75 12h2.5M5.46 5.46l1.77 1.77M16.77 16.77l1.77 1.77M5.46 18.54l1.77-1.77M16.77 7.23l1.77-1.77"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
        />
      </svg>
      <h2 class="entry-title" id="{uid}-title">{copy.title}</h2>
      <div class="entry-body" {@attach node => fitReading(node, i18n.locale, 'p')} id="{uid}-body">
        <p class="entry-warning"><ReadingText text={copy.warning} /></p>
        {#if offerFullscreen}
          <p class="entry-hint">{copy.fullscreen}</p>
        {:else if showIosTip}
          <p class="entry-hint"><ReadingText text={copy.iosTip} /></p>
        {/if}
      </div>
      <div class="entry-actions">
        {#if offerFullscreen}
          <button data-action="entry-fullscreen" type="button" class="entry-primary" onclick={enterFullscreen}>
            {copy.enter}
          </button>
        {/if}
        <button data-action="entry-continue" type="button" class={offerFullscreen ? 'entry-secondary' : 'entry-primary'} onclick={dismiss}>
          {offerFullscreen ? copy.skip : copy.start}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .entry {
    position: fixed;
    inset: 0;
    z-index: 45;
    display: grid;
    place-items: center;
    padding: max(20px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom));
    overscroll-behavior: contain;
    touch-action: none;
  }

  .entry-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(8, 8, 10, 0.5);
  }

  :global([data-surface='light']) .entry-backdrop {
    background: rgba(18, 18, 22, 0.26);
  }

  .entry-card {
    position: relative;
    isolation: isolate;
    display: grid;
    justify-items: center;
    width: min(100%, 344px);
    padding: 24px 20px 20px;
    border-radius: 28px;
    box-shadow: var(--lg-sheet-elevation);
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: center;
    outline: none;
  }

  .entry-glass {
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    pointer-events: none;
  }

  .entry-icon {
    margin-bottom: 12px;
    color: var(--text-primary);
  }

  .entry-title {
    margin: 0 0 8px;
    font-family: var(--font-display);
    font-style: italic;
    font-size: 24px;
    font-weight: 400;
    line-height: 1.2;
    letter-spacing: -0.01em;
  }

  .entry-card:lang(zh) {
    justify-items: start;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 12px;
    text-align: start;
  }

  .entry-title:lang(zh) {
    font-style: normal;
    font-size: 21px;
  }

  .entry-body:lang(zh),
  .entry-actions:lang(zh) {
    grid-column: 1 / -1;
  }

  .entry-body {
    display: grid;
    gap: 8px;
    margin-bottom: 20px;
  }

  .entry-body p {
    margin: 0;
    font-size: 14.5px;
    line-height: 1.55;
    text-wrap: pretty;
  }

  .entry-warning {
    color: var(--text-primary);
  }

  .entry-hint {
    color: var(--text-secondary);
  }

  .entry-actions {
    display: grid;
    gap: 8px;
    width: 100%;
  }

  .entry-primary,
  .entry-secondary {
    min-height: 48px;
    padding: 0 20px;
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 160ms ease,
      color 160ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1),
      opacity 180ms ease;
  }

  .entry-primary {
    background: var(--text-primary);
    color: var(--bg);
    font-weight: 600;
  }

  .entry-secondary {
    min-height: 44px;
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
    box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--text-primary) 11%, transparent);
    color: var(--text-primary);
  }

  .entry-primary:active,
  .entry-secondary:active {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .entry-secondary:hover {
    background: color-mix(in srgb, var(--text-primary) 12%, transparent);
  }

  .entry-primary:focus-visible,
  .entry-secondary:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .entry-primary,
    .entry-secondary {
      transition: none;
    }
  }
</style>
