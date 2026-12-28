<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import { loadReportMessages, type Locale } from '../i18n';
  import { fontFamilies } from '../styles/font-stacks';
  import ListExpansion from './ListExpansion.svelte';

  interface Props {
    disabled: boolean;
    onLoadError?: (error: unknown) => void;
  }

  let { disabled, onLoadError }: Props = $props();
  let pending = $state.raw<{ locale: Locale }>();
  const listId = $props.id();

  let open = $state(false);
  let trigger: HTMLButtonElement;

  $effect(() => {
    if (disabled) pending = undefined;
  });

  function setOpen(next: boolean) {
    trigger.focus({ preventScroll: true });
    open = next;
    if (!next) pending = undefined;
  }

  async function choose(locale: Locale) {
    if (onLoadError && locale !== i18n.locale) {
      const change = { locale };
      pending = change;
      const active = () => pending === change && trigger?.isConnected && !trigger.closest('[inert]');
      try {
        await loadReportMessages(locale);
        if (!active()) return;
      } catch (error) {
        if (active()) onLoadError(error);
        return;
      } finally {
        if (pending === change) pending = undefined;
      }
    }
    i18n.setLocale(locale);
    setOpen(false);
  }
</script>

<div class="lang-picker">
  <button
    data-action="language-open"
    type="button"
    class="lang-trigger"
    {disabled}
    aria-expanded={open}
    aria-controls={listId}
    bind:this={trigger}
    onclick={() => setOpen(!open)}
  >
    <svg class="lang-globe" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM4.5 9.5h15M4.5 14.5h15M12 4c2.2 2.2 3.3 4.9 3.3 8s-1.1 5.8-3.3 8c-2.2-2.2-3.3-4.9-3.3-8S9.8 6.2 12 4Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    <span class="lang-title">{i18n.t('common.language')}</span>
    <span class="lang-current">{i18n.meta.label}</span>
    <svg class="lang-chevron" class:is-open={open} viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>

  <ListExpansion id={listId} {open}>
    <ul class="lang-list" aria-label={i18n.t('common.language')}>
      {#each i18n.locales as item (item.value)}
        {@const selected = i18n.locale === item.value}
        <li>
          <button
            data-action="language-select"
            type="button"
            class="lang-item"
            disabled={disabled || pending?.locale === item.value}
            aria-busy={pending?.locale === item.value}
            class:is-selected={selected}
            lang={item.htmlLang}
            style:font-family={fontFamilies(item.value).ui}
            aria-current={selected ? 'true' : undefined}
            onclick={() => choose(item.value)}
          >
            <span>{item.label}{pending?.locale === item.value ? '…' : ''}</span>
            <svg class="lang-check" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </li>
      {/each}
    </ul>
  </ListExpansion>
</div>

<style>
  .lang-picker {
    --drawer-ease: cubic-bezier(0.32, 0.72, 0, 1);
    --drawer-duration: 300ms;
    display: flex;
    flex-direction: column;
    border-radius: var(--menu-item-radius);
  }

  .lang-trigger,
  .lang-item {
    position: relative;
    isolation: isolate;
  }

  .lang-trigger {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 46px;
    padding: 10px 14px;
    border: 0;
    border-radius: inherit;
    background: transparent;
    text-align: left;
    font-family: var(--font-ui);
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .lang-trigger:hover,
  .lang-trigger:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 7%, transparent);
    outline: none;
  }

  .lang-trigger:active {
    background-color: color-mix(in srgb, var(--text-primary) 13%, transparent);
    transition-duration: 0ms;
  }

  .lang-title {
    flex: 1;
    min-width: 0;
    font-size: 15px;
    color: var(--text-primary);
  }

  .lang-current {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--text-primary);
  }

  .lang-globe {
    flex-shrink: 0;
  }

  .lang-chevron {
    flex-shrink: 0;
    margin-left: -4px;
    color: var(--menu-chevron);
    transition: transform var(--drawer-duration) var(--drawer-ease);
  }

  .lang-chevron.is-open {
    transform: rotate(90deg);
  }

  .lang-list {
    --language-inset: 4px;
    display: grid;
    gap: 4px;
    padding: 8px var(--language-inset) var(--language-inset);
    margin: 0;
    list-style: none;
  }

  .lang-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 44px;
    padding: 10px 12px 10px 14px;
    border: 0;
    border-radius: max(0px, calc(var(--menu-item-radius) - var(--language-inset)));
    background: transparent;
    font-family: var(--font-ui);
    font-size: 14px;
    color: var(--text-secondary);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .lang-item:hover,
  .lang-item:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    color: var(--text-primary);
    outline: none;
  }

  .lang-item[aria-busy='true'] {
    cursor: progress;
    color: var(--text-primary);
  }

  .lang-item:active {
    background-color: color-mix(in srgb, var(--text-primary) 12%, transparent);
    transition-duration: 0ms;
  }

  .lang-item.is-selected {
    background-color: color-mix(in srgb, var(--text-primary) 10%, transparent);
    box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--text-primary) 12%, transparent);
    font-weight: 600;
    color: var(--text-primary);
  }

  :global([data-surface='light']) .lang-item.is-selected {
    background-color: rgba(255, 255, 255, 0.78);
    box-shadow:
      inset 0 0.5px 0 rgba(255, 255, 255, 0.92),
      0 0 0 0.5px rgba(0, 0, 0, 0.06),
      0 1px 3px rgba(0, 0, 0, 0.04);
  }

  .lang-check {
    flex-shrink: 0;
    color: var(--text-primary);
    opacity: 0;
    transform: scale(0.6);
    transition:
      opacity 180ms var(--drawer-ease),
      transform var(--drawer-duration) var(--drawer-ease);
  }

  .is-selected .lang-check {
    opacity: 1;
    transform: scale(1);
  }

  @media (prefers-reduced-motion: reduce) {
    .lang-chevron,
    .lang-check {
      transition: none;
    }
  }
</style>
