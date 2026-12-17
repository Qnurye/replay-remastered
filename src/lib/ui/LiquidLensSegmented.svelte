<script lang="ts">
  import { onMount } from 'svelte';
  import { attachScrollController, type ScrollControllerHandle } from '../motion/promotion';
  import { connectLens, createLensMachine, stepLensMachine } from './liquid-lens.worker';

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
  let controller: ScrollControllerHandle;
  let pointer: number | undefined;
  let origin = 0;
  let extent = 1;
  let dragged = false;
  let usingWheel = false;
  let gesture = createLensMachine(1);
  let preview = $state<number>();
  let suppressClick = false;

  function choose(index: number) {
    if (!options[index]) return;
    lens?.input({ type: 'select', index });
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

  function down(event: PointerEvent) {
    event.stopPropagation();
    if (!event.isPrimary || event.button !== 0 || pointer !== undefined) return;
    pointer = event.pointerId;
    usingWheel = false;
    origin = event.clientX;
    extent = Math.max(1, (track.clientWidth - 6) / count);
    dragged = suppressClick = false;
    const input = { type: 'down', x: origin / extent, time: event.timeStamp } as const;
    gesture = stepLensMachine(createLensMachine(count, activeIndex), input);
    lens?.input(input);
    const capture = (event.target as Element).closest('button') ?? track;
    capture.setPointerCapture(pointer);
  }

  function move(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    if (!dragged && Math.abs(event.clientX - origin) < 4) return;
    dragged = true;
    const input = { type: 'move', x: event.clientX / extent, time: event.timeStamp } as const;
    gesture = stepLensMachine(gesture, input);
    preview = Math.max(0, Math.min(count - 1, Math.round(gesture.position)));
    lens?.input(input);
  }

  function finish(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    pointer = undefined;
    preview = undefined;
    if (event.type !== 'pointerup' || !dragged) {
      lens?.input({ type: 'up', time: event.timeStamp, index: activeIndex });
      return;
    }
    suppressClick = true;
    const input = { type: 'up', time: event.timeStamp } as const;
    const index = stepLensMachine(gesture, input).target;
    lens?.input({ ...input, index });
    if (options[index]) onChange(options[index].value);
  }

  function wheel() {
    usingWheel = pointer === undefined;
  }

  function contain(event: TouchEvent) {
    event.stopPropagation();
  }

  onMount(() => {
    lens = connectLens(canvas,
      () => new Worker(new URL('./liquid-lens.worker.ts', import.meta.url), { type: 'module' }),
      () => {
        const style = getComputedStyle(track);
        return {
          mode: 'segmented', count, index: activeIndex,
          bgColor: style.getPropertyValue('--bg').trim() || '#11100f',
          inkColor: style.getPropertyValue('--text-primary').trim() || '#f4efe8',
          accentColor: style.getPropertyValue('--accent').trim() || '#d9a066',
        };
      },
      (ready) => active = ready,
    );
    track.addEventListener('wheel', wheel, { passive: true });
    track.addEventListener('pointerdown', down);
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', finish);
    track.addEventListener('pointercancel', finish);
    track.addEventListener('lostpointercapture', finish);
    track.addEventListener('touchstart', contain, { passive: true });
    controller = attachScrollController(track, {
      mode: 'trackpad', axis: 'x', itemCount: count, initialIndex: activeIndex,
      itemExtent: (track.clientWidth - 6) / count, rubberBand: true, snap: true, dprScale: true,
      onSample(sample) {
        if (usingWheel && options[sample.index]) {
          lens?.input({ type: 'select', index: sample.index });
        }
      },
      onSettle(sample) {
        if (!usingWheel) return;
        usingWheel = false;
        if (sample.index !== activeIndex) choose(sample.index);
      },
    });
    const resize = new ResizeObserver(() => controller.update({ itemExtent: (track.clientWidth - 6) / count }));
    resize.observe(track);
    return () => {
      resize.disconnect();
      controller.destroy();
      lens?.destroy();
      track.removeEventListener('wheel', wheel);
      track.removeEventListener('pointerdown', down);
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', finish);
      track.removeEventListener('pointercancel', finish);
      track.removeEventListener('lostpointercapture', finish);
      track.removeEventListener('touchstart', contain);
    };
  });

  $effect(() => {
    lens?.update();
    controller?.update({ itemCount: count, initialIndex: activeIndex });
  });
</script>

<div
  bind:this={track}
  class="lens-seg lg-surface lg-control"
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
    touch-action: pan-y;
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
    inset: -6px;
    width: calc(100% + 12px);
    height: calc(100% + 12px);
    opacity: 0;
    pointer-events: none;
  }

  .active .lens-canvas {
    opacity: 1;
  }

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

  .active .lens-opt.highlight {
    color: var(--text-primary);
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
