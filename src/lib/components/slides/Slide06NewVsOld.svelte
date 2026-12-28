<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import { interactions } from '../../interactions';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { fitReading } from '../../ui/reading-layout';
  import ReadingText from '../../ui/ReadingText.svelte';
  import { untrack } from 'svelte';
  import type { RankedSong, ReplayReport, SlideTintHandler } from '../../types';
  import { buildSlidePalette, coverSwatch } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import {
    acquireProMotionBoost,
    attachScrollController,
    type ScrollControllerHandle,
    type ScrollControllerSample,
  } from '../../motion/promotion';
  import LiquidGlassRenderer from '../../ui/LiquidGlassRenderer.svelte';
  import LiquidLensHandle from '../../ui/LiquidLensHandle.svelte';
  import { prefersReducedMotion } from '../../motion/reduced-motion';
  import { lockScroll } from '../../motion/scroll-lock';
  import { trackAt } from '../../report-tracks';
  import { usePagePoster, type ComparisonPane } from '../../poster/page';
  import { newVsOldPoster } from '../../poster/pages/records';
  import { i18n } from '../../i18n/store.svelte';
  import { comparisonGap, comparisonRole } from '../../i18n/comparison';
  import { formatPercent } from '../../i18n';
  import { catalogLang } from '../../i18n/catalog-language';

  interface Props {
    report: ReplayReport;
    onTintOverride?: SlideTintHandler;
  }

  interface Header {
    kicker: string;
    hero: string;
    unit: string;
  }

  interface SeamGesture {
    origin: number;
    travel: number;
    width: number;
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
  const REVEAL_PAUSE = 140;

  let windowEl = $state<HTMLElement>();
  let grip = $state<HTMLElement>();
  let rail = $state<HTMLElement>();
  let curtain = $state<HTMLElement>();
  let curtainArt = $state<HTMLElement>();
  let echo = $state<HTMLElement>();
  let echoArt = $state<HTMLElement>();
  let lens = $state<ReturnType<typeof LiquidLensHandle>>();
  let seam = prefersReducedMotion() ? LEFT_FOCUS : 100;
  let restingSeam = $state(seam);
  let focusedSide = $state<'before' | 'after'>('before');
  let dragging = $state(false);
  let reflecting = $state(false);
  let opening = !prefersReducedMotion();
  let arriving = false;
  let peekTimer: ReturnType<typeof setTimeout> | undefined;
  let controller: ScrollControllerHandle | null = null;
  let gesture: SeamGesture | null = null;
  let fallback: FallbackPress | null = null;
  const handleHolds = new Map<string, () => void>();
  let releaseBoost: (() => void) | null = null;
  let boostTimer: ReturnType<typeof setTimeout> | undefined;

  const split = $derived(report.analysis.split);
  const tracks = $derived(report.analysis.tracks);
  const effectiveYear = (song: RankedSong) => report.analysis.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  const isCurrent = (song: RankedSong) => song.releaseYear === report.year;
  const dated = $derived(
    tracks.filter((song) => {
      const year = effectiveYear(song);
      return year > 0 && year <= report.year;
    }),
  );
  const currentCount = $derived(report.newVsOld.currentYearCount);

  const pick = (better: (song: RankedSong, best: RankedSong) => boolean) =>
    dated.reduce<RankedSong | null>((best, song) => (!best || better(song, best) ? song : best), null);

  const newest = $derived(
    trackAt(report.analysis, split.newestRank) ??
      pick((song, best) => {
        const songYear = effectiveYear(song);
        const bestYear = effectiveYear(best);
        return songYear > bestYear || (songYear === bestYear && song.rank < best.rank);
      }),
  );
  const oldest = $derived(
    trackAt(report.analysis, split.oldestRank) ??
      pick((song, best) => {
        const songYear = effectiveYear(song);
        const bestYear = effectiveYear(best);
        return songYear < bestYear || (songYear === bestYear && song.rank < best.rank);
      }),
  );
  const span = $derived(
    split.yearSpan !== null
      ? Math.max(0, split.yearSpan)
      : newest && oldest
        ? Math.max(0, effectiveYear(newest) - effectiveYear(oldest))
        : 0,
  );

  const comparison = $derived.by<[RankedSong, RankedSong] | null>(() => {
    if (currentCount > 0) {
      const current = trackAt(report.analysis, split.current[0]);
      const earlier = trackAt(report.analysis, split.earlier[0]);
      return current && earlier ? [current, earlier] : null;
    }
    return newest && oldest && newest.id !== oldest.id ? [oldest, newest] : null;
  });

  const header = $derived<Header>(
    currentCount > 0
      ? {
          kicker: i18n.t('slide06.kickerCurrent'),
          hero: formatPercent(report.newVsOld.currentYearShare, i18n.locale, false),
          unit: i18n.t('slide06.unitPercent'),
        }
      : {
          kicker: i18n.t('slide06.kickerSpan'),
          hero: String(span),
          unit: i18n.t('slide06.unitYears'),
        },
  );

  const beforeSong = $derived(comparison?.[0] ?? tracks[0]);
  const afterSong = $derived(comparison?.[1] ?? tracks[0]);
  const beforeColor = $derived(coverSwatch(beforeSong.artwork) || '#3a3631');
  const afterColor = $derived(coverSwatch(afterSong.artwork) || '#3a3631');
  const focusedSong = $derived(focusedSide === 'before' ? beforeSong : afterSong);
  const leftActive = $derived(focusedSide === 'before');

  $effect(() => {
    const song = focusedSong;
    if (song) untrack(() => onTintOverride?.(buildSlidePalette(song.artwork), song));
  });

  $effect(() => () => untrack(() => onTintOverride?.(null)));

  $effect(() => () => dropBoost());

  $effect(() => {
    const surface = grip;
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
    const surface = grip;
    if (!surface) return;
    const grab = (event: TouchEvent) => {
      event.stopPropagation();
      holdHandle('touch');
    };
    const pin = (event: TouchEvent) => {
      if (handleHolds.size) event.stopPropagation();
    };
    const lift = (event: TouchEvent) => {
      if (event.type === 'touchcancel') endGesture(true);
      if (!event.targetTouches.length) releaseHandle('touch');
    };
    const drop = (event: PointerEvent) => {
      const key = pointerHold(event.pointerId);
      if (event.type === 'pointercancel' && handleHolds.has(key)) endGesture(true);
      releaseHandle(key);
    };
    surface.addEventListener('touchstart', grab, { passive: true });
    surface.addEventListener('touchmove', pin, { passive: true });
    surface.addEventListener('touchend', lift);
    surface.addEventListener('touchcancel', lift, true);
    surface.addEventListener('lostpointercapture', drop);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop, true);
    window.addEventListener('blur', releaseAllHandles);
    return () => {
      surface.removeEventListener('touchstart', grab);
      surface.removeEventListener('touchmove', pin);
      surface.removeEventListener('touchend', lift);
      surface.removeEventListener('touchcancel', lift, true);
      surface.removeEventListener('lostpointercapture', drop);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop, true);
      window.removeEventListener('blur', releaseAllHandles);
      releaseAllHandles();
    };
  });

  $effect(() => {
    if (!comparison || !curtain) return;
    untrack(() => {
      opening = !prefersReducedMotion();
      arriving = false;
      settle(opening ? 100 : LEFT_FOCUS);
    });
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        reflecting = true;
        revealOtherSide();
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      interruptOpening();
    };
  });

  function interruptOpening() {
    opening = false;
    clearTimeout(peekTimer);
  }

  function revealOtherSide() {
    if (!opening || arriving) return;
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => {
      if (!opening || arriving || !windowEl?.isConnected) return;
      opening = false;
      settle(LEFT_FOCUS);
    }, REVEAL_PAUSE);
  }

  function coverLanding(phase: 'pending' | 'landed') {
    arriving = phase === 'pending';
    if (arriving) clearTimeout(peekTimer);
    else revealOtherSide();
  }

  const comparisonYear = (song: RankedSong) => currentCount > 0 ? song.releaseYear : effectiveYear(song);
  function role(song: RankedSong) {
    if (currentCount > 0) return comparisonRole(i18n.locale, isCurrent(song) ? 'current' : 'earlier');
    return comparisonRole(i18n.locale, song.rank === newest?.rank ? 'newest' : 'oldest');
  }

  const paneLabel = (song: RankedSong) => catalogLabel([role(song), comparisonYear(song), song.name, song.artistName].filter(Boolean).join(', '));

  const posterPane = (song: RankedSong) => ({ song, role: role(song), year: comparisonYear(song) });
  usePagePoster('new-vs-old', page => {
    const panes: [ComparisonPane, ComparisonPane] | null = comparison
      ? [posterPane(comparison[0]), posterPane(comparison[1])] : null;
    newVsOldPoster(page, header, panes, seam);
    if (!panes || panes[0].song.id === panes[1].song.id || !panes.every(pane => pane.year > 0)) return;
    const heading = comparisonGap(i18n.locale, Math.abs(panes[0].year - panes[1].year));
    return { kind: 'new-vs-old', panes, heading, seam: clampSeam(seam) };
  });

  const pointerHold = (pointerId: number) => `pointer:${pointerId}`;

  function holdHandle(key: string) {
    if (!handleHolds.has(key)) handleHolds.set(key, lockScroll());
  }

  function releaseHandle(key: string) {
    handleHolds.get(key)?.();
    handleHolds.delete(key);
  }

  function releaseAllHandles() {
    for (const release of handleHolds.values()) release();
    handleHolds.clear();
  }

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

  function paint(value: number, velocity = 0) {
    if (seam >= 50 && value < 50) interactions()?.reveal('comparison-change');
    seam = value;
    const forward = `translate3d(${value}%, 0, 0)`;
    const back = `translate3d(${-value}%, 0, 0)`;
    for (const layer of [curtain, rail, echo]) if (layer) layer.style.transform = forward;
    for (const layer of [curtainArt, echoArt]) if (layer) layer.style.transform = back;
    lens?.track(value, velocity);
    const side = value >= 50 ? 'before' : 'after';
    if (side !== focusedSide) focusedSide = side;
  }

  function settle(value: number) {
    paint(value);
    restingSeam = value;
  }

  function focusSeam(value: number) {
    interruptOpening();
    settle(clampSeam(value));
    boostFor(SNAP_MS);
  }

  function tapAt(clientX: number) {
    if (!windowEl) return;
    const bounds = windowEl.getBoundingClientRect();
    focusSeam(((clientX - bounds.left) / bounds.width) * 100 < seam ? LEFT_FOCUS : RIGHT_FOCUS);
  }

  function beginGesture() {
    if (gesture) return;
    interruptOpening();
    gesture = { origin: seam, travel: 0, width: 0 };
  }

  function startDrag(press: SeamGesture) {
    const bounds = windowEl?.getBoundingClientRect();
    if (!bounds?.width) return false;
    const shown = rail ? ((rail.getBoundingClientRect().left - bounds.left) * 100) / bounds.width : seam;
    press.width = bounds.width;
    press.origin = shown - (press.travel / bounds.width) * 100;
    dragging = true;
    boostFor(null);
    return true;
  }

  function advanceGesture(dx: number, vx: number) {
    if (!gesture) return;
    gesture.travel += dx;
    if (!dragging && (Math.abs(gesture.travel) < TAP_SLOP || !startDrag(gesture))) return;
    paint(clampSeam(gesture.origin + (gesture.travel / gesture.width) * 100), vx);
  }

  function endGesture(cancelled = false) {
    const dragged = dragging;
    gesture = null;
    dragging = false;
    if (dragged) {
      settle(cancelled ? restingSeam : seam);
      dropBoost();
    } else if (seam === 100) settle(LEFT_FOCUS);
    return dragged;
  }

  function trackSample(sample: ScrollControllerSample) {
    if (!sample.pressed) {
      endGesture(sample.cancelled);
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
    if (grip?.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    holdHandle(pointerHold(event.pointerId));
    if (controllerOwnsGesture()) return;
    grip?.setPointerCapture(event.pointerId);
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
    if (!fallback || event.pointerId !== fallback.pointerId) return;
    abandonFallback(event.pointerId);
    if (controllerOwnsGesture()) return;
    if (!endGesture()) tapAt(event.clientX);
  }

  function cancel(pointerId: number) {
    if (!fallback || pointerId !== fallback.pointerId) return;
    abandonFallback(pointerId);
    if (!controllerOwnsGesture()) endGesture(true);
  }

  function key(event: KeyboardEvent) {
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      focusSeam(event.key === 'Home' ? LEFT_FOCUS : RIGHT_FOCUS);
      return;
    }
    const step = event.key === 'ArrowRight' ? 8 : event.key === 'ArrowLeft' ? -8 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    focusSeam(seam + step);
  }

  const stop = (event: Event) => event.stopPropagation();
</script>

{#snippet card(song: RankedSong, action: 'compare-left' | 'compare-right', active: boolean, focus: number)}
  {@const lang = catalogLang(i18n.locale, song.name, song.artistName)}
  {@const title = catalogLabel(song.name)}
  {@const link = active ? appleMusicLink(song.appleMusicUrl) : undefined}
  <div class="pane">
    <button
      data-action={action}
      type="button"
      class="card"
      class:is-active={active}
      aria-pressed={active}
      aria-label={paneLabel(song)}
      data-interactive
      onclick={() => focusSeam(focus)}
    >
      <LiquidGlassRenderer variant="card" />
    </button>
    <div class="facts">
      <p class="card-head" aria-hidden="true">
        <span class="card-role">{role(song)}</span>
        {#if comparisonYear(song) > 0}
          <span class="card-year">{comparisonYear(song)}</span>
        {/if}
      </p>
      <div class="card-song">
        {#if link?.href}
          <a data-action="song-link" class="card-title" {lang} {title} aria-label={`${title}, ${i18n.t('common.appleMusic')}`} {...link}>{title}</a>
        {:else}
          <span class="card-title" {lang} aria-hidden="true">{title}</span>
        {/if}
        {#if song.artistName}
          <p class="card-artist" {lang} aria-hidden="true">{catalogLabel(song.artistName)}</p>
        {/if}
      </div>
    </div>
  </div>
{/snippet}

<article
  class="slide"
  data-locale={i18n.locale}
  style={`--glow-a: ${beforeColor}; --glow-b: ${afterColor}`}
>
  <span class="halo" aria-hidden="true"></span>

  <header class="head">
    <p class="report-lead" {@attach node => fitReading(node, i18n.locale, '', 'caption')}><ReadingText text={header.kicker} /></p>
    <p class="hero">
      <span class="report-result hero-number">{header.hero}</span>
      <span class="hero-unit">{header.unit}</span>
    </p>
  </header>

  {#if comparison}
    {@const [left, right] = comparison}
    <div class="frame" class:is-dragging={dragging}>
      <span class="ambient ambient-before" class:is-on={leftActive} aria-hidden="true"></span>
      <span class="ambient ambient-after" class:is-on={!leftActive} aria-hidden="true"></span>
      <div
        bind:this={windowEl}
        class="window"
        role="slider"
        data-gesture="compare-slider"
        tabindex="0"
        aria-label={header.kicker}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(restingSeam)}
        aria-valuetext={paneLabel(leftActive ? left : right)}
        data-interactive
        onclick={(event) => {
          if (event.target instanceof Element && event.target.hasAttribute('data-page-swipe')) tapAt(event.clientX);
        }}
        onkeydown={key}
        use:heroCover={{
          key: left.artwork.url,
          artworkUrl: left.artwork.url,
          rank: left.rank,
          hex: left.artwork.bgColor,
          onLanding: coverLanding,
        }}
      >
        <img class="side" src={left.artwork.url} alt="" decoding="async" draggable="false" />
        <span class="reveal-anchor">
          <span bind:this={curtain} class="reveal">
            <img bind:this={curtainArt} class="side" src={right.artwork.url} alt="" decoding="async" draggable="false" />
          </span>
        </span>
        <SleeveGlass />
        <span class="sheen" aria-hidden="true" data-page-swipe></span>
        <span bind:this={rail} class="seam-rail">
          <span
            bind:this={grip}
            class="compare-grip"
            data-gesture="compare-grip"
            role="presentation"
            onpointerdown={down}
            onpointermove={move}
            onpointerup={up}
            {@attach interruptDrag(cancel)}
          ></span>
          <span class="seam" aria-hidden="true">
            <LiquidLensHandle
              bind:this={lens}
              leftColor={beforeColor}
              rightColor={afterColor}
              {dragging}
              seamPercent={restingSeam}
            />
          </span>
        </span>
      </div>
      <div class="mirror" class:is-ready={reflecting} aria-hidden="true">
        <div class="mirror-inner">
          <img class="side" src={left.artwork.url} alt="" decoding="async" draggable="false" />
          <span bind:this={echo} class="reveal">
            <img bind:this={echoArt} class="side" src={right.artwork.url} alt="" decoding="async" draggable="false" />
          </span>
        </div>
      </div>
    </div>

    <div class="cards" role="group" aria-label={header.kicker} data-interactive onpointerdown={stop}>
      {@render card(left, 'compare-left', leftActive, LEFT_FOCUS)}
      {@render card(right, 'compare-right', !leftActive, RIGHT_FOCUS)}
    </div>
  {:else if tracks[0]}
    <div class="frame">
      <div
        class="window is-static"
        use:heroCover={{
          key: tracks[0].artwork.url,
          artworkUrl: tracks[0].artwork.url,
          rank: tracks[0].rank,
          hex: tracks[0].artwork.bgColor,
        }}
      >
        <img class="side" src={tracks[0].artwork.url} alt={catalogLabel(tracks[0].name)} decoding="async" />
        <SleeveGlass />
      </div>
    </div>
  {/if}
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

  .report-lead {
    margin: 0;
  }

  .hero {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .hero-number {
    letter-spacing: -0.04em;
  }

  .hero-unit {
    font-family: var(--font-display);
    font-size: 28px;
    color: var(--text-secondary);
  }

  .head:lang(zh) {
    width: 100%;
    align-items: flex-start;
    text-align: start;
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
    transition: opacity 650ms var(--ease-color);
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
    border-radius: var(--sleeve-radius);
    cursor: ew-resize;
    touch-action: pan-y pinch-zoom;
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
    touch-action: pan-y;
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
    transform: translate3d(100%, 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .reveal .side {
    transform: translate3d(-100%, 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .sheen {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .seam-rail {
    position: absolute;
    inset: 0;
    pointer-events: none;
    transform: translate3d(100%, 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .compare-grip {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -100%;
    width: 200%;
    pointer-events: auto;
    touch-action: none;
  }

  @media (pointer: coarse) {
    .window .sheen {
      pointer-events: auto;
    }

    .compare-grip {
      left: -34px;
      width: 68px;
    }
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

  .frame.is-dragging .reveal,
  .frame.is-dragging .reveal .side,
  .frame.is-dragging .seam-rail {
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
    border-radius: var(--sleeve-radius);
    opacity: 0;
    transition: opacity 320ms var(--ease-color);
  }

  .mirror.is-ready .mirror-inner {
    opacity: 1;
  }

  .window:global([data-cover-moving]) + .mirror .mirror-inner {
    opacity: 0;
    transition-duration: 0s;
  }

  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto auto;
    column-gap: 10px;
    width: min(300px, 100%);
  }

  .pane {
    position: relative;
    display: grid;
    grid-row: span 2;
    grid-template-rows: subgrid;
    min-width: 0;
  }

  .card {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-lg);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      var(--glass-color-transition),
      transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .card:focus-visible {
    outline: 1px solid var(--text-primary);
    outline-offset: 2px;
  }

  .facts {
    position: relative;
    z-index: 1;
    display: grid;
    grid-row: 1 / -1;
    grid-template-rows: subgrid;
    min-width: 0;
    padding: 12px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: start;
    pointer-events: none;
  }

  .card-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    margin: 0 0 6px;
    font-size: 12px;
    line-height: 1.3;
    color: var(--text-primary);
  }

  .card-role {
    min-width: 0;
    text-wrap: balance;
  }

  .card-year {
    flex: none;
    font-variant-numeric: tabular-nums;
    opacity: 0.9;
  }

  .card-song {
    min-width: 0;
    justify-self: start;
    max-width: 100%;
  }

  .card-title {
    display: -webkit-box;
    overflow: hidden;
    font-size: 17px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--text-primary);
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  a.card-title {
    pointer-events: auto;
  }

  a.card-title:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 0.2em;
  }

  a.card-title:focus-visible {
    border-radius: 3px;
    outline: 1px solid currentColor;
    outline-offset: 2px;
  }

  .card-artist {
    display: -webkit-box;
    max-width: 100%;
    margin: 2px 0 0;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-primary);
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  @media (prefers-reduced-motion: reduce) {
    .reveal,
    .reveal .side,
    .seam-rail,
    .mirror-inner {
      transition: none;
    }
  }

  @media (width < 720px) {
    .frame,
    .cards {
      width: min(100%, 360px);
    }

    .cards {
      margin-top: -32px;
    }
  }

  @media (width < 720px) and (height < 760px) {
    .slide {
      gap: 12px;
    }

    .frame {
      width: min(100%, clamp(202px, 100svh - 384px, 360px));
    }

    .cards {
      margin-top: -42px;
    }

    .facts {
      padding-block: 9px;
    }
  }

  @media (min-width: 720px) {
    .slide {
      justify-items: center;
    }

    .frame {
      grid-area: 1 / 1 / 3 / 2;
    }

    .head,
    .cards {
      grid-column: 2;
    }

    .head {
      align-self: end;
    }

    .cards {
      align-self: start;
    }

    .cards:lang(zh) {
      justify-self: start;
    }
  }
</style>
