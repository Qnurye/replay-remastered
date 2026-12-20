<script lang="ts">
  import PrivacyNotice from './PrivacyNotice.svelte';
  import type { ReplayReport, SlideId } from '../types';
  import { summarizeFacts } from '../i18n/facts-summary';
  import { i18n } from '../i18n/store.svelte';
  import { privacyPolicy } from '../i18n/privacy-policy';
  import { liquidGlass } from '../ui/liquid-glass';
  import NativeSheet from './NativeSheet.svelte';

  interface Props {
    open: boolean;
    report: ReplayReport;
    slide: SlideId;
    onClose: () => void;
    onOpenTierB?: () => void;
  }

  let { open, report, slide, onClose, onOpenTierB }: Props = $props();

  const summary = $derived(summarizeFacts(report, slide, i18n.locale));
  const chapter = $derived(i18n.t(`chapter.${slide}`));
</script>

{#snippet tierBFooter()}
  <button data-action="history-open" type="button" class="tier-b" use:liquidGlass={{ variant: 'pill' }} onclick={onOpenTierB}>
    {i18n.t(report.tierB ? 'facts.manageAction' : 'facts.importAction')}
  </button>
{/snippet}

<div class="facts-sheet">
  <NativeSheet analysisScreen="facts" {open} title={i18n.t('facts.title')} tint={72} blur={16} {onClose} footer={onOpenTierB ? tierBFooter : undefined}>
    <div class="facts">
      <article class="summary">
        <h3 class="chapter">{chapter}</h3>
        {#each summary.paragraphs as paragraph (paragraph)}
          <p>{paragraph}</p>
        {/each}
        {#if summary.history}
          <p class="history">{summary.history}</p>
        {/if}
      </article>

      <section class="privacy">
        <h3 class="label">{privacyPolicy[i18n.locale].title}</h3>
        <PrivacyNotice compact />
      </section>
    </div>
  </NativeSheet>
</div>

<style>
  .facts-sheet {
    display: contents;
  }

  .facts-sheet :global(.native-sheet) {
    --sheet-limit: min(calc(100dvh - 120px - env(safe-area-inset-top)), 640px);
  }

  .facts {
    display: grid;
    gap: 24px;
    padding: 2px 2px 16px;
    overflow-wrap: anywhere;
  }

  .summary {
    padding: 18px 18px 20px;
    border-radius: 20px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .chapter {
    margin: 0 0 10px;
    font-family: var(--font-display);
    font-style: italic;
    font-size: 23px;
    font-weight: 400;
    line-height: 1.2;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }

  .summary p {
    margin: 0;
    font-size: 15px;
    line-height: 1.6;
    color: var(--text-secondary);
    text-wrap: pretty;
  }

  .summary p + p {
    margin-top: 10px;
  }

  .summary .history {
    color: var(--text-primary);
  }

  .label {
    margin: 0 6px 10px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .tier-b {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 50px;
    margin: 0;
    padding: 0 16px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 15px;
    font-weight: 500;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .tier-b:active {
    transform: scale(0.97);
    transition-duration: 90ms;
  }

  .tier-b:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }
</style>
