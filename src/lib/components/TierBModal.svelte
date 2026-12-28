<script lang="ts">
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import { tick } from 'svelte';
  import { fly } from 'svelte/transition';
  import type { TierBEnrichment } from '../types';
  import type { CatalogLookup } from '../tier-b';
  import { loadTierBParser } from '../preload';
  import { DAILY_TRACKS_CSV } from '../history-files';
  import { APPLE_PRIVACY_URL, downloadReminder, reminderCalendar, reminderTime } from '../history-reminder';
  import type { MessageKey } from '../i18n';
  import { historyReminder } from '../i18n/history-reminder';
  import requestLink from '../assets/privacy/request-link.png';
  import mediaTitle from '../assets/privacy/media-title.png';
  import mediaBox from '../assets/privacy/media-box.png?no-inline';
  import completeRequest from '../assets/privacy/complete.png';
  import { i18n } from '../i18n/store.svelte';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import ListExpansion from '../ui/ListExpansion.svelte';
  import GlassLens from '../ui/GlassLens.svelte';
  import NativeSheet from './NativeSheet.svelte';

  interface Props {
    open: boolean;
    existing: TierBEnrichment | null;
    year: number;
    isParsing: boolean;
    failure: MessageKey | null;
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
    open, existing, year, isParsing, failure, onClose, onSelectFile, onClearTierB,
    catalogAvailable, loadingCatalog, catalogProgress, onFillCatalog, onConnectAppleMusic,
  }: Props = $props();
  let catalog = $state(true);
  let byName = $state(false);

  type Step = 'guide' | 'upload';

  const ACCEPT = '.zip,.csv,application/zip,text/csv';
  const PRIVACY_HOST = 'privacy.apple.com';

  let step = $state<Step>('guide');
  let detailsOpen = $state(false);
  let isDragging = $state(false);
  let lookingUp = $state(false);
  let reminder = $state<Date | 'failed'>();
  let showScreens = $state(false);
  const stepsId = $props.id();
  const csvHintId = stepsId + '-csv';
  const suggestCsvInAlert = $derived(failure === 'tierB.noHistory' || failure === 'tierB.parseError'
    || failure === 'tierB.nestedZip' || failure === 'tierB.zipError');
  let flow = $state<HTMLDivElement>();

  $effect(() => {
    if (open) {
      step = existing ? 'upload' : 'guide';
      detailsOpen = false;
      isDragging = false;
      byName = false;
      reminder = undefined;
      showScreens = false;
    }
  });

  const title = $derived(i18n.t(existing ? 'facts.manageAction' : 'tierB.title'));
  const importing = $derived(isParsing && !lookingUp);

  const guideSteps = $derived(
    [
      i18n.t('tierB.guideStep1'),
      i18n.t('tierB.guideStep2'),
      i18n.t('tierB.guideStep3'),
      i18n.t('tierB.guideStep4'),
    ].map(splitAtPrivacyHost),
  );

  const reminderCopy = $derived(historyReminder[i18n.locale]);
  const reminderNote = $derived.by(() => {
    if (!reminder) return '';
    if (reminder === 'failed') return reminderCopy.failed;
    return reminderCopy.guidance(new Intl.DateTimeFormat(i18n.meta.intl, {
      month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(reminder));
  });

  function saveReminder() {
    const now = new Date();
    try {
      downloadReminder(reminderCalendar(now, reminderCopy));
      reminder = reminderTime(now);
    } catch {
      reminder = 'failed';
    }
    void tick().then(() => flow?.querySelector('.reminder')?.scrollIntoView({ block: 'nearest' }));
  }

  function splitAtPrivacyHost(text: string) {
    const at = text.indexOf(PRIVACY_HOST);
    if (at < 0) return { lead: text, linked: false, tail: '' };
    return { lead: text.slice(0, at), linked: true, tail: text.slice(at + PRIVACY_HOST.length) };
  }

  async function goTo(next: Step) {
    step = next;
    detailsOpen = false;
    await tick();
    flow?.closest('.sheet-body')?.scrollTo({ top: 0 });
    const target = next === 'upload' ? 'input[type="file"]' : '[data-action="import-upload"]';
    flow?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }

  function stepMotion(node: HTMLElement, page: Step) {
    return fly(node, {
      x: page === 'guide' ? '-100%' : '100%',
      opacity: 1,
      duration: prefersReducedMotion() ? 0 : 300,
    });
  }

  function accept(file: File | undefined) {
    if (!file || isParsing) return;
    const lookup = !catalogAvailable || !catalog ? 'offline' : byName ? 'title' : 'id';
    lookingUp = false;
    onSelectFile(file, lookup);
  }

  function fillCatalog(byName: boolean) {
    lookingUp = true;
    onFillCatalog(byName);
  }

  function handleInput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    accept(input.files?.[0]);
    input.value = '';
  }

  function revealError(node: HTMLElement) {
    node.closest('.sheet-body')?.scrollTo({ top: 0, behavior: 'instant' });
    return fitReading(node, i18n.locale, '.error-message');
  }

  function dropTarget(node: HTMLElement) {
    const events = new AbortController();
    const { signal } = events;
    const carriesFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');
    node.addEventListener('dragover', event => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      isDragging = !isParsing;
    }, { signal });
    node.addEventListener('dragleave', event => {
      if (!(event.relatedTarget instanceof Node && node.contains(event.relatedTarget))) isDragging = false;
    }, { signal });
    node.addEventListener('drop', event => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      isDragging = false;
      accept(event.dataTransfer?.files[0]);
    }, { signal });
    return () => events.abort();
  }
