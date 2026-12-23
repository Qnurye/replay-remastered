<script lang="ts">
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import { i18n } from '../i18n/store.svelte';
  import { privacyPolicy, privacySections, type PrivacySectionId } from '../i18n/privacy-policy';

  interface Props {
    compact?: boolean;
  }

  let { compact = false }: Props = $props();
  const uid = $props.id();

  const measuring = import.meta.env.VITE_ENABLE_COUNTERS === 'true';

  const glyphs: Record<PrivacySectionId, string> = {
    device: 'M8 2.75h8a1.75 1.75 0 0 1 1.75 1.75v15A1.75 1.75 0 0 1 16 21.25H8a1.75 1.75 0 0 1-1.75-1.75v-15A1.75 1.75 0 0 1 8 2.75zM10.5 18h3',
    never: 'M2.75 12S6.25 5.75 12 5.75 21.25 12 21.25 12 17.75 18.25 12 18.25 2.75 12 2.75 12zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM4.5 4.5l15 15',
    storage: 'M4.75 4.75h14.5a1.5 1.5 0 0 1 1.5 1.5v11.5a1.5 1.5 0 0 1-1.5 1.5H4.75a1.5 1.5 0 0 1-1.5-1.5V6.25a1.5 1.5 0 0 1 1.5-1.5zM3.25 9h17.5M6.5 6.9h.01M9 6.9h.01',
    analytics: 'M5 19.25v-5.5M10 19.25V8.75M15 19.25v-8M20 19.25V4.75',
    independence: 'M12 21.25a9.25 9.25 0 1 0 0-18.5 9.25 9.25 0 0 0 0 18.5zM12 11v5.5M12 7.6v.01',
  };

  const policy = $derived(privacyPolicy[i18n.locale]);
  const sections = $derived(privacySections(i18n.locale, measuring));
</script>

<div class="policy" class:compact {@attach node => fitReading(node, i18n.locale, 'p, li')}>
  {#if !compact}
    <p class="lead"><ReadingText text={policy.lead} /></p>
  {/if}
  {#each sections as section (section.id)}
    <section class="card" aria-labelledby="{uid}-{section.id}">
      <svelte:element this={compact ? 'h4' : 'h3'} class="card-title" id="{uid}-{section.id}">
        <svg class="card-glyph" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d={glyphs[section.id]} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>{section.title}</span>
      </svelte:element>
      {#each section.paragraphs as paragraph (paragraph)}
        <p><ReadingText text={paragraph} /></p>
      {/each}
      {#if section.items}
        <ul>
          {#each section.items as item (item)}
            <li><ReadingText text={item} /></li>
          {/each}
        </ul>
      {/if}
      {#if section.note}
        <p class="note"><ReadingText text={section.note} /></p>
      {/if}
    </section>
  {/each}
</div>

<style>
  .policy {
    display: grid;
    gap: 10px;
    overflow-wrap: anywhere;
  }

  .lead {
    margin: 0 6px 4px;
    font-size: 15px;
    line-height: 1.55;
    color: var(--text-secondary);
    text-wrap: pretty;
  }

  .card {
    --card-radius: var(--radius-panel);
    --card-inset: 12px;
    padding: 14px var(--card-inset) var(--card-inset);
    border-radius: var(--card-radius);
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
    box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--text-primary) 9%, transparent);
  }

  .card-title {
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 0 0 7px;
    font-family: var(--font-ui);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }

  .card-glyph {
    flex-shrink: 0;
    color: color-mix(in srgb, var(--text-primary) 58%, transparent);
  }

  .card p {
    margin: 0;
    font-size: 14px;
    line-height: 1.6;
    color: var(--text-secondary);
    text-wrap: pretty;
  }

  .card p + p {
    margin-top: 6px;
  }

  ul {
    display: grid;
    gap: 6px;
    margin: 9px 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    padding-left: 15px;
    font-size: 13.5px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  li::before {
    content: '';
    position: absolute;
    top: 0.62em;
    left: 3px;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--text-primary) 38%, transparent);
  }

  .card .note {
    margin-top: 12px;
    padding: 9px 12px;
    border-radius: max(0px, calc(var(--card-radius) - var(--card-inset)));
    background: color-mix(in srgb, var(--text-primary) 5%, transparent);
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--text-muted);
  }

  .compact {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }

  .compact .card {
    --card-radius: var(--radius-sm);
    --card-inset: 0px;
    padding: 0;
    background: transparent;
    box-shadow: none;
  }

  .compact .card-title {
    margin-bottom: 6px;
    font-size: 15px;
  }

  .compact .card p,
  .compact li {
    font-size: 14px;
    line-height: 1.65;
  }

  .compact .card .note {
    font-size: 12px;
  }
</style>
