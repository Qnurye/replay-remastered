<script lang="ts">
  import { createSpringLoop } from '../motion/spring-rig';
  import { onMount } from 'svelte';
  import { interactions } from '../interactions';
  import type { TabOutcome } from '../engagement';
  import type { TabBar, TabValue } from '../interaction-fields';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import { onFontsReady } from '../styles/font-loading';
  import { attachLensInput, type LensSample } from './lens-input';
  import { glassLighting } from './liquid-glass';
  import LiquidGlassRenderer from './LiquidGlassRenderer.svelte';
  import { segmentPress, settleOn } from './liquid-lens-client';
  import { measureLensLabels, rasterizeLensLabels } from './liquid-lens-labels';
  import {
    SEGMENT_INSET,
    fitDockSimulation,
    pressDock,
    pullDock,
    releaseDock,
    segmentCenter,
    stepDockSimulation,
    targetDock,
  } from './rida-physics';

  export interface LiquidLensOption {
    value: string;
    label: string;
    dot?: string;
  }

  interface Props {
    bar?: TabBar;
    options: LiquidLensOption[];
    value: string;
    ariaLabel: string;
    onChange: (value: string) => Exclude<TabOutcome, 'cancelled'>;
    compact?: boolean;
    fill?: boolean;
  }

  let { bar, options, value, ariaLabel, onChange, compact = false, fill = false }: Props = $props();

  const TOUCH_FOCUS_WINDOW_MS = 800;
  const activeIndex = $derived(Math.max(0, options.findIndex((item) => item.value === value)));
  const count = $derived(Math.max(1, options.length));

  let track: HTMLDivElement;
  let renderer: ReturnType<typeof LiquidGlassRenderer>;
  let active = $state(false);
  let lens = $state.raw<ReturnType<typeof renderer.connect>>();
  let origin = 0;
  let extent = 1;
  let dragged = false;
  let pressedIndex = 0;
  let preview = $state<number>();
  let suppressClick = false;
  let isPressed = $state(false);
  let inViewport = $state(false);
  let touchReleasedAt = -Infinity;
  const highlighted = $derived(preview ?? activeIndex);

  $effect(() => {
    if (bar && inViewport) interactions()?.tabVisible(bar);
  });

  $effect(() => (isPressed ? acquireProMotionBoost() : undefined));

  let domDock: ReturnType<typeof fitDockSimulation> | null = null;
  let anchor = $state<number>();
  const thumbIndex = $derived(anchor ?? highlighted);
  let thumb: HTMLElement;
  let glow: HTMLElement;
  let bounds: DOMRect;
  let width = 0;
  let height = 0;
  const loop = createSpringLoop(stepDomLoop);

  function ensureDomDock() {
    if (!track || active) return null;
    if (domDock?.pressed) return domDock;
    if (!width || !height) return null;
    domDock = fitDockSimulation(domDock, width, height, count, activeIndex);
    return domDock;
  }

  function paintDomFrame(frame: ReturnType<typeof stepDockSimulation>, dock: ReturnType<typeof fitDockSimulation>) {
    const { width, height } = dock;
    const leftPx = frame.lens.x - (dock.start + thumbIndex * dock.extent);
    const scaleX = frame.lens.width / Math.max(1, dock.extent);
    const scaleY = frame.lens.height / Math.max(1, dock.faceHeight);
    thumb.style.transform = `translate3d(${leftPx.toFixed(2)}px, 0, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
    const barScaleX = frame.bar.width / Math.max(1, width);
    const barScaleY = frame.bar.height / Math.max(1, height);
    const barShiftX = frame.bar.x - width / 2;
    const barShiftY = frame.bar.y - height / 2;
    track.style.transform =
      Math.abs(barScaleX - 1) > 0.0005 || Math.abs(barScaleY - 1) > 0.0005 || Math.abs(barShiftX) > 0.1 || Math.abs(barShiftY) > 0.1
        ? `translate3d(${barShiftX.toFixed(2)}px, ${barShiftY.toFixed(2)}px, 0) scale(${barScaleX.toFixed(4)}, ${barScaleY.toFixed(4)})`
        : '';
    glow.style.setProperty('--glow-x', `${frame.touchX}px`);
    glow.style.opacity = String(frame.light);
  }

  function stopDomLoop() {
    loop.stop();
    anchor = undefined;
    thumb.style.removeProperty('transform');
    track.style.removeProperty('transform');
    glow.style.removeProperty('opacity');
    glow.style.removeProperty('--glow-x');
  }

  function startDomLoop() {
    if (active || prefersReducedMotion()) return stopDomLoop();
    anchor ??= activeIndex;
    loop.wake();
  }

  function stepDomLoop(seconds: number) {
    const dock = domDock;
    if (active || !dock) return false;
    const elapsed = Math.max(0.001, seconds);
    const steps = Math.ceil(elapsed * 120);
    const dt = elapsed / steps;
    let frame = stepDockSimulation(dock, dt);
    for (let i = 1; i < steps; i += 1) frame = stepDockSimulation(dock, dt);
    if (!frame.moving && !dock.pressed) {
      stopDomLoop();
      return false;
    }
    paintDomFrame(frame, dock);
    return frame.moving;
  }

  function commit(index: number, method: 'keyboard' | 'tap' | 'drag', event: Event, cancelled = false) {
    if (!options[index]) return;
    const from = value;
    const to = options[index].value;
    const outcome = cancelled ? 'cancelled' : onChange(to);
    if (bar && event.isTrusted) interactions()?.tab(bar, from as TabValue, to as TabValue, method, outcome);
  }

  function choose(index: number, event: MouseEvent | KeyboardEvent) {
    if (!options[index]) return;
    const cx = segmentCenter(width, count, index);
    lens?.input({ type: 'down', x: cx, index, time: performance.now() });
    lens?.input({ type: 'up', index, time: performance.now() });
    const dock = ensureDomDock();
    if (dock) {
      pressDock(dock, index);
      pullDock(dock, cx, dock.height / 2);
      releaseDock(dock, index, false);
      startDomLoop();
    }
    commit(index, event.detail ? 'tap' : 'keyboard', event);
  }

  function keydown(event: KeyboardEvent, index: number) {
    const keys: Record<string, number> = {
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(count - 1, index + 1),
      Home: 0,
      End: count - 1,
    };
    if (!(event.key in keys)) return;
    event.preventDefault();
    event.stopPropagation();
    const next = keys[event.key];
    track.querySelectorAll('button')[next]?.focus();
    choose(next, event);
  }

  function point(event: LensSample) {
    const rect = bounds;
    return {
      x: ((event.clientX - rect.left) * width) / Math.max(1, rect.width),
      y: ((event.clientY - rect.top) * height) / Math.max(1, rect.height),
      time: event.timeStamp,
    };
  }

  function continuousIndex(x: number) {
    return Math.max(0, Math.min(count - 1, pressedIndex + (x - origin) / extent));
  }

  function nearest(x: number) {
    return Math.max(0, Math.min(count - 1, Math.round(continuousIndex(x))));
  }

  function down(event: PointerEvent) {
    bounds = track.getBoundingClientRect();
    isPressed = true;
    lens?.setInteracting(true);
    const position = point(event);
    origin = position.x;
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    const press = segmentPress(options, button, width, origin);
    extent = press.extent;
    pressedIndex = press.index;
    dragged = suppressClick = false;
    preview = pressedIndex;
    lens?.input({ type: 'down', ...position, index: pressedIndex });
    const dock = ensureDomDock();
    if (dock) {
      pressDock(dock, pressedIndex);
      pullDock(dock, position.x, position.y);
      startDomLoop();
    }
  }

  function move(event: LensSample) {
    const position = point(event);
    dragged ||= Math.abs(position.x - origin) >= 4;
    if (dragged) preview = nearest(position.x);
    lens?.input({ type: 'move', ...position });
    const dock = ensureDomDock();
    if (dock?.pressed) {
      targetDock(dock, continuousIndex(position.x), true);
      pullDock(dock, position.x, position.y);
      startDomLoop();
    }
  }

  function finish(event: Event, sample: LensSample) {
    isPressed = false;
    preview = undefined;
    suppressClick = true;
    const position = point(sample);
    const released = event.type === 'pointerup' || event.type === 'touchend';
    const index = !released ? activeIndex : dragged ? nearest(position.x) : pressedIndex;
    lens?.input({ type: 'up', ...position, dragged, index });
    const dock = ensureDomDock();
    if (dock) {
      releaseDock(dock, index, dragged);
      startDomLoop();
    }
    commit(released ? index : pressedIndex, dragged ? 'drag' : 'tap', event, !released);
    queueMicrotask(() => {
      if (!isPressed) lens?.setInteracting(false);
    });
    if (event.type === 'blur' || ('pointerType' in event && event.pointerType === 'mouse')) return;
    touchReleasedAt = performance.now();
    dropTouchFocus();
  }

  function dropTouchFocus() {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && track.contains(focused) && !focused.matches(':focus-visible')) focused.blur();
  }

  function settleTouchFocus() {
    if (performance.now() - touchReleasedAt < TOUCH_FOCUS_WINDOW_MS) dropTouchFocus();
  }

  function readAppearance(fontRevision: number) {
    const style = getComputedStyle(track);
    const labels = measureLensLabels(track, options);
    return {
      labels,
      key: JSON.stringify([fontRevision, labels]),
      palette: {
        isDark: (track.dataset.glassTone ?? track.closest('[data-surface]')?.getAttribute('data-surface')) !== 'light',
        bgColor: style.getPropertyValue('--bg').trim() || '#11100f',
        inkColor: style.getPropertyValue('--text-primary').trim() || '#f4efe8',
        accentColor: style.getPropertyValue('--accent').trim() || '#d9a066',
      },
    };
  }

  onMount(() => {
    let destroyed = false;
    const exposure = bar && interactions() && new IntersectionObserver(([entry]) => {
      if (!destroyed) inViewport = entry.isIntersecting;
    });
    exposure?.observe(track);
    let appearance: ReturnType<typeof readAppearance>;
    let fontRevision = 0;
    lens = renderer.connect(
      track,
      () => {
        if (!isPressed || !appearance) appearance = readAppearance(fontRevision);
        return {
          mode: 'segmented',
          count,
          index: activeIndex,
          labels: `${highlighted}:${appearance.key}`,
          ...appearance.palette,
        };
      },
      (ready) => {
        active = ready;
        if (ready) {
          stopDomLoop();
          domDock = null;
        }
      },
      (dpr) => rasterizeLensLabels(appearance.labels, highlighted, dpr),
    );
    const stopFonts = onFontsReady(() => {
      fontRevision++;
      if (!isPressed) lens?.update();
    });
    const detachInput = attachLensInput(track, { down, move, finish });
    track.addEventListener('focusin', settleTouchFocus);
    const resize = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0];
      width = box?.inlineSize ?? track.clientWidth;
      height = box?.blockSize ?? track.clientHeight;
      lens?.update();
      if (!active && domDock && !domDock.pressed) {
        domDock = null;
        ensureDomDock();
        stopDomLoop();
      }
    });
    resize.observe(track);
    return () => {
      destroyed = true;
      exposure?.disconnect();
      stopFonts();
      stopDomLoop();
      resize.disconnect();
      lens?.destroy();
      detachInput();
      track.removeEventListener('focusin', settleTouchFocus);
    };
  });

  $effect(() => {
    void options;
    void activeIndex;
    void highlighted;
    void compact;
    void fill;
    void count;
    lens?.update();
    if (!active && track) {
      const dock = ensureDomDock();
      if (dock && settleOn(dock, activeIndex)) startDomLoop();
    }
  });

  $effect(() => {
    if (track) return glassLighting(track);
  });
</script>

<div
  bind:this={track}
  class="lens-seg"
  data-gesture="tab-bar"
  class:lg-surface={!active}
  class:lg-control={!active}
  class:active
  class:is-pressed={isPressed}
  class:is-compact={compact}
  class:is-fill={fill}
  role="group"
  aria-label={ariaLabel}
  data-interactive
  style:--seg-count={count}
  style:--seg-inset="{SEGMENT_INSET}px"
>
  <LiquidGlassRenderer mode="segmented" bind:this={renderer} />
  <span bind:this={glow} class="seg-glow" aria-hidden="true"></span>
  <span
    bind:this={thumb}
    class="seg-thumb"
    class:is-lifted={isPressed}
    aria-hidden="true"
    style:--thumb-index={active ? 0 : thumbIndex}
  ></span>
  {#each options as option, index (option.value)}
    <button
      data-gesture="tab-bar"
      type="button"
      value={option.value}
      class="lens-opt"
      aria-pressed={option.value === value}
      class:highlight={highlighted === index}
      onkeydown={(event) => keydown(event, index)}
      onclick={(event) => {
        if (!suppressClick || event.detail === 0) choose(index, event);
        suppressClick = false;
      }}
    >
      {#if option.dot}
        <span class="lens-dot" style={`background: ${option.dot}`} aria-hidden="true"></span>
      {/if}
      <span>{option.label}</span>
    </button>
  {/each}
</div>
