<script lang="ts" module>
  export function trackPress(node: HTMLElement) {
    const onPointerDown = (event: PointerEvent) => {
      const surface = event.target instanceof Element ? event.target.closest<HTMLElement>('.lg-surface') : null;
      if (!surface || !node.contains(surface)) return;
      const bounds = surface.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return;
      surface.style.setProperty('--press-x', `${(((event.clientX - bounds.left) / bounds.width) * 100).toFixed(1)}%`);
      surface.style.setProperty('--press-y', `${(((event.clientY - bounds.top) / bounds.height) * 100).toFixed(1)}%`);
    };
    node.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => node.removeEventListener('pointerdown', onPointerDown);
  }
</script>

<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { acquireProMotionBoost, createHighRatePoller } from '../motion/promotion';
  import { dialogFocus, observeReducedMotion } from '../motion/transition';
  import { liquidGlass } from '../ui/liquid-glass';

  interface Props {
    open: boolean;
    title: string;
    ariaLabel?: string;
    tint?: number;
    blur?: number;
    onClose: () => void;
    children: Snippet;
    footer?: Snippet;
  }

  let { open, title, ariaLabel, tint = 68, blur = 16, onClose, children, footer }: Props = $props();

  type Phase = 'idle' | 'opening' | 'open' | 'dismissing' | 'closing';

  const DISMISS_TOP = 8;
  const SETTLE_MS = 140;
  const CLOSE_FALLBACK_MS = 900;

  let rendered = $state(false);
  let closing = $state(false);
  let reducedMotion = $state(false);
  let scroller: HTMLDivElement | null = null;
  let backdrop: HTMLDivElement | null = null;
  let phase: Phase = 'idle';
  let touching = false;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  let releaseBoost: (() => void) | null = null;

  const poller = createHighRatePoller(() => paint());

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    const wanted = open;
    untrack(() => (wanted ? present() : retract()));
  });

  $effect(() => () => {
    clearTimers();
    disengage();
  });

  function maxTop() {
    return scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
  }

  function paint() {
    if (!scroller || !backdrop) return;
    const max = maxTop();
    const progress = max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 0;
    backdrop.style.opacity = progress.toFixed(3);
  }

  function engage() {
    releaseBoost ??= acquireProMotionBoost();
    if (!poller.isRunning()) poller.start();
  }

  function disengage() {
    poller.stop();
    releaseBoost?.();
    releaseBoost = null;
  }

  function clearTimers() {
    clearTimeout(settleTimer);
    clearTimeout(closeTimer);
  }

  function scheduleSettle() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  }

  function glide(top: number) {
    if (!scroller) return;
    engage();
    scroller.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
    scheduleSettle();
  }

  function settle() {
    clearTimeout(settleTimer);
    if (!scroller || touching) return;
    const top = scroller.scrollTop;
    paint();
    disengage();
    if (phase === 'opening' && top > DISMISS_TOP) {
      phase = 'open';
    } else if (phase === 'open' && top <= DISMISS_TOP) {
      phase = 'dismissing';
      onClose();
      if (open) {
        phase = 'opening';
        glide(maxTop());
      }
    } else if (phase === 'closing' && top <= DISMISS_TOP) {
      finish();
    }
  }

  function present() {
    clearTimeout(closeTimer);
    closing = false;
    if (!rendered) {
      rendered = true;
      return;
    }
    phase = 'opening';
    glide(maxTop());
  }

  function retract() {
    if (!rendered || phase === 'closing') return;
    if (!scroller || reducedMotion || scroller.scrollTop <= DISMISS_TOP) {
      finish();
      return;
    }
    phase = 'closing';
    closing = true;
    glide(0);
    closeTimer = setTimeout(finish, CLOSE_FALLBACK_MS);
  }

  function finish() {
    clearTimers();
    disengage();
    phase = 'idle';
    closing = false;
    rendered = false;
  }

  function takeOver() {
    if (phase === 'opening') phase = 'open';
    engage();
  }

  function attachBackdrop(node: HTMLDivElement) {
    backdrop = node;
    return () => {
      if (backdrop === node) backdrop = null;
    };
  }

  function attachScroller(node: HTMLDivElement) {
    scroller = node;
    phase = 'opening';
    node.scrollTop = 0;
    paint();
    const frame = requestAnimationFrame(() => glide(maxTop()));

    const onScroll = () => {
      paint();
      scheduleSettle();
    };
    const onTouchStart = () => {
      touching = true;
      clearTimeout(settleTimer);
      takeOver();
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length > 0) return;
      touching = false;
      scheduleSettle();
    };
    const onWheel = () => {
      takeOver();
      scheduleSettle();
    };
    const onClick = (event: MouseEvent) => {
      if (phase === 'closing' || phase === 'dismissing') return;
      if (event.target instanceof HTMLElement && event.target.hasAttribute('data-sheet-dismiss')) onClose();
    };

    node.addEventListener('scroll', onScroll, { passive: true });
    node.addEventListener('scrollend', settle);
    node.addEventListener('touchstart', onTouchStart, { passive: true });
    node.addEventListener('touchend', onTouchEnd, { passive: true });
    node.addEventListener('touchcancel', onTouchEnd, { passive: true });
    node.addEventListener('wheel', onWheel, { passive: true });
    node.addEventListener('click', onClick);

    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener('scroll', onScroll);
      node.removeEventListener('scrollend', settle);
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchEnd);
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('click', onClick);
      touching = false;
      clearTimers();
      disengage();
      if (scroller === node) scroller = null;
    };
  }

  function sheetFocus(node: HTMLElement) {
    const release = dialogFocus(node);
    queueMicrotask(() => {
      if (node.isConnected && node.contains(document.activeElement)) node.focus({ preventScroll: true });
    });

    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !event.shiftKey || document.activeElement !== node) return;
      const controls = node.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      const last = controls[controls.length - 1];
      if (!last) return;
      event.preventDefault();
      last.focus();
    };

    node.addEventListener('keydown', onKeydown);
    return () => {
      node.removeEventListener('keydown', onKeydown);
      release();
    };
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!open || event.key !== 'Escape') return;
    event.preventDefault();
    onClose();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if rendered}
  <div class="native-sheet" class:is-closing={closing} {@attach trackPress}>
    <div class="sheet-backdrop" aria-hidden="true" {@attach attachBackdrop}></div>
    <div class="sheet-scroller" {@attach attachScroller}>
      <div class="sheet-dismiss" data-sheet-dismiss aria-hidden="true"></div>
      <div class="sheet-detent" data-sheet-dismiss>
        <div
          class="sheet"
          role="dialog"
          aria-modal={!closing}
          aria-label={ariaLabel ?? title}
          tabindex="-1"
          {@attach !closing && sheetFocus}
        >
          <div class="sheet-glass" aria-hidden="true" use:liquidGlass={{ variant: 'sheet', radius: 30, tint, blur }}></div>
          <span class="grabber" aria-hidden="true"></span>
          <header class="sheet-head">
            <h2 class="sheet-title">{title}</h2>
            <button type="button" class="sheet-close" aria-label="关闭" use:liquidGlass={{ variant: 'pill' }} onclick={onClose}>
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
              </svg>
            </button>
          </header>
          <div class="sheet-body">
            {@render children()}
          </div>
          {#if footer}
            <div class="sheet-footer">
              {@render footer()}
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .native-sheet {
    position: fixed;
    inset: 0;
    z-index: 40;
    overflow: hidden;
  }

  .native-sheet.is-closing {
    pointer-events: none;
  }

  .sheet-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(6, 5, 5, 0.46);
    opacity: 0;
    pointer-events: none;
    will-change: opacity;
  }

  :global([data-surface='light']) .sheet-backdrop {
    background: rgba(18, 16, 14, 0.24);
  }

  .sheet-scroller {
    position: absolute;
    inset: 0;
    overflow-x: hidden;
    overflow-y: auto;
    scroll-snap-type: y mandatory;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    touch-action: pan-y;
  }

  .sheet-scroller::-webkit-scrollbar {
    display: none;
  }

  .sheet-dismiss {
    height: 100dvh;
    min-height: 100%;
    scroll-snap-align: start;
  }

  .sheet-detent {
    display: flex;
    flex-direction: column;
    align-items: center;
    scroll-snap-align: end;
    scroll-snap-stop: always;
  }

  .sheet {
    position: relative;
    display: flex;
    flex-direction: column;
    width: min(calc(100% - 20px), calc(var(--stage-max-width) - 20px));
    max-height: calc(100dvh - 64px - env(safe-area-inset-top));
    margin: 0 10px max(10px, env(safe-area-inset-bottom));
    overflow: hidden;
    isolation: isolate;
    border-radius: 30px;
    box-shadow: var(--lg-sheet-elevation);
    color: var(--text-primary);
    font-family: var(--font-ui);
    outline: none;
  }

  .sheet-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .sheet > :not(.sheet-glass) {
    position: relative;
    z-index: 1;
  }

  .grabber {
    display: block;
    flex-shrink: 0;
    width: 36px;
    height: 4.5px;
    margin: 6px auto 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 26%, transparent);
  }

  .sheet-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 14px 8px 20px;
  }

  .sheet-title {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-family: var(--font-ui);
    font-weight: 600;
    font-size: 20px;
    letter-spacing: -0.01em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sheet-close {
    --glass-press-scale: 1.12;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .sheet-close:hover {
    color: var(--text-primary);
  }

  .sheet-close:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .sheet-body {
    flex: 1 1 auto;
    min-height: 0;
    max-height: 74dvh;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 2px 16px 18px;
  }

  .sheet-footer {
    flex-shrink: 0;
    padding: 4px 16px 16px;
  }
</style>
