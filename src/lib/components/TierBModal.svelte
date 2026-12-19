<script lang="ts">
  import type { TierBEnrichment } from '../types';
  import { i18n } from '../i18n/store.svelte';
  import { liquidGlass } from '../ui/liquid-glass';
  import NativeSheet, { trackPress } from './NativeSheet.svelte';

  interface Props {
    open: boolean;
    existing: TierBEnrichment | null;
    year: number;
    isParsing: boolean;
    errorMessage: string | null;
    onClose: () => void;
    onSelectFile: (file: File) => void;
    onClearTierB: () => void;
  }

  let { open, existing, year, isParsing, errorMessage, onClose, onSelectFile, onClearTierB }: Props = $props();

  const ACCEPT = '.zip,.csv,application/zip,text/csv';

  let step = $state<'guide' | 'upload'>('guide');
  let isDragging = $state(false);

  $effect(() => {
    if (open) {
      step = existing ? 'upload' : 'guide';
      isDragging = false;
    }
  });

  const guideSteps = $derived([
    i18n.t('tierB.guideStep1'),
    i18n.t('tierB.guideStep2'),
    i18n.t('tierB.guideStep3'),
    i18n.t('tierB.guideStep4'),
  ]);

  const stats = $derived(
    existing
      ? [
          {
            label: i18n.t('facts.totalMinutes'),
            value: i18n.t('facts.minutesUnit', { value: i18n.number(Math.round(existing.totalMinutes)) }),
          },
          { label: i18n.t('facts.totalPlays'), value: i18n.t('facts.playsUnit', { value: i18n.number(existing.totalPlays) }) },
          { label: i18n.t('facts.skipRate'), value: i18n.percent(existing.skipRate) },
          {
            label: i18n.t('facts.longestStreak'),
            value: i18n.t('facts.daysUnit', { value: i18n.number(existing.longestStreakDays) }),
          },
        ]
      : [],
  );

  function accept(file: File | undefined) {
    if (!file || isParsing) return;
    onSelectFile(file);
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
  <NativeSheet {open} title={i18n.t('tierB.title')} tint={74} blur={16} {onClose}>
    <div class="tier-b-flow" {@attach trackPress}>
      {#if step === 'guide'}
        <p class="lead">{i18n.t('tierB.guideSubtitle')}</p>

        <ol class="steps">
          {#each guideSteps as item, index (index)}
            <li>
              <span class="step-index" aria-hidden="true">{index + 1}</span>
              <span class="step-text">{item}</span>
            </li>
          {/each}
        </ol>

        <p class="privacy">{i18n.t('tierB.guidePrivacy')}</p>

        <div class="actions">
          <button type="button" class="primary-btn" onclick={() => (step = 'upload')}>
            {i18n.t('tierB.startImport')}
          </button>
        </div>
      {:else}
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
          </section>
        {/if}

        <label class="dropzone" class:is-dragging={isDragging} class:is-busy={isParsing} {@attach dropTarget}>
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
            {isParsing ? i18n.t('tierB.parsing') : isDragging ? i18n.t('tierB.dropActive') : i18n.t('tierB.dropTitle')}
          </span>
          <span class="drop-hint">{i18n.t('tierB.dropHint', { year })}</span>
          <span class="drop-cta">{i18n.t('tierB.chooseFile')}</span>
        </label>

        {#if errorMessage}
          <p class="error" role="alert">{errorMessage}</p>
        {/if}

        <div class="footer-links">
          <button
            type="button"
            class="guide-back"
            disabled={isParsing}
            use:liquidGlass={{ variant: 'pill' }}
            onclick={() => (step = 'guide')}
          >
            <span>{i18n.t('tierB.backToGuide')}</span>
          </button>
          {#if existing}
            <button type="button" class="clear" disabled={isParsing} onclick={onClearTierB}>
              {i18n.t('tierB.clear')}
            </button>
          {/if}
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
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 2px;
    font-family: var(--font-ui);
  }

  .lead {
    margin: 0 2px;
    font-size: 14px;
    line-height: 1.55;
    color: var(--text-secondary);
  }

  .steps {
    list-style: none;
    margin: 0;
    padding: 0 16px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .steps li {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 13px 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-primary);
  }

  .steps li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 34px;
    right: -16px;
    height: 1px;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    transform: scaleY(0.5);
    transform-origin: top;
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
    min-width: 0;
    overflow-wrap: anywhere;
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
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .date-range {
    margin: 5px 0 0;
    font-family: var(--font-mono);
    font-size: 12px;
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
    margin-top: 4px;
    padding: 8px 18px;
    border-radius: 999px;
    background: var(--text-primary);
    font-size: 14px;
    font-weight: 500;
    color: var(--bg);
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
    min-height: 50px;
    padding: 0 18px;
    border: 0;
    border-radius: 999px;
    background: var(--text-primary);
    color: var(--bg);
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
