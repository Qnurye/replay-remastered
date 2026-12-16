<script lang="ts">
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex, relativeLuminance } from '../../color';
  import { cueFor, resolveSides } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const WINDOW_WEIGHT = 22;
  const LENS_GAIN = 58;
  const LENS_SIGMA = 0.85;

  interface Stripe {
    song: RankedSong;
    hex: string;
    luminance: number;
    valid: boolean;
  }

  let ribbon = $state<HTMLElement>();
  let lens = $state<number | null>(null);
  let tintedRank: number | null = null;

  const portrait = $derived(report.portrait);
  const stripes = $derived<Stripe[]>(
    portrait.tracks.slice(0, 100).map((song) => {
      const hex = normalizeHex(song.artwork.bgColor);
      return { song, hex, luminance: relativeLuminance(hex), valid: song.artwork.hasSourceBg !== false };
    }),
  );
  const indexOfRank = (rank: number | null) => (rank === null ? -1 : stripes.findIndex((s) => s.song.rank === rank));

  const cut = $derived.by<[number, number] | null>(() => {
    if (portrait.light.cut) return portrait.light.cut;
    let best: [number, number] | null = null;
    let bestDelta = 0;
    for (let index = 1; index < stripes.length; index += 1) {
      const previous = stripes[index - 1];
      const current = stripes[index];
      if (!previous.valid || !current.valid) continue;
      const delta = Math.abs(current.luminance - previous.luminance);
      if (delta > bestDelta) {
        bestDelta = delta;
        best = [previous.song.rank, current.song.rank];
      }
    }
    return best;
  });

  const extremes = $derived.by(() => {
    if (portrait.light.validRanks.length) {
      return { darkest: portrait.light.uniqueDarkest, lightest: portrait.light.uniqueLightest };
    }
    const valid = stripes.filter((stripe) => stripe.valid);
    const unique = (pick: (a: number, b: number) => number) => {
      if (!valid.length) return null;
      const target = valid.reduce((acc, stripe) => pick(acc, stripe.luminance), valid[0].luminance);
      const matches = valid.filter((stripe) => stripe.luminance === target);
      return matches.length === 1 ? matches[0].song.rank : null;
    };
    return { darkest: unique(Math.min), lightest: unique(Math.max) };
  });

  const sideB = $derived(resolveSides(report).b);
  const notchRank = $derived(
    sideB && (sideB.rank === extremes.darkest || sideB.rank === extremes.lightest) ? sideB.rank : null,
  );

  const cutIndices = $derived(cut ? [indexOfRank(cut[0]), indexOfRank(cut[1])] : []);
  const activeIndex = $derived(lens === null ? null : Math.round(lens));
  const active = $derived(activeIndex === null ? null : stripes[activeIndex]);

  const weights = $derived(
    stripes.map((_, index) => {
      if (lens === null) return cutIndices.includes(index) ? WINDOW_WEIGHT : 1;
      return 1 + LENS_GAIN * Math.exp(-((index - lens) ** 2) / (2 * LENS_SIGMA ** 2));
    }),
  );

  const cue = $derived(cueFor(report, 'color-ribbon'));
  const fallback = $derived.by(() => {
    if (!cut) return { line: `${stripes.length} 张封面，排成一条。`, proof: null };
    const before = stripes[indexOfRank(cut[0])]?.song;
    const after = stripes[indexOfRank(cut[1])]?.song;
    if (!before || !after) return { line: `${stripes.length} 张封面，排成一条。`, proof: null };
    const darker = stripes[indexOfRank(cut[1])].luminance < stripes[indexOfRank(cut[0])].luminance;
    const named = after.name.length <= 8;
    const line = darker
      ? named
        ? `《${after.name}》把灯关了。`
        : `第 ${after.rank} 名，突然关灯。`
      : named
        ? `《${after.name}》把灯打开了。`
        : `第 ${after.rank} 名把灯打开了。`;
    return { line, proof: `${before.rank} ${before.name} · ${after.rank} ${after.name}` };
  });
  const line = $derived(cue?.line ?? fallback.line);
  const proof = $derived(cue ? cue.proof : fallback.proof);

  $effect(() => {
    const rank = active?.song.rank ?? null;
    if (rank === tintedRank) return;
    tintedRank = rank;
    onTintOverride?.(active ? buildSlidePalette(active.song.artwork) : null);
  });

  $effect(() => () => onTintOverride?.(null));

  function lensAt(event: PointerEvent) {
    if (!ribbon || !stripes.length) return;
    const bounds = ribbon.getBoundingClientRect();
    const position = ((event.clientX - bounds.left) / bounds.width) * stripes.length - 0.5;
    lens = Math.min(stripes.length - 1, Math.max(0, position));
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    ribbon?.setPointerCapture(event.pointerId);
    lensAt(event);
  }

  function move(event: PointerEvent) {
    if (event.pointerType === 'mouse' || ribbon?.hasPointerCapture(event.pointerId)) lensAt(event);
  }

  function release(event: PointerEvent) {
    if (event.pointerType !== 'mouse') lens = null;
  }

  function key(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Escape') lens = null;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const from = activeIndex ?? (step > 0 ? -1 : stripes.length);
    lens = Math.min(stripes.length - 1, Math.max(0, from + step));
  }
