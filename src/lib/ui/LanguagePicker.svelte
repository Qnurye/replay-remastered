<script lang="ts">
  import { i18n } from '../i18n/store.svelte';
  import type { Locale } from '../i18n';
  import { fontFamilies } from '../styles/font-stacks';

  const listId = $props.id();

  let open = $state(false);
  let fadeTop = $state(false);
  let fadeBottom = $state(false);
  let trigger: HTMLButtonElement | undefined = $state();
  let list: HTMLUListElement | undefined;

  function toggle() {
    open = !open;
    if (open) revealSelected();
  }

  function choose(locale: Locale) {
    const focused = list?.contains(document.activeElement);
    i18n.setLocale(locale);
    open = false;
    if (focused) trigger?.focus({ preventScroll: true });
  }

  function revealSelected() {
    const item = list?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!list || !item) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top >= list.scrollTop && bottom <= list.scrollTop + list.clientHeight) return;
    list.scrollTop = top - (list.clientHeight - item.offsetHeight) / 2;
    measureEdges();
  }

  function measureEdges() {
    if (!list) return;
    const end = list.scrollHeight - list.clientHeight;
    fadeTop = list.scrollTop > 1;
    fadeBottom = end - list.scrollTop > 1;
  }

  function containScroll(node: HTMLUListElement) {
    list = node;
    const keepInside = (event: Event) => {
      if (node.scrollHeight > node.clientHeight) event.stopPropagation();
    };
    const observer = new ResizeObserver(measureEdges);

    observer.observe(node);
    node.addEventListener('scroll', measureEdges, { passive: true });
    node.addEventListener('wheel', keepInside, { passive: true });
    node.addEventListener('touchstart', keepInside, { passive: true });
    measureEdges();

    return () => {
      observer.disconnect();
      node.removeEventListener('scroll', measureEdges);
      node.removeEventListener('wheel', keepInside);
      node.removeEventListener('touchstart', keepInside);
      if (list === node) list = undefined;
    };
  }
</script>

<div class="lang-picker">
  <button
    data-action="language-open"
    type="button"
    class="lang-trigger"
    aria-expanded={open}
    aria-controls={listId}
    bind:this={trigger}
    onclick={toggle}
  >
    <span class="lang-title">{i18n.t('common.language')}</span>
    <span class="lang-current">{i18n.meta.label}</span>
    <svg class="lang-chevron" class:is-open={open} viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>

  <div class="lang-drawer" class:is-open={open} inert={!open}>
    <div class="lang-clip">
      <ul
        id={listId}
        class="lang-list"
        class:fade-top={fadeTop}
        class:fade-bottom={fadeBottom}
        role="radiogroup"
        aria-label={i18n.t('common.language')}
        {@attach containScroll}
      >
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
              style:font-family={fontFamilies(item.value).ui}
              aria-checked={selected}
              onclick={() => choose(item.value)}
            >
              <span>{item.label}</span>
              <svg class="lang-check" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </li>
        {/each}
      </ul>
    </div>
  </div>
</div>

<style>
  .lang-picker {
    --drawer-ease: cubic-bezier(0.32, 0.72, 0, 1);
    --drawer-duration: 300ms;
    display: flex;
    flex-direction: column;
    border-radius: 16px;
  }

  .lang-trigger {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 46px;
    padding: 10px 14px;
    border: 0;
    border-radius: 14px;
    background: transparent;
    text-align: left;
    font-family: var(--font-ui);
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms ease;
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
    color: var(--text-muted);
  }

  .lang-chevron {
    flex-shrink: 0;
    margin-left: -4px;
    color: color-mix(in srgb, var(--text-primary) 36%, transparent);
    transition: transform var(--drawer-duration) var(--drawer-ease);
  }

  .lang-chevron.is-open {
    transform: rotate(90deg);
  }

  .lang-drawer {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows var(--drawer-duration) var(--drawer-ease);
  }

  .lang-drawer.is-open {
    grid-template-rows: 1fr;
  }

  .lang-clip {
    min-height: 0;
    overflow: hidden;
  }

  .lang-list {
    --fade-top: 0px;
    --fade-bottom: 0px;
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: min(240px, 34dvh);
    margin: 0;
    padding: 4px;
    list-style: none;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--text-primary) 18%, transparent) transparent;
    -webkit-mask-image: linear-gradient(
      to bottom,
      transparent,
      #000 var(--fade-top),
      #000 calc(100% - var(--fade-bottom)),
      transparent
    );
    mask-image: linear-gradient(
      to bottom,
      transparent,
      #000 var(--fade-top),
      #000 calc(100% - var(--fade-bottom)),
      transparent
    );
    opacity: 0;
    translate: 0 -8px;
    transition:
      opacity 220ms var(--drawer-ease),
      translate var(--drawer-duration) var(--drawer-ease);
  }

  .lang-list.fade-top {
    --fade-top: 20px;
  }

  .lang-list.fade-bottom {
    --fade-bottom: 20px;
  }

  .lang-list::-webkit-scrollbar {
    width: 4px;
  }

  .lang-list::-webkit-scrollbar-track {
    background: transparent;
  }

  .lang-list::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 18%, transparent);
  }

  .is-open .lang-list {
    opacity: 1;
    translate: none;
    transition-delay: 40ms, 0ms;
  }

  .lang-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 44px;
    padding: 10px 12px 10px 14px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 14px;
    color: var(--text-secondary);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .lang-item:hover,
  .lang-item:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    color: var(--text-primary);
    outline: none;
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
    scale: 0.6;
    transition:
      opacity 180ms var(--drawer-ease),
      scale var(--drawer-duration) var(--drawer-ease);
  }

  .is-selected .lang-check {
    opacity: 1;
    scale: 1;
  }

  @media (prefers-reduced-motion: reduce) {
    .lang-chevron,
    .lang-drawer,
    .lang-list,
    .lang-check {
      transition: none;
    }

    .lang-list {
      translate: none;
    }
  }
</style>
