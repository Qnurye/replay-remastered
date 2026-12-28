<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import type { Control } from '../interaction-fields';
  import LanguagePicker from './LanguagePicker.svelte';

  interface Props {
    onHistory: () => void;
    onFacts?: () => void;
    fullscreen?: { label: string; run: () => void };
    onLoadError?: (error: unknown) => void;
    onHome?: () => void;
    onConnect?: () => void;
    onSignOut?: () => void;
    hasHistory?: boolean;
    disabled?: boolean;
  }

  const icons = {
    'entry-fullscreen': 'M9 4H4v5m11-5h5v5m0 6v5h-5M9 20H4v-5',
    'facts-open': 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 11v5M12 8h.01',
    'history-open': 'M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4.5l3 1.8',
    home: 'M4 11l8-7 8 7M6 9.5V19a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.5M10 20v-5.5h4V20',
    connect: 'M10 13.5a4 4 0 0 0 5.7.3l3-3a4 4 0 0 0-5.7-5.6l-1.2 1.2M14 10.5a4 4 0 0 0-5.7-.3l-3 3a4 4 0 0 0 5.7 5.6l1.2-1.2',
    'sign-out': 'M10 4H6a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 6 20h4M15.5 8l4 4-4 4M19.5 12H10',
  } satisfies Partial<Record<Control, string>>;

  let { onHistory, onFacts, fullscreen, onLoadError, onHome, onConnect, onSignOut, hasHistory, disabled = false }: Props = $props();
</script>

{#snippet option(action: keyof typeof icons, label: string, onclick: () => void)}
  <li>
    <button
      data-action={action}
      type="button"
      class="option"
      aria-haspopup={action === 'facts-open' || action === 'history-open' ? 'dialog' : undefined}
      {disabled}
      {onclick}
    >
      <svg class="option-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d={icons[action]} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="option-title">{label}</span>
      {#if action !== 'sign-out'}
        <svg class="option-chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      {/if}
    </button>
  </li>
{/snippet}

<div class="group">
  <LanguagePicker {onLoadError} {disabled} />
</div>

<ul class="group">
  {#if fullscreen}
    {@render option('entry-fullscreen', fullscreen.label, fullscreen.run)}
  {/if}
  {#if onFacts}
    {@render option('facts-open', i18n.t('common.howItWorks'), onFacts)}
  {/if}
  {@render option('history-open', i18n.t(hasHistory ? 'facts.manageAction' : 'tierB.title'), onHistory)}
</ul>

{#if onHome || onConnect || onSignOut}
  <ul class="group">
    {#if onHome}
      {@render option('home', i18n.t('common.home'), onHome)}
    {/if}
    {#if onConnect}
      {@render option('connect', i18n.t('tierB.connect'), onConnect)}
    {/if}
    {#if onSignOut}
      {@render option('sign-out', i18n.t('common.signOut'), onSignOut)}
    {/if}
  </ul>
{/if}

<style>
  .group {
    --menu-inset: 4px;
    --menu-item-radius: max(0px, calc(var(--radius-panel) - var(--menu-inset)));
    --menu-chevron: color-mix(in srgb, var(--text-primary) 66%, transparent);
    list-style: none;
    margin: 0;
    padding: var(--menu-inset);
    overflow: hidden;
    border-radius: var(--radius-panel);
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
  }

  :global([data-surface='light']) .group {
    background: rgba(255, 255, 255, 0.32);
  }

  .group + .group {
    margin-top: 12px;
  }

  .option {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 46px;
    padding: 10px 14px;
    border: 0;
    border-radius: var(--menu-item-radius);
    background: transparent;
    color: var(--text-primary);
    text-align: start;
    font-family: var(--font-ui);
    font-size: 15px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .option:hover,
  .option:focus-visible {
    background-color: color-mix(in srgb, currentColor 7%, transparent);
    outline: none;
  }

  .option:active:not(:disabled) {
    background-color: color-mix(in srgb, currentColor 13%, transparent);
  }

  .option:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .option-title {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .option-icon {
    flex-shrink: 0;
  }

  .option-chevron {
    flex-shrink: 0;
    margin-inline-start: -4px;
    color: var(--menu-chevron);
  }
</style>
