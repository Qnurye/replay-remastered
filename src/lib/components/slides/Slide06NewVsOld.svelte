<script lang="ts">
  import { fitReading } from '../../ui/reading-layout';
  import ReadingText from '../../ui/ReadingText.svelte';
  import { untrack } from 'svelte';
  import type { RankedSong, ReplayReport, ResolvedArtwork, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover, triggerRibbonCloneDrop } from '../../motion/ribbon-drop';
  import {
    acquireProMotionBoost,
    attachScrollController,
    type ScrollControllerHandle,
    type ScrollControllerSample,
  } from '../../motion/promotion';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensHandle from '../../ui/LiquidLensHandle.svelte';
  import { prefersReducedMotion } from '../../motion/reduced-motion';
  import { lockScroll } from '../../motion/scroll-lock';
  import { flyCover, isOnScreen, rectOf, type CoverFlight, type FlightRect } from '../../motion/cover-flight';
  import { autoHeight, reveal } from '../../motion/auto-height';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  interface Pane {
    song: RankedSong;
    tag: string;
  }

  interface Comparison {
    mode: 'boundary' | 'recency';
    left: Pane;
    right: Pane;
  }

  interface Header {
    kicker: string;
    hero: string;
    unit: string;
    sub: string[] | null;
  }

  interface SeamGesture {
    origin: number;
    travel: number;
  }

  interface FallbackPress {
    pointerId: number;
    lastX: number;
    samples: Array<{ t: number; x: number }>;
  }

  interface AxisAlbum {
    id: string;
    albumName: string;
    artistName: string;
    artwork: ResolvedArtwork;
    year: number;
    rank: number;
  }

  interface SpanBin {
    index: number;
    count: number;
    height: number;
    songs: RankedSong[];
    albums: AxisAlbum[];
    minYear: number;
    maxYear: number;
  }

  interface RankBin {
    index: number;
    start: number;
    end: number;
    songs: RankedSong[];
    albums: AxisAlbum[];
    minRank: number;
    maxRank: number;
  }

  interface ActiveAxisInspection {
    label: string;
    songCount: number;
    albums: AxisAlbum[];
  }

  let { report, onTintOverride }: Props = $props();

  const LEFT_FOCUS = 88;
  const RIGHT_FOCUS = 12;
  const TAP_SLOP = 4;
  const AXIS_SLOP = 8;
  const AXIS_BIAS = 1.2;
  const SEAM_MIN = 4;
  const SEAM_MAX = 96;
  const SNAP_MS = 520;
  const VELOCITY_WINDOW_MS = 90;
  const AFTER_DROP_DELAY = 260;
  const AFTER_DROP_DURATION = 980;
  const SPAN_BIN_COUNT = 24;
  const RANK_BIN_MAX = 24;
  const THUMB_RADIUS = 6;
  const REFLECTION_WATCH_MS = 2400;

  let windowEl = $state<HTMLElement>();
  let grip = $state<HTMLElement>();
  let afterDropEl = $state<HTMLElement>();
  let axisEl = $state<HTMLElement>();
  let seam = $state(50);
  let dragging = $state(false);
  let seamVelocity = $state(0);
  let hoveredBinIndex = $state<number | null>(null);
  let pinnedBinIndex = $state<number | null>(null);
  let axisDragging = $state(false);
  let selectedAlbum = $state<AxisAlbum | null>(null);
  let coverAlbum = $state<AxisAlbum | null>(null);
  let coverShown = $state(false);
  let albumListEl = $state<HTMLElement>();
  let retainedInspect = $state<ActiveAxisInspection | null>(null);
  let arrival: CoverFlight | null = null;
  let arrivalThumb: HTMLElement | null = null;
  const departures = new Set<{ flight: CoverFlight; restore: () => void }>();
  let mirrorEl = $state<HTMLElement>();
  let mirrorInnerEl = $state<HTMLElement>();
  let reflectionFrame = 0;
  let reflectionDeadline = 0;
  let leftSteady = 0;
  let rightSteady = 0;
  let leftSeenHidden = false;
  let rightSeenHidden = false;
  const ghosts = new Map<HTMLElement, HTMLElement>();
  const ownFlights = new Set<HTMLElement>();
  let controller: ScrollControllerHandle | null = null;
  let gesture: SeamGesture | null = null;
  let fallback: FallbackPress | null = null;
  let axisPointerId: number | null = null;
  let axisStartX = 0;
  let axisStartY = 0;
  let axisWasPinnedIndex: number | null = null;
  const handleHolds = new Map<string, () => void>();
  let releaseBoost: (() => void) | null = null;
  let boostTimer: ReturnType<typeof setTimeout> | undefined;

  const split = $derived(report.portrait.split);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const effectiveYear = (song: RankedSong) => report.portrait.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  const isCurrent = (song: RankedSong) => song.releaseYear === report.year;
  const released = $derived(tracks.filter((song) => song.releaseYear > 1900 && song.releaseYear <= report.year));
  const dated = $derived(
    tracks.filter((song) => {
      const year = effectiveYear(song);
      return year > 0 && year <= report.year;
    }),
  );
  const currentCount = $derived(split.current.length || released.filter(isCurrent).length);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const boundary = $derived.by<[RankedSong, RankedSong] | null>(() => {
    const pair = split.boundary;
    if (pair) {
      const left = trackAt(report, pair[0]);
      const right = trackAt(report, pair[1]);
      if (left && right) return [left, right];
    }
    for (let index = 1; index < released.length; index += 1) {
      if (isCurrent(released[index]) !== isCurrent(released[index - 1])) return [released[index - 1], released[index]];
    }
    return null;
  });

  const pick = (better: (song: RankedSong, best: RankedSong) => boolean) =>
    dated.reduce<RankedSong | null>((best, song) => (!best || better(song, best) ? song : best), null);

  const newest = $derived(
    trackAt(report, split.newestRank) ??
      pick((song, best) => {
        const songYear = effectiveYear(song);
        const bestYear = effectiveYear(best);
        return songYear > bestYear || (songYear === bestYear && song.rank < best.rank);
      }),
  );
  const oldest = $derived(
    trackAt(report, split.oldestRank) ??
      pick((song, best) => {
        const songYear = effectiveYear(song);
        const bestYear = effectiveYear(best);
        return songYear < bestYear || (songYear === bestYear && song.rank < best.rank);
      }),
  );
  const newestYear = $derived(newest ? effectiveYear(newest) : null);
  const oldestYear = $derived(oldest ? effectiveYear(oldest) : null);
  const span = $derived(
    split.yearSpan !== null
      ? Math.max(0, split.yearSpan)
      : newestYear !== null && oldestYear !== null
        ? Math.max(0, newestYear - oldestYear)
        : 0,
  );

  const comparison = $derived.by<Comparison | null>(() => {
    if (currentCount > 0 && boundary) {
      const [before, after] = boundary;
      return {
        mode: 'boundary',
        left: { song: before, tag: i18n.t('slide06.trackRank', { rank: before.rank }) },
        right: { song: after, tag: i18n.t('slide06.trackRank', { rank: after.rank }) },
      };
    }
    if (currentCount === 0 && newest && oldest && newest.id !== oldest.id) {
      return {
        mode: 'recency',
        left: { song: oldest, tag: i18n.t('slide06.oldest', { rank: oldest.rank }) },
        right: { song: newest, tag: i18n.t('slide06.newest', { rank: newest.rank }) },
      };
    }
    return null;
  });

  const header = $derived.by<Header>(() => {
    if (comparison?.mode === 'boundary' || currentCount > 0) {
      return {
        kicker: i18n.t('slide06.kickerCurrent', { year: report.year }),
        hero: String(released.length ? Math.round((currentCount / released.length) * 100) : 0),
        unit: i18n.t('slide06.unitPercent'),
        sub: [
          i18n.t('slide06.newCount', { count: currentCount }),
          ...(comparison?.mode === 'boundary' ? [i18n.t('slide06.boundaryAt', { rank: comparison.right.song.rank })] : []),
          ...(oldestYear !== null && newestYear !== null && span > 1
            ? [i18n.t('slide06.spanRange', { from: oldestYear, to: newestYear })]
            : []),
        ],
      };
    }
    return {
      kicker: i18n.t('slide06.kickerSpan'),
      hero: String(span),
      unit: i18n.t('slide06.unitYears'),
      sub: oldestYear !== null && newestYear !== null ? [i18n.t('slide06.spanRange', { from: oldestYear, to: newestYear })] : null,
    };
  });

  const boundaryDividerPercent = $derived.by(() => {
    if (comparison?.mode !== 'boundary' || !tracks.length) return null;
    const rightIndex = tracks.findIndex((song) => song.rank === comparison.right.song.rank);
    if (rightIndex <= 0) return null;
    return (rightIndex / tracks.length) * 100;
  });

  function albumsFor(songs: RankedSong[]): AxisAlbum[] {
    const unique = new Map<string, AxisAlbum>();
    for (const song of songs) {
      const albumName = song.albumName.trim() || song.name;
      const key = song.albumId
        ? `id:${song.albumId}`
        : `${albumName.toLowerCase()}::${song.artistName.trim().toLowerCase()}`;
      const existing = unique.get(key);
      if (!existing || song.rank < existing.rank) {
        unique.set(key, {
          id: key,
          albumName,
          artistName: song.artistName,
          artwork: song.artwork,
          year: effectiveYear(song),
          rank: song.rank,
        });
      }
    }
    return Array.from(unique.values()).sort((a, b) => a.rank - b.rank);
  }

  const spanBins = $derived.by<SpanBin[]>(() => {
    if (oldestYear === null || newestYear === null || span <= 0 || !dated.length) return [];
    const buckets: RankedSong[][] = Array.from({ length: SPAN_BIN_COUNT }, () => []);
    for (const song of dated) {
      const ratio = (effectiveYear(song) - oldestYear) / span;
      const index = Math.min(SPAN_BIN_COUNT - 1, Math.max(0, Math.floor(ratio * SPAN_BIN_COUNT)));
      buckets[index].push(song);
    }
    const max = Math.max(1, ...buckets.map((songs) => songs.length));
    return buckets.map((songs, index) => {
      const years = songs.map((song) => effectiveYear(song));
      const minYear = years.length ? Math.min(...years) : Math.round(oldestYear + (index / SPAN_BIN_COUNT) * span);
      const maxYear = years.length
        ? Math.max(...years)
        : Math.round(oldestYear + ((index + 1) / SPAN_BIN_COUNT) * span);
      return {
        index,
        count: songs.length,
        height: songs.length ? Math.max(26, Math.round(Math.sqrt(songs.length / max) * 100)) : 0,
        songs,
        albums: albumsFor(songs),
        minYear,
        maxYear,
      };
    });
  });

  const rankBins = $derived.by<RankBin[]>(() => {
    if (currentCount <= 0 || !tracks.length) return [];
    const count = Math.min(tracks.length, RANK_BIN_MAX);
    const bins: RankBin[] = [];
    for (let index = 0; index < count; index += 1) {
      const start = Math.floor((index * tracks.length) / count);
      const end = Math.floor(((index + 1) * tracks.length) / count);
      const songs = tracks.slice(start, end);
      if (!songs.length) continue;
      bins.push({
        index: bins.length,
        start,
        end,
        songs,
        albums: albumsFor(songs),
        minRank: songs[0].rank,
        maxRank: songs[songs.length - 1].rank,
      });
    }
    return bins;
  });

  const selectedAlbumId = $derived(selectedAlbum?.id ?? null);
  const activeBinIndex = $derived(hoveredBinIndex ?? pinnedBinIndex);

  const activeInspect = $derived.by<ActiveAxisInspection | null>(() => {
    if (activeBinIndex === null) return null;
    if (currentCount > 0) {
      const bin = rankBins[activeBinIndex];
      if (!bin || !bin.albums.length) return null;
      const label = bin.minRank === bin.maxRank ? `#${bin.minRank}` : `#${bin.minRank}–#${bin.maxRank}`;
      return { label, songCount: bin.songs.length, albums: bin.albums };
    }
    if (spanBins.length) {
      const bin = spanBins[activeBinIndex];
      if (!bin || !bin.albums.length) return null;
      const label =
        bin.minYear === bin.maxYear
          ? i18n.t('slide05.yearLabel', { year: bin.minYear })
          : `${bin.minYear}–${bin.maxYear}`;
      return { label, songCount: bin.count, albums: bin.albums };
    }
    if (oldestYear !== null && dated.length) {
      const albums = albumsFor(dated);
      if (!albums.length) return null;
      return {
        label: i18n.t('slide05.yearLabel', { year: oldestYear }),
        songCount: dated.length,
        albums,
      };
    }
    return null;
  });

  const shownInspect = $derived(activeInspect ?? retainedInspect);

  const spanMidYear = $derived(
    oldestYear !== null && newestYear !== null && span >= 10 ? Math.round((oldestYear + newestYear) / 2) : null,
  );

  const beforeSong = $derived(comparison?.left.song ?? tracks[0]);
  const afterSong = $derived(comparison?.right.song ?? tracks[0]);
  const beforeColor = $derived(normalizeHex(beforeSong?.artwork.bgColor ?? '#3a3631'));
  const afterColor = $derived(normalizeHex(afterSong?.artwork.bgColor ?? '#3a3631'));
  const focusedSide = $derived<'before' | 'after'>(seam >= 50 ? 'before' : 'after');
  const focusedSong = $derived(focusedSide === 'before' ? beforeSong : afterSong);
  const focusedColor = $derived(focusedSide === 'before' ? beforeColor : afterColor);
  const leftActive = $derived(focusedSide === 'before');

  $effect(() => {
    if (!report) return;
    hoveredBinIndex = null;
    pinnedBinIndex = null;
    axisDragging = false;
    axisPointerId = null;
    untrack(clearSelection);
  });

  $effect(() => {
    const song = focusedSong;
    if (!song) return;
    untrack(() => {
      if (selectedAlbum) deselect();
      else onTintOverride?.(buildSlidePalette(song.artwork));
    });
  });

  $effect(() => {
    if (activeInspect) retainedInspect = activeInspect;
  });

  $effect(() => () => untrack(clearSelection));

  $effect(() => () => untrack(() => onTintOverride?.(null)));

  $effect(() => () => dropBoost());

  $effect(() => {
    const surface = grip;
    if (!surface) return;
    const handle = attachScrollController(surface, {
      mode: 'trackpad',
      axis: 'x',
      onSample: trackSample,
      onTap: tapAt,
    });
    controller = handle;
    return () => {
      handle.destroy();
      if (controller === handle) controller = null;
      gesture = null;
      fallback = null;
    };
  });

  $effect(() => {
    const surface = grip;
    if (!surface) return;
    const grab = (event: TouchEvent) => {
      event.stopPropagation();
      holdHandle('touch');
    };
    const pin = (event: TouchEvent) => {
      if (!handleHolds.size) return;
      event.stopPropagation();
      if (event.cancelable) event.preventDefault();
    };
    const lift = (event: TouchEvent) => {
      if (!event.targetTouches.length) releaseHandle('touch');
    };
    const drop = (event: PointerEvent) => releaseHandle(pointerHold(event.pointerId));
    surface.addEventListener('touchstart', grab, { passive: true });
    surface.addEventListener('touchmove', pin, { passive: false });
    surface.addEventListener('touchend', lift);
    surface.addEventListener('touchcancel', lift);
    surface.addEventListener('lostpointercapture', drop);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    window.addEventListener('blur', releaseAllHandles);
    return () => {
      surface.removeEventListener('touchstart', grab);
      surface.removeEventListener('touchmove', pin);
      surface.removeEventListener('touchend', lift);
      surface.removeEventListener('touchcancel', lift);
      surface.removeEventListener('lostpointercapture', drop);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop);
      window.removeEventListener('blur', releaseAllHandles);
      releaseAllHandles();
    };
  });

  $effect(() => {
    const axis = axisEl;
    if (!axis) return;
    const pin = (event: TouchEvent) => {
      if (!axisDragging) return;
      event.stopPropagation();
      if (event.cancelable) event.preventDefault();
    };
    axis.addEventListener('touchmove', pin, { passive: false });
    return () => axis.removeEventListener('touchmove', pin);
  });

  $effect(() => {
    if (!windowEl || !mirrorEl) return;
    untrack(() => {
      leftSteady = rightSteady = 0;
      leftSeenHidden = rightSeenHidden = false;
      watchReflections();
    });
  });

  $effect(() => () => {
    cancelAnimationFrame(reflectionFrame);
    reflectionFrame = 0;
    for (const ghost of ghosts.values()) ghost.remove();
    ghosts.clear();
    ownFlights.clear();
  });

  $effect(() => {
    const target = afterDropEl;
    const song = comparison?.right.song;
    if (!target || !song) return;
    untrack(() => watchReflections());
    const total = untrack(() => ribbonTotal || tracks.length);
    const clipPath = untrack(() => `inset(0 0 0 ${seam.toFixed(2)}%)`);
    let cancelDrop: (() => void) | null = null;
    let reveal: ReturnType<typeof setTimeout> | undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        cancelDrop = triggerRibbonCloneDrop(target, {
          artworkUrl: song.artwork.url,
          rank: song.rank,
          total,
          hex: song.artwork.bgColor,
          delay: AFTER_DROP_DELAY,
          clipPath,
        });
        reveal = setTimeout(() => (target.style.visibility = ''), AFTER_DROP_DELAY + AFTER_DROP_DURATION);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(reveal);
      cancelDrop?.();
      target.style.visibility = '';
    };
  });

  const paneLabel = (pane: Pane) => `${pane.tag}, ${effectiveYear(pane.song)}, ${pane.song.name}`;

  const pointerHold = (pointerId: number) => `pointer:${pointerId}`;

  function holdHandle(key: string) {
    if (!handleHolds.has(key)) handleHolds.set(key, lockScroll());
  }

  function releaseHandle(key: string) {
    handleHolds.get(key)?.();
    handleHolds.delete(key);
  }

  function releaseAllHandles() {
    for (const release of handleHolds.values()) release();
    handleHolds.clear();
  }

  function clampSeam(value: number) {
    return Math.min(SEAM_MAX, Math.max(SEAM_MIN, value));
  }

  function boostFor(ms: number | null) {
    releaseBoost ??= acquireProMotionBoost();
    clearTimeout(boostTimer);
    if (ms !== null) boostTimer = setTimeout(dropBoost, ms);
  }

  function dropBoost() {
    clearTimeout(boostTimer);
    releaseBoost?.();
    releaseBoost = null;
  }

  function focusSeam(value: number) {
    if (selectedAlbum) deselect();
    seam = clampSeam(value);
    boostFor(SNAP_MS);
  }

  function tapAt(clientX: number) {
    if (!windowEl) return;
    if (selectedAlbum) {
      deselect();
      return;
    }
    const bounds = windowEl.getBoundingClientRect();
    const tapped = ((clientX - bounds.left) / bounds.width) * 100;
    focusSeam(tapped < seam ? LEFT_FOCUS : RIGHT_FOCUS);
  }

  function beginGesture() {
    gesture ??= { origin: seam, travel: 0 };
  }

  function advanceGesture(dx: number, vx: number) {
    if (!gesture || !windowEl) return;
    gesture.travel += dx;
    if (!dragging && Math.abs(gesture.travel) < TAP_SLOP) return;
    if (!dragging) {
      dragging = true;
      if (selectedAlbum) deselect();
      boostFor(null);
    }
    seamVelocity = vx;
    seam = clampSeam(gesture.origin + (gesture.travel / windowEl.clientWidth) * 100);
  }

  function endGesture() {
    const dragged = dragging;
    gesture = null;
    dragging = false;
    seamVelocity = 0;
    if (dragged) dropBoost();
    return dragged;
  }

  function trackSample(sample: ScrollControllerSample) {
    if (!sample.pressed) {
      endGesture();
      return;
    }
    beginGesture();
    advanceGesture(sample.dx, sample.vx);
  }

  function controllerOwnsGesture() {
    return controller?.getSample().pressed === true;
  }

  function pointerVelocity(samples: FallbackPress['samples']) {
    const latest = samples[samples.length - 1];
    const first = samples.find((sample) => latest.t - sample.t <= VELOCITY_WINDOW_MS) ?? latest;
    const elapsed = latest.t - first.t;
    return elapsed > 0 ? (latest.x - first.x) / elapsed : 0;
  }

  function abandonFallback(pointerId: number) {
    fallback = null;
    if (grip?.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    holdHandle(pointerHold(event.pointerId));
    if (controllerOwnsGesture()) return;
    grip?.setPointerCapture(event.pointerId);
    fallback = { pointerId: event.pointerId, lastX: event.clientX, samples: [{ t: event.timeStamp, x: event.clientX }] };
    beginGesture();
  }

  function move(event: PointerEvent) {
    if (!fallback || event.pointerId !== fallback.pointerId) return;
    if (controllerOwnsGesture()) {
      abandonFallback(event.pointerId);
      return;
    }
    fallback.samples.push({ t: event.timeStamp, x: event.clientX });
    if (fallback.samples.length > 12) fallback.samples.shift();
    const dx = event.clientX - fallback.lastX;
    fallback.lastX = event.clientX;
    advanceGesture(dx, pointerVelocity(fallback.samples));
  }

  function up(event: PointerEvent) {
    if (!fallback || event.pointerId !== fallback.pointerId) return;
    abandonFallback(event.pointerId);
    if (controllerOwnsGesture()) return;
    if (!endGesture()) tapAt(event.clientX);
  }

  function cancel(event: PointerEvent) {
    if (!fallback || event.pointerId !== fallback.pointerId) return;
    abandonFallback(event.pointerId);
    if (!controllerOwnsGesture()) endGesture();
  }

  function key(event: KeyboardEvent) {
    if (event.key === 'Home') focusSeam(LEFT_FOCUS);
    if (event.key === 'End') focusSeam(RIGHT_FOCUS);
    const step = event.key === 'ArrowRight' ? 8 : event.key === 'ArrowLeft' ? -8 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    focusSeam(seam + step);
  }

  function nearestPopulatedBin(targetIndex: number): number | null {
    if (!spanBins.length) return null;
    const clamped = Math.min(spanBins.length - 1, Math.max(0, targetIndex));
    if (spanBins[clamped]?.count > 0) return clamped;
    for (let offset = 1; offset < spanBins.length; offset += 1) {
      const left = clamped - offset;
      const right = clamped + offset;
      if (left >= 0 && spanBins[left].count > 0) return left;
      if (right < spanBins.length && spanBins[right].count > 0) return right;
    }
    return null;
  }

  function axisBinFromClientX(clientX: number): number | null {
    if (!axisEl) return null;
    const rect = axisEl.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.min(0.999999, Math.max(0, (clientX - rect.left) / rect.width));
    if (currentCount > 0) {
      if (!rankBins.length || !tracks.length) return null;
      const trackIndex = Math.min(tracks.length - 1, Math.floor(ratio * tracks.length));
      const matched = rankBins.find((bin) => trackIndex >= bin.start && trackIndex < bin.end);
      return matched ? matched.index : rankBins.length - 1;
    }
    if (spanBins.length) {
      return nearestPopulatedBin(Math.floor(ratio * spanBins.length));
    }
    return dated.length ? 0 : null;
  }

  function populatedAxisIndices(): number[] {
    if (currentCount > 0) return rankBins.map((bin) => bin.index);
    if (spanBins.length) return spanBins.filter((bin) => bin.count > 0).map((bin) => bin.index);
    return dated.length ? [0] : [];
  }

  function stepAxisBin(direction: -1 | 1): number | null {
    const indices = populatedAxisIndices();
    if (!indices.length) return null;
    if (activeBinIndex === null) return direction > 0 ? indices[0] : indices[indices.length - 1];
    const currentPos = indices.indexOf(activeBinIndex);
    if (currentPos === -1) {
      return direction > 0
        ? (indices.find((index) => index > activeBinIndex) ?? indices[indices.length - 1])
        : ([...indices].reverse().find((index) => index < activeBinIndex) ?? indices[0]);
    }
    const nextPos = Math.min(indices.length - 1, Math.max(0, currentPos + direction));
    return indices[nextPos];
  }

  function axisDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (axisBinFromClientX(event.clientX) === null) return;
    axisPointerId = event.pointerId;
    axisStartX = event.clientX;
    axisStartY = event.clientY;
    axisWasPinnedIndex = pinnedBinIndex;
  }

  function axisTravel(event: PointerEvent) {
    return { dx: Math.abs(event.clientX - axisStartX), dy: Math.abs(event.clientY - axisStartY) };
  }

  function classifyAxisGesture(event: PointerEvent) {
    const { dx, dy } = axisTravel(event);
    if (Math.hypot(dx, dy) < AXIS_SLOP) return;
    if (dy >= dx) {
      axisPointerId = null;
      return;
    }
    if (dx <= dy * AXIS_BIAS) return;
    axisDragging = true;
    axisEl?.setPointerCapture(event.pointerId);
  }

  function scrubAxis(clientX: number) {
    const index = axisBinFromClientX(clientX);
    if (index !== null) hoveredBinIndex = index;
  }

  function axisMove(event: PointerEvent) {
    const tracking = event.pointerId === axisPointerId;
    if (tracking && !axisDragging) classifyAxisGesture(event);
    if (tracking && axisDragging) {
      event.stopPropagation();
      scrubAxis(event.clientX);
      return;
    }
    if (!axisDragging && event.pointerType === 'mouse') scrubAxis(event.clientX);
  }

  function releaseAxisPointer(pointerId: number) {
    if (axisEl?.hasPointerCapture(pointerId)) axisEl.releasePointerCapture(pointerId);
    axisPointerId = null;
    axisDragging = false;
  }

  function axisUp(event: PointerEvent) {
    if (event.pointerId !== axisPointerId) return;
    const scrubbed = axisDragging;
    const { dx, dy } = axisTravel(event);
    const index = axisBinFromClientX(event.clientX) ?? hoveredBinIndex;
    releaseAxisPointer(event.pointerId);
    if (index === null) return;
    if (scrubbed) {
      pinnedBinIndex = index;
      hoveredBinIndex = null;
      return;
    }
    if (Math.hypot(dx, dy) >= AXIS_SLOP) return;
    pinnedBinIndex = axisWasPinnedIndex === index ? null : index;
    hoveredBinIndex = null;
  }

  function axisCancel(event: PointerEvent) {
    if (event.pointerId !== axisPointerId) return;
    releaseAxisPointer(event.pointerId);
    hoveredBinIndex = null;
  }

  function ledgerLeave(event: PointerEvent) {
    if (axisDragging || event.pointerType !== 'mouse') return;
    hoveredBinIndex = null;
  }

  function axisKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (activeBinIndex === null) return;
      event.preventDefault();
      event.stopPropagation();
      pinnedBinIndex = null;
      hoveredBinIndex = null;
      return;
    }
    const indices = populatedAxisIndices();
    if (!indices.length) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = stepAxisBin(1);
    else if (event.key === 'ArrowLeft') next = stepAxisBin(-1);
    else if (event.key === 'Home') next = indices[0];
    else if (event.key === 'End') next = indices[indices.length - 1];
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    pinnedBinIndex = next;
    hoveredBinIndex = null;
  }

  function thumbFor(id: string) {
    for (const item of albumListEl?.querySelectorAll<HTMLElement>('[data-album-id]') ?? []) {
      if (item.dataset.albumId === id) return item.querySelector<HTMLElement>('.axis-album-art');
    }
    return null;
  }

  function windowRect(): FlightRect | null {
    return windowEl ? rectOf(windowEl) : null;
  }

  function windowRadius() {
    return windowEl ? parseFloat(getComputedStyle(windowEl).borderTopLeftRadius) || 0 : 0;
  }

  function coverDepartureRect() {
    if (arrival) return arrival.rect();
    return coverShown ? windowRect() : null;
  }

  function settleArrival() {
    arrival?.cancel();
    arrival = null;
    if (arrivalThumb) arrivalThumb.style.visibility = '';
    arrivalThumb = null;
  }

  function sendHome(album: AxisAlbum, from: FlightRect | null) {
    if (!from || from.width < 1 || from.height < 1) return;
    const thumb = thumbFor(album.id);
    const home = thumb && isOnScreen(rectOf(thumb)) ? thumb : null;
    const fade: FlightRect = {
      x: from.x + from.width * 0.3,
      y: from.y + from.height * 0.3,
      width: from.width * 0.4,
      height: from.height * 0.4,
    };
    if (home) home.style.visibility = 'hidden';
    const restore = () => {
      if (home) home.style.visibility = '';
    };
    const flight = trackFlight(flyCover({
      src: album.artwork.url,
      from,
      to: () => (home?.isConnected ? rectOf(home) : fade),
      fromRadius: windowRadius(),
      toRadius: home ? THUMB_RADIUS : windowRadius(),
      vanish: !home,
      onLand: () => {
        restore();
        departures.delete(entry);
      },
    }));
    const entry = { flight, restore };
    departures.add(entry);
  }

  function clearSelection() {
    settleArrival();
    for (const entry of departures) {
      entry.flight.cancel();
      entry.restore();
    }
    departures.clear();
    selectedAlbum = null;
    coverAlbum = null;
    coverShown = false;
  }

  function deselect() {
    const leaving = coverAlbum;
    const from = coverDepartureRect();
    settleArrival();
    selectedAlbum = null;
    coverAlbum = null;
    coverShown = false;
    if (focusedSong) onTintOverride?.(buildSlidePalette(focusedSong.artwork));
    if (leaving && !prefersReducedMotion()) sendHome(leaving, from);
  }

  function selectAlbum(album: AxisAlbum, event: MouseEvent) {
    if (selectedAlbum?.id === album.id) {
      deselect();
      return;
    }
    const reduced = prefersReducedMotion();
    const leaving = coverAlbum;
    const from = coverDepartureRect();
    settleArrival();
    selectedAlbum = album;
    onTintOverride?.(buildSlidePalette(album.artwork));
    if (!comparison) return;
    if (leaving && !reduced) sendHome(leaving, from);
    coverAlbum = album;
    coverShown = false;
    const thumb = event.currentTarget instanceof HTMLElement ? event.currentTarget.querySelector<HTMLElement>('.axis-album-art') : null;
    if (reduced || !thumb) {
      coverShown = true;
      return;
    }
    const start = rectOf(thumb);
    thumb.style.visibility = 'hidden';
    arrivalThumb = thumb;
    arrival = trackFlight(flyCover({
      src: album.artwork.url,
      from: start,
      to: windowRect,
      fromRadius: THUMB_RADIUS,
      toRadius: windowRadius(),
      onLand: () => {
        arrival = null;
        coverShown = true;
        if (arrivalThumb) arrivalThumb.style.visibility = '';
        arrivalThumb = null;
      },
    }));
  }

  function watchReflections(ms = REFLECTION_WATCH_MS) {
    reflectionDeadline = Math.max(reflectionDeadline, performance.now() + ms);
    if (!reflectionFrame) reflectionFrame = requestAnimationFrame(traceReflections);
  }

  function trackFlight(flight: CoverFlight) {
    ownFlights.add(flight.element);
    watchReflections();
    return flight;
  }

  function isHidden(element: HTMLElement | undefined) {
    return !element || getComputedStyle(element).visibility === 'hidden';
  }

  function flyingCovers() {
    const urls = comparison ? [comparison.left.song.artwork.url, comparison.right.song.artwork.url] : [];
    const ribbon = Array.from(document.querySelectorAll<HTMLElement>('[data-ribbon-flight]')).filter((element) =>
      urls.includes(element.querySelector('img')?.getAttribute('src') ?? ''),
    );
    for (const element of ownFlights) if (!element.isConnected) ownFlights.delete(element);
    return [...ribbon, ...ownFlights];
  }

  function ghostFor(source: HTMLElement, host: HTMLElement) {
    const existing = ghosts.get(source);
    if (existing) return existing;
    const ghost = document.createElement('div');
    const image = document.createElement('img');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.className = 'mirror-ghost';
    Object.assign(ghost.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      overflow: 'hidden',
      pointerEvents: 'none',
      willChange: 'transform, width, height, opacity',
    });
    Object.assign(image.style, {
      display: 'block',
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      transform: 'scaleY(-1)',
    });
    image.alt = '';
    image.src = source.querySelector('img')?.getAttribute('src') ?? '';
    ghost.append(image);
    host.append(ghost);
    ghosts.set(source, ghost);
    return ghost;
  }

  function reflect(source: HTMLElement, host: HTMLElement, mirror: DOMRect, baseline: number) {
    const ghost = ghostFor(source, host);
    const rect = source.getBoundingClientRect();
    const style = getComputedStyle(source);
    ghost.style.transform = `translate3d(${rect.left - mirror.left}px, ${baseline - rect.bottom}px, 0)`;
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.opacity = style.opacity;
    ghost.style.borderRadius = style.borderRadius;
    ghost.style.background = style.backgroundColor;
    ghost.style.clipPath = source.style.clipPath;
  }

  function traceReflections(now: number) {
    reflectionFrame = 0;
    const host = mirrorEl;
    const inner = mirrorInnerEl;
    const surface = windowEl;
    const sources = host && inner && surface ? flyingCovers() : [];
    if (host && inner && surface) {
      const mirror = host.getBoundingClientRect();
      const baseline = surface.getBoundingClientRect().bottom;
      for (const source of sources) reflect(source, host, mirror, baseline);
      const leftHidden = isHidden(surface);
      const rightHidden = isHidden(afterDropEl);
      leftSeenHidden ||= leftHidden;
      rightSeenHidden ||= rightHidden;
      leftSteady = leftHidden ? 0 : leftSteady + 1;
      rightSteady = rightHidden ? 0 : rightSteady + 1;
      const settle = prefersReducedMotion() ? 1 : 2;
      inner.style.visibility = leftSteady >= (leftSeenHidden ? 1 : settle) ? '' : 'hidden';
      const reveal = inner.querySelector<HTMLElement>(':scope > .reveal');
      if (reveal) reveal.style.visibility = rightSteady >= (rightSeenHidden ? 1 : settle) ? '' : 'hidden';
    }
    for (const [source, ghost] of ghosts) {
      if (sources.includes(source)) continue;
      ghost.remove();
      ghosts.delete(source);
    }
    if (now < reflectionDeadline || sources.length) reflectionFrame = requestAnimationFrame(traceReflections);
  }

  const stop = (event: Event) => event.stopPropagation();
