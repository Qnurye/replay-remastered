<script lang="ts" module>
  const STORAGE_KEY = 'replay-remastered:entry-notice:v1';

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
  import { showToolbarTip } from '../report-fullscreen';
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import { reportEntry } from '../i18n/report-entry';
  import { i18n } from '../i18n/store.svelte';
  import NativeSheet from './NativeSheet.svelte';
  import GlassLens from '../ui/GlassLens.svelte';
  import ListenIcon from '../ui/ListenIcon.svelte';

  interface Props {
    open: boolean;
    canListen: boolean;
    onListen: () => void;
    onDismiss: () => void;
  }

  let { open, canListen, onListen, onDismiss }: Props = $props();

  const copy = $derived(reportEntry[i18n.locale]);
  const descriptionId = $props.id();
  let wantsMusic = $state(false);
  const listen = $derived(wantsMusic && canListen);

  function dismiss() {
    rememberDismissal();
    onDismiss();
  }

  function proceed() {
    if (listen) onListen();
    dismiss();
  }

  let showIosTip = $state(false);

  $effect(() => {
    if (!open) return;
    function updateOptions() {
      showIosTip = showToolbarTip();
    }
    updateOptions();
    document.addEventListener('fullscreenchange', updateOptions);
    document.addEventListener('webkitfullscreenchange', updateOptions);
    return () => {
      document.removeEventListener('fullscreenchange', updateOptions);
      document.removeEventListener('webkitfullscreenchange', updateOptions);
    };
  });
</script>

<NativeSheet analysisScreen="entry-notice" {open} title={copy.title} describedBy={descriptionId} onClose={proceed}>
  <div id={descriptionId} class="entry-body" {@attach node => fitReading(node, i18n.locale, 'p', 'caption')}>
    <p class="entry-warning"><ReadingText text={copy.warning} /></p>
    {#if showIosTip}
      <p class="entry-hint"><ReadingText text={copy.iosTip} /></p>
    {/if}
  </div>
  {#if canListen}
    <button
      data-action="preview-toggle"
      type="button"
      class="entry-listen"
      aria-pressed={listen}
      onclick={() => (wantsMusic = !wantsMusic)}
    >
      <span class="listen-mark">
        <GlassLens />
        <ListenIcon on={listen} />
      </span>
      {copy.listen}
    </button>
  {/if}
  <div class="sheet-actions">
    <button data-action="entry-continue" data-initial-focus type="button" class="sheet-primary" onclick={proceed}>
      <GlassLens tone="light" prominent />
      {copy.start}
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

  .entry-body:lang(ko) {
    word-break: keep-all;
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
    width: 100%;
    min-height: 44px;
    margin-bottom: 12px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-primary);
    font-family: var(--font-ui);
    font-size: 14.5px;
    line-height: 1.4;
    text-align: start;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .listen-mark {
    position: relative;
    isolation: isolate;
    display: grid;
    place-items: center;
    flex: none;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    color: var(--lg-ink);
  }

  .entry-listen:focus-visible {
    outline: none;
  }

  .entry-listen:focus-visible .listen-mark {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
</style>
