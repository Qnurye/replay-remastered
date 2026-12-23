<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { changeReel, initialReel, numberParts, type Digit, type Reel } from '../motion/number-roll';

  interface Props {
    value: string | number;
    from?: number;
    order?: number;
    paused?: boolean;
    columns?: number;
    proportional?: boolean;
  }

  let { value, from, order, paused = false, columns, proportional = false }: Props = $props();
  const parts = $derived(numberParts(value, columns));
  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)');

  interface Target {
    digit: Digit;
    order: number;
    reduced: boolean;
    paused: boolean;
  }

  function roll(node: HTMLElement, initial: Target) {
    let current = initial;
    let running: { animation: Animation; reel: Reel } | undefined;

    function clear() {
      running?.animation.cancel();
      running = undefined;
      delete node.dataset.reel;
    }

    function play(reel: Reel, duration: number) {
      clear();
      if (reel.start === reel.end || document.hidden || !node.animate) return;
      node.dataset.reel = [...reel.glyphs].join('\n');
      const animation = node.animate(
        [reel.start, reel.end].map(position => ({ transform: `translate3d(0,${-position * 100}%,0)` })),
        { duration, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)', fill: 'both' },
      );
      running = { animation, reel };
      if (current.paused) animation.pause();
      animation.onfinish = () => {
        if (running?.animation === animation) clear();
      };
    }

    if (from !== undefined && !initial.reduced && initial.digit.text) {
      const duration = 960 - Math.min(5, initial.digit.place) * 48;
      play(initialReel(initial.digit, from, initial.paused), duration);
    }

    return {
      update(next: Target) {
        const previous = current;
        current = next;
        if (next.reduced) return clear();
        if (running && next.paused !== previous.paused) {
          if (next.paused) running.animation.pause();
          else running.animation.play();
        }
        if (previous.digit.text === next.digit.text) return;
        const progress = running?.animation.effect?.getComputedTiming().progress ?? 0;
        play(changeReel(previous.digit.text, next.digit.text, next.order > previous.order, running?.reel, progress), 320);
      },
      destroy: clear,
    };
  }
</script>

<span class="rolling-number" class:proportional>
  {#each parts as part (part.key)}
    {#if 'place' in part}
      <span class="roll-cell" class:empty={!part.text}>
        <span class="roll-window" aria-hidden="true">
          <span class="roll-strip" use:roll={{ digit: part, order: order ?? part.group, reduced: reduced.current, paused }}></span>
        </span><span>{part.text}</span>
      </span>
    {:else}
      {part.text}
    {/if}
  {/each}
</span>

<style>
  .rolling-number {
    font-variant-numeric: tabular-nums;
    white-space: var(--number-space, nowrap);
  }

  .proportional .roll-cell {
    font-variant-numeric: lining-nums proportional-nums;
  }

  .roll-cell {
    position: relative;
    display: inline-block;
    text-align: center;
    text-indent: 0;
  }

  .roll-cell.empty {
    inline-size: 1ch;
  }

  .roll-cell.empty::after {
    content: '\200b';
  }

  .roll-window {
    display: none;
    position: absolute;
    inset: 0 -0.12em;
    overflow: hidden;
    pointer-events: none;
    mask-image: linear-gradient(transparent, black 16%, black 84%, transparent);
  }

  .roll-strip {
    position: absolute;
    inset: 0;
    text-align: center;
  }

  .proportional .roll-window {
    inset-inline: -0.02em;
  }

  .proportional .roll-strip {
    inset-inline: -0.16em;
  }

  .roll-strip:global([data-reel])::before {
    content: attr(data-reel);
    white-space: pre;
  }

  .roll-window:has(:global([data-reel])) {
    display: block;
  }

  .roll-window:has(:global([data-reel])) + span {
    opacity: 0;
  }
</style>
