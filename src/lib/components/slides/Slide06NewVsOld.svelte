<script lang="ts">
  import type { RankedSong, ReplayReport } from '../../types';
  import { normalizeHex } from '../../color';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { cueFor, trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
  }

  interface Pane {
    song: RankedSong;
    role: string | null;
    meta: string;
  }

  interface Comparison {
    mode: 'boundary' | 'recency';
    kicker: string;
    left: Pane;
    right: Pane;
  }

  let { report }: Props = $props();

  const LEFT_FOCUS = 84;
  const RIGHT_FOCUS = 16;
  const TAP_SLOP = 4;

  let windowEl = $state<HTMLElement>();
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
        kicker: `${report.year} 年新歌与往年旧歌`,
        left: { song: before, role: null, meta: `单曲 #${before.rank} · ${before.releaseYear} 年` },
        right: { song: after, role: null, meta: `单曲 #${after.rank} · ${after.releaseYear} 年` },
      };
    }
    if (currentCount === 0 && newest && oldest && newest.id !== oldest.id) {
      return {
        mode: 'recency',
        kicker: '歌单里最新与最老的一首',
        left: { song: newest, role: '最新', meta: `单曲 #${newest.rank} · ${newest.releaseYear} 年` },
        right: { song: oldest, role: '最老', meta: `单曲 #${oldest.rank} · ${oldest.releaseYear} 年` },
      };
    }
    return null;
  });

  const cue = $derived(cueFor(report, 'new-vs-old'));

  const copy = $derived.by(() => {
    if (comparison?.mode === 'recency') {
      const { song: latest } = comparison.left;
      const { song: earliest } = comparison.right;
      const line =
        cue && !cue.line.includes('没来')
          ? cue.line
          : `你今年听的最新一首歌发行于 ${latest.releaseYear} 年，离最老那首隔了 ${latest.releaseYear - earliest.releaseYear} 年。`;
      return {
        line,
        proof: `最新：#${latest.rank}《${latest.name}》 · 最老：#${earliest.rank}《${earliest.name}》`,
      };
    }
    if (cue) return { line: cue.line, proof: cue.proof };
    if (!boundary) {
      const allCurrent = dated.length > 0 && dated.every(isCurrent);
      return { line: `${dated.length} 首，全是${allCurrent ? '今年' : '往年'}的歌。`, proof: null };
    }
    const [before, after] = boundary;
    const gap = Math.abs(after.releaseYear - before.releaseYear);
    const line =
      after.rank > 10
        ? `翻到第 ${after.rank} 名，才见到${isCurrent(after) ? '今年' : '往年'}的歌。`
        : `只差一名，差了 ${gap} 年。`;
    return { line, proof: `${before.releaseYear} ${before.name} · ${after.releaseYear} ${after.name}` };
  });

  const markedRanks = $derived(
    comparison?.mode === 'recency'
      ? new Set([comparison.left.song.rank, comparison.right.song.rank])
      : new Set(boundary ? [boundary[1].rank] : []),
  );

  let pressX: number | null = null;

  const paneLabel = (pane: Pane) => `${pane.role ? `${pane.role} · ` : ''}${pane.meta}《${pane.song.name}》`;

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
</script>

<article class="slide">
  {#if comparison}
    {@const { left, right } = comparison}
    <p class="kicker">{comparison.kicker}</p>
    <div
      bind:this={windowEl}
      class="window"
      class:is-dragging={dragging}
      role="slider"
      tabindex="0"
      aria-label={`${comparison.kicker}，左右拖动分界线对比两张封面`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(seam)}
      aria-valuetext={seam >= 50 ? paneLabel(left) : paneLabel(right)}
      data-interactive
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={cancel}
      onkeydown={key}
      style={`--seam: ${seam}%`}
      use:dropFromRibbon={{ rank: left.song.rank, total: ribbonTotal, hex: left.song.artwork.bgColor }}
    >
      <img class="side" src={left.song.artwork.url} alt="" decoding="async" draggable="false" />
      <img class="side side-after" src={right.song.artwork.url} alt="" decoding="async" draggable="false" />
      <span class="seam" aria-hidden="true"></span>
      <span class="tag tag-before" class:is-dim={seam < 30}>
        {#if left.role}
          <span class="tag-role">{left.role}</span>
        {/if}
        <span class="tag-meta tabular">{left.meta}</span>
        <span class="tag-name">《{left.song.name}》</span>
      </span>
      <span class="tag tag-after" class:is-dim={seam > 70}>
        {#if right.role}
          <span class="tag-role">{right.role}</span>
        {/if}
        <span class="tag-meta tabular">{right.meta}</span>
        <span class="tag-name">《{right.song.name}》</span>
      </span>
    </div>
  {:else if tracks[0]}
    <div class="window is-static">
      <img class="side" src={tracks[0].artwork.url} alt={`${tracks[0].name} 封面`} decoding="async" />
    </div>
  {/if}

  <section class="copy">
    <h1 class="line">{copy.line}</h1>
    {#if copy.proof}
      <p class="proof tabular">{copy.proof}</p>
    {/if}
  </section>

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
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
  }

  .kicker {
    align-self: stretch;
    margin: 0 0 -6px;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.14em;
    color: var(--text-secondary);
  }

  .window {
    position: relative;
    width: min(340px, 100%);
    aspect-ratio: 1;
    overflow: hidden;
    cursor: ew-resize;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    background: var(--bg-elevated);
    box-shadow: 0 30px 60px -30px rgba(0, 0, 0, 0.6);
  }

  .window.is-static {
    cursor: default;
  }

  .window:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .side {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    -webkit-user-drag: none;
  }

  .side-after {
    clip-path: inset(0 0 0 var(--seam));
    transition: clip-path 360ms var(--ease-tactile);
  }

  .seam {
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--seam);
    width: 1px;
    background: rgba(255, 255, 255, 0.9);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18);
    transition: left 360ms var(--ease-tactile);
  }

  .seam::after {
    content: '';
    position: absolute;
    top: 50%;
    left: -7px;
    width: 15px;
    height: 36px;
    margin-top: -18px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.94);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    transition: transform 160ms var(--ease-tactile);
  }

  .window.is-dragging .seam::after {
    transform: scale(1.12);
  }

  .window.is-dragging .side-after,
  .window.is-dragging .seam {
    transition: none;
  }

  .tag {
    position: absolute;
    top: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-width: 50%;
    padding: 12px 12px 28px;
    color: #fff;
    transition: opacity 200ms ease;
  }

  .tag-before {
    left: 0;
    background: linear-gradient(to bottom, rgba(0, 0, 0, 0.68), transparent);
  }

  .tag-after {
    right: 0;
    align-items: flex-end;
    text-align: right;
    background: linear-gradient(to bottom, rgba(0, 0, 0, 0.68), transparent);
  }

  .tag.is-dim {
    opacity: 0;
  }

  .tag-role {
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.12em;
  }

  .tag-meta {
    font-size: 11px;
    white-space: nowrap;
    color: rgba(255, 255, 255, 0.82);
  }

  .tag-name {
    max-width: 100%;
    font-size: 14px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .copy {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 28px;
    line-height: 1.2;
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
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
    box-shadow: -2px 0 0 var(--text-primary);
  }

  @media (prefers-reduced-motion: reduce) {
    .side-after,
    .seam,
    .seam::after,
    .tag {
      transition: none;
    }
  }
</style>
