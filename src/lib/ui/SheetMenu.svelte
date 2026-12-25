<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import type { Control } from '../interaction-fields';
  import LanguagePicker from './LanguagePicker.svelte';

  interface Props {
    onHistory: () => void;
    onFacts?: () => void;
    onLoadError?: (error: unknown) => void;
    onHome?: () => void;
    onConnect?: () => void;
    onSignOut?: () => void;
    hasHistory?: boolean;
    disabled?: boolean;
  }

  let { onHistory, onFacts, onLoadError, onHome, onConnect, onSignOut, hasHistory, disabled = false }: Props = $props();
</script>

{#snippet option(action: Control, label: string, onclick: () => void)}
  <li>
    <button
      data-action={action}
      type="button"
      class="option"
      aria-haspopup={action === 'facts-open' || action === 'history-open' ? 'dialog' : undefined}
      {disabled}
      {onclick}
    >
      <span class="option-title">{label}</span>
      {#if action !== 'sign-out'}
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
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

  .option-title:only-child {
    text-align: center;
  }

  .option svg {
    flex-shrink: 0;
    margin-inline-start: -4px;
    opacity: 0.36;
  }
</style>
