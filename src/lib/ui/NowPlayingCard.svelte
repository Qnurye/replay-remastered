<script lang="ts">
  import { catalogLabel } from '../copy/display-text';
  import RollingNumber from './RollingNumber.svelte';
  import { interruptDrag } from '../motion/pointer-interruption';
  import { measuredHeight } from './measured-height';
  import { fitReading } from './reading-layout';
  import { untrack } from 'svelte';
  import type { PreviewPlayerSnapshot, RankedSong } from '../types';
  import { PREVIEW_SECONDS, isPlaybackEngaged, type PreviewPlayerController } from '../audio/preview-player';
  import { createSpringRig, type SpringTuning } from '../motion/spring-rig';
  import LiquidGlassRenderer from './LiquidGlassRenderer.svelte';
  import { PLAY_PAUSE_VIEWBOX, SKIP_VIEWBOX, playPausePath, skipPath } from './transport-glyphs';
  import { i18n } from '../i18n/store.svelte';
  import { catalogLang } from '../i18n/catalog-language';

  interface Props {
    song: RankedSong;
    player?: PreviewPlayerController;
    snapshot: PreviewPlayerSnapshot;
    canPreview: boolean;
    hasPreviews: boolean;
    hasPrevious: boolean;
    hasNext: boolean;
    reducedMotion: boolean;
    onStep: (delta: -1 | 1) => void;
  }

  let { song, player, snapshot, canPreview, hasPreviews, hasPrevious, hasNext, reducedMotion, onStep }: Props = $props();

  type Control = 'back' | 'play' | 'forward';
  type Line = 'title' | 'subtitle';
  type MotionKey = 'returnOffset' | 'grow' | 'reachStart' | 'reachEnd' | `press-${Control}` | `hover-${Control}`;

  interface LineFit {
    overflow: boolean;
    distance: number;
  }

  interface Scrub {
    pointerId: number;
    originX: number;
    origin: number;
    width: number;
    moved: boolean;
  }

  const PRESS_IN: SpringTuning = { dampingRatio: 1, response: 0.16 };
  const PRESS_OUT: SpringTuning = { dampingRatio: 0.58, response: 0.42 };
  const HOVER_IN: SpringTuning = { dampingRatio: 1, response: 0.24 };
  const HOVER_OUT: SpringTuning = { dampingRatio: 1, response: 0.34 };
  const GROW_IN: SpringTuning = { dampingRatio: 0.68, response: 0.32 };
  const GROW_OUT: SpringTuning = { dampingRatio: 0.86, response: 0.38 };
  const REACH_FOLLOW: SpringTuning = { dampingRatio: 1, response: 0.12 };
  const REACH_RELEASE: SpringTuning = { dampingRatio: 0.52, response: 0.46 };
  const REACH_LIMIT = 12;
  const DRAG_SLOP = 3;
  const KEY_STEP_SECONDS = 5;
  const HOVER_HALO = 0.55;
  const LINES: readonly Line[] = ['title', 'subtitle'];
  const MARQUEE_HOLD_MS = 2500;
  const MARQUEE_PX_PER_SECOND = 30;
  const MARQUEE_GAP_PX = 40;

  let visibility = $state<DocumentVisibilityState>('visible');
  let zoneEl = $state<HTMLElement>();
  let trackEl = $state<HTMLElement>();
  let scrub: Scrub | null = null;
  let scrubbing = $state(false);
  let scrubRatio = $state(0);
  let returnOffset = $state(0);
  let pendingScrub = $state<{ songId: string; ratio: number } | null>(null);
  let fits = $state<Record<Line, LineFit>>({
    title: { overflow: false, distance: 0 },
    subtitle: { overflow: false, distance: 0 },
  });
  let wrapped = $state<Partial<Record<Line, number>>>({});
  const measure = {
    title: measuredHeight(value => wrapped.title = value),
    subtitle: measuredHeight(value => wrapped.subtitle = value),
  };
  let expandedSong = $state<string | null>(null);
  const expandable = $derived(fits.title.overflow || fits.subtitle.overflow);
  const expanded = $derived(expandable && expandedSong === song.id);
  let runs = $state<Record<Line, HTMLElement | null>>({ title: null, subtitle: null });

  const isTrackActive = $derived(snapshot.activeSongId === song.id);
  const isPlaying = $derived(isTrackActive && snapshot.isPlaying);
  const showsPause = $derived(isPlaybackEngaged(snapshot));

  const motion: Record<MotionKey, number> = {
    returnOffset: 0, grow: 0, reachStart: 0, reachEnd: 0,
    'press-back': 0, 'press-play': 0, 'press-forward': 0,
    'hover-back': 0, 'hover-play': 0, 'hover-forward': 0,
  };
  const buttons = new Map<Control, HTMLButtonElement>();
  let trackWidth = 1;
  const rig = createSpringRig(motion, paintMotion);

  $effect(() => {
    if (visibility !== 'hidden') return;
    untrack(() => {
      rig.destroy();
      for (const key of Object.keys(motion) as MotionKey[]) rig.set(key, rig.target(key));
    });
  });

  function paintMotion(values: Record<MotionKey, number>) {
    returnOffset = values.returnOffset;
    const grow = Math.max(0, values.grow);
    const start = Math.max(0, values.reachStart);
    const end = Math.max(0, values.reachEnd);
    if (trackEl) {
      const scaleX = 1 + (6 * grow + start + end) / trackWidth;
      const scaleY = (1 + grow * 0.75) * (1 - (start + end) * 0.011);
      trackEl.style.transform = `translateX(${(end - start) / 2}px) scale(${scaleX}, ${scaleY})`;
    }
    for (const [kind, button] of buttons) {
      const press = values[`press-${kind}`];
      button.style.setProperty('--halo', String(Math.max(0, press, values[`hover-${kind}`] * HOVER_HALO)));
      button.style.setProperty('--press-scale', String(reducedMotion ? 1 : 1 + Math.max(0, press) * 0.1));
    }
    zoneEl?.style.setProperty('--grow', String(Math.min(1, grow)));
  }

  function controlNode(node: HTMLButtonElement, kind: Control) {
    buttons.set(kind, node);
    return { destroy() { buttons.delete(kind); } };
  }

  function measureTrack(node: HTMLElement) {
    const observer = new ResizeObserver(([entry]) => { trackWidth = Math.max(1, entry.contentRect.width); });
    observer.observe(node);
    return { destroy() { observer.disconnect(); } };
  }

  const effectiveDuration = $derived(isTrackActive && snapshot.duration > 0 ? snapshot.duration : PREVIEW_SECONDS);
  const holding = $derived(pendingScrub?.songId === song.id);
  const playbackProgress = $derived(
    isTrackActive && effectiveDuration > 0 ? clampUnit(snapshot.currentTime / effectiveDuration) : 0,
  );
  const currentProgress = $derived(holding && pendingScrub ? pendingScrub.ratio : playbackProgress);
  const displayedProgress = $derived(scrubbing ? scrubRatio : clampUnit(currentProgress + returnOffset));
  const displayedElapsed = $derived(
    scrubbing || holding || returnOffset !== 0
      ? displayedProgress * effectiveDuration
      : isTrackActive
        ? Math.min(effectiveDuration, Math.max(0, snapshot.currentTime))
        : 0,
  );
  const totalClockSeconds = $derived(Math.max(1, Math.round(effectiveDuration)));
  const elapsedClockSeconds = $derived(Math.min(totalClockSeconds, Math.max(0, Math.floor(displayedElapsed))));
  const remainingClockSeconds = $derived(Math.max(0, totalClockSeconds - elapsedClockSeconds));

  const controls = $derived([
    {
      kind: 'back' as const,
      label: i18n.t('slide01.prev'),
      disabled: !hasPrevious,
      viewBox: SKIP_VIEWBOX,
      d: skipPath(0),
      pressed: undefined,
    },
    {
      kind: 'play' as const,
      label: i18n.t(showsPause ? 'slide02.pause' : 'slide02.play'),
      disabled: !canPreview,
      viewBox: PLAY_PAUSE_VIEWBOX,
      d: playPausePath(0),
      pressed: showsPause,
    },
    {
      kind: 'forward' as const,
      label: i18n.t('slide01.next'),
      disabled: !hasNext,
      viewBox: SKIP_VIEWBOX,
      d: skipPath(0),
      pressed: undefined,
    },
  ]);

  $effect(() => () => rig.destroy());

  $effect(() => {
    song.id;
    if (visibility === 'hidden' || reducedMotion || expanded || typeof document === 'undefined') return;
    const moving = LINES.flatMap((line) => {
      const run = runs[line];
      const { overflow, distance } = fits[line];
      return overflow && run ? [{ run, distance, travel: (distance / MARQUEE_PX_PER_SECOND) * 1000 }] : [];
    });
    if (!moving.length) return;
    const cycle = MARQUEE_HOLD_MS + Math.max(...moving.map((line) => line.travel));
    const start = document.timeline.currentTime;
    const animations = moving.map(({ run, distance, travel }) => {
      const animation = run.animate(
        [
          { transform: 'translate3d(0, 0, 0)', offset: 0 },
          { transform: 'translate3d(0, 0, 0)', offset: MARQUEE_HOLD_MS / cycle },
          { transform: `translate3d(${-distance}px, 0, 0)`, offset: (MARQUEE_HOLD_MS + travel) / cycle },
          { transform: `translate3d(${-distance}px, 0, 0)`, offset: 1 },
        ],
        { duration: cycle, iterations: Infinity },
      );
      if (start !== null) animation.startTime = start;
      return animation;
    });
    return () => animations.forEach(animation => animation.cancel());
  });

  function fitLine(line: Line) {
    return (viewport: HTMLElement) => {
      const copy = viewport.querySelector<HTMLElement>('.copy');
      if (!copy || typeof ResizeObserver === 'undefined') return;
      const sizes = { available: 0, content: 0 };
      let frame = 0;
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === viewport) sizes.available = entry.contentRect.width;
          else sizes.content = entry.contentRect.width;
        }
        if (sizes.available <= 0) return;
        const overflow = sizes.content > sizes.available + 0.5;
        const distance = overflow ? sizes.content + MARQUEE_GAP_PX : 0;
        cancelAnimationFrame(frame);
        const current = untrack(() => fits[line]);
        if (current.overflow === overflow && Math.abs(current.distance - distance) <= 0.25) return;
        frame = requestAnimationFrame(() => { fits[line] = { overflow, distance }; });
      });
      observer.observe(viewport);
      observer.observe(copy);
      return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
      };
    };
  }

  function settle(key: MotionKey, target: number, tuning: SpringTuning) {
    if (reducedMotion || visibility === 'hidden') rig.set(key, target);
    else rig.to(key, target, tuning);
  }

  function clampUnit(value: number) {
    return Math.min(1, Math.max(0, value));
  }

  function reach(distance: number) {
    return REACH_LIMIT * (1 - 1 / ((distance * 0.55) / REACH_LIMIT + 1));
  }

  function controlDown(event: PointerEvent, kind: Control) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    settle(`press-${kind}`, 1, PRESS_IN);
  }

  function controlUp(kind: Control) {
    settle(`press-${kind}`, 0, PRESS_OUT);
  }

  function controlEnter(event: PointerEvent, kind: Control) {
    if (event.pointerType === 'mouse') settle(`hover-${kind}`, 1, HOVER_IN);
  }

  function controlLeave(kind: Control) {
    controlUp(kind);
    settle(`hover-${kind}`, 0, HOVER_OUT);
  }

  function controlClick(event: MouseEvent, kind: Control) {
    event.stopPropagation();
    if (event.detail === 0 && !reducedMotion) rig.kick(`press-${kind}`, 9, PRESS_OUT);
    if (kind === 'play') {
      if (!canPreview || !player) return;
      if (showsPause && !isPlaying) player.stop();
      else void player.toggle(song);
      return;
    }
    onStep(kind === 'back' ? -1 : 1);
  }

  function ratioAt(clientX: number) {
    const bounds = trackEl?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0) return 0;
    return clampUnit((clientX - bounds.left) / bounds.width);
  }

  async function commitScrub(ratio: number) {
    if (!player || !canPreview) return;
    const target = song;
    if (snapshot.activeSongId !== target.id) {
      pendingScrub = { songId: target.id, ratio };
      try {
        await player.toggle(target);
        if (snapshot.activeSongId === target.id) {
          player.seek(ratio * (snapshot.duration > 0 ? snapshot.duration : PREVIEW_SECONDS));
        }
      } finally {
        if (pendingScrub?.songId === target.id) pendingScrub = null;
      }
      return;
    }
    player.seek(ratio * (snapshot.duration > 0 ? snapshot.duration : PREVIEW_SECONDS));
  }

  function scrubDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (scrub || !canPreview || !player || !zoneEl) return;
    const absolute = event.pointerType === 'mouse';
    scrub = {
      pointerId: event.pointerId,
      originX: event.clientX,
      origin: absolute ? ratioAt(event.clientX) : displayedProgress,
      width: Math.max(1, trackEl?.getBoundingClientRect().width ?? 1),
      moved: absolute,
    };
    rig.set('returnOffset', 0);
    scrubRatio = scrub.origin;
    scrubbing = true;
    zoneEl.setPointerCapture(event.pointerId);
    settle('grow', 1, GROW_IN);
  }

  function scrubMove(event: PointerEvent) {
    if (!scrub || scrub.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const dx = event.clientX - scrub.originX;
    if (Math.abs(dx) > DRAG_SLOP) scrub.moved = true;
    const raw = scrub.origin + dx / scrub.width;
    scrubRatio = clampUnit(raw);
    const overflow = (raw - scrubRatio) * scrub.width;
    settle('reachStart', overflow < 0 ? reach(-overflow) : 0, REACH_FOLLOW);
    settle('reachEnd', overflow > 0 ? reach(overflow) : 0, REACH_FOLLOW);
  }

  function scrubUp(event: PointerEvent) {
    event.stopPropagation();
    scrubEnd(event.pointerId, true);
  }

  function scrubEnd(pointerId: number, commit = false) {
    if (!scrub || scrub.pointerId !== pointerId) return;
    const moved = scrub.moved;
    scrub = null;
    if (zoneEl?.hasPointerCapture(pointerId)) zoneEl.releasePointerCapture(pointerId);
    settle('grow', 0, GROW_OUT);
    settle('reachStart', 0, REACH_RELEASE);
    settle('reachEnd', 0, REACH_RELEASE);
    if (commit && moved) void commitScrub(scrubRatio);
    else if (!reducedMotion) {
      rig.set('returnOffset', scrubRatio - currentProgress);
      settle('returnOffset', 0, GROW_OUT);
    }
    scrubbing = false;
  }

  function scrubKey(event: KeyboardEvent) {
    if (!canPreview || !player) return;
    const next =
      event.key === 'ArrowRight'
        ? Math.min(effectiveDuration, displayedElapsed + KEY_STEP_SECONDS)
        : event.key === 'ArrowLeft'
          ? Math.max(0, displayedElapsed - KEY_STEP_SECONDS)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? Math.max(0, effectiveDuration - 0.1)
              : null;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    void commitScrub(effectiveDuration > 0 ? clampUnit(next / effectiveDuration) : 0);
  }

  function formatClock(totalSeconds: number) {
    const whole = Math.max(0, Math.floor(totalSeconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }
</script>

<svelte:document bind:visibilityState={visibility} />

<div class="now-playing">
  <LiquidGlassRenderer variant="card" {reducedMotion} stretch />
  <div class="meta-stack" class:is-expanded={expanded} lang={catalogLang(i18n.locale, song.name, song.artistName)}>
    <div class="meta" aria-hidden={expandable}>
      {#each LINES as line (line)}
        {@const text = catalogLabel(line === 'title' ? song.name : song.artistName)}
        {@const gliding = fits[line].overflow && !reducedMotion}
        <div
          class="lane is-{line}"
          class:is-overflowing={fits[line].overflow}
          style:height={expanded && wrapped[line] ? `${wrapped[line]}px` : undefined}
        >
          <p class="line" {@attach fitLine(line)}>
            <span class="run" style:column-gap={`${MARQUEE_GAP_PX}px`} bind:this={runs[line]}>
              <span class="copy">{text}</span>
              {#if gliding}
                <span class="copy" aria-hidden="true">{text}</span>
              {/if}
            </span>
          </p>
          {#if expandable}
            <span
              class="wrapped"
              bind:contentRect={null, measure[line]}
              {@attach node => fitReading(node, i18n.locale, '', line === 'title' ? 'title' : 'caption')}
            >{text}</span>
          {/if}
        </div>
      {/each}
    </div>
    {#if expandable}
      <button
        data-action="player-expand"
        type="button"
        class="meta-toggle"
        aria-label={`${catalogLabel(song.name)}, ${catalogLabel(song.artistName)}`}
        aria-expanded={expanded}
        data-interactive
        onclick={() => (expandedSong = expanded ? null : song.id)}
      >
        <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1 1.5L6 6.5L11 1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    {/if}
  </div>

  {#if hasPreviews}
    <div
      bind:this={zoneEl}
      class="scrubber"
      class:is-disabled={!canPreview}
      style:--progress={displayedProgress}
      role="slider"
      data-gesture="player-seek"
      tabindex={canPreview ? 0 : -1}
      aria-label={i18n.t('slide02.play')}
      aria-valuemin={0}
      aria-valuemax={totalClockSeconds}
      aria-valuenow={elapsedClockSeconds}
      aria-valuetext={`${formatClock(elapsedClockSeconds)} / ${formatClock(totalClockSeconds)}`}
      aria-disabled={!canPreview}
      data-interactive
      onpointerdown={scrubDown}
      onpointermove={scrubMove}
      onpointerup={scrubUp}
      {@attach interruptDrag(scrubEnd)}
      onkeydown={scrubKey}
    >
      <span bind:this={trackEl} use:measureTrack class="track" aria-hidden="true">
        <span class="fill"></span>
      </span>
      <span class="times" aria-hidden="true">
        <span><RollingNumber value={formatClock(elapsedClockSeconds)} order={elapsedClockSeconds} /></span>
        <span>−<RollingNumber value={formatClock(remainingClockSeconds)} order={remainingClockSeconds} /></span>
      </span>
    </div>
  {/if}

  <div class="transport" data-interactive>
    {#each controls as control (control.kind)}
      {#if control.kind === 'play' && !canPreview}
        <span class="rank tabular">#<RollingNumber value={song.rank} /></span>
      {:else}
        <button
          data-action={control.kind === 'play' ? (showsPause ? 'player-pause' : 'player-play') : `player-${control.kind}`}
          type="button"
          class="control is-{control.kind}"
          use:controlNode={control.kind}
          aria-label={control.label}
          aria-pressed={control.pressed}
          disabled={control.disabled}
          data-interactive
          onpointerdown={(event) => controlDown(event, control.kind)}
          onpointerup={() => controlUp(control.kind)}
          {@attach interruptDrag(() => controlLeave(control.kind))}
          onpointerenter={(event) => controlEnter(event, control.kind)}
          onpointerleave={() => controlLeave(control.kind)}
          onclick={(event) => controlClick(event, control.kind)}
        >
          <span class="halo" aria-hidden="true"></span>
          <svg class="glyph" viewBox={control.viewBox} aria-hidden="true">
            <path d={control.d} fill="currentColor" class:muted={control.kind === 'play' && showsPause} />
            {#if control.kind === 'play'}
              <path d={playPausePath(1)} fill="currentColor" class:muted={!showsPause} />
            {/if}
          </svg>
        </button>
      {/if}
    {/each}
  </div>
</div>

<style>
  .now-playing {
    --grow: 0;
    --np-font: -apple-system, BlinkMacSystemFont, 'SF Pro Text', var(--font-body);
    --np-secondary: color-mix(in srgb, currentColor 66%, transparent);
    --np-track: color-mix(in srgb, currentColor 16%, transparent);
    --np-halo: color-mix(in srgb, currentColor 12%, transparent);
    --np-inset: 18px;
    --np-edge-pad: 8px;
    --np-bleed: calc(var(--np-inset) - var(--np-edge-pad));
    position: relative;
    overflow: visible;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px var(--np-inset) 6px;
    border-radius: var(--radius-player);
    font-family: var(--np-font);
    color: var(--text-primary);
  }

  .meta-stack {
    display: grid;
    min-width: 0;
  }

  .meta-stack[lang="zh-Hant"] {
    font-family: var(--font-body);
  }

  .meta-toggle {
    isolation: isolate;
    position: relative;
    grid-area: 1 / 1;
    min-width: 0;
    padding: 0;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .meta-toggle svg {
    color: var(--np-secondary);
    position: absolute;
    top: 7px;
    right: 2px;
    transition: transform 220ms var(--ease-editorial);
  }

  @media (prefers-reduced-motion: reduce) {
    .lane,
    .line,
    .wrapped,
    .meta-toggle svg {
      transition: none;
    }
  }

  .is-expanded .meta-toggle svg {
    transform: rotate(180deg);
  }

  .meta {
    grid-area: 1 / 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .lane {
    --np-line: 22px;
    --np-ink: 3px;
    --np-tail: 16px;
    --np-tail-fade: 24px;
    position: relative;
    container: player-line / size;
    height: var(--np-line);
    min-height: var(--np-line);
    line-height: var(--np-line);
    margin-inline: calc(var(--np-bleed) * -1);
    overflow: clip;
  }

  .wrapped {
    position: absolute;
    inset: 0 calc(var(--np-bleed) + 22px) auto var(--np-bleed);
    visibility: hidden;
    overflow-wrap: anywhere;
  }

  .is-expanded .wrapped {
    visibility: visible;
  }

  .is-expanded .line {
    visibility: hidden;
  }

  @container player-line (height > 1lh) {
    .wrapped {
      visibility: visible;
    }

    .meta[aria-hidden="true"] .line {
      visibility: hidden;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .lane {
      transition: height 320ms cubic-bezier(0.32, 0.08, 0.22, 1);
    }
  }

  .line {
    display: block;
    box-sizing: border-box;
    height: calc(var(--np-line) + var(--np-ink) * 2);
    margin: calc(var(--np-ink) * -1) 0;
    padding: var(--np-ink) var(--np-bleed);
    overflow: hidden;
    font-size: 18px;
    line-height: var(--np-line);
    letter-spacing: -0.012em;
    white-space: nowrap;
  }

  .is-overflowing > .line {
    --np-mask: linear-gradient(
      to right,
      transparent 0,
      #000 var(--np-bleed),
      #000 calc(100% - var(--np-bleed) - var(--np-tail) - var(--np-tail-fade)),
      transparent calc(100% - var(--np-bleed) - var(--np-tail))
    );
    -webkit-mask-image: var(--np-mask);
    mask-image: var(--np-mask);
  }

  .run {
    display: flex;
    width: max-content;
  }

  .copy {
    flex: none;
  }

  .lane.is-title {
    font-weight: 600;
  }

  .lane.is-title :is(.line, .wrapped) {
    font-size: 17.5px;
    letter-spacing: -0.016em;
  }

  .lane.is-subtitle {
    font-weight: 400;
    color: var(--np-secondary);
  }

  .lane.is-subtitle :is(.line, .wrapped) {
    font-size: 15.5px;
    letter-spacing: -0.008em;
  }

  .scrubber {
    display: flex;
    flex-direction: column;
    margin-top: 6px;
    padding-top: 10px;
    cursor: pointer;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .scrubber.is-disabled {
    visibility: hidden;
  }

  .rank {
    justify-self: center;
    font: 500 17px var(--font-mono);
  }

  .scrubber:focus-visible {
    outline: none;
  }

  .scrubber:focus-visible .track::before {
    box-shadow: 0 0 0 2px var(--accent);
  }

  .track {
    position: relative;
    display: block;
    height: 12px;
  }

  .track::before,
  .fill {
    position: absolute;
    top: 50%;
    inset-inline: 0;
    height: 6px;
    border-radius: 999px;
    transform: translateY(-50%);
  }

  .track::before {
    content: '';
    background: var(--np-track);
    box-shadow:
      inset 0 0.5px 1px rgba(0, 0, 0, 0.22),
      inset 0 -0.5px 0 rgba(255, 255, 255, 0.14);
  }

  :global([data-surface='light']) .track::before {
    box-shadow:
      inset 0 0.5px 1px rgba(0, 0, 0, 0.10),
      inset 0 -0.5px 0 rgba(255, 255, 255, 0.65);
  }

  .fill {
    overflow: hidden;
    pointer-events: none;
  }

  .fill::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: currentColor;
    opacity: calc(0.78 + var(--grow) * 0.22);
    transform: scaleX(var(--progress));
    transform-origin: left center;
  }

  .times {
    display: flex;
    justify-content: space-between;
    padding-top: 4px;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.012em;
    opacity: calc(0.64 + var(--grow) * 0.32);
    transform: translateY(calc(var(--grow) * 2.5px));
    pointer-events: none;
  }

  .transport {
    display: grid;
    grid-template-columns: repeat(3, 80px);
    justify-content: center;
    align-items: center;
    height: 62px;
    margin-top: 2px;
  }

  .control {
    isolation: isolate;
    --direction: 1;
    --press-scale: 1;
    --halo: 0;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    justify-self: center;
    width: 56px;
    height: 56px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: opacity 220ms ease;
  }

  .control.is-play {
    width: 64px;
    height: 64px;
  }

  .halo {
    position: absolute;
    inset: 4px;
    border-radius: 50%;
    background: var(--np-halo);
    opacity: var(--halo);
    transform: scale(calc(0.66 + var(--halo) * 0.34));
    pointer-events: none;
  }

  .glyph {
    position: relative;
    display: block;
    width: 32px;
    height: 20px;
    overflow: visible;
    transform: scale(calc(var(--direction) * var(--press-scale)), var(--press-scale));
  }

  .is-play .glyph {
    width: 38px;
    height: 26px;
  }

  .control.is-back {
    --direction: -1;
  }

  .glyph path {
    transition: opacity 120ms ease;
  }

  .glyph path.muted {
    opacity: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .glyph path {
      transition: none;
    }
  }

  .control.is-play .glyph {
    width: 34px;
    height: 34px;
  }

  .control:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .control:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  @media (max-height: 700px) {
    .now-playing {
      --np-inset: 16px;
      padding: 12px var(--np-inset) 2px;
    }

    .lane {
      --np-line: 20px;
    }

    .line {
      font-size: 16px;
    }

    .scrubber {
      margin-top: 2px;
    }

    .transport {
      height: 58px;
    }

    .control {
      width: 54px;
      height: 54px;
    }

    .control.is-play {
      width: 58px;
      height: 58px;
    }
  }
  @media (max-height: 600px) and (max-width: 719px) {
    .now-playing { padding-top: 8px; }
    .scrubber { padding-top: 4px; }
    .transport { height: 48px; }
    .control, .control.is-play { width: 44px; height: 44px; }
  }
</style>
