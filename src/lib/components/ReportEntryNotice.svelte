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
  import { reportEntry } from '../i18n/report-entry';
  import { i18n } from '../i18n/store.svelte';
  import NativeSheet from './NativeSheet.svelte';
  import GlassLens from '../ui/GlassLens.svelte';

  interface Props {
    open: boolean;
    listenHint?: string;
    onListen: () => void;
    onDismiss: () => void;
  }

  let { open, listenHint, onListen, onDismiss }: Props = $props();

  const copy = $derived(reportEntry[i18n.locale]);
  const descriptionId = $props.id();
  const hintId = `${descriptionId}-listen`;
  let listen = $state(false);

  function dismiss() {
    rememberDismissal();
    onDismiss();
  }

  function startListening() {
    if (listen && !listenHint) onListen();
  }

  function proceed() {
    startListening();
    dismiss();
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
    startListening();
    const root = document.documentElement as FullscreenRoot;
    try {
      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
      else await root.webkitRequestFullscreen?.();
    } catch {}
    dismiss();
  }
</script>

<NativeSheet analysisScreen="entry-notice" {open} title={copy.title} describedBy={descriptionId} onClose={dismiss}>
  <div id={descriptionId} class="entry-body" {@attach node => fitReading(node, i18n.locale, 'p')}>
    <p class="entry-warning"><ReadingText text={copy.warning} /></p>
    {#if offerFullscreen}
      <p class="entry-hint">{copy.fullscreen}</p>
    {:else if showIosTip}
      <p class="entry-hint"><ReadingText text={copy.iosTip} /></p>
    {/if}
  </div>
  <label class="entry-listen" class:is-unavailable={!!listenHint}>
    <input type="checkbox" bind:checked={listen} disabled={!!listenHint} aria-describedby={listenHint ? hintId : undefined} />
    <span>
      {copy.listen}
      {#if listenHint}<small id={hintId}>{listenHint}</small>{/if}
    </span>
  </label>
  <div class="entry-actions">
    {#if offerFullscreen}
      <button data-action="entry-fullscreen" type="button" class="entry-primary" onclick={enterFullscreen}>
        <GlassLens tone="light" prominent />
        {copy.enter}
      </button>
    {/if}
    <button data-action="entry-continue" type="button" class={offerFullscreen ? 'entry-secondary' : 'entry-primary'} onclick={proceed}>
      <GlassLens tone={offerFullscreen ? 'auto' : 'light'} prominent={!offerFullscreen} />
      {offerFullscreen ? copy.skip : copy.start}
    </button>
  </div>
</NativeSheet>

<style>
  .entry-body {
    display: grid;
    gap: 8px;
    margin-bottom: 12px;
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

  .entry-listen {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    margin-bottom: 12px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    font-size: 14.5px;
    line-height: 1.4;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .entry-listen.is-unavailable {
    color: var(--text-secondary);
    cursor: default;
  }

  .entry-listen input {
    flex: none;
    width: 21px;
    height: 21px;
    margin: 0;
    accent-color: var(--text-primary);
  }

  @media (forced-colors: none) {
    .entry-listen input {
      appearance: none;
      display: grid;
      place-content: center;
      color: inherit;
      border: 1.5px solid color-mix(in srgb, currentColor 62%, transparent);
      border-radius: 7px;
      cursor: inherit;
    }

    .entry-listen input:checked {
      background: currentColor;
      border-color: transparent;
    }

    .entry-listen input:checked::after {
      content: '';
      width: 5px;
      height: 10px;
      border: solid var(--bg);
      border-width: 0 2px 2px 0;
      transform: translateY(-1px) rotate(45deg);
    }
  }

  .entry-listen small {
    display: block;
    font-size: 13px;
  }

  .entry-actions {
    --focus-ring: color-mix(in srgb, var(--text-primary) 70%, transparent);
    display: grid;
    gap: 8px;
    width: 100%;
  }

  .entry-primary,
  .entry-secondary {
    position: relative;
    isolation: isolate;
    min-height: 48px;
    padding: 0 20px;
    border: 0;
    border-radius: var(--sheet-action-radius);
    background: none;
    color: var(--lg-ink);
    font-family: var(--font-ui);
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      transform var(--dur-glass-settle) var(--ease-glass-settle),
      opacity 180ms ease;
  }

  .entry-primary {
    font-weight: 600;
  }

  .entry-secondary {
    min-height: 44px;
  }

  .entry-primary:focus-visible,
  .entry-secondary:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .entry-primary,
    .entry-secondary {
      transition: none;
    }
  }
</style>
