<script lang="ts" module>
  export { trackPress } from '../ui/track-press';

  const origins = new WeakMap<Element, HTMLElement>();
</script>

<script lang="ts">
  import { Drawer } from '@ark-ui/svelte/drawer';
  import { Portal } from '@ark-ui/svelte/portal';
  import { untrack, type Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { i18n } from '../i18n/store.svelte';
  import type { Overlay } from '../interaction-fields';
  import { interactions } from '../interactions';
  import LiquidGlassRenderer from '../ui/LiquidGlassRenderer.svelte';
  import { acquireProMotionBoost } from '../motion/promotion';

  interface Props {
    analysisScreen: Overlay;
    open: boolean;
    title: string;
    ariaLabel?: string;
    describedBy?: string;
    onClose: () => void;
    children: Snippet;
    footer?: Snippet;
  }

  let { open, analysisScreen, title, ariaLabel, describedBy, onClose, children, footer }: Props = $props();
  let host = $state<HTMLDivElement>();
  const desktop = new MediaQuery('(min-width: 720px)');

  function findOrigin(container: HTMLElement, screen: Overlay) {
    const trigger = document.activeElement;
    if (trigger instanceof HTMLElement && trigger !== document.body) {
      const previous = trigger.closest('.sheet-host');
      return previous ? origins.get(previous) : trigger;
    }
    for (const sheet of document.querySelectorAll('.sheet-host')) {
      if (sheet !== container && sheet.querySelector('.sheet')) return origins.get(sheet);
    }
    const action = screen.startsWith('import-') ? 'history-open' : `${screen}-open`;
    return document.querySelector<HTMLElement>(`[data-action="${action}"]:not(.sheet *)`);
  }

  $effect(() => {
    if (!open || !host) return;
    const origin = findOrigin(host, untrack(() => analysisScreen));
    if (origin) origins.set(host, origin);
    else origins.delete(host);
  });

  function finalFocusEl() {
    const trigger = host && origins.get(host);
    return trigger?.isConnected ? trigger : null;
  }

  $effect(() => {
    if (open) return interactions()?.overlay(analysisScreen);
  });

  $effect(() => {
    const viewport = window.visualViewport;
    const target = host;
    if (!open || !viewport || !target) return;

    const resize = () => {
      target.style.setProperty('--sheet-view-height', viewport.height + 'px');
      target.style.setProperty('--sheet-view-top', viewport.offsetTop + 'px');
    };
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    };
  });

  function boostDrag(node: HTMLElement) {
    let release: (() => void) | undefined;
    function sync() {
      if (node.hasAttribute('data-dragging') && !document.hidden) {
        release ??= acquireProMotionBoost();
      } else {
        release?.();
        release = undefined;
      }
    }
    const observer = new MutationObserver(sync);
    observer.observe(node, { attributes: true, attributeFilter: ['data-dragging'] });
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      release?.();
    };
  }
</script>

