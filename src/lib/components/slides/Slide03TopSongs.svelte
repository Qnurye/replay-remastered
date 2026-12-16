<script lang="ts">
  import type { ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { clock, cueFor } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  let strip = $state<HTMLElement>();
  let activeIndex = $state(0);
  let touched = $state(false);

  const songs = $derived((report.portrait.tracks.length ? report.portrait.tracks : report.topSongs).slice(0, 10));
  const totalMs = $derived(songs.reduce((sum, song) => sum + song.durationInMillis, 0));
  const totalSeconds = $derived(report.portrait.mix.totalSeconds ?? totalMs / 1000);
  const active = $derived(songs[Math.min(activeIndex, songs.length - 1)]);

  const cue = $derived(cueFor(report, 'top-songs'));
  const fallbackLine = $derived.by(() => {
    if (songs.length < 2) return '一首歌，就是整盘带子。';
    const sorted = [...songs].sort((a, b) => a.durationInMillis - b.durationInMillis);
    const shortest = sorted[0];
    const longest = sorted[sorted.length - 1];
    const fits = Math.floor(longest.durationInMillis / Math.max(1, shortest.durationInMillis));
    if (fits >= 2 && shortest.name.length <= 10) return `最长那首，装得下 ${fits} 首《${shortest.name}》。`;
    if (longest.durationInMillis < 300000) return `${songs.length} 首歌，没一首到五分钟。`;
    if (totalSeconds < 3600 && totalSeconds > 2400) {
      const left = 3600 - Math.round(totalSeconds);
      return `一小时，还给你剩下 ${Math.floor(left / 60)} 分 ${left % 60} 秒。`;
    }
    return `最长的是第 ${longest.rank} 名，${clock(longest.durationInMillis / 1000)}。`;
  });
  const line = $derived(cue?.line ?? fallbackLine);

  $effect(() => {
    if (!touched || !active) return;
    onTintOverride?.(buildSlidePalette(active.artwork));
  });

  $effect(() => () => onTintOverride?.(null));

  function focus(index: number) {
    touched = true;
    activeIndex = index;
  }

  function scrubAt(event: PointerEvent) {
    if (!strip || !totalMs) return;
    const bounds = strip.getBoundingClientRect();
    const target = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * totalMs;
    let cursor = 0;
    for (let index = 0; index < songs.length; index += 1) {
      cursor += songs[index].durationInMillis;
      if (target <= cursor) {
        focus(index);
        return;
      }
    }
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    strip?.setPointerCapture(event.pointerId);
    scrubAt(event);
  }

  function move(event: PointerEvent) {
    if (strip?.hasPointerCapture(event.pointerId)) scrubAt(event);
  }

  function key(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    focus(Math.min(songs.length - 1, Math.max(0, activeIndex + step)));
  }
</script>

<article class="slide">
  <div class="hero">
    {#if active}
      <img class="cover" src={active.artwork.url} alt={`${active.name} 封面`} width="176" height="176" decoding="async" />
    {/if}
    <div class="total">
      <p class="micro">前十首连播曲长</p>
      <p class="duration tabular">{clock(totalSeconds)}</p>
      {#if active}
        <p class="now tabular">
          <span>{String(active.rank).padStart(2, '0')}</span>
          <span>{clock(active.durationInMillis / 1000)}</span>
        </p>
      {/if}
    </div>
  </div>

  <h1 class="line">{line}</h1>

  <div
    bind:this={strip}
    class="strip"
    role="slider"
    tabindex="0"
    aria-label="前十首曲长"
    aria-valuemin={1}
    aria-valuemax={songs.length}
    aria-valuenow={activeIndex + 1}
    aria-valuetext={active ? `第 ${active.rank} 名，${active.name}，${clock(active.durationInMillis / 1000)}` : ''}
    data-interactive
    onpointerdown={down}
    onpointermove={move}
    onkeydown={key}
  >
    {#each songs as song, index (song.id)}
      <span
        class="segment"
        class:is-active={index === activeIndex}
        style={`flex-grow: ${song.durationInMillis}; background: ${normalizeHex(song.artwork.bgColor)}`}
      ></span>
    {/each}
  </div>

  <ol class="tracks">
    {#each songs as song, index (song.id)}
      <li class:is-active={index === activeIndex}>
        <button type="button" class="row" aria-current={index === activeIndex ? 'true' : undefined} onclick={() => focus(index)}>
          <span class="rank tabular">{String(song.rank).padStart(2, '0')}</span>
          <span class="name">{song.name}</span>
          <span class="artist">{song.artistName}</span>
          <span class="length tabular">{clock(song.durationInMillis / 1000)}</span>
        </button>
        <a class="external" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`在 Apple Music 打开 ${song.name}`}>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
          </svg>
        </a>
      </li>
    {/each}
  </ol>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .hero {
    display: grid;
    grid-template-columns: 176px 1fr;
    gap: 18px;
    align-items: end;
  }

  .cover {
    display: block;
    width: 176px;
    height: 176px;
    object-fit: cover;
    box-shadow: 0 22px 44px -22px rgba(0, 0, 0, 0.6);
  }

  .total {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .micro {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .duration {
    margin: 0;
    font-size: 46px;
    line-height: 1;
    letter-spacing: -0.03em;
    color: var(--text-primary);
  }

  .now {
    display: flex;
    gap: 10px;
    margin: 6px 0 0;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 26px;
    line-height: 1.25;
  }

  .strip {
    display: flex;
    align-items: center;
    height: 34px;
    gap: 1px;
    cursor: ew-resize;
    touch-action: pan-y;
  }

  .strip:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .segment {
    flex-basis: 0;
    min-width: 2px;
    height: 20px;
    opacity: 0.72;
    transition:
      height 160ms var(--ease-tactile),
      opacity 160ms ease;
  }

  .segment.is-active {
    height: 34px;
    opacity: 1;
  }

  .tracks {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .tracks li {
    display: grid;
    grid-template-columns: 1fr 28px;
    align-items: center;
    border-bottom: 1px solid var(--border);
  }

  .row {
    display: grid;
    grid-template-columns: 24px minmax(0, 1.3fr) minmax(0, 1fr) auto;
    gap: 10px;
    align-items: baseline;
    width: 100%;
    padding: 9px 0;
    border: 0;
    background: none;
    text-align: left;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .row:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -1px;
  }

  .tracks li.is-active .row {
    color: var(--text-primary);
  }

  .rank,
  .length {
    font-size: 11px;
    color: var(--text-muted);
  }

  .name,
  .artist {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .name {
    font-size: 14px;
  }

  .artist {
    font-size: 12px;
    color: var(--text-muted);
  }

  .external {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--text-muted);
    transition: color 200ms ease;
  }

  .external:hover,
  .external:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .segment {
      transition: none;
    }
  }
</style>