</script>

<article class="slide">
  <p class="masthead">
    <span class="kicker">Replay, Rewritten</span>
    <span class="year tabular">{report.year}</span>
  </p>

  <div
    bind:this={ribbon}
    class="ribbon"
    class:is-scrubbing={lens !== null}
    role="slider"
    tabindex="0"
    aria-label={`${stripes.length} 张封面的颜色`}
    aria-valuemin={1}
    aria-valuemax={stripes.length}
    aria-valuenow={active?.song.rank ?? 1}
    aria-valuetext={active ? `第 ${active.song.rank} 名，${active.song.name}，${active.song.artistName}` : line}
    data-interactive
    onpointerdown={down}
    onpointermove={move}
    onpointerup={release}
    onpointercancel={() => (lens = null)}
    onpointerleave={() => (lens = null)}
    onkeydown={key}
    onblur={() => (lens = null)}
  >
    {#each stripes as stripe, index (stripe.song.id)}
      {@const isWindow = lens === null && cutIndices.includes(index)}
      {@const isActive = index === activeIndex}
      <span
        class="stripe"
        class:is-window={isWindow}
        class:is-active={isActive}
        style={`flex-grow: ${weights[index]}; background: ${stripe.hex}`}
      >
        {#if isWindow}
          <img src={stripe.song.artwork.url} alt="" decoding="async" />
        {/if}
        {#if stripe.song.rank === notchRank}
          <span class="notch" aria-hidden="true"></span>
        {/if}
        {#if isActive}
          {@const palette = buildSlidePalette(stripe.song.artwork)}
          <span class="lens" style={`color: ${palette.textPrimary}; --lens-muted: ${palette.textSecondary}`}>
            <img src={stripe.song.artwork.url} alt="" decoding="async" />
            <span class="lens-rank tabular">{String(stripe.song.rank).padStart(2, '0')}</span>
            <span class="lens-title">{stripe.song.name}</span>
            <span class="lens-artist">{stripe.song.artistName}</span>
          </span>
        {/if}
      </span>
    {/each}
  </div>

  <section class="copy" aria-live="polite">
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .masthead {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin: 0;
  }

  .kicker {
    font-family: var(--font-display);
    font-style: italic;
    font-size: 17px;
    color: var(--text-secondary);
  }

  .year {
    font-size: 12px;
    letter-spacing: 0.24em;
    color: var(--text-muted);
  }

  .ribbon {
    display: flex;
    height: 360px;
    margin: 0 -24px;
    overflow: hidden;
    cursor: ew-resize;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }

  .ribbon:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .stripe {
    position: relative;
    flex-basis: 0;
    min-width: 0;
    overflow: hidden;
    transition: flex-grow 260ms var(--ease-tactile);
  }

  .ribbon.is-scrubbing .stripe {
    transition-duration: 120ms;
  }

  .stripe.is-window {
    box-shadow:
      inset 1px 0 0 var(--bg),
      inset -1px 0 0 var(--bg);
  }

  .stripe.is-window > img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .notch {
    position: absolute;
    top: 0;
    left: 50%;
    width: 1px;
    height: 18px;
    background: var(--bg);
  }

  .lens {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 14px 10px;
    min-width: 100px;
  }

  .lens img {
    width: 76px;
    height: 76px;
    object-fit: cover;
    margin-bottom: 8px;
    box-shadow: 0 8px 18px -8px rgba(0, 0, 0, 0.5);
  }

  .lens-rank {
    font-size: 11px;
    color: var(--lens-muted);
  }

  .lens-title,
  .lens-artist {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    max-width: 92px;
  }

  .lens-title {
    font-family: var(--font-display);
    font-size: 16px;
    line-height: 1.2;
  }

  .lens-artist {
    font-size: 11px;
    color: var(--lens-muted);
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 30px;
    line-height: 1.2;
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .stripe,
    .ribbon.is-scrubbing .stripe {
      transition: none;
    }
  }
</style>
