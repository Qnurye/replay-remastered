<script lang="ts">
  import { onMount } from 'svelte';
  import { interactions } from '../interactions';
  import type { TabOutcome } from '../engagement';
  import type { TabBar, TabValue } from '../interaction-fields';
  import type { ScrollControllerHandle } from '../motion/promotion';
  import { prefersReducedMotion } from '../motion/reduced-motion';
  import { glassLighting } from './liquid-glass';
  import { connectLens, segmentPress, settleOn } from './liquid-lens-client';
  import {
    createDockSimulation,
    pressDock,
    pullDock,
    releaseDock,
    stepDockSimulation,
    targetDock,
  } from './rida-physics';

  export interface LiquidLensOption {
    value: string;
    label: string;
    dot?: string;
  }

  interface Props {
    bar: TabBar;
    options: LiquidLensOption[];
    value: string;
    ariaLabel: string;
    onChange: (value: string) => Exclude<TabOutcome, 'cancelled'>;
    compact?: boolean;
    revealed?: boolean;
  }

  let { bar, options, value, ariaLabel, onChange, compact = false, revealed = true }: Props = $props();

  const TOUCH_FOCUS_WINDOW_MS = 800;
  const activeIndex = $derived(Math.max(0, options.findIndex((item) => item.value === value)));
  const count = $derived(Math.max(1, options.length));

  let track: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let active = $state(false);
  let lens = $state.raw<ReturnType<typeof connectLens>>();
  let controller: ScrollControllerHandle | undefined;
  let pointer: number | undefined;
  let origin = 0;
  let extent = 1;
  let dragged = false;
  let touchX = 0;
  let touchY = 0;
  let pressedIndex = 0;
  let fonts = $state(0);
  let preview = $state<number>();
  let suppressClick = false;
  let isPressed = $state(false);
  let inViewport = $state(false);
  let touchReleasedAt = -Infinity;
  const highlighted = $derived(preview ?? activeIndex);

  $effect(() => {
    if (revealed && inViewport) interactions()?.tabVisible(bar);
  });

  let domDock: ReturnType<typeof createDockSimulation> | null = null;
  let domRaf = 0;
  let domLast = 0;
  let thumbTransform = $state('');
  let trackTransform = $state('');
  let liftAmount = $state(0);
  let glowX = $state(50);
  let glowAlpha = $state(0);

  function ensureDomDock() {
    if (!track) return null;
    const width = track.clientWidth;
    const height = track.clientHeight;
    if (!width || !height) return null;
    if (
      !domDock ||
      Math.abs(domDock.width - width) > 0.5 ||
      Math.abs(domDock.height - height) > 0.5 ||
      Math.abs(domDock.extent - (width - 6) / count) > 0.5
    ) {
      domDock = createDockSimulation(width, height, count, activeIndex, false);
    }
    return domDock;
  }

  function paintDomFrame(frame: ReturnType<typeof stepDockSimulation>, width: number, height: number) {
    const baseExtent = (width - 6) / count;
    const baseHeight = Math.max(1, height - 6);
    const leftPx = frame.lens.x - baseExtent / 2 - 3;
    const scaleX = frame.lens.width / Math.max(1, baseExtent);
    const scaleY = frame.lens.height / baseHeight;
    thumbTransform = `translate3d(${leftPx.toFixed(2)}px, 0, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
    const barScaleX = frame.bar.width / Math.max(1, width);
    const barScaleY = frame.bar.height / Math.max(1, height);
    const barShiftX = frame.bar.x - width / 2;
    const barShiftY = frame.bar.y - height / 2;
    trackTransform =
      Math.abs(barScaleX - 1) > 0.0005 || Math.abs(barScaleY - 1) > 0.0005 || Math.abs(barShiftX) > 0.1 || Math.abs(barShiftY) > 0.1
        ? `translate3d(${barShiftX.toFixed(2)}px, ${barShiftY.toFixed(2)}px, 0) scale(${barScaleX.toFixed(4)}, ${barScaleY.toFixed(4)})`
        : '';
    liftAmount = frame.lift;
    glowX = Math.max(0, Math.min(100, (frame.touchX / Math.max(1, width)) * 100));
    glowAlpha = frame.light;
  }

  function startDomLoop() {
    if (active || prefersReducedMotion()) {
      stopDomLoop();
      thumbTransform = '';
      trackTransform = '';
      liftAmount = 0;
      glowAlpha = 0;
      return;
    }
    if (domRaf) return;
    domLast = performance.now();
    domRaf = requestAnimationFrame(stepDomLoop);
  }

  function stopDomLoop() {
    if (!domRaf) return;
    cancelAnimationFrame(domRaf);
    domRaf = 0;
  }

  function stepDomLoop(now: number) {
    domRaf = 0;
    if (active || !track) return;
    const dock = ensureDomDock();
    if (!dock) return;
    const elapsed = Math.min(0.05, Math.max(0.001, (now - domLast) / 1000));
    domLast = now;
    const steps = Math.ceil(elapsed * 120);
    const dt = elapsed / steps;
    let frame = stepDockSimulation(dock, dt);
    for (let i = 1; i < steps; i += 1) frame = stepDockSimulation(dock, dt);
    paintDomFrame(frame, dock.width, dock.height);
    if (frame.moving) domRaf = requestAnimationFrame(stepDomLoop);
  }

  function commit(index: number, method: 'keyboard' | 'tap' | 'drag', event: Event, cancelled = false) {
    if (!options[index]) return;
    const from = value;
    const to = options[index].value;
    const outcome = cancelled ? 'cancelled' : onChange(to);
    if (event.isTrusted) interactions()?.tab(bar, from as TabValue, to as TabValue, method, outcome);
  }

  function choose(index: number, event: MouseEvent | KeyboardEvent) {
    if (!options[index]) return;
    const cx = 3 + ((index + 0.5) * (track.clientWidth - 6)) / count;
    lens?.input({ type: 'down', x: cx, index, time: performance.now() });
    lens?.input({ type: 'up', index, time: performance.now() });
    const dock = ensureDomDock();
    if (dock && !active) {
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

  function point(event: PointerEvent) {
    const rect = track.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * track.clientWidth) / Math.max(1, rect.width),
      y: ((event.clientY - rect.top) * track.clientHeight) / Math.max(1, rect.height),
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
    event.stopImmediatePropagation();
    if (!event.isPrimary || event.button !== 0 || pointer !== undefined) return;
    pointer = event.pointerId;
    isPressed = true;
    const position = point(event);
    touchX = origin = position.x;
    touchY = position.y;
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    const press = segmentPress(options, button, track.clientWidth, origin);
    extent = press.extent;
    pressedIndex = press.index;
    dragged = suppressClick = false;
    preview = pressedIndex;
    lens?.input({ type: 'down', ...position, index: pressedIndex });
    const dock = ensureDomDock();
    if (dock && !active) {
      pressDock(dock, pressedIndex);
      pullDock(dock, position.x, position.y);
      startDomLoop();
    }
    track.setPointerCapture(pointer);
  }

  function move(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    event.stopPropagation();
    const position = point(event);
    dragged ||= Math.abs(position.x - origin) >= 4;
    if (dragged) preview = nearest(position.x);
    lens?.input({ type: 'move', ...position });
    const dock = ensureDomDock();
    if (dock && !active && dock.pressed) {
      targetDock(dock, continuousIndex(position.x), true);
      pullDock(dock, position.x, position.y);
      startDomLoop();
    }
  }

  function finish(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    event.stopPropagation();
    pointer = undefined;
    isPressed = false;
    preview = undefined;
    suppressClick = true;
    const position = point(event);
    const released = event.type === 'pointerup';
    const index = !released ? activeIndex : dragged ? nearest(position.x) : pressedIndex;
    lens?.input({ type: 'up', ...position, dragged, index });
    const dock = ensureDomDock();
    if (dock && !active) {
      releaseDock(dock, index, dragged);
      startDomLoop();
    }
    commit(released ? index : pressedIndex, dragged ? 'drag' : 'tap', event, !released);
    if (event.pointerType === 'mouse') return;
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

  function rasterize(dpr: number) {
    const width = track.clientWidth;
    const height = track.clientHeight;
    if (!width || !height) return undefined;
    const surface = new OffscreenCanvas(Math.max(1, Math.round(width * dpr)), Math.max(1, Math.round(height * dpr)));
    const ctx = surface.getContext('2d');
    if (!ctx) return undefined;
    ctx.scale(surface.width / width, surface.height / height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    track.querySelectorAll('button').forEach((button, index) => {
      const style = getComputedStyle(button);
      ctx.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      if ('letterSpacing' in ctx) {
        try {
          ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
        } catch {}
      }
      const label = options[index]?.label ?? '';
      const dot = button.querySelector('.lens-dot');
      const center = 3 + ((index + 0.5) * (width - 6)) / count;
      const shift = dot ? (dot.clientWidth + parseFloat(style.columnGap)) / 2 : 0;
      if (dot) {
        ctx.fillStyle = getComputedStyle(dot).backgroundColor;
        ctx.beginPath();
        ctx.arc(
          center - shift - ctx.measureText(label).width / 2 + dot.clientWidth / 2,
          height / 2,
          dot.clientWidth / 2,
          0,
          2 * Math.PI,
        );
        ctx.fill();
      }
      ctx.fillStyle =
        style.getPropertyValue(index === highlighted ? '--text-primary' : '--text-secondary').trim() || style.color;
      ctx.fillText(label, center + shift, height / 2);
    });
    return surface.transferToImageBitmap();
  }

  function contain(event: TouchEvent) {
    event.stopPropagation();
  }

  onMount(() => {
    let destroyed = false;
    const exposure = interactions() && new IntersectionObserver(([entry]) => {
      if (!destroyed) inViewport = entry.isIntersecting;
    });
    exposure?.observe(track);
    lens = connectLens(
      canvas,
      () => new Worker(new URL('./liquid-lens.worker.ts', import.meta.url), { type: 'module' }),
      () => {
        const style = getComputedStyle(track);
        return {
          mode: 'segmented',
          count,
          index: activeIndex,
          isDark: track.closest('[data-surface]')?.getAttribute('data-surface') !== 'light',
          labels: JSON.stringify([
            options,
            compact,
            fonts,
            highlighted,
            style.getPropertyValue('--text-secondary'),
            style.fontFamily,
          ]),
          bgColor: style.getPropertyValue('--bg').trim() || '#11100f',
          inkColor: style.getPropertyValue('--text-primary').trim() || '#f4efe8',
          accentColor: style.getPropertyValue('--accent').trim() || '#d9a066',
        };
      },
      (ready) => {
        active = ready;
        if (ready) stopDomLoop();
      },
      rasterize,
    );
    const refresh = () => fonts++;
    document.fonts.addEventListener('loadingdone', refresh);
    const touches = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
    track.addEventListener('pointerdown', down);
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', finish);
    track.addEventListener('pointercancel', finish);
    track.addEventListener('lostpointercapture', finish);
    track.addEventListener('focusin', settleTouchFocus);
    for (const name of touches) track.addEventListener(name, contain, { passive: true });
    void import('../motion/promotion').then(({ attachScrollController }) => {
      if (destroyed) return;
      controller = attachScrollController(track, {
        mode: 'trackpad',
        axis: 'both',
        itemCount: count,
        initialIndex: activeIndex,
        itemExtent: (track.clientWidth - 6) / count,
        rubberBand: true,
        snap: true,
        dprScale: true,
        onSample(sample) {
          if (pointer === undefined || !sample.pressed || !(sample.dx || sample.dy)) return;
          touchX += sample.dx;
          touchY += sample.dy;
          lens?.input({ type: 'move', x: touchX, y: touchY, time: sample.timestamp });
          const dock = ensureDomDock();
          if (dock && !active && dock.pressed) {
            targetDock(dock, continuousIndex(touchX), true);
            pullDock(dock, touchX, touchY);
            startDomLoop();
          }
        },
      });
    });
    const resize = new ResizeObserver(() => {
      controller?.update({ itemExtent: (track.clientWidth - 6) / count });
      lens?.update();
      if (!active && domDock && !domDock.pressed) {
        domDock = null;
        ensureDomDock();
        thumbTransform = '';
      }
    });
    resize.observe(track);
    return () => {
      destroyed = true;
      exposure?.disconnect();
      stopDomLoop();
      resize.disconnect();
      controller?.destroy();
      lens?.destroy();
      track.removeEventListener('pointerdown', down);
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', finish);
      track.removeEventListener('pointercancel', finish);
      track.removeEventListener('lostpointercapture', finish);
      track.removeEventListener('focusin', settleTouchFocus);
      for (const name of touches) track.removeEventListener(name, contain);
      document.fonts.removeEventListener('loadingdone', refresh);
    };
  });

  $effect(() => {
    void options;
    void activeIndex;
    void highlighted;
    void count;
    lens?.update();
    controller?.update({ itemCount: count, initialIndex: activeIndex });
    if (!active && track) {
      const dock = ensureDomDock();
      if (dock && settleOn(dock, activeIndex)) startDomLoop();
    }
  });

  $effect(() => {
    if (active || !track) return;
    return glassLighting(track);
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
  role="group"
  aria-label={ariaLabel}
  data-interactive
  style={`--seg-count: ${count}; --glow-x: ${glowX.toFixed(1)}%; --glow-alpha: ${glowAlpha.toFixed(3)}; --lift: ${liftAmount.toFixed(3)}; ${trackTransform ? `transform: ${trackTransform};` : ''}`}
>
  <canvas bind:this={canvas} class="lens-canvas" aria-hidden="true"></canvas>
  <span class="seg-glow" aria-hidden="true"></span>
  <span
    class="seg-thumb"
    class:is-lifted={liftAmount > 0.15}
    aria-hidden="true"
    style={`transform: ${thumbTransform || `translate3d(${highlighted * 100}%, 0, 0)`}`}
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
