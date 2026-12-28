<script lang="ts" module>
  import { createScrollLock } from '../motion/scroll-lock';

  export { trackPress } from '../ui/track-press';

  const PULL_SLOP = 6;
  const FLICK_SPEED = 0.4;
  const FLICK_GLIDE_MS = 400;
  const SPEED_WINDOW_MS = 100;

  const EXPOSED = 'dialog, script, style, [aria-hidden], [aria-live], [role="status"]';

  const origins = new WeakMap<Element, HTMLElement>();
  const layers: HTMLElement[] = [];
  let concealed: Element[] = [];

  function pinPageScroll() {
    const { scrollX: left, scrollY: top } = window;
    const restore = () => window.scrollTo({ left, top, behavior: 'instant' });
    const onScroll = () => {
      if (window.scrollX !== left || window.scrollY !== top) restore();
    };
    window.scrollTo({ left, top, behavior: 'smooth' });
    restore();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }

  const holdPage = createScrollLock(() => {
    const unpin = pinPageScroll();
    const { documentElement, body } = document;
    const { overflow, paddingRight, pointerEvents } = body.style;
    const gutter = window.innerWidth - documentElement.clientWidth;
    body.style.overflow = 'hidden';
    body.style.pointerEvents = 'none';
    if (gutter > 0) {
      const padding = parseFloat(getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${padding + gutter}px`;
    }
    return () => {
      unpin();
      Object.assign(body.style, { overflow, paddingRight, pointerEvents });
    };
  });

  function concealPage() {
    for (const node of concealed) node.removeAttribute('aria-hidden');
    concealed = [];
    let branch: Element | null = layers.at(-1) ?? null;
    while (branch && branch !== document.body) {
      for (const sibling of branch.parentElement?.children ?? []) {
        if (sibling === branch || sibling.matches(EXPOSED)) continue;
        sibling.setAttribute('aria-hidden', 'true');
        concealed.push(sibling);
      }
      branch = branch.parentElement;
    }
  }

  function addLayer(layer: HTMLElement) {
    layers.push(layer);
    concealPage();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      concealPage();
    };
  }
</script>

<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { i18n } from '../i18n/store.svelte';
  import type { Overlay } from '../interaction-fields';
  import { interactions } from '../interactions';
  import { useSurfaceEffects } from '../ui/surface-effects.svelte';
  import GlassLens from '../ui/GlassLens.svelte';
  import { acquireProMotionBoost } from '../motion/promotion';

  const effects = useSurfaceEffects();

  interface Props {
    analysisScreen: Overlay;
    open: boolean;
    title: string;
    ariaLabel?: string;
    describedBy?: string;
    showClose?: boolean;
    showHandle?: boolean;
    onClose: () => void;
    children: Snippet;
    footer?: Snippet;
  }

  let {
    open, analysisScreen, title, ariaLabel, describedBy, showClose = true, showHandle = true, onClose, children, footer,
  }: Props = $props();
  let host = $state<HTMLElement>();
  let sheet = $state<HTMLElement>();
  let body = $state<HTMLElement>();
  let closeButton = $state<HTMLButtonElement>();
  let present = $state(false);
  let pull = $state.raw<{ offset: number; progress: number }>();
  const pulled = $derived(open ? pull : undefined);
  const pulling = $derived(!!pulled);
  const phase = $derived(open ? 'open' : 'closed');
  const desktop = new MediaQuery('(min-width: 720px)');

  function findOrigin(container: HTMLElement, screen: Overlay) {
    const trigger = document.activeElement;
    if (trigger instanceof HTMLElement && trigger !== document.body) {
      const previous = trigger.closest('.sheet-host');
      return previous ? origins.get(previous) : trigger;
    }
    for (const other of document.querySelectorAll('.sheet-host')) {
      if (other !== container) return origins.get(other);
    }
    const action = screen.startsWith('import-') ? 'history-open' : `${screen}-open`;
    return document.querySelector<HTMLElement>(`[data-action="${action}"]:not(.sheet *)`);
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.isComposing || layers.at(-1) !== host || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Tab' && sheet) {
      const controls = [...sheet.querySelectorAll<HTMLElement>('a[href], button:enabled, input:enabled')]
        .filter(control => control.tabIndex >= 0 && !control.closest('[inert]') && control.getClientRects().length);
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      const current = document.activeElement;
      if (current !== edge && current !== sheet && sheet.contains(current)) return;
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }
  }

  $effect(() => {
    const layer = host;
    if (!open || !layer) return;
    const origin = findOrigin(layer, untrack(() => analysisScreen));
    if (origin) origins.set(layer, origin);
    else origins.delete(layer);
    (closeButton ?? sheet?.querySelector<HTMLElement>('[data-initial-focus]') ?? sheet)?.focus({ preventScroll: true });
    const removeLayer = addLayer(layer);
    document.addEventListener('keydown', handleKeydown, true);
    return () => {
      document.removeEventListener('keydown', handleKeydown, true);
      removeLayer();
      if (!layers.length && origin?.isConnected) origin.focus({ preventScroll: true });
    };
  });

  $effect(() => {
    if (open) {
      present = true;
      return;
    }
    if (!sheet) return;
    let leaving = true;
    void Promise.allSettled(sheet.getAnimations().map(({ finished }) => finished)).then(() => {
      if (leaving) present = false;
    });
    return () => {
      leaving = false;
    };
  });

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

  $effect(() => {
    if (pulling) return acquireProMotionBoost();
  });

  function pullToClose(node: HTMLElement) {
    const events = new AbortController();
    const { signal } = events;
    let grip: { x: number; y: number; scrolls: boolean } | undefined;
    let trail: { y: number; time: number }[] = [];
    let moved = false;

    function start({ clientX, clientY }: MouseEvent | Touch, target: EventTarget | null) {
      if (!body || !(target instanceof Element) || target.closest('input[type="file"]')) return;
      grip = { x: clientX, y: clientY, scrolls: body.contains(target) && body.scrollHeight > body.clientHeight + 1 };
      trail = [];
    }

    function move({ clientX, clientY }: MouseEvent | Touch, time: number) {
      if (!grip || !body) return false;
      const down = clientY - grip.y;
      const distance = Math.abs(down);
      if (!pull) {
        if (distance <= Math.abs(clientX - grip.x)) return false;
        const scrollRoom = down > 0 ? body.scrollTop : body.scrollHeight - body.clientHeight - body.scrollTop;
        if (grip.scrolls && scrollRoom > 0.5) {
          if (distance >= PULL_SLOP) grip = undefined;
          return false;
        }
        if (distance < PULL_SLOP) return grip.scrolls;
      }
      const offset = down < 0 ? -Math.sqrt(distance) : down;
      pull = { offset, progress: Math.min(1, Math.max(0, offset / node.offsetHeight)) };
      trail = [...trail.filter(point => time - point.time < SPEED_WINDOW_MS), { y: clientY, time }];
      return true;
    }

    function cancel() {
      grip = undefined;
      pull = undefined;
    }

    function release({ timeStamp }: Event) {
      if (!pull) return cancel();
      const { offset } = pull;
      const first = trail[0];
      const last = trail[trail.length - 1];
      const flicked = last.time > first.time && timeStamp - last.time < SPEED_WINDOW_MS;
      const speed = flicked ? (last.y - first.y) / (last.time - first.time) : 0;
      const glide = Math.abs(speed) < FLICK_SPEED ? 0 : speed * FLICK_GLIDE_MS;
      moved = true;
      cancel();
      if (open && offset + glide > node.offsetHeight / 2) onClose();
    }

    node.addEventListener('pointerdown', event => {
      moved = false;
      if (event.pointerType === 'mouse' && event.button === 0) start(event, event.target);
    }, { signal });
    node.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      if (!(event.buttons & 1)) return cancel();
      move(event, event.timeStamp);
      if (pull && !node.hasPointerCapture(event.pointerId)) node.setPointerCapture(event.pointerId);
    }, { signal });
    node.addEventListener('pointerup', event => {
      if (event.pointerType === 'mouse') release(event);
    }, { signal });
    node.addEventListener('pointercancel', event => {
      if (event.pointerType === 'mouse') cancel();
    }, { signal });
    node.addEventListener('click', event => {
      if (!moved || !event.detail) return;
      event.preventDefault();
      event.stopPropagation();
    }, { capture: true, signal });

    node.addEventListener('touchstart', event => {
      if (event.touches.length > 1) cancel();
      else start(event.touches[0], event.target);
    }, { passive: true, signal });
    node.addEventListener('touchmove', event => {
      if (move(event.touches[0], event.timeStamp) && event.cancelable) event.preventDefault();
    }, { passive: false, signal });
    node.addEventListener('touchend', release, { signal });
    node.addEventListener('touchcancel', cancel, { signal });

    return () => {
      events.abort();
      cancel();
    };
  }
</script>

{#if open || present}
  <div class="sheet-host" inert={!open} bind:this={host} data-pulling={pulling || undefined} {@attach holdPage}>
    <div
      class="sheet-backdrop"
      class:soften={analysisScreen === 'poster-preview'}
      role="presentation"
      data-state={phase}
      data-sheet-dismiss
      style:opacity={pulled && 1 - pulled.progress}
      onclick={onClose}
    ></div>
    <div class="sheet-positioner">
      <div
        class="sheet lg-surface lg-sheet"
        class:without-close={!showClose}
        bind:this={sheet}
        role={analysisScreen === 'entry-notice' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        aria-describedby={describedBy}
        tabindex="-1"
        data-screen={analysisScreen}
        data-state={phase}
        style:transform={pulled && `translate3d(0, ${pulled.offset}px, 0)`}
        {@attach desktop.current ? undefined : pullToClose}
      >
        {#if effects.Renderer}
          <effects.Renderer variant="sheet" stretch />
        {/if}
        {#if showHandle && !desktop.current}
          <div class="sheet-handle">
            {#if showClose}
              <span class="grabber"></span>
            {:else}
              <button data-action="sheet-close" type="button" class="handle-close" aria-label={i18n.t('common.close')} onclick={onClose}>
                <span class="grabber"></span>
              </button>
            {/if}
          </div>
        {:else if showHandle && !showClose}
          <button data-action="sheet-close" type="button" class="spoken-close" tabindex="-1" onclick={onClose}>{i18n.t('common.close')}</button>
        {/if}
        {#if title || showClose}
          <header class="sheet-head" class:tops-sheet={!showHandle}>
            {#if title}<h2 class="sheet-title">{title}</h2>{/if}
            {#if showClose}
              <button
                data-action="sheet-close"
                type="button"
                class="sheet-close"
                aria-label={i18n.t('common.close')}
                bind:this={closeButton}
                onclick={onClose}
              >
                {#if analysisScreen === 'poster-preview'}<GlassLens />{/if}
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                </svg>
              </button>
            {/if}
          </header>
        {/if}
        <div class="sheet-body" bind:this={body}>{@render children()}</div>
        {#if footer}
          <div class="sheet-footer">{@render footer()}</div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .sheet-host {
    --sheet-ease: cubic-bezier(0.22, 0.82, 0.2, 1);
    --sheet-close-duration: 220ms;
    --sheet-radius: var(--radius-xl, 24px);
    display: contents;
  }

  .sheet-host .sheet-backdrop,
  .sheet-host .sheet-positioner {
    position: fixed;
    inset: 0;
    z-index: 45;
  }

  .sheet-host .sheet-backdrop {
    background: rgb(0 0 0 / 32%);
    transition: opacity 340ms var(--sheet-ease);
    touch-action: none;
    pointer-events: auto;
  }

  .sheet-backdrop.soften {
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
  }

  .sheet-host[data-pulling] .sheet[data-state='open'],
  .sheet-host[data-pulling] .sheet-backdrop[data-state='open'] {
    transition: none;
  }

  .sheet-host .sheet-positioner {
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

  .sheet-host .sheet {
    --sheet-border: 1px;
    --sheet-insets: var(--sheet-border) var(--sheet-border) 0;
    --sheet-inner-radius: max(0px, calc(var(--sheet-radius) - var(--sheet-border)));
    --sheet-inner-corners: var(--sheet-inner-radius) var(--sheet-inner-radius) 0 0;
    --sheet-action-radius: var(--radius-pill);
    --sheet-exit: translate3d(0, 100%, 0);
    --text-primary: var(--lg-ink);
    --text-secondary: color-mix(in srgb, var(--lg-ink) 88%, var(--lg-base));
    --text-muted: color-mix(in srgb, var(--lg-ink) 80%, var(--lg-base));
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
      transform 300ms var(--sheet-ease),
      opacity 260ms var(--sheet-ease);
  }

  .sheet-host .sheet::before,
  .sheet-host .sheet > :global(.glass-material) {
    inset: var(--sheet-insets);
    border-radius: var(--sheet-inner-corners);
  }

  .sheet-host .sheet::after {
    content: '';
    position: absolute;
    inset: 0;
    border: solid color-mix(in srgb, var(--lg-ink) 15%, transparent);
    border-width: var(--sheet-insets);
    border-radius: inherit;
    pointer-events: none;
  }

  @starting-style {
    .sheet-host .sheet[data-state='open'] {
      transform: var(--sheet-exit) !important;
      opacity: 0;
    }

    .sheet-host .sheet-backdrop[data-state='open'] {
      opacity: 0;
    }
  }

  .sheet-host .sheet[data-state='closed'],
  .sheet-host .sheet-backdrop[data-state='closed'] {
    opacity: 0;
    pointer-events: none;
    animation: sheet-exit var(--sheet-close-duration) both;
    transition-duration: var(--sheet-close-duration) !important;
    transition-timing-function: ease-in, ease-out;
  }

  .sheet-host .sheet[data-state='closed'] {
    transform: var(--sheet-exit) !important;
  }

  @keyframes sheet-exit {
    to { visibility: hidden; }
  }

  .sheet-host .sheet-handle {
    display: grid;
    place-items: center;
    flex: none;
    height: 24px;
    cursor: grab;
    touch-action: none;
  }

  .grabber {
    width: 36px;
    height: 4px;
    border-radius: var(--radius-pill, 999px);
    background: color-mix(in srgb, var(--lg-ink) 26%, transparent);
  }

  .handle-close {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: inherit;
    -webkit-tap-highlight-color: transparent;
  }

  .handle-close:focus-visible {
    outline: none;
  }

  .handle-close:focus-visible .grabber {
    outline: 2px solid var(--lg-ink);
    outline-offset: 3px;
  }

  .spoken-close {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex: none;
    gap: 16px;
    padding: 0 var(--sheet-gutter) 12px;
  }

  .sheet-head.tops-sheet {
    padding-top: var(--sheet-gutter);
  }

  .sheet-title {
    margin: 0;
    font-size: clamp(19px, 3vw, 22px);
    line-height: 1.25;
    font-weight: 600;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }

  .sheet-host .sheet-close {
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

  .sheet-host .sheet-close:focus-visible {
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
  }

  @media (min-width: 720px) {
    .sheet-host .sheet-positioner {
      align-items: center;
      padding: max(20px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left));
    }

    .sheet-host .sheet {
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

    .sheet-host .sheet[data-screen='menu'],
    .sheet-host .sheet[data-screen='entry-notice'] { width: min(100%, 32rem); }

    .sheet-head { padding-top: var(--sheet-gutter); }
    .sheet-body, .sheet-footer { padding-bottom: var(--sheet-gutter); }
  }

  .sheet-host .sheet[data-screen='poster-preview'] {
    --sheet-radius: 30px;
    --sheet-action-radius: var(--radius-pill);
    --sheet-gutter: clamp(16px, 5vw, 24px);
    --foot-safe: max(20px, env(safe-area-inset-bottom));
    --preview-top: 50px;
    --preview-height: calc(88dvh - 90px - var(--preview-top) - var(--foot-safe));
    width: min(100%, 474px);
    max-height: 100%;
    overflow: clip;
    padding-top: var(--preview-top);
  }

  .sheet-host .sheet.without-close[data-screen='poster-preview'] { --preview-top: 28px; }

  [data-screen='poster-preview'] .sheet-handle {
    position: absolute;
    inset: 0 56px auto;
    height: 49px;
  }

  [data-screen='poster-preview'].without-close .sheet-handle {
    inset-inline: 0;
    height: var(--preview-top);
  }

  @media (min-width: 720px) {
    .sheet-host .sheet.without-close[data-screen='poster-preview'] { --preview-top: var(--sheet-gutter); }
  }

  [data-screen='poster-preview'] .sheet-head {
    position: absolute;
    padding: 0;
    top: 4px;
    right: calc(var(--sheet-gutter) - 7px);
    z-index: 4;
  }

  [data-screen='poster-preview'] .sheet-close svg { width: 19px; height: 19px; }
  [data-screen='poster-preview'] .sheet-close :global([data-glass-lens]) { inset: 6px; }
  [data-screen='poster-preview'] .sheet-body:has(+ .sheet-footer) {
    display: flex;
    flex-direction: column;
    padding-block: 0;
    overflow: visible;
  }
  [data-screen='poster-preview'] .sheet-footer { padding-block: 19px var(--foot-safe); }

  @media (max-height: 490px) {
    .sheet-host .sheet[data-screen='poster-preview'] { --preview-height: calc(96dvh - 71px - var(--preview-top) - var(--foot-safe)); }
    [data-screen='poster-preview'] .sheet-footer { padding-top: 12px; }
  }

  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    .sheet-backdrop.soften {
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }

    .sheet-host .sheet {
      --glass-fill: var(--lg-base);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sheet-host .sheet[data-state],
    .sheet-host .sheet-backdrop[data-state] {
      animation: none;
      transition: none;
    }
  }
</style>
