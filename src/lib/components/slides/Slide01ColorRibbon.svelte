<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import { artworkThumb } from '../../api/apple-artwork';
  import { lightweightReport } from '../../report-recovery';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { annualMinutes } from '../../listening-insights';
  import { buildColorRibbon, ribbonGradient, ribbonSongStops } from '../../analytics';
  import { createSpringRig } from '../../motion/spring-rig';
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import type { PreviewPlayerSnapshot, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { PREVIEW_SECONDS, isPlaybackEngaged, type PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { CRATE_RADIUS, crateSlotStyle, sleeveSize } from '../../cover-geometry';
  import { observeReducedMotion } from '../../motion/transition';
  import { heroCover } from '../../motion/ribbon-drop';
  import {
    attachScrollController,
    type ScrollControllerHandle,
    type ScrollControllerSample,
  } from '../../motion/promotion';
  import { lumaOfHex } from '../../ui/glass-lighting';
  import LiquidGlassRenderer from '../../ui/LiquidGlassRenderer.svelte';
  import NowPlayingCard from '../../ui/NowPlayingCard.svelte';
  import { i18n } from '../../i18n/store.svelte';
  import type { MessageKey } from '../../i18n';
  import { usePagePoster } from '../../poster/page';
  import { colorRibbonPoster } from '../../poster/pages/library';

  interface Props {
    report: ReplayReport;
    entryOpen?: boolean;
    player?: PreviewPlayerController;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, player, entryOpen = false, onTintOverride }: Props = $props();

  const PX_PER_RECORD = 38;
  const compact = lightweightReport();
  const radius = compact ? 2 : CRATE_RADIUS;
  const coverPixels = compact ? 384 : typeof window !== 'undefined' && window.innerWidth >= 720 ? 864 : 640;
  const CLAIM_PX = 5;
  const VELOCITY_WINDOW_MS = 90;
  const FRICTION_MS = 220;
  const MAX_FLING = 8;
  const FOLLOW = { dampingRatio: 1, response: 0.13 };
  const EDGE_RESISTANCE = 0.3;
  const coarsePointer = new MediaQuery('(pointer: coarse)');

  type Mood = ReplayReport['portrait']['light']['paletteMood'] | 'shelf';

  interface Stripe {
    song: RankedSong;
    hex: string;
  }

  type MoveSample = Pick<PointerEvent, 'clientX' | 'clientY' | 'timeStamp' | 'pointerId'>;

  interface Drag {
    pointerId: number;
    startX: number;
    startY: number;
    startTarget: number;
    claimed: boolean;
    samples: Array<{ t: number; pos: number }>;
  }

  let crateCtrlEl = $state<HTMLElement>();
  let rail = $state<HTMLElement>();
  let thumb: HTMLElement;
  let viewportWidth = $state(390);
  let stageWidth = $state(390);
  let stageHeight = $state(844);
  const initialIndex = untrack(() => report.ribbonFocusIndex);
  let displayPos = initialIndex;
  let windowStart = $state(initialIndex);
  let windowEnd = $state(initialIndex);
  let center = $state(initialIndex);
  const records = new Map<number, HTMLElement>();
  let reducedMotion = $state(false);
  let visibility = $state<DocumentVisibilityState>('visible');
  let dragging = $state(false);
  let railActive = $state(false);
  let restIndex = $state(initialIndex);
  let tintIndex = $state(initialIndex);
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: PREVIEW_SECONDS,
    mode: 'idle',
    amplitude: 0,
  });
  let controller: ScrollControllerHandle | null = null;
  let drag: Drag | null = null;
  let railPointer: number | null = null;
  let destination = $state<number | null>(null);
  let railBounds: DOMRect | undefined;
  let targetPos = initialIndex;

  const sleeve = $derived(sleeveSize(viewportWidth, stageHeight, stageWidth));
  const portrait = $derived(report.portrait);
  const stripes = $derived<Stripe[]>(
    portrait.tracks.map((song) => ({
      song,
      hex: normalizeHex(song.artwork.bgColor),
    })),
  );
  const last = $derived(Math.max(0, stripes.length - 1));
  const cursor = $derived(destination ?? (dragging ? center : restIndex));
  const active = $derived<Stripe | undefined>(stripes[center]);
  const visible = $derived.by(() => {
    const list: number[] = [];
    for (let index = Math.max(0, windowStart - radius); index <= Math.min(last, windowEnd + radius); index += 1) {
      list.push(index);
    }
    return list;
  });
  const bands = $derived(buildColorRibbon(portrait.tracks));
  const stops = $derived(ribbonSongStops(bands));
  const rankIndex = $derived(new Map(stripes.map(({ song }, index) => [song.rank, index])));
  const railGradient = $derived(ribbonGradient(bands) ?? 'none');
  const thumbLight = $derived(0.6 + 0.4 * (lumaOfHex(active?.hex ?? '') ?? 0));
  const selectedStop = $derived(stops.find(stop => stop.rank === active?.song.rank));
  const focusedSong = $derived(stripes[Math.min(last, Math.max(0, tintIndex))]?.song);
  const palette = $derived(focusedSong ? buildSlidePalette(focusedSong.artwork) : null);
  const totalMinutes = $derived(annualMinutes(report));
  const minuteUnit = $derived(i18n.t(totalMinutes === 1 ? 'slide01.heroSingleUnit' : 'slide01.heroUnit'));
  const minutes = $derived(totalMinutes === undefined ? undefined : i18n.number(totalMinutes));
  const mood = $derived<Mood>(portrait.light.validRanks.length ? portrait.light.paletteMood : 'shelf');

  const MOOD_KEYS: Record<Mood, [MessageKey, MessageKey]> = {
    shelf: ['slide01.shelfA', 'slide01.shelfB'],
    muted: ['slide01.moodMutedA', 'slide01.moodMutedB'],
    dark: ['slide01.moodDarkA', 'slide01.moodDarkB'],
    light: ['slide01.moodLightA', 'slide01.moodLightB'],
    warm: ['slide01.moodWarmA', 'slide01.moodWarmB'],
    cool: ['slide01.moodCoolA', 'slide01.moodCoolB'],
    balanced: ['slide01.moodBalancedA', 'slide01.moodBalancedB'],
  };

  const words = $derived(MOOD_KEYS[mood].map((key) => i18n.t(key)));
  const canPreview = $derived(canPreviewSong(active?.song));
  const hasPreviews = $derived(stripes.some(({ song }) => canPreviewSong(song)));

  usePagePoster('color-ribbon', page => {
    const story = { tracks: portrait.tracks, center, bands, minutes, minuteUnit, words };
    colorRibbonPoster(page, story);
    if (story.tracks.length > 1) return { kind: 'color-ribbon', ...story };
  });

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  $effect(() => player?.subscribe((next) => (snapshot = next)));

  $effect(() => { onTintOverride?.(palette); });

  $effect(() => {
    const surface = crateCtrlEl;
    if (!surface || coarsePointer.current || visibility === 'hidden') return;
    const handle = attachScrollController(surface, {
      mode: 'dial',
      axis: 'x',
      itemCount: untrack(() => stripes.length),
      itemExtent: PX_PER_RECORD,
      initialIndex: untrack(() => center),
      rubberBand: true,
      snap: true,
      dprScale: true,
      onSample: followSample,
      onSettle: settleSample,
      onTap: tapAt,
    });
    controller = handle;
    return () => {
      handle.destroy();
      if (controller === handle) controller = null;
    };
  });

  $effect(() => {
    const itemCount = stripes.length;
    untrack(() => controller?.update({ itemCount }));
  });

  $effect(() => () => {
    rig.destroy();
    onTintOverride?.(null);
  });

  function clamp(value: number) {
    return Math.min(last, Math.max(0, value));
  }

  function resist(value: number) {
    if (value < 0) return value * EDGE_RESISTANCE;
    if (value > last) return last + (value - last) * EDGE_RESISTANCE;
    return value;
  }

  const rig = createSpringRig({ position: initialIndex, share: 0, pulse: 0 }, ({ position, share, pulse }) => {
    if (position !== displayPos) {
      const first = Math.floor(Math.min(displayPos, position)) - radius;
      const end = Math.ceil(Math.max(displayPos, position)) + radius;
      displayPos = position;
      for (let index = first; index <= end; index++) {
        const node = records.get(index);
        if (node) node.style.cssText = crateSlotStyle(index - position);
      }
      if (position === targetPos) {
        windowStart = center;
        windowEnd = center;
        if (!dragging && restIndex === position) tintIndex = restIndex;
      }
    }
    if (thumb) {
      const lift = Math.min(1, pulse);
      thumb.style.transform = `translate3d(${share * 100}%, 0, 0) scale(${1 + 0.34 * lift}, ${1 + 0.18 * lift})`;
    }
  });

  $effect(() => {
    if (visibility !== 'hidden') return;
    untrack(() => {
      rig.destroy();
      rig.set('pulse', 0);
      rig.set('position', rig.target('position'));
      rig.set('share', rig.target('share'));
    });
  });

  function recordNode(node: HTMLElement, index: number) {
    records.set(index, node);
    node.style.cssText = crateSlotStyle(index - displayPos);
    return { destroy() { records.delete(index); } };
  }

  function aim(value: number) {
    targetPos = value;
    center = clamp(Math.round(value));
    windowStart = Math.min(center, clamp(Math.round(displayPos)));
    windowEnd = Math.max(center, clamp(Math.round(displayPos)));
    if (reducedMotion || visibility === 'hidden') rig.set('position', value);
    else rig.to('position', value, FOLLOW);
  }

  function moveThumb(share: number) {
    if (reducedMotion || visibility === 'hidden') {
      rig.set('pulse', 0);
      rig.set('share', share);
      return;
    }
    const previous = rig.target('share');
    const distance = Math.abs(previous - share);
    if (!railActive && previous > 0 && distance > 0 && distance < 0.04) {
      rig.kick('pulse', 40, { dampingRatio: 1, response: 0.36 });
    }
    rig.to('share', share, FOLLOW);
  }

  $effect(() => {
    if (selectedStop && !railActive) moveThumb((selectedStop.start + selectedStop.end) / 2);
  });

  function browse(index: number) {
    const goal = glide(index);
    if (controller) carryPlayback(goal);
  }

  function glide(index: number) {
    const goal = clamp(Math.round(index));
    destination = goal;
    if (controller) controller.scrollToIndex(goal, !reducedMotion);
    else settleAt(goal);
    return goal;
  }

  function settleAt(index: number) {
    restIndex = clamp(Math.round(index));
    destination = null;
    dragging = false;
    aim(restIndex);
    if (displayPos === restIndex) tintIndex = restIndex;
    carryPlayback(restIndex);
  }

  function carryPlayback(index: number) {
    const song = stripes[index]?.song;
    if (!player || !song || !isPlaybackEngaged(snapshot) || snapshot.activeSongId === song.id) return;
    if (canPreviewSong(song)) void player.toggle(song);
    else player.stop();
  }

  function ownsLocalGesture() {
    return railPointer !== null || drag?.claimed === true;
  }

  function followSample(sample: ScrollControllerSample) {
    if (ownsLocalGesture()) return;
    if (sample.pressed) destination = null;
    const live = sample.pressed || sample.coasting;
    aim(sample.index);
    dragging = live;
  }

  function settleSample(sample: ScrollControllerSample) {
    if (ownsLocalGesture()) return;
    settleAt(sample.index);
  }

  function tapAt(clientX: number) {
    const bounds = crateCtrlEl?.getBoundingClientRect();
    if (!bounds) return;
    const offset = clientX - (bounds.left + bounds.width / 2);
    if (Math.abs(offset) <= sleeve / 2) return;
    browse(cursor + Math.sign(offset));
  }

  function controllerOwnsGesture() {
    return controller?.getSample().pressed === true;
  }

  function syncController(pos: number) {
    controller?.scrollToOffset(pos * PX_PER_RECORD, 0, false);
  }

  function releaseVelocity(samples: Drag['samples']) {
    const latest = samples[samples.length - 1];
    const first = samples.find((sample) => latest.t - sample.t <= VELOCITY_WINDOW_MS) ?? latest;
    const elapsed = latest.t - first.t;
    return elapsed > 0 ? (latest.pos - first.pos) / elapsed : 0;
  }

  function abandonDrag(pointerId: number) {
    drag = null;
    if (crateCtrlEl?.hasPointerCapture(pointerId)) crateCtrlEl.releasePointerCapture(pointerId);
  }

  function canStartDrag(event: PointerEvent) {
    if (event.pointerType === 'touch' && !event.isPrimary) return false;
    return event.button === 0 && !drag?.claimed && railPointer === null;
  }

  function surfaceDown(event: PointerEvent) {
    event.stopPropagation();
    if (!canStartDrag(event) || controllerOwnsGesture()) return;
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTarget: targetPos,
      claimed: false,
      samples: [],
    };
  }

  function surfaceMove(event: MoveSample) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (controllerOwnsGesture()) {
      abandonDrag(event.pointerId);
      return;
    }
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.claimed) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= CLAIM_PX) return;
      if (Math.abs(dx) < Math.abs(dy)) {
        drag = null;
        return;
      }
      drag.claimed = true;
      destination = null;
      drag.startTarget = displayPos;
      drag.startX += Math.sign(dx) * CLAIM_PX;
      dragging = true;
      crateCtrlEl?.setPointerCapture(event.pointerId);
    }
    const next = resist(drag.startTarget - (event.clientX - drag.startX) / PX_PER_RECORD);
    drag.samples.push({ t: event.timeStamp, pos: next });
    if (drag.samples.length > 16) drag.samples.shift();
    syncController(next);
    aim(next);
  }

  function surfaceUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    abandonDrag(event.pointerId);
    if (controllerOwnsGesture()) return;
    if (finished.claimed) {
      finished.samples.push({ t: event.timeStamp, pos: targetPos });
      const fling = Math.max(-MAX_FLING, Math.min(MAX_FLING, releaseVelocity(finished.samples) * FRICTION_MS));
      browse(targetPos + fling);
      return;
    }
    tapAt(event.clientX);
  }

  function surfaceCancel(pointerId: number) {
    if (!drag || pointerId !== drag.pointerId) return;
    const claimed = drag.claimed;
    abandonDrag(pointerId);
    if (claimed && !controllerOwnsGesture()) browse(restIndex);
  }

  function railAt(event: MoveSample) {
    if (!railBounds?.width) return;
    const share = Math.max(0, Math.min(1, (event.clientX - railBounds.left) / railBounds.width));
    const stop = stops.find(item => share < item.end) ?? stops.at(-1);
    const index = stop && rankIndex.get(stop.rank);
    if (index === undefined) return;
    moveThumb(share);
    if (index !== targetPos) {
      syncController(index);
      aim(index);
    }
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    if (!canStartDrag(event)) return;
    dragging = true;
    destination = null;
    railActive = true;
    rig.set('pulse', 0);
    railPointer = event.pointerId;
    railBounds = rail?.getBoundingClientRect();
    rail?.setPointerCapture(event.pointerId);
    railAt(event);
  }

  function railMove(event: MoveSample) {
    if (railPointer === event.pointerId) railAt(event);
  }

  function finishRail(pointerId: number, commit = false) {
    if (railPointer !== pointerId) return;
    const landing = commit ? Math.round(targetPos) : restIndex;
    syncController(landing);
    railPointer = null;
    railActive = false;
    settleAt(landing);
  }

  function key(event: KeyboardEvent) {
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowRight'
            ? cursor + 1
            : event.key === 'ArrowLeft'
              ? cursor - 1
              : null;
    if (index === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) glide(index);
    else browse(index);
  }

  function scrubMoves(move: (sample: MoveSample) => void, pointer: () => number | null) {
    return (node: HTMLElement) => {
      let touchId: number | undefined;
      const start = (event: TouchEvent) => {
        if (event.touches.length === 1) touchId = event.touches[0].identifier;
      };
      const touch = (event: TouchEvent) => {
        const pointerId = pointer();
        if (pointerId === null) return;
        const point = Array.from(event.changedTouches).find(point => point.identifier === touchId);
        if (point) move({ pointerId, clientX: point.clientX, clientY: point.clientY, timeStamp: event.timeStamp });
      };
      const mouseOrPen = (event: PointerEvent) => {
        if (event.pointerType !== 'touch' || touchId === undefined) move(event);
      };
      node.addEventListener('touchstart', start, { passive: true });
      node.addEventListener('touchmove', touch, { passive: true });
      node.addEventListener('pointermove', mouseOrPen, { passive: true });
      return () => {
        node.removeEventListener('touchstart', start);
        node.removeEventListener('touchmove', touch);
        node.removeEventListener('pointermove', mouseOrPen);
      };
    };
  }

  const coverMoves = scrubMoves(surfaceMove, () => drag?.pointerId ?? null);
  const railMoves = scrubMoves(railMove, () => railPointer);

  function canPreviewSong(song: RankedSong | undefined) {
    return Boolean(
      player &&
        song &&
        ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(song.previewUrl)),
    );
  }

  function stepTrack(delta: -1 | 1) {
    browse(cursor + delta);
  }

