<script lang="ts">
  import { untrack } from 'svelte';
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { normalizeHex } from '../../color';
  import { heroCover, triggerRibbonCloneDrop } from '../../motion/ribbon-drop';
  import { liquidGlass } from '../../ui/liquid-glass';
  import { stagePalette } from '../AmbientMesh.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  interface Pane {
    song: RankedSong;
    tag: string;
  }

  interface Comparison {
    mode: 'boundary' | 'recency';
    left: Pane;
    right: Pane;
  }

  interface Header {
    kicker: string;
    hero: string;
    unit: string;
    sub: string[] | null;
  }

  let { report, onTintOverride }: Props = $props();

  const LEFT_FOCUS = 88;
  const RIGHT_FOCUS = 12;
  const TAP_SLOP = 4;
  const AFTER_DROP_DELAY = 260;
  const AFTER_DROP_DURATION = 980;

  let windowEl = $state<HTMLElement>();
  let afterDropEl = $state<HTMLElement>();
  let seam = $state(50);
  let dragging = $state(false);

  const split = $derived(report.portrait.split);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const isCurrent = (song: RankedSong) => song.releaseYear === report.year;
  const dated = $derived(tracks.filter((song) => song.releaseYear > 0 && song.releaseYear <= report.year));
  const currentCount = $derived(split.current.length || dated.filter(isCurrent).length);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const boundary = $derived.by<[RankedSong, RankedSong] | null>(() => {
    const pair = split.boundary;
    if (pair) {
      const left = trackAt(report, pair[0]);
      const right = trackAt(report, pair[1]);
      if (left && right) return [left, right];
    }
    for (let index = 1; index < dated.length; index += 1) {
      if (isCurrent(dated[index]) !== isCurrent(dated[index - 1])) return [dated[index - 1], dated[index]];
    }
    return null;
  });

  const pick = (better: (song: RankedSong, best: RankedSong) => boolean) =>
    dated.reduce<RankedSong | null>((best, song) => (!best || better(song, best) ? song : best), null);

  const newest = $derived(
    trackAt(report, split.newestRank) ??
      pick((song, best) => song.releaseYear > best.releaseYear || (song.releaseYear === best.releaseYear && song.rank < best.rank)),
  );
  const oldest = $derived(
    trackAt(report, split.oldestRank) ??
      pick((song, best) => song.releaseYear < best.releaseYear || (song.releaseYear === best.releaseYear && song.rank < best.rank)),
  );

  const comparison = $derived.by<Comparison | null>(() => {
    if (currentCount > 0 && boundary) {
      const [before, after] = boundary;
      return {
        mode: 'boundary',
        left: { song: before, tag: `单曲 #${before.rank}` },
        right: { song: after, tag: `单曲 #${after.rank}` },
      };
    }
    if (currentCount === 0 && newest && oldest && newest.id !== oldest.id) {
      return {
        mode: 'recency',
        left: { song: newest, tag: '最新' },
        right: { song: oldest, tag: '最老' },
      };
    }
    return null;
  });

  const header = $derived.by<Header>(() => {
    if (comparison?.mode === 'recency' && newest && oldest) {
      return {
        kicker: '歌单年代跨度',
        hero: String(Math.max(0, newest.releaseYear - oldest.releaseYear)),
        unit: '年',
        sub: [`${oldest.releaseYear} — ${newest.releaseYear}`],
      };
    }
    if (comparison?.mode === 'boundary') {
      const pct = dated.length ? Math.round((currentCount / dated.length) * 100) : 0;
      return {
        kicker: `${report.year} 年新歌占比`,
        hero: String(pct),
        unit: '%',
        sub: [`${currentCount} 首新歌`, `第 ${comparison.right.song.rank} 名起交界`],
      };
    }
    const allCurrent = dated.length > 0 && dated.every(isCurrent);
    return {
      kicker: '歌单年代',
      hero: String(dated.length),
      unit: '首',
      sub: dated.length ? [`全是${allCurrent ? '今年' : '往年'}的歌`] : null,
    };
  });

  const markedRanks = $derived(
    comparison?.mode === 'recency'
      ? new Set([comparison.left.song.rank, comparison.right.song.rank])
      : new Set(boundary ? [boundary[1].rank] : []),
  );

  const beforeColor = $derived(normalizeHex((comparison?.left.song ?? tracks[0])?.artwork.bgColor ?? '#3a3631'));
  const afterColor = $derived(normalizeHex((comparison?.right.song ?? tracks[0])?.artwork.bgColor ?? '#3a3631'));
  const focusedSide = $derived<'before' | 'after'>(seam >= 50 ? 'before' : 'after');
  const focusedColor = $derived(focusedSide === 'before' ? beforeColor : afterColor);
  const leftActive = $derived(focusedSide === 'before');

  $effect(() => {
    const color = focusedColor;
    untrack(() => onTintOverride?.(stagePalette(color)));
  });

  $effect(() => () => untrack(() => onTintOverride?.(null)));

  $effect(() => {
    const target = afterDropEl;
    const song = comparison?.right.song;
    if (!target || !song) return;
    const total = untrack(() => ribbonTotal || tracks.length);
    const clipPath = untrack(() => `inset(0 0 0 ${seam.toFixed(2)}%)`);
    let cancelDrop: (() => void) | null = null;
    let reveal: ReturnType<typeof setTimeout> | undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        cancelDrop = triggerRibbonCloneDrop(target, {
          artworkUrl: song.artwork.url,
          rank: song.rank,
          total,
          hex: song.artwork.bgColor,
          delay: AFTER_DROP_DELAY,
          clipPath,
        });
        reveal = setTimeout(() => (target.style.visibility = ''), AFTER_DROP_DELAY + AFTER_DROP_DURATION);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(reveal);
      cancelDrop?.();
      target.style.visibility = '';
    };
  });

  let pressX: number | null = null;

  const paneLabel = (pane: Pane) => `${pane.tag}，${pane.song.releaseYear} 年《${pane.song.name}》`;

  function percentAt(event: PointerEvent) {
    if (!windowEl) return seam;
    const bounds = windowEl.getBoundingClientRect();
    return Math.min(96, Math.max(4, ((event.clientX - bounds.left) / bounds.width) * 100));
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    windowEl?.setPointerCapture(event.pointerId);
    pressX = event.clientX;
  }

  function move(event: PointerEvent) {
    if (pressX === null || !windowEl?.hasPointerCapture(event.pointerId)) return;
    if (!dragging && Math.abs(event.clientX - pressX) < TAP_SLOP) return;
    dragging = true;
    seam = percentAt(event);
  }

  function up(event: PointerEvent) {
    event.stopPropagation();
    if (pressX !== null && !dragging) seam = percentAt(event) < seam ? LEFT_FOCUS : RIGHT_FOCUS;
    if (windowEl?.hasPointerCapture(event.pointerId)) windowEl.releasePointerCapture(event.pointerId);
    pressX = null;
    dragging = false;
  }

  function cancel() {
    pressX = null;
    dragging = false;
  }

  function key(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 8 : event.key === 'ArrowLeft' ? -8 : 0;
    if (event.key === 'Home') seam = LEFT_FOCUS;
    if (event.key === 'End') seam = RIGHT_FOCUS;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    seam = Math.min(96, Math.max(4, seam + step));
  }

  const stop = (event: Event) => event.stopPropagation();
