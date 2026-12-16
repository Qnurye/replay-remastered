<script lang="ts" module>
  import type { PortraitCue, RankedSong, ReplayReport, SlideId } from '../../types';

  export interface ResolvedSides {
    a: RankedSong;
    b: RankedSong | null;
    birthYear: number | null;
    listeningAge: number | null;
  }

  export function trackAt(report: ReplayReport, rank: number | null | undefined): RankedSong | null {
    if (rank === null || rank === undefined) return null;
    return report.portrait.tracks.find((song) => song.rank === rank) ?? null;
  }

  export function cueFor(report: ReplayReport, id: SlideId): PortraitCue | null {
    const cue = report.portrait.cues[id];
    return cue && cue.line.trim() ? cue : null;
  }

  export function clock(seconds: number): string {
    const whole = Math.max(0, Math.round(seconds));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const rest = String(whole % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
  }

  export function resolveSides(report: ReplayReport): ResolvedSides {
    const { portrait } = report;
    const tracks = portrait.tracks.length ? portrait.tracks : report.topSongs;
    const a = trackAt(report, portrait.sides.a) ?? tracks[0] ?? report.topSong;
    const dated = tracks.filter((song) => song.releaseYear > 0 && song.releaseYear <= report.year);
    const meanYear = dated.length ? dated.reduce((sum, song) => sum + song.releaseYear, 0) / dated.length : null;
    const birthYear = portrait.age.birthYear ?? (meanYear === null ? null : Math.floor(meanYear + 0.5));
    const listeningAge =
      portrait.age.listeningAge ??
      (birthYear === null ? null : Math.min(88, Math.max(16, report.year - birthYear + 18)));
    const portraitComputed = portrait.age.birthYear !== null;
    const nearest = () => {
      if (birthYear === null) return null;
      const candidates = dated.filter((song) => song.id !== a.id && !(song.isrc && song.isrc === a.isrc));
      return (
        [...candidates].sort(
          (x, y) => Math.abs(x.releaseYear - birthYear) - Math.abs(y.releaseYear - birthYear) || x.rank - y.rank,
        )[0] ?? null
      );
    };
    const b = trackAt(report, portrait.sides.b) ?? (portraitComputed ? null : nearest());
    return { a, b, birthYear, listeningAge };
  }
</script>

<script lang="ts">
  import type { PreviewPlayerSnapshot, ReleaseYearBucket } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { normalizeHex } from '../../color';
  import { observeReducedMotion } from '../../motion/transition';

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onOpenFacts?: () => void;
  }

  let { report, player, onOpenFacts }: Props = $props();

  const START_AGE = 18;
  const ROLL_MS = 1100;
  const PAUSE_MS = 260;
  const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

  let reducedMotion = $state(false);
  let shownAge = $state(START_AGE);
  let settled = $state(false);
  let revealed = $state(false);
  let peekYear = $state<number | null>(null);
  let rail = $state<HTMLElement>();
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));
  $effect(() => player?.subscribe((next) => (snapshot = next)));

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const age = $derived(sides.listeningAge);
  const cue = $derived(cueFor(report, 'release-era'));

  const line = $derived.by(() => {
    if (cue) return cue.line;
    if (!sideB || sides.birthYear === null) return '这张榜，没有写年份。';
    return `耳朵长在 ${sides.birthYear}，B 面在第 ${sideB.rank} 名。`;
  });
  const proof = $derived(cue ? cue.proof : sideB ? `${sideB.artistName} · ${sideB.releaseYear}` : null);
  const revealCaption = $derived(
    cue?.reveal ?? (sideB ? `B · #${sideB.rank} ${sideB.name} · ${sideB.artistName} · ${sideB.releaseYear}` : ''),
  );

  const buckets = $derived(report.releaseEra.buckets);
  const homeYear = $derived(sideB?.releaseYear ?? sideA.releaseYear);
  const activeYear = $derived(peekYear ?? homeYear);
  const activeBucket = $derived<ReleaseYearBucket | undefined>(buckets.find((bucket) => bucket.year === activeYear));
  const railTotal = $derived(buckets.reduce((sum, bucket) => sum + bucket.count, 0) || 1);

  const activePreview = $derived(
    snapshot.activeSongId === sideA.id ? sideA : sideB && snapshot.activeSongId === sideB.id ? sideB : null,
  );
  const previewProgress = $derived(
    activePreview && snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0,
  );

  const digitColumns = $derived.by(() => {
    const value = Math.max(0, shownAge);
    const units = value % 10;
    const tens = Math.floor(value / 10) + Math.max(0, units - 9);
    return age !== null && age >= 10 ? [tens, units] : [units];
  });

  $effect(() => {
    const target = age;
    if (target === null) {
      settled = true;
      return;
    }
    if (reducedMotion) {
      shownAge = target;
      settled = true;
      return;
    }
    const from = Math.min(START_AGE, target);
    const started = performance.now();
    settled = false;
    let frame = requestAnimationFrame(function roll(now) {
      const t = Math.min(1, (now - started) / ROLL_MS);
      shownAge = from + (target - from) * (1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(roll);
      else {
        shownAge = target;
        settled = true;
      }
    });
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (!settled || revealed || !sideB) return;
    if (reducedMotion) {
      revealed = true;
      return;
    }
    const timer = setTimeout(() => (revealed = true), PAUSE_MS);
    return () => clearTimeout(timer);
  });

  function listen(song: RankedSong | null) {
    if (!song || !player) return;
    void player.toggle(song);
  }

  function pressB() {
    if (!revealed) revealed = true;
    else listen(sideB);
  }

  function yearAt(event: PointerEvent) {
    if (!rail || !buckets.length) return;
    const bounds = rail.getBoundingClientRect();
    const target = ((event.clientX - bounds.left) / bounds.width) * railTotal;
    let cursor = 0;
    for (const bucket of buckets) {
      cursor += bucket.count;
      if (target <= cursor) {
        peekYear = bucket.year;
        return;
      }
    }
    peekYear = buckets[buckets.length - 1].year;
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    rail?.setPointerCapture(event.pointerId);
    yearAt(event);
  }

  function railMove(event: PointerEvent) {
    if (rail?.hasPointerCapture(event.pointerId)) yearAt(event);
  }

  function railKey(event: KeyboardEvent) {
    const index = buckets.findIndex((bucket) => bucket.year === activeYear);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const next = buckets[Math.min(buckets.length - 1, Math.max(0, index + step))];
    if (next) peekYear = next.year;
  }
</script>

<article class="slide">
  <button
    type="button"
    class="age"
    aria-label={age === null ? '音乐年龄未知，查看怎么算的' : `音乐年龄 ${age} 岁，查看怎么算的`}
    onclick={() => onOpenFacts?.()}
  >
    <span class="numeral tabular" aria-hidden="true">
      {#if age === null}
        <span class="digit-static">--</span>
      {:else}
        {#each digitColumns as position, index (index)}
          <span class="digit-window">
            <span class="digit-reel" style={`transform: translateY(${-position}em)`}>
              {#each DIGITS as digit, slot (slot)}
                <span class="digit">{digit}</span>
              {/each}
            </span>
          </span>
        {/each}
      {/if}
    </span>
    <span class="unit">岁</span>
  </button>

  <div class="sleeve-stage">
    <div class="sleeve" class:is-revealed={revealed} class:has-b={Boolean(sideB)} data-interactive>
      <button
        type="button"
        class="face face-a"
        class:is-playing={activePreview?.id === sideA.id && snapshot.isPlaying}
        aria-label={`A 面：${sideA.name}，${player ? '试听' : sideA.artistName}`}
        onclick={() => listen(sideA)}
      >
        <img src={sideA.artwork.url} alt="" width="260" height="260" decoding="async" />
        <span class="side-mark">A</span>
      </button>
      {#if sideB}
        <button
          type="button"
          class="face face-b"
          class:is-playing={activePreview?.id === sideB.id && snapshot.isPlaying}
          aria-label={revealed ? `B 面：${sideB.name}，${player ? '试听' : sideB.artistName}` : '翻开 B 面'}
          onclick={pressB}
        >
          <img src={sideB.artwork.url} alt="" width="260" height="260" decoding="async" />
          <span class="side-mark">B</span>
        </button>
      {/if}
      <span class="hairline" style={`transform: scaleX(${previewProgress})`} aria-hidden="true"></span>
    </div>
  </div>

  <div class="controls" data-interactive>
    {#if sideB && !revealed}
      <button type="button" class="text-button" onclick={() => (revealed = true)}>翻面</button>
    {:else if sideB && player}
      <div class="ab-toggle" role="group" aria-label="对听">
        <button
          type="button"
          aria-pressed={activePreview?.id === sideA.id && snapshot.isPlaying}
          onclick={() => listen(sideA)}>听 A 面</button
        >
        <button
          type="button"
          aria-pressed={activePreview?.id === sideB.id && snapshot.isPlaying}
          onclick={() => listen(sideB)}>听 B 面</button
        >
      </div>
      {#if activePreview && snapshot.mode === 'synth'}
        <span class="synth-tag">合成示范</span>
      {/if}
    {/if}
  </div>

  <section class="copy" class:is-visible={revealed || !sideB} aria-live="polite">
    {#if sideB && revealCaption}
      <p class="reveal tabular">{revealCaption}</p>
    {/if}
    <p class="line">{line}</p>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>

  {#if buckets.length > 1}
    <section class="years">
      <div
        bind:this={rail}
        class="rail"
        role="slider"
        tabindex="0"
        aria-label="发行年份"
        aria-valuemin={buckets[0].year}
        aria-valuemax={buckets[buckets.length - 1].year}
        aria-valuenow={activeYear}
        aria-valuetext={activeBucket ? `${activeBucket.year} 年，${activeBucket.count} 首` : String(activeYear)}
        data-interactive
        onpointerdown={railDown}
        onpointermove={railMove}
        onkeydown={railKey}
      >
        {#each buckets as bucket (bucket.year)}
          <span
            class="year-cell"
            class:is-active={bucket.year === activeYear}
            class:is-home={bucket.year === homeYear}
            style={`flex-grow: ${bucket.count}; background: ${normalizeHex(bucket.topSong.artwork.bgColor)}`}
          ></span>
        {/each}
      </div>
      <div class="year-readout">
        {#if activeBucket}
          <p class="tabular">
            <span class="year-number">{activeBucket.year}</span>
            <span>{activeBucket.count} 首 · {activeBucket.topSong.name}</span>
          </p>
        {/if}
        {#if peekYear !== null && peekYear !== homeYear}
          <button type="button" class="text-button" data-interactive onclick={() => (peekYear = null)}>
            {sideB ? '回到 B 面' : '回到 A 面'}
          </button>
        {/if}
      </div>
    </section>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    padding-top: 4px;
  }

  .age {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    color: var(--text-primary);
  }

  .age:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 6px;
  }

  .numeral {
    display: inline-flex;
    font-family: var(--font-display);
    font-size: 124px;
    line-height: 1;
    letter-spacing: -0.04em;
  }

  .digit-window {
    display: inline-block;
    height: 1em;
    overflow: hidden;
  }

  .digit-reel {
    display: flex;
    flex-direction: column;
    will-change: transform;
  }

  .digit,
  .digit-static {
    display: block;
    height: 1em;
    line-height: 1;
    text-align: center;
  }

  .unit {
    font-family: var(--font-display);
    font-size: 30px;
    color: var(--text-secondary);
  }

  .sleeve-stage {
    display: flex;
    justify-content: center;
    width: 100%;
  }

  .sleeve {
    position: relative;
    width: min(260px, 74vw);
    aspect-ratio: 1;
  }

  .face {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: var(--bg-elevated);
    cursor: pointer;
    box-shadow: 0 24px 48px -24px rgba(0, 0, 0, 0.6);
    transition:
      transform 520ms var(--ease-editorial),
      filter 520ms var(--ease-editorial),
      box-shadow 240ms ease;
  }

  .face img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .face:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 3px;
  }

  .face-a {
    z-index: 2;
  }

  .face-b {
    z-index: 1;
    transform: translateX(10px);
  }

  .face.is-playing {
    box-shadow:
      0 0 0 1px var(--accent),
      0 24px 48px -24px rgba(0, 0, 0, 0.6);
  }

  .sleeve.is-revealed .face-a {
    transform: translateX(-14px) scale(0.94);
    filter: brightness(0.72);
  }

  .sleeve.is-revealed .face-b {
    z-index: 3;
    transform: none;
    animation: slide-out 620ms var(--ease-editorial) both;
  }

  @keyframes slide-out {
    0% {
      z-index: 1;
      transform: translateX(10px);
    }
    48% {
      z-index: 1;
      transform: translateX(58%) rotate(1.5deg);
    }
    52% {
      z-index: 3;
      transform: translateX(58%) rotate(1.5deg);
    }
    100% {
      z-index: 3;
      transform: none;
    }
  }

  .side-mark {
    position: absolute;
    left: 10px;
    top: 10px;
    padding: 2px 8px;
    border-radius: 2px;
    background: rgba(17, 16, 15, 0.56);
    font-family: var(--font-display);
    font-size: 16px;
    line-height: 1.2;
    color: #fff;
  }

  .hairline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: -8px;
    height: 1px;
    background: var(--accent);
    transform-origin: left center;
  }

  .controls {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 28px;
    font-family: var(--font-ui);
  }

  .text-button {
    padding: 4px 0;
    border: 0;
    border-bottom: 1px solid var(--text-muted);
    background: none;
    font-size: 13px;
    letter-spacing: 0.08em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .text-button:hover,
  .text-button:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
  }

  .ab-toggle {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: 999px;
    overflow: hidden;
  }

  .ab-toggle button {
    padding: 5px 14px;
    border: 0;
    background: none;
    font-size: 12px;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .ab-toggle button[aria-pressed='true'] {
    background: var(--text-primary);
    color: var(--bg);
  }

  .ab-toggle button:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -3px;
  }

  .synth-tag {
    font-size: 10px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .copy {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    text-align: center;
    opacity: 0;
    transform: translateY(6px);
    transition:
      opacity 420ms var(--ease-editorial),
      transform 420ms var(--ease-editorial);
  }

  .copy.is-visible {
    opacity: 1;
    transform: none;
  }

  .reveal {
    margin: 0;
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--accent);
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-size: 24px;
    line-height: 1.3;
    color: var(--text-primary);
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .years {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .rail {
    display: flex;
    align-items: flex-end;
    height: 22px;
    cursor: ew-resize;
    touch-action: pan-y;
  }

  .rail:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .year-cell {
    flex-basis: 0;
    min-width: 1px;
    height: 10px;
    transition: height 180ms var(--ease-tactile);
  }

  .year-cell.is-home {
    height: 14px;
  }

  .year-cell.is-active {
    height: 22px;
  }

  .year-readout {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    min-height: 26px;
  }

  .year-readout p {
    display: flex;
    gap: 10px;
    min-width: 0;
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .year-number {
    color: var(--text-primary);
  }

  @media (prefers-reduced-motion: reduce) {
    .face,
    .copy,
    .year-cell,
    .digit-reel {
      transition: none;
    }

    .sleeve.is-revealed .face-b {
      animation: none;
    }
  }
</style>