</script>

{#snippet csvHint()}
  <p class="csv-hint" id={csvHintId}>
    {i18n.t('tierB.csvHint')}
    <strong dir="ltr">{DAILY_TRACKS_CSV}</strong>
  </p>
{/snippet}

<NativeSheet analysisScreen={step === 'guide' ? 'import-guide' : 'import-upload'} {open} title="" ariaLabel={title} {onClose}>
  <h2 class="sheet-title">{title}</h2>
  <div class="tier-b-flow" bind:this={flow}>
    <ListExpansion>
      {#if step === 'guide'}
        <div class="tier-b-step" transition:stepMotion={'guide'} {@attach node => fitReading(node, i18n.locale, '.lead, .step-text, .privacy')}>
          <p class="lead"><ReadingText text={i18n.t('tierB.guideSubtitle')} /></p>

          <button
            type="button"
            data-action="import-screens"
            class="guide-screens"
            aria-expanded={showScreens}
            aria-controls={stepsId}
            onclick={() => (showScreens = !showScreens)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
              <rect x="2" y="4" width="20" height="16" rx="4" />
              <circle cx="8" cy="9.5" r="1.5" />
              <path d="m3 18 5-5 3 3 5-6 6 6" />
            </svg>
            {i18n.t('tierB.guideScreens')}
            <svg class="disclosure" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m3 6 5 5 5-5" />
            </svg>
          </button>
          <ol class="steps" id={stepsId}>
            {#each guideSteps as item, index (index)}
              <li>
                <span class="step-index" aria-hidden="true">{index + 1}</span>
                <span class="step-text"><ReadingText text={item.lead} />{#if item.linked}<a
                      href={APPLE_PRIVACY_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-action="apple-privacy-link"
                      class="step-link">{PRIVACY_HOST}<span aria-hidden="true">↗</span></a>{/if}<ReadingText text={item.tail} /></span>
                {#if showScreens && index < 3}
                  <span class="step-preview" lang="en">
                    {#if index === 0}
                      <img src={requestLink} alt="Request a copy of your data" width="207" height="30" />
                    {:else if index === 1}
                      <img src={mediaTitle} alt="Apple Media Services information" width="235" height="25" />
                      <img class="media-box" src={mediaBox} alt="" width="30" height="30" />
                    {:else}
                      <img src={completeRequest} alt="Complete request" width="239" height="43" />
                    {/if}
                  </span>
                {/if}
              </li>
            {/each}
          </ol>

          <p class="privacy"><ReadingText text={i18n.t('tierB.guidePrivacy')} /></p>

          <div class="actions">
            <button data-action="import-upload" type="button" class="primary-btn" onclick={() => goTo('upload')}>
              <GlassLens tone="light" prominent />
              {i18n.t('tierB.startImport')}
            </button>
            <div class="reminder">
              <div role="status">
                {#if reminderNote}
                  <p class="reminder-note" {@attach node => fitReading(node, i18n.locale)}><ReadingText text={reminderNote} /></p>
                {/if}
              </div>
              <button data-action="import-reminder" type="button" class="secondary-btn" onclick={saveReminder}>
                <GlassLens />
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="16" rx="3.5" />
                  <path d="M7.5 3v4M16.5 3v4M3 10h18M12 13v5M9.5 15.5h5" />
                </svg>
                {reminderCopy.action}
              </button>
            </div>
          </div>
        </div>
      {:else}
        <div class="tier-b-step" transition:stepMotion={'upload'} {@attach dropTarget}>
          {#if failure}
            <div class="error" role="alert" {@attach revealError}>
              <div class="error-message"><ReadingText text={i18n.t(failure, { year })} /></div>
              {#if suggestCsvInAlert}
                {@render csvHint()}
              {/if}
            </div>
          {/if}

          {#if existing}
            {#await loadTierBParser() then { HistoryDetails }}
              <HistoryDetails
                {existing} bind:expanded={detailsOpen} {isParsing} {catalogAvailable} loadingCatalog={loadingCatalog && lookingUp}
                {catalogProgress} onFillCatalog={fillCatalog} {onConnectAppleMusic} {onClearTierB}
              />
            {/await}
          {/if}

          <div class="import" class:is-replacing={existing}>
            {#if catalogAvailable}
              <label class="catalog">
                <input type="checkbox" bind:checked={catalog} disabled={isParsing} onchange={() => byName = false} />
                <span>{i18n.t('tierB.catalog')}<small>{i18n.t('tierB.catalogPrivacy')}</small></span>
              </label>
              {#if catalog && !existing}
                <label class="catalog by-title">
                  <input type="checkbox" bind:checked={byName} disabled={isParsing} />
                  <span>{i18n.t('tierB.titlePrivacy')}</span>
                </label>
              {/if}
            {/if}

            {#if !suggestCsvInAlert}
              {@render csvHint()}
            {/if}

            <label class="dropzone" data-action="import-pick" class:is-dragging={isDragging} class:is-busy={isParsing}>
              <input type="file" accept={ACCEPT} aria-describedby={csvHintId} disabled={isParsing} onchange={handleInput} />
              <span class="drop-cta" aria-hidden="true">
                <GlassLens tone="light" prominent />
                <svg viewBox="0 0 24 24" width="24" height="24">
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
                {#if importing}
                  {i18n.t(loadingCatalog ? 'tierB.loadingCatalog' : 'tierB.parsing')}
                  {#if loadingCatalog && catalogProgress}
                    {#await loadTierBParser() then { RollingNumber }}
                      <span class="tabular"><RollingNumber value={catalogProgress} /></span>
                    {/await}
                  {/if}
                {:else if isDragging}
                  {i18n.t('tierB.dropActive')}
                {:else}
                  <span class="with-pointer">{i18n.t('tierB.dropTitle')}</span>
                  <span class="with-touch">{i18n.t('tierB.chooseFile')}</span>
                {/if}
              </span>
              <span class="drop-hint" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{i18n.t('tierB.dropHint', { year })}</span>
            </label>
          </div>

          {#if !existing || detailsOpen}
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
          {/if}
        </div>
      {/if}
    </ListExpansion>
  </div>
</NativeSheet>

<style>
  :global(.sheet-host .sheet[data-screen^='import-']) {
    --head-inset: 14px;
    overflow: clip;
  }

  :global(.sheet-host .sheet[data-screen^='import-'] .sheet-handle) {
    position: absolute;
    inset: 0 64px auto;
    z-index: 2;
  }

  :global(.sheet-host .sheet[data-screen^='import-'] .sheet-head) {
    position: absolute;
    top: calc(var(--head-inset) + var(--sheet-border));
    right: calc(var(--sheet-gutter) + var(--sheet-border));
    z-index: 2;
    padding: 0;
  }

  :global(.sheet-host .sheet[data-screen^='import-'] .sheet-close) {
    padding: 5px;
    background: color-mix(in srgb, var(--glass-face, var(--lg-base)) 40%, transparent) content-box;
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
  }

  :global(.sheet-host .sheet[data-screen^='import-'] .sheet-body) {
    padding-top: var(--head-inset);
    -webkit-mask-image: linear-gradient(transparent, #000 var(--head-inset));
    mask-image: linear-gradient(transparent, #000 var(--head-inset));
  }

  .sheet-title {
    display: flex;
    align-items: center;
    min-height: 44px;
    margin: 0 48px 10px 0;
    font-size: clamp(19px, 3vw, 22px);
    line-height: 1.25;
    font-weight: 600;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }

  .tier-b-flow {
    position: relative;
    overflow: clip;
    margin: -5px;
    padding-top: 2px;
    font-family: var(--font-ui);
  }

  .tier-b-step {
    padding: 5px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .tier-b-step:global([inert]) {
    position: absolute;
    inset: 2px 0 auto;
  }

  .lead {
    margin: 0 2px;
    font-size: 14px;
    line-height: 1.55;
    color: var(--text-secondary);
  }

  .guide-screens {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 6px;
    min-height: 44px;
    margin: -12px 2px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-primary);
    font: 500 14px/1.4 var(--font-ui);
    cursor: pointer;
  }

  .guide-screens[aria-expanded='true'] .disclosure {
    transform: rotate(180deg);
  }

  .steps {
    --step-inset: 16px;
    --step-size: 22px;
    display: grid;
    gap: 14px;
    list-style: none;
    margin: 0;
    padding: var(--step-inset);
    border-radius: calc(var(--step-inset) + var(--step-size) / 2);
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .steps li {
    display: grid;
    grid-template-columns: var(--step-size) minmax(0, 1fr);
    align-items: start;
    gap: 8px 12px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-primary);
  }

  .step-index {
    display: inline-grid;
    place-items: center;
    width: var(--step-size);
    height: var(--step-size);
    border-radius: 50%;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .step-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .step-preview {
    grid-column: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 5px;
    border-radius: 12px;
    background: white;
  }

  .step-preview img {
    min-width: 0;
    max-width: 100%;
    height: auto;
  }

  .step-preview .media-box {
    flex: none;
    outline: 1.5px solid #0071e3;
    outline-offset: -2px;
    border-radius: 50%;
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

  .import {
    display: grid;
    gap: 10px;
  }

  .import.is-replacing,
  .error + :global(*) {
    margin-top: 14px;
  }

  .catalog {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 44px;
    padding: 4px 6px;
    font-size: 14px;
    line-height: 1.45;
    color: var(--text-primary);
    cursor: pointer;
  }

  .catalog small {
    display: block;
    margin-top: 1px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-muted);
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
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 4px;
    min-height: 168px;
    padding: 20px;
    border: 1.5px dashed color-mix(in srgb, var(--text-primary) 26%, transparent);
    border-radius: var(--radius-panel);
    text-align: center;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 220ms var(--ease-tactile);
  }

  .is-replacing .dropzone {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto auto;
    justify-items: start;
    gap: 1px 14px;
    min-height: 80px;
    padding: 14px 16px;
    text-align: start;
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
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
  }

  .dropzone.is-dragging {
    border-style: solid;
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

  .drop-cta {
    position: relative;
    isolation: isolate;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-bottom: 8px;
    border-radius: 50%;
    color: var(--lg-ink);
  }

  .csv-hint {
    margin: 0;
    color: var(--text-secondary);
    text-align: center;
    text-wrap: balance;
    font-size: 12px;
    line-height: 1.5;
  }

  .csv-hint strong {
    display: block;
    color: var(--text-primary);
    font-size: 13px;
    font-weight: 500;
    overflow-wrap: anywhere;
    -webkit-touch-callout: default;
    -webkit-user-select: all;
    user-select: all;
  }

  .error .csv-hint {
    margin-top: 6px;
    text-align: start;
  }

  .is-replacing .drop-cta {
    grid-row: 1 / 3;
    align-self: center;
    width: 44px;
    height: 44px;
    margin: 0;
  }

  .drop-title {
    align-self: end;
    font-size: 15px;
    font-weight: 500;
    line-height: 1.4;
    color: var(--text-primary);
  }

  .with-touch {
    display: none;
  }

  @media (hover: none) and (pointer: coarse) {
    .with-touch {
      display: inline;
    }

    .with-pointer {
      display: none;
    }
  }

  .drop-hint {
    align-self: start;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-muted);
  }

  .error {
    margin: 0;
    overflow-wrap: anywhere;
    padding: 11px 14px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--lg-ink) 8%, transparent);
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-primary);
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .reminder {
    display: grid;
  }

  .reminder-note {
    margin: 4px 4px 12px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .primary-btn,
  .secondary-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    position: relative;
    isolation: isolate;
    min-height: 50px;
    padding: 0 18px;
    border: 0;
    border-radius: var(--sheet-action-radius);
    background: none;
    color: var(--lg-ink);
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 500;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .secondary-btn {
    padding-block: 8px;
    font-size: 15px;
    color: var(--text-primary);
  }

  .guide-screens:focus-visible,
  .primary-btn:focus-visible,
  .secondary-btn:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .guide-back {
    position: relative;
    align-self: center;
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

  .guide-back:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    :global(.sheet-host .sheet[data-screen^='import-'] .sheet-close) {
      background-color: var(--lg-base);
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }

  @media (min-width: 720px) {
    :global(.sheet-host .sheet[data-screen^='import-']) {
      --head-inset: var(--sheet-gutter);
    }
  }
</style>
