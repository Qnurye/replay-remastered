<script lang="ts">
  import PrivacyNotice from './PrivacyNotice.svelte';
  import type { ReplayReport, SlideId } from '../types';
  import { summarizeFacts } from '../i18n/facts-summary';
  import ReadingText from '../ui/ReadingText.svelte';
  import { i18n } from '../i18n/store.svelte';
  import { privacyPolicy } from '../i18n/privacy-policy';
  import { fitReading } from '../ui/reading-measure';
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
    <div class="facts" {@attach node => fitReading(node, i18n.locale, 'p, li')}>
      <article class="summary">
        <h3 class="chapter">{chapter}</h3>
        {#each summary.paragraphs as paragraph (paragraph)}
          <p><ReadingText text={paragraph} /></p>
        {/each}
        {#if summary.history}
          <p class="history"><ReadingText text={summary.history} /></p>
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
    --stage-max-width: 37rem;
    --sheet-limit: min(calc(100dvh - 120px - env(safe-area-inset-top)), 640px);
  }

  .facts-sheet :global(.sheet) {
    background-color: color-mix(in srgb, var(--bg-elevated) 84%, transparent);
  }

  .facts {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 30px;
    padding: 4px 8px 20px;
    text-align: start;
    overflow-wrap: anywhere;
    line-break: strict;
  }

  .chapter {
    margin: 0 0 12px;
    font-family: var(--font-display);
    font-size: clamp(25px, 6vw, 30px);
    font-weight: 400;
    line-height: 1.2;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }

  .summary p {
    margin: 0;
    font-size: 16px;
    line-height: 1.65;
    color: var(--text-secondary);
    text-wrap: pretty;
  }

  .facts:lang(zh) :global(:is(p, li)) {
    text-wrap: wrap;
    text-rendering: auto;
    text-autospace: no-autospace;
    text-spacing-trim: space-all;
  }

  .summary p + p {
    margin-top: 10px;
  }

  .summary .history {
    color: var(--text-primary);
  }

  .label {
    margin: 0 0 14px;
    font-size: 17px;
    line-height: 1.4;
    font-weight: 600;
    color: var(--text-primary);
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
