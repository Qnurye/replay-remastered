<script lang="ts">
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { observeReducedMotion } from '../../motion/transition';
  import { clock, cueFor } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const GROW_MS = 420;
  const SETTLE_MS = 260;

  type Phase = 'idle' | 'grow' | 'pack' | 'done';

  let strip = $state<HTMLElement>();
  let activeIndex = $state(0);
  let touched = $state(false);
  let reducedMotion = $state(false);
  let phase = $state<Phase>('idle');
  let packed = $state(0);
  let runId = $state(0);
  let frame = 0;

  const songs = $derived((report.portrait.tracks.length ? report.portrait.tracks : report.topSongs).slice(0, 10));
  const totalMs = $derived(songs.reduce((sum, song) => sum + song.durationInMillis, 0));
  const totalSeconds = $derived(report.portrait.mix.totalSeconds ?? totalMs / 1000);
  const active = $derived(songs[Math.min(activeIndex, songs.length - 1)]);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const seconds = (song: RankedSong) => clock(song.durationInMillis / 1000);

  const extremes = $derived.by(() => {
    const timed = songs.filter((song) => Number.isFinite(song.durationInMillis) && song.durationInMillis > 0);
    if (timed.length < 2) return null;
    const { mix } = report.portrait;
    const byRank = (rank: number | null) => (rank === null ? undefined : timed.find((song) => song.rank === rank));
    const longest = byRank(mix.longest) ?? timed.reduce((a, b) => (b.durationInMillis > a.durationInMillis ? b : a));
    const shortest = byRank(mix.shortest) ?? timed.reduce((a, b) => (b.durationInMillis < a.durationInMillis ? b : a));
    if (longest.id === shortest.id) return null;
    const fits = mix.shortestFitsInLongest || Math.floor(longest.durationInMillis / Math.max(1, shortest.durationInMillis));
    return { longest, shortest, fits };
  });

  const packing = $derived(extremes && extremes.fits >= 2 ? extremes : null);
  const longestIndex = $derived(extremes ? songs.findIndex((song) => song.id === extremes.longest.id) : -1);
  const shortestIndex = $derived(extremes ? songs.findIndex((song) => song.id === extremes.shortest.id) : -1);
  const blockShare = $derived(packing ? packing.shortest.durationInMillis / packing.longest.durationInMillis : 0);
  const spareSeconds = $derived(
    packing ? Math.max(0, Math.round((packing.longest.durationInMillis - packing.fits * packing.shortest.durationInMillis) / 1000)) : 0,
  );
  const stepMs = $derived(packing ? Math.max(28, Math.min(85, Math.round(1300 / packing.fits))) : 0);

  const cue = $derived(cueFor(report, 'top-songs'));
  const fallbackLine = $derived.by(() => {
    if (songs.length < 2) return '年度单曲只有一首，循环的也是它。';
    if (packing) return `放完一遍《${packing.longest.name}》的时间，够循环听 ${packing.fits} 遍《${packing.shortest.name}》。`;
    const longest = extremes?.longest ?? songs[0];
    if (longest.durationInMillis < 300000) return `年度前 ${songs.length} 首单曲，没有一首超过五分钟。`;
    if (totalSeconds < 3600 && totalSeconds > 2400) {
      const left = 3600 - Math.round(totalSeconds);
      return `连着放完，离一小时还差 ${Math.floor(left / 60)} 分 ${left % 60} 秒。`;
    }
    return `最长的是年度单曲第 ${longest.rank} 名，${seconds(longest)}。`;
  });
  const line = $derived(cue && !/装得下/.test(cue.line) ? cue.line : fallbackLine);

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  $effect(() => {
    if (!touched || !active) return;
    onTintOverride?.(buildSlidePalette(active.artwork));
  });

  $effect(() => () => {
    cancelAnimationFrame(frame);
    onTintOverride?.(null);
  });

  $effect(() => {
    const plan = packing;
    const token = runId;
    if (!plan) return;
    cancelAnimationFrame(frame);
    if (reducedMotion) {
      phase = 'done';
      packed = plan.fits;
      return;
    }
    const step = stepMs;
    const started = performance.now();
    phase = 'grow';
    packed = 0;
    const loop = (now: number) => {
      if (token !== runId) return;
      const elapsed = now - started;
      if (elapsed < GROW_MS) {
        phase = 'grow';
      } else {
        const count = Math.min(plan.fits, Math.floor((elapsed - GROW_MS) / step) + 1);
        packed = count;
        phase = count >= plan.fits && elapsed > GROW_MS + plan.fits * step + SETTLE_MS ? 'done' : 'pack';
        if (phase === 'done') return;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });

  function focus(index: number) {
    if (index < 0) return;
    touched = true;
    activeIndex = index;
  }

  function replay() {
    runId += 1;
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
      {#key active.id}
        <img
          class="cover"
          src={active.artwork.url}
          alt={`${active.name} 封面`}
          width="112"
          height="112"
          decoding="async"
          use:dropFromRibbon={{ rank: active.rank, total: ribbonTotal, hex: active.artwork.bgColor, disabled: touched }}
        />
      {/key}
    {/if}
    <div class="total">
      <p class="micro">年度前 {songs.length} 单曲连播总时长</p>
      <p class="duration tabular">{clock(totalSeconds)}</p>
      {#if active}
        <p class="now">
          <span class="tabular">#{String(active.rank).padStart(2, '0')}</span>
          <span class="now-name">{active.name}</span>
          <span class="tabular">{seconds(active)}</span>
        </p>
      {/if}
    </div>
  </div>

  <h1 class="line">{line}</h1>

  {#if packing}
    {@const long = normalizeHex(packing.longest.artwork.bgColor)}
    {@const short = normalizeHex(packing.shortest.artwork.bgColor)}
    <section class="pack" data-interactive aria-label="时长对比">
      <div class="pills">
        <button type="button" class="pill" class:is-lit={phase === 'grow'} onclick={() => focus(longestIndex)}>
          <img src={packing.longest.artwork.url} alt="" width="22" height="22" decoding="async" />
          <span class="pill-text">
            <span class="pill-tag">最长</span>
            单曲 #{packing.longest.rank} 《{packing.longest.name}》
          </span>
          <span class="pill-time tabular">{seconds(packing.longest)}</span>
        </button>
        <button type="button" class="pill" class:is-lit={phase === 'pack'} onclick={() => focus(shortestIndex)}>
          <img src={packing.shortest.artwork.url} alt="" width="22" height="22" decoding="async" />
          <span class="pill-text">
            <span class="pill-tag">最短</span>
            单曲 #{packing.shortest.rank} 《{packing.shortest.name}》
          </span>
          <span class="pill-time tabular">{seconds(packing.shortest)}</span>
        </button>
      </div>

      {#key runId}
        <div class="bar" class:is-still={reducedMotion} style={`--long: ${long}; --short: ${short}; --grow: ${GROW_MS}ms`}>
          <img class="bar-thumb" src={packing.longest.artwork.url} alt="" width="34" height="34" decoding="async" />
          <div class="trough" aria-hidden="true">
            {#each { length: packing.fits } as _, index (index)}
              <span
                class="block"
                style={`left: ${(index * blockShare * 100).toFixed(3)}%; width: ${(blockShare * 100).toFixed(3)}%; animation-delay: ${GROW_MS + index * stepMs}ms`}
              ></span>
            {/each}
          </div>
        </div>
      {/key}

      <div class="pack-foot">
        <span class="counter tabular" aria-live="polite">
          {phase === 'done' ? packing.fits : packed} / {packing.fits} 遍
        </span>
        {#if spareSeconds > 0}
          <span class="spare tabular">还剩 {spareSeconds} 秒</span>
        {/if}
        <button type="button" class="replay" onclick={replay}>
          <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
            <path d="M2.2 6a3.8 3.8 0 1 0 1.1-2.7M2.2 1.6v2h2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          重播
        </button>
      </div>
    </section>
  {:else}
    <div
      bind:this={strip}
      class="strip"
      role="slider"
      tabindex="0"
      aria-label="年度前十单曲时长"
      aria-valuemin={1}
      aria-valuemax={songs.length}
      aria-valuenow={activeIndex + 1}
      aria-valuetext={active ? `年度单曲第 ${active.rank} 名，${active.name}，${seconds(active)}` : ''}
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
  {/if}

  <ol class="tracks">
    {#each songs as song, index (song.id)}
      <li
        class:is-active={index === activeIndex}
        class:is-glow-long={index === longestIndex && phase === 'grow'}
        class:is-glow-short={index === shortestIndex && phase === 'pack'}
      >
        <button type="button" class="row" aria-current={index === activeIndex ? 'true' : undefined} onclick={() => focus(index)}>
          <span class="rank tabular">{String(song.rank).padStart(2, '0')}</span>
          <span class="name">{song.name}</span>
          <span class="artist">{song.artistName}</span>
          <span class="tag-slot">
            {#if extremes && index === longestIndex}
              <span class="tag">最长</span>
            {:else if extremes && index === shortestIndex}
              <span class="tag">最短</span>
            {/if}
          </span>
          <span class="length tabular">{seconds(song)}</span>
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
    gap: 14px;
  }

  .hero {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr);
    gap: 16px;
    align-items: end;
  }

  .cover {
    display: block;
    width: 112px;
    height: 112px;
    object-fit: cover;
    box-shadow: 0 18px 36px -18px rgba(0, 0, 0, 0.6);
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
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .duration {
    margin: 0;
    font-size: 44px;
    line-height: 1;
    letter-spacing: -0.03em;
    color: var(--text-primary);
  }

  .now {
    display: flex;
    gap: 8px;
    margin: 6px 0 0;
    min-width: 0;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .now-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 23px;
    line-height: 1.3;
  }

  .pack {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--bg-elevated) 70%, transparent);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .pills {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .pill {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
    font-size: 12px;
    color: var(--text-secondary);
    cursor: pointer;
    transition: color 200ms ease;
  }

  .pill.is-lit {
    color: var(--text-primary);
  }

  .pill img {
    display: block;
    width: 22px;
    height: 22px;
    object-fit: cover;
    border-radius: 2px;
  }

  .pill-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pill-tag,
  .tag {
    display: inline-block;
    margin-right: 4px;
    padding: 0 5px;
    border-radius: 3px;
    font-family: var(--font-ui);
    font-size: 10px;
    line-height: 16px;
    letter-spacing: 0.08em;
    color: var(--bg);
    background: var(--text-primary);
  }

  .pill-time {
    font-size: 11px;
    color: var(--text-muted);
  }

  .pill:focus-visible,
  .replay:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .bar {
    position: relative;
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr);
    align-items: center;
    height: 34px;
  }

  .bar-thumb {
    position: relative;
    z-index: 1;
    display: block;
    width: 34px;
    height: 34px;
    object-fit: cover;
    border-radius: 3px 0 0 3px;
    box-shadow: 4px 0 10px -4px rgba(0, 0, 0, 0.5);
  }

  .trough {
    position: relative;
    height: 26px;
    border-radius: 0 3px 3px 0;
    background: color-mix(in srgb, var(--long) 72%, #000);
    box-shadow:
      inset 0 2px 5px rgba(0, 0, 0, 0.55),
      inset 0 -1px 0 rgba(255, 255, 255, 0.08);
    transform-origin: left center;
    animation: grow var(--grow) cubic-bezier(0.2, 0.9, 0.25, 1) both;
  }

  .block {
    position: absolute;
    top: 3px;
    bottom: 3px;
    border-radius: 2px;
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.32), transparent 45%),
      var(--short);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.16),
      inset -1px 0 0 rgba(0, 0, 0, 0.35);
    animation: drop 360ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
  }

  .bar.is-still .trough,
  .bar.is-still .block {
    animation: none;
  }

  @keyframes grow {
    from {
      transform: scaleX(0);
    }
    to {
      transform: scaleX(1);
    }
  }

  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-14px) scale(0.75);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .pack-foot {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11px;
    color: var(--text-muted);
  }

  .counter {
    color: var(--text-primary);
  }

  .replay {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    padding: 3px 9px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: none;
    font-size: 11px;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .replay:hover {
    color: var(--text-primary);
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
    transition: background-color 240ms ease;
  }

  .tracks li.is-glow-long,
  .tracks li.is-glow-short {
    animation: pulse 700ms ease-in-out infinite alternate;
  }

  @keyframes pulse {
    from {
      background-color: transparent;
    }
    to {
      background-color: color-mix(in srgb, var(--text-primary) 12%, transparent);
    }
  }

  .row {
    display: grid;
    grid-template-columns: 22px minmax(0, 1.3fr) minmax(0, 1fr) auto auto;
    gap: 8px;
    align-items: baseline;
    width: 100%;
    padding: 7px 0;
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

  .tag-slot {
    display: flex;
  }

  .tag {
    margin-right: 0;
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
    .segment,
    .tracks li {
      transition: none;
    }

    .trough,
    .block,
    .tracks li.is-glow-long,
    .tracks li.is-glow-short {
      animation: none;
    }
  }
</style>
