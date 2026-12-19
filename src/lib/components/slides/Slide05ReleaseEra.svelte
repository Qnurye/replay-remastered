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
  import { tick } from 'svelte';
  import type { PreviewPlayerSnapshot, ReleaseYearBucket } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { normalizeHex, relativeLuminance } from '../../color';
  import { observeReducedMotion } from '../../motion/transition';
  import { heroCover, triggerRibbonDrop } from '../../motion/ribbon-drop';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { i18n } from '../../i18n/store.svelte';

  type Face = 'a' | 'b';
  type Side = -1 | 1;
  type Phase = 'split' | 'settle';

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onOpenFacts?: () => void;
  }

  interface Press {
    pointerId: number;
    face: Face;
    startX: number;
    startY: number;
    samples: Array<{ t: number; x: number }>;
  }

  let { report, player, onOpenFacts }: Props = $props();

  const START_AGE = 18;
  const ROLL_MS = 1100;
  const PAUSE_MS = 260;
  const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
  const SPLIT_MS = 210;
  const SETTLE_MS = 270;
  const SPLIT_SHIFT = 50;
  const SWAP_DISTANCE = 52;
  const DRAG_SLOP = 6;
  const FLICK_DISTANCE = 18;
  const FLICK_VELOCITY = 0.5;
  const VELOCITY_WINDOW_MS = 90;
  const MAX_DRAG_TURN = 6;
  const REST_FRONT = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
  const REST_BACK = 'translate3d(-32px, 6px, 0) scale(0.9) rotate(-2.5deg)';

  let reducedMotion = $state(false);
  let shownAge = $state(START_AGE);
  let settled = $state(false);
  let introDone = $state(false);
  let frontFace = $state<Face>('a');
  let swapping = $state<null | 'to-a' | 'to-b'>(null);
  let phase = $state<Phase | null>(null);
  let swapDirection = $state<Side>(-1);
  let dragX = $state(0);
  let dragging = $state(false);
  let peekYear = $state<number | null>(null);
  let rail = $state<HTMLElement>();
  let stage = $state<HTMLElement>();
  let bodyB = $state<HTMLElement>();
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  let press: Press | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));
  $effect(() => player?.subscribe((next) => (snapshot = next)));
  $effect(() => () => timers.forEach(clearTimeout));
  $effect(() => (swapping ? acquireProMotionBoost() : undefined));
  $effect(() => (dragging ? acquireProMotionBoost() : undefined));

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const age = $derived(sides.listeningAge);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const activeFace = $derived<Face>(frontFace === 'b' && sideB ? 'b' : 'a');
  const front = $derived(activeFace === 'b' && sideB ? sideB : sideA);
  const tagA = $derived(sideA.rank === 1 ? i18n.t('slide05.topOne') : i18n.t('slide06.trackRank', { rank: sideA.rank }));
  const tagB = $derived(sideB ? i18n.t('slide05.sideB', { rank: sideB.rank }) : '');
  const ageUnit = $derived(i18n.t('slide05.ageUnit'));
  const toggleAria = $derived(i18n.t('slide05.toggleAria'));
  const quote = (song: RankedSong) => (i18n.locale === 'zh' ? `《${song.name}》` : song.name);
  const faceOptions = $derived(
    sideB
      ? [
          { value: 'a', label: tagA },
          { value: 'b', label: tagB },
        ]
      : [],
  );

  function effectiveYear(song: RankedSong) {
    return report.portrait.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  }

  const frontYear = $derived(effectiveYear(front));
  const frontTag = $derived(activeFace === 'b' && sideB ? tagB : tagA);

  const buckets = $derived(report.releaseEra.buckets);
  const homeYear = $derived(front.releaseYear);
  const activeYear = $derived(peekYear ?? homeYear);
  const activeBucket = $derived<ReleaseYearBucket | undefined>(buckets.find((bucket) => bucket.year === activeYear));
  const railTotal = $derived(buckets.reduce((sum, bucket) => sum + bucket.count, 0) || 1);
  const pageBg = $derived(normalizeHex(report.releaseEra.palette.bg));
  const pageIsDark = $derived(relativeLuminance(pageBg) < 0.18);

  function ensureBarContrast(cellHex: string, bgHex: string) {
    if (Math.abs(relativeLuminance(cellHex) - relativeLuminance(bgHex)) >= 0.14) return cellHex;
    const bgIsDark = relativeLuminance(bgHex) < 0.18;
    return `color-mix(in oklch, ${cellHex} 62%, ${bgIsDark ? '#ffffff' : '#11100f'})`;
  }

  const activePreview = $derived(
    snapshot.activeSongId === sideA.id ? sideA : sideB && snapshot.activeSongId === sideB.id ? sideB : null,
  );
  const previewProgress = $derived(
    activePreview && snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0,
  );
  const frontPlaying = $derived(activePreview?.id === front.id && snapshot.isPlaying);

  const columnCount = $derived(age === null ? 1 : age >= 100 ? 3 : age >= 10 ? 2 : 1);
  const digitColumns = $derived.by(() => {
    const value = Math.max(0, shownAge);
    return Array.from({ length: columnCount }, (_, index) => {
      const place = 10 ** (columnCount - 1 - index);
      if (place === 1) return { position: value % 10, lead: false };
      const carry = Math.max(0, (value % place) - (place - 1));
      return { position: (Math.floor(value / place) % 10) + carry, lead: index === 0 && value < place };
    });
  });

  function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
  }

  function other(face: Face): Face {
    return face === 'a' ? 'b' : 'a';
  }

  function splitPose(outgoing: boolean, direction: Side) {
    const side = outgoing ? direction : -direction;
    return outgoing
      ? `translate3d(${side * SPLIT_SHIFT}%, 4px, 0) scale(0.92) rotate(${side * 3.5}deg)`
      : `translate3d(${side * SPLIT_SHIFT}%, -4px, 0) scale(0.97) rotate(${side * -2}deg)`;
  }

  function faceTransform(face: Face) {
    const isFront = face === activeFace;
    if (phase === 'split') return splitPose(isFront, swapDirection);
    if (face === 'b' && !introDone) return REST_FRONT;
    if (!isFront) return REST_BACK;
    if (!dragX) return REST_FRONT;
    const turn = clamp(dragX * 0.035, -MAX_DRAG_TURN, MAX_DRAG_TURN);
    return `translate3d(${dragX.toFixed(1)}px, ${(-Math.min(6, Math.abs(dragX) * 0.04)).toFixed(2)}px, 0) scale(1) rotate(${turn.toFixed(2)}deg)`;
  }

  function later(ms: number, run: () => void) {
    const timer = setTimeout(() => {
      timers = timers.filter((entry) => entry !== timer);
      run();
    }, ms);
    timers.push(timer);
  }

  function shuffle(direction: Side = -1) {
    if (!sideB || swapping) return;
    introDone = true;
    const target = other(activeFace);
    dragging = false;
    if (reducedMotion) {
      dragX = 0;
      frontFace = target;
      return;
    }
    swapDirection = direction;
    swapping = target === 'a' ? 'to-a' : 'to-b';
    phase = 'split';
    dragX = 0;
    later(SPLIT_MS, () => {
      frontFace = target;
      phase = 'settle';
      later(SETTLE_MS, () => {
        phase = null;
        swapping = null;
      });
    });
  }

  async function reveal() {
    if (!sideB || introDone) return;
    introDone = true;
    frontFace = 'b';
    await tick();
    if (bodyB && sideB) {
      triggerRibbonDrop(bodyB, { rank: sideB.rank, total: ribbonTotal, hex: sideB.artwork.bgColor });
    }
  }

  function show(face: Face) {
    if (face === activeFace) return;
    shuffle(-1);
  }

  function listen(song: RankedSong | null) {
    if (!song || !player) return;
    void player.toggle(song);
  }

  function activateFront() {
    if (player) listen(front);
    else shuffle(-1);
  }

  function faceKey(face: Face, event: MouseEvent) {
    if (event.detail !== 0) return;
    if (face === activeFace) activateFront();
    else show(face);
  }

  function peekDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    shuffle(-1);
  }

  function peekKey(event: MouseEvent) {
    if (event.detail === 0) shuffle(-1);
  }

  function stageDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!stage || swapping) return;
    const hit = (event.target as Element | null)?.closest<HTMLElement>('[data-face]');
    const face = hit?.dataset.face === 'b' ? 'b' : hit?.dataset.face === 'a' ? 'a' : null;
    if (!face || (face === 'b' && (!sideB || !introDone))) return;
    if (face !== activeFace) {
      shuffle(-1);
      return;
    }
    stage.setPointerCapture(event.pointerId);
    press = {
      pointerId: event.pointerId,
      face,
      startX: event.clientX,
      startY: event.clientY,
      samples: [{ t: event.timeStamp, x: event.clientX }],
    };
  }

  function stageMove(event: PointerEvent) {
    if (!press || press.pointerId !== event.pointerId || swapping) return;
    const dx = event.clientX - press.startX;
    press.samples.push({ t: event.timeStamp, x: event.clientX });
    if (press.samples.length > 12) press.samples.shift();
    if (!dragging && Math.abs(dx) < DRAG_SLOP) return;
    dragging = true;
    dragX = dx;
  }

  function releaseVelocity(samples: Press['samples']) {
    const last = samples[samples.length - 1];
    const first = samples.find((sample) => last.t - sample.t <= VELOCITY_WINDOW_MS) ?? last;
    const elapsed = last.t - first.t;
    return elapsed > 0 ? (last.x - first.x) / elapsed : 0;
  }

  function stageUp(event: PointerEvent) {
    event.stopPropagation();
    if (!press || press.pointerId !== event.pointerId) return;
    const finished = press;
    press = null;
    if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    const dx = event.clientX - finished.startX;
    const dy = event.clientY - finished.startY;
    if (!dragging && Math.hypot(dx, dy) < DRAG_SLOP) {
      activateFront();
      return;
    }
    finished.samples.push({ t: event.timeStamp, x: event.clientX });
    const velocity = releaseVelocity(finished.samples);
    const flicked =
      Math.abs(dx) >= FLICK_DISTANCE && Math.abs(velocity) > FLICK_VELOCITY && Math.sign(velocity) === Math.sign(dx);
    if (sideB && (Math.abs(dx) >= SWAP_DISTANCE || flicked)) {
      shuffle(dx < 0 ? -1 : 1);
      return;
    }
    dragging = false;
    dragX = 0;
  }

  function stageCancel(event: PointerEvent) {
    if (press?.pointerId !== event.pointerId) return;
    press = null;
    dragging = false;
    dragX = 0;
  }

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
    if (!settled || introDone || !sideB) return;
    const timer = setTimeout(() => void reveal(), reducedMotion ? 0 : PAUSE_MS);
    return () => clearTimeout(timer);
  });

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

  const stop = (event: Event) => event.stopPropagation();
