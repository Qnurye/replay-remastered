<script lang="ts">
  import type { TierBEnrichment } from '../types';
  import { i18n } from '../i18n/store.svelte';
  import { liquidGlass } from '../ui/liquid-glass';
  import NativeSheet, { trackPress } from './NativeSheet.svelte';

  interface Props {
    open: boolean;
    existing: TierBEnrichment | null;
    isParsing: boolean;
    errorMessage: string | null;
    onClose: () => void;
    onSelectFile: (file: File) => void;
    onLoadSampleCsv: () => void;
    onClearTierB: () => void;
  }

  let { open, existing, isParsing, errorMessage, onClose, onSelectFile, onLoadSampleCsv, onClearTierB }: Props =
    $props();

  const ACCEPT = '.zip,.csv,application/zip,text/csv';

  let isDragging = $state(false);

  const steps = $derived([i18n.t('tierB.step1'), i18n.t('tierB.step2')]);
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
      <ol class="steps">
        {#each steps as step, index (index)}
          <li>
            <span class="step-index" aria-hidden="true">{index + 1}</span>
            <span class="step-text">{step}</span>
          </li>
        {/each}
      </ol>

      {#if existing}
        <section class="existing" aria-label={existing.sourceFileName}>
          <p class="existing-file">{existing.sourceFileName}</p>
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

      {#if errorMessage}
        <p class="error" role="alert">{errorMessage}</p>
      {/if}

      <div class="actions">
        <label class="choose" class:is-dragging={isDragging} class:is-busy={isParsing} {@attach dropTarget}>
          <input type="file" accept={ACCEPT} disabled={isParsing} onchange={handleInput} />
          <span>{i18n.t(isParsing ? 'tierB.parsing' : 'tierB.chooseFile')}</span>
        </label>
        <button
          type="button"
          class="sample"
          disabled={isParsing}
          use:liquidGlass={{ variant: 'control' }}
          onclick={onLoadSampleCsv}
        >
          <span class="sample-label">{i18n.t('tierB.loadSample')}</span>
        </button>
        {#if existing}
          <button type="button" class="clear" disabled={isParsing} onclick={onClearTierB}>{i18n.t('tierB.clear')}</button>
        {/if}
      </div>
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
    gap: 16px;
    padding-top: 2px;
    font-family: var(--font-ui);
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
    background: color-mix(in srgb, var(--text-primary) 12%, transparent);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .step-text {
    min-width: 0;
    overflow-wrap: anywhere;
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

  .choose,
  .sample {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 50px;
    padding: 0 16px;
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 500;
    letter-spacing: 0.02em;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 180ms ease,
      background-color 180ms ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .choose {
    background: var(--text-primary);
    color: var(--bg);
  }

  .choose input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .choose.is-dragging,
  .choose:hover:not(.is-busy) {
    background: #ffffff;
  }

  .choose:has(input:focus-visible) {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .choose:active:not(.is-busy),
  .sample:active:not(:disabled) {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .choose.is-busy {
    cursor: progress;
    opacity: 0.6;
  }

  .sample {
    --glass-press-scale: 1.047, 1.073;
    background: transparent;
    color: var(--text-primary);
  }

  .sample:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }

  .sample:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .clear {
    align-self: center;
    min-height: 44px;
    padding: 0 16px;
    border: 0;
    background: none;
    font-family: var(--font-ui);
    font-size: 15px;
    color: #ff8a7a;
    cursor: pointer;
  }

  .clear:hover,
  .clear:focus-visible {
    color: #ffb1a5;
    outline: none;
  }

  .clear:disabled {
    opacity: 0.55;
    cursor: progress;
  }
</style>
