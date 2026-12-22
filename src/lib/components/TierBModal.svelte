<script lang="ts">
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import type { TierBEnrichment } from '../types';
  import type { CatalogLookup } from '../tier-b';
  import { historyNote, historyStats } from '../history-summary';
  import { i18n } from '../i18n/store.svelte';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import { SHEET_RESIZE_MS, sheetEase } from '../motion/sheet-physics';
  import GlassLens from '../ui/GlassLens.svelte';
  import NativeSheet from './NativeSheet.svelte';

  interface Props {
    open: boolean;
    existing: TierBEnrichment | null;
    year: number;
    isParsing: boolean;
    errorMessage: string | null;
    onClose: () => void;
    catalogAvailable: boolean;
    loadingCatalog: boolean;
    catalogProgress: string;
    onFillCatalog: (byName: boolean) => void;
    onSelectFile: (file: File, lookup: CatalogLookup) => void;
    onConnectAppleMusic: () => void;
    onClearTierB: () => void;
  }

  let {
    open, existing, year, isParsing, errorMessage, onClose, onSelectFile, onClearTierB,
    catalogAvailable, loadingCatalog, catalogProgress, onFillCatalog, onConnectAppleMusic,
  }: Props = $props();
  let catalog = $state(true);
  let byName = $state(false);
  const chart = $derived(existing?.chart);

  type Step = 'guide' | 'upload';

  const ACCEPT = '.zip,.csv,application/zip,text/csv';
  const PRIVACY_HOST = 'privacy.apple.com';
  const PRIVACY_URL = 'https://privacy.apple.com';
  const STEP_EXIT_MS = 180;
  const STEP_RISE_PX = 10;

  let step = $state<Step>('guide');
  let isDragging = $state(false);
  let flow = $state<HTMLDivElement>();

  $effect(() => {
    if (open) {
      step = existing ? 'upload' : 'guide';
      isDragging = false;
      byName = false;
    }
  });

  const guideSteps = $derived(
    [
      i18n.t('tierB.guideStep1'),
      i18n.t('tierB.guideStep2'),
      i18n.t('tierB.guideStep3'),
      i18n.t('tierB.guideStep4'),
    ].map(splitAtPrivacyHost),
  );

  const stats = $derived(existing ? historyStats(existing, i18n.locale) : []);
  const note = $derived(existing ? historyNote(existing, i18n.locale) : '');

  function splitAtPrivacyHost(text: string) {
    const at = text.indexOf(PRIVACY_HOST);
    if (at < 0) return { lead: text, linked: false, tail: '' };
    return { lead: text.slice(0, at), linked: true, tail: text.slice(at + PRIVACY_HOST.length) };
  }

  function goTo(next: Step) {
    step = next;
    flow?.closest('.sheet-body')?.scrollTo({ top: 0 });
  }

  function stepIn(_node: HTMLElement): TransitionConfig {
    return {
      duration: prefersReducedMotion() ? 0 : SHEET_RESIZE_MS,
      easing: sheetEase,
      css: (t, u) => `opacity: ${t}; transform: translate3d(0, ${(u * STEP_RISE_PX).toFixed(2)}px, 0)`,
    };
  }

  function stepOut(node: HTMLElement): TransitionConfig {
    const { offsetTop, offsetLeft, offsetWidth } = node;
    Object.assign(node.style, {
      position: 'absolute',
      top: `${offsetTop}px`,
      left: `${offsetLeft}px`,
      width: `${offsetWidth}px`,
      pointerEvents: 'none',
    });
    return {
      duration: prefersReducedMotion() ? 0 : STEP_EXIT_MS,
      easing: sheetEase,
      css: (t) => `opacity: ${t}`,
    };
  }

  function accept(file: File | undefined) {
    if (!file || isParsing) return;
    const lookup = !catalogAvailable || !catalog ? 'offline' : byName ? 'title' : 'id';
    onSelectFile(file, lookup);
  }

  function handleInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    accept(input.files?.[0]);
    input.value = '';
  }

  function dropTarget(node: HTMLElement) {
    const over = (event: DragEvent) => {
      event.preventDefault();
      isDragging = true;
    };
    const leave = () => (isDragging = false);
    const drop = (event: DragEvent) => {
      event.preventDefault();
      isDragging = false;
      accept(event.dataTransfer?.files[0]);
    };
    node.addEventListener('dragover', over);
    node.addEventListener('dragleave', leave);
    node.addEventListener('drop', drop);
    return () => {
      node.removeEventListener('dragover', over);
      node.removeEventListener('dragleave', leave);
      node.removeEventListener('drop', drop);
    };
  }