</script>

{#snippet panes(left: RankedSong, right: RankedSong)}
  <img class="side" src={left.artwork.url} alt="" decoding="async" draggable="false" />
  <span class="reveal">
    <img class="side" src={right.artwork.url} alt="" decoding="async" draggable="false" />
  </span>
  {@render cover()}
{/snippet}

{#snippet cover()}
  {#if coverAlbum && coverShown}
    <img class="side cover-art" src={coverAlbum.artwork.url} alt="" decoding="async" draggable="false" />
  {/if}
{/snippet}

<article
  class="slide"
  data-locale={i18n.locale}
  class:is-after={focusedSide === 'after'}
  style={`--glow-a: ${beforeColor}; --glow-b: ${afterColor}; --active-glow: ${focusedColor}`}
>
  <span class="halo" aria-hidden="true"></span>

  <header class="head">
    <p class="kicker" {@attach node => fitReading(node, i18n.locale, '', 'caption')}><ReadingText text={header.kicker} /></p>
    <p class="hero tabular">
      <span class="hero-number">{header.hero}</span>
      <span class="hero-unit">{header.unit}</span>
    </p>
    {#if header.sub}
      <p class="sub tabular">
        {#each header.sub as part, index (index)}
          <span>{part}</span>
        {/each}
      </p>
    {/if}
  </header>

  {#if comparison}
    {@const { left, right } = comparison}
    <div class="frame">
      <span class="ambient ambient-before" class:is-on={focusedSide === 'before'} aria-hidden="true"></span>
      <span class="ambient ambient-after" class:is-on={focusedSide === 'after'} aria-hidden="true"></span>
      <div
        bind:this={windowEl}
        class="window"
        class:is-dragging={dragging}
        class:is-covered={selectedAlbum !== null}
        role="slider"
        data-gesture="compare-slider"
        tabindex="0"
        aria-label={header.kicker}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(seam)}
        aria-valuetext={leftActive ? paneLabel(left) : paneLabel(right)}
        data-interactive
        onclick={(event) => {
          if (event.target instanceof Element && event.target.hasAttribute('data-page-swipe')) tapAt(event.clientX);
        }}
        onkeydown={key}
        style={`--seam: ${seam.toFixed(2)}%`}
        use:heroCover={{
          key: left.song.artwork.url,
          artworkUrl: left.song.artwork.url,
          rank: left.song.rank,
          total: ribbonTotal || tracks.length,
          hex: left.song.artwork.bgColor,
          onLanding: () => watchReflections(),
        }}
      >
        <img class="side" src={left.song.artwork.url} alt="" decoding="async" draggable="false" />
        <span bind:this={afterDropEl} class="reveal-anchor">
          <span class="reveal">
            <img class="side" src={right.song.artwork.url} alt="" decoding="async" draggable="false" />
          </span>
        </span>
        {@render cover()}
        <span class="sheen" aria-hidden="true" data-page-swipe></span>
        <span
          bind:this={grip}
          class="compare-grip"
          role="presentation"
          onpointerdown={down}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={cancel}
        ></span>
        <span class="seam-rail" aria-hidden="true">
          <span class="seam">
            <LiquidLensHandle
              leftColor={beforeColor}
              rightColor={afterColor}
              {dragging}
              velocity={seamVelocity}
              seamPercent={seam}
            />
          </span>
        </span>
      </div>
      <div
        bind:this={mirrorEl}
        class="mirror"
        class:is-dragging={dragging}
        style={`--seam: ${seam.toFixed(2)}%`}
        aria-hidden="true"
      >
        <div bind:this={mirrorInnerEl} class="mirror-inner" style="visibility: hidden">
          {@render panes(left.song, right.song)}
        </div>
      </div>
    </div>

    <div class="cards" role="group" aria-label={header.kicker} data-interactive onpointerdown={stop}>
      <button
        data-action="compare-left"
        type="button"
        class="card"
        class:is-active={leftActive}
        aria-pressed={leftActive}
        aria-label={paneLabel(left)}
        data-interactive
        onclick={() => focusSeam(LEFT_FOCUS)}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 22, blur: 8 }}
      >
        <span class="card-tag tabular">{left.tag}</span>
        <span class="card-year tabular">{effectiveYear(left.song)}</span>
        <span class="card-title" lang={catalogLang(i18n.locale, left.song.name, left.song.artistName)}>{left.song.name}</span>
      </button>
      <button
        data-action="compare-right"
        type="button"
        class="card"
        class:is-active={!leftActive}
        aria-pressed={!leftActive}
        aria-label={paneLabel(right)}
        data-interactive
        onclick={() => focusSeam(RIGHT_FOCUS)}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 22, blur: 8 }}
      >
        <span class="card-tag tabular">{right.tag}</span>
        <span class="card-year tabular">{effectiveYear(right.song)}</span>
        <span class="card-title" lang={catalogLang(i18n.locale, right.song.name, right.song.artistName)}>{right.song.name}</span>
      </button>
    </div>
  {:else if tracks[0]}
    <div class="frame">
      <div
        class="window is-static"
        use:heroCover={{
          key: tracks[0].artwork.url,
          artworkUrl: tracks[0].artwork.url,
          rank: tracks[0].rank,
          total: ribbonTotal || tracks.length,
          hex: tracks[0].artwork.bgColor,
        }}
      >
        <img class="side" src={tracks[0].artwork.url} alt={tracks[0].name} decoding="async" />
        <span class="sheen" aria-hidden="true"></span>
      </div>
    </div>
  {/if}

  <section
    class="ledger-card"
    aria-label={i18n.t('slide06.axisTitle')}
    onpointerleave={ledgerLeave}
  >
    <div class="ledger-head">
      <span class="ledger-title">{i18n.t('slide06.axisTitle')}</span>
      {#if activeInspect}
        <span class="ledger-active tabular">{activeInspect.label}</span>
      {:else}
        <span class="ledger-legend">
          {#if currentCount > 0}
            <span class="legend-item">
              <span class="legend-bar is-tall" aria-hidden="true"></span>
              <span>{i18n.t('slide06.axisCurrent', { year: report.year })}</span>
            </span>
            <span class="legend-item">
              <span class="legend-bar" aria-hidden="true"></span>
              <span>{i18n.t('slide06.axisEarlier')}</span>
            </span>
          {:else if oldestYear !== null && newestYear !== null}
            <span class="legend-item tabular">{i18n.t('slide06.spanRange', { from: oldestYear, to: newestYear })}</span>
          {/if}
        </span>
      {/if}
    </div>

    {#if currentCount > 0}
      <div
        bind:this={axisEl}
        class="rank-strip"
        class:has-active={activeBinIndex !== null}
        class:is-dragging={axisDragging}
        role="slider"
        data-gesture="compare-axis"
        tabindex="0"
        aria-label={i18n.t('slide06.axisTitle')}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, rankBins.length - 1)}
        aria-valuenow={activeBinIndex ?? 0}
        aria-valuetext={activeInspect?.label ?? ''}
        data-interactive
        onpointerdown={axisDown}
        onpointermove={axisMove}
        onpointerup={axisUp}
        onpointercancel={axisCancel}
        onlostpointercapture={axisCancel}
        onkeydown={axisKey}
      >
        {#each rankBins as bin (bin.index)}
          <span
            class="rank-bin"
            class:is-active={activeBinIndex === bin.index}
            style={`flex: ${bin.songs.length} 1 0`}
          >
            {#each bin.songs as song (song.id)}
              <span class="rank-tick" class:is-current={isCurrent(song)}></span>
            {/each}
          </span>
        {/each}
        {#if boundaryDividerPercent !== null}
          <span class="boundary-divider" style={`left: ${boundaryDividerPercent.toFixed(2)}%`}>
            <span class="boundary-dot"></span>
          </span>
        {/if}
      </div>
      <div class="ledger-scale">
        <span>{i18n.t('slide01.mostPlayed')}</span>
        {#if comparison?.mode === 'boundary'}
          <span class="ledger-mid tabular">{i18n.t('slide06.boundaryAt', { rank: comparison.right.song.rank })}</span>
        {/if}
        <span>{i18n.t('slide01.leastPlayed')}</span>
      </div>
    {:else}
      <div
        bind:this={axisEl}
        class="span-timeline"
        class:has-active={activeBinIndex !== null}
        class:is-dragging={axisDragging}
        role="slider"
        data-gesture="compare-axis"
        tabindex="0"
        aria-label={i18n.t('slide06.axisTitle')}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, spanBins.length - 1)}
        aria-valuenow={activeBinIndex ?? 0}
        aria-valuetext={activeInspect?.label ?? ''}
        data-interactive
        onpointerdown={axisDown}
        onpointermove={axisMove}
        onpointerup={axisUp}
        onpointercancel={axisCancel}
        onlostpointercapture={axisCancel}
        onkeydown={axisKey}
      >
        <span class="span-rail"></span>
        {#if spanBins.length}
          <div class="span-bars">
            {#each spanBins as bin (bin.index)}
              <span
                class="span-bin"
                class:is-populated={bin.count > 0}
                class:is-active={activeBinIndex === bin.index}
              >
                {#if bin.count > 0}
                  <span class="span-bar" style={`height: ${bin.height}%`}></span>
                {/if}
              </span>
            {/each}
          </div>
          <span
            class="span-pin is-oldest"
            class:is-focused={comparison?.mode === 'recency' && leftActive}
          ></span>
          <span
            class="span-pin is-newest"
            class:is-focused={comparison?.mode === 'recency' && !leftActive}
          ></span>
        {:else}
          <span class="span-pin is-single is-focused"></span>
        {/if}
      </div>
      {#if oldestYear !== null && newestYear !== null}
        <div class="ledger-scale tabular">
          <span>{oldestYear}</span>
          {#if spanMidYear !== null}
            <span class="ledger-mid">{spanMidYear}</span>
          {/if}
          <span>{newestYear}</span>
        </div>
      {/if}
    {/if}

    {#if activeInspect}
      <div
        class="axis-reveal"
        transition:reveal
        {@attach autoHeight()}
        onoutroend={() => (retainedInspect = null)}
      >
        <div class="axis-reveal-body">
          {#if shownInspect}
            <div
              class="axis-albums"
              role="region"
              aria-label={shownInspect.label}
              data-interactive
              onpointerdown={stop}
              onwheel={stop}
              use:liquidGlass={{ variant: 'card', radius: 18, tint: 20, blur: 8 }}
            >
              <div class="axis-albums-head tabular">
                <span class="axis-albums-range">{shownInspect.label}</span>
                <span class="axis-albums-count">{i18n.t('slide05.songsCount', { count: shownInspect.songCount })}</span>
              </div>
              <ul
                bind:this={albumListEl}
                class="axis-albums-list"
                class:is-scrollable={shownInspect.albums.length > 3}
                data-interactive
                onpointerdown={stop}
                onwheel={stop}
              >
                {#each shownInspect.albums as album (album.id)}
                  <li data-album-id={album.id}>
                    <button
                      data-action="album-select"
                      type="button"
                      class="axis-album"
                      class:is-selected={selectedAlbumId === album.id}
                      aria-pressed={selectedAlbumId === album.id}
                      data-interactive
                      onclick={(event) => selectAlbum(album, event)}
                    >
                      <img class="axis-album-art" src={album.artwork.url} alt="" decoding="async" loading="lazy" />
                      <span class="axis-album-copy" lang={catalogLang(i18n.locale, album.albumName, album.artistName)}>
                        <span class="axis-album-name">{album.albumName}</span>
                        <span class="axis-album-artist">{album.artistName}</span>
                      </span>
                      <span class="axis-album-year tabular">{album.year > 0 ? album.year : `#${album.rank}`}</span>
                    </button>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </section>
</article>

<style>
  .slide {
    --glass-ease: cubic-bezier(0.22, 1, 0.36, 1);
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding-top: 4px;
    color: var(--text-primary);
  }

  .halo {
    position: absolute;
    inset: -8% -24px;
    z-index: -1;
    pointer-events: none;
    background:
      radial-gradient(60% 42% at 24% 48%, color-mix(in srgb, var(--glow-a) 34%, transparent), transparent 100%),
      radial-gradient(60% 42% at 76% 54%, color-mix(in srgb, var(--glow-b) 34%, transparent), transparent 100%);
    opacity: 0.78;
  }

  .head {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: clamp(14px, 3.8vw, 16px);
    font-weight: 500;
    line-height: 1.4;
    letter-spacing: 0.01em;
    color: var(--text-secondary);
  }

  .hero {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin: 0;
    line-height: 0.98;
  }

  .hero-number {
    font-family: var(--font-display);
    font-size: clamp(76px, 24vw, 104px);
    letter-spacing: -0.04em;
    color: var(--text-primary);
  }

  .hero-unit {
    font-family: var(--font-display);
    font-size: 28px;
    color: var(--text-secondary);
  }

  .sub {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 12px;
    margin: 4px 0 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.4;
    letter-spacing: 0.02em;
    color: var(--text-muted);
  }

  .head:lang(zh) {
    width: 100%;
    align-items: flex-start;
    text-align: start;
  }

  .sub:lang(zh) {
    justify-content: flex-start;
    letter-spacing: normal;
    line-height: 1.55;
    color: var(--text-secondary);
  }

  .sub:lang(zh) span {
    white-space: nowrap;
  }

  .frame {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: min(300px, 100%);
  }

  .ambient {
    position: absolute;
    top: -14%;
    left: -16%;
    z-index: -1;
    width: 132%;
    aspect-ratio: 1;
    border-radius: 50%;
    pointer-events: none;
    opacity: 0;
    transition:
      opacity 650ms var(--ease-color),
      background 650ms var(--ease-color);
  }

  .ambient-before {
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow-a) 62%, transparent), transparent 78%);
    transform: translate3d(-6%, 0, 0);
  }

  .ambient-after {
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow-b) 62%, transparent), transparent 78%);
    transform: translate3d(6%, 0, 0);
  }

  .ambient.is-on {
    opacity: 0.85;
  }

  .window {
    position: relative;
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 6px;
    cursor: ew-resize;
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    background: #100f0e;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.2),
      0 32px 72px -24px rgba(0, 0, 0, 0.8);
  }

  .window.is-static {
    cursor: default;
    touch-action: pan-y;
  }

  .window:focus-visible {
    outline: 1px solid var(--text-secondary);
    outline-offset: 4px;
  }

  .side {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    -webkit-user-drag: none;
  }

  .reveal-anchor {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .reveal {
    position: absolute;
    inset: 0;
    overflow: hidden;
    transform: translate3d(var(--seam), 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .reveal .side {
    transform: translate3d(calc(-1 * var(--seam)), 0, 0);
    transition: transform 520ms var(--glass-ease);
    will-change: transform;
  }

  .sheen {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      linear-gradient(128deg, rgba(255, 255, 255, 0.2) 0%, rgba(255, 255, 255, 0.06) 26%, rgba(255, 255, 255, 0) 44%),
      linear-gradient(to top, rgba(0, 0, 0, 0.18), rgba(0, 0, 0, 0) 30%);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }

  .compare-grip {
    position: absolute;
    inset: 0;
    touch-action: none;
  }

  @media (pointer: coarse) {
    .window .sheen {
      pointer-events: auto;
    }

    .compare-grip {
      clip-path: inset(0 max(0px, 100% - var(--seam) - 34px) 0 max(0px, var(--seam) - 34px));
      transition: clip-path 520ms var(--glass-ease);
    }

    .window.is-dragging .compare-grip {
      transition: none;
    }

    .window.is-covered .compare-grip {
      pointer-events: none;
    }
  }

  .seam-rail {
    position: absolute;
    inset: 0;
    pointer-events: none;
    transform: translate3d(var(--seam), 0, 0);
    transition:
      transform 520ms var(--glass-ease),
      opacity 220ms ease;
    will-change: transform;
  }

  .window.is-covered .seam-rail {
    opacity: 0;
  }

  .seam {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -1px;
    width: 2px;
    background: rgba(255, 255, 255, 0.94);
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.55),
      0 0 12px rgba(255, 255, 255, 0.35);
  }

  .window.is-dragging .reveal,
  .window.is-dragging .reveal .side,
  .window.is-dragging .seam-rail,
  .mirror.is-dragging .reveal,
  .mirror.is-dragging .reveal .side {
    transition: none;
  }

  .mirror {
    position: relative;
    width: 100%;
    height: 48px;
    margin-top: 6px;
    overflow: hidden;
    pointer-events: none;
    opacity: 0.4;
    -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.28), transparent 72%);
    mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.28), transparent 72%);
  }

  .mirror-inner {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    transform: scaleY(-1);
    border-radius: 6px;
  }

  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 10px;
    width: min(300px, 100%);
  }

  .card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    padding: 10px 12px 11px;
    border: 0;
    border-radius: 18px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 240ms ease,
      transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .card.is-active {
    --glass-fill: color-mix(in srgb, var(--lg-card-tone) 68%, color-mix(in srgb, var(--text-primary) 22%, transparent));
    --glass-rim:
      linear-gradient(
        135deg,
        color-mix(in srgb, var(--lg-tint-edge) 58%, transparent) 0%,
        transparent 38%,
        transparent 62%,
        color-mix(in srgb, var(--lg-tint-edge) 42%, transparent) 100%
      ),
      var(--lg-card-rim);
  }

  .card:focus-visible {
    outline: 1px solid var(--text-primary);
    outline-offset: 2px;
  }

  .card-tag {
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .card-year {
    font-family: var(--font-display);
    font-size: 28px;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .card-title {
    max-width: 100%;
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  .ledger-card {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
  }

  .ledger-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-family: var(--font-ui);
    font-size: 11px;
    color: var(--text-secondary);
  }

  .ledger-title {
    font-weight: 500;
  }

  .ledger-active {
    font-weight: 600;
    color: var(--accent);
    letter-spacing: 0.02em;
  }

  .ledger-legend {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    color: var(--text-muted);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .legend-bar {
    display: inline-block;
    width: 4px;
    height: 8px;
    border-radius: 2px;
    background: var(--text-primary);
    opacity: 0.24;
  }

  .legend-bar.is-tall {
    height: 13px;
    background: var(--text-primary);
    opacity: 0.92;
  }

  .rank-strip {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 1.5px;
    height: 36px;
    width: 100%;
    padding: 6px 0 3px;
    box-sizing: border-box;
    cursor: ew-resize;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .rank-strip.is-dragging,
  .span-timeline.is-dragging {
    cursor: grabbing;
  }

  .rank-strip:focus-visible,
  .span-timeline:focus-visible {
    outline: 1px solid var(--text-secondary);
    outline-offset: 4px;
    border-radius: 6px;
  }

  .rank-bin {
    display: flex;
    align-items: flex-end;
    gap: 1.5px;
    height: 100%;
    min-width: 1px;
    border-radius: 4px;
    transition:
      opacity 180ms ease,
      background-color 180ms ease;
  }

  .rank-strip.has-active .rank-bin:not(.is-active) {
    opacity: 0.42;
  }

  .rank-bin.is-active {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 26%, transparent);
  }

  .rank-tick {
    flex: 1 1 0;
    min-width: 1px;
    height: 36%;
    border-radius: 1.5px;
    background: var(--text-primary);
    opacity: 0.24;
    transform-origin: bottom center;
    transition:
      transform 180ms var(--ease-tactile),
      background-color 180ms ease,
      opacity 180ms ease,
      box-shadow 180ms ease;
  }

  .rank-tick.is-current {
    height: 84%;
    border-radius: 2px;
    opacity: 0.92;
  }

  .rank-bin.is-active .rank-tick {
    background: var(--accent);
    opacity: 0.72;
    transform: scaleY(1.1);
  }

  .rank-bin.is-active .rank-tick.is-current {
    opacity: 1;
    box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 55%, transparent);
  }

  .boundary-divider {
    position: absolute;
    top: 2px;
    bottom: 0;
    width: 2px;
    margin-left: -1px;
    border-radius: 999px;
    background: var(--accent);
    box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 55%, transparent);
    pointer-events: none;
  }

  .boundary-dot {
    position: absolute;
    top: -2px;
    left: 50%;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    transform: translateX(-50%);
    background: var(--accent);
    box-shadow: 0 0 0 1.5px var(--bg);
  }

  .span-timeline {
    position: relative;
    display: flex;
    align-items: flex-end;
    height: 40px;
    width: 100%;
    padding: 6px 5px 6px;
    box-sizing: border-box;
    cursor: ew-resize;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .span-rail {
    position: absolute;
    left: 5px;
    right: 5px;
    bottom: 5px;
    height: 2px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 18%, transparent);
    pointer-events: none;
  }

  .span-bars {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 3px;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .span-bin {
    flex: 1 1 0;
    display: flex;
    align-items: flex-end;
    height: 100%;
  }

  .span-bar {
    width: 100%;
    border-radius: 3px 3px 1px 1px;
    background: color-mix(in srgb, var(--text-primary) 54%, transparent);
    transform-origin: bottom center;
    transition:
      transform 180ms var(--ease-tactile),
      background-color 180ms ease,
      opacity 180ms ease,
      box-shadow 180ms ease;
  }

  .span-timeline.has-active .span-bin:not(.is-active) .span-bar {
    opacity: 0.42;
  }

  .span-bin.is-active .span-bar {
    background: var(--accent);
    opacity: 1;
    transform: scaleY(1.14);
    box-shadow: 0 0 12px color-mix(in srgb, var(--accent) 55%, transparent);
  }

  .span-pin {
    position: absolute;
    bottom: 1px;
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: var(--text-primary);
    box-shadow: 0 0 0 2px var(--bg);
    pointer-events: none;
    transition:
      transform 220ms var(--ease-tactile),
      background-color 220ms ease;
  }

  .span-pin.is-oldest {
    left: 0;
  }

  .span-pin.is-newest {
    right: 0;
  }

  .span-pin.is-single {
    left: 50%;
    transform: translateX(-50%);
  }

  .span-pin.is-focused {
    background: var(--accent);
    transform: scale(1.25);
  }

  .span-pin.is-single.is-focused {
    transform: translateX(-50%) scale(1.25);
  }

  .ledger-scale {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-family: var(--font-ui);
    font-size: 10px;
    color: var(--text-muted);
  }

  .ledger-mid {
    color: var(--text-secondary);
  }

  .axis-reveal {
    margin-top: -8px;
  }

  .axis-reveal-body {
    display: flow-root;
    padding-top: 8px;
  }

  .axis-albums {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 4px;
    padding: 10px 8px 8px;
    border-radius: 18px;
  }

  .axis-albums-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 0 6px;
    font-family: var(--font-ui);
    font-size: 11px;
    line-height: 1.3;
  }

  .axis-albums-range {
    font-weight: 600;
    color: var(--text-primary);
  }

  .axis-albums-count {
    color: var(--text-muted);
  }

  .axis-albums-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
    max-height: 176px;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .axis-albums-list::-webkit-scrollbar {
    display: none;
  }

  .axis-albums-list.is-scrollable {
    padding-bottom: 16px;
    -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 20px), transparent 100%);
    mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 20px), transparent 100%);
  }

  .axis-album {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 6px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 180ms ease,
      box-shadow 180ms ease,
      transform 180ms var(--ease-tactile);
  }

  .axis-album:hover {
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  }

  .axis-album:active {
    transform: scale(0.985);
  }

  .axis-album.is-selected {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent);
  }

  .axis-album:focus-visible {
    outline: 1px solid var(--text-primary);
    outline-offset: 1px;
  }

  .axis-album-art {
    width: 36px;
    height: 36px;
    border-radius: 6px;
    object-fit: cover;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .axis-album-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .axis-album-name {
    font-size: 13px;
    font-weight: 500;
    line-height: 1.32;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .axis-album-artist {
    font-size: 11px;
    line-height: 1.3;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .axis-album-year {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .rank-bin,
    .rank-tick,
    .span-bar,
    .span-pin,
    .axis-album {
      transition: none;
    }
  }

  @media (width < 720px) {
    .cards {
      margin-top: -32px;
    }
  }

  @media (min-width: 720px) {
    .slide {
      justify-items: center;
    }

    .frame {
      grid-area: 1 / 1 / 4 / 2;
    }

    .head,
    .cards,
    .ledger-card {
      grid-column: 2;
    }
  }
</style>
