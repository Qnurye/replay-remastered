<script lang="ts">
  import { onMount } from 'svelte';
  import type { ScrollControllerHandle } from '../motion/promotion';
  import { connectLens } from './liquid-lens-client';

  export interface LiquidLensOption {
    value: string;
    label: string;
    dot?: string;
  }

  interface Props {
    options: LiquidLensOption[];
    value: string;
    ariaLabel: string;
    onChange: (value: string) => void;
    compact?: boolean;
  }

  let { options, value, ariaLabel, onChange, compact = false }: Props = $props();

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

  function choose(index: number) {
    if (!options[index]) return;
    lens?.input({ type: 'down', x: 3 + (index + 0.5) * (track.clientWidth - 6) / count, index, time: performance.now() });
    lens?.input({ type: 'up', index, time: performance.now() });
    onChange(options[index].value);
  }

  function keydown(event: KeyboardEvent, index: number) {
    const keys: Record<string, number> = {
      ArrowLeft: Math.max(0, index - 1), ArrowRight: Math.min(count - 1, index + 1),
      Home: 0, End: count - 1,
    };
    if (!(event.key in keys)) return;
    event.preventDefault();
    event.stopPropagation();
    const next = keys[event.key];
    track.querySelectorAll('button')[next]?.focus();
    choose(next);
  }

  function point(event: PointerEvent) {
    const rect = track.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * track.clientWidth / rect.width,
      y: (event.clientY - rect.top) * track.clientHeight / rect.height,
      time: event.timeStamp,
    };
  }

  function down(event: PointerEvent) {
    event.stopImmediatePropagation();
    if (!event.isPrimary || event.button !== 0 || pointer !== undefined) return;
    pointer = event.pointerId;
    const position = point(event);
    touchX = origin = position.x;
    touchY = position.y;
    extent = Math.max(1, (track.clientWidth - 6) / count);
    pressedIndex = Math.max(0, Math.min(count - 1, Math.floor((origin - 3) / extent)));
    dragged = suppressClick = false;
    lens?.input({ type: 'down', ...position, index: pressedIndex });
    track.setPointerCapture(pointer);
  }

  function nearest(x: number) {
    return Math.max(0, Math.min(count - 1, Math.round(pressedIndex + (x - origin) / extent)));
  }

  function move(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    event.stopPropagation();
    const position = point(event);
    dragged ||= Math.abs(position.x - origin) >= 4;
    if (dragged) preview = nearest(position.x);
    lens?.input({ type: 'move', ...position });
  }

  function finish(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    event.stopPropagation();
    pointer = undefined;
    preview = undefined;
    suppressClick = true;
    const position = point(event);
    const index = event.type === 'pointerup' ? nearest(position.x) : activeIndex;
    lens?.input({ type: 'up', ...position, dragged, index });
    if (event.type === 'pointerup' && options[index]) onChange(options[index].value);
  }

  function rasterize(dpr: number) {
    const width = track.clientWidth;
    const height = track.clientHeight;
    const surface = new OffscreenCanvas(Math.round(width * dpr), Math.round(height * dpr));
    const ctx = surface.getContext('2d')!;
    ctx.scale(surface.width / width, surface.height / height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    track.querySelectorAll('button').forEach((button, index) => {
      const style = getComputedStyle(button);
      ctx.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
      const label = options[index].label;
      const dot = button.querySelector('.lens-dot');
      const center = 3 + (index + 0.5) * (width - 6) / count;
      const shift = dot ? (dot.clientWidth + parseFloat(style.columnGap)) / 2 : 0;
      if (dot) {
        ctx.fillStyle = getComputedStyle(dot).backgroundColor;
        ctx.beginPath();
        ctx.arc(center - shift - ctx.measureText(label).width / 2 + dot.clientWidth / 2,
          height / 2, dot.clientWidth / 2, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.fillStyle = style.getPropertyValue(index === activeIndex ? '--text-primary' : '--text-secondary').trim() || style.color;
      ctx.fillText(label, center + shift, height / 2);
    });
    return surface.transferToImageBitmap();
  }

  function contain(event: TouchEvent) {
    event.stopPropagation();
  }

  onMount(() => {
    let destroyed = false;
    let upgraded = false;
    let resize: ResizeObserver | undefined;

    function upgrade() {
      if (upgraded || destroyed) return;
      upgraded = true;
      lens = connectLens(canvas,
        () => new Worker(new URL('./liquid-lens.worker.ts', import.meta.url), { type: 'module' }),
        () => {
          const style = getComputedStyle(track);
          return {
            mode: 'segmented', count, index: activeIndex,
            isDark: track.closest('[data-surface]')?.getAttribute('data-surface') !== 'light',
            labels: JSON.stringify([options, compact, fonts, style.getPropertyValue('--text-secondary'), style.fontFamily]),
            bgColor: style.getPropertyValue('--bg').trim() || '#11100f',
            inkColor: style.getPropertyValue('--text-primary').trim() || '#f4efe8',
            accentColor: style.getPropertyValue('--accent').trim() || '#d9a066',
          };
        },
        (ready) => active = ready, rasterize,
      );
      void import('../motion/promotion').then(({ attachScrollController }) => {
        if (destroyed) return;
        controller = attachScrollController(track, {
          mode: 'trackpad', axis: 'both', itemCount: count, initialIndex: activeIndex,
          itemExtent: (track.clientWidth - 6) / count, rubberBand: true, snap: true, dprScale: true,
          onSample(sample) {
            if (pointer === undefined || !sample.pressed || !(sample.dx || sample.dy)) return;
            touchX += sample.dx;
            touchY += sample.dy;
            lens?.input({ type: 'move', x: touchX, y: touchY, time: sample.timestamp });
          },
        });
        resize = new ResizeObserver(() => controller?.update({ itemExtent: (track.clientWidth - 6) / count }));
        resize.observe(track);
      });
    }

    const wake = () => upgrade();
    const refresh = () => fonts++;
    document.fonts.addEventListener('loadingdone', refresh);
    const touches = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
    track.addEventListener('pointerenter', wake, { once: true, passive: true });
    track.addEventListener('focusin', wake, { once: true, passive: true });
    track.addEventListener('pointerdown', wake, { once: true, capture: true });
    track.addEventListener('pointerdown', down);
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', finish);
    track.addEventListener('pointercancel', finish);
    track.addEventListener('lostpointercapture', finish);
    for (const name of touches) track.addEventListener(name, contain, { passive: true });
    return () => {
      destroyed = true;
      resize?.disconnect();
      controller?.destroy();
      lens?.destroy();
      track.removeEventListener('pointerenter', wake);
      track.removeEventListener('focusin', wake);
      track.removeEventListener('pointerdown', wake, true);
      track.removeEventListener('pointerdown', down);
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', finish);
      track.removeEventListener('pointercancel', finish);
      track.removeEventListener('lostpointercapture', finish);
      for (const name of touches) track.removeEventListener(name, contain);
      document.fonts.removeEventListener('loadingdone', refresh);
    };
  });

  $effect(() => {
    lens?.update();
    controller?.update({ itemCount: count, initialIndex: activeIndex });
  });
</script>

<div
  bind:this={track}
  class="lens-seg"
  class:lg-surface={!active}
  class:lg-control={!active}
  class:active
  class:is-compact={compact}
  role="group"
  aria-label={ariaLabel}
  data-interactive
  style={`--seg-count: ${count}`}
>
  <canvas bind:this={canvas} class="lens-canvas" aria-hidden="true"></canvas>
  <span class="seg-thumb" aria-hidden="true" style={`transform: translate3d(${(preview ?? activeIndex) * 100}%, 0, 0)`}></span>
  {#each options as option, index (option.value)}
    <button
      type="button"
      class="lens-opt"
      aria-pressed={option.value === value}
      class:highlight={(preview ?? activeIndex) === index}
      onkeydown={(event) => keydown(event, index)}
      onclick={(event) => {
        if (!suppressClick || event.detail === 0) choose(index);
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

<style>
  .lens-seg {
    position: relative;
    touch-action: none;
    user-select: none;
    display: inline-grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    padding: 3px;
    border-radius: 999px;
    --glass-fill: rgba(255, 255, 255, 0.08);
    --glass-filter: blur(24px) saturate(180%);
    --glass-shadow:
      inset 0 0.5px 1px rgba(0, 0, 0, 0.22),
      0 2px 10px -2px rgba(0, 0, 0, 0.24);
  }

  :global([data-surface='light']) .lens-seg {
    --glass-fill: rgba(0, 0, 0, 0.055);
    --glass-filter: blur(22px) saturate(170%);
    --glass-rim: linear-gradient(
      180deg,
      rgba(0, 0, 0, 0.05) 0%,
      rgba(255, 255, 255, 0.65) 100%
    );
    --glass-shadow: inset 0 0.5px 1.5px rgba(0, 0, 0, 0.06);
  }

  .lens-seg .lens-canvas {
    position: absolute;
    inset: -24px;
    width: calc(100% + 48px);
    height: calc(100% + 48px);
    opacity: 0;
    pointer-events: none;
  }

  .active .lens-canvas {
    opacity: 1;
  }

  .active .lens-opt,
  .active .seg-thumb {
    opacity: 0;
  }

  .seg-thumb {
    position: absolute;
    inset: 3px auto 3px 3px;
    width: calc((100% - 6px) / var(--seg-count, 2));
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
    box-shadow:
      inset 0 0.5px 0 rgba(255, 255, 255, 0.45),
      0 2px 8px rgba(0, 0, 0, 0.2);
    transition: transform 280ms var(--ease-tactile);
    pointer-events: none;
  }

  :global([data-surface='light']) .seg-thumb {
    background: rgba(255, 255, 255, 0.92);
    box-shadow:
      inset 0 0.5px 0 rgba(255, 255, 255, 1),
      0 1px 4px rgba(0, 0, 0, 0.08),
      0 4px 12px -2px rgba(0, 0, 0, 0.07);
  }

  .lens-opt {
    position: relative;
    z-index: 2;
    transition: color 140ms ease;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 14px;
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }

  .lens-opt.highlight {
    color: var(--text-primary);
    font-weight: 600;
  }

  .active:has(.lens-opt:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  @media (prefers-reduced-motion: reduce) {
    .seg-thumb, .lens-opt {
      transition: none;
    }
  }

  .is-compact .lens-opt {
    min-height: 32px;
    padding: 0 11px;
    font-size: 12px;
  }

  .lens-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }
</style>