</script>

<svelte:document bind:visibilityState={visibility} />
<svelte:window bind:innerHeight={stageHeight} bind:innerWidth={viewportWidth} />

<article class="slide" data-locale={i18n.locale}>
  <header class="copy">
    {#if minutes !== undefined}
      <h1 class="time">
        <span class="lead">{i18n.t('slide01.heroLead')}</span>
        <span class="amount">
          <strong class="minutes"><RollingNumber value={minutes} from={0} paused={entryOpen} proportional /></strong>
          <span class="unit">{minuteUnit}</span>
        </span>
      </h1>
    {:else}
      <h1 class="mood" style:--characters={Math.max(...words.map(word => [...word].length))}>
        <span>{words[0]}</span>
        <span>{words[1]}</span>
      </h1>
    {/if}
  </header>

  <div
    class="crate"
    class:is-dragging={dragging}
    role="slider"
    data-gesture="ribbon-dial"
    tabindex="0"
    aria-label={i18n.t('chapter.color-ribbon')}
    aria-valuemin={1}
    aria-valuemax={stripes.length}
    aria-valuenow={center + 1}
    aria-valuetext={active ? `#${active.song.rank} ${catalogLabel([active.song.name, active.song.artistName].filter(Boolean).join(', '))}` : ''}
    data-interactive
    bind:clientWidth={stageWidth}
    style={`--sleeve: ${sleeve}px; --spotlight: ${active?.hex ?? 'var(--accent)'}`}
    onclick={(event) => {
      if (event.target instanceof Element && event.target.hasAttribute('data-page-swipe')) tapAt(event.clientX);
    }}
    onkeydown={key}
  >
    <div class="spotlight" aria-hidden="true"></div>
    <div class="bin" aria-hidden="true"></div>
    <div class="row">
      {#each visible as index (stripes[index].song.id)}
        {@const stripe = stripes[index]}
        <div
          class="record"
          class:is-center={index === center}
          data-index={index}
          use:recordNode={index}
        >
          <span class="disc" style={`--label: ${stripe.hex}`}></span>
          <span class="sleeve-shadow" aria-hidden="true"></span>
          <span
            class="sleeve"
            style={`background: ${stripe.hex}`}
            use:heroCover={{
              key: stripe.song.artwork.url,
              artworkUrl: stripe.song.artwork.url,
              rank: stripe.song.rank,
              total: stripes.length,
              hex: stripe.hex,
              disabled: index !== center,
            }}
          >
            <img
              data-glass-emitter={Math.abs(index - center) <= 1 ? '' : undefined}
              data-artwork-color={stripe.hex}
              src={artworkThumb(stripe.song.artwork.url, coverPixels)}
              fetchpriority={index === center ? 'high' : 'low'}
              alt=""
              width={sleeve}
              height={sleeve}
              decoding="async"
              draggable="false"
            />
            <SleeveGlass active={index === center} />
            <span class="shade"></span>
          </span>
        </div>
      {/each}
    </div>
    <div class="crate-margin" data-page-swipe aria-hidden="true"></div>
    <div
      bind:this={crateCtrlEl}
      class="crate-ctrl"
      role="presentation"
      aria-hidden="true"
      data-interactive
      data-gesture="ribbon-cover"
      onpointerdown={surfaceDown}
      {@attach coverMoves}
      onpointerup={surfaceUp}
      {@attach interruptDrag(surfaceCancel)}
    ></div>
  </div>

  {#if active}
    <NowPlayingCard
      song={active.song}
      {player}
      {snapshot}
      {canPreview}
      {hasPreviews}
      hasPrevious={cursor > 0}
      hasNext={cursor < last}
      {reducedMotion}
      onStep={stepTrack}
    />
  {/if}

  <div class="rail-block">
    <div
      bind:this={rail}
      class="rail"
      class:is-active={railActive}
      role="presentation"
      data-interactive
      data-gesture="ribbon-rail"
      onpointerdown={railDown}
      {@attach railMoves}
      onpointerup={(event) => finishRail(event.pointerId, true)}
      {@attach interruptDrag(finishRail)}
    >
      <span class="rail-strip" style={`background: ${railGradient}`} aria-hidden="true"></span>
      <span class="thumb-track" bind:this={thumb} class:unmapped={!selectedStop} aria-hidden="true">
        <span
          class="thumb"
          class:is-pressed={railActive}
          style={`--thumb: ${active?.hex ?? 'transparent'}`}
        >
          <LiquidGlassRenderer variant="pill" />
          <span class="thumb-core" data-glass-emitter={thumbLight}></span>
        </span>
      </span>
    </div>
  </div>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: clamp(7px, calc(12svh - 80px), 16px);
  }

  .copy {
    display: flex;
    flex-direction: column;
    container-type: inline-size;
  }

  .time, .mood {
    display: flex;
    flex-direction: column;
    margin: 0;
    color: var(--text-primary);
    font-family: var(--font-display);
    font-weight: 400;
  }

  .lead, .unit {
    font: 500 clamp(16px, 5cqi, 23px) / 1.2 var(--font-ui);
    letter-spacing: normal;
  }

  .lead {
    font-size: clamp(18px, calc(5cqi + 2px), 25px);
  }

  .amount {
    display: flex;
    align-items: baseline;
    gap: 0.45em;
  }

  .minutes {
    font: inherit;
    font-size: min(20cqi, 12svh, 106px);
    line-height: 1;
    letter-spacing: normal;
    white-space: nowrap;
  }

  :global([data-heavy]) .minutes,
  :global([data-edition='modern']) .minutes {
    letter-spacing: -0.045em;
  }

  .slide:is([data-locale='en'], [data-locale='fr'], [data-locale='es']) .minutes {
    font-size: min(18cqi, 12svh, 106px);
  }

  .mood {
    font-size: min(14cqi, 54px, 95cqi / var(--characters));
    line-height: 1.05;
  }

  .mood span + span {
    color: color-mix(in srgb, var(--text-primary) 74%, transparent);
  }

  :global([data-edition='modern']) .minutes,
  :global([data-edition='modern']) .mood {
    font-family: var(--font-heavy);
    font-weight: 900;
  }

  :global([data-edition='modern']) .disc {
    background: var(--disc-finish);
  }

  .crate {
    --record-top: 20px;
    position: relative;
    height: calc(var(--sleeve) + clamp(46px, 100svh - 690px, 72px));
    margin: -6px -24px;
    overflow-x: clip;
    overflow-y: visible;
    perspective: 820px;
    perspective-origin: 50% 42%;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .crate:active,
  .crate.is-dragging {
    cursor: grabbing;
  }

  .crate:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -2px;
  }

  .spotlight {
    position: absolute;
    left: 50%;
    top: 46%;
    width: calc(var(--sleeve) * 1.45);
    height: calc(var(--sleeve) * 1.1);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--spotlight) 36%, transparent), transparent 74%);
    pointer-events: none;
  }

  .bin {
    position: absolute;
    left: 14%;
    right: 14%;
    bottom: clamp(2px, 100svh - 744px, 18px);
    height: 22px;
    border-radius: 50%;
    background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.28) 0%, transparent 72%);
    pointer-events: none;
  }

  .row {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
  }

  .crate-ctrl {
    position: absolute;
    inset: 0;
    z-index: 2;
    touch-action: pan-y;
    -webkit-tap-highlight-color: transparent;
  }

  @media (pointer: coarse) {
    .crate-margin {
      position: absolute;
      inset: 0;
      z-index: 1;
    }

    .crate-ctrl {
      --touch-padding: 12px;
      inset: calc(var(--record-top) - var(--touch-padding)) 0 auto;
      height: calc(var(--sleeve) + 2 * var(--touch-padding));
    }
  }

  .record {
    position: absolute;
    top: var(--record-top);
    left: calc(50% - var(--sleeve) / 2);
    width: var(--sleeve);
    height: var(--sleeve);
    transform-style: preserve-3d;
    will-change: transform;
    cursor: pointer;
  }

  .record.is-center {
    cursor: inherit;
  }

  .sleeve,
  .sleeve-shadow {
    position: absolute;
    inset: 0;
    border-radius: var(--sleeve-radius);
  }

  .sleeve-shadow {
    pointer-events: none;
    opacity: var(--lit, 0);
    box-shadow:
      0 28px 36px -16px rgba(0, 0, 0, 0.72),
      0 10px 18px -8px rgba(0, 0, 0, 0.42);
    will-change: opacity;
  }

  .sleeve {
    overflow: hidden;
  }

  .sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .shade {
    position: absolute;
    inset: 0;
    background: #000;
    opacity: var(--shade);
    pointer-events: none;
  }

  .disc {
    position: absolute;
    pointer-events: none;
    top: 4%;
    left: 4%;
    width: 92%;
    height: 92%;
    border-radius: 50%;
    background:
      radial-gradient(circle, var(--label) 0 15%, #111 15.5% 17%, transparent 17.5%),
      repeating-radial-gradient(circle, #161616 0 1.5px, #0b0b0b 1.5px 3px);
    transform: translateX(calc(var(--peek) * 30%)) rotate(calc(var(--peek) * 40deg));
  }

  .rail-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 2px;
  }

  .rail {
    position: relative;
    height: 28px;
    padding: 3px 0;
    cursor: ew-resize;
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
  }

  .rail-strip {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 6px;
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.14),
      0 2px 8px rgba(0, 0, 0, 0.22);
    transform-origin: center;
    transition: transform 200ms var(--ease-glass-settle);
  }

  .rail.is-active .rail-strip {
    transform: scaleY(1.2);
    transition-duration: 110ms;
  }

  .thumb-track {
    position: absolute;
    inset: -5px 0;
    pointer-events: none;
    transform-origin: left center;
    will-change: transform;
    transition: opacity 140ms ease;
  }

  .thumb-track.unmapped {
    opacity: 0;
  }

  .thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -11px;
    display: flex;
    box-sizing: border-box;
    width: 22px;
    padding: var(--rail-thumb-inset);
    border-radius: 999px;
    pointer-events: none;
    transform-origin: center;
    transition: transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .thumb.is-pressed {
    transform: scale(1.36, 1.24);
    transition-duration: var(--dur-glass-rise);
  }

  .thumb-core {
    flex: 1;
    border-radius: 999px;
    background: var(--thumb);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6);
  }

  @media (prefers-reduced-motion: reduce) {
    .thumb-track, .thumb, .rail-strip {
      transition: none;
    }
  }

  @media (max-height: 680px) and (max-width: 719px) {
    .slide {
      gap: 5px;
    }

    .crate {
      --record-top: 14px;
      height: calc(var(--sleeve) + 31px);
    }
  }

  @media (max-height: 600px) and (max-width: 719px) {
    .minutes { font-size: min(19cqi, 9svh); }
    .crate {
      --record-top: 8px;
      height: calc(var(--sleeve) + 16px);
    }
  }

  @media (min-width: 720px) {
    .crate {
      grid-area: 1 / 1 / 3 / 2;
      align-self: center;
      margin-inline: -12px;
    }

    .rail-block {
      grid-column: 1 / -1;
      margin-top: 12px;
    }

    .copy {
      align-self: end;
    }

    @media (max-height: 560px) {
      .slide {
        row-gap: 8px;
        grid-template-rows: auto auto;
      }

      .crate {
        margin-block: -16px 48px;
      }

      .rail-block {
        grid-area: 2 / 1;
        align-self: end;
        margin-top: 0;
      }

      .copy {
        grid-area: 1 / 2;
      }

      .mood {
        flex-direction: row;
        font-size: 32px;
      }
    }
  }
</style>
