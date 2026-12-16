<script lang="ts">
  import type { RankedSong, ReplayReport } from '../../types';
  import { normalizeHex } from '../../color';
  import { cueFor, trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const LEFT_FOCUS = 84;
  const RIGHT_FOCUS = 16;

  let windowEl = $state<HTMLElement>();
  let seam = $state(50);
  let dragging = $state(false);

  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const isCurrent = (song: RankedSong) => song.releaseYear === report.year;
  const dated = $derived(tracks.filter((song) => song.releaseYear > 0 && song.releaseYear <= report.year));

  const boundary = $derived.by<[RankedSong, RankedSong] | null>(() => {
    const pair = report.portrait.split.boundary;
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

  const cue = $derived(cueFor(report, 'new-vs-old'));
  const fallback = $derived.by(() => {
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
  const line = $derived(cue?.line ?? fallback.line);
  const proof = $derived(cue ? cue.proof : fallback.proof);
  const boundaryRank = $derived(boundary?.[1].rank ?? null);

  let pressX: number | null = null;

  function percentAt(event: PointerEvent) {
    if (!windowEl) return seam;
    const bounds = windowEl.getBoundingClientRect();
    return Math.min(96, Math.max(4, ((event.clientX - bounds.left) / bounds.width) * 100));
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    windowEl?.setPointerCapture(event.pointerId);
    pressX = event.clientX;
  }

  function move(event: PointerEvent) {
    if (pressX === null || !windowEl?.hasPointerCapture(event.pointerId)) return;
    if (!dragging && Math.abs(event.clientX - pressX) < 4) return;
    dragging = true;
    seam = percentAt(event);
  }

  function up(event: PointerEvent) {
    if (pressX !== null && !dragging) seam = percentAt(event) < seam ? LEFT_FOCUS : RIGHT_FOCUS;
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
  {#if boundary}
    {@const [before, after] = boundary}
    <div
      bind:this={windowEl}
      class="window"
      class:is-dragging={dragging}
      role="slider"
      tabindex="0"
      aria-label="交界两首歌的分界线"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(seam)}
      aria-valuetext={seam >= 50 ? `第 ${before.rank} 名 ${before.name}，${before.releaseYear}` : `第 ${after.rank} 名 ${after.name}，${after.releaseYear}`}
      data-interactive
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={cancel}
      onkeydown={key}
      style={`--seam: ${seam}%`}
    >
      <img class="side side-before" src={before.artwork.url} alt="" decoding="async" />
      <img class="side side-after" src={after.artwork.url} alt="" decoding="async" />
      <span class="seam" aria-hidden="true"></span>
      <span class="tag tag-before" class:is-dim={seam < 30}>
        <span class="tag-meta tabular">#{before.rank} · {before.releaseYear}</span>
        <span class="tag-name">{before.name}</span>
      </span>
      <span class="tag tag-after" class:is-dim={seam > 70}>
        <span class="tag-meta tabular">#{after.rank} · {after.releaseYear}</span>
        <span class="tag-name">{after.name}</span>
      </span>
    </div>
  {:else if tracks[0]}
    <div class="window">
      <img class="side" src={tracks[0].artwork.url} alt={`${tracks[0].name} 封面`} decoding="async" />
    </div>
  {/if}

  <section class="copy">
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>

  <div class="ledger" aria-hidden="true">
    {#each tracks as song (song.id)}
      <span
        class="notch"
        class:is-current={isCurrent(song)}
        class:is-boundary={song.rank === boundaryRank}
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
    gap: 22px;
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
    background: var(--bg-elevated);
    box-shadow: 0 30px 60px -30px rgba(0, 0, 0, 0.6);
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
    left: -5px;
    width: 11px;
    height: 28px;
    margin-top: -14px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.92);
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
    max-width: 48%;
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

  .tag-meta {
    font-size: 11px;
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
    .tag {
      transition: none;
    }
  }
</style>
