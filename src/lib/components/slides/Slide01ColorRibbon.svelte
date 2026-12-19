<script lang="ts">
  import { untrack } from 'svelte';
  import type { PreviewPlayerSnapshot, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, hexToRgb, normalizeHex, rgbToHsl } from '../../color';
  import { observeReducedMotion } from '../../motion/transition';
  import { heroCover } from '../../motion/ribbon-drop';
  import {
    acquireProMotionBoost,
    attachScrollController,
    type ScrollControllerHandle,
    type ScrollControllerSample,
  } from '../../motion/promotion';
  import { liquidGlass } from '../../ui/liquid-glass';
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
  const SLEEVE_MAX = 212;
  const SLEEVE_SHARE = 0.55;
  const VELOCITY_WINDOW_MS = 90;
  const FRICTION_MS = 220;
  const MAX_FLING = 8;
  const OMEGA = 0.02;
  const DAMPING_RATIO = 0.82;
  const SUBSTEP_MS = 4;
  const EDGE_RESISTANCE = 0.3;

  type Mood = 'dark' | 'light' | 'muted' | 'warm' | 'cool' | 'balanced';

  interface Stripe {
    song: RankedSong;
    hex: string;
    valid: boolean;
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
  let stageWidth = $state(390);
  let displayPos = $state(0);
  let interacted = $state(false);
  let reducedMotion = $state(false);
  let dragging = $state(false);
  let railActive = $state(false);
  let restIndex = $state(0);
  let paletteHovered = $state(false);
  let palettePinned = $state(false);
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });
  let controller: ScrollControllerHandle | null = null;
  let drag: Drag | null = null;
  let railPointer: number | null = null;
  let goal = 0;
  let frame = 0;
  let velocity = 0;
  let targetPos = 0;
  let lastTime = 0;
  let releaseBoost: (() => void) | null = null;
  let tintedRank: number | null = null;

  const sleeve = $derived(Math.min(SLEEVE_MAX, Math.round(stageWidth * SLEEVE_SHARE)));
  const portrait = $derived(report.portrait);
  const stripes = $derived<Stripe[]>(
    portrait.tracks.slice(0, 100).map((song) => ({
      song,
      hex: normalizeHex(song.artwork.bgColor),
      valid: song.artwork.hasSourceBg !== false,
    })),
  );
  const last = $derived(Math.max(0, stripes.length - 1));
  const center = $derived(Math.min(last, Math.max(0, Math.round(displayPos))));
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
  const thumbShare = $derived(stripes.length ? (Math.min(last, Math.max(0, displayPos)) + 0.5) / stripes.length : 0);

  const mood = $derived.by<Mood>(() => {
    const light = portrait.light;
    const fromPortrait = light.darkCount + light.lightCount + light.warmCount + light.coolCount + light.mutedCount;
    if (fromPortrait > 0 && light.paletteMood !== 'balanced') return light.paletteMood;
    const tally = { dark: 0, light: 0, warm: 0, cool: 0, muted: 0 };
    const valid = stripes.filter((stripe) => stripe.valid);
    for (const stripe of valid) {
      const { h, s, l } = rgbToHsl(hexToRgb(stripe.hex));
      if (l < 0.35) tally.dark += 1;
      else if (l > 0.65) tally.light += 1;
      if (s < 0.18) tally.muted += 1;
      else if (h < 70 || h >= 300) tally.warm += 1;
      else if (h >= 170 && h < 280) tally.cool += 1;
    }
    const ranked = (Object.entries(tally) as Array<[Exclude<Mood, 'balanced'>, number]>).sort((a, b) => b[1] - a[1]);
    return valid.length && ranked[0][1] / valid.length >= 0.4 ? ranked[0][0] : 'balanced';
  });

  const MOOD_KEYS: Record<Mood, [MessageKey, MessageKey]> = {
    muted: ['slide01.moodMutedA', 'slide01.moodMutedB'],
    dark: ['slide01.moodDarkA', 'slide01.moodDarkB'],
    light: ['slide01.moodLightA', 'slide01.moodLightB'],
    warm: ['slide01.moodWarmA', 'slide01.moodWarmB'],
    cool: ['slide01.moodCoolA', 'slide01.moodCoolB'],
    balanced: ['slide01.moodBalancedA', 'slide01.moodBalancedB'],
  };

  const words = $derived(MOOD_KEYS[mood].map((key) => i18n.t(key)));
  const paletteExpanded = $derived(paletteHovered || palettePinned);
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
  const canPreview = $derived(
    Boolean(
      player &&
        active?.song &&
        ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(active.song.previewUrl)),
    ),
  );
  const isTrackActive = $derived(Boolean(active && snapshot.activeSongId === active.song.id));
  const isPlaying = $derived(isTrackActive && snapshot.isPlaying);
  const playbackProgress = $derived(
    isTrackActive && snapshot.duration > 0 ? Math.min(1, Math.max(0, snapshot.currentTime / snapshot.duration)) : 0,
  );

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  $effect(() => player?.subscribe((next) => (snapshot = next)));

  $effect(() => {
    if (!palettePinned) return;
    const collapseOnOutside = (event: PointerEvent) => {
      if (paletteEl && event.target instanceof Node && !paletteEl.contains(event.target)) {
        palettePinned = false;
        paletteHovered = false;
      }
    };
    document.addEventListener('pointerdown', collapseOnOutside, true);
    return () => document.removeEventListener('pointerdown', collapseOnOutside, true);
  });

  $effect(() => {
    const focusStripe = railActive || dragging ? active : stripes[Math.min(last, Math.max(0, restIndex))];
    if (!interacted && !focusStripe) return;
    const rank = focusStripe?.song.rank ?? null;
    if (rank === tintedRank) return;
    tintedRank = rank;
    onTintOverride?.(focusStripe ? buildSlidePalette(focusStripe.song.artwork) : null);
  });

  $effect(() => {
    const surface = crateCtrlEl;
    if (!surface) return;
    const handle = attachScrollController(surface, {
      mode: 'dial',
      axis: 'x',
      itemCount: untrack(() => stripes.length),
      itemExtent: PX_PER_RECORD,
      initialIndex: 0,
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
    interacted = true;
    goal = clamp(Math.round(index));
    if (controller) controller.scrollToIndex(goal, !reducedMotion);
    else settleAt(goal);
  }

  function settleAt(index: number) {
    restIndex = clamp(Math.round(index));
    goal = restIndex;
    dragging = false;
    aim(restIndex);
  }

  function ownsLocalGesture() {
    return railPointer !== null || drag?.claimed === true;
  }

  function followSample(sample: ScrollControllerSample) {
    if (ownsLocalGesture()) return;
    const live = sample.pressed || sample.coasting;
    if (live) {
      interacted = true;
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
    browse(goal + Math.sign(offset));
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

  function surfaceDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (controllerOwnsGesture()) return;
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTarget: targetPos,
      claimed: false,
      samples: [{ t: event.timeStamp, pos: targetPos }],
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
      if (Math.abs(dx) <= CLAIM_PX) return;
      if (Math.abs(dx) < Math.abs(dy)) {
        drag = null;
        return;
      }
      drag.claimed = true;
      drag.startX = event.clientX;
      interacted = true;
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
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    interacted = true;
    dragging = true;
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
            ? goal + 1
            : event.key === 'ArrowLeft'
              ? goal - 1
              : null;
    if (index === null) return;
    event.preventDefault();
    event.stopPropagation();
    browse(index);
  }

  function placement(index: number) {
    const offset = index - displayPos;
    const abs = Math.abs(offset);
    const side = Math.sign(offset);
    const near = Math.min(1, abs);
    const far = Math.max(0, abs - 1);
    const baseSpread = near * 148 + far * 46;
    const partPush = Math.sin(near * Math.PI) * 18;
    const translateX = side * (baseSpread + partPush);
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
    if (event.pointerType === 'mouse') paletteHovered = true;
  }

  function handlePaletteLeave(event: PointerEvent) {
    if (event.pointerType === 'mouse') {
      paletteHovered = false;
      palettePinned = false;
    }
  }

  function handlePaletteFocusOut(event: FocusEvent) {
    if (!paletteEl?.contains(event.relatedTarget as Node | null)) {
      palettePinned = false;
      paletteHovered = false;
    }
  }

  function handlePaletteKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && paletteExpanded) {
      event.preventDefault();
      event.stopPropagation();
      palettePinned = false;
      paletteHovered = false;
    }
  }

  function openPalette(event: MouseEvent) {
    event.stopPropagation();
    palettePinned = true;
    if (event.detail === 0) {
      queueMicrotask(() => {
        paletteEl?.querySelector<HTMLButtonElement>('.swatch-dot')?.focus();
      });
    }
  }

  function handleSwatchClick(event: MouseEvent, swatch: PaletteSwatch) {
    event.stopPropagation();
    if (!paletteExpanded) {
      palettePinned = true;
      return;
    }
    browse(swatch.index);
    palettePinned = false;
  }

  function toggleActivePreview() {
    if (!active || !canPreview) return;
    void player?.toggle(active.song);
  }

  const pad = (rank: number) => String(rank).padStart(2, '0');
</script>

<article class="slide" data-locale={i18n.locale}>
  <header class="copy">
    <div class="copy-row">
      <h1 class="mood" aria-label={`${words[0]} ${words[1]}`}>
        <span class="mood-word">{words[0]}</span>
        <span class="mood-word is-second">{words[1]}</span>
      </h1>
      {#if paletteSwatches.length}
        <div
          bind:this={paletteEl}
          class="swatch-strip"
          class:is-expanded={paletteExpanded}
          role="toolbar"
          tabindex="-1"
          aria-label={i18n.t('slide01.paletteAria')}
          data-interactive
          onpointerenter={handlePaletteEnter}
          onpointerleave={handlePaletteLeave}
          onfocusout={handlePaletteFocusOut}
          onkeydown={handlePaletteKeydown}
        >
          {#if !paletteExpanded}
            <button
              type="button"
              class="swatch-trigger"
              aria-label={i18n.t('slide01.paletteAria')}
              aria-expanded="false"
              data-interactive
              onpointerdown={stopPointer}
              onclick={openPalette}
            ></button>
          {/if}
          {#each paletteSwatches as swatch (swatch.song.id)}
            <button
              type="button"
              class="swatch-dot"
              class:is-current={swatch.index === center}
              style={`background: ${swatch.hex}`}
              tabindex={paletteExpanded ? 0 : -1}
              aria-label={`#${swatch.song.rank} ${swatch.song.name}, ${swatch.song.artistName}`}
              aria-current={swatch.index === center ? 'true' : undefined}
              data-interactive
              onpointerdown={stopPointer}
              onclick={(event) => handleSwatchClick(event, swatch)}
            >
              <img
                class="swatch-cover"
                src={swatch.song.artwork.url}
                alt=""
                width="34"
                height="34"
                decoding="async"
                draggable="false"
              />
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </header>

  <div
    class="crate"
    class:is-dragging={dragging}
    role="slider"
    tabindex="0"
    aria-label={i18n.t('chapter.color-ribbon')}
    aria-valuemin={1}
    aria-valuemax={stripes.length}
    aria-valuenow={active?.song.rank ?? 1}
    aria-valuetext={active ? `#${active.song.rank} ${active.song.name}, ${active.song.artistName}` : ''}
    data-interactive
    bind:clientWidth={stageWidth}
    style={`--sleeve: ${sleeve}px; --spotlight: ${active?.hex ?? 'var(--accent)'}`}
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
              <img src={stripe.song.artwork.url} alt="" width={sleeve} height={sleeve} decoding="async" draggable="false" />
              <span class="shade"></span>
            </span>
          {:else}
            <span class="sleeve" style={`background: ${stripe.hex}`}>
              <img src={stripe.song.artwork.url} alt="" width={sleeve} height={sleeve} decoding="async" draggable="false" />
              <span class="shade"></span>
            </span>
          {/if}
        </div>
      {/each}
    </div>
    <div
      bind:this={crateCtrlEl}
      class="crate-ctrl"
      role="presentation"
      aria-hidden="true"
      data-interactive
      onpointerdown={surfaceDown}
      onpointermove={surfaceMove}
      onpointerup={surfaceUp}
      onpointercancel={surfaceCancel}
    ></div>
  </div>

  {#if active}
    <div class="readout" class:is-playing={isPlaying} use:liquidGlass={{ variant: 'card', radius: 18 }}>
      <div class="readout-info">
        <div class="readout-head">
          <span class="readout-rank tabular">#{pad(active.song.rank)}</span>
          <span class="readout-title">{active.song.name}</span>
        </div>
        <p class="readout-sub">
          <span>{active.song.artistName}</span>
          {#if active.song.albumName && active.song.albumName !== active.song.name}
            <span class="sep" aria-hidden="true">·</span>
            <span class="readout-album">{active.song.albumName}</span>
          {/if}
          {#if active.song.releaseYear > 1900}
            <span class="sep" aria-hidden="true">·</span>
            <span class="tabular">{active.song.releaseYear}</span>
          {/if}
        </p>
      </div>
      <div class="readout-controls" data-interactive>
        <button
          type="button"
          class="ctrl-btn"
          aria-label={i18n.t('slide01.prev')}
          disabled={center <= 0}
          data-interactive
          onpointerdown={stopPointer}
          onclick={() => browse(center - 1)}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <rect x="2.75" y="3.5" width="1.6" height="9" rx="0.8" fill="currentColor" />
            <path d="M5.4 8.43a.5.5 0 0 1 0-.86l6.58-3.88a.5.5 0 0 1 .75.43v7.76a.5.5 0 0 1-.75.43L5.4 8.43Z" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          class="ctrl-btn is-play"
          class:is-active={isPlaying}
          aria-label={i18n.t(isPlaying ? 'slide02.pause' : 'slide02.play')}
          aria-pressed={isPlaying}
          disabled={!canPreview}
          data-interactive
          onpointerdown={stopPointer}
          onclick={toggleActivePreview}
        >
          {#if isPlaying}
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <rect x="4" y="3.2" width="2.8" height="9.6" rx="0.95" fill="currentColor" />
              <rect x="9.2" y="3.2" width="2.8" height="9.6" rx="0.95" fill="currentColor" />
            </svg>
          {:else}
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M4.6 3.55a.65.65 0 0 1 .98-.56l7.52 4.45a.65.65 0 0 1 0 1.12l-7.52 4.45a.65.65 0 0 1-.98-.56V3.55Z" fill="currentColor" />
            </svg>
          {/if}
        </button>
        <button
          type="button"
          class="ctrl-btn"
          aria-label={i18n.t('slide01.next')}
          disabled={center >= last}
          data-interactive
          onpointerdown={stopPointer}
          onclick={() => browse(center + 1)}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10.6 7.57a.5.5 0 0 1 0 .86l-6.58 3.88a.5.5 0 0 1-.75-.43V4.12a.5.5 0 0 1 .75-.43l6.58 3.88Z" fill="currentColor" />
            <rect x="11.65" y="3.5" width="1.6" height="9" rx="0.8" fill="currentColor" />
          </svg>
        </button>
      </div>
      {#if isTrackActive}
        <span
          class="readout-progress"
          class:is-playing={isPlaying}
          style={`transform: scaleX(${playbackProgress.toFixed(4)})`}
          aria-hidden="true"
        ></span>
      {/if}
    </div>
  {/if}

  <div class="rail-block" class:is-scrubbing={railActive}>
    <div
      bind:this={rail}
      class="rail"
      class:is-active={railActive}
      role="presentation"
      data-interactive
      onpointerdown={railDown}
      onpointermove={railMove}
      onpointerup={railUp}
      onpointercancel={railUp}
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
          <span class="thumb-core"></span>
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
    gap: clamp(10px, 2svh, 16px);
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
      padding 420ms cubic-bezier(0.22, 1, 0.36, 1),
      border-radius 420ms cubic-bezier(0.22, 1, 0.36, 1),
      background 300ms ease,
      box-shadow 360ms cubic-bezier(0.22, 1, 0.36, 1);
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

  .swatch-strip.is-expanded {
    padding: 6px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--bg) 68%, color-mix(in srgb, var(--text-primary) 14%, transparent));
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 16%, transparent),
      0 14px 32px -10px rgba(0, 0, 0, 0.48);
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
    overflow: hidden;
    cursor: pointer;
    box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--bg) 78%, transparent);
    -webkit-tap-highlight-color: transparent;
    transition:
      width 420ms cubic-bezier(0.22, 1, 0.36, 1),
      height 420ms cubic-bezier(0.22, 1, 0.36, 1),
      border-radius 420ms cubic-bezier(0.22, 1, 0.36, 1),
      margin-left 420ms cubic-bezier(0.22, 1, 0.36, 1),
      transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
      box-shadow 320ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .swatch-dot:first-child {
    margin-left: 0;
  }

  .swatch-dot:focus-visible {
    outline: 1.5px solid var(--accent);
    outline-offset: 2px;
    z-index: 3;
  }

  .swatch-strip.is-expanded .swatch-dot {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    margin-left: 6px;
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.2),
      0 4px 12px -3px rgba(0, 0, 0, 0.42);
  }

  .swatch-strip.is-expanded .swatch-dot:first-child {
    margin-left: 0;
  }

  .swatch-strip.is-expanded .swatch-dot.is-current {
    box-shadow:
      0 0 0 2px var(--accent),
      0 4px 12px -3px rgba(0, 0, 0, 0.42);
  }

  .swatch-strip.is-expanded .swatch-dot:hover {
    transform: translateY(-2px) scale(1.08);
    z-index: 2;
  }

  .swatch-strip.is-expanded .swatch-dot:active {
    transform: scale(0.94);
  }

  .swatch-cover {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transform: scale(0.72);
    pointer-events: none;
    transition:
      opacity 260ms ease,
      transform 420ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .swatch-strip.is-expanded .swatch-cover {
    opacity: 1;
    transform: scale(1);
  }

  .crate {
    position: relative;
    height: calc(var(--sleeve) + 72px);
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
    bottom: 18px;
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

  .record {
    position: absolute;
    top: 20px;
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

  .readout {
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 12px 11px 14px;
    border-radius: 18px;
    min-width: 0;
    --glass-fill: color-mix(in srgb, var(--text-primary) 7%, transparent);
    --glass-filter: blur(22px) saturate(160%);
  }

  .readout-info {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }

  .readout-head {
    display: flex;
    align-items: baseline;
    gap: 7px;
    min-width: 0;
  }

  .readout-rank {
    flex: none;
    font-family: var(--font-mono);
    font-size: 11px;
    letter-spacing: 0.08em;
    color: var(--accent);
  }

  .readout-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-display);
    font-size: 19px;
    line-height: 1.25;
    color: var(--text-primary);
  }

  .readout-sub {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    min-width: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .readout-album {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-muted);
  }

  .sep {
    flex: none;
    opacity: 0.45;
  }

  .readout-controls {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: none;
  }

  .ctrl-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      transform 140ms cubic-bezier(0.22, 1, 0.36, 1),
      background 160ms ease,
      color 160ms ease,
      opacity 160ms ease;
  }

  .ctrl-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .ctrl-btn:active:not(:disabled) {
    transform: scale(0.9);
  }

  .ctrl-btn:disabled {
    opacity: 0.28;
    cursor: default;
  }

  .ctrl-btn:focus-visible {
    outline: 1.5px solid var(--accent);
    outline-offset: 1px;
  }

  .ctrl-btn.is-play {
    width: 34px;
    height: 34px;
    background: color-mix(in srgb, var(--text-primary) 12%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 12%, transparent);
  }

  .ctrl-btn.is-play:hover:not(:disabled) {
    background: color-mix(in srgb, var(--text-primary) 18%, transparent);
  }

  .ctrl-btn.is-play.is-active {
    background: var(--text-primary);
    color: var(--bg);
    box-shadow: none;
  }

  .readout-progress {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2;
    height: 2px;
    background: var(--accent);
    transform-origin: left center;
    opacity: 0.45;
    pointer-events: none;
    transition: opacity 200ms ease;
  }

  .readout-progress.is-playing {
    opacity: 0.92;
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
    transform: translate3d(-50%, 0, 0);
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
      box-shadow 180ms ease;
  }

  .thumb.is-pressed {
    transform: scale(1.36, 1.24);
    transition:
      transform var(--dur-glass-rise) var(--ease-glass-rise),
      box-shadow 100ms ease;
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

  @media (prefers-reduced-motion: reduce) {
    .swatch-strip,
    .swatch-dot,
    .swatch-cover,
    .ctrl-btn {
      transition: none;
    }
  }
</style>
