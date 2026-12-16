<script lang="ts">
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, hexToRgb, normalizeHex, rgbToHsl } from '../../color';
  import { observeReducedMotion } from '../../motion/transition';
  import { heroCover } from '../../motion/ribbon-drop';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const PX_PER_RECORD = 34;
  const CLAIM_PX = 5;
  const VISIBLE_RADIUS = 6;
  const SLEEVE = 220;
  const SIDE_OFFSET = 126;
  const STACK_OFFSET = 30;
  const ANGLE = 48;
  const DEPTH = 150;
  const VELOCITY_WINDOW_MS = 80;
  const FRICTION_MS = 240;
  const SPRING = 0.016;
  const EDGE_RESISTANCE = 0.35;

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
    startPos: number;
    claimed: boolean;
    samples: Array<{ t: number; pos: number }>;
  }

  let stage = $state<HTMLElement>();
  let rail = $state<HTMLElement>();
  let pos = $state(0);
  let interacted = $state(false);
  let reducedMotion = $state(false);
  let drag: Drag | null = null;
  let railPointer: number | null = null;
  let frame = 0;
  let velocity = 0;
  let target = 0;
  let lastTime = 0;
  let tintedRank: number | null = null;

  const portrait = $derived(report.portrait);
  const stripes = $derived<Stripe[]>(
    portrait.tracks.slice(0, 100).map((song) => ({
      song,
      hex: normalizeHex(song.artwork.bgColor),
      valid: song.artwork.hasSourceBg !== false,
    })),
  );
  const last = $derived(Math.max(0, stripes.length - 1));
  const center = $derived(Math.min(last, Math.max(0, Math.round(pos))));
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
  const thumbShare = $derived(stripes.length ? (Math.min(last, Math.max(0, pos)) + 0.5) / stripes.length : 0);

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
    muted: ['黑白', '低饱和 · 灰调'],
    dark: ['深色', '暗调'],
    light: ['明亮', '浅调'],
    warm: ['暖色', '琥珀'],
    cool: ['冷调', '蔚蓝'],
    balanced: ['冷暖', '交错'],
  };

  const words = $derived(MOOD_WORDS[mood]);

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  $effect(() => {
    if (!interacted) return;
    const rank = active?.song.rank ?? null;
    if (rank === tintedRank) return;
    tintedRank = rank;
    onTintOverride?.(active ? buildSlidePalette(active.song.artwork) : null);
  });

  $effect(() => () => {
    cancelAnimationFrame(frame);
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

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function tick(now: number) {
    const elapsed = Math.min(48, now - lastTime);
    lastTime = now;
    let next = pos;
    for (let step = 0; step < elapsed; step += 4) {
      const dt = Math.min(4, elapsed - step);
      velocity += (-SPRING * SPRING * (next - target) - 2 * SPRING * velocity) * dt;
      next += velocity * dt;
    }
    if (Math.abs(next - target) < 0.002 && Math.abs(velocity) < 0.0004) {
      pos = target;
      stop();
      return;
    }
    pos = next;
    frame = requestAnimationFrame(tick);
  }

  function glideTo(index: number, initialVelocity = 0) {
    stop();
    target = clamp(index);
    if (reducedMotion) {
      pos = target;
      return;
    }
    velocity = initialVelocity;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function browse(index: number) {
    interacted = true;
    glideTo(Math.round(index));
  }

  function releaseVelocity(samples: Drag['samples']) {
    const latest = samples[samples.length - 1];
    const first = samples.find((sample) => latest.t - sample.t <= VELOCITY_WINDOW_MS) ?? latest;
    const elapsed = latest.t - first.t;
    return elapsed > 0 ? (latest.pos - first.pos) / elapsed : 0;
  }

  function stageDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    stop();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPos: pos,
      claimed: false,
      samples: [{ t: event.timeStamp, pos }],
    };
  }

  function stageMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.claimed) {
      if (Math.abs(dx) <= CLAIM_PX) return;
      if (Math.abs(dx) < Math.abs(dy)) {
        drag = null;
        glideTo(Math.round(pos));
        return;
      }
      drag.claimed = true;
      drag.startX = event.clientX;
      interacted = true;
      stage?.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    pos = resist(drag.startPos - (event.clientX - drag.startX) / PX_PER_RECORD);
    drag.samples.push({ t: event.timeStamp, pos });
    if (drag.samples.length > 16) drag.samples.shift();
  }

  function stageUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    drag = null;
    if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    if (finished.claimed) {
      finished.samples.push({ t: event.timeStamp, pos });
      const speed = releaseVelocity(finished.samples);
      glideTo(Math.round(pos + speed * FRICTION_MS), speed);
      return;
    }
    browse(tappedIndex(event));
  }

  function tappedIndex(event: PointerEvent) {
    const bounds = stage?.getBoundingClientRect();
    if (!bounds) return center;
    const offset = event.clientX - (bounds.left + bounds.width / 2);
    if (Math.abs(offset) <= SLEEVE / 2) return center;
    const side = Math.sign(offset);
    const hit = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((element) => element.closest<HTMLElement>('[data-index]'))
      .find((element) => element && Number(element.dataset.index) !== center);
    const index = hit ? Number(hit.dataset.index) : NaN;
    return Number.isFinite(index) && Math.sign(index - center) === side ? index : center + side;
  }

  function stageCancel() {
    drag = null;
    glideTo(Math.round(pos));
  }

  function railAt(event: PointerEvent) {
    if (!rail || !stripes.length) return;
    const bounds = rail.getBoundingClientRect();
    pos = clamp(((event.clientX - bounds.left) / bounds.width) * stripes.length - 0.5);
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    stop();
    interacted = true;
    railPointer = event.pointerId;
    rail?.setPointerCapture(event.pointerId);
    railAt(event);
  }

  function railMove(event: PointerEvent) {
    if (railPointer === event.pointerId) railAt(event);
  }

  function railUp(event: PointerEvent) {
    if (railPointer !== event.pointerId) return;
    railPointer = null;
    glideTo(Math.round(pos));
  }

  function key(event: KeyboardEvent) {
    const jump = event.key === 'Home' ? -last : event.key === 'End' ? last : 0;
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : jump;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    browse(center + step);
  }

  function placement(index: number) {
    const offset = index - pos;
    const distance = Math.abs(offset);
    const near = Math.min(1, distance);
    const far = Math.max(0, distance - 1);
    const side = Math.sign(offset);
    const x = side * (near * SIDE_OFFSET + far * STACK_OFFSET);
    const z = -(near * DEPTH + far * 14);
    const rotate = -side * near * ANGLE;
    const shade = Math.min(0.68, near * 0.36 + far * 0.06);
    const fade = Math.max(0, Math.min(1, VISIBLE_RADIUS + 0.5 - distance));
    const peek = Math.max(0, 1 - distance * 1.6);
    const layer = 200 - Math.round(distance * 10);
    return `transform: translate3d(${x.toFixed(2)}px, 0, ${z.toFixed(2)}px) rotateY(${rotate.toFixed(2)}deg); z-index: ${layer}; opacity: ${fade.toFixed(3)}; --shade: ${shade.toFixed(3)}; --peek: ${peek.toFixed(3)}`;
  }

  const pad = (rank: number) => String(rank).padStart(2, '0');
