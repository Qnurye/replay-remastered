<script lang="ts" module>
  import { trackPress } from '../ui/track-press';
  export { trackPress };
</script>

<script lang="ts">
  import { interactions } from '../interactions';
  import type { Overlay } from '../interaction-fields';
  import { untrack, type Snippet } from 'svelte';
  import { i18n } from '../i18n/store.svelte';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { lockScroll } from '../motion/scroll-lock';
  import {
    MAX_STRETCH,
    SHEET_EASING,
    SHEET_ENTER_MS,
    SHEET_EXIT_MS,
    SHEET_RESIZE_MS,
    dragPose,
    gestureIntent,
    hasScrollRoom,
    isTap,
    releaseVelocity,
    restingPosition,
    shouldDismiss,
    veilOpacity,
    type DragSample,
    type GestureIntent,
    type SheetZone,
  } from '../motion/sheet-physics';
  import { dialogFocus, observeReducedMotion } from '../motion/transition';
  import { liquidGlass } from '../ui/liquid-glass';
  import GlassLens from '../ui/GlassLens.svelte';

  interface Props {
    analysisScreen: Overlay;
    open: boolean;
    title: string;
    ariaLabel?: string;
    tint?: number;
    blur?: number;
    onClose: () => void;
    children: Snippet;
    footer?: Snippet;
  }

  let { open, analysisScreen, title, ariaLabel, tint = 68, blur = 16, onClose, children, footer }: Props = $props();

  $effect(() => {
    if (open) return interactions()?.overlay(analysisScreen);
  });

  type Stage = 'hidden' | 'shown' | 'closing';
  type Axis = 'x' | 'y';

  interface Placement {
    zone: SheetZone;
    boundary: HTMLElement | null;
  }

  interface Gesture extends Placement {
    source: 'touch' | 'mouse';
    id: number;
    target: EventTarget | null;
    startX: number;
    startY: number;
    origin: number;
    intent: GestureIntent | null;
    samples: DragSample[];
  }

  const HIDDEN_TRANSFORM = 'translate3d(0, calc(100% + var(--sheet-gap) + 32px), 0)';
  const CLAIM_DISTANCE = 4;
  const CLICK_GUARD_MS = 320;
  const SETTLE_SLACK_MS = 60;
  const SAMPLE_LIMIT = 12;

  let rendered = $state(false);
  let stage = $state<Stage>('hidden');
  let dragging = $state(false);
  let resizing = $state(false);
  let reducedMotion = $state(false);
  let offset = $state(0);
  let stretch = $state(0);
  let travel = $state(0);
  let bodyHeight = $state<number | null>(null);

  let sheet = $state<HTMLDivElement>();
  let handle = $state<HTMLDivElement>();
  let body = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();
  let footerSlot = $state<HTMLDivElement>();
  let limitProbe = $state<HTMLDivElement>();
  let stretchSpacer = $state<HTMLDivElement>();

  let gesture: Gesture | null = null;
  let backdropPress: { x: number; y: number } | null = null;
  let clickGuardUntil = 0;
  let exitTimer: ReturnType<typeof setTimeout> | undefined;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let boostTimer: ReturnType<typeof setTimeout> | undefined;
  let releaseBoost: (() => void) | null = null;

  const modal = $derived(stage !== 'closing');
  const veil = $derived(stage === 'shown' ? veilOpacity(offset, travel) : 0);
  const transform = $derived(stage === 'shown' ? `translate3d(0, ${offset}px, 0)` : HIDDEN_TRANSFORM);
  const duration = $derived(reducedMotion || dragging ? 0 : stage === 'closing' ? SHEET_EXIT_MS : SHEET_ENTER_MS);

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    if (rendered) return lockScroll();
  });

  $effect(() => {
    const wanted = open;
    untrack(() => (wanted ? present() : retract()));
  });

  $effect(() => {
    if (!limitProbe || !handle || !content) return;
    const observer = new ResizeObserver(measure);
    for (const node of [limitProbe, handle, content, footerSlot]) if (node) observer.observe(node);
    return () => observer.disconnect();
  });

  $effect(() => () => {
    clearTimers();
    dropBoost();
  });

  function clearTimers() {
    clearTimeout(exitTimer);
    clearTimeout(resizeTimer);
  }

  function holdBoost() {
    clearTimeout(boostTimer);
    releaseBoost ??= acquireProMotionBoost();
  }

  function sustainBoost(span: number) {
    holdBoost();
    if (!dragging) boostTimer = setTimeout(dropBoost, span + SETTLE_SLACK_MS);
  }

  function dropBoost() {
    clearTimeout(boostTimer);
    releaseBoost?.();
    releaseBoost = null;
  }

  function present() {
    clearTimeout(exitTimer);
    if (!rendered) {
      rendered = true;
      return;
    }
    if (stage === 'closing') show();
  }

  function show() {
    offset = 0;
    stretch = 0;
    stage = 'shown';
    sustainBoost(SHEET_ENTER_MS);
  }

  function settle() {
    offset = 0;
    stretch = 0;
    sustainBoost(SHEET_ENTER_MS);
  }

  function retract() {
    if (rendered && stage !== 'closing') conceal();
  }

  function conceal() {
    const visible = stage === 'shown';
    gesture = null;
    dragging = false;
    stage = 'closing';
    if (!visible || reducedMotion) {
      finish();
      return;
    }
    sustainBoost(SHEET_EXIT_MS);
    exitTimer = setTimeout(finish, SHEET_EXIT_MS + SETTLE_SLACK_MS);
  }

  function finish() {
    clearTimers();
    dropBoost();
    gesture = null;
    dragging = false;
    resizing = false;
    offset = 0;
    stretch = 0;
    bodyHeight = null;
    stage = 'hidden';
    rendered = false;
  }

  function dismiss() {
    onClose();
    if (open) settle();
    else conceal();
  }

  function reveal(node: HTMLElement) {
    node.getBoundingClientRect();
    const frame = requestAnimationFrame(() => {
      if (open && stage === 'hidden') show();
    });
    return () => cancelAnimationFrame(frame);
  }

  function boxHeight(node: HTMLElement) {
    return node.getBoundingClientRect().height;
  }

  function measure() {
    if (!limitProbe || !handle || !content) return;
    const chrome = boxHeight(handle) + (footerSlot ? boxHeight(footerSlot) : 0);
    const next = Math.max(0, Math.min(boxHeight(content), boxHeight(limitProbe) - chrome));
    if (bodyHeight !== null && Math.abs(next - bodyHeight) < 0.5) return;
    if (bodyHeight !== null && !reducedMotion) beginResize();
    bodyHeight = next;
  }

  function beginResize() {
    resizing = true;
    sustainBoost(SHEET_RESIZE_MS);
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => (resizing = false), SHEET_RESIZE_MS + SETTLE_SLACK_MS);
  }

  function locate(target: EventTarget | null): Placement {
    const node = target instanceof Node ? target : null;
    if (!node || !sheet?.contains(node)) return { zone: 'backdrop', boundary: null };
    const boundary = [body, footerSlot].find((part) => part?.contains(node)) ?? null;
    return { zone: boundary ? 'content' : 'handle', boundary };
  }

  function scrollRoom(node: HTMLElement, axis: Axis, delta: number) {
    const style = getComputedStyle(node);
    const overflow = axis === 'y' ? style.overflowY : style.overflowX;
    if (overflow !== 'auto' && overflow !== 'scroll') return false;
    return hasScrollRoom(
      axis === 'y'
        ? { position: node.scrollTop, viewport: node.clientHeight, extent: node.scrollHeight }
        : { position: node.scrollLeft, viewport: node.clientWidth, extent: node.scrollWidth },
      delta,
    );
  }

  function canScroll(from: EventTarget | null, boundary: HTMLElement, axis: Axis, delta: number) {
    for (let node = from instanceof Element ? from : null; node; node = node.parentElement) {
      if (node instanceof HTMLElement && scrollRoom(node, axis, delta)) return true;
      if (node === boundary) return false;
    }
    return false;
  }

  function livePosition() {
    if (!sheet || !stretchSpacer) return restingPosition(offset, stretch);
    const { m42 } = new DOMMatrixReadOnly(getComputedStyle(sheet).transform);
    return restingPosition(Math.max(0, m42), boxHeight(stretchSpacer));
  }

  function classify({ zone, boundary, target }: Gesture, dx: number, dy: number) {
    const vertical = Math.abs(dy) >= Math.abs(dx);
    return gestureIntent({
      zone,
      dx,
      dy,
      scrolled: boundary !== null && canScroll(target, boundary, 'y', -1),
      scrollable: boundary !== null && canScroll(target, boundary, vertical ? 'y' : 'x', vertical ? -dy : -dx),
    });
  }

  function begin(source: Gesture['source'], id: number, x: number, y: number, target: EventTarget | null) {
    gesture = null;
    if (stage !== 'shown') return;
    gesture = { ...locate(target), source, id, target, startX: x, startY: y, origin: 0, intent: null, samples: [] };
  }

  function claim(active: Gesture, y: number, time: number) {
    active.origin = livePosition();
    active.samples = [{ t: time, y }];
    travel = sheet ? boxHeight(sheet) : 0;
    dragging = true;
    holdBoost();
  }

  function track(x: number, y: number, time: number) {
    const active = gesture;
    if (!active) return false;
    const dx = x - active.startX;
    const dy = y - active.startY;
    if (!active.intent) {
      if (Math.hypot(dx, dy) < CLAIM_DISTANCE) return active.zone !== 'content';
      active.intent = classify(active, dx, dy);
      if (active.intent === 'drag') claim(active, y, time);
    }
    if (active.intent !== 'drag') return active.intent === 'block';
    active.samples.push({ t: time, y });
    if (active.samples.length > SAMPLE_LIMIT) active.samples.shift();
    const pose = dragPose(active.origin + dy, active.zone);
    offset = pose.offset;
    stretch = pose.stretch;
    return true;
  }

  function release(y: number, time: number) {
    const finished = gesture;
    gesture = null;
    if (finished?.intent !== 'drag') return;
    clickGuardUntil = performance.now() + CLICK_GUARD_MS;
    finished.samples.push({ t: time, y });
    dragging = false;
    if (shouldDismiss({ offset, height: travel, velocity: releaseVelocity(finished.samples) })) dismiss();
    else settle();
  }

  function cancel() {
    const finished = gesture;
    gesture = null;
    if (finished?.intent !== 'drag') return;
    dragging = false;
    settle();
  }

  function gestures(node: HTMLDivElement) {
    const trackedTouch = (list: TouchList) =>
      gesture?.source === 'touch' ? Array.from(list).find((touch) => touch.identifier === gesture?.id) : undefined;
    const ownsPointer = (event: PointerEvent) => gesture?.source === 'mouse' && gesture.id === event.pointerId;

    const onTouchStart = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      if (event.touches.length > 1) cancel();
      else if (touch) begin('touch', touch.identifier, touch.clientX, touch.clientY, event.target);
    };

    const onTouchMove = (event: TouchEvent) => {
      const touch = trackedTouch(event.changedTouches);
      if (touch && track(touch.clientX, touch.clientY, event.timeStamp) && event.cancelable) event.preventDefault();
    };

    const onTouchEnd = (event: TouchEvent) => {
      const touch = trackedTouch(event.changedTouches);
      if (touch) release(touch.clientY, event.timeStamp);
    };

    const onTouchCancel = (event: TouchEvent) => {
      if (trackedTouch(event.changedTouches)) cancel();
    };

    const onPointerDown = (event: PointerEvent) => {
      const { zone } = locate(event.target);
      backdropPress = zone === 'backdrop' ? { x: event.clientX, y: event.clientY } : null;
      if (event.pointerType !== 'mouse' || event.button !== 0 || zone !== 'handle') return;
      begin('mouse', event.pointerId, event.clientX, event.clientY, event.target);
    };

    const onPointerMove = (event: PointerEvent) => {
      const active = gesture;
      if (!active || !ownsPointer(event)) return;
      const pending = active.intent === null;
      track(event.clientX, event.clientY, event.timeStamp);
      if (pending && active.intent === 'drag') node.setPointerCapture(event.pointerId);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (ownsPointer(event)) release(event.clientY, event.timeStamp);
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (ownsPointer(event)) cancel();
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const { boundary } = locate(event.target);
      const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
      const room = boundary !== null && canScroll(event.target, boundary, vertical ? 'y' : 'x', vertical ? event.deltaY : event.deltaX);
      if (!room && event.cancelable) event.preventDefault();
    };

    const onClick = (event: MouseEvent) => {
      if (performance.now() < clickGuardUntil) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const press = backdropPress;
      backdropPress = null;
      if (!press || stage !== 'shown' || locate(event.target).zone !== 'backdrop') return;
      if (isTap(event.clientX - press.x, event.clientY - press.y)) onClose();
    };

    node.addEventListener('touchstart', onTouchStart, { passive: true });
    node.addEventListener('touchmove', onTouchMove, { passive: false });
    node.addEventListener('touchend', onTouchEnd, { passive: true });
    node.addEventListener('touchcancel', onTouchCancel, { passive: true });
    node.addEventListener('pointerdown', onPointerDown);
    node.addEventListener('pointermove', onPointerMove);
    node.addEventListener('pointerup', onPointerUp);
    node.addEventListener('pointercancel', onPointerCancel);
    node.addEventListener('lostpointercapture', onPointerCancel);
    node.addEventListener('wheel', onWheel, { passive: false });
    node.addEventListener('click', onClick, true);

    return () => {
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchCancel);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('pointercancel', onPointerCancel);
      node.removeEventListener('lostpointercapture', onPointerCancel);
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('click', onClick, true);
      gesture = null;
      backdropPress = null;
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
  <div
    class="native-sheet"
    class:is-dragging={dragging}
    data-stage={stage}
    style:--sheet-ease={SHEET_EASING}
    style:--sheet-duration="{duration}ms"
    style:--sheet-resize="{reducedMotion ? 0 : SHEET_RESIZE_MS}ms"
    style:--sheet-reach="{MAX_STRETCH}px"
    {@attach trackPress}
    {@attach gestures}
  >
    <div class="sheet-limit" aria-hidden="true" bind:this={limitProbe}></div>
    <div class="sheet-backdrop" data-sheet-dismiss aria-hidden="true" style:opacity={veil}></div>
    <div
      class="sheet"
      role="dialog"
      aria-modal={modal}
      aria-label={ariaLabel ?? title}
      tabindex="-1"
      style:transform
      bind:this={sheet}
      {@attach reveal}
      {@attach modal && sheetFocus}
    >
      <div class="sheet-glass" aria-hidden="true" use:liquidGlass={{ variant: 'sheet', radius: 32, tint, blur }}></div>
      <div class="sheet-handle" bind:this={handle}>
        <span class="grabber" aria-hidden="true"></span>
        <header class="sheet-head">
          <h2 class="sheet-title">{title}</h2>
          <button data-action="sheet-close" type="button" class="sheet-close" aria-label={i18n.t('common.close')} onclick={onClose}>
            <GlassLens />
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
            </svg>
          </button>
        </header>
      </div>
      <div
        class="sheet-body"
        class:is-resizing={resizing}
        style:height={bodyHeight === null ? undefined : `${bodyHeight}px`}
        bind:this={body}
      >
        <div class="sheet-content" bind:this={content}>
          {@render children()}
        </div>
      </div>
      {#if footer}
        <div class="sheet-footer" bind:this={footerSlot}>
          {@render footer()}
        </div>
      {/if}
      <div class="sheet-stretch" aria-hidden="true" style:height="{stretch}px" bind:this={stretchSpacer}></div>
    </div>
  </div>
{/if}

<style>
  .native-sheet {
    --sheet-gap: 0px;
    --sheet-limit: calc(100dvh - 56px - env(safe-area-inset-top));

    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    overflow: hidden;
    overscroll-behavior: contain;
  }

  .native-sheet[data-stage='closing'] {
    pointer-events: none;
  }

  .sheet-limit {
    position: absolute;
    top: 0;
    left: 0;
    width: 0;
    height: var(--sheet-limit);
    visibility: hidden;
    pointer-events: none;
  }

  .sheet-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(8, 8, 10, 0.32);
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
    transition: opacity var(--sheet-duration) var(--sheet-ease);
  }

  :global([data-surface='light']) .sheet-backdrop {
    background: rgba(18, 18, 22, 0.17);
  }

  .sheet {
    position: relative;
    display: flex;
    flex: none;
    flex-direction: column;
    width: min(100%, var(--stage-max-width));
    max-height: calc(var(--sheet-limit) + var(--sheet-reach));
    margin: 0;
    overflow: hidden;
    isolation: isolate;
    border-radius: 32px 32px 0 0;
    box-shadow: var(--lg-sheet-elevation);
    color: var(--text-primary);
    font-family: var(--font-ui);
    outline: none;
    transition: transform var(--sheet-duration) var(--sheet-ease);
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

  .sheet-handle {
    display: flex;
    flex: none;
    flex-direction: column;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    cursor: grab;
  }

  .native-sheet.is-dragging .sheet-handle {
    cursor: grabbing;
  }

  .grabber {
    display: block;
    flex-shrink: 0;
    width: 36px;
    height: 4px;
    margin: 8px auto 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 28%, transparent);
  }

  .sheet-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 18px 12px 24px;
  }

  .sheet-title {
    min-width: 0;
    margin: 0;
    font-family: var(--font-ui);
    font-weight: 600;
    font-size: 19px;
    letter-spacing: -0.015em;
    overflow-wrap: anywhere;
  }

  .sheet-close {
    --glass-press-scale: 1.1;
    position: relative;
    isolation: isolate;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    margin: -4px;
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
    flex: 0 1 auto;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    transition: height var(--sheet-resize) var(--sheet-ease);
  }

  .sheet-body.is-resizing {
    overflow-y: hidden;
  }

  .sheet-content {
    display: flow-root;
    padding: 4px 16px max(20px, env(safe-area-inset-bottom));
  }

  .sheet:has(.sheet-footer) .sheet-content {
    padding-bottom: 12px;
  }

  .sheet-footer {
    flex: none;
    padding: 8px 16px max(16px, env(safe-area-inset-bottom));
    touch-action: none;
  }

  .sheet-stretch {
    flex: none;
    transition: height var(--sheet-duration) var(--sheet-ease);
  }

  @media (min-width: 640px) {
    .native-sheet {
      --sheet-gap: 16px;
      --sheet-limit: calc(100dvh - 64px - env(safe-area-inset-top));
    }

    .sheet {
      width: min(calc(100% - 32px), calc(var(--stage-max-width) - 16px));
      margin: 0 16px var(--sheet-gap);
      border-radius: 28px;
    }

    .sheet-content {
      padding: 4px 16px 20px;
    }

    .sheet-footer {
      padding: 8px 16px 16px;
    }
  }
</style>