<div class="sheet-host" bind:this={host}>
  {#if host}
    <Portal container={host}>
      <Drawer.Root
        {open}
        {finalFocusEl}
        role={analysisScreen === 'entry-notice' ? 'alertdialog' : 'dialog'}
        onOpenChange={({ open: next }) => {
          if (!next && open) onClose();
        }}
        lazyMount
        unmountOnExit
      >
        <Drawer.Backdrop class="sheet-backdrop" data-sheet-dismiss />
        <Drawer.Positioner class="sheet-positioner">
          <Drawer.Content
            class="sheet"
            data-screen={analysisScreen}
            draggable={!desktop.current}
            aria-label={ariaLabel ?? title}
            aria-describedby={describedBy}
            {@attach boostDrag}
          >
            <LiquidGlassRenderer variant="sheet" />
            {#if !desktop.current}
              <Drawer.Grabber class="sheet-handle"><span class="grabber"></span></Drawer.Grabber>
            {/if}
            <header class="sheet-head">
              <h2 class="sheet-title">{title}</h2>
              <Drawer.CloseTrigger data-action="sheet-close" class="sheet-close" aria-label={i18n.t('common.close')}>
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                </svg>
              </Drawer.CloseTrigger>
            </header>
            <div class="sheet-body">{@render children()}</div>
            {#if footer}
              <div class="sheet-footer">{@render footer()}</div>
            {/if}
          </Drawer.Content>
        </Drawer.Positioner>
      </Drawer.Root>
    </Portal>
  {/if}
</div>

<style>
  .sheet-host {
    --sheet-ease: cubic-bezier(0.22, 0.82, 0.2, 1);
    --sheet-close-duration: 220ms;
    --sheet-radius: var(--radius-xl, 24px);
    display: contents;
  }

  .sheet-host :global(.sheet-backdrop),
  .sheet-host :global(.sheet-positioner) {
    position: fixed;
    inset: 0;
    z-index: calc(45 + var(--layer-index, 0) * 2);
  }

  .sheet-host :global(.sheet-backdrop) {
    background: rgb(0 0 0 / 32%);
    opacity: calc(1 - var(--drawer-swipe-progress, 0));
    transition: opacity calc(340ms * var(--drawer-swipe-strength, 1)) var(--sheet-ease);
    touch-action: none;
    pointer-events: auto;
  }

  .sheet-host :global(.sheet-backdrop[data-state='open'][data-swiping]) {
    transition: none;
  }

  .sheet-host :global(.sheet-positioner) {
    top: var(--sheet-view-top, 0px);
    bottom: auto;
    height: var(--sheet-view-height, 100dvh);
    box-sizing: border-box;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    justify-items: center;
    align-items: end;
    padding: max(16px, env(safe-area-inset-top)) env(safe-area-inset-right) 0 env(safe-area-inset-left);
    pointer-events: none;
  }

  .sheet-host :global(.sheet) {
    --sheet-border: 1px;
    --sheet-insets: var(--sheet-border) var(--sheet-border) 0;
    --sheet-inner-radius: max(0px, calc(var(--sheet-radius) - var(--sheet-border)));
    --sheet-inner-corners: var(--sheet-inner-radius) var(--sheet-inner-radius) 0 0;
    --sheet-action-radius: var(--radius-pill);
    --sheet-exit: translate3d(0, 100%, 0);
    --text-primary: var(--lg-ink);
    --text-secondary: color-mix(in srgb, var(--lg-ink) 82%, var(--lg-base));
    --text-muted: color-mix(in srgb, var(--lg-ink) 67%, var(--lg-base));
    --sheet-gutter: clamp(16px, 4vw, 24px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-height: min(100%, 88dvh);
    min-height: 0;
    overflow: hidden;
    isolation: isolate;
    padding: var(--sheet-insets);
    border: 0;
    border-radius: var(--sheet-radius) var(--sheet-radius) 0 0;
    box-shadow: var(--glass-shadow), var(--lg-sheet-elevation);
    color: var(--lg-ink);
    font-family: var(--font-ui);
    outline: none;
    pointer-events: auto;
    transition:
      transform calc(300ms * var(--drawer-swipe-strength, 1)) var(--sheet-ease),
      opacity 260ms var(--sheet-ease);
  }

  .sheet-host :global(.sheet)::before,
  .sheet-host :global(.sheet > .glass-material) {
    inset: var(--sheet-insets);
    border-radius: var(--sheet-inner-corners);
  }

  .sheet-host :global(.sheet)::after {
    content: '';
    position: absolute;
    inset: 0;
    border: solid color-mix(in srgb, var(--lg-ink) 15%, transparent);
    border-width: var(--sheet-insets);
    border-radius: inherit;
    pointer-events: none;
  }

  @starting-style {
    .sheet-host :global(.sheet[data-state='open']) {
      transform: var(--sheet-exit) !important;
      opacity: 0;
    }

    .sheet-host :global(.sheet-backdrop[data-state='open']) {
      opacity: 0;
    }
  }

  .sheet-host :global(.sheet[data-state='closed']),
  .sheet-host :global(.sheet-backdrop[data-state='closed']) {
    opacity: 0;
    pointer-events: none;
    animation: sheet-exit var(--sheet-close-duration) both;
    transition-duration: var(--sheet-close-duration) !important;
    transition-timing-function: ease-in, ease-out;
  }

  .sheet-host :global(.sheet[data-state='closed']) {
    transform: var(--sheet-exit) !important;
  }

  @keyframes sheet-exit {
    to { visibility: hidden; }
  }

  .sheet-host :global(.sheet-handle) {
    display: grid;
    place-items: center;
    flex: none;
    height: 24px;
    cursor: grab;
  }

  .grabber {
    width: 36px;
    height: 4px;
    border-radius: var(--radius-pill, 999px);
    background: color-mix(in srgb, var(--lg-ink) 26%, transparent);
  }

  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex: none;
    gap: 16px;
    padding: 0 var(--sheet-gutter) 12px;
  }

  .sheet-title {
    margin: 0;
    font-size: clamp(19px, 3vw, 22px);
    line-height: 1.25;
    font-weight: 600;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }

  .sheet-host :global(.sheet-close) {
    position: relative;
    isolation: isolate;
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: none;
    border-radius: var(--sheet-action-radius);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .sheet-host :global(.sheet-close:focus-visible) {
    outline: 2px solid var(--lg-ink);
    outline-offset: 2px;
  }

  .sheet-body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 4px var(--sheet-gutter) max(20px, env(safe-area-inset-bottom));
  }

  .sheet-body:has(+ .sheet-footer) { padding-bottom: 12px; }

  .sheet-footer {
    flex: none;
    padding: 12px var(--sheet-gutter) max(16px, env(safe-area-inset-bottom));
    border-top: 1px solid color-mix(in srgb, var(--lg-ink) 10%, transparent);
  }

  @media (min-width: 720px) {
    .sheet-host :global(.sheet-positioner) {
      align-items: center;
      padding: max(20px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left));
    }

    .sheet-host :global(.sheet) {
      --sheet-exit: translate3d(0, 12px, 0) scale(0.98);
      --sheet-gutter: 20px;
      --sheet-action-radius: var(--radius-panel);
      --sheet-radius: calc(var(--radius-panel) + var(--sheet-gutter) + var(--sheet-border));
      --sheet-insets: var(--sheet-border);
      --sheet-inner-corners: var(--sheet-inner-radius);
      width: min(100%, 40rem);
      max-height: min(100%, 48rem);
      border-radius: var(--sheet-radius);
    }

    .sheet-host :global(.sheet[data-screen='menu']),
    .sheet-host :global(.sheet[data-screen='entry-notice']) { width: min(100%, 32rem); }

    .sheet-head { padding-top: var(--sheet-gutter); }
    .sheet-body, .sheet-footer { padding-bottom: var(--sheet-gutter); }
  }

  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    .sheet-host :global(.sheet) {
      --glass-fill: var(--lg-base);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sheet-host :global(.sheet[data-state]),
    .sheet-host :global(.sheet-backdrop[data-state]) {
      animation: none;
      transition: none;
    }
  }
</style>
