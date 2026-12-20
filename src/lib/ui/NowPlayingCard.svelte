<script lang="ts">
  import { fitReading } from './reading-layout';
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { PreviewPlayerSnapshot, RankedSong } from '../types';
  import { PREVIEW_SECONDS, isPlaybackEngaged, type PreviewPlayerController } from '../audio/preview-player';
  import { createSpringRig, type SpringTuning } from '../motion/spring-rig';
  import { liquidGlass } from './liquid-glass';
  import CrystalGlass from './CrystalGlass.svelte';
  import { PLAY_PAUSE_VIEWBOX, SKIP_VIEWBOX, playPausePath, skipPath } from './transport-glyphs';
  import { i18n } from '../i18n/store.svelte';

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
  type MotionKey = 'grow' | 'reachStart' | 'reachEnd' | 'pause' | 'back' | 'forward' | `press-${Control}` | `hover-${Control}`;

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
  const MORPH: SpringTuning = { dampingRatio: 0.8, response: 0.34 };
  const SKIP: SpringTuning = { dampingRatio: 0.9, response: 0.48 };
  const REACH_LIMIT = 12;
  const DRAG_SLOP = 3;
  const KEY_STEP_SECONDS = 5;
  const HOVER_HALO = 0.55;
  const LINES: readonly Line[] = ['title', 'subtitle'];
  const MARQUEE_HOLD_MS = 2500;
  const MARQUEE_PX_PER_SECOND = 30;
  const MARQUEE_GAP_PX = 40;
  const META_IN_MS = 200;
  const META_IN_DELAY_MS = 60;
  const META_OUT_MS = 120;

  let zoneEl = $state<HTMLElement>();
  let trackEl = $state<HTMLElement>();
  let scrub: Scrub | null = null;
  let scrubbing = $state(false);
  let scrubRatio = $state(0);
  let pendingScrub = $state<{ songId: string; ratio: number } | null>(null);
  let fits = $state<Record<Line, LineFit>>({
    title: { overflow: false, distance: 0 },
    subtitle: { overflow: false, distance: 0 },
  });
  let expandedSong = $state<string | null>(null);
  const expandable = $derived(fits.title.overflow || fits.subtitle.overflow);
  const expanded = $derived(expandable && expandedSong === song.id);
  let runs = $state<Record<Line, HTMLElement | null>>({ title: null, subtitle: null });

  const isTrackActive = $derived(snapshot.activeSongId === song.id);
  const isPlaying = $derived(isTrackActive && snapshot.isPlaying);
  const showsPause = $derived(isPlaybackEngaged(snapshot));

  let motion = $state<Record<MotionKey, number>>({
    grow: 0,
    reachStart: 0,
    reachEnd: 0,
    pause: untrack(() => (showsPause ? 1 : 0)),
    back: 0,
    forward: 0,
    'press-back': 0,
    'press-play': 0,
    'press-forward': 0,
    'hover-back': 0,
    'hover-play': 0,
    'hover-forward': 0,
  });

  const rig = createSpringRig<MotionKey>(untrack(() => ({ ...motion })), (values) => (motion = values));

  const effectiveDuration = $derived(isTrackActive && snapshot.duration > 0 ? snapshot.duration : PREVIEW_SECONDS);
  const holding = $derived(pendingScrub?.songId === song.id);
  const playbackProgress = $derived(
    isTrackActive && effectiveDuration > 0 ? clampUnit(snapshot.currentTime / effectiveDuration) : 0,
  );
  const displayedProgress = $derived(
    scrubbing ? scrubRatio : holding && pendingScrub ? pendingScrub.ratio : playbackProgress,
  );
  const displayedElapsed = $derived(
    scrubbing || holding
      ? displayedProgress * effectiveDuration
      : isTrackActive
        ? Math.min(effectiveDuration, Math.max(0, snapshot.currentTime))
        : 0,
  );
  const totalClockSeconds = $derived(Math.max(1, Math.round(effectiveDuration)));
  const elapsedClockSeconds = $derived(Math.min(totalClockSeconds, Math.max(0, Math.floor(displayedElapsed))));
  const remainingClockSeconds = $derived(Math.max(0, totalClockSeconds - elapsedClockSeconds));

  const scrubberStyle = $derived.by(() => {
    const grow = Math.max(0, motion.grow);
    const start = Math.max(0, motion.reachStart);
    const end = Math.max(0, motion.reachEnd);
    return [
      `--track-height: ${((6 + grow * 4.5) * (1 - (start + end) * 0.011)).toFixed(3)}px`,
      `--track-start: ${(-(grow * 3) - start).toFixed(3)}px`,
      `--track-end: ${(-(grow * 3) - end).toFixed(3)}px`,
      `--progress: ${displayedProgress.toFixed(4)}`,
      `--grow: ${Math.min(1, grow).toFixed(4)}`,
    ].join('; ');
  });

  const morph = $derived(Math.min(1, Math.max(0, motion.pause)));

  const controls = $derived([
    {
      kind: 'back' as const,
      label: i18n.t('slide01.prev'),
      disabled: !hasPrevious,
      viewBox: SKIP_VIEWBOX,
      d: skipPath(motion.back),
      pressed: undefined,
      scale: 1,
    },
    {
      kind: 'play' as const,
      label: i18n.t(showsPause ? 'slide02.pause' : 'slide02.play'),
      disabled: !canPreview,
      viewBox: PLAY_PAUSE_VIEWBOX,
      d: playPausePath(morph),
      pressed: showsPause,
      scale: 1 - Math.sin(morph * Math.PI) * 0.06,
    },
    {
      kind: 'forward' as const,
      label: i18n.t('slide01.next'),
      disabled: !hasNext,
      viewBox: SKIP_VIEWBOX,
      d: skipPath(motion.forward),
      pressed: undefined,
      scale: 1,
    },
  ]);

  $effect(() => {
    const target = showsPause ? 1 : 0;
    untrack(() => settle('pause', target, MORPH));
  });

  $effect(() => () => rig.destroy());

  $effect(() => {
    const owner = song.id;
    if (reducedMotion || expanded || typeof document === 'undefined') return;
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
    return () => {
      const halt = () => animations.forEach((animation) => animation.cancel());
      if (untrack(() => song.id) === owner) halt();
      else setTimeout(halt, META_OUT_MS + 40);
    };
  });

  function fitLine(line: Line) {
    return (viewport: HTMLElement) => {
      const owner = untrack(() => song.id);
      const copy = viewport.querySelector<HTMLElement>('.copy');
      if (!copy || typeof ResizeObserver === 'undefined') return;
      const sizes = { available: 0, content: 0 };
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === viewport) sizes.available = entry.contentRect.width;
          else sizes.content = entry.contentRect.width;
        }
        if (untrack(() => song.id) !== owner || sizes.available <= 0) return;
        const overflow = sizes.content > sizes.available + 0.5;
        const distance = overflow ? sizes.content + MARQUEE_GAP_PX : 0;
        const current = untrack(() => fits[line]);
        if (current.overflow !== overflow || Math.abs(current.distance - distance) > 0.25) {
          fits[line] = { overflow, distance };
        }
      });
      observer.observe(viewport);
      observer.observe(copy);
      return () => observer.disconnect();
    };
  }

  function settle(key: MotionKey, target: number, tuning: SpringTuning) {
    if (reducedMotion) rig.set(key, target);
    else rig.to(key, target, tuning);
  }

  function clampUnit(value: number) {
    return Math.min(1, Math.max(0, value));
  }

  function reach(distance: number) {
    return REACH_LIMIT * (1 - 1 / ((distance * 0.55) / REACH_LIMIT + 1));
  }

  function controlStyle(kind: Control, scale: number) {
    const press = motion[`press-${kind}`];
    const halo = Math.max(press, motion[`hover-${kind}`] * HOVER_HALO);
    const shrink = 1 - press * 0.16;
    return [
      `--halo: ${Math.max(0, halo).toFixed(4)}`,
      `--halo-scale: ${(0.66 + Math.max(0, halo) * 0.34).toFixed(4)}`,
      `--glyph-x: ${(shrink * scale * (kind === 'back' ? -1 : 1)).toFixed(4)}`,
      `--glyph-y: ${(shrink * scale).toFixed(4)}`,
    ].join('; ');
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
    if (!reducedMotion) rig.to(kind, Math.round(rig.target(kind)) + 1, SKIP);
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
    if (!canPreview || !player || !zoneEl) return;
    const absolute = event.pointerType === 'mouse';
    scrub = {
      pointerId: event.pointerId,
      originX: event.clientX,
      origin: absolute ? ratioAt(event.clientX) : displayedProgress,
      width: Math.max(1, trackEl?.getBoundingClientRect().width ?? 1),
      moved: absolute,
    };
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

  function scrubEnd(event: PointerEvent, commit: boolean) {
    if (!scrub || scrub.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const moved = scrub.moved;
    scrub = null;
    if (zoneEl?.hasPointerCapture(event.pointerId)) zoneEl.releasePointerCapture(event.pointerId);
    settle('grow', 0, GROW_OUT);
    settle('reachStart', 0, REACH_RELEASE);
    settle('reachEnd', 0, REACH_RELEASE);
    if (commit && moved) void commitScrub(scrubRatio);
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

<div class="now-playing" use:liquidGlass={{ variant: 'card', radius: 22 }}>
  <CrystalGlass
    artworkUrl={song.artwork.url}
    sourceBg={song.artwork.bgColor}
    accentColor={song.artwork.textColor2}
    secondaryColor={song.artwork.textColor1}
    radius={22}
    {reducedMotion}
  />
  <div class="meta-stack" class:is-expanded={expanded}>
    {#key song.id}
      <div
        class="meta"
        aria-hidden={expandable}
        in:fade={{ duration: reducedMotion ? 0 : META_IN_MS, delay: reducedMotion ? 0 : META_IN_DELAY_MS }}
        out:fade={{ duration: reducedMotion ? 0 : META_OUT_MS }}
      >
        {#each LINES as line (line)}
          {@const text = line === 'title' ? song.name : song.artistName}
          {@const gliding = fits[line].overflow && !reducedMotion}
          <div class="lane is-{line}" class:is-overflowing={fits[line].overflow}>
            <p class="line" {@attach fitLine(line)}>
              <span class="run" style:column-gap={`${MARQUEE_GAP_PX}px`} bind:this={runs[line]}>
                <span class="copy">{text}</span>
                {#if gliding}
                  <span class="copy" aria-hidden="true">{text}</span>
                {/if}
              </span>
            </p>
          </div>
        {/each}
      </div>
    {/key}
    {#if expandable}
      <button
        data-action="player-expand"
        type="button"
        class="meta-toggle"
        aria-label={`${song.name}, ${song.artistName}`}
        aria-expanded={expanded}
        data-interactive
        onclick={() => (expandedSong = expanded ? null : song.id)}
      >
        {#if expanded}
          <strong {@attach node => fitReading(node, i18n.locale, '', 'title')}>{song.name}</strong>
          <span {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{song.artistName}</span>
        {/if}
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
      style={scrubberStyle}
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
      onpointerup={(event) => scrubEnd(event, true)}
      onpointercancel={(event) => scrubEnd(event, false)}
      onkeydown={scrubKey}
    >
      <span bind:this={trackEl} class="track" aria-hidden="true">
        <span class="fill"></span>
      </span>
      <span class="times" aria-hidden="true">
        <span>{formatClock(elapsedClockSeconds)}</span>
        <span>−{formatClock(remainingClockSeconds)}</span>
      </span>
    </div>
  {/if}

  <div class="transport" data-interactive>
    {#each controls as control (control.kind)}
      {#if control.kind === 'play' && !canPreview}
        <span class="rank tabular">#{song.rank}</span>
      {:else}
        <button
          data-action={control.kind === 'play' ? (showsPause ? 'player-pause' : 'player-play') : `player-${control.kind}`}
          type="button"
          class="control is-{control.kind}"
          style={controlStyle(control.kind, control.scale)}
          aria-label={control.label}
          aria-pressed={control.pressed}
          disabled={control.disabled}
          data-interactive
          onpointerdown={(event) => controlDown(event, control.kind)}
          onpointerup={() => controlUp(control.kind)}
          onpointercancel={() => controlUp(control.kind)}
          onpointerenter={(event) => controlEnter(event, control.kind)}
          onpointerleave={() => controlLeave(control.kind)}
          onclick={(event) => controlClick(event, control.kind)}
        >
          <span class="halo" aria-hidden="true"></span>
          <svg class="glyph" viewBox={control.viewBox} aria-hidden="true">
            <path d={control.d} fill="currentColor" />
          </svg>
        </button>
      {/if}
    {/each}
  </div>
</div>

<style>
  .now-playing {
    --np-font: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', 'PingFang SC', 'Hiragino Sans GB',
      'Microsoft YaHei', 'Noto Sans CJK SC', 'Noto Sans SC', sans-serif;
    --np-secondary: color-mix(in srgb, var(--text-primary) 66%, transparent);
    --np-track: color-mix(in srgb, var(--text-primary) 16%, transparent);
    --np-halo: color-mix(in srgb, var(--text-primary) 12%, transparent);
    --np-inset: 18px;
    --np-edge-pad: 8px;
    --np-bleed: calc(var(--np-inset) - var(--np-edge-pad));
    position: relative;
    overflow: visible;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px var(--np-inset) 6px;
    border-radius: 22px;
    font-family: var(--np-font);
    color: var(--text-primary);
  }

  .meta-stack {
    display: grid;
    min-width: 0;
  }

  .meta-toggle {
    position: relative;
    grid-area: 1 / 1;
    min-width: 0;
    padding: 0 22px 0 0;
    color: var(--np-secondary);
    background: none;
    border: 0;
    font: inherit;
    line-height: 1.4;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  .meta-toggle svg {
    position: absolute;
    top: 7px;
    right: 0;
  }

  .is-expanded .meta-toggle svg {
    transform: rotate(180deg);
  }

  .meta-toggle strong {
    display: block;
    font-size: 16px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .is-expanded .meta {
    visibility: hidden;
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
    margin-inline: calc(var(--np-bleed) * -1);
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
    color: var(--text-primary);
  }

  .lane.is-title .line {
    font-size: 17.5px;
    letter-spacing: -0.016em;
  }

  .lane.is-subtitle {
    font-weight: 400;
    color: var(--np-secondary);
  }

  .lane.is-subtitle .line {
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
    left: var(--track-start);
    right: var(--track-end);
    height: var(--track-height);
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
    background: var(--text-primary);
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
    color: var(--text-primary);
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
    color: var(--text-primary);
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
    box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--text-primary) 12%, transparent);
    opacity: var(--halo);
    transform: scale(var(--halo-scale));
    pointer-events: none;
  }

  .glyph {
    position: relative;
    display: block;
    width: 32px;
    height: 20px;
    overflow: visible;
    transform: scale(var(--glyph-x), var(--glyph-y));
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
</style>