</script>

<article class="slide">
  <header class="copy">
    <h1 class="mood" aria-label={`${words[0]} · ${words[1]}，今年的主色调`}>
      <span class="mood-word">{words[0]}</span>
      <span class="mood-word is-second">{words[1]}</span>
    </h1>
    <p class="sub">今年的主色调</p>
  </header>

  <div
    bind:this={stage}
    class="crate"
    role="slider"
    tabindex="0"
    aria-label="唱片架，左右拨动翻找唱片"
    aria-valuemin={1}
    aria-valuemax={stripes.length}
    aria-valuenow={active?.song.rank ?? 1}
    aria-valuetext={active ? `年度单曲第 ${active.song.rank} 名，${active.song.name}，${active.song.artistName}` : ''}
    data-interactive
    style={`--sleeve: ${SLEEVE}px`}
    onpointerdown={stageDown}
    onpointermove={stageMove}
    onpointerup={stageUp}
    onpointercancel={stageCancel}
    onkeydown={key}
  >
    <div class="bin" aria-hidden="true"></div>
    <div class="row">
      {#each visible as index (stripes[index].song.id)}
        {@const stripe = stripes[index]}
        <div class="record" class:is-center={index === center} data-index={index} style={placement(index)}>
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
              <img src={stripe.song.artwork.url} alt="" width={SLEEVE} height={SLEEVE} decoding="async" draggable="false" />
              <span class="shade"></span>
            </span>
          {:else}
            <span class="sleeve" style={`background: ${stripe.hex}`}>
              <img src={stripe.song.artwork.url} alt="" width={SLEEVE} height={SLEEVE} decoding="async" draggable="false" />
              <span class="shade"></span>
            </span>
          {/if}
        </div>
      {/each}
    </div>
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
      <span class="thumb" style={`left: ${(thumbShare * 100).toFixed(3)}%; --thumb: ${active?.hex ?? 'transparent'}`}></span>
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
    gap: 16px;
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mood {
    display: flex;
    flex-direction: column;
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(42px, 12vw, 54px);
    line-height: 1.02;
    letter-spacing: 0.02em;
    color: var(--text-primary);
  }

  .mood-word {
    white-space: nowrap;
  }

  .mood-word.is-second {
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
    height: calc(var(--sleeve) + 40px);
    margin: 0 -24px;
    overflow: hidden;
    perspective: 760px;
    perspective-origin: 50% 40%;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .crate:active {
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
    background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.42), transparent 70%);
    filter: blur(6px);
  }

  .row {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
  }

  .record {
    position: absolute;
    top: 12px;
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
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.08),
      0 10px 22px -10px rgba(0, 0, 0, 0.7);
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

  .thumb {
    position: absolute;
    top: -5px;
    bottom: -5px;
    width: 10px;
    margin-left: -5px;
    border-radius: 3px;
    background: var(--thumb);
    box-shadow:
      0 0 0 2px var(--text-primary),
      0 0 14px 2px color-mix(in srgb, var(--text-primary) 45%, transparent);
    pointer-events: none;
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

  @media (prefers-reduced-motion: reduce) {
    .readout .hint {
      transition: none;
    }
  }
</style>
