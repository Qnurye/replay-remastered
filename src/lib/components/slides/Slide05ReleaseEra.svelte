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
  import { observeReveal } from '../../interactions';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { datedMinimum } from '../../eligibility';
  import type { PreviewPlayerSnapshot, SlidePalette } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex, relativeLuminance } from '../../color';
  import { observeReducedMotion, prefersReducedMotion } from '../../motion/transition';
  import { flapRuns, splitFlap } from '../../motion/split-flap';
  import { eraCoverMotion, eraFocus } from '../../motion/era-focus';
  import { heroCover } from '../../motion/ribbon-drop';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { fitReading } from '../../ui/reading-layout';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { locate, spansOf } from '../../ui/cover-reveal-layout';
  import { coverReveal, revealTileRect, type RevealItem } from '../../ui/cover-reveal';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { readingUnits } from '../../i18n/typography';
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

  interface Press {
    pointerId: number;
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
  const SPLIT_MS = 190;
  const SETTLE_MS = 250;
  const RAIL_GAP = 2;
  const SCRUB_SLOP = 3;

  let reducedMotion = $state(prefersReducedMotion());
  let airborne = $state(false);
  let opened = $state(prefersReducedMotion());
  let revealing = $state(false);
  let shownAge = $state(START_AGE);
  let frontFace = $state<Face>('a');
  let selectedFace = $state<Face>('a');
  let phase = $state<Phase | null>(null);
  const swapping = $derived(phase === 'split' || phase === 'settle');
  let swapDirection = $state<Side>(-1);
  let split = $state({ shift: 0, fit: 1 });
  let dragX = $state(0);
  let dragging = $state(false);
  let selectedYear = $state<number | null>(null);
  let peekYear = $state<number | null>(null);
  let coverOrigin: DOMRect | undefined;
  let liveCover: HTMLElement | undefined;
  const compactPreview = new MediaQuery('(pointer: coarse), (max-width: 719px)');
  let railSpans: ReturnType<typeof spansOf> = [];
  let railPointer: number | null = null;
  let touchPreview = $state(false);
  let railLayout = $state.raw<{ height: number; size: number; inline: boolean }>();
  let yearsPanel = $state<HTMLElement>();
  let trackCaption = $state<HTMLElement>();
  const railActive = $derived(peekYear !== null);
  let scrubbing = $state(false);
  let rail = $state<HTMLElement>();
  let stage = $state<HTMLElement>();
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
  let sleeveTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));
  $effect(() => player?.subscribe((next) => (snapshot = next)));
  $effect(() => () => {
    clearTimeout(sleeveTimer);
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
  const front = $derived(chosenFace === 'b' && sideB ? sideB : sideA);
  const frontLang = $derived(catalogLang(i18n.locale, front.name, front.artistName));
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
    const explanation = eraExplain(i18n.locale, face, origin, song.name, year);
    if (!i18n.isZh) return explanation;
    const basis = i18n.t('slide05.avgYear', { year: sides.birthYear });
    return readingUnits(`${basis}，${explanation}。`);
  }

  const frontYear = $derived(effectiveYear(front));
  const explanations = $derived({ a: explainFor('a', sideA), b: explainFor('b', sideB) });
  const boards = $derived(
    (['a', 'b'] as const).filter((face) => explanations[face]).map((face) => ({
      face,
      runs: flapRuns(splitFlap(explanations[other(face)], explanations[face], { locale: i18n.locale })),
    })),
  );

  const buckets = $derived(report.releaseEra.buckets);
  const largePreview = $derived(compactPreview.current || touchPreview);
  const focus = $derived(eraFocus(buckets, front, selectedYear, peekYear, largePreview));
  const homeYear = $derived(focus.homeYear);
  const activeBucket = $derived(focus.bucket);
  const activeYear = $derived(activeBucket?.year ?? homeYear);
  const yearSong = $derived(focus.live ?? focus.pinned);
  const peekFace = $derived(focus.pinned ? activeFace : other(activeFace));
  const palette = $derived(buildSlidePalette(focus.song.artwork));
  const activeBucketTracks = $derived.by(() => {
    if (!activeBucket) return [];
    const source = report.portrait.tracks.length ? report.portrait.tracks : report.topSongs;
    const matched = source.filter((song) => song.releaseYear === activeBucket.year);
    return matched.length ? matched : [activeBucket.topSong];
  });
  const railTotal = $derived(buckets.reduce((sum, bucket) => sum + bucket.count, 0) || 1);
  const yearCovers = $derived<RevealItem[]>(
    buckets.map(({ topSong }) => ({ hex: normalizeHex(topSong.artwork.bgColor), artwork: topSong.artwork.url })),
  );
  const cellLuminance = $derived(yearCovers.map(cover => relativeLuminance(cover.hex)));
  const backgroundLuminance = $derived(relativeLuminance(palette.bg));
  const cellTones = $derived(yearCovers.map(({ hex }, index) =>
    Math.abs(cellLuminance[index] - backgroundLuminance) >= 0.14
      ? hex
      : `color-mix(in oklch, ${hex} 62%, ${palette.isDark ? '#ffffff' : '#11100f'})`,
  ));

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
    onTintOverride?.(palette);
  });

  const canPreview = (song: RankedSong) =>
    Boolean(player && ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(song.previewUrl)));

  const previewProgress = $derived(snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0);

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

  $effect(() => {
    if (!sleeve) return;
    const resize = new ResizeObserver(() => {
      split = measureSplit();
    });
    resize.observe(sleeve);
    resize.observe(document.documentElement);
    return () => resize.disconnect();
  });

  function faceTransform(face: Face) {
    const isFront = face === activeFace;
    if (yearSong) {
      return isFront
        ? 'translate3d(-24px, 4px, 0) scale(0.94) rotate(-1.8deg)'
        : 'translate3d(-48px, 9px, 0) scale(0.88) rotate(-3.6deg)';
    }
    if (!isFront && tucked) return REST_FRONT;
    if (phase === 'split') return splitPose(isFront, swapDirection);
    return isFront ? dragTransform() : REST_BACK;
  }

  function dragTransform() {
    if (!dragX) return REST_FRONT;
    const turn = clamp(dragX * 0.035, -MAX_DRAG_TURN, MAX_DRAG_TURN);
    return `translate3d(${dragX.toFixed(1)}px, ${(-Math.min(6, Math.abs(dragX) * 0.04)).toFixed(2)}px, 0) scale(1) rotate(${turn.toFixed(2)}deg)`;
  }

  function openSleeve() {
    airborne = false;
    if (opened) return;
    opened = true;
    if (reducedMotion || !sideB) return;
    revealing = true;
    sleeveTimer = setTimeout(() => (revealing = false), 700);
  }

  function trackLanding(state: 'pending' | 'landed') {
    if (state === 'landed') openSleeve();
    else if (!opened) airborne = true;
  }

  function settleSleeve() {
    frontFace = chosenFace;
    phase = 'settle';
    sleeveTimer = setTimeout(() => {
      phase = 'arrive';
      sleeveTimer = setTimeout(() => (phase = null), ARRIVE_MS);
    }, SETTLE_MS);
  }

  function select(face: Face, direction: Side) {
    clearTimeout(sleeveTimer);
    selectedFace = face;
    dragging = false;
    dragX = 0;
    clearYear();
    airborne = false;
    opened = true;
    revealing = false;
    if (reducedMotion) {
      phase = null;
      frontFace = face;
      return;
    }
    if (chosenFace === activeFace) {
      settleSleeve();
      return;
    }
    swapDirection = direction;
    phase = 'split';
    sleeveTimer = setTimeout(settleSleeve, SPLIT_MS);
  }

  function shuffle(direction: Side = -1) {
    if (!sideB || !opened || swapping) return;
    select(other(activeFace), direction);
  }

  function show(face: Face) {
    if (!sideB || face === chosenFace) {
      clearYear();
      return sideB ? 'reselect' : 'blocked';
    }
    select(face, -1);
    return 'switch';
  }

  function revealNext() {
    if (focus.pinned) clearYear();
    else shuffle(-1);
  }

  function peekDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    revealNext();
  }

  function stageDown(event: PointerEvent) {
    if ((!sideB && !yearSong) || !opened) return;
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as Element | null)?.closest('button.play-glyph')) return;
    if (!stage || swapping) return;
    const hit = (event.target as Element | null)?.closest<HTMLElement>('[data-face]');
    const face = hit?.dataset.face === 'b' ? 'b' : hit?.dataset.face === 'a' ? 'a' : null;
    if (face && focus.pinned) {
      show(face);
      return;
    }
    if (!face && hit?.dataset.face !== 'year') return;
    if (face && face !== activeFace) {
      shuffle(-1);
      return;
    }
    stage.setPointerCapture(event.pointerId);
    press = {
      pointerId: event.pointerId,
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
    if (!press || press.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const finished = press;
    press = null;
    if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    const dx = event.clientX - finished.startX;
    const dy = event.clientY - finished.startY;
    if (!dragging && Math.hypot(dx, dy) < DRAG_SLOP) {
      dragging = false;
      dragX = 0;
      if (focus.pinned) clearYear();
      return;
    }
    finished.samples.push({ t: event.timeStamp, x: event.clientX });
    const velocity = releaseVelocity(finished.samples);
    const flicked =
      Math.abs(dx) >= FLICK_DISTANCE && Math.abs(velocity) > FLICK_VELOCITY && Math.sign(velocity) === Math.sign(dx);
    dragging = false;
    dragX = 0;
    if (Math.abs(dx) >= SWAP_DISTANCE || flicked) {
      if (sideB) shuffle(dx < 0 ? -1 : 1);
      else clearYear();
    }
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
    if (!railSpans.length) return;
    const bucket = buckets[locate(railSpans, event.clientX).index];
    if (bucket) peekYear = bucket.year;
  }

  function measurePreview() {
    if (!yearsPanel || !sleeve || !trackCaption) return;
    const cover = sleeve.getBoundingClientRect();
    const visible = Math.max(0, cover.bottom - 14);
    const inline = visible < Math.min(152, cover.width * 0.8);
    const size = inline
      ? Math.max(48, Math.min(144, trackCaption.getBoundingClientRect().bottom - 14))
      : Math.min(visible, cover.width);
    return { height: yearsPanel.offsetHeight, size, inline };
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    if (!rail || railPointer !== null || event.button !== 0) return;
    railSpans = spansOf(Array.from(rail.querySelectorAll('.year-cell'), cell => cell.getBoundingClientRect()));
    railLayout = measurePreview();
    railPointer = event.pointerId;
    touchPreview = event.pointerType === 'touch';
    scrubbing = false;
    railStartX = event.clientX;
    rail.setPointerCapture(railPointer);
    yearAt(event);
  }

  function railMove(event: PointerEvent) {
    if (railPointer !== event.pointerId) return;
    if (Math.abs(event.clientX - railStartX) > SCRUB_SLOP) scrubbing = true;
    yearAt(event);
  }

  function endScrub() {
    const pointer = railPointer;
    railPointer = null;
    railSpans = [];
    if (pointer !== null && rail?.hasPointerCapture(pointer)) rail.releasePointerCapture(pointer);
    railLayout = undefined;
    peekYear = null;
    scrubbing = false;
    touchPreview = false;
  }

  function clearYear() {
    endScrub();
    selectedYear = null;
  }

  function thumbnail(year: number) {
    if (!rail) return;
    const index = buckets.findIndex(bucket => bucket.year === year);
    if (index < 0) return;
    return revealTileRect(rail, index) ?? rail.querySelectorAll('.year-cell')[index]?.getBoundingClientRect();
  }

  function pinYear(year: number) {
    coverOrigin = reducedMotion ? undefined : liveCover?.getBoundingClientRect() ?? thumbnail(year);
    selectedYear = year;
    endScrub();
  }

  function railUp(event: PointerEvent) {
    if (railPointer !== event.pointerId) return;
    if (event.type === 'pointerup') {
      yearAt(event);
      if (peekYear !== null) return pinYear(peekYear);
    }
    endScrub();
  }

  function chooseThumbnail(index: number) {
    const bucket = buckets[index];
    if (bucket && railPointer === null) pinYear(bucket.year);
  }

  function railKey(event: KeyboardEvent) {
    const index = buckets.findIndex(bucket => bucket.year === activeYear);
    const keys: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      Home: 0,
      End: buckets.length - 1,
    };
    if (event.key !== 'Escape' && !Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') return clearYear();
    const next = buckets[clamp(keys[event.key], 0, buckets.length - 1)];
    if (next) pinYear(next.year);
  }

  function placeCover(node: HTMLElement) {
    if (reducedMotion || !coverOrigin) return { duration: 0 };
    return eraCoverMotion(node.getBoundingClientRect(), coverOrigin);
  }

  function returnCover(node: HTMLElement, year: number) {
    if (reducedMotion || !sleeve || selectedYear !== null) return { duration: 0 };
    const target = thumbnail(year);
    return target
      ? eraCoverMotion(sleeve.getBoundingClientRect(), target, node.getBoundingClientRect())
      : { duration: 0 };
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

{#snippet playback(song: RankedSong, tag: string)}
  {@const playing = snapshot.activeSongId === song.id && snapshot.isPlaying}
  {#if canPreview(song)}
    <CoverPlayButton
      {playing}
      interactive={true}
      ariaLabel={`${i18n.t(playing ? 'slide05.pause' : 'slide05.listen')} ${tag} ${quote(song)}, ${song.artistName}`}
      onToggle={() => void player?.toggle(song)}
    />
  {/if}
  {#if snapshot.activeSongId === song.id}
    <span class="hairline" style:transform={`scaleX(${previewProgress})`} aria-hidden="true"></span>
  {/if}
{/snippet}

{#snippet previewCover(song: RankedSong)}
  <div
    class="year-cover live-cover"
    bind:this={liveCover}
    use:observeReveal={'year-preview'}
    style:background-color={normalizeHex(song.artwork.bgColor)}
    style:width={railLayout ? `${railLayout.size}px` : undefined}
    aria-hidden="true"
  >
    {#key song.id}
      <img src={song.artwork.url} data-artwork-color={song.artwork.bgColor} alt="" draggable="false" />
    {/key}
    <SleeveGlass />
  </div>
{/snippet}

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
      {#if sides.birthYear !== null && (!i18n.isZh || !boards.length)}
        <span class="basis tabular">{i18n.t('slide05.avgYear', { year: sides.birthYear })}</span>
      {/if}
    </button>
    {#if boards.length}
      <div class="explain-slot">
        <p class="explain-host">
          <span class="sr-only">{explanations[chosenFace]}</span>
          {#each boards as board (board.face)}
            <span
              class="explain"
              {@attach node => fitReading(node, i18n.locale, '', 'caption')}
              class:is-live={chosenFace === board.face}
              class:is-switching={phase !== null}
              aria-hidden="true"
            >
              {#each board.runs as run (run.index)}
                {#if run.kind === 'space'}
                  {run.char}
                {:else}
                  {#if run.wrap}<wbr />{/if}<span class="run">
                    {#each run.cells as cell (cell.index)}
                      <span
                        class="cell"
                        class:is-flipping={cell.flip}
                        style:--flap-delay={cell.flip ? `${cell.delay}ms` : null}
                      >{cell.char}</span>
                    {/each}
                  </span>
                {/if}
              {/each}
            </span>
          {/each}
        </p>
      </div>
    {/if}
  </header>

  {#if sideB}
    <div class="controls" role="group" aria-label={toggleAria} data-interactive onpointerdown={stop}>
      <LiquidLensSegmented
        bar="release-era"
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
      class:is-dragging={dragging}
      class:is-split={phase === 'split'}
      class:is-settle={phase === 'settle'}
      class:is-arriving={phase === 'arrive'}
      data-interactive
      role="group"
      aria-label={toggleAria}
      data-gesture={(sideB || focus.pinned) && opened ? 'era-stage' : undefined}
      onpointerdown={stageDown}
      onpointermove={stageMove}
      onpointerup={stageUp}
      onpointercancel={stageCancel}
    >
      <div
        class="sleeve"
        class:is-layered={!!yearSong}
        class:is-scanning={!!focus.live}
        class:is-inline={focus.live && railLayout?.inline}
        bind:this={sleeve}
      >
        {#each [sideA, sideB] as song, index}
          {#if song}
            {@const face = index === 0 ? 'a' : 'b'}
            {@const tag = index === 0 ? tagA : tagB}
            {@const foremost = activeFace === face && !yearSong}
            <div
              role="group"
              class="face"
              class:is-front={activeFace === face}
              class:is-draggable={Boolean(sideB)}
              class:is-back={activeFace !== face}
              class:is-playing={foremost && snapshot.activeSongId === song.id && snapshot.isPlaying}
              data-face={face}
              aria-label={`${tag} ${quote(song)}, ${song.artistName}`}
              aria-current={foremost}
              aria-hidden={!!yearSong}
              style:transform={faceTransform(face)}
              use:heroCover={{
                key: song.artwork.url,
                artworkUrl: song.artwork.url,
                rank: song.rank,
                total: ribbonTotal,
                hex: song.artwork.bgColor,
                disabled: !foremost,
                onLanding: trackLanding,
              }}
            >
              <span class="body">
                <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt="" width="248" height="248" decoding="async" draggable="false" />
                <SleeveGlass active={foremost} />
                {#if foremost}
                  {@render playback(song, tag)}
                {/if}
                <span class="dim" aria-hidden="true"></span>
              </span>
            </div>
          {/if}
        {/each}
        {#if (sideB || focus.pinned) && !swapping && !focus.live}
          <button
            data-action="era-flip"
            type="button"
            class="peek-hit"
            data-interactive
            aria-label={peekFace === 'a' ? tagA : tagB}
            onpointerdown={peekDown}
            onclick={(event) => { if (event.detail === 0) revealNext(); }}
          ></button>
        {/if}
        {#each focus.pinned ? [focus.pinned] : [] as song (song.id)}
          <div
            role="group"
            class="year-cover year-focus"
            data-face="year"
            aria-current={!focus.live}
            aria-hidden={!!focus.live}
            aria-label={`${quote(song)}, ${song.artistName}, ${song.releaseYear}`}
            style:background-color={normalizeHex(song.artwork.bgColor)}
            style:transform={dragTransform()}
            use:observeReveal={'year-preview'}
            use:heroCover={{
              key: song.artwork.url,
              artworkUrl: song.artwork.url,
              rank: song.rank,
              total: ribbonTotal,
              hex: song.artwork.bgColor,
              disabled: !!focus.live,
            }}
            in:placeCover
            out:returnCover={song.releaseYear}
          >
            <img src={song.artwork.url} data-artwork-color={song.artwork.bgColor} alt="" width="248" height="248" draggable="false" />
            <SleeveGlass active={!focus.live} />
            {#if !focus.live}
              {@render playback(song, i18n.t('slide05.yearLabel', { year: song.releaseYear }))}
            {/if}
          </div>
        {/each}
        {#if focus.live && !railLayout?.inline}
          {@render previewCover(focus.live)}
        {/if}
      </div>
    </div>

    <div class="readout" bind:this={trackCaption} class:is-previewing={!!yearSong} aria-live="polite" aria-atomic="true">
      {#if !sideB}
        <p class="readout-tag">{tagA}</p>
      {/if}
      <p class="readout-title" lang={frontLang}>
        <span class="readout-name" class:is-long={front.name.length > 32}>{front.name}</span>
      </p>
      <p class="readout-meta tabular">
        <span class="readout-artist" lang={frontLang}>{front.artistName}</span>
        {#if frontYear > 0}
          <span class="readout-year">{frontYear}</span>
        {/if}
      </p>
      {#if yearSong}
        {@const language = catalogLang(i18n.locale, yearSong.name, yearSong.artistName)}
        <div class="year-caption" class:inline={railLayout?.inline}>
          {#if railLayout?.inline && focus.live}
            {@render previewCover(focus.live)}
          {/if}
          <span class="readout-name" class:is-long={yearSong.name.length > 32} lang={language} title={yearSong.name}>{yearSong.name}</span>
          <p class="readout-meta tabular">
            <span class="readout-artist" lang={language}>{yearSong.artistName}</span>
            <span class="readout-year">{yearSong.releaseYear}</span>
          </p>
        </div>
      {/if}
    </div>
  </div>

  {#if buckets.length > 1}
    <section class="years" bind:this={yearsPanel} style:min-height={railLayout ? `${railLayout.height}px` : undefined} class:is-dark-page={palette.isDark}>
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
        onlostpointercapture={railUp}
        onkeydown={railKey}
        use:coverReveal={{ items: yearCovers, cells: '.year-cell', disabled: largePreview, size: 68, reach: 2.6, lift: 12, cellRadius: 4, onSelect: chooseThumbnail }}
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
            style={`--thumb: ${normalizeHex(railActive && activeBucket ? activeBucket.topSong.artwork.bgColor : focus.song.artwork.bgColor)}`}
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
        {@const albumTitle = activeBucket.topSong.albumName || activeBucket.topSong.name}
        <div class="year-readout" use:liquidGlass={{ variant: 'card', radius: 16 }}>
          <div class="year-top">
            <span class="year-number tabular">{i18n.t('slide05.yearLabel', { year: activeBucket.year })}</span>
            <span class="year-artist" lang={catalogLang(i18n.locale, activeBucket.topSong.artistName)}>{activeBucket.topSong.artistName}</span>
          </div>
          <p class="year-album" lang={catalogLang(i18n.locale, albumTitle, activeBucket.topSong.artistName)}>{albumTitle}</p>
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
                  <span class="year-track-title" lang={catalogLang(i18n.locale, song.name, song.artistName)}>{song.name}</span>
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
    grid-area: 1 / 1;
    display: block;
    min-width: 0;
    text-align: center;
    text-wrap: balance;
    overflow: visible;
  }

  .explain:not(.is-live) {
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

  .explain.is-live {
    perspective: 420px;
  }

  .is-live.is-switching .cell.is-flipping {
    animation: char-flap 220ms cubic-bezier(0.22, 1, 0.36, 1) var(--flap-delay) backwards;
  }

  @keyframes char-flap {
    0% {
      opacity: 0;
      transform: rotateX(78deg) translateY(-2px);
    }
    55% {
      opacity: 1;
      transform: rotateX(-10deg) translateY(0.5px);
    }
    100% {
      opacity: 1;
      transform: rotateX(0deg) translateY(0);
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

  :global([data-heavy]) .numeral,
  :global([data-heavy]) .unit {
    font-family: var(--font-heavy);
    font-weight: 900;
    letter-spacing: -0.045em;
  }

  :global([data-heavy]) .unit {
    font-size: 24px;
  }

  :global([data-heavy]) .age-block:lang(zh):has(.explain-slot) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: clamp(14px, 4vw, 22px);
  }

  :global([data-heavy]) .age-block:lang(zh):has(.explain-slot) .numeral {
    font-size: clamp(60px, 17vw, 78px);
  }

  :global([data-heavy]) .readout-name {
    font-weight: 900;
    letter-spacing: -0.025em;
  }

  :global(:is([data-genre='rock'], [data-genre='metal'])) .reading {
    transform: skewX(-9deg);
    padding-inline-start: 5px;
  }

  :global([data-genre='hipHop']) .reading {
    color: var(--bg);
    background: var(--text-primary);
    padding: 0 8px 2px;
  }

  :global([data-genre='hipHop']) .unit {
    color: inherit;
  }

  :global([data-genre='electronic']) .numeral {
    text-shadow: 0 0.07em color-mix(in srgb, currentColor 20%, transparent);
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
  }

  .sleeve-group {
    display: contents;
  }

  .sleeve-stage {
    contain: layout style;
    --record-spring: linear(0, 0.005 1.3%, 0.028 3.2%, 0.074 5.5%, 0.142 8%, 0.226 10.7%, 0.323 13.5%, 0.425 16.5%, 0.528 19.6%, 0.625 22.9%, 0.714 26.2%, 0.792 29.7%, 0.858 33.2%, 0.911 36.9%, 0.952 40.6%, 0.982 44.4%, 1.003 48.3%, 1.016 52.3%, 1.023 56.3%, 1.025 60.4%, 1.025 64.6%, 1.022 68.8%, 1.019 73.1%, 1.015 77.4%, 1.011 81.8%, 1.008 86.3%, 1.005 90.8%, 1.003 95.4%, 1);
    display: flex;
    justify-content: center;
    width: 100%;
    padding: 4px 0 8px;
    touch-action: pan-y;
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

  @media (pointer: coarse) {
    .sleeve-stage {
      pointer-events: none;
    }

    .sleeve {
      pointer-events: auto;
    }
  }

  .face {
    position: absolute;
    inset: 0;
    border-radius: var(--sleeve-radius);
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

  .face.is-front {
    z-index: 3;
    box-shadow: 0 22px 44px -18px rgba(0, 0, 0, 0.62);
  }

  .face.is-front.is-draggable {
    cursor: grab;
  }

  .face.is-back {
    z-index: 1;
    cursor: pointer;
    box-shadow: 0 14px 28px -18px rgba(0, 0, 0, 0.6);
  }

  .sleeve-stage.is-dragging .face.is-front {
    cursor: grabbing;
    transition:
      opacity 200ms ease,
      visibility 0s linear 0s;
  }

  .sleeve-stage.is-split .face {
    transition: transform 190ms cubic-bezier(0.33, 0, 0.2, 1);
  }

  .sleeve-stage.is-settle .face {
    transition: transform 250ms cubic-bezier(0.45, 0, 0.15, 1);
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

  .sleeve.is-layered .face.is-front .dim {
    opacity: 0.18;
  }

  .sleeve.is-layered .face {
    cursor: pointer;
    box-shadow: 0 12px 26px -14px rgba(0, 0, 0, 0.38);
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

  .sleeve.is-layered .peek-hit {
    pointer-events: none;
  }

  .sleeve.is-inline .face,
  .sleeve.is-scanning .year-focus,
  .readout.is-previewing > p {
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition: none;
  }

  .year-cover {
    position: absolute;
    inset: auto 0 0;
    margin-inline: auto;
    aspect-ratio: 1;
    z-index: 6;
    overflow: hidden;
    border-radius: var(--sleeve-radius);
    box-shadow: 0 16px 32px -13px rgba(0, 0, 0, 0.38);
  }

  .live-cover {
    z-index: 7;
    pointer-events: none;
  }

  .year-focus {
    width: 100%;
    cursor: grab;
  }

  .sleeve-stage.is-dragging .year-focus {
    cursor: grabbing;
  }

  .year-focus:global([inert]) :global(.play-glyph) {
    visibility: hidden;
  }

  .year-cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .age,
    .kicker,
    .basis,
    .unit,
    .explain,
    .readout-name,
    .readout-meta,
    .readout-year,
    .timeline-label,
    .axis-ticks {
      transition: color 360ms var(--ease-color);
    }

    .live-cover {
      transform-origin: center bottom;
      transform: scale(0.955);
      animation: focus-cover 220ms var(--ease-glass-rise);
    }

    .year-focus {
      transition: transform 300ms var(--ease-tactile);
    }

    .sleeve-stage.is-dragging .year-focus {
      transition: none;
    }

    .year-focus :global(.play-glyph) {
      animation: reveal-play 180ms 160ms ease-out backwards;
    }
  }

  @keyframes focus-cover {
    from { transform: translateY(8px) scale(0.86); }
  }

  @keyframes reveal-play {
    from { opacity: 0; }
  }

  .readout.is-previewing {
    position: relative;
  }

  .year-caption {
    position: absolute;
    inset: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: inherit;
    gap: 2px;
    pointer-events: none;
  }

  .year-caption.inline {
    top: auto;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: 1fr 1fr;
    column-gap: 12px;
    align-items: start;
  }

  .year-caption.inline .year-cover {
    position: relative;
    grid-row: 1 / -1;
  }

  .year-caption.inline .readout-name {
    align-self: end;
    font-size: 17px;
    text-align: start;
  }

  .year-caption.inline .readout-meta {
    justify-content: start;
  }

  .year-caption .readout-name,
  .year-caption .readout-artist {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-wrap: nowrap;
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
    transition: transform var(--dur-glass-settle) var(--ease-glass-settle), var(--glass-color-transition);
  }

  .thumb.is-pressed {
    transform: scale(1.34, 1.22);
    transition: transform var(--dur-glass-rise) var(--ease-glass-rise), var(--glass-color-transition);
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
    contain: layout style;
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

  .age-block:lang(zh),
  .age:lang(zh),
  .readout:lang(zh) {
    align-items: flex-start;
    text-align: start;
  }

  .age:lang(zh) {
    gap: 4px;
  }

  .kicker:lang(zh) {
    font-size: 14px;
    letter-spacing: 0.025em;
    line-height: 1.5;
  }

  .explain-host:lang(zh) {
    padding: 0;
  }

  .explain:lang(zh) {
    font-size: 15px;
    line-height: 1.6;
    color: color-mix(in srgb, var(--text-primary) 72%, var(--text-secondary));
    letter-spacing: normal;
    text-align: start;
    text-wrap: wrap;
    text-rendering: auto;
    overflow-wrap: anywhere;
  }

  .controls:lang(zh) {
    width: 100%;
    justify-content: flex-start;
  }

  .readout:lang(zh) p,
  .readout-name:lang(zh) {
    justify-content: flex-start;
    text-align: start;
    text-wrap: pretty;
  }

  .readout-meta:lang(zh),
  .timeline-label:lang(zh) {
    font-size: 13px;
    line-height: 1.5;
    letter-spacing: normal;
  }

  @media (width < 720px) and (height < 760px) {
    .slide {
      gap: 8px;
    }

    .sleeve-stage {
      padding-block: 2px;
    }

    .sleeve {
      width: min(64vw, clamp(182px, 100svh - 486px, 248px));
    }

    .numeral {
      font-size: clamp(58px, 100svh - 622px, min(24vw, 104px));
    }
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

    .is-live.is-switching .cell.is-flipping {
      animation: none;
    }
  }

  @media (min-width: 720px) {
    .slide {
      justify-items: center;
      grid-template-rows: auto auto 1fr;
      min-height: min(38rem, 100dvh - 9rem);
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
