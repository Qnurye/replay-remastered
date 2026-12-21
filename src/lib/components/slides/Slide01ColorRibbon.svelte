<script lang="ts">
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import type { PreviewPlayerSnapshot, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { PREVIEW_SECONDS, isPlaybackEngaged, type PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { observeReducedMotion } from '../../motion/transition';
  import { heroCover } from '../../motion/ribbon-drop';
  import {
    acquireProMotionBoost,
    attachScrollController,
    type ScrollControllerHandle,
    type ScrollControllerSample,
  } from '../../motion/promotion';
  import { lumaOfHex } from '../../ui/glass-lighting';
  import { liquidGlass } from '../../ui/liquid-glass';
  import GenreMark from '../../ui/GenreMark.svelte';
  import { genreDesign } from '../../genre-design';
  import NowPlayingCard from '../../ui/NowPlayingCard.svelte';
  import { coverReveal, type RevealItem } from '../../ui/cover-reveal';
  import { i18n } from '../../i18n/store.svelte';
  import type { MessageKey } from '../../i18n';

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, player, onTintOverride }: Props = $props();

  const PX_PER_RECORD = 38;
  const CLAIM_PX = 5;
  const VISIBLE_RADIUS = 6;
  const SLEEVE_MIN = 128;
  const SLEEVE_MAX = 212;
  const SLEEVE_SHARE = 0.55;
  const CONTROLS_HEIGHT = 450;
  const VELOCITY_WINDOW_MS = 90;
  const FRICTION_MS = 220;
  const MAX_FLING = 8;
  const OMEGA = 0.02;
  const DAMPING_RATIO = 0.82;
  const SUBSTEP_MS = 4;
  const EDGE_RESISTANCE = 0.3;
  const coarsePointer = new MediaQuery('(pointer: coarse)');

  type Mood = ReplayReport['portrait']['light']['paletteMood'] | 'shelf';

  interface Stripe {
    song: RankedSong;
    hex: string;
  }

  interface PaletteSwatch {
    index: number;
    hex: string;
    song: RankedSong;
  }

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
  let paletteEl = $state<HTMLElement>();
  let headingWidth = $state(0);
  let wordsWidth = $state(0);
  let swatchWidth = $state(0);
  let viewportWidth = $state(390);
  let stageWidth = $state(390);
  let stageHeight = $state(844);
  let displayPos = $state(0);
  let reducedMotion = $state(false);
  let dragging = $state(false);
  let railActive = $state(false);
  let restIndex = $state(0);
  let paletteOpen = $state(false);
  let focusedSwatch = $state<number | null>(null);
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
  let frame = 0;
  let velocity = 0;
  let targetPos = 0;
  let lastTime = 0;
  let releaseBoost: (() => void) | null = null;

  const sleeve = $derived(viewportWidth >= 720
    ? Math.max(SLEEVE_MIN, Math.min(272, Math.round(stageWidth * 0.66), stageHeight - 230))
    : Math.max(SLEEVE_MIN, Math.min(SLEEVE_MAX, Math.round(stageWidth * SLEEVE_SHARE), stageHeight - CONTROLS_HEIGHT)));
  const portrait = $derived(report.portrait);
  const stripes = $derived<Stripe[]>(
    portrait.tracks.slice(0, 100).map((song) => ({
      song,
      hex: normalizeHex(song.artwork.bgColor),
    })),
  );
  const last = $derived(Math.max(0, stripes.length - 1));
  const center = $derived(Math.min(last, Math.max(0, Math.round(displayPos))));
  const cursor = $derived(destination ?? (dragging ? center : restIndex));
  const active = $derived<Stripe | undefined>(stripes[center]);
  const visible = $derived.by(() => {
    const list: number[] = [];
    for (let index = Math.max(0, center - VISIBLE_RADIUS); index <= Math.min(last, center + VISIBLE_RADIUS); index += 1) {
      list.push(index);
    }
    return list;
  });
  const railGradient = $derived(
    stripes.length
      ? `linear-gradient(90deg, ${stripes
          .map((stripe, index) => `${stripe.hex} ${((index / stripes.length) * 100).toFixed(2)}% ${(((index + 1) / stripes.length) * 100).toFixed(2)}%`)
          .join(', ')})`
      : 'none',
  );
  const thumbLight = $derived(0.6 + 0.4 * (lumaOfHex(active?.hex ?? '') ?? 0));
  const thumbShare = $derived(stripes.length ? (Math.min(last, Math.max(0, displayPos)) + 0.5) / stripes.length : 0);
  const stripeCovers = $derived<RevealItem[]>(stripes.map((stripe) => ({ hex: stripe.hex, artwork: stripe.song.artwork.url })));

  const design = $derived(genreDesign(portrait.verdict));
  const focusedSong = $derived((railActive || dragging ? active : stripes[Math.min(last, Math.max(0, restIndex))])?.song);
  const palette = $derived(focusedSong ? buildSlidePalette(focusedSong.artwork) : null);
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
  const paletteSwatches = $derived.by<PaletteSwatch[]>(() => {
    if (!stripes.length) return [];
    if (stripes.length <= 5) {
      return stripes.map((stripe, index) => ({ index, hex: stripe.hex, song: stripe.song }));
    }
    const picked: PaletteSwatch[] = [];
    for (let slot = 0; slot < 5; slot += 1) {
      const index = Math.round((slot / 4) * (stripes.length - 1));
      const stripe = stripes[index];
      picked.push({ index, hex: stripe.hex, song: stripe.song });
    }
    return picked;
  });
  const swatchCovers = $derived<RevealItem[]>(paletteSwatches.map((swatch) => ({ hex: swatch.hex, artwork: swatch.song.artwork.url })));
  const compactTitle = $derived(design && ((viewportWidth < 720 && stageHeight <= 776) || stageHeight <= 580));
  const titleSpace = $derived(headingWidth - (!compactTitle && paletteSwatches.length ? swatchWidth + 12 : 0));
  const titleScale = $derived(titleSpace > 0 && wordsWidth > titleSpace ? titleSpace / wordsWidth : null);
  const currentSwatch = $derived(paletteSwatches.findIndex((swatch) => swatch.index === center));
  const canPreview = $derived(canPreviewSong(active?.song));
  const hasPreviews = $derived(stripes.some(({ song }) => canPreviewSong(song)));

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  $effect(() => player?.subscribe((next) => (snapshot = next)));

  $effect(() => {
    if (coarsePointer.current && dragging) return acquireProMotionBoost();
  });

  $effect(() => { onTintOverride?.(palette); });

  $effect(() => {
    const surface = crateCtrlEl;
    if (!surface || coarsePointer.current) return;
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
    stop();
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

  function boost() {
    releaseBoost ??= acquireProMotionBoost();
  }

  function unboost() {
    releaseBoost?.();
    releaseBoost = null;
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    unboost();
  }

  function jump(value: number) {
    stop();
    velocity = 0;
    targetPos = value;
    displayPos = value;
  }

  function tick(now: number) {
    const elapsed = Math.min(48, now - lastTime);
    lastTime = now;
    let next = displayPos;
    for (let step = 0; step < elapsed; step += SUBSTEP_MS) {
      const dt = Math.min(SUBSTEP_MS, elapsed - step);
      const pull = OMEGA * OMEGA * (targetPos - next) - 2 * DAMPING_RATIO * OMEGA * velocity;
      velocity += pull * dt;
      next += velocity * dt;
    }
    if (!drag?.claimed && railPointer === null && Math.abs(next - targetPos) < 0.001 && Math.abs(velocity) < 0.0002) {
      displayPos = targetPos;
      velocity = 0;
      frame = 0;
      unboost();
      return;
    }
    displayPos = next;
    frame = requestAnimationFrame(tick);
  }

  function aim(value: number) {
    targetPos = value;
    if (reducedMotion) {
      jump(value);
      return;
    }
    if (frame) return;
    boost();
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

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
    if (live) {
      jump(sample.index);
    } else {
      aim(sample.index);
    }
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

  function surfaceMove(event: PointerEvent) {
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
    event.preventDefault();
    const next = resist(drag.startTarget - (event.clientX - drag.startX) / PX_PER_RECORD);
    drag.samples.push({ t: event.timeStamp, pos: next });
    if (drag.samples.length > 16) drag.samples.shift();
    syncController(next);
    jump(next);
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

  function surfaceCancel(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const claimed = drag.claimed;
    abandonDrag(event.pointerId);
    if (claimed && !controllerOwnsGesture()) browse(targetPos);
  }

  function railAt(event: PointerEvent) {
    if (!rail || !stripes.length) return;
    const bounds = rail.getBoundingClientRect();
    const pos = clamp(((event.clientX - bounds.left) / bounds.width) * stripes.length - 0.5);
    syncController(pos);
    jump(pos);
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    if (!canStartDrag(event)) return;
    dragging = true;
    destination = null;
    railActive = true;
    railPointer = event.pointerId;
    rail?.setPointerCapture(event.pointerId);
    railAt(event);
  }

  function railMove(event: PointerEvent) {
    if (railPointer === event.pointerId) railAt(event);
  }

  function railUp(event: PointerEvent) {
    if (railPointer !== event.pointerId) return;
    const landing = Math.round(displayPos);
    syncController(displayPos);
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

  function placement(index: number) {
    const offset = index - displayPos;
    const abs = Math.abs(offset);
    const side = Math.sign(offset);
    const near = Math.min(1, abs);
    const far = Math.max(0, abs - 1);
    const baseSpread = near * 148 + far * 46;
    const partPush = Math.sin(near * Math.PI) * 18;
    const translateX = side * (baseSpread + partPush) * (sleeve / SLEEVE_MAX);
    const translateZ = abs < 1 ? (1 - abs) * 34 - abs * 64 : -64 - far * 18;
    const rotateY = -side * near * 52;
    const scale = abs < 1 ? 1 - abs * 0.14 : Math.max(0.72, 0.86 - far * 0.04);
    const zIndex = 100 - Math.round(abs * 12);
    const shade = Math.min(0.68, near * 0.36 + far * 0.06);
    const fade = Math.max(0, Math.min(1, VISIBLE_RADIUS + 0.5 - abs));
    const peek = Math.max(0, 1 - abs * 1.6);
    const lit = Math.max(0, 1 - abs * 1.15);
    return `transform: translate3d(${translateX.toFixed(2)}px, 0, ${translateZ.toFixed(2)}px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(4)}); z-index: ${zIndex}; opacity: ${fade.toFixed(3)}; --shade: ${shade.toFixed(3)}; --peek: ${peek.toFixed(3)}; --lit: ${lit.toFixed(3)}`;
  }

  function stopPointer(event: PointerEvent) {
    event.stopPropagation();
  }

  function handlePaletteEnter(event: PointerEvent) {
    if (event.pointerType === 'mouse') paletteOpen = true;
  }

  function handlePaletteFocusOut(event: FocusEvent) {
    if (!paletteEl?.contains(event.relatedTarget as Node | null)) paletteOpen = false;
  }

  function handlePaletteKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && paletteOpen) {
      event.preventDefault();
      event.stopPropagation();
      paletteOpen = false;
    }
  }

  function pressPalette(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    paletteOpen = true;
  }

  function openPalette(event: MouseEvent) {
    event.stopPropagation();
    paletteOpen = true;
    if (event.detail === 0) {
      queueMicrotask(() => {
        paletteEl?.querySelector<HTMLButtonElement>('.swatch-dot')?.focus();
      });
    }
  }

  function pickSwatch(slot: number) {
    const swatch = paletteSwatches[slot];
    if (!swatch) return;
    browse(swatch.index);
    paletteOpen = false;
  }

  function handleSwatchClick(event: MouseEvent, slot: number) {
    event.stopPropagation();
    pickSwatch(slot);
  }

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

  const pad = (rank: number) => String(rank).padStart(2, '0');
</script>

<svelte:window bind:innerHeight={stageHeight} bind:innerWidth={viewportWidth} />

<article class="slide" data-locale={i18n.locale}>
  <header class="copy" class:styled={!!design}>
    {#if design && palette}
      <GenreMark {design} {palette} />
    {/if}
    <div class="copy-row" bind:clientWidth={headingWidth}>
      <h1
        class="mood"
        bind:offsetWidth={wordsWidth}
        style:scale={titleScale}
        style:--characters={[...words.join('')].length}
        class:shelf={mood === 'shelf'}
        aria-label={`${words[0]} ${words[1]}`}
      >
        <span class="mood-word">{words[0]}</span>
        <span class="mood-word is-second">{words[1]}</span>
      </h1>
      {#if paletteSwatches.length}
        <div
          bind:this={paletteEl}
          bind:offsetWidth={swatchWidth}
          class="swatch-strip"
          class:is-open={paletteOpen}
          role="toolbar"
          tabindex="-1"
          aria-label={i18n.t('slide01.paletteAria')}
          data-interactive
          onpointerenter={handlePaletteEnter}
          onfocusout={handlePaletteFocusOut}
          onkeydown={handlePaletteKeydown}
          use:coverReveal={{
            items: swatchCovers,
            cells: '.swatch-dot',
            mode: 'fan',
            anchor: 'end',
            size: 38,
            lift: 10,
            cellRadius: 99,
            open: paletteOpen,
            hot: focusedSwatch,
            marked: currentSwatch >= 0 ? currentSwatch : null,
            onSelect: pickSwatch,
            onDismiss: () => (paletteOpen = false),
          }}
        >
          <button
            data-action="palette-open"
            type="button"
            class="swatch-trigger"
            aria-label={i18n.t('slide01.paletteAria')}
            aria-expanded={paletteOpen}
            data-interactive
            onpointerdown={pressPalette}
            onclick={openPalette}
          ></button>
          {#each paletteSwatches as swatch, slot (swatch.song.id)}
            <button
              data-action="swatch-select"
              type="button"
              class="swatch-dot"
              style={`background: ${swatch.hex}`}
              tabindex={paletteOpen ? 0 : -1}
              aria-label={`#${swatch.song.rank} ${swatch.song.name}, ${swatch.song.artistName}`}
              aria-current={swatch.index === center ? 'true' : undefined}
              data-interactive
              onpointerdown={stopPointer}
              onfocus={() => (focusedSwatch = slot)}
              onblur={() => (focusedSwatch = null)}
              onclick={(event) => handleSwatchClick(event, slot)}
            ></button>
          {/each}
        </div>
      {/if}
    </div>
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
    aria-valuenow={active?.song.rank ?? 1}
    aria-valuetext={active ? `#${active.song.rank} ${active.song.name}, ${active.song.artistName}` : ''}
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
          style={placement(index)}
        >
          <span class="disc" style={`--label: ${stripe.hex}`}></span>
          <span class="sleeve-shadow" aria-hidden="true"></span>
          {#if index === center}
            <span
              class="sleeve"
              style={`background: ${stripe.hex}`}
              use:heroCover={{
                key: stripe.song.artwork.url,
                artworkUrl: stripe.song.artwork.url,
                rank: stripe.song.rank,
                total: stripes.length,
                hex: stripe.hex,
              }}
            >
              <img
                data-glass-emitter
                data-artwork-color={stripe.hex}
                src={stripe.song.artwork.url}
                alt=""
                width={sleeve}
                height={sleeve}
                decoding="async"
                draggable="false"
              />
              <span class="shade"></span>
            </span>
          {:else}
            <span class="sleeve" style={`background: ${stripe.hex}`}>
              <img
                data-glass-emitter={Math.abs(index - center) === 1 ? '' : undefined}
                data-artwork-color={stripe.hex}
                src={stripe.song.artwork.url}
                alt=""
                width={sleeve}
                height={sleeve}
                decoding="async"
                draggable="false"
              />
              <span class="shade"></span>
            </span>
          {/if}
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
      onpointermove={surfaceMove}
      onpointerup={surfaceUp}
      onpointercancel={surfaceCancel}
      onlostpointercapture={surfaceCancel}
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

  <div class="rail-block" class:is-scrubbing={railActive}>
    <div
      bind:this={rail}
      class="rail"
      class:is-active={railActive}
      role="presentation"
      data-interactive
      data-gesture="ribbon-rail"
      onpointerdown={railDown}
      onpointermove={railMove}
      onpointerup={railUp}
      onpointercancel={railUp}
      onlostpointercapture={railUp}
      use:coverReveal={{ items: stripeCovers, track: '.rail-strip', size: 46, reach: 4.5, lift: 12, cellRadius: 0 }}
    >
      <span class="rail-strip" style={`background: ${railGradient}`} aria-hidden="true"></span>
      <span class="thumb-track" style={`transform: translate3d(${(thumbShare * 100).toFixed(3)}%, 0, 0)`}>
        {#if railActive && active}
          <span class="thumb-loupe tabular" use:liquidGlass={{ variant: 'pill' }}>
            <span class="loupe-dot" style={`background: ${active.hex}`}></span>
            <span>#{pad(active.song.rank)}</span>
          </span>
        {/if}
        <span
          class="thumb"
          class:is-pressed={railActive}
          style={`--thumb: ${active?.hex ?? 'transparent'}`}
          use:liquidGlass={{ variant: 'pill' }}
        >
          <span class="thumb-core" data-glass-emitter={thumbLight}></span>
        </span>
      </span>
    </div>
    <p class="rail-scale" aria-hidden="true">
      <span>{i18n.t('slide01.mostPlayed')}</span>
      <span>{i18n.t('slide01.leastPlayed')}</span>
    </p>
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

  .copy-row {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
  }

  .mood {
    display: flex;
    flex: none;
    transform-origin: left 70%;
    flex-direction: column;
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(38px, 11vw, 52px);
    line-height: 1.04;
    letter-spacing: 0.02em;
    color: var(--text-primary);
  }

  .mood-word {
    white-space: nowrap;
  }

  .mood-word.is-second {
    word-spacing: 0.22em;
    color: color-mix(in srgb, var(--text-primary) 72%, transparent);
  }

  .slide[data-locale='en'] .mood,
  .slide[data-locale='fr'] .mood,
  .slide[data-locale='es'] .mood {
    font-size: min(clamp(34px, 10vw, 48px), 13cqi);
    letter-spacing: -0.005em;
  }

  .slide[data-locale='en'] .mood-word.is-second {
    word-spacing: normal;
  }

  :global([data-edition='modern']) .slide .mood {
    font-family: var(--font-heavy);
    font-weight: 900;
    letter-spacing: -0.045em;
    line-height: 1;
  }

  :global([data-edition='modern']) .disc {
    background: var(--disc-finish);
  }

  :global([data-edition='modern']) .sleeve {
    border-radius: 1px;
  }

  :global([data-edition='gatefold']) .slide[data-locale^='zh'] .mood-word.is-second {
    margin-inline-start: 0.9em;
  }

  :global([data-edition='programme']) .slide[data-locale^='zh'] .mood,
  :global([data-edition='modern']) .slide[data-locale^='zh'] .mood {
    flex-direction: row;
    align-items: baseline;
    word-spacing: normal;
    gap: 0;
  }

  :global([data-edition='modern']) .slide[data-locale^='zh'] .mood {
    font-size: min(18cqi, 72px, (100cqi - 72px) / var(--characters));
    padding-block: 0.1em;
  }

  :global([data-edition='programme']) .slide[data-locale^='zh'] .mood {
    font-size: min(12cqi, 50px, (100cqi - 72px) / var(--characters) * 0.86);
    letter-spacing: 0.1em;
    padding-block: 0.37em;
  }

  .swatch-strip {
    position: absolute;
    right: 0;
    bottom: 4px;
    z-index: 12;
    display: inline-flex;
    align-items: center;
    padding: 6px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 9%, transparent);
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 10%, transparent),
      0 2px 10px -4px rgba(0, 0, 0, 0.24);
    backdrop-filter: blur(18px) saturate(160%);
    -webkit-backdrop-filter: blur(18px) saturate(160%);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      background 300ms ease,
      box-shadow 360ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .swatch-strip.is-open {
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 18%, transparent),
      0 2px 10px -4px rgba(0, 0, 0, 0.24);
  }

  .swatch-trigger {
    position: absolute;
    inset: -8px;
    z-index: 4;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .swatch-trigger:focus-visible {
    outline: 1.5px solid var(--accent);
    outline-offset: -4px;
  }

  .swatch-dot {
    position: relative;
    z-index: 1;
    flex: none;
    width: 11px;
    height: 11px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    margin-left: -3px;
    cursor: pointer;
    box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--bg) 78%, transparent);
    opacity: calc(1 - var(--reveal-open, 0) * 0.7);
    -webkit-tap-highlight-color: transparent;
  }

  .swatch-trigger + .swatch-dot {
    margin-left: 0;
  }

  .swatch-dot:focus-visible {
    outline: 1.5px solid var(--accent);
    outline-offset: 2px;
    z-index: 5;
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
    transition: background 380ms var(--ease-color);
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

  .sleeve-shadow {
    position: absolute;
    inset: 2px;
    border-radius: 3px;
    pointer-events: none;
    opacity: var(--lit, 0);
    box-shadow:
      0 28px 36px -14px rgba(0, 0, 0, 0.72),
      0 10px 18px -6px rgba(0, 0, 0, 0.42);
    will-change: opacity;
  }

  .sleeve {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 3px;
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.12),
      0 0 0 1px rgba(0, 0, 0, 0.3);
  }

  .sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .sleeve::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(135deg, rgba(255, 255, 255, 0.16), transparent 38%),
      linear-gradient(90deg, rgba(0, 0, 0, 0.18), transparent 6%, transparent 94%, rgba(0, 0, 0, 0.18));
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
    transition: transform 200ms var(--ease-glass-settle), box-shadow 180ms ease;
  }

  .rail.is-active .rail-strip {
    transform: scaleY(1.2);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.34),
      0 6px 18px -4px rgba(0, 0, 0, 0.34);
    transition: transform 110ms var(--ease-glass-rise), box-shadow 110ms ease;
  }

  .thumb-track {
    position: absolute;
    inset: -5px 0;
    pointer-events: none;
    will-change: transform;
  }

  .thumb-loupe {
    position: absolute;
    bottom: calc(100% + 10px);
    left: 0;
    transform: translate3d(-50%, calc(var(--reveal-rise, 0px) * -1), 0);
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 10px;
    border-radius: 999px;
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
    pointer-events: none;
  }

  .loupe-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.45);
  }

  .thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -11px;
    display: flex;
    box-sizing: border-box;
    width: 22px;
    padding: 4px 5px;
    border-radius: 999px;
    pointer-events: none;
    transform-origin: center;
    transition:
      transform var(--dur-glass-settle) var(--ease-glass-settle),
      var(--glass-color-transition);
  }

  .thumb.is-pressed {
    transform: scale(1.36, 1.24);
    transition:
      transform var(--dur-glass-rise) var(--ease-glass-rise),
      var(--glass-color-transition);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.85),
      inset 0 0 0 1px rgba(255, 255, 255, 0.4),
      0 8px 22px -2px rgba(0, 0, 0, 0.42);
  }

  .thumb-core {
    flex: 1;
    border-radius: 999px;
    background: var(--thumb);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6);
  }

  .rail-scale {
    display: flex;
    justify-content: space-between;
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  @media (max-height: 700px) {
    .mood {
      font-size: clamp(34px, 10vw, 44px);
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

  @media (max-height: 620px) and (max-width: 719px) {
    .slide[data-locale] .shelf {
      flex-direction: row;
      font-size: clamp(24px, 10cqi, 32px);
      gap: 0.18em;
    }

    .slide[data-locale^='zh'] .shelf, .slide[data-locale='ja'] .shelf {
      gap: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .swatch-strip,
    .spotlight {
      transition: none;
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
  .copy.styled {
    gap: 12px;
  }

  .slide[data-locale] .copy.styled .mood {
    flex-direction: row;
    gap: 0.2em;
    font: 500 clamp(18px, 6cqi, 25px) / 1.35 var(--font-body);
    letter-spacing: -0.02em;
    padding: 0;
  }

  .copy.styled .mood .mood-word.is-second {
    color: inherit;
    margin: 0;
  }

  .slide[data-locale^='zh'] .copy.styled .mood,
  .slide[data-locale='ja'] .copy.styled .mood {
    gap: 0;
    letter-spacing: 0.03em;
  }

  .copy.styled .swatch-strip {
    bottom: 1px;
  }

  @media (max-width: 719px) and (max-height: 776px), (max-height: 580px) {
    .copy.styled {
      flex-direction: row;
      align-items: center;
      gap: 14px;
    }

    .copy.styled :global(.genre-mark) {
      width: 46%;
    }

    .copy.styled .copy-row {
      flex: 1;
      min-width: 0;
      padding-bottom: 29px;
    }

    .slide[data-locale] .copy.styled .mood {
      font-size: 16px;
      transform-origin: left center;
    }

    .copy.styled .copy-row .swatch-strip {
      left: 0;
      right: auto;
    }
  }
</style>