</script>

<div class="tier-b-palette">
  <NativeSheet analysisScreen={step === 'guide' ? 'import-guide' : 'import-upload'} {open} title={i18n.t(existing ? 'facts.manageAction' : 'tierB.title')} tint={74} blur={16} {onClose}>
    <div class="tier-b-flow" bind:this={flow}>
      {#if step === 'guide'}
        <div class="tier-b-step" in:stepIn out:stepOut {@attach node => fitReading(node, i18n.locale, '.lead, .step-text, .privacy')}>
          <p class="lead"><ReadingText text={i18n.t('tierB.guideSubtitle')} /></p>

          <ol class="steps">
            {#each guideSteps as item, index (index)}
              <li>
                <span class="step-index" aria-hidden="true">{index + 1}</span>
                <span class="step-text"><ReadingText text={item.lead} />{#if item.linked}<a
                      href={PRIVACY_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-action="apple-privacy-link"
                      class="step-link">{PRIVACY_HOST}<span aria-hidden="true">↗</span></a>{/if}<ReadingText text={item.tail} /></span>
              </li>
            {/each}
          </ol>

          <p class="privacy"><ReadingText text={i18n.t('tierB.guidePrivacy')} /></p>

          <div class="actions">
            <button data-action="import-upload" type="button" class="primary-btn" onclick={() => goTo('upload')}>
              <GlassLens tone="light" prominent />
              {i18n.t('tierB.startImport')}
            </button>
          </div>
        </div>
      {:else}
        <div class="tier-b-step" in:stepIn out:stepOut>
          {#if errorMessage}
            <p class="error" role="alert" {@attach node => fitReading(node, i18n.locale)}><ReadingText text={errorMessage} /></p>
          {/if}

          {#if existing}
            <section class="existing" aria-label={existing.sourceFileName}>
              <p class="existing-file">{existing.sourceFileName}</p>
              <p class="date-range">{existing.firstPlayDate} – {existing.lastPlayDate}</p>
              <dl class="stats">
                {#each stats as stat (stat.label)}
                  <div class="stat">
                    <dt>{stat.label}</dt>
                    <dd>{stat.value}</dd>
                  </div>
                {/each}
              </dl>
              {#if note}
                <p class="history-note"><ReadingText text={note} /></p>
              {/if}
              {#if chart}
                <div class="chart-summary">
                  <p class="coverage">{i18n.t('tierB.coverage', {
                    covers: i18n.number(chart.covers), details: i18n.number(chart.details), total: i18n.number(chart.total),
                  })}</p>
                  {#if chart.equivalents}
                    <p>{i18n.t('tierB.equivalents', { n: i18n.number(chart.equivalents) })}</p>
                  {/if}
                  {#if chart.searched}
                    <p>{i18n.t('tierB.searched', { n: i18n.number(chart.searched) })}</p>
                  {/if}
                  {#if loadingCatalog}
                    <p class="tabular" role="status">{i18n.t('tierB.loadingCatalog')} {catalogProgress}</p>
                  {:else if catalogAvailable}
                    {#if chart.canRetry}
                      <button data-action="import-lookup" type="button" class="lookup" disabled={isParsing}
                        onclick={() => onFillCatalog(false)}>
                        <GlassLens />
                        {i18n.t('tierB.retryCatalog')}
                      </button>
                    {/if}
                    {#if chart.canSearch}
                      <p>{i18n.t('tierB.titlePrivacy')}</p>
                      <button data-action="import-lookup" type="button" class="lookup" disabled={isParsing}
                        onclick={() => onFillCatalog(true)}>
                        <GlassLens />
                        {i18n.t('tierB.lookup')}
                      </button>
                    {/if}
                  {/if}
                  {#if chart.shared !== undefined}
                    <p class="overlap">{i18n.t('tierB.shared', {
                      shared: i18n.number(chart.shared), apple: i18n.number(chart.officialTotal!), local: i18n.number(chart.total),
                    })}</p>
                  {:else if catalogAvailable}
                    <button data-action="connect" type="button" class="primary-btn" disabled={isParsing} onclick={onConnectAppleMusic}>
                      <GlassLens tone="light" prominent />
                      {i18n.t('tierB.connect')}
                    </button>
                  {/if}
                </div>
              {/if}
            </section>
          {/if}

          {#if catalogAvailable}
            <label class="catalog">
              <input type="checkbox" bind:checked={catalog} disabled={isParsing} onchange={() => byName = false} />
              <span>{i18n.t('tierB.catalog')}</span>
            </label>
            {#if catalog && !existing}
              <label class="catalog by-title">
                <input type="checkbox" bind:checked={byName} disabled={isParsing} />
                <span>{i18n.t('tierB.titlePrivacy')}</span>
              </label>
            {/if}
          {/if}

          <label class="dropzone" data-action="import-pick" class:is-dragging={isDragging} class:is-busy={isParsing} {@attach dropTarget}>
            <input type="file" accept={ACCEPT} disabled={isParsing} onchange={handleInput} />
            <span class="drop-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="26" height="26">
                <path
                  d="M12 15V5m0 0l-4 4m4-4l4 4M4 15.5v2A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-2"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.65"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </span>
            <span class="drop-title">
              {isParsing ? i18n.t(loadingCatalog ? 'tierB.loadingCatalog' : 'tierB.parsing') : isDragging ? i18n.t('tierB.dropActive') : i18n.t('tierB.dropTitle')}
              {#if loadingCatalog && catalogProgress}<span class="tabular">{catalogProgress}</span>{/if}
            </span>
            <span class="drop-hint" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{i18n.t('tierB.dropHint', { year })}</span>
            <span class="drop-cta"><GlassLens tone="light" prominent />{i18n.t('tierB.chooseFile')}</span>
          </label>

          <div class="footer-links">
            <button
              data-action="import-guide"
              type="button"
              class="guide-back"
              disabled={isParsing}
              onclick={() => goTo('guide')}
            >
              <GlassLens />
              <span>{i18n.t('tierB.backToGuide')}</span>
            </button>
            {#if existing}
              <button data-action="import-clear" type="button" class="clear" disabled={isParsing} onclick={onClearTierB}>
                {i18n.t('tierB.clear')}
              </button>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  </NativeSheet>
</div>

<style>
  .tier-b-palette {
    --bg: #161412;
    --text-primary: #f1ebe2;
    --text-secondary: #c4baad;
    --text-muted: #8f867b;
    --border: rgba(241, 235, 226, 0.14);

    display: contents;
  }

  .tier-b-flow {
    position: relative;
    padding-top: 2px;
    font-family: var(--font-ui);
  }

  .tier-b-step {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .lead {
    margin: 0 2px;
    font-size: 14px;
    line-height: 1.55;
    color: var(--text-secondary);
  }

  .steps {
    display: grid;
    gap: 14px;
    list-style: none;
    margin: 0;
    padding: 16px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .steps li {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-primary);
  }

  .step-index {
    flex-shrink: 0;
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin-top: -1px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .step-text {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .step-link {
    border-radius: 4px;
    color: var(--text-primary);
    font-weight: 600;
    text-decoration-line: underline;
    text-decoration-color: color-mix(in srgb, var(--text-primary) 48%, transparent);
    text-decoration-thickness: 1.5px;
    text-underline-offset: 3px;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
    transition:
      color 180ms var(--ease-color),
      text-decoration-color 180ms var(--ease-color),
      background-color 180ms var(--ease-color);
  }

  .step-link span {
    display: inline-block;
    margin-left: 2px;
    font-size: 0.85em;
    font-weight: 500;
    text-decoration: none;
  }

  .step-link:hover {
    text-decoration-color: currentColor;
    background-color: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .step-link:active {
    background-color: color-mix(in srgb, var(--text-primary) 16%, transparent);
  }

  .step-link:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 2px;
  }

  .privacy {
    margin: 0 4px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-muted);
  }

  .existing {
    padding: 14px 16px 16px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .existing-file {
    margin: 0;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .date-range {
    margin: 5px 0 0;
    font-family: var(--font-mono);
    font-size: 12px;
  }

  .history-note {
    margin: 14px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px 16px;
    margin: 12px 0 0;
  }

  .stat dt {
    font-size: 12px;
    color: var(--text-muted);
  }

  .stat dd {
    margin: 3px 0 0;
    font-size: 17px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }

  .chart-summary {
    display: grid;
    gap: 10px;
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid var(--border);
  }

  .chart-summary p,
  .catalog {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .lookup {
    position: relative;
    isolation: isolate;
    background: none;
    min-height: 40px;
    padding: 6px 12px;
    border: 0;
    border-radius: 999px;
    color: var(--text-primary);
    cursor: pointer;
    font: inherit;
    font-size: 14px;
  }

  .chart-summary .primary-btn {
    min-height: 40px;
    font-size: 14px;
  }

  .catalog {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px;
    min-height: 44px;
    cursor: pointer;
  }

  .catalog input {
    margin: 0;
    width: 18px;
    height: 18px;
    accent-color: var(--text-primary);
    flex: none;
  }

  .dropzone {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 196px;
    padding: 24px 20px;
    border: 1.5px dashed color-mix(in srgb, var(--text-primary) 26%, transparent);
    border-radius: 22px;
    background: color-mix(in srgb, var(--text-primary) 5%, transparent);
    text-align: center;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 180ms ease,
      border-color 180ms ease,
      transform 220ms var(--ease-tactile);
  }

  .dropzone input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .dropzone:hover:not(.is-busy),
  .dropzone.is-dragging {
    border-color: color-mix(in srgb, var(--text-primary) 68%, transparent);
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .dropzone.is-dragging {
    transform: scale(1.015);
  }

  .dropzone:has(input:focus-visible) {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .dropzone.is-busy {
    opacity: 0.65;
    cursor: progress;
  }

  .drop-icon {
    display: inline-grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    color: var(--text-primary);
  }

  .drop-title {
    font-size: 15px;
    font-weight: 500;
    color: var(--text-primary);
  }

  .drop-hint {
    max-width: 280px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-muted);
  }

  .drop-cta {
    position: relative;
    isolation: isolate;
    margin-top: 4px;
    padding: 8px 18px;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 500;
    color: var(--lg-ink);
  }

  .error {
    margin: 0;
    padding: 11px 14px;
    border-radius: 14px;
    background: rgba(181, 87, 75, 0.16);
    font-size: 13px;
    line-height: 1.5;
    color: #f0b4aa;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .primary-btn {
    position: relative;
    isolation: isolate;
    min-height: 50px;
    padding: 0 18px;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--lg-ink);
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 500;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .primary-btn:active {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .primary-btn:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .footer-links {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 10px;
  }

  .guide-back {
    position: relative;
    isolation: isolate;
    min-height: 36px;
    padding: 0 14px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 13px;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .clear {
    min-height: 36px;
    padding: 0 12px;
    border: 0;
    background: none;
    font-family: var(--font-ui);
    font-size: 13px;
    color: #ff8a7a;
    cursor: pointer;
  }

  .clear:hover,
  .clear:focus-visible {
    color: #ffb1a5;
    outline: none;
  }

  .clear:disabled,
  .guide-back:disabled {
    opacity: 0.55;
    cursor: progress;
  }
</style>