</script>

<article class="slide" data-locale={i18n.locale}>
  <button
    type="button"
    class="age"
    aria-label={age === null ? i18n.t('slide05.kicker') : `${i18n.t('slide05.kicker')} ${age} ${ageUnit}`}
    onclick={() => onOpenFacts?.()}
  >
    <span class="kicker">{i18n.t('slide05.kicker')}</span>
    <span class="reading">
      <span class="numeral tabular" aria-hidden="true">
        {#if age === null}
          <span class="digit-static">--</span>
        {:else}
          {#each digitColumns as column, index (index)}
            <span class="digit-window" class:is-lead={column.lead}>
              <span class="digit-reel" style={`transform: translate3d(0, ${-column.position}em, 0)`}>
                {#each DIGITS as digit, slot (slot)}
                  <span class="digit">{digit}</span>
                {/each}
              </span>
            </span>
          {/each}
        {/if}
      </span>
      <span class="unit">{ageUnit}</span>
    </span>
    {#if sides.birthYear !== null}
      <span class="basis tabular">{i18n.t('slide05.avgYear', { year: sides.birthYear })}</span>
    {/if}
  </button>

  <div
    bind:this={stage}
    class="sleeve-stage"
    class:is-dragging={dragging}
    class:is-split={phase === 'split'}
    class:is-settle={phase === 'settle'}
    data-interactive
    role="group"
    aria-label={toggleAria}
    onpointerdown={stageDown}
    onpointermove={stageMove}
    onpointerup={stageUp}
    onpointercancel={stageCancel}
  >
    <div
      class="sleeve"
      use:heroCover={{
        key: front.artwork.url,
        artworkUrl: front.artwork.url,
        rank: front.rank,
        total: ribbonTotal,
        hex: front.artwork.bgColor,
      }}
    >
      <button
        type="button"
        class="face"
        class:is-front={activeFace === 'a'}
        class:is-back={activeFace !== 'a'}
        class:is-playing={activePreview?.id === sideA.id && snapshot.isPlaying}
        data-face="a"
        aria-label={activeFace === 'a' && player
          ? `${i18n.t('slide05.listen')} ${tagA} ${quote(sideA)}, ${sideA.artistName}`
          : `${tagA} ${quote(sideA)}, ${sideA.artistName}`}
        aria-current={activeFace === 'a'}
        style={`transform: ${faceTransform('a')}`}
        onclick={(event) => faceKey('a', event)}
      >
        <span class="body">
          <img src={sideA.artwork.url} alt="" width="260" height="260" decoding="async" draggable="false" />
          <span class="gloss" aria-hidden="true"></span>
          <span class="badge">{tagA}</span>
          {#if activePreview?.id === sideA.id}
            <span class="hairline" style={`transform: scaleX(${previewProgress})`} aria-hidden="true"></span>
          {/if}
          <span class="dim" aria-hidden="true"></span>
        </span>
      </button>
      {#if sideB}
        <button
          type="button"
          class="face"
          class:is-front={activeFace === 'b'}
          class:is-back={activeFace !== 'b'}
          class:is-waiting={!introDone}
          class:is-playing={activePreview?.id === sideB.id && snapshot.isPlaying}
          data-face="b"
          aria-label={activeFace === 'b' && player
            ? `${i18n.t('slide05.listen')} ${tagB} ${quote(sideB)}, ${sideB.artistName}`
            : `${tagB} ${quote(sideB)}, ${sideB.artistName}`}
          aria-current={activeFace === 'b'}
          style={`transform: ${faceTransform('b')}`}
          onclick={(event) => faceKey('b', event)}
        >
          <span bind:this={bodyB} class="body">
            <img src={sideB.artwork.url} alt="" width="260" height="260" decoding="async" draggable="false" />
            <span class="gloss" aria-hidden="true"></span>
            <span class="badge">{tagB}</span>
            {#if activePreview?.id === sideB.id}
              <span class="hairline" style={`transform: scaleX(${previewProgress})`} aria-hidden="true"></span>
            {/if}
            <span class="dim" aria-hidden="true"></span>
          </span>
        </button>
        {#if introDone && !swapping}
          <button
            type="button"
            class="peek-hit"
            data-interactive
            aria-label={activeFace === 'a' ? tagB : tagA}
            onpointerdown={peekDown}
            onclick={peekKey}
          ></button>
        {/if}
      {/if}
    </div>
  </div>

  <div class="readout" aria-live="polite">
    <p class="readout-title">
      <span class="readout-tag">{frontTag}</span>
      <span class="readout-name">{front.name}</span>
    </p>
    <p class="readout-meta tabular">
      <span class="readout-artist">{front.artistName}</span>
      {#if frontYear > 0}
        <span class="readout-year">{frontYear}</span>
      {/if}
    </p>
  </div>

  <div class="controls" role="group" aria-label={toggleAria} data-interactive onpointerdown={stop}>
    {#if sideB}
      <LiquidLensSegmented
        options={faceOptions}
        value={activeFace}
        ariaLabel={toggleAria}
        onChange={(value) => show(value as Face)}
      />
    {/if}
    {#if player}
      <button
        type="button"
        class="pill-listen"
        aria-pressed={frontPlaying}
        onclick={() => listen(front)}
        use:liquidGlass={{ variant: 'pill' }}
      >
        <span class="pill">{i18n.t(frontPlaying ? 'slide05.pause' : 'slide05.listen')}</span>
      </button>
      {#if activePreview && snapshot.mode === 'synth'}
        <span class="synth-tag">{i18n.t('common.demo')}</span>
      {/if}
    {/if}
  </div>

  {#if buckets.length > 1}
    <section class="years" class:is-dark-page={pageIsDark}>
      <div
        bind:this={rail}
        class="rail"
        role="slider"
        tabindex="0"
        aria-label={i18n.t('slide06.kickerSpan')}
        aria-valuemin={buckets[0].year}
        aria-valuemax={buckets[buckets.length - 1].year}
        aria-valuenow={activeYear}
        aria-valuetext={activeBucket
          ? `${i18n.t('slide05.yearLabel', { year: activeBucket.year })}, ${i18n.t('slide05.songsCount', { count: activeBucket.count })}`
          : String(activeYear)}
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
            style={`flex-grow: ${bucket.count}; background: ${ensureBarContrast(normalizeHex(bucket.topSong.artwork.bgColor), pageBg)}`}
          ></span>
        {/each}
      </div>
      <div class="year-readout">
        {#if activeBucket}
          <p>
            <span class="year-number tabular">{i18n.t('slide05.yearLabel', { year: activeBucket.year })}</span>
            {#if activeBucket.count > 1}
              <span class="year-count tabular">{i18n.t('slide05.songsCount', { count: activeBucket.count })}</span>
            {/if}
            <span>{activeBucket.topSong.name}</span>
          </p>
        {/if}
        {#if peekYear !== null && peekYear !== homeYear}
          <button
            type="button"
            class="text-button"
            data-interactive
            onpointerdown={stop}
            onclick={() => (peekYear = null)}
          >
            <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
              <path d="M2.2 6a3.8 3.8 0 1 0 1.1-2.7M2.2 1.6v2h2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span class="tabular">{i18n.t('slide05.yearLabel', { year: homeYear })}</span>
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
    gap: 14px;
    padding-top: 4px;
  }

  .age {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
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

  .kicker {
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.16em;
    color: var(--text-secondary);
  }

  .slide[data-locale='en'] .kicker,
  .slide[data-locale='en'] .basis {
    letter-spacing: 0.04em;
  }

  .reading {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }

  .numeral {
    display: inline-flex;
    font-family: var(--font-display);
    font-size: 108px;
    line-height: 1;
    letter-spacing: -0.04em;
  }

  .digit-window {
    display: inline-block;
    height: 1em;
    overflow: hidden;
    transition: opacity 240ms ease;
  }

  .digit-window.is-lead {
    opacity: 0;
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

  .basis {
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .sleeve-stage {
    display: flex;
    justify-content: center;
    width: 100%;
    padding: 6px 0 10px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }

  .sleeve {
    position: relative;
    width: min(260px, 66vw);
    aspect-ratio: 1;
  }

  .face {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: var(--bg-elevated);
    cursor: pointer;
    transform-origin: 50% 60%;
    will-change: transform;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    -webkit-tap-highlight-color: transparent;
    transition:
      transform 420ms var(--ease-tactile),
      opacity 200ms ease,
      visibility 0s linear 0s;
  }

  .face::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    box-shadow: 0 22px 44px -18px rgba(0, 0, 0, 0.62);
  }

  .face.is-front {
    z-index: 3;
    cursor: grab;
  }

  .face.is-back {
    z-index: 1;
  }

  .face.is-back::after {
    box-shadow: 0 14px 28px -18px rgba(0, 0, 0, 0.6);
  }

  .face.is-waiting {
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .sleeve-stage.is-dragging .face.is-front {
    cursor: grabbing;
    transition:
      opacity 200ms ease,
      visibility 0s linear 0s;
  }

  .sleeve-stage.is-split .face {
    transition: transform 210ms cubic-bezier(0.33, 0, 0.2, 1);
  }

  .sleeve-stage.is-settle .face {
    transition: transform 270ms cubic-bezier(0.45, 0, 0.15, 1);
  }

  .body {
    position: absolute;
    inset: 0;
    display: block;
    overflow: hidden;
  }

  .body img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    -webkit-user-drag: none;
  }

  .gloss {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0.3;
    background:
      radial-gradient(circle at 50% 28%, rgba(255, 255, 255, 0.3), rgba(255, 255, 255, 0) 52%),
      linear-gradient(100deg, rgba(255, 255, 255, 0) 30%, rgba(255, 255, 255, 0.12) 48%, rgba(255, 255, 255, 0) 62%);
  }

  .dim {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: #0b0a09;
    opacity: 0;
    transition: opacity 320ms ease;
  }

  .face.is-back .dim {
    opacity: 0.32;
  }

  .face:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 3px;
  }

  .face.is-playing {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .badge {
    position: absolute;
    left: 10px;
    top: 10px;
    padding: 3px 8px;
    border-radius: 3px;
    background: rgba(17, 16, 15, 0.66);
    font-family: var(--font-ui);
    font-size: 11px;
    line-height: 1.3;
    letter-spacing: 0.04em;
    color: #fff;
  }

  .hairline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: var(--accent);
    transform-origin: left center;
  }

  .peek-hit {
    position: absolute;
    top: 6px;
    bottom: 0;
    left: -42px;
    z-index: 4;
    width: 42px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
  }

  .peek-hit:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -2px;
  }

  .readout {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 100%;
    min-width: 0;
    text-align: center;
  }

  .readout p {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 8px;
    max-width: 100%;
    min-width: 0;
    margin: 0;
    white-space: nowrap;
  }

  .readout-tag {
    flex: none;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.06em;
    color: var(--accent);
  }

  .readout-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: var(--font-display);
    font-size: 20px;
    line-height: 1.25;
    color: var(--text-primary);
  }

  .readout-meta {
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
  }

  .readout-artist {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .readout-year {
    flex: none;
    color: var(--text-muted);
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 30px;
    font-family: var(--font-ui);
  }

  .pill-listen {
    display: inline-flex;
    align-items: center;
    padding: 3px;
    border: 0;
    border-radius: 999px;
    background: transparent;
  }

  .pill-listen {
    cursor: pointer;
    font: inherit;
    transition: transform 200ms var(--ease-tactile, ease);
  }

  .pill-listen:active {
    transform: scale(0.96);
  }

  .pill {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 0 14px;
    border: 0;
    border-radius: 999px;
    background: none;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-primary);
    cursor: pointer;
    transition:
      background-color 200ms ease,
      color 200ms ease;
  }

  .pill-listen[aria-pressed='true'] .pill {
    color: var(--bg);
  }

  .pill-listen[aria-pressed='true'] .pill {
    background-color: var(--text-primary);
  }

  .pill:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .pill-listen:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .synth-tag {
    font-size: 10px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .text-button {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-size: 12px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .text-button:hover,
  .text-button:focus-visible {
    color: var(--text-primary);
    outline: none;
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
    gap: 2px;
    height: 28px;
    padding: 3px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--text-primary) 10%, var(--bg));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 28%, transparent);
    cursor: ew-resize;
    touch-action: pan-y;
  }

  .rail:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .year-cell {
    flex-basis: 0;
    min-width: 2px;
    height: 22px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.18);
    transform: scaleY(0.7273);
    transform-origin: 50% 100%;
    transition: transform 180ms var(--ease-tactile);
  }

  .is-dark-page .year-cell {
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22);
  }

  .year-cell.is-home {
    transform: scaleY(0.8182);
  }

  .year-cell.is-active {
    transform: scaleY(1);
    box-shadow:
      inset 0 0 0 1px rgba(0, 0, 0, 0.18),
      0 0 0 1.5px var(--text-primary),
      0 0 10px color-mix(in srgb, var(--text-primary) 45%, transparent);
  }

  .is-dark-page .year-cell.is-active {
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.22),
      0 0 0 1.5px var(--text-primary),
      0 0 10px color-mix(in srgb, var(--text-primary) 45%, transparent);
  }

  .year-count {
    flex: none;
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
    flex: none;
    color: var(--text-primary);
  }

  .year-readout p span:last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (prefers-reduced-motion: reduce) {
    .face,
    .dim,
    .pill,
    .pill-listen,
    .year-cell,
    .digit-window,
    .digit-reel,
    .sleeve-stage.is-split .face,
    .sleeve-stage.is-settle .face {
      transition: none;
    }
  }
</style>
