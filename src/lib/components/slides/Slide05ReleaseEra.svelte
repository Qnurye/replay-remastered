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
    const a = trackAt(report, portrait.sides.a) ?? report.topSong;
    const b = trackAt(report, portrait.sides.b);
    const { birthYear, listeningAge } = portrait.age;
    return { a, b, birthYear, listeningAge };
  }
</script>

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { datedMinimum } from '../../eligibility';
  import type { PreviewPlayerSnapshot, ReleaseYearBucket, SlidePalette } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex, relativeLuminance } from '../../color';
  import { observeReducedMotion, prefersReducedMotion } from '../../motion/transition';
  import { flapRuns, settledFlap, splitFlap, type FlapExit, type FlapRun } from '../../motion/split-flap';
  import { heroCover } from '../../motion/ribbon-drop';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { coverReveal, type RevealItem } from '../../ui/cover-reveal';
  import { i18n } from '../../i18n/store.svelte';
  import { eraExplain, type EraFace } from '../../i18n/era-explain';

  type Face = EraFace;
  type Side = -1 | 1;
  type Phase = 'split' | 'settle' | 'arrive';
  type SplitPose = { lift: number; scale: number; turn: number };

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onOpenFacts?: () => void;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  interface SlotBox {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  interface Board {
    generation: number;
    runs: FlapRun[];
    exits: Array<FlapExit & SlotBox>;
  }

  interface Press {
    pointerId: number;
    face: Face;
    startX: number;
    startY: number;
    samples: Array<{ t: number; x: number }>;
  }

  let { report, player, onOpenFacts, onTintOverride }: Props = $props();

  const START_AGE = 18;
  const ROLL_MS = 1100;
  const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
  const ARRIVE_MS = 480;
  const SPLIT_SHIFT = 0.5;
  const SPLIT_MARGIN = 16;
  const FACE_PIVOT = 0.6;
  const SPLIT_OUT: SplitPose = { lift: 4, scale: 0.92, turn: 3.5 };
  const SPLIT_IN: SplitPose = { lift: -4, scale: 0.97, turn: -2 };
  const SWAP_DISTANCE = 52;
  const DRAG_SLOP = 6;
  const FLICK_DISTANCE = 18;
  const FLICK_VELOCITY = 0.5;
  const VELOCITY_WINDOW_MS = 90;
  const MAX_DRAG_TURN = 6;
  const REST_FRONT = 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
  const REST_BACK = 'translate3d(-32px, 6px, 0) scale(0.9) rotate(-2.5deg)';
  const FLAP_MS = 300;
  const FLAP_REST_SLACK_MS = 40;
  const GLIDE_MS = 360;
  const GLIDE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const RAIL_GAP = 2;
  const SCRUB_SLOP = 3;

  let reducedMotion = $state(prefersReducedMotion());
  let airborne = $state(false);
  let opened = $state(prefersReducedMotion());
  let revealing = $state(false);
  let settled = $state(prefersReducedMotion());
  let shownAge = $state(START_AGE);
  let frontFace = $state<Face>('a');
  let selectedFace = $state<Face>('a');
  let swapping = $state<null | 'to-a' | 'to-b'>(null);
  let phase = $state<Phase | null>(null);
  let swapDirection = $state<Side>(-1);
  let split = $state({ shift: 0, fit: 1 });
  let dragX = $state(0);
  let dragging = $state(false);
  let peekYear = $state<number | null>(null);
  let railActive = $state(false);
  let scrubbing = $state(false);
  let rail = $state<HTMLElement>();
  let stage = $state<HTMLElement>();
  let explainHost = $state<HTMLElement>();
  let sleeve = $state<HTMLElement>();
  let trackListEl = $state<HTMLElement>();
  let canScrollUp = $state(false);
  let canScrollDown = $state(false);
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  let press: Press | null = null;
  let railStartX = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));
  $effect(() => player?.subscribe((next) => (snapshot = next)));
  $effect(() => () => {
    timers.forEach(clearTimeout);
    onTintOverride?.(null);
  });
  $effect(() => (swapping ? acquireProMotionBoost() : undefined));
  $effect(() => (dragging ? acquireProMotionBoost() : undefined));
  $effect(() => (revealing ? acquireProMotionBoost() : undefined));

  $effect(() => {
    let settle = 0;
    const frame = requestAnimationFrame(() => {
      settle = requestAnimationFrame(() => {
        if (!airborne) openSleeve();
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(settle);
    };
  });

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const age = $derived(sides.listeningAge);
  const ageGap = $derived(i18n.t('coverage.ageGap', {
    n: datedMinimum(report.portrait.tracks.length) - report.portrait.age.dated.length,
  }));
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const activeFace = $derived<Face>(frontFace === 'b' && sideB ? 'b' : 'a');
  const chosenFace = $derived<Face>(selectedFace === 'b' && sideB ? 'b' : 'a');
  const tucked = $derived(Boolean(sideB) && !opened);
  const waiting = $derived(Boolean(sideB) && !settled);
  const front = $derived(chosenFace === 'b' && sideB ? sideB : sideA);
  const tagA = $derived(i18n.t('slide05.topOne'));
  const tagB = $derived(sideB ? i18n.t('slide05.sideB', { rank: sideB.rank }) : '');
  const ageUnit = $derived(i18n.t('slide05.ageUnit'));
  const toggleAria = $derived(i18n.t('slide05.toggleAria'));
  const quote = (song: RankedSong) => i18n.quote(song.name);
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

  function explainFor(face: Face, song: RankedSong | null) {
    if (!song || sides.birthYear === null) return '';
    const year = effectiveYear(song);
    if (year <= 0) return '';
    const origin = report.portrait.age.effectiveYears[song.rank]?.source === 'composition' ? 'composition' : 'release';
    return eraExplain(i18n.locale, face, origin, song.name, year);
  }

  const frontYear = $derived(effectiveYear(front));
  const explanationA = $derived(explainFor('a', sideA));
  const explanationB = $derived(explainFor('b', sideB));
  const explanation = $derived(chosenFace === 'b' ? explanationB : explanationA);
  const explainSizers = $derived(
    [explanationA, explanationB].filter(Boolean).map((text) => flapRuns(settledFlap(text, i18n.locale))),
  );

  let flapText = '';
  let flapGeneration = 0;
  let glideFrom: Map<number, SlotBox> | null = null;
  let board = $state.raw<Board>({ generation: 0, runs: [], exits: [] });

  function layBoard(runs: FlapRun[], exits: Board['exits'] = []) {
    flapGeneration += 1;
    board = { generation: flapGeneration, runs, exits };
  }

  function slotBoxes(host: HTMLElement, selector: string) {
    const boxes = new Map<number, SlotBox>();
    const frame = host.getBoundingClientRect();
    const scale = frame.width / (host.offsetWidth || frame.width) || 1;
    for (const cell of host.querySelectorAll<HTMLElement>(selector)) {
      const box = cell.getBoundingClientRect();
      boxes.set(Number(cell.dataset.slot), {
        x: (box.left - frame.left) / scale,
        y: (box.top - frame.top) / scale,
        w: box.width / scale,
        h: box.height / scale,
      });
    }
    return boxes;
  }

  $effect.pre(() => {
    const next = explanation;
    const locale = i18n.locale;
    const previous = flapText;
    flapText = next;
    const host = untrack(() => explainHost);
    const animate = Boolean(host && previous && previous !== next) && !untrack(() => reducedMotion);
    if (!host || !animate) {
      glideFrom = null;
      layBoard(flapRuns(settledFlap(next, locale)));
      return;
    }
    const plan = splitFlap(previous, next, { locale });
    const from = slotBoxes(host, '.explain.is-live .cell');
    const exits = plan.exits.flatMap((exit) => {
      const box = from.get(exit.index);
      return box ? [{ ...exit, ...box }] : [];
    });
    glideFrom = from;
    layBoard(flapRuns(plan.cells), exits);
    const timer = setTimeout(
      () => layBoard(flapRuns(settledFlap(next, locale))),
      Math.max(plan.span + FLAP_MS, GLIDE_MS) + FLAP_REST_SLACK_MS,
    );
    return () => clearTimeout(timer);
  });

  $effect(() => {
    void board.generation;
    const from = glideFrom;
    glideFrom = null;
    const host = untrack(() => explainHost);
    if (!from || !host) return;
    const to = slotBoxes(host, '.explain.is-live .cell:not(.is-flipping)');
    for (const [slot, box] of to) {
      const origin = from.get(slot);
      if (!origin) continue;
      const dx = origin.x - box.x;
      const dy = origin.y - box.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      host
        .querySelector<HTMLElement>(`.explain.is-live .cell[data-slot="${slot}"]`)
        ?.animate([{ transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)` }, { transform: 'none' }], {
          duration: GLIDE_MS,
          easing: GLIDE_EASE,
        });
    }
  });

  const buckets = $derived(report.releaseEra.buckets);
  const homeYear = $derived.by(() => {
    if (!buckets.length) return front.releaseYear;
    if (buckets.some((bucket) => bucket.year === front.releaseYear)) return front.releaseYear;
    return [...buckets].sort((x, y) => Math.abs(x.year - front.releaseYear) - Math.abs(y.year - front.releaseYear))[0].year;
  });
  const activeYear = $derived(peekYear ?? homeYear);
  const activeBucket = $derived<ReleaseYearBucket | undefined>(buckets.find((bucket) => bucket.year === activeYear));
  const activeBucketTracks = $derived.by(() => {
    if (!activeBucket) return [];
    const source = report.portrait.tracks.length ? report.portrait.tracks : report.topSongs;
    const matched = source.filter((song) => song.releaseYear === activeBucket.year);
    return matched.length ? matched : [activeBucket.topSong];
  });
  const railTotal = $derived(buckets.reduce((sum, bucket) => sum + bucket.count, 0) || 1);
  const pageBg = $derived(normalizeHex(front.artwork.bgColor || report.releaseEra.palette.bg));
  const pageIsDark = $derived(relativeLuminance(pageBg) < 0.18);
  const cellTones = $derived(buckets.map((bucket) => ensureBarContrast(normalizeHex(bucket.topSong.artwork.bgColor), pageBg)));
  const yearCovers = $derived<RevealItem[]>(
    buckets.map((bucket, index) => ({ hex: cellTones[index], artwork: bucket.topSong.artwork.url })),
  );

  const activeSpan = $derived.by(() => {
    let cursor = 0;
    for (const [index, bucket] of buckets.entries()) {
      if (bucket.year === activeYear) return { index, start: cursor / railTotal, size: bucket.count / railTotal };
      cursor += bucket.count;
    }
    return null;
  });
  const railGaps = $derived(Math.max(0, buckets.length - 1) * RAIL_GAP);
  const railOffset = (share: number, slots: number) =>
    `calc((100% - ${railGaps}px) * ${share.toFixed(5)} + ${slots * RAIL_GAP}px)`;

  const axisTicks = $derived.by(() => {
    if (buckets.length < 2) return [];
    const first = buckets[0].year;
    const last = buckets[buckets.length - 1].year;
    if (buckets.length === 2 || last - first < 4) return [first, last];
    const mid = buckets[Math.floor(buckets.length / 2)].year;
    return mid !== first && mid !== last ? [first, mid, last] : [first, last];
  });

  $effect(() => {
    const focusArtwork = peekYear !== null && activeBucket ? activeBucket.topSong.artwork : front.artwork;
    onTintOverride?.(buildSlidePalette(focusArtwork));
  });

  function ensureBarContrast(cellHex: string, bgHex: string) {
    if (Math.abs(relativeLuminance(cellHex) - relativeLuminance(bgHex)) >= 0.14) return cellHex;
    const bgIsDark = relativeLuminance(bgHex) < 0.18;
    return `color-mix(in oklch, ${cellHex} 62%, ${bgIsDark ? '#ffffff' : '#11100f'})`;
  }

  const canPreview = (song: RankedSong) =>
    Boolean(player && ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(song.previewUrl)));

  const activePreview = $derived(
    snapshot.activeSongId === sideA.id ? sideA : sideB && snapshot.activeSongId === sideB.id ? sideB : null,
  );
  const previewProgress = $derived(
    activePreview && snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0,
  );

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
    const pose = outgoing ? SPLIT_OUT : SPLIT_IN;
    return `translate3d(${(side * split.shift).toFixed(1)}px, ${pose.lift}px, 0) scale(${(pose.scale * split.fit).toFixed(3)}) rotate(${side * pose.turn}deg)`;
  }

  function poseReach(pose: SplitPose, width: number) {
    const turn = (Math.abs(pose.turn) * Math.PI) / 180;
    return pose.scale * width * (Math.cos(turn) / 2 + FACE_PIVOT * Math.sin(turn));
  }

  function measureSplit() {
    if (!sleeve) return { shift: 0, fit: 1 };
    const box = sleeve.getBoundingClientRect();
    const center = box.left + box.width / 2;
    const edge = Math.min(center, document.documentElement.clientWidth - center) - SPLIT_MARGIN;
    const shift = box.width * SPLIT_SHIFT;
    const reach = Math.max(poseReach(SPLIT_OUT, box.width), poseReach(SPLIT_IN, box.width));
    const fit = clamp(edge / (shift + reach), 0, 1);
    return { shift: shift * fit, fit };
  }

  function faceTransform(face: Face) {
    const isFront = face === activeFace;
    if (!isFront && tucked) return REST_FRONT;
    if (phase === 'split') return splitPose(isFront, swapDirection);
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

  function openSleeve() {
    airborne = false;
    if (opened) return;
    opened = true;
    if (reducedMotion || !sideB) {
      settled = true;
      return;
    }
    revealing = true;
    afterTransform('back', () => {
      revealing = false;
      settled = true;
    });
  }

  function trackLanding(state: 'pending' | 'landed') {
    if (state === 'landed') openSleeve();
    else if (!opened) airborne = true;
  }

  async function afterTransform(scope: 'face' | 'back', run: () => void) {
    await tick();
    const faces = Array.from(stage?.querySelectorAll<HTMLElement>(scope === 'back' ? '.face.is-back' : '.face') ?? []);
    const moves = faces
      .flatMap((face) => face.getAnimations())
      .filter((move) => move instanceof CSSTransition && move.transitionProperty === 'transform');
    await Promise.allSettled(moves.map((move) => move.finished));
    run();
  }

  function swapTo(face: Face) {
    return face === 'a' ? 'to-a' : 'to-b';
  }

  function swap(direction: Side) {
    if (chosenFace === activeFace) return;
    swapDirection = direction;
    split = measureSplit();
    swapping = swapTo(chosenFace);
    phase = 'split';
    dragX = 0;
    afterTransform('face', () => {
      if (chosenFace !== activeFace) frontFace = chosenFace;
      phase = 'settle';
      afterTransform('face', () => {
        swapping = null;
        if (chosenFace !== activeFace) {
          swap(swapDirection);
          return;
        }
        phase = 'arrive';
        later(ARRIVE_MS, () => {
          if (phase === 'arrive') phase = null;
        });
      });
    });
  }

  function select(face: Face, direction: Side) {
    selectedFace = face;
    dragging = false;
    peekYear = null;
    revealing = false;
    settled = true;
    if (reducedMotion) {
      dragX = 0;
      frontFace = face;
      return;
    }
    if (swapping) swapping = swapTo(chosenFace);
    else swap(direction);
  }

  function shuffle(direction: Side = -1) {
    if (!sideB || !opened || swapping) return;
    select(other(activeFace), direction);
  }

  function show(face: Face) {
    peekYear = null;
    if (!sideB || !opened) return 'blocked';
    if (face === chosenFace) return 'reselect';
    select(face, -1);
    return 'switch';
  }

  function listen(song: RankedSong | null) {
    if (!song || !player || !canPreview(song)) return;
    void player.toggle(song);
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
    if ((event.target as Element | null)?.closest('button.play-glyph')) return;
    if (!stage || swapping || !opened) return;
    const hit = (event.target as Element | null)?.closest<HTMLElement>('[data-face]');
    const face = hit?.dataset.face === 'b' ? 'b' : hit?.dataset.face === 'a' ? 'a' : null;
    if (!face || (face === 'b' && !sideB)) return;
    if (face !== activeFace) {
      shuffle(-1);
      return;
    }
    if (!sideB) return;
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
    if (!press || press.pointerId !== event.pointerId || swapping || !opened) return;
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
      dragging = false;
      dragX = 0;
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
    if (target === null) return;
    if (reducedMotion) {
      shownAge = target;
      return;
    }
    const from = Math.min(START_AGE, target);
    const started = performance.now();
    let frame = requestAnimationFrame(function roll(now) {
      const t = Math.min(1, (now - started) / ROLL_MS);
      shownAge = from + (target - from) * (1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(roll);
      else shownAge = target;
    });
    return () => cancelAnimationFrame(frame);
  });

  function yearAt(event: PointerEvent) {
    if (!rail || !buckets.length) return;
    const bounds = rail.getBoundingClientRect();
    const ratio = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const target = ratio * railTotal;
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
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    railActive = true;
    scrubbing = false;
    railStartX = event.clientX;
    rail?.setPointerCapture(event.pointerId);
    yearAt(event);
  }

  function railMove(event: PointerEvent) {
    if (!rail?.hasPointerCapture(event.pointerId)) return;
    if (Math.abs(event.clientX - railStartX) > SCRUB_SLOP) scrubbing = true;
    yearAt(event);
  }

  function railUp(event: PointerEvent) {
    if (rail?.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    railActive = false;
    scrubbing = false;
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

  function syncTrackScroll() {
    if (!trackListEl) {
      canScrollUp = false;
      canScrollDown = false;
      return;
    }
    const { scrollTop, scrollHeight, clientHeight } = trackListEl;
    canScrollUp = scrollTop > 2;
    canScrollDown = scrollTop + clientHeight < scrollHeight - 2;
  }

  $effect(() => {
    void activeYear;
    if (trackListEl) trackListEl.scrollTop = 0;
  });

  $effect(() => {
    void activeYear;
    void activeBucketTracks;
    const el = trackListEl;
    if (!el) {
      canScrollUp = false;
      canScrollDown = false;
      return;
    }
    syncTrackScroll();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncTrackScroll);
    observer.observe(el);
    return () => observer.disconnect();
  });

  const stop = (event: Event) => event.stopPropagation();
</script>

{#snippet flapLine(runs: FlapRun[])}{#each runs as run (run.index)}{#if run.kind === 'space'}{run.char}{:else}{#if run.wrap}<wbr />{/if}<span class="run">{#each run.cells as cell (cell.index)}{#if cell.flip}<span class="cell is-flipping" data-slot={cell.index} data-char={cell.char} style:--flap-delay={`${cell.delay}ms`}>{cell.char}</span>{:else}<span class="cell" data-slot={cell.index}>{cell.char}</span>{/if}{/each}</span>{/if}{/each}{/snippet}

<article class="slide" data-locale={i18n.locale}>
  <header class="age-block">
    <button
      data-action="age-facts"
      type="button"
      class="age"
      aria-label={age === null ? ageGap : `${i18n.t('slide05.kicker')} ${age} ${ageUnit}`}
      onclick={() => onOpenFacts?.()}
    >
      <span class="kicker">{i18n.t('slide05.kicker')}</span>
      {#if age === null}
        <span class="basis">{ageGap}</span>
      {:else}
        <span class="reading">
          <span class="numeral tabular" aria-hidden="true">
            {#each digitColumns as column, index (index)}
              <span class="digit-window" class:is-lead={column.lead}>
                <span class="digit-reel" style={`transform: translate3d(0, ${-column.position}em, 0)`}>
                  {#each DIGITS as digit, slot (slot)}
                    <span class="digit">{digit}</span>
                  {/each}
                </span>
              </span>
            {/each}
          </span>
          <span class="unit">{ageUnit}</span>
        </span>
      {/if}
      {#if sides.birthYear !== null}
        <span class="basis tabular">{i18n.t('slide05.avgYear', { year: sides.birthYear })}</span>
      {/if}
    </button>
    {#if explainSizers.length}
      <div class="explain-slot">
        <p class="explain-host" bind:this={explainHost} style:--flap-ms={`${FLAP_MS}ms`}>
          <span class="sr-only">{explanation}</span>
          {#each explainSizers as runs, index (index)}
            <span class="explain is-sizer" aria-hidden="true">{@render flapLine(runs)}</span>
          {/each}
          {#key board.generation}
            <span class="explain is-live" aria-hidden="true">{@render flapLine(board.runs)}</span>
            {#if board.exits.length}
              <span class="explain is-exits" aria-hidden="true">
                {#each board.exits as exit (exit.index)}
                  <span
                    class="exit"
                    data-char={exit.char}
                    style:left={`${exit.x.toFixed(2)}px`}
                    style:top={`${exit.y.toFixed(2)}px`}
                    style:width={`${exit.w.toFixed(2)}px`}
                    style:height={`${exit.h.toFixed(2)}px`}
                    style:--flap-delay={`${exit.delay}ms`}
                  ></span>
                {/each}
              </span>
            {/if}
          {/key}
        </p>
      </div>
    {/if}
  </header>

  {#if sideB}
    <div class="controls" class:is-waiting={waiting} role="group" aria-label={toggleAria} data-interactive onpointerdown={stop}>
      <LiquidLensSegmented
        bar="release-era"
        revealed={!waiting}
        options={faceOptions}
        value={chosenFace}
        ariaLabel={toggleAria}
        onChange={(value) => show(value as Face)}
      />
    </div>
  {/if}

  <div class="sleeve-group">
    <div
      bind:this={stage}
      class="sleeve-stage"
      class:is-airborne={tucked && airborne}
      class:is-tucked={tucked}
      class:is-revealing={revealing}
      class:is-waiting={waiting}
      class:is-dragging={dragging}
      class:is-split={phase === 'split'}
      class:is-settle={phase === 'settle'}
      class:is-arriving={phase === 'arrive'}
      data-interactive
      role="group"
      aria-label={toggleAria}
      data-gesture="era-stage"
      onpointerdown={stageDown}
      onpointermove={stageMove}
      onpointerup={stageUp}
      onpointercancel={stageCancel}
    >
      <div class="sleeve" bind:this={sleeve}>
        <div
          role="group"
          class="face"
          class:is-front={activeFace === 'a'}
          class:is-draggable={Boolean(sideB)}
          class:is-back={activeFace !== 'a'}
          class:is-playing={activePreview?.id === sideA.id && snapshot.isPlaying}
          data-face="a"
          aria-label={`${tagA} ${quote(sideA)}, ${sideA.artistName}`}
          aria-current={activeFace === 'a'}
          style={`transform: ${faceTransform('a')}`}
          use:heroCover={{
            key: sideA.artwork.url,
            artworkUrl: sideA.artwork.url,
            rank: sideA.rank,
            total: ribbonTotal,
            hex: sideA.artwork.bgColor,
            disabled: activeFace !== 'a',
            onLanding: trackLanding,
          }}
        >
          <span class="body">
            <img src={sideA.artwork.url} alt="" width="248" height="248" decoding="async" draggable="false" />
            <span class="gloss" aria-hidden="true"></span>
            {#if activeFace === 'a' && canPreview(sideA)}
              <CoverPlayButton
                playing={activePreview?.id === sideA.id && snapshot.isPlaying}
                interactive={true}
                ariaLabel={`${i18n.t(activePreview?.id === sideA.id && snapshot.isPlaying ? 'slide05.pause' : 'slide05.listen')} ${tagA} ${quote(sideA)}, ${sideA.artistName}`}
                onToggle={() => listen(sideA)}
              />
            {/if}
            {#if activePreview?.id === sideA.id}
              <span class="hairline" style={`transform: scaleX(${previewProgress})`} aria-hidden="true"></span>
            {/if}
            <span class="dim" aria-hidden="true"></span>
          </span>
        </div>
        {#if sideB}
          <div
            role="group"
            class="face"
            class:is-front={activeFace === 'b'}
            class:is-draggable={true}
            class:is-back={activeFace !== 'b'}
            class:is-playing={activePreview?.id === sideB.id && snapshot.isPlaying}
            data-face="b"
            aria-label={`${tagB} ${quote(sideB)}, ${sideB.artistName}`}
            aria-current={activeFace === 'b'}
            style={`transform: ${faceTransform('b')}`}
            use:heroCover={{
              key: sideB.artwork.url,
              artworkUrl: sideB.artwork.url,
              rank: sideB.rank,
              total: ribbonTotal,
              hex: sideB.artwork.bgColor,
              disabled: activeFace !== 'b',
              onLanding: trackLanding,
            }}
          >
            <span class="body">
              <img src={sideB.artwork.url} alt="" width="248" height="248" decoding="async" draggable="false" />
              <span class="gloss" aria-hidden="true"></span>
              {#if activeFace === 'b' && canPreview(sideB)}
                <CoverPlayButton
                  playing={activePreview?.id === sideB.id && snapshot.isPlaying}
                  interactive={true}
                  ariaLabel={`${i18n.t(activePreview?.id === sideB.id && snapshot.isPlaying ? 'slide05.pause' : 'slide05.listen')} ${tagB} ${quote(sideB)}, ${sideB.artistName}`}
                  onToggle={() => listen(sideB)}
                />
              {/if}
              {#if activePreview?.id === sideB.id}
                <span class="hairline" style={`transform: scaleX(${previewProgress})`} aria-hidden="true"></span>
              {/if}
              <span class="dim" aria-hidden="true"></span>
            </span>
          </div>
          {#if !swapping}
            <button
              data-action="era-flip"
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
      {#if !sideB}
        <p class="readout-tag">{tagA}</p>
      {/if}
      <p class="readout-title">
        <span class="readout-name" class:is-long={front.name.length > 32}>{front.name}</span>
      </p>
      <p class="readout-meta tabular">
        <span class="readout-artist">{front.artistName}</span>
        {#if frontYear > 0}
          <span class="readout-year">{frontYear}</span>
        {/if}
      </p>
    </div>
  </div>

  {#if buckets.length > 1}
    <section class="years" class:is-dark-page={pageIsDark}>
      <p class="timeline-label">{i18n.t('slide05.timelineTitle')}</p>
      <div
        bind:this={rail}
        class="rail"
        class:is-active={railActive}
        class:is-scrubbing={scrubbing}
        role="slider"
        data-gesture="era-rail"
        tabindex="0"
        aria-label={i18n.t('slide05.timelineTitle')}
        aria-valuemin={buckets[0].year}
        aria-valuemax={buckets[buckets.length - 1].year}
        aria-valuenow={activeYear}
        aria-valuetext={activeBucket
          ? `${i18n.t('slide05.yearLabel', { year: activeBucket.year })}, ${i18n.t('slide05.songsCount', { count: activeBucket.count })}`
          : String(activeYear)}
        data-interactive
        onpointerdown={railDown}
        onpointermove={railMove}
        onpointerup={railUp}
        onpointercancel={railUp}
        onkeydown={railKey}
        use:coverReveal={{ items: yearCovers, cells: '.year-cell', size: 46, reach: 3.2, lift: 12, cellRadius: 4 }}
      >
        <div class="rail-bars">
          {#each buckets as bucket, index (bucket.year)}
            <span
              class="year-cell"
              class:is-active={bucket.year === activeYear}
              class:is-home={bucket.year === homeYear}
              style={`flex-grow: ${bucket.count}; background: ${cellTones[index]}`}
            ></span>
          {/each}
          {#if activeSpan}
            <span
              class="rail-focus"
              style={`left: ${railOffset(activeSpan.start, activeSpan.index)}; width: ${railOffset(activeSpan.size, 0)}`}
              aria-hidden="true"
            ></span>
          {/if}
        </div>
        <span
          class="thumb-track"
          style={`transform: translate3d(${activeSpan ? railOffset(activeSpan.start + activeSpan.size / 2, activeSpan.index) : '0px'}, 0, 0)`}
        >
          {#if railActive && activeBucket}
            <span class="thumb-loupe tabular" use:liquidGlass={{ variant: 'pill' }}>
              <span>{activeBucket.year}</span>
            </span>
          {/if}
          <span
            class="thumb"
            class:is-pressed={railActive}
            style={`--thumb: ${normalizeHex(activeBucket?.topSong.artwork.bgColor ?? front.artwork.bgColor)}`}
            use:liquidGlass={{ variant: 'pill' }}
          >
            <span class="thumb-core"></span>
          </span>
        </span>
      </div>

      <div class="axis-ticks tabular" aria-hidden="true">
        {#each axisTicks as tickYear (tickYear)}
          <span>{tickYear}</span>
        {/each}
      </div>

      {#if activeBucket}
        <div class="year-readout" use:liquidGlass={{ variant: 'card', radius: 16 }}>
          <div class="year-top">
            <span class="year-number tabular">{i18n.t('slide05.yearLabel', { year: activeBucket.year })}</span>
            <span class="year-artist">{activeBucket.topSong.artistName}</span>
          </div>
          <p class="year-album">{activeBucket.topSong.albumName || activeBucket.topSong.name}</p>
          <div class="year-tracks-wrap">
            <ul
              bind:this={trackListEl}
              class="year-tracks"
              class:fade-top={canScrollUp}
              class:fade-bottom={canScrollDown}
              data-interactive
              onpointerdown={stop}
              onwheel={stop}
              onscroll={syncTrackScroll}
            >
              {#each activeBucketTracks as song (song.id)}
                <li class="year-track">
                  <span class="year-track-rank tabular">#{String(song.rank).padStart(2, '0')}</span>
                  <span class="year-track-title">{song.name}</span>
                </li>
              {/each}
            </ul>
          </div>
        </div>
      {/if}
    </section>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    padding-top: 2px;
  }

  .age-block {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0;
    width: 100%;
    min-width: 0;
  }

  .basis,
  .explain {
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.5;
    letter-spacing: 0.01em;
    color: var(--text-secondary);
  }

  .explain-slot {
    display: block;
    width: 100%;
    max-width: 34em;
    min-width: 0;
    overflow: visible;
  }

  .explain-host {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    margin: 0;
    padding: 0 8px;
    overflow: visible;
  }

  .explain {
    --flap-ink: var(--text-secondary);
    grid-area: 1 / 1;
    display: block;
    min-width: 0;
    text-align: center;
    text-wrap: balance;
    overflow: visible;
  }

  .explain.is-sizer {
    visibility: hidden;
    pointer-events: none;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .run {
    white-space: nowrap;
  }

  .cell {
    position: relative;
    display: inline-block;
    white-space: pre;
    overflow: visible;
  }

  .cell.is-flipping {
    color: transparent;
  }

  .explain.is-exits {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .exit {
    position: absolute;
    display: block;
    overflow: visible;
  }

  .cell.is-flipping::before,
  .cell.is-flipping::after,
  .exit::before,
  .exit::after {
    content: attr(data-char);
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: center;
    color: var(--flap-ink);
    white-space: pre;
    pointer-events: none;
    transform-origin: 50% 50%;
    animation-duration: var(--flap-ms);
    animation-delay: var(--flap-delay, 0ms);
    animation-fill-mode: both;
    will-change: transform, opacity;
  }

  .cell.is-flipping::before,
  .exit::before {
    clip-path: inset(-0.6em -0.6em 50% -0.6em);
  }

  .cell.is-flipping::after,
  .exit::after {
    clip-path: inset(50% -0.6em -0.6em -0.6em);
  }

  .cell.is-flipping::before {
    animation-name: flap-reveal;
    animation-timing-function: linear;
  }

  .cell.is-flipping::after {
    animation-name: flap-land;
  }

  .exit::before {
    animation-name: flap-fall;
  }

  .exit::after {
    animation-name: flap-fade;
    animation-timing-function: linear;
  }

  @keyframes flap-fall {
    0% {
      opacity: 1;
      transform: perspective(420px) rotateX(0deg);
      filter: brightness(1) drop-shadow(0 0 0 transparent);
      animation-timing-function: cubic-bezier(0.55, 0, 0.85, 0.45);
    }
    50% {
      opacity: 1;
      transform: perspective(420px) rotateX(-90deg);
      filter: brightness(0.62) drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.32));
    }
    50.01%,
    100% {
      opacity: 0;
      transform: perspective(420px) rotateX(-90deg);
      filter: brightness(0.62) drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.32));
    }
  }

  @keyframes flap-land {
    0%,
    50% {
      opacity: 0;
      transform: perspective(420px) rotateX(90deg);
      filter: brightness(0.62) drop-shadow(0 -1px 1.5px rgb(0 0 0 / 0.32));
      animation-timing-function: cubic-bezier(0.45, 0, 0.9, 0.55);
    }
    50.01% {
      opacity: 1;
    }
    80% {
      opacity: 1;
      transform: perspective(420px) rotateX(0deg);
      filter: brightness(1.08) drop-shadow(0 0 0 transparent);
      animation-timing-function: cubic-bezier(0.2, 0.7, 0.4, 1);
    }
    90% {
      transform: perspective(420px) rotateX(14deg);
      animation-timing-function: cubic-bezier(0.5, 0, 0.5, 1);
    }
    100% {
      opacity: 1;
      transform: perspective(420px) rotateX(0deg);
      filter: brightness(1) drop-shadow(0 0 0 transparent);
    }
  }

  @keyframes flap-reveal {
    0% {
      opacity: 0;
      filter: brightness(1.35);
    }
    50% {
      opacity: 1;
    }
    100% {
      opacity: 1;
      filter: brightness(1);
    }
  }

  @keyframes flap-fade {
    0%,
    55% {
      opacity: 1;
    }
    80%,
    100% {
      opacity: 0;
    }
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
    letter-spacing: 0.1em;
    color: var(--text-secondary);
  }

  .reading {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }

  .numeral {
    display: inline-flex;
    font-family: var(--font-display);
    font-size: clamp(84px, 24vw, 104px);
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

  .digit {
    display: block;
    height: 1em;
    line-height: 1;
    text-align: center;
  }

  .unit {
    font-family: var(--font-display);
    font-size: 28px;
    color: var(--text-secondary);
  }

  .controls {
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-ui);
    outline: none;
    -webkit-tap-highlight-color: transparent;
    transition: opacity 320ms ease;
  }

  .controls.is-waiting {
    opacity: 0;
    pointer-events: none;
  }

  .sleeve-group {
    display: contents;
  }

  .sleeve-stage {
    --record-spring: linear(0, 0.005 1.3%, 0.028 3.2%, 0.074 5.5%, 0.142 8%, 0.226 10.7%, 0.323 13.5%, 0.425 16.5%, 0.528 19.6%, 0.625 22.9%, 0.714 26.2%, 0.792 29.7%, 0.858 33.2%, 0.911 36.9%, 0.952 40.6%, 0.982 44.4%, 1.003 48.3%, 1.016 52.3%, 1.023 56.3%, 1.025 60.4%, 1.025 64.6%, 1.022 68.8%, 1.019 73.1%, 1.015 77.4%, 1.011 81.8%, 1.008 86.3%, 1.005 90.8%, 1.003 95.4%, 1);
    display: flex;
    justify-content: center;
    width: 100%;
    padding: 4px 0 8px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }

  .sleeve {
    position: relative;
    width: min(248px, 64vw);
    aspect-ratio: 1;
  }

  .face {
    position: absolute;
    inset: 0;
    border-radius: 4px;
    background: var(--bg-elevated);
    cursor: default;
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
    border-radius: inherit;
    pointer-events: none;
    box-shadow: 0 22px 44px -18px rgba(0, 0, 0, 0.62);
  }

  .face.is-front {
    z-index: 3;
  }

  .face.is-front.is-draggable {
    cursor: grab;
  }

  .face.is-back {
    z-index: 1;
    cursor: pointer;
  }

  .face.is-back::after {
    box-shadow: 0 14px 28px -18px rgba(0, 0, 0, 0.6);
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

  .sleeve-stage.is-airborne .face.is-back {
    visibility: hidden;
  }

  .sleeve-stage.is-revealing .face.is-back {
    transition:
      transform 700ms var(--record-spring),
      opacity 200ms ease,
      visibility 0s linear 0s;
  }

  .body {
    position: absolute;
    inset: 0;
    display: block;
    overflow: hidden;
    border-radius: inherit;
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

  .face :global(.play-glyph) {
    transition:
      opacity 300ms ease,
      transform 200ms var(--ease-tactile);
  }

  .sleeve-stage.is-tucked .face.is-front :global(.play-glyph),
  .sleeve-stage.is-split .face :global(.play-glyph),
  .sleeve-stage.is-settle .face :global(.play-glyph) {
    opacity: 0;
    transform: scale(0.8);
    pointer-events: none;
  }

  .sleeve-stage.is-split .face :global(.play-glyph) {
    transition:
      opacity 120ms ease,
      transform 120ms ease;
  }

  .sleeve-stage.is-revealing .face.is-front :global(.play-glyph),
  .sleeve-stage.is-arriving .face.is-front :global(.play-glyph) {
    transition:
      opacity 360ms ease var(--arrive-delay, 0ms),
      transform 480ms var(--record-spring) var(--arrive-delay, 0ms);
  }

  .sleeve-stage.is-revealing {
    --arrive-delay: 160ms;
  }

  .hairline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 4;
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
    width: 100%;
    max-width: 100%;
    min-width: 0;
    margin: 0;
    text-align: center;
    text-wrap: balance;
  }

  .readout .readout-tag {
    margin-bottom: 4px;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.06em;
    color: var(--accent);
  }

  .readout-name {
    min-width: 0;
    max-width: 100%;
    text-align: center;
    font-family: var(--font-display);
    font-size: 20px;
    line-height: 1.25;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .readout-name.is-long {
    font-size: 16px;
    line-height: 1.4;
  }

  .readout-meta {
    font-family: var(--font-ui);
    font-size: 12px;
    color: var(--text-secondary);
  }

  .readout-artist {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .readout-year {
    flex: none;
    color: var(--text-muted);
  }

  .years {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 4px;
  }

  .timeline-label {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }

  .rail {
    position: relative;
    height: 30px;
    padding: 3px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--text-primary) 10%, var(--bg));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 22%, transparent);
    cursor: ew-resize;
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
    transition: transform 200ms var(--ease-glass-settle);
  }

  .rail.is-active {
    transform: scaleY(1.12);
    transition: transform 110ms var(--ease-glass-rise);
  }

  .rail:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .rail-bars {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 2px;
    width: 100%;
    height: 100%;
  }

  .year-cell {
    flex-basis: 0;
    min-width: 2px;
    height: 100%;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.18);
    opacity: 0.82;
    filter: saturate(0.88);
    transform: scaleY(0.72);
    transform-origin: 50% 100%;
    transition:
      transform 280ms cubic-bezier(0.22, 1, 0.36, 1),
      opacity 220ms ease,
      filter 220ms ease;
  }

  .is-dark-page .year-cell {
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
  }

  .year-cell.is-home {
    opacity: 0.92;
    transform: scaleY(0.84);
  }

  .year-cell.is-active {
    opacity: 1;
    filter: saturate(1.12) brightness(1.06);
    transform: scaleY(1);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.26);
  }

  .rail-focus {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 5px;
    box-shadow:
      0 0 0 1.5px var(--text-primary),
      0 0 14px -2px color-mix(in srgb, var(--text-primary) 45%, transparent);
    pointer-events: none;
    transition:
      left 380ms cubic-bezier(0.22, 1, 0.36, 1),
      width 380ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .thumb-track {
    position: absolute;
    inset: -5px 3px;
    pointer-events: none;
    will-change: transform;
    transition: transform 380ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .rail.is-scrubbing .rail-focus,
  .rail.is-scrubbing .thumb-track {
    transition: none;
  }

  .thumb-loupe {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    transform: translate3d(-50%, calc(var(--reveal-rise, 0px) * -1), 0);
    display: inline-flex;
    align-items: center;
    height: 26px;
    padding: 0 10px;
    border-radius: 999px;
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
  }

  .thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -10px;
    display: flex;
    box-sizing: border-box;
    width: 20px;
    padding: 4px 5px;
    border-radius: 999px;
    pointer-events: none;
    transform-origin: center;
    transition: transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .thumb.is-pressed {
    transform: scale(1.34, 1.22);
    transition: transform var(--dur-glass-rise) var(--ease-glass-rise);
  }

  .thumb-core {
    flex: 1;
    border-radius: 999px;
    background: var(--thumb);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6);
  }

  .axis-ticks {
    display: flex;
    justify-content: space-between;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-muted);
    padding: 0 2px;
  }

  .year-readout {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px;
    border-radius: 16px;
    --glass-fill: color-mix(in srgb, var(--text-primary) 7%, transparent);
    --glass-filter: blur(20px) saturate(150%);
  }

  .year-top {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    min-width: 0;
    font-family: var(--font-ui);
    font-size: 12px;
  }

  .year-number {
    flex: none;
    font-weight: 600;
    color: var(--text-primary);
  }

  .year-artist {
    min-width: 0;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .year-album {
    margin: 0;
    font-family: var(--font-display);
    font-size: 16px;
    line-height: 1.38;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .year-tracks-wrap {
    margin-top: 6px;
  }

  .year-tracks {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 2px 0 4px;
    list-style: none;
    max-height: 172px;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .year-tracks::-webkit-scrollbar {
    display: none;
  }

  .year-tracks.fade-top {
    -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 100%);
    mask-image: linear-gradient(to bottom, transparent 0, #000 16px, #000 100%);
  }

  .year-tracks.fade-bottom {
    -webkit-mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 22px), transparent 100%);
    mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 22px), transparent 100%);
  }

  .year-tracks.fade-top.fade-bottom {
    -webkit-mask-image: linear-gradient(
      to bottom,
      transparent 0,
      #000 16px,
      #000 calc(100% - 22px),
      transparent 100%
    );
    mask-image: linear-gradient(
      to bottom,
      transparent 0,
      #000 16px,
      #000 calc(100% - 22px),
      transparent 100%
    );
  }

  .year-track {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.4;
  }

  .year-track-rank {
    flex: none;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-muted);
  }

  .year-track-title {
    min-width: 0;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  @media (prefers-reduced-motion: reduce) {
    .face,
    .dim,
    .year-cell,
    .rail-focus,
    .thumb-track,
    .digit-window,
    .digit-reel,
    .sleeve-stage.is-split .face,
    .sleeve-stage.is-settle .face,
    .sleeve-stage.is-revealing .face.is-back {
      transition: none;
    }

    .cell.is-flipping {
      color: inherit;
    }

    .cell.is-flipping::before,
    .cell.is-flipping::after,
    .explain.is-exits {
      display: none;
    }
  }

  @media (min-width: 720px) {
    .slide {
      justify-items: center;
      grid-template-rows: auto auto 1fr;
    }

    .age-block,
    .controls,
    .years {
      grid-column: 2;
    }

    .sleeve-group {
      display: grid;
      gap: 14px;
      width: 100%;
      grid-area: 1 / 1 / 4 / 2;
      align-self: center;
    }

    .years {
      align-self: start;
    }
  }
</style>
