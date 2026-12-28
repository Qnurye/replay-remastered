<script lang="ts">
  import { tick } from 'svelte';
  import { catalogLabel } from '../../copy/display-text';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import { resolveSides } from '../../report-tracks';
  import { usePagePoster } from '../../poster/page';
  import { releaseEraPoster } from '../../poster/pages/records';
  import { observeReveal } from '../../interactions';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { datedMinimum } from '../../eligibility';
  import type { PreviewPlayerSnapshot, RankedSong, ReplayReport, SlideTintHandler } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex, relativeLuminance } from '../../color';
  import { observeReducedMotion, prefersReducedMotion } from '../../motion/transition';
  import { flapRuns, splitFlap } from '../../motion/split-flap';
  import { eraCoverMotion, eraFocus } from '../../motion/era-focus';
  import { axisYears, handleSpan, peninsulaPath, yearShare } from '../../motion/era-peninsula';
  import { springValue } from '../../motion/spring-value.svelte';
  import { heroCover } from '../../motion/ribbon-drop';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { fitReading } from '../../ui/reading-layout';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import { MediaQuery } from 'svelte/reactivity';
  import { locate, spansOf } from '../../ui/cover-reveal-layout';
  import { coverReveal, revealTileRect, type RevealItem } from '../../ui/cover-reveal';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { eraExplain, type EraFace } from '../../i18n/era-explain';

  type Face = EraFace;
  type Side = -1 | 1;
  type Phase = 'split' | 'settle' | 'arrive';
  type SplitPose = { lift: number; scale: number; turn: number };

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onTintOverride?: SlideTintHandler;
  }

  interface Press {
    pointerId: number;
    startX: number;
    startY: number;
    samples: Array<{ t: number; x: number }>;
  }

  let { report, player, onTintOverride }: Props = $props();

  const START_AGE = 18;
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
  const MARKS_HEIGHT = 28;
  const HANDLE_RISE = 32;
  const TOUCH_RISE = HANDLE_RISE + MARKS_HEIGHT + 38;
  const HANDLE_WIDTH = 64;
  const RAIL_HEIGHT = MARKS_HEIGHT + HANDLE_RISE;
  const RAIL_INSET = 18;
  const TICK_SPACING = 56;
  const TICK_CLEARANCE = 24;
  const SHOULDER = 28;
  const PANEL_RADIUS = 18;

  let reducedMotion = $state(prefersReducedMotion());
  let airborne = $state(false);
  let opened = $state(prefersReducedMotion());
  let revealing = $state(false);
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
  let railLayout = $state.raw<{ rows: string; size: number; inline: boolean }>();
  let yearReadout = $state<HTMLElement>();
  let readoutMotion: Animation | undefined;
  let trackCaption = $state<HTMLElement>();
  const railActive = $derived(peekYear !== null);
  let rail = $state<HTMLElement>();
  let stage = $state<HTMLElement>();
  let sleeve = $state<HTMLElement>();
  let trackListEl = $state<HTMLElement>();
  let trackOffset = 0;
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
  let railGrab = 0;
  let grabStart = 0;
  let bayWidth = $state(0);
  let bayHeight = $state(0);
  let placedWidth = 0;
  const handleLeft = springValue(0, 'px');
  const handleRight = springValue(0, 'px');
  const handleRise = springValue(HANDLE_RISE, 'px');
  let sleeveTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));
  $effect(() => player?.subscribe((next) => (snapshot = next)));
  $effect(() => () => {
    clearTimeout(sleeveTimer);
    readoutMotion?.cancel();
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

  const sides = $derived(resolveSides(report.analysis));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const age = $derived(sides.listeningAge);
  const ageGap = $derived(i18n.t('coverage.ageGap', {
    n: datedMinimum(report.analysis.tracks.length) - report.analysis.age.dated.length,
  }));
  const activeFace = $derived<Face>(frontFace === 'b' && sideB ? 'b' : 'a');
  const chosenFace = $derived<Face>(selectedFace === 'b' && sideB ? 'b' : 'a');
  const tucked = $derived(Boolean(sideB) && !opened);
  const front = $derived(chosenFace === 'b' && sideB ? sideB : sideA);
  const frontLang = $derived(catalogLang(i18n.locale, front.name, front.artistName));
  const tagA = $derived(sideA.rank === 1 ? i18n.t('slide05.topOne') : i18n.t('pulse.annualRank', { rank: sideA.rank }));
  const tagB = $derived(sideB ? i18n.t('slide05.sideB') : '');
  const ageUnit = $derived(i18n.t('slide05.ageUnit'));
  const toggleAria = $derived(sideA.rank === 1 ? i18n.t('slide05.toggleAria') : `${tagA} / ${tagB}`);
  const quote = (song: RankedSong) => i18n.quote(catalogLabel(song.name));
  const faceOptions = $derived(
    sideB
      ? [
          { value: 'a', label: tagA },
          { value: 'b', label: tagB },
        ]
      : [],
  );

  function effectiveYear(song: RankedSong) {
    return report.analysis.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  }

  function explainFor(face: Face, song: RankedSong | null) {
    if (!song) return '';
    const known = face === 'a' ? song.rank === 1 : sides.birthYear !== null && effectiveYear(song) > 0;
    return known ? eraExplain(i18n.locale, face) : i18n.t('pulse.annualRank', { rank: song.rank });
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
  const yearDescription = $derived(activeBucket
    ? `${i18n.t('slide05.yearLabel', { year: activeBucket.year })}, ${i18n.t('slide05.songsCount', { count: activeBucket.count })}`
    : String(activeYear));
  const yearSong = $derived(focus.live ?? focus.pinned);
  const peekFace = $derived(focus.pinned ? activeFace : other(activeFace));
  const palette = $derived(buildSlidePalette(focus.song.artwork));
  const activeBucketTracks = $derived(activeBucket?.songs ?? []);
  const rankWidth = $derived(Math.max(2, String(report.analysis.tracks.length).length) + 1);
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

  usePagePoster('release-era', page => releaseEraPoster(page, {
    song: focus.song,
    back: yearSong ? front : chosenFace === 'a' ? sideB : sideA,
    face: yearSong ? 'year' : chosenFace,
    year: yearSong?.releaseYear ?? frontYear,
    ageGap,
    activeYear,
    tones: cellTones,
  }));

  const firstYear = $derived(buckets[0]?.year ?? 0);
  const lastYear = $derived(buckets[buckets.length - 1]?.year ?? 0);
  const busiest = $derived(Math.max(1, ...buckets.map(bucket => bucket.count)));
  const scaleWidth = $derived(Math.max(0, bayWidth - RAIL_INSET * 2));
  const markWidth = $derived(clamp(scaleWidth / (lastYear - firstYear || 1) * 0.6, 2, 6));
  const placeYear = (year: number) => RAIL_INSET + yearShare(year, firstYear, lastYear) * scaleWidth;
  const markHeight = (count: number) => Math.round(6 + 18 * Math.sqrt(count / busiest));
  const axisTicks = $derived(axisYears(firstYear, lastYear, scaleWidth, TICK_SPACING));
  const coastline = $derived(bayWidth && bayHeight > RAIL_HEIGHT ? peninsulaPath({
    width: bayWidth,
    height: bayHeight,
    shore: RAIL_HEIGHT,
    rise: handleRise.current,
    left: handleLeft.current,
    right: handleRight.current,
    radius: PANEL_RADIUS,
    crown: 14,
    flare: { x: 20, y: 16 },
  }) : '');
  const showsFrontYear = $derived(frontYear > 0 && (buckets.length < 2 || frontYear !== homeYear));

  $effect(() => {
    if (!bayWidth) return;
    const { left, right } = handleSpan(placeYear(activeYear), HANDLE_WIDTH, bayWidth, SHOULDER);
    const move = placedWidth === bayWidth ? 'to' : 'set';
    placedWidth = bayWidth;
    handleLeft[move](left);
    handleRight[move](right);
  });

  $effect(() => handleRise.to(touchPreview ? TOUCH_RISE : HANDLE_RISE));

  $effect(() => {
    onTintOverride?.(palette, focus.song);
  });

  const canPreview = (song: RankedSong) =>
    Boolean(player && ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(song.previewUrl)));

  const previewProgress = $derived(snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0);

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

  function stageCancel(pointerId: number) {
    if (press?.pointerId !== pointerId) return;
    press = null;
    dragging = false;
    dragX = 0;
  }

  function yearAt(event: PointerEvent) {
    if (!railSpans.length) return;
    const edge = railGrab > 0 ? railSpans[0][0] : railSpans.at(-1)![1];
    const span = edge - grabStart;
    const remaining = span ? clamp((edge - event.clientX) / span, 0, 1) : 1;
    const bucket = buckets[locate(railSpans, event.clientX + railGrab * remaining).index];
    if (bucket) peekYear = bucket.year;
  }

  function measurePreview() {
    if (!yearReadout || !sleeve || !trackCaption) return;
    const cover = sleeve.getBoundingClientRect();
    const visible = Math.max(0, cover.bottom - 14);
    const inline = visible < Math.min(152, cover.width * 0.8);
    const size = inline
      ? Math.max(48, Math.min(144, trackCaption.getBoundingClientRect().bottom - 14))
      : Math.min(visible, cover.width);
    const rows = getComputedStyle(yearReadout).gridTemplateRows;
    readoutMotion?.cancel();
    return { rows, size, inline };
  }

  async function settleReadout(from: string) {
    await tick();
    if (!yearReadout || railLayout || reducedMotion) return;
    const to = getComputedStyle(yearReadout).gridTemplateRows;
    if (from === to) return;
    readoutMotion = yearReadout.animate(
      { gridTemplateRows: [from, to] },
      { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }

  function grabOffset(event: PointerEvent) {
    if (!rail) return 0;
    const box = rail.getBoundingClientRect();
    const x = event.clientX - box.left;
    const held = event.clientY - box.top >= MARKS_HEIGHT && x >= handleLeft.current && x <= handleRight.current;
    return held ? placeYear(activeYear) - x : 0;
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    if (!rail || railPointer !== null || event.button !== 0) return;
    railSpans = spansOf(Array.from(rail.querySelectorAll('.year-cell'), cell => cell.getBoundingClientRect()));
    railLayout = measurePreview();
    railPointer = event.pointerId;
    touchPreview = event.pointerType === 'touch';
    grabStart = event.clientX;
    railGrab = largePreview ? grabOffset(event) : 0;
    rail.setPointerCapture(railPointer);
    yearAt(event);
  }

  function railMove(event: PointerEvent) {
    if (railPointer !== event.pointerId) return;
    yearAt(event);
  }

  function endScrub() {
    const pointer = railPointer;
    railPointer = null;
    railSpans = [];
    if (pointer !== null && rail?.hasPointerCapture(pointer)) rail.releasePointerCapture(pointer);
    const rows = railLayout?.rows;
    railLayout = undefined;
    peekYear = null;
    touchPreview = false;
    if (rows) void settleReadout(rows);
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
    yearAt(event);
    if (peekYear !== null) return pinYear(peekYear);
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
      trackOffset = 0;
      canScrollUp = false;
      canScrollDown = false;
      return;
    }
    const { scrollTop, scrollHeight, clientHeight } = trackListEl;
    trackOffset = scrollTop;
    canScrollUp = scrollTop > 2;
    canScrollDown = scrollTop + clientHeight < scrollHeight - 2;
  }

  $effect(() => {
    void activeYear;
    if (trackListEl && trackOffset) {
      trackListEl.scrollTop = 0;
      trackOffset = 0;
    }
  });

  $effect(() => {
    const el = trackListEl;
    syncTrackScroll();
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncTrackScroll);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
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
      ariaLabel={`${i18n.t(playing ? 'slide05.pause' : 'slide05.listen')} ${tag} ${quote(song)}, ${catalogLabel(song.artistName)}`}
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
    <img src={song.artwork.url} data-artwork-color={song.artwork.bgColor} alt="" draggable="false" />
    <SleeveGlass />
  </div>
{/snippet}

{#snippet songLink(song: RankedSong, className: string)}
  {@const title = catalogLabel(song.name)}
  <a
    data-action="song-link"
    class={['song-link', className]}
    class:is-long={song.name.length > 32}
    lang={catalogLang(i18n.locale, song.name, song.artistName)}
    {title}
    aria-label={`${title}, ${i18n.t('common.appleMusic')}`}
    {...appleMusicLink(song.appleMusicUrl)}
  >{title}</a>
{/snippet}

<article class="slide" data-locale={i18n.locale}>
  <header class="age-block">
    <p class="report-lead">{i18n.t('slide05.kicker')}</p>
    {#if age === null}
      <p class="basis">{ageGap}</p>
    {:else}
      <p class="reading">
        <span class="report-result numeral tabular">
          <RollingNumber value={age} from={START_AGE} />
        </span>
        <span class="unit">{ageUnit}</span>
      </p>
    {/if}
    {#if sides.birthYear !== null}
      <p class="basis tabular">{i18n.t('slide05.avgYear', { year: sides.birthYear })}</p>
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
      {@attach interruptDrag(stageCancel)}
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
              aria-label={`${tag} ${quote(song)}, ${catalogLabel(song.artistName)}`}
              aria-current={foremost}
              aria-hidden={!!yearSong}
              style:transform={faceTransform(face)}
              use:heroCover={{
                key: song.artwork.url,
                artworkUrl: song.artwork.url,
                rank: song.rank,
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
            aria-label={`${quote(song)}, ${catalogLabel(song.artistName)}, ${song.releaseYear}`}
            style:background-color={normalizeHex(song.artwork.bgColor)}
            style:transform={dragTransform()}
            use:observeReveal={'year-preview'}
            use:heroCover={{
              key: song.artwork.url,
              artworkUrl: song.artwork.url,
              rank: song.rank,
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
      <div class="track">
        <div class="track-front">
          {@render songLink(front, 'readout-name')}
          <p class="readout-meta tabular">
            {#if front.artistName}
              <span class="readout-artist" lang={frontLang}>{catalogLabel(front.artistName)}</span>
            {/if}
            {#if showsFrontYear}
              <span class="readout-year"><RollingNumber value={frontYear} /></span>
            {/if}
          </p>
        </div>
        {#if yearSong}
          <div class="year-caption" class:inline={railLayout?.inline}>
            {#if railLayout?.inline && focus.live}
              {@render previewCover(focus.live)}
            {/if}
            {@render songLink(yearSong, 'readout-name')}
            <p class="readout-meta">
              <span class="readout-artist" lang={catalogLang(i18n.locale, yearSong.name, yearSong.artistName)}>{catalogLabel(yearSong.artistName)}</span>
            </p>
          </div>
        {/if}
      </div>
    </div>
  </div>

  {#if buckets.length > 1}
    <section
      class="years"
      style={`--rail-height: ${RAIL_HEIGHT}px; --marks-height: ${MARKS_HEIGHT}px; --handle-rise: ${HANDLE_RISE}px`}
    >
      <p class="timeline-label">{i18n.t('slide05.timelineTitle')}</p>
      <div class="bay" bind:clientWidth={bayWidth} bind:clientHeight={bayHeight}>
        <div
          bind:this={rail}
          class="rail"
          role="slider"
          data-gesture="era-rail"
          tabindex="0"
          aria-label={i18n.t('slide05.timelineTitle')}
          aria-valuemin={firstYear}
          aria-valuemax={lastYear}
          aria-valuenow={activeYear}
          aria-valuetext={yearDescription}
          data-interactive
          onpointerdown={railDown}
          onpointermove={railMove}
          onpointerup={railUp}
          {@attach interruptDrag(endScrub)}
          onkeydown={railKey}
          use:coverReveal={{ items: yearCovers, cells: '.year-cell', disabled: largePreview, size: 68, reach: 2.6, lift: 12, onSelect: chooseThumbnail }}
        >
          {#each buckets as bucket (bucket.year)}
            <span
              class="year-cell"
              class:is-active={bucket.year === activeYear}
              class:is-home={bucket.year === homeYear}
              style={`left: ${placeYear(bucket.year) - markWidth / 2}px; width: ${markWidth}px; height: ${markHeight(bucket.count)}px`}
            ></span>
          {/each}
          {#each axisTicks as tickYear (tickYear)}
            <span
              class="axis-tick tabular"
              class:is-covered={placeYear(tickYear) > handleLeft.current - TICK_CLEARANCE && placeYear(tickYear) < handleRight.current + TICK_CLEARANCE}
              style:left={`${placeYear(tickYear)}px`}
              aria-hidden="true"
            >{tickYear}</span>
          {/each}
          <span
            class="handle"
            style:width={`${handleRight.current - handleLeft.current}px`}
            style:transform={`translate3d(${handleLeft.current}px, ${RAIL_HEIGHT - handleRise.current}px, 0)`}
            aria-hidden="true"
          >
            <span class="handle-year tabular"><RollingNumber value={activeYear} /></span>
          </span>
        </div>
        <svg class="coast" aria-hidden="true"><path d={coastline} /></svg>

        {#if activeBucket}
          {@const { topSong } = activeBucket}
          {@const albumTitle = topSong.albumName || topSong.name}
          <div
            bind:this={yearReadout}
            class="year-readout"
            class:is-previewing={railActive}
            style:grid-template-rows={railLayout?.rows}
            style:--rank-width={`${rankWidth}ch`}
          >
            <p class="year-album" lang={catalogLang(i18n.locale, albumTitle, topSong.artistName)}>{catalogLabel(albumTitle)}</p>
            <p class="year-artist" lang={catalogLang(i18n.locale, topSong.name, topSong.artistName)}>{catalogLabel(topSong.artistName)}</p>
            <div
              bind:this={trackListEl}
              class="year-tracks"
              role="region"
              aria-label={yearDescription}
              class:fade-top={canScrollUp}
              class:fade-bottom={canScrollDown}
              data-interactive
              onpointerdown={stop}
              onwheel={stop}
              onscroll={syncTrackScroll}
            >
              <ul>
                {#each activeBucketTracks as song (song.id)}
                  <li class="year-track">
                    <span class="year-track-rank tabular">#{String(song.rank).padStart(2, '0')}</span>
                    {@render songLink(song, 'year-track-title')}
                  </li>
                {/each}
              </ul>
            </div>
          </div>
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
    padding-top: 2px;
  }

  .age-block {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 100%;
    min-width: 0;
    text-align: center;
  }

  .age-block p,
  .explain-host {
    margin: 0;
  }

  .song-link:not([aria-disabled]):hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 0.2em;
  }

  .song-link:focus-visible {
    border-radius: 3px;
    outline: 1px solid currentColor;
    outline-offset: 3px;
  }

  .basis,
  .explain {
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.5;
    letter-spacing: 0.01em;
    color: var(--text-secondary);
  }

  .explain-host {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    width: 100%;
    max-width: 34em;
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
    animation: char-flap 220ms cubic-bezier(0.22, 1, 0.36, 1) var(--flap-delay);
  }

  @keyframes char-flap {
    30% {
      transform: rotateX(36deg) translateY(-1px);
    }
    70% {
      transform: rotateX(-10deg) translateY(0.5px);
    }
  }

  .reading {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }

  .numeral {
    display: inline-flex;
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

  :global([data-heavy]) .readout-name,
  :global([data-heavy]) .year-album {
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
  .readout.is-previewing .explain-host,
  .readout.is-previewing .track-front {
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
    .basis,
    .unit,
    .explain,
    .readout-name,
    .readout-meta,
    .readout-year,
    .timeline-label,
    .axis-tick {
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

  .track {
    position: relative;
    width: 100%;
    min-width: 0;
  }

  .track-front {
    display: flex;
    flex-direction: column;
    align-items: inherit;
    gap: 2px;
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

  .year-caption .song-link {
    pointer-events: auto;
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
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
    margin: 0;
    text-wrap: balance;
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

  .bay {
    position: relative;
    isolation: isolate;
  }

  .rail {
    height: var(--rail-height);
    cursor: ew-resize;
    touch-action: none;
    outline: none;
    -webkit-tap-highlight-color: transparent;
  }

  .year-cell {
    position: absolute;
    top: var(--marks-height);
    border-radius: 2px 2px 0 0;
    background: color-mix(in srgb, var(--text-primary) 34%, transparent);
    translate: 0 -100%;
    transition: background-color 220ms ease;
  }

  .year-cell.is-home {
    background: color-mix(in srgb, var(--text-primary) 62%, transparent);
  }

  .year-cell.is-active {
    background: var(--text-primary);
  }

  .axis-tick {
    position: absolute;
    top: var(--marks-height);
    font-size: 10px;
    line-height: var(--handle-rise);
    color: var(--text-muted);
    translate: -50% 0;
    pointer-events: none;
  }

  .axis-tick.is-covered {
    opacity: 0;
  }

  .coast {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .coast path {
    fill: var(--glass-face, var(--bg-elevated));
    stroke: color-mix(in srgb, var(--lg-tint-edge) 18%, transparent);
    transition: fill var(--glass-tone-fade);
  }

  .handle {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 2;
    display: grid;
    place-items: center;
    height: var(--handle-rise);
    color: var(--lg-ink);
    pointer-events: none;
  }

  .handle-year {
    display: inline-flex;
    padding: 2px 6px;
    border-radius: 6px;
    font-size: 14px;
    font-weight: 600;
    line-height: 20px;
  }

  .rail:focus-visible .handle-year {
    outline: 1.5px solid currentColor;
  }

  @media (forced-colors: active) {
    .coast path {
      fill: Canvas;
      stroke: CanvasText;
    }

    .year-cell {
      background: CanvasText;
    }
  }

  .year-readout {
    --text-primary: var(--lg-ink);
    --text-secondary: color-mix(in srgb, var(--lg-ink) 94%, var(--lg-base));
    --text-muted: color-mix(in srgb, var(--lg-ink) 88%, var(--lg-base));
    contain: layout style;
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto;
    padding: 14px 16px;
    overflow-anchor: none;
  }

  .year-album,
  .year-artist {
    min-height: 0;
    margin: 0;
    overflow: clip;
    overflow-wrap: anywhere;
  }

  .year-album {
    font-family: var(--font-display);
    font-size: 18px;
    line-height: 1.38;
    color: var(--text-primary);
  }

  .year-artist {
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-muted);
  }

  .year-tracks {
    margin-top: 10px;
    min-height: 0;
    max-height: 172px;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
  }

  .year-tracks ul {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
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
    align-items: start;
    gap: 10px;
    min-width: 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 18px;
  }

  .year-track > * {
    padding-block: 4px;
  }

  .year-track-rank {
    flex: none;
    min-width: var(--rank-width);
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-muted);
  }

  .year-track-title {
    min-width: 0;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  .year-readout.is-previewing .year-track-title {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .age-block:lang(zh),
  .readout:lang(zh) {
    align-items: flex-start;
    text-align: start;
  }

  .explain-host:lang(zh) {
    padding: 0;
  }

  .basis:lang(zh) {
    font-size: 14px;
    letter-spacing: normal;
  }

  .explain:lang(zh) {
    font-size: 14px;
    line-height: 1.6;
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

  .readout:lang(zh) .readout-meta,
  .readout:lang(zh) .readout-name {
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
  }

  @media (prefers-reduced-motion: reduce) {
    .face,
    .dim,
    .year-cell,
    .coast path,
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