</script>

{#snippet panes(left: RankedSong, right: RankedSong)}
  <img class="side" src={left.artwork.url} alt="" decoding="async" draggable="false" />
  <span class="reveal">
    <img class="side" src={right.artwork.url} alt="" decoding="async" draggable="false" />
  </span>
{/snippet}

<article
  class="slide"
  class:is-after={focusedSide === 'after'}
  style={`--glow-a: ${beforeColor}; --glow-b: ${afterColor}; --active-glow: ${focusedColor}; --surface-bg: color-mix(in oklch, ${focusedColor} 22%, #0e0d0c)`}
>
  <span class="halo" aria-hidden="true"></span>

  <header class="head">
    <p class="kicker">{header.kicker}</p>
    <p class="hero tabular">
      <span class="hero-number">{header.hero}</span>
      <span class="hero-unit">{header.unit}</span>
    </p>
    {#if header.sub}
      <p class="sub tabular">
        {#each header.sub as part, index (index)}
          <span>{part}</span>
        {/each}
      </p>
    {/if}
  </header>

  {#if comparison}
    {@const { left, right } = comparison}
    <div class="frame">
      <span class="ambient ambient-before" class:is-on={focusedSide === 'before'} aria-hidden="true"></span>
      <span class="ambient ambient-after" class:is-on={focusedSide === 'after'} aria-hidden="true"></span>
      <div
        bind:this={windowEl}
        class="window"
        class:is-dragging={dragging}
        role="slider"
        tabindex="0"
        aria-label={`${header.kicker}，左右拖动分界线对比两张封面`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(seam)}
        aria-valuetext={leftActive ? paneLabel(left) : paneLabel(right)}
        data-interactive
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={cancel}
        onkeydown={key}
        style={`--seam: ${seam.toFixed(2)}%`}
        use:heroCover={{
          key: left.song.artwork.url,
          artworkUrl: left.song.artwork.url,
          rank: left.song.rank,
          total: ribbonTotal || tracks.length,
          hex: left.song.artwork.bgColor,
        }}
      >
        <img class="side" src={left.song.artwork.url} alt="" decoding="async" draggable="false" />
        <span bind:this={afterDropEl} class="reveal-anchor">
          <span class="reveal">
            <img class="side" src={right.song.artwork.url} alt="" decoding="async" draggable="false" />
          </span>
        </span>
        <span class="sheen" aria-hidden="true"></span>
        <span class="seam-rail" aria-hidden="true">
          <span class="seam">
            <span class="handle" use:liquidGlass={{ variant: 'pill', radius: 999, blur: 6, tint: 24, strength: 16 }}>
              <svg viewBox="0 0 24 24" width="18" height="18">
                <path d="M9.5 7.5L5 12l4.5 4.5M14.5 7.5L19 12l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
          </span>
        </span>
      </div>
      <div class="mirror" class:is-dragging={dragging} style={`--seam: ${seam.toFixed(2)}%`} aria-hidden="true">
        <div class="mirror-inner">
          {@render panes(left.song, right.song)}
        </div>
      </div>
    </div>

    <div class="cards" role="group" aria-label="切换对比的两首歌" data-interactive onpointerdown={stop}>
      <button
        type="button"
        class="card"
        class:is-active={leftActive}
        aria-pressed={leftActive}
        aria-label={paneLabel(left)}
        data-interactive
        onclick={() => (seam = LEFT_FOCUS)}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 22, blur: 8 }}
      >
        <span class="card-tag tabular">{left.tag}</span>
        <span class="card-year tabular">{left.song.releaseYear}</span>
        <span class="card-title">{left.song.name}</span>
      </button>
      <button
        type="button"
        class="card"
        class:is-active={!leftActive}
        aria-pressed={!leftActive}
        aria-label={paneLabel(right)}
        data-interactive
        onclick={() => (seam = RIGHT_FOCUS)}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 22, blur: 8 }}
      >
        <span class="card-tag tabular">{right.tag}</span>
        <span class="card-year tabular">{right.song.releaseYear}</span>
        <span class="card-title">{right.song.name}</span>
      </button>
    </div>
  {:else if tracks[0]}
    <div class="frame">
      <div
        class="window is-static"
        use:heroCover={{
          key: tracks[0].artwork.url,
          artworkUrl: tracks[0].artwork.url,
          rank: tracks[0].rank,
          total: ribbonTotal || tracks.length,
          hex: tracks[0].artwork.bgColor,
        }}
      >
        <img class="side" src={tracks[0].artwork.url} alt={`${tracks[0].name} 封面`} decoding="async" />
        <span class="sheen" aria-hidden="true"></span>
      </div>
    </div>
  {/if}

  <div class="ledger" aria-hidden="true">
    {#each tracks as song (song.id)}
      <span
        class="notch"
        class:is-current={isCurrent(song)}
        class:is-boundary={markedRanks.has(song.rank)}
        style={`background: ${normalizeHex(song.artwork.bgColor)}`}
      ></span>
    {/each}
  </div>
</article>

<style>
  .slide {
    --ink: #f4efe6;
    --ink-soft: rgba(244, 239, 230, 0.68);
    --ink-faint: rgba(244, 239, 230, 0.4);
    --glass-ease: cubic-bezier(0.22, 1, 0.36, 1);
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding: 20px 16px 18px;
    border: 1px solid color-mix(in srgb, var(--active-glow) 34%, rgba(244, 239, 230, 0.06));
    border-radius: 22px;
    overflow: hidden;
    background-color: var(--surface-bg);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
    color: var(--ink);
    transition:
      background-color 650ms var(--ease-color),
      border-color 650ms var(--ease-color);
  }

  .halo {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background:
      radial-gradient(70% 46% at 22% 46%, color-mix(in srgb, var(--glow-a) 52%, transparent), transparent 72%),
      radial-gradient(70% 46% at 78% 54%, color-mix(in srgb, var(--glow-b) 52%, transparent), transparent 72%),
      linear-gradient(to bottom, transparent 60%, color-mix(in oklch, var(--active-glow) 14%, #0e0d0c) 100%);
    opacity: 0.85;
  }

  .head {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    text-align: center;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.16em;
    color: var(--ink-soft);
  }

  .hero {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin: 0;
    line-height: 1;
  }

  .hero-number {
    font-family: var(--font-display);
    font-size: clamp(76px, 24vw, 104px);
    letter-spacing: -0.04em;
    color: var(--ink);
  }

  .hero-unit {
    font-family: var(--font-display);
    font-size: 28px;
    color: var(--ink-soft);
  }

  .sub {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 12px;
    margin: 2px 0 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.06em;
    color: var(--ink-faint);
  }

  .frame {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: min(300px, 100%);
  }

  .ambient {
    position: absolute;
    top: -14%;
    left: -16%;
    z-index: -1;
    width: 132%;
    aspect-ratio: 1;
    border-radius: 50%;
    pointer-events: none;
    opacity: 0;
    filter: blur(26px);
    transition:
      opacity 650ms var(--ease-color),
      background 650ms var(--ease-color);
  }

  .ambient-before {
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow-a) 70%, transparent), transparent 78%);
    transform: translate3d(-6%, 0, 0);
  }

  .ambient-after {
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow-b) 70%, transparent), transparent 78%);
    transform: translate3d(6%, 0, 0);
  }

  .ambient.is-on {
    opacity: 0.9;
  }

  .window {
    position: relative;
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 6px;
    cursor: ew-resize;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    background: #100f0e;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.2),
      0 32px 72px -24px rgba(0, 0, 0, 0.85);
  }

  .window.is-static {
    cursor: default;
  }

  .window:focus-visible {
    outline: 1px solid var(--ink-soft);
    outline-offset: 4px;
  }

  .side {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    -webkit-user-drag: none;
  }

  .reveal-anchor {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .reveal {
    position: absolute;
    inset: 0;
    overflow: hidden;
    transform: translate3d(var(--seam), 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .reveal .side {
    transform: translate3d(calc(-1 * var(--seam)), 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .sheen {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      linear-gradient(128deg, rgba(255, 255, 255, 0.2) 0%, rgba(255, 255, 255, 0.06) 26%, rgba(255, 255, 255, 0) 44%),
      linear-gradient(to top, rgba(0, 0, 0, 0.18), rgba(0, 0, 0, 0) 30%);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }

  .seam-rail {
    position: absolute;
    inset: 0;
    pointer-events: none;
    transform: translate3d(var(--seam), 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .seam {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -1px;
    width: 2px;
    background: rgba(255, 255, 255, 0.94);
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.55),
      0 0 12px rgba(255, 255, 255, 0.35);
  }

  .handle {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    --glass-paper: #121110;
    --glass-ink: #ffffff;
    width: 34px;
    height: 48px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.62);
    background: transparent;
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.4),
      0 8px 20px rgba(0, 0, 0, 0.45);
    color: #fff;
    transform: translate3d(-50%, -50%, 0);
    transition: transform 160ms var(--ease-tactile);
  }

  .window.is-dragging .handle {
    transform: translate3d(-50%, -50%, 0) scale(1.1);
  }

  .window.is-dragging .reveal,
  .window.is-dragging .reveal .side,
  .window.is-dragging .seam-rail,
  .mirror.is-dragging .reveal,
  .mirror.is-dragging .reveal .side {
    transition: none;
  }

  .mirror {
    position: relative;
    width: 100%;
    height: 54px;
    margin-top: 6px;
    overflow: hidden;
    pointer-events: none;
    opacity: 0.4;
    -webkit-mask-image: linear-gradient(to bottom, #000, transparent);
    mask-image: linear-gradient(to bottom, #000, transparent);
  }

  .mirror-inner {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    transform: scaleY(-1);
    border-radius: 6px;
  }

  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 10px;
    width: min(300px, 100%);
    margin-top: -36px;
  }

  .card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    --glass-paper: #12100e;
    --glass-ink: var(--ink);
    padding: 10px 12px 11px;
    border: 1px solid rgba(244, 239, 230, 0.16);
    border-radius: 16px;
    background: transparent;
    box-shadow: 0 10px 24px -16px rgba(0, 0, 0, 0.6);
    color: var(--ink);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      border-color 240ms ease,
      background-color 240ms ease,
      box-shadow 650ms var(--ease-color),
      transform 240ms var(--ease-tactile);
  }

  .card:active {
    transform: scale(0.98);
  }

  .card.is-active {
    --glass-paper: color-mix(in srgb, var(--active-glow) 26%, #2a2622);
    border-color: rgba(244, 239, 230, 0.9);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--active-glow) 55%, transparent),
      0 12px 28px -12px var(--active-glow);
  }

  .card:focus-visible {
    outline: 1px solid var(--ink);
    outline-offset: 2px;
  }

  .card-tag {
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--ink-soft);
  }

  .card-year {
    font-family: var(--font-display);
    font-size: 30px;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }

  .card-title {
    max-width: 100%;
    font-size: 12px;
    line-height: 1.4;
    color: var(--ink-soft);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .ledger {
    align-self: stretch;
    display: flex;
    align-items: flex-end;
    gap: 1px;
    height: 12px;
  }

  .notch {
    flex: 1;
    min-width: 0;
    height: 6px;
  }

  .notch.is-current {
    height: 10px;
  }

  .notch.is-boundary {
    box-shadow: -2px 0 0 var(--ink);
  }

  @media (prefers-reduced-motion: reduce) {
    .slide,
    .ambient,
    .reveal,
    .reveal .side,
    .seam-rail,
    .handle,
    .card {
      transition: none;
    }
  }
</style>
