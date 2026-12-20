<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import type { Locale } from '../i18n';

  let open = $state(false);

  function choose(locale: Locale) {
    i18n.setLocale(locale);
    open = false;
  }
</script>

<div class="lang-picker">
  <button
    data-action="language-open"
    type="button"
    class="lang-trigger"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    <span class="lang-title">{i18n.t('common.language')}</span>
    <span class="lang-current">{i18n.meta.label}</span>
    <svg class="lang-chevron" class:is-open={open} viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>

  {#if open}
    <ul class="lang-list" role="radiogroup" aria-label={i18n.t('common.language')}>
      {#each i18n.locales as item (item.value)}
        {@const selected = i18n.locale === item.value}
        <li>
          <button
            data-action="language-select"
            type="button"
            role="radio"
            class="lang-item"
            class:is-selected={selected}
            lang={item.htmlLang}
            aria-checked={selected}
            onclick={() => choose(item.value)}
          >
            <span>{item.label}</span>
            {#if selected}
              <svg class="lang-check" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .lang-picker {
    display: flex;
    flex-direction: column;
  }

  .lang-trigger {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 50px;
    padding: 10px 16px;
    border: 0;
    background: transparent;
    text-align: left;
    font-family: var(--font-ui);
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms ease;
  }

  .lang-trigger:hover,
  .lang-trigger:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    outline: none;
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
    color: var(--text-muted);
  }

  .lang-chevron {
    flex-shrink: 0;
    margin-left: -4px;
    color: color-mix(in srgb, var(--text-primary) 36%, transparent);
    transition: transform 200ms var(--ease-editorial);
  }

  .lang-chevron.is-open {
    transform: rotate(90deg);
  }

  .lang-list {
    list-style: none;
    margin: 0;
    padding: 4px 0 6px;
    border-top: 0.5px solid color-mix(in srgb, var(--text-primary) 12%, transparent);
  }

  .lang-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 42px;
    padding: 8px 16px 8px 24px;
    border: 0;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 14px;
    color: var(--text-secondary);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms ease, color 120ms ease;
  }

  .lang-item:hover,
  .lang-item:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    color: var(--text-primary);
    outline: none;
  }

  .lang-item.is-selected {
    font-weight: 600;
    color: var(--text-primary);
  }

  .lang-check {
    flex-shrink: 0;
    color: var(--text-primary);
  }
</style>
