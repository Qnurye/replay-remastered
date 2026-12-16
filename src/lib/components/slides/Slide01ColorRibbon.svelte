<script lang="ts">
  import { untrack } from 'svelte';
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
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

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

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
  let stageWidth = $state(390);
  let displayPos = $state(0);
  let interacted = $state(false);
  let reducedMotion = $state(false);
  let dragging = $state(false);
  let restIndex = $state(0);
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

  const MOOD_WORDS: Record<Mood, [string, string]> = {
    muted: ['黑白', '低饱和 灰调'],
    dark: ['深色', '暗调'],
    light: ['明亮', '浅调'],
    warm: ['暖色', '琥珀'],
    cool: ['冷调', '蔚蓝'],
    balanced: ['冷暖', '交错'],
  };

  const words = $derived(MOOD_WORDS[mood]);

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  $effect(() => {
    if (!interacted || dragging) return;
    const resting = stripes[Math.min(last, Math.max(0, restIndex))];
    const rank = resting?.song.rank ?? null;
    if (rank === tintedRank) return;
    tintedRank = rank;
    onTintOverride?.(resting ? buildSlidePalette(resting.song.artwork) : null);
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
    aim(pos);
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    interacted = true;
    dragging = true;
    railPointer = event.pointerId;
    rail?.setPointerCapture(event.pointerId);
    railAt(event);
  }

  function railMove(event: PointerEvent) {
    if (railPointer === event.pointerId) railAt(event);
  }

  function railUp(event: PointerEvent) {
    if (railPointer !== event.pointerId) return;
    const landing = targetPos;
    syncController(displayPos);
    railPointer = null;
    browse(landing);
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
    return `transform: translate3d(${translateX.toFixed(2)}px, 0, ${translateZ.toFixed(2)}px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(4)}); z-index: ${zIndex}; opacity: ${fade.toFixed(3)}; --shade: ${shade.toFixed(3)}; --peek: ${peek.toFixed(3)}`;
  }

  const pad = (rank: number) => String(rank).padStart(2, '0');
</script>

<article class="slide">
  <header class="copy">
    <h1 class="mood" aria-label={`${words[0]}，${words[1]}，今年的主色调`}>
      <span class="mood-word">{words[0]}</span>
      <span class="mood-word is-second">{words[1]}</span>
    </h1>
    <p class="sub">今年的主色调</p>
  </header>

  <div
    class="crate"
    class:is-dragging={dragging}
    role="slider"
    tabindex="0"
    aria-label="唱片架，左右拨动翻找唱片"
    aria-valuemin={1}
    aria-valuemax={stripes.length}
    aria-valuenow={active?.song.rank ?? 1}
    aria-valuetext={active ? `年度单曲第 ${active.song.rank} 名，${active.song.name}，${active.song.artistName}` : ''}
    data-interactive
    bind:clientWidth={stageWidth}
    style={`--sleeve: ${sleeve}px`}
    onkeydown={key}
  >
    <div class="bin" aria-hidden="true"></div>
    <div class="row">
      {#each visible as index (stripes[index].song.id)}
        {@const stripe = stripes[index]}
        <div
          class="record"
          class:is-center={index === center}
          class:is-lit={Math.abs(index - displayPos) < 0.35}
          data-index={index}
          style={placement(index)}
        >
          <span class="disc" style={`--label: ${stripe.hex}`}></span>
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
    <div class="readout">
      <p class="readout-line">
        <span class="readout-rank tabular">#{pad(active.song.rank)}</span>
        <span class="readout-title">{active.song.name}</span>
        <span class="readout-meta">{active.song.artistName}</span>
      </p>
      <p class="hint" class:is-hidden={interacted} aria-hidden="true">
        <svg viewBox="0 0 16 10" width="16" height="10">
          <path d="M5 1L1 5l4 4M1 5h14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>左右拨动翻找唱片</span>
        <svg viewBox="0 0 16 10" width="16" height="10">
          <path d="M11 1l4 4-4 4M15 5H1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </p>
    </div>
  {/if}

  <div class="rail-block">
    <div
      bind:this={rail}
      class="rail"
      role="presentation"
      data-interactive
      style={`background: ${railGradient}`}
      onpointerdown={railDown}
      onpointermove={railMove}
      onpointerup={railUp}
      onpointercancel={railUp}
    >
      <span class="thumb-track" style={`transform: translate3d(${(thumbShare * 100).toFixed(3)}%, 0, 0)`}>
        <span class="thumb" style={`--thumb: ${active?.hex ?? 'transparent'}`} use:liquidGlass={{ variant: 'pill' }}>
          <span class="thumb-core"></span>
        </span>
      </span>
    </div>
    <p class="rail-scale tabular" aria-hidden="true">
      <span>#1</span>
      <span>拖动色带快速跳转</span>
      <span>#{stripes.length}</span>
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
    gap: clamp(6px, 1.2svh, 10px);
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

  .sub {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.16em;
    color: var(--text-muted);
  }

  .crate {
    position: relative;
    height: calc(var(--sleeve) + 36px);
    margin: 0 -24px;
    overflow: hidden;
    perspective: 820px;
    perspective-origin: 50% 42%;
    contain: layout style;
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

  .bin {
    position: absolute;
    left: 10%;
    right: 10%;
    bottom: 6px;
    height: 24px;
    border-radius: 50%;
    background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.34) 0%, transparent 72%);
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
    top: 10px;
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

  .sleeve {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 2px;
  }

  .record.is-lit .sleeve {
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.14),
      0 0 0 1px rgba(0, 0, 0, 0.35),
      0 26px 34px -18px rgba(0, 0, 0, 0.75),
      0 8px 14px -6px rgba(0, 0, 0, 0.4);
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
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    margin-top: -8px;
    min-width: 0;
    text-align: center;
  }

  .readout p {
    margin: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .readout-line {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 8px;
    width: 100%;
  }

  .readout-rank {
    flex: none;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.12em;
    color: var(--accent);
  }

  .readout-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-display);
    font-size: 18px;
    line-height: 1.25;
    color: var(--text-primary);
  }

  .readout-meta {
    flex: none;
    max-width: 38%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .readout .hint {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
    transition: opacity 260ms ease;
  }

  .readout .hint.is-hidden {
    opacity: 0;
  }

  .rail-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .rail {
    position: relative;
    height: 22px;
    border-radius: 3px;
    cursor: ew-resize;
    touch-action: none;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }

  .thumb-track {
    position: absolute;
    inset: -6px 0;
    pointer-events: none;
    will-change: transform;
  }

  .thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -9px;
    display: flex;
    box-sizing: border-box;
    width: 18px;
    padding: 4px 5px;
    border-radius: 999px;
    pointer-events: none;
  }

  .thumb-core {
    flex: 1;
    border-radius: 999px;
    background: var(--thumb);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5);
  }

  .rail-scale {
    display: flex;
    justify-content: space-between;
    margin: 0;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  @media (max-height: 700px) {
    .mood {
      font-size: clamp(34px, 10vw, 44px);
    }

    .readout .hint {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .readout .hint {
      transition: none;
    }
  }
</style>
