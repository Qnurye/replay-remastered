<script lang="ts">
  import { artworkThumb } from '../../api/apple-artwork';
  import { springValue } from '../../motion/spring-value.svelte';
  import type { RankedSong } from '../../types';

  interface Props {
    songs: RankedSong[];
    open: boolean;
    tone: string;
    missing: Record<string, boolean>;
    onmissing: (url: string) => void;
  }

  let { songs, open, tone, missing, onmissing }: Props = $props();

  const progress = springValue();
  let stack = $state<HTMLElement>();
  let paths = $state<Array<{ x: number; y: number }>>([]);

  $effect.pre(() => progress.to(Number(open)));

  function placeWithin(node: HTMLElement, root: HTMLElement) {
    let x = 0;
    let y = 0;
    for (let box: Element | null = node; box instanceof HTMLElement && box !== root; box = box.offsetParent) {
      x += box.offsetLeft;
      y += box.offsetTop;
    }
    return { x, y };
  }

  $effect(() => {
    if (!stack || !songs.length) return;
    const row = stack.closest('li')!;
    const sleeves = [...stack.querySelectorAll<HTMLElement>('.sleeve')];
    const slots = [...row.querySelectorAll<HTMLElement>('.cover-slot')];
    const measure = () => {
      paths = sleeves.map((sleeve, index) => {
        const from = placeWithin(sleeve, row);
        const to = placeWithin(slots[index], row);
        return { x: to.x - from.x, y: to.y - from.y };
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stack.closest('button')!);
    observer.observe(slots[0].closest('ul')!);
    return () => observer.disconnect();
  });
</script>

<span class="stack" bind:this={stack} style:--spread={progress.current} aria-hidden="true">
  {#each songs as song, index (song.id)}
    {@const { url, bgColor } = song.artwork}
    <span
      class="sleeve"
      style:--x={`${paths[index]?.x ?? 0}px`}
      style:--y={`${paths[index]?.y ?? 0}px`}
      style:--swatch={bgColor || tone}
      style:z-index={songs.length - index}
    >
      {#if url && !missing[url]}
        <img
          data-artwork-color={bgColor}
          src={artworkThumb(url)}
          alt=""
          width="34"
          height="34"
          loading="lazy"
          decoding="async"
          draggable="false"
          onerror={() => onmissing(url)}
        />
      {/if}
    </span>
  {/each}
</span>

<style>
  .stack {
    display: flex;
    align-items: center;
    padding: 4px 2px;
    pointer-events: none;
  }

  .sleeve {
    position: relative;
    flex: none;
    width: 34px;
    height: 34px;
    margin-left: -10px;
    border-radius: max(3px, var(--sleeve-radius));
    overflow: hidden;
    background: var(--swatch);
    box-shadow: 0 4px 10px -2px rgba(0, 0, 0, 0.34);
    transform-origin: 0 0;
    transform:
      translate(calc(var(--x) * var(--spread)), calc(var(--y) * var(--spread)))
      scale(calc(1 + var(--spread) * (var(--cover-size) / 34 - 1)));
  }

  .sleeve:first-child {
    margin-left: 0;
  }

  .sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
