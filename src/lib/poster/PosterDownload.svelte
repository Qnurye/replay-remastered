<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { diagnostics } from '../diagnostics';
  import { i18n } from '../i18n/store.svelte';
  import type { ReportAction } from '../metrics';
  import { createModuleLoader, withModuleTimeout } from '../preload';
  import type { ReplayReport, SlideId, SlidePalette } from '../types';
  import GlassLens from '../ui/GlassLens.svelte';
  import { capturePage } from './compose-page';
  import type { ComposePage } from './page';
  import PosterSavePreview from './PosterSavePreview.svelte';
  import { beginExport, exportPoster } from './share';

  interface Props {
    button?: HTMLButtonElement;
    source?: ComposePage;
    slide: SlideId;
    label: string;
    palette: SlidePalette;
    report: ReplayReport;
    heavy: boolean;
    disabled: boolean;
    onReportAction: (event: ReportAction) => void;
    onReloadNotice: () => void;
  }

  let { button = $bindable(), source, slide, label, palette, report, heavy, disabled, onReportAction, onReloadNotice }: Props = $props();
  let preview = $state.raw<{ blob: Blob; fileName: string; label: string; screen: SlideId }>();
  let saving = $state(false);
  let failed = $state<SlideId>();
  let reset: ReturnType<typeof setTimeout>;
  let disposed = false;
  const title = $derived(saving ? i18n.t('slide10.saving') : i18n.t('slide10.save'));
  const loadRenderer = createModuleLoader(() => withModuleTimeout(import('./render-page'), 10_000));

  onMount(() => void loadRenderer().catch(() => {}));
  onDestroy(() => {
    disposed = true;
    clearTimeout(reset);
  });

  async function save() {
    if (!source || saving || disabled) return;
    const id = slide;
    const chapter = label;
    const finish = beginExport('save', id, 'chapter', onReportAction);
    const fileName = `replay-remastered-${report.year}-${id}.png`;
    let missingRenderer = false;
    saving = true;
    failed = undefined;
    try {
      const page = capturePage({ report, palette, locale: i18n.locale, heavy }, source);
      const { pagePng } = await loadRenderer().catch(error => {
        missingRenderer = true;
        throw error;
      });
      const blob = await pagePng(page);
      if (disposed) return finish('cancelled');
      const result = await exportPoster('save', blob, fileName, i18n.t('app.title'), onReportAction, finish);
      if (result === 'failed') failed = id;
      if (result === 'preview') preview = { blob, fileName, label: chapter, screen: id };
    } catch (error) {
      if (disposed) return finish('cancelled');
      finish('failed');
      onReportAction({ event: 'poster_export_error', stage: 'render', ...diagnostics('poster', error) });
      if (missingRenderer && navigator.onLine) onReloadNotice();
      else failed = id;
    } finally {
      saving = false;
      clearTimeout(reset);
      if (failed && !disposed) reset = setTimeout(() => (failed = undefined), 3000);
    }
  }
</script>

{#if slide === 'share-poster'}
  <span class="reserve" aria-hidden="true"></span>
{:else}
  <button
    data-action="poster-save"
    type="button"
    class="download"
    bind:this={button}
    {title}
    aria-label={`${title}, ${label}`}
    aria-busy={saving}
    aria-disabled={saving}
    disabled={disabled || !source}
    data-interactive
    onclick={save}
  >
    <GlassLens backdrop="floating" refractive />
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path class="arrow" d="M12 3v12m-4.5-4.5L12 15l4.5-4.5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
      <path class="spinner" d="M21 12a9 9 0 1 1-9-9" />
    </svg>
    <span role="status">{failed === slide ? i18n.t('common.retry') : ''}</span>
  </button>
{/if}

{#if preview}
  <PosterSavePreview {...preview} {onReportAction} onClose={() => (preview = undefined)} />
{/if}

<style>
  .reserve {
    flex: none;
    height: calc(var(--chrome-size) + var(--chrome-inset) + 3px);
  }

  .download {
    position: sticky;
    top: calc(3px + var(--chrome-inset));
    z-index: 10;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    flex: none;
    width: var(--chrome-size);
    height: var(--chrome-size);
    margin: var(--chrome-inset) var(--chrome-gutter) 3px auto;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--lg-ink);
    cursor: pointer;
    pointer-events: auto;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 240ms ease,
      var(--glass-color-transition),
      transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .download:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .download:disabled {
    cursor: default;
  }

  .spinner {
    transform-origin: center;
    opacity: 0;
  }

  .download[aria-busy='true'] .arrow,
  .download[aria-busy='true'] .spinner {
    transition: opacity 100ms ease 140ms;
  }

  .download[aria-busy='true'] .arrow {
    opacity: 0;
  }

  .download[aria-busy='true'] .spinner {
    opacity: 1;
    animation: spin 800ms linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  @media (prefers-reduced-motion: reduce) {
    .download[aria-busy='true'] .spinner { animation: none; }
  }

  [role='status']:not(:empty) {
    position: absolute;
    right: calc(100% + 8px);
    padding: 7px 12px;
    background: var(--bg);
    border-radius: 12px;
    font: 500 13px var(--font-ui);
    color: var(--text-primary);
    white-space: nowrap;
  }
</style>
