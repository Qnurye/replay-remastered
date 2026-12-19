<script lang="ts">
  import { untrack } from 'svelte';
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover, triggerRibbonCloneDrop } from '../../motion/ribbon-drop';
  import {
    acquireProMotionBoost,
    attachScrollController,
    type ScrollControllerHandle,
    type ScrollControllerSample,
  } from '../../motion/promotion';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensHandle from '../../ui/LiquidLensHandle.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { i18n } from '../../i18n/store.svelte';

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

  interface SeamGesture {
    origin: number;
    travel: number;
  }

  interface FallbackPress {
    pointerId: number;
    lastX: number;
    samples: Array<{ t: number; x: number }>;
  }

  let { report, onTintOverride }: Props = $props();

  const LEFT_FOCUS = 88;
  const RIGHT_FOCUS = 12;
  const TAP_SLOP = 4;
  const SEAM_MIN = 4;
  const SEAM_MAX = 96;
  const SNAP_MS = 520;
  const VELOCITY_WINDOW_MS = 90;
  const AFTER_DROP_DELAY = 260;
  const AFTER_DROP_DURATION = 980;
  const SPAN_BIN_COUNT = 24;

  let windowEl = $state<HTMLElement>();
  let afterDropEl = $state<HTMLElement>();
  let seam = $state(50);
  let dragging = $state(false);
  let seamVelocity = $state(0);
  let controller: ScrollControllerHandle | null = null;
  let gesture: SeamGesture | null = null;
  let fallback: FallbackPress | null = null;
  let releaseBoost: (() => void) | null = null;
  let boostTimer: ReturnType<typeof setTimeout> | undefined;

  const split = $derived(report.portrait.split);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const effectiveYear = (song: RankedSong) => report.portrait.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  const isCurrent = (song: RankedSong) => song.releaseYear === report.year;
  const released = $derived(tracks.filter((song) => song.releaseYear > 1900 && song.releaseYear <= report.year));
  const dated = $derived(
    tracks.filter((song) => {
      const year = effectiveYear(song);
      return year > 0 && year <= report.year;
    }),
  );
  const currentCount = $derived(split.current.length || released.filter(isCurrent).length);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const boundary = $derived.by<[RankedSong, RankedSong] | null>(() => {
    const pair = split.boundary;
    if (pair) {
      const left = trackAt(report, pair[0]);
      const right = trackAt(report, pair[1]);
      if (left && right) return [left, right];
    }
    for (let index = 1; index < released.length; index += 1) {
      if (isCurrent(released[index]) !== isCurrent(released[index - 1])) return [released[index - 1], released[index]];
    }
    return null;
  });

  const pick = (better: (song: RankedSong, best: RankedSong) => boolean) =>
    dated.reduce<RankedSong | null>((best, song) => (!best || better(song, best) ? song : best), null);

  const newest = $derived(
    trackAt(report, split.newestRank) ??
      pick((song, best) => {
        const songYear = effectiveYear(song);
        const bestYear = effectiveYear(best);
        return songYear > bestYear || (songYear === bestYear && song.rank < best.rank);
      }),
  );
  const oldest = $derived(
    trackAt(report, split.oldestRank) ??
      pick((song, best) => {
        const songYear = effectiveYear(song);
        const bestYear = effectiveYear(best);
        return songYear < bestYear || (songYear === bestYear && song.rank < best.rank);
      }),
  );
  const newestYear = $derived(newest ? effectiveYear(newest) : null);
  const oldestYear = $derived(oldest ? effectiveYear(oldest) : null);
  const span = $derived(
    split.yearSpan !== null
      ? Math.max(0, split.yearSpan)
      : newestYear !== null && oldestYear !== null
        ? Math.max(0, newestYear - oldestYear)
        : 0,
  );

  const comparison = $derived.by<Comparison | null>(() => {
    if (currentCount > 0 && boundary) {
      const [before, after] = boundary;
      return {
        mode: 'boundary',
        left: { song: before, tag: i18n.t('slide06.trackRank', { rank: before.rank }) },
        right: { song: after, tag: i18n.t('slide06.trackRank', { rank: after.rank }) },
      };
    }
    if (currentCount === 0 && newest && oldest && newest.id !== oldest.id) {
      return {
        mode: 'recency',
        left: { song: newest, tag: i18n.t('slide06.newest', { rank: newest.rank }) },
        right: { song: oldest, tag: i18n.t('slide06.oldest', { rank: oldest.rank }) },
      };
    }
    return null;
  });

  const header = $derived.by<Header>(() => {
    if (comparison?.mode === 'boundary' || currentCount > 0) {
      return {
        kicker: i18n.t('slide06.kickerCurrent', { year: report.year }),
        hero: String(released.length ? Math.round((currentCount / released.length) * 100) : 0),
        unit: i18n.t('slide06.unitPercent'),
        sub: [
          i18n.t('slide06.newCount', { count: currentCount }),
          ...(comparison?.mode === 'boundary' ? [i18n.t('slide06.boundaryAt', { rank: comparison.right.song.rank })] : []),
          ...(oldestYear !== null && newestYear !== null && span > 1
            ? [i18n.t('slide06.spanRange', { from: oldestYear, to: newestYear })]
            : []),
        ],
      };
    }
    return {
      kicker: i18n.t('slide06.kickerSpan'),
      hero: String(span),
      unit: i18n.t('slide06.unitYears'),
      sub: oldestYear !== null && newestYear !== null ? [i18n.t('slide06.spanRange', { from: oldestYear, to: newestYear })] : null,
    };
  });

  const boundaryDividerPercent = $derived.by(() => {
    if (comparison?.mode !== 'boundary' || !tracks.length) return null;
    const rightIndex = tracks.findIndex((song) => song.rank === comparison.right.song.rank);
    if (rightIndex <= 0) return null;
    return (rightIndex / tracks.length) * 100;
  });

  const spanBins = $derived.by(() => {
    if (oldestYear === null || newestYear === null || span <= 0 || !dated.length) return [];
    const counts = Array.from({ length: SPAN_BIN_COUNT }, () => 0);
    for (const song of dated) {
      const ratio = (effectiveYear(song) - oldestYear) / span;
      const index = Math.min(SPAN_BIN_COUNT - 1, Math.max(0, Math.floor(ratio * SPAN_BIN_COUNT)));
      counts[index] += 1;
    }
    const max = Math.max(1, ...counts);
    return counts.map((count, index) => ({
      index,
      count,
      height: count ? Math.max(26, Math.round(Math.sqrt(count / max) * 100)) : 0,
    }));
  });

  const spanMidYear = $derived(
    oldestYear !== null && newestYear !== null && span >= 10 ? Math.round((oldestYear + newestYear) / 2) : null,
  );

  const beforeSong = $derived(comparison?.left.song ?? tracks[0]);
  const afterSong = $derived(comparison?.right.song ?? tracks[0]);
  const beforeColor = $derived(normalizeHex(beforeSong?.artwork.bgColor ?? '#3a3631'));
  const afterColor = $derived(normalizeHex(afterSong?.artwork.bgColor ?? '#3a3631'));
  const focusedSide = $derived<'before' | 'after'>(seam >= 50 ? 'before' : 'after');
  const focusedSong = $derived(focusedSide === 'before' ? beforeSong : afterSong);
  const focusedColor = $derived(focusedSide === 'before' ? beforeColor : afterColor);
  const leftActive = $derived(focusedSide === 'before');

  $effect(() => {
    const song = focusedSong;
    if (!song) return;
    untrack(() => onTintOverride?.(buildSlidePalette(song.artwork)));
  });

  $effect(() => () => untrack(() => onTintOverride?.(null)));

  $effect(() => () => dropBoost());

  $effect(() => {
    const surface = windowEl;
    if (!surface) return;
    const handle = attachScrollController(surface, {
      mode: 'trackpad',
      axis: 'x',
      onSample: trackSample,
      onTap: tapAt,
    });
    controller = handle;
    return () => {
      handle.destroy();
      if (controller === handle) controller = null;
      gesture = null;
      fallback = null;
    };
  });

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

  const paneLabel = (pane: Pane) => `${pane.tag}, ${effectiveYear(pane.song)}, ${pane.song.name}`;

  function clampSeam(value: number) {
    return Math.min(SEAM_MAX, Math.max(SEAM_MIN, value));
  }

  function boostFor(ms: number | null) {
    releaseBoost ??= acquireProMotionBoost();
    clearTimeout(boostTimer);
    if (ms !== null) boostTimer = setTimeout(dropBoost, ms);
  }

  function dropBoost() {
    clearTimeout(boostTimer);
    releaseBoost?.();
    releaseBoost = null;
  }

  function focusSeam(value: number) {
    seam = clampSeam(value);
    boostFor(SNAP_MS);
  }

  function tapAt(clientX: number) {
    if (!windowEl) return;
    const bounds = windowEl.getBoundingClientRect();
    const tapped = ((clientX - bounds.left) / bounds.width) * 100;
    focusSeam(tapped < seam ? LEFT_FOCUS : RIGHT_FOCUS);
  }

  function beginGesture() {
    gesture ??= { origin: seam, travel: 0 };
  }

  function advanceGesture(dx: number, vx: number) {
    if (!gesture || !windowEl) return;
    gesture.travel += dx;
    if (!dragging && Math.abs(gesture.travel) < TAP_SLOP) return;
    if (!dragging) {
      dragging = true;
      boostFor(null);
    }
    seamVelocity = vx;
    seam = clampSeam(gesture.origin + (gesture.travel / windowEl.clientWidth) * 100);
  }

  function endGesture() {
    const dragged = dragging;
    gesture = null;
    dragging = false;
    seamVelocity = 0;
    if (dragged) dropBoost();
    return dragged;
  }

  function trackSample(sample: ScrollControllerSample) {
    if (!sample.pressed) {
      endGesture();
      return;
    }
    beginGesture();
    advanceGesture(sample.dx, sample.vx);
  }

  function controllerOwnsGesture() {
    return controller?.getSample().pressed === true;
  }

  function pointerVelocity(samples: FallbackPress['samples']) {
    const latest = samples[samples.length - 1];
    const first = samples.find((sample) => latest.t - sample.t <= VELOCITY_WINDOW_MS) ?? latest;
    const elapsed = latest.t - first.t;
    return elapsed > 0 ? (latest.x - first.x) / elapsed : 0;
  }

  function abandonFallback(pointerId: number) {
    fallback = null;
    if (windowEl?.hasPointerCapture(pointerId)) windowEl.releasePointerCapture(pointerId);
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (controllerOwnsGesture()) return;
    windowEl?.setPointerCapture(event.pointerId);
    fallback = { pointerId: event.pointerId, lastX: event.clientX, samples: [{ t: event.timeStamp, x: event.clientX }] };
    beginGesture();
  }

  function move(event: PointerEvent) {
    if (!fallback || event.pointerId !== fallback.pointerId) return;
    if (controllerOwnsGesture()) {
      abandonFallback(event.pointerId);
      return;
    }
    fallback.samples.push({ t: event.timeStamp, x: event.clientX });
    if (fallback.samples.length > 12) fallback.samples.shift();
    const dx = event.clientX - fallback.lastX;
    fallback.lastX = event.clientX;
    advanceGesture(dx, pointerVelocity(fallback.samples));
  }

  function up(event: PointerEvent) {
    event.stopPropagation();
    if (!fallback || event.pointerId !== fallback.pointerId) return;
    abandonFallback(event.pointerId);
    if (controllerOwnsGesture()) return;
    if (!endGesture()) tapAt(event.clientX);
  }

  function cancel(event: PointerEvent) {
    if (!fallback || event.pointerId !== fallback.pointerId) return;
    abandonFallback(event.pointerId);
    if (!controllerOwnsGesture()) endGesture();
  }

  function key(event: KeyboardEvent) {
    if (event.key === 'Home') focusSeam(LEFT_FOCUS);
    if (event.key === 'End') focusSeam(RIGHT_FOCUS);
    const step = event.key === 'ArrowRight' ? 8 : event.key === 'ArrowLeft' ? -8 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    focusSeam(seam + step);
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
  data-locale={i18n.locale}
  class:is-after={focusedSide === 'after'}
  style={`--glow-a: ${beforeColor}; --glow-b: ${afterColor}; --active-glow: ${focusedColor}`}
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
        aria-label={header.kicker}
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
            <LiquidLensHandle
              leftColor={beforeColor}
              rightColor={afterColor}
              {dragging}
              velocity={seamVelocity}
              seamPercent={seam}
            />
          </span>
        </span>
      </div>
      <div class="mirror" class:is-dragging={dragging} style={`--seam: ${seam.toFixed(2)}%`} aria-hidden="true">
        <div class="mirror-inner">
          {@render panes(left.song, right.song)}
        </div>
      </div>
    </div>

    <div class="cards" role="group" aria-label={header.kicker} data-interactive onpointerdown={stop}>
      <button
        type="button"
        class="card"
        class:is-active={leftActive}
        aria-pressed={leftActive}
        aria-label={paneLabel(left)}
        data-interactive
        onclick={() => focusSeam(LEFT_FOCUS)}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 22, blur: 8 }}
      >
        <span class="card-tag tabular">{left.tag}</span>
        <span class="card-year tabular">{effectiveYear(left.song)}</span>
        <span class="card-title">{left.song.name}</span>
      </button>
      <button
        type="button"
        class="card"
        class:is-active={!leftActive}
        aria-pressed={!leftActive}
        aria-label={paneLabel(right)}
        data-interactive
        onclick={() => focusSeam(RIGHT_FOCUS)}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 22, blur: 8 }}
      >
        <span class="card-tag tabular">{right.tag}</span>
        <span class="card-year tabular">{effectiveYear(right.song)}</span>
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
        <img class="side" src={tracks[0].artwork.url} alt={tracks[0].name} decoding="async" />
        <span class="sheen" aria-hidden="true"></span>
      </div>
    </div>
  {/if}

  <section class="ledger-card" aria-label={i18n.t('slide06.axisTitle')}>
    <div class="ledger-head">
      <span class="ledger-title">{i18n.t('slide06.axisTitle')}</span>
      <span class="ledger-legend">
        {#if currentCount > 0}
          <span class="legend-item">
            <span class="legend-bar is-tall" aria-hidden="true"></span>
            <span>{i18n.t('slide06.axisCurrent', { year: report.year })}</span>
          </span>
          <span class="legend-item">
            <span class="legend-bar" aria-hidden="true"></span>
            <span>{i18n.t('slide06.axisEarlier')}</span>
          </span>
        {:else if oldestYear !== null && newestYear !== null}
          <span class="legend-item tabular">{i18n.t('slide06.spanRange', { from: oldestYear, to: newestYear })}</span>
        {/if}
      </span>
    </div>

    {#if currentCount > 0}
      <div class="rank-strip" aria-hidden="true">
        {#each tracks as song (song.id)}
          <span class="rank-tick" class:is-current={isCurrent(song)}></span>
        {/each}
        {#if boundaryDividerPercent !== null}
          <span class="boundary-divider" style={`left: ${boundaryDividerPercent.toFixed(2)}%`}>
            <span class="boundary-dot"></span>
          </span>
        {/if}
      </div>
      <div class="ledger-scale">
        <span>{i18n.t('slide01.mostPlayed')}</span>
        {#if comparison?.mode === 'boundary'}
          <span class="ledger-mid tabular">{i18n.t('slide06.boundaryAt', { rank: comparison.right.song.rank })}</span>
        {/if}
        <span>{i18n.t('slide01.leastPlayed')}</span>
      </div>
    {:else}
      <div class="span-timeline" aria-hidden="true">
        <span class="span-rail"></span>
        {#if spanBins.length}
          <div class="span-bars">
            {#each spanBins as bin (bin.index)}
              <span class="span-bin">
                {#if bin.count > 0}
                  <span class="span-bar" style={`height: ${bin.height}%`}></span>
                {/if}
              </span>
            {/each}
          </div>
          <span
            class="span-pin is-oldest"
            class:is-focused={comparison?.mode === 'recency' && !leftActive}
          ></span>
          <span
            class="span-pin is-newest"
            class:is-focused={comparison?.mode === 'recency' && leftActive}
          ></span>
        {:else}
          <span class="span-pin is-single is-focused"></span>
        {/if}
      </div>
      {#if oldestYear !== null && newestYear !== null}
        <div class="ledger-scale tabular">
          <span>{oldestYear}</span>
          {#if spanMidYear !== null}
            <span class="ledger-mid">{spanMidYear}</span>
          {/if}
          <span>{newestYear}</span>
        </div>
      {/if}
    {/if}
  </section>
</article>

<style>
  .slide {
    --glass-ease: cubic-bezier(0.22, 1, 0.36, 1);
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding-top: 4px;
    color: var(--text-primary);
  }

  .halo {
    position: absolute;
    inset: -8% -24px;
    z-index: -1;
    pointer-events: none;
    background:
      radial-gradient(60% 42% at 24% 48%, color-mix(in srgb, var(--glow-a) 34%, transparent), transparent 100%),
      radial-gradient(60% 42% at 76% 54%, color-mix(in srgb, var(--glow-b) 34%, transparent), transparent 100%);
    opacity: 0.78;
  }

  .head {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: clamp(14px, 3.8vw, 16px);
    font-weight: 500;
    line-height: 1.4;
    letter-spacing: 0.01em;
    color: var(--text-secondary);
  }

  .hero {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin: 0;
    line-height: 0.98;
  }

  .hero-number {
    font-family: var(--font-display);
    font-size: clamp(76px, 24vw, 104px);
    letter-spacing: -0.04em;
    color: var(--text-primary);
  }

  .hero-unit {
    font-family: var(--font-display);
    font-size: 28px;
    color: var(--text-secondary);
  }

  .sub {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 12px;
    margin: 4px 0 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.4;
    letter-spacing: 0.02em;
    color: var(--text-muted);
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
    transition:
      opacity 650ms var(--ease-color),
      background 650ms var(--ease-color);
  }

  .ambient-before {
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow-a) 62%, transparent), transparent 78%);
    transform: translate3d(-6%, 0, 0);
  }

  .ambient-after {
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow-b) 62%, transparent), transparent 78%);
    transform: translate3d(6%, 0, 0);
  }

  .ambient.is-on {
    opacity: 0.85;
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
      0 32px 72px -24px rgba(0, 0, 0, 0.8);
  }

  .window.is-static {
    cursor: default;
  }

  .window:focus-visible {
    outline: 1px solid var(--text-secondary);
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
    height: 48px;
    margin-top: 6px;
    overflow: hidden;
    pointer-events: none;
    opacity: 0.4;
    -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.28), transparent 72%);
    mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.28), transparent 72%);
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
    margin-top: -32px;
  }

  .card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    --glass-fill: color-mix(in srgb, var(--text-primary) 7%, transparent);
    padding: 10px 12px 11px;
    border: 0;
    border-radius: 18px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 240ms ease,
      transform 240ms var(--ease-tactile);
  }

  .card:active {
    transform: scale(0.97);
  }

  .card.is-active {
    --glass-fill: color-mix(in srgb, var(--text-primary) 16%, transparent);
    --glass-rim: linear-gradient(
      135deg,
      rgba(255, 255, 255, 0.72) 0%,
      rgba(255, 255, 255, 0.18) 36%,
      rgba(255, 255, 255, 0.12) 64%,
      rgba(255, 255, 255, 0.48) 100%
    );
  }

  .card:focus-visible {
    outline: 1px solid var(--text-primary);
    outline-offset: 2px;
  }

  .card-tag {
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .card-year {
    font-family: var(--font-display);
    font-size: 28px;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .card-title {
    max-width: 100%;
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ledger-card {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .ledger-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-family: var(--font-ui);
    font-size: 11px;
    color: var(--text-secondary);
  }

  .ledger-title {
    font-weight: 500;
  }

  .ledger-legend {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    color: var(--text-muted);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .legend-bar {
    display: inline-block;
    width: 4px;
    height: 8px;
    border-radius: 2px;
    background: var(--text-primary);
    opacity: 0.24;
  }

  .legend-bar.is-tall {
    height: 13px;
    background: var(--text-primary);
    opacity: 0.92;
  }

  .rank-strip {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 1.5px;
    height: 28px;
    width: 100%;
    padding-top: 4px;
  }

  .rank-tick {
    flex: 1 1 0;
    min-width: 1px;
    height: 36%;
    border-radius: 1.5px;
    background: var(--text-primary);
    opacity: 0.22;
  }

  .rank-tick.is-current {
    height: 84%;
    border-radius: 2px;
    opacity: 0.92;
  }

  .boundary-divider {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    margin-left: -1px;
    border-radius: 999px;
    background: var(--accent);
    box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 55%, transparent);
    pointer-events: none;
  }

  .boundary-dot {
    position: absolute;
    top: -2px;
    left: 50%;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    transform: translateX(-50%);
    background: var(--accent);
    box-shadow: 0 0 0 1.5px var(--bg);
  }

  .span-timeline {
    position: relative;
    display: flex;
    align-items: flex-end;
    height: 32px;
    width: 100%;
    padding: 4px 5px 5px;
    box-sizing: border-box;
  }

  .span-rail {
    position: absolute;
    left: 5px;
    right: 5px;
    bottom: 5px;
    height: 2px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 18%, transparent);
  }

  .span-bars {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 3px;
    width: 100%;
    height: 100%;
  }

  .span-bin {
    flex: 1 1 0;
    display: flex;
    align-items: flex-end;
    height: 100%;
  }

  .span-bar {
    width: 100%;
    border-radius: 3px 3px 1px 1px;
    background: color-mix(in srgb, var(--text-primary) 54%, transparent);
  }

  .span-pin {
    position: absolute;
    bottom: 1px;
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: var(--text-primary);
    box-shadow: 0 0 0 2px var(--bg);
    transition:
      transform 220ms var(--ease-tactile),
      background-color 220ms ease;
  }

  .span-pin.is-oldest {
    left: 0;
  }

  .span-pin.is-newest {
    right: 0;
  }

  .span-pin.is-single {
    left: 50%;
    transform: translateX(-50%);
  }

  .span-pin.is-focused {
    background: var(--accent);
    transform: scale(1.25);
  }

  .span-pin.is-single.is-focused {
    transform: translateX(-50%) scale(1.25);
  }

  .ledger-scale {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-family: var(--font-ui);
    font-size: 10px;
    color: var(--text-muted);
  }

  .ledger-mid {
    color: var(--text-secondary);
  }
</style>
