<script lang="ts">
  import RollingNumber from '../ui/RollingNumber.svelte';
  import { nativeGlassOptics } from '../ui/glass-optics';
  import { lightweightReport } from '../report-recovery';
  import { floatingShadowOpacity, glassFaceColor } from '../ui/glass-surface';
  import { ribbonGradient, ribbonPosition } from '../analytics';
  import { analysisSlides } from '../portrait';
  import { chapterLabel } from '../coverage';
  import { resolveSides } from '../report-tracks';
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import { onMount, tick, untrack, type Component } from 'svelte';
  import '../styles/fonts-mono.css';
  import '../styles/liquid-lens-segmented.css';
  import type { RankedSong, ReplayReport, SlideId, SlidePalette, SlideTintHandler } from '../types';
  import type { ReportAction } from '../metrics';
  import type { DemoVariant } from '../season';
  import type { Navigation } from '../engagement';
  import { interactions } from '../interactions';
  import { nudgeForward, watchSwipeHint } from '../motion/swipe-hint';
  import { reportTracker } from '../report-engagement';
  import type { PreviewPlayerController } from '../audio/preview-player';
  import { reportPreview, watchPreview } from '../audio/preview-opt-in';
  import { reportEntry } from '../i18n/report-entry';
  import { i18n } from '../i18n/store.svelte';
  import { buildSlidePalette, paletteToCssVars, plainSleeve, relativeLuminance, sheetBackground } from '../color';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { importWithRetry } from '../asset-recovery';
  import { loadFactsSheet } from '../preload';
  import { createPagePosters } from '../poster/page';
  import '../ui/sheet-actions.css';
  import { glassSource } from '../ui/glass-map';
  import PosterDownload from '../poster/PosterDownload.svelte';
  import DownloadSheet, { type DownloadRequest } from '../poster/DownloadSheet.svelte';
  import { posterTheme } from '../poster/edition';
  import { DEFAULT_THEME_COLOR, syncThemeColor } from '../theme-color';
  import { attachStageGestures, observeReducedMotion, pageScrollsVertically } from '../motion/transition';
  import { createSpringRig } from '../motion/spring-rig';
  import {
    flyFrame,
    framePose,
    holdFrame,
    isFlying,
    pinExitingFrames,
    RESTING_POSE,
    type FramePose,
  } from '../motion/stage-flight';
  import {
    captureOutgoingHero,
    carryCoverWithFrame,
    registerRibbonTrack,
    runCoverTransition,
    subscribeRibbonPulse,
    type RibbonPulseEvent,
  } from '../motion/ribbon-drop';
  import AmbientMesh from './AmbientMesh.svelte';
  import NativeSheet, { trackPress } from './NativeSheet.svelte';
  import ReportEntryNotice, { entryNoticeDue } from './ReportEntryNotice.svelte';
  import GlassLens from '../ui/GlassLens.svelte';
  import ListenIcon from '../ui/ListenIcon.svelte';
  import { provideLensPool } from '../ui/lens-pool';
  import { DOCK_HEIGHT, DOCK_PROGRESS_WIDTH } from '../ui/dock-optics';
  import { prioritizeFloatingGlass } from '../ui/liquid-glass';
  import { coverReveal, ghostReveal, revealExtent, type RevealItem } from '../ui/cover-reveal';
  import { playThreadWave, type ThreadWaveHandle, type WaveCrest } from '../motion/thread-wave';
  import SheetMenu from '../ui/SheetMenu.svelte';
  import Wordmark from '../ui/Wordmark.svelte';
  import Slide01ColorRibbon from './slides/Slide01ColorRibbon.svelte';

  interface Props {
    report: ReplayReport;
    demoVariant?: DemoVariant;
    warning?: { kind: 'outdated-year'; reportedYear: number; expectedYear: number; message: string };
    player: PreviewPlayerController;
    onBackToLanding: () => void;
    onOpenTierB: () => void;
    onLoadError: (error: unknown) => void;
    onReloadNotice: () => void;
    onConnectAppleMusic: () => void;
    onPrepareAppleMusic: () => void;
    onReportAction: (event: ReportAction) => void;
    canConnectHistory?: boolean;
    appleConnected?: boolean;
    onDisconnectAppleMusic?: () => void;
  }

  function replaceUnavailableCover({ target }: Event) {
    if (target instanceof HTMLImageElement && /^https?:/.test(target.src)) {
      target.src = plainSleeve(effectivePalette.bg);
    }
  }
  type TintSlideProps = { report: ReplayReport; onTintOverride?: SlideTintHandler };
  const ColorRibbonSlide = Slide01ColorRibbon as Component<TintSlideProps>;

  const SLIDE_LOADERS: Partial<Record<SlideId, () => Promise<{ default: Component<any> }>>> = {
    'top-song': () => import('./slides/Slide02TopSong.svelte'),
    'top-songs': () => import('./slides/Slide03TopSongs.svelte'),
    'artists-albums': () => import('./slides/Slide04ArtistsAlbums.svelte'),
    'release-era': () => import('./slides/Slide05ReleaseEra.svelte'),
    'new-vs-old': () => import('./slides/Slide06NewVsOld.svelte'),
    composers: () => import('./slides/Slide07Composers.svelte'),
    'genre-map': () => import('./slides/Slide08GenreMap.svelte'),
    'genre-seasons': () => import('./slides/SlideGenreSeasons.svelte'),
    'year-pulse': () => import('./slides/SlideYearPulse.svelte'),
    'listening-clock': () => import('./slides/SlideListeningClock.svelte'),
    identity: () => import('./slides/Slide09Identity.svelte'),
    'share-poster': () => import('./slides/Slide10SharePoster.svelte'),
  };

  const slideComponents = $state<Partial<Record<SlideId, Component<any>>>>({
    'color-ribbon': ColorRibbonSlide,
  });
  let FactsSheetComponent = $state.raw<Component<any> | null>(null);
  const pendingSlides = new Set<SlideId>();

  function preloadSlide(slide: SlideId | undefined) {
    if (!slide || slideComponents[slide] || pendingSlides.has(slide)) return;
    const loader = SLIDE_LOADERS[slide];
    if (!loader) return;
    pendingSlides.add(slide);
    return importWithRetry(loader).then((mod) => {
      pendingSlides.delete(slide);
      slideComponents[slide] = mod.default;
    }).catch(error => {
      pendingSlides.delete(slide);
      if (slide === pendingNavigation?.slide) {
        pendingNavigation = null;
        onLoadError(error);
      }
    });
  }

  async function showFacts() {
    if (!FactsSheetComponent) {
      const module = await loadFactsSheet().catch(onLoadError);
      if (!module) return;
      FactsSheetComponent = module.default;
    }
    factsOpen = true;
  }

  let {
    report,
    demoVariant,
    warning,
    player,
    onBackToLanding,
    onOpenTierB,
    onLoadError,
    onReloadNotice,
    onConnectAppleMusic,
    onPrepareAppleMusic,
    onReportAction,
    canConnectHistory = false,
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  provideLensPool();
  let previewing = $state(false);
  $effect(() => watchPreview(player, value => (previewing = value)));
  const posters = createPagePosters();
  onMount(() => onReportAction('report_ready'));

  onMount(() => {
    if (lightweightReport()) return;
    void loadFactsSheet().then(module => {
      FactsSheetComponent ??= module.default;
    }, () => {});
  });

  const SCRUB_TRAVEL = 68;
  const SCRUB_FADE = 0.4;
  const EXIT_TRAVEL = 40;
  const ENTER_TRAVEL = 14;
  const CATCH_TUNING = { dampingRatio: 1, response: 0.14 };
  const PRELOAD_GAP_MS = 240;
  const SLOW_NAVIGATION_MS = 3000;
  const PULSE_MS = 900;
  const WAVE_DELAY_MS = 900;
  const WAVE_PULSE_GAP_MS = 400;
  const YIELD_MARGIN_PX = 8;
  const HINT_MS = 3000;

  let activeIndex = $state(0);
  let pendingNavigation = $state.raw<{ index: number; slide: SlideId; method?: Navigation } | null>(null);
  let slowNavigation = $state(false);
  let progressMeter = $state<HTMLDivElement>();
  let previousButton = $state<HTMLButtonElement>();
  let nextButton = $state<HTMLButtonElement>();
  let cancelButton = $state<HTMLButtonElement>();
  let menuButton = $state<HTMLButtonElement>();
  let deck = $state.raw<SlideId[]>([]);
  let slideFitsViewport = $state(false);
  let destinationScroll = 0;
  let dragging = $state(false);
  let direction: -1 | 1 = 1;
  let dragProgress = 0;
  let grip: FramePose = RESTING_POSE;
  let catchDeficit = 0;
  let turned = false;
  let motionHold: (() => void) | null = null;
  const frameNodes = new Map<SlideId, HTMLElement>();
  const slideTints = $state<Partial<Record<SlideId, { identity: string; palette: SlidePalette; song?: RankedSong }>>>({});
  let factsOpen = $state(false);
  let entryOpen = $state(entryNoticeDue());
  let menuOpen = $state(false);
  let reducedMotion = $state(false);
  let pulses = $state<(RibbonPulseEvent & { id: number })[]>([]);
  let navigation = 0;
  let lastPulseAt = -Infinity;

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    let serial = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const unsubscribe = subscribeRibbonPulse((event) => {
      const id = ++serial;
      lastPulseAt = performance.now();
      waveHandle?.release();
      pulses.push({ id, ...event });
      const timer = setTimeout(() => {
        pulses = pulses.filter((pulse) => pulse.id !== id);
        timers.delete(timer);
      }, PULSE_MS);
      timers.add(timer);
    });
    return () => {
      unsubscribe();
      for (const timer of timers) clearTimeout(timer);
    };
  });

  const slides = $derived(report.slides);
  const lastIndex = $derived(slides.length - 1);
  const currentIndex = $derived(Math.min(activeIndex, lastIndex));
  const activeSlide = $derived(slides[currentIndex]);
  const stageDeck = $derived(deck.includes(activeSlide) ? deck.filter(slide => slides.includes(slide)) : [activeSlide]);

  function detailsMissing(slide: SlideId) {
    return (slide === 'new-vs-old' && !report.analysis.split.current.length && report.analysis.age.dated.length < 2) ||
      (slide === 'composers' && !report.composers.coveredCount) ||
      (slide === 'genre-map' && !report.library.territories.groups.length);
  }
  const requestedIndex = $derived(pendingNavigation?.index ?? currentIndex);
  const measureReport = reportTracker();
  $effect(() => {
    const timeline = interactions();
    if (timeline) measureReport(timeline, report, currentIndex, demoVariant);
    onReportAction({ event: 'chapter_view', chapter: currentIndex + 1 });
  });
  $effect(() => {
    if (report.source === 'demo' && activeSlide === 'share-poster') onPrepareAppleMusic();
  });
  let download = $state.raw<DownloadRequest>();
  const overlayOpen = $derived(factsOpen || menuOpen || entryOpen || !!download);
  const slideControlsDisabled = $derived(overlayOpen || !!pendingNavigation || dragging);
  const dockVeil = $derived(reducedMotion || lightweightReport() ? 90 : undefined);
  const reportIdentity = $derived(`${report.source}:${report.year}:${report.summaryCounts.songs}`);
  const activeLabel = $derived(chapterLabel(report, activeSlide, i18n.locale));
  const { edition, design, heavy } = $derived(posterTheme(report));

  const listenCopy = $derived(reportEntry[i18n.locale]);
  const focusedTrack = $derived.by(() => {
    const focus = slideTints[activeSlide];
    if (focus?.identity === reportIdentity) return focus.song ?? null;
    if (activeSlide === 'color-ribbon') return report.portrait.tracks[report.ribbonFocusIndex];
    if (activeSlide === 'top-song') return resolveSides(report.portrait).a;
  });
  const openingPreview = $derived(reportPreview(report, appleConnected, focusedTrack));
  const listenHint = $derived(openingPreview ? undefined : !appleConnected || report.source === 'demo'
    ? listenCopy.connectToListen : listenCopy.noPreviews);
  let listenHintVisible = $state(false);
  let listenHintTimer: ReturnType<typeof setTimeout> | undefined;

  function startPreviews() {
    if (openingPreview && !previewing) void player.toggle(openingPreview, { allowSynth: false });
  }

  function togglePreviews() {
    clearTimeout(listenHintTimer);
    listenHintVisible = false;
    if (previewing) player.stop();
    else if (openingPreview) startPreviews();
    else {
      listenHintVisible = true;
      listenHintTimer = setTimeout(() => (listenHintVisible = false), HINT_MS);
    }
  }

  function paletteFor(slide: SlideId): SlidePalette {
    switch (slide) {
      case 'color-ribbon': {
        const artwork = report.portrait.tracks[report.ribbonFocusIndex]?.artwork;
        return artwork ? buildSlidePalette(artwork) : report.masterPalette;
      }
      case 'top-song':
        return report.topSong.palette;
      case 'top-songs':
        return report.topSongs[0]?.palette ?? report.masterPalette;
      case 'artists-albums':
        return report.artistsAndAlbums.palette;
      case 'release-era': {
        const artwork = resolveSides(report.analysis).a?.artwork;
        return artwork ? buildSlidePalette(artwork) : report.releaseEra.palette;
      }
      case 'new-vs-old':
        return report.newVsOld.palette;
      case 'composers':
        return report.composers.palette;
      case 'genre-map':
        return report.genreMap.palette;
      case 'genre-seasons':
        return report.genreSeasons?.palette ?? report.masterPalette;
      case 'listening-clock':
        return report.listeningClock?.palette ?? report.masterPalette;
      case 'year-pulse': {
        const artwork = report.portrait.pulse.monthly[0]?.topArtist?.artwork;
        return artwork ? buildSlidePalette(artwork) : report.masterPalette;
      }
      case 'identity':
        return report.identity.palette;
      case 'share-poster':
        return report.sharePalette;
    }
  }

  function tintedPalette(slide: SlideId) {
    const tint = slideTints[slide];
    return tint?.identity === reportIdentity ? tint.palette : paletteFor(slide);
  }

  function paletteStyle(palette: SlidePalette) {
    const face = glassFaceColor({
      bgColor: palette.bg, inkColor: palette.textPrimary, accentColor: palette.accent, isDark: palette.isDark,
    });
    return `${paletteToCssVars(palette)}; --glass-scene: ${palette.bg}; --glass-face: ${face}`;
  }

  const effectivePalette = $derived(tintedPalette(activeSlide));
  const shadowOpacity = $derived(floatingShadowOpacity(relativeLuminance(effectivePalette.bg)));
  const cssVars = $derived(`${paletteStyle(effectivePalette)}; --glass-shadow-opacity: ${shadowOpacity}`);
  const sheetPalette = $derived({
    'data-surface': effectivePalette.isDark ? 'dark' : 'light',
    style: paletteStyle({
      ...effectivePalette,
      bg: sheetBackground(effectivePalette),
      textPrimary: effectivePalette.isDark ? '#fcfcfd' : '#101013',
    }),
  });

  export function getSheetPalette() {
    return sheetPalette;
  }

  const threadGradient = $derived(ribbonGradient(report.colorRibbon));
  const threadProgress = $derived(lastIndex > 0 ? currentIndex / lastIndex : 1);
  const showChromaticThread = $derived(activeSlide !== 'color-ribbon' && threadGradient !== null);
  const threadCovers = $derived<RevealItem[]>(report.colorRibbon.map((stop) => ({ hex: stop.hex, artwork: stop.artworkUrl, end: stop.end })));
  let threadEngaged = $state(false);
  let threadNode = $state<HTMLElement | null>(null);
  let waving = $state(false);
  let chromeLeft = $state<HTMLElement | null>(null);
  let listenButton = $state<HTMLButtonElement>();
  let downloadButton = $state<HTMLButtonElement>();
  let swipeHint = $state<'waiting' | 'ready' | 'done'>('waiting');
  let nextArrow = $state<SVGSVGElement>();

  let wavePlayed = $state(false);
  let waveHandle: ThreadWaveHandle | null = null;

  function engageThread(engaged: boolean) {
    threadEngaged = engaged;
    if (!engaged) return;
    wavePlayed = true;
    waveHandle?.stop();
  }

  function runWave(surface: HTMLElement) {
    const wordmark = chromeLeft;
    const controls = listenButton;
    let wordmarkBounds: DOMRect | undefined;
    let controlBounds: DOMRect | undefined;
    const measure = () => {
      wordmarkBounds = wordmark?.getBoundingClientRect();
      controlBounds = controls?.getBoundingClientRect();
    };
    measure();
    const observer = new ResizeObserver(measure);
    window.addEventListener('resize', measure);
    if (wordmark) observer.observe(wordmark);
    if (controls) observer.observe(controls);
    window.addEventListener('scroll', measure, { passive: true });
    const peek = (crest: WaveCrest | null) => {
      if (!threadNode) return;
      const live = crest && crest.strength > 0 ? crest : null;
      ghostReveal(threadNode, live);
      const covers = live && !threadEngaged ? revealExtent(threadNode) : null;
      const overlaps = (bounds?: DOMRect) => Boolean(bounds && covers && covers.bottom > bounds.top
        && covers.right > bounds.left - YIELD_MARGIN_PX && covers.left < bounds.right + YIELD_MARGIN_PX);
      wordmark?.classList.toggle('is-yielding', overlaps(wordmarkBounds));
      if (overlaps(controlBounds)) waveHandle?.release();
    };
    const handle = playThreadWave(surface, { onCrest: peek, onEnd: () => (waving = false) });
    waveHandle = handle;
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
      observer.disconnect();
      handle.stop();
      peek(null);
      if (waveHandle === handle) waveHandle = null;
    };
  }

  $effect(() => {
    if (activeSlide !== 'top-song' || !showChromaticThread || reducedMotion || threadEngaged || wavePlayed || overlayOpen || dragging || pendingNavigation) return;
    let timer = setTimeout(function begin() {
      const quiet = performance.now() - lastPulseAt;
      if (quiet < WAVE_PULSE_GAP_MS) {
        timer = setTimeout(begin, WAVE_PULSE_GAP_MS - quiet);
        return;
      }
      wavePlayed = true;
      waving = true;
    }, WAVE_DELAY_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (!showChromaticThread || reducedMotion) waving = false;
    else if (dragging || overlayOpen || activeSlide !== 'top-song') waveHandle?.release();
  });

  const catchRig = createSpringRig({ deficit: 0 }, ({ deficit }) => {
    catchDeficit = deficit;
    if (dragging) paintDrag();
  });

  $effect(() => {
    void preloadSlide(slides[currentIndex]);
    if (lightweightReport()) return;
    void preloadSlide(slides[currentIndex + 1]);
    void preloadSlide(slides[currentIndex - 1]);
  });

  $effect(() => {
    if (lightweightReport()) return;
    const queue = [...slides];
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const later = () => {
      if (!stopped) timer = setTimeout(next, PRELOAD_GAP_MS);
    };
    const next = () => {
      if (dragging || motionHold) return later();
      const slide = queue.find(candidate => !slideComponents[candidate] && !pendingSlides.has(candidate));
      if (!slide) return;
      queue.splice(queue.indexOf(slide), 1);
      void (preloadSlide(slide) ?? Promise.resolve()).then(later);
    };
    later();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  });

  $effect(() => {
    void reportIdentity;
    activeIndex = 0;
    destinationScroll = 0;
    deck = [];
    turned = false;
    pendingNavigation = null;
    wavePlayed = false;
    swipeHint = 'waiting';
    waving = false;
  });

  $effect(() => () => {
    navigation += 1;
    pendingNavigation = null;
    player.stop();
    clearTimeout(listenHintTimer);
    catchRig.destroy();
    releaseMotion();
  });

  $effect(() => {
    void reportIdentity;
    if (activeSlide !== 'color-ribbon' || !slideComponents[activeSlide] || !lastIndex || entryOpen || swipeHint !== 'waiting') return;
    return watchSwipeHint(document, () => (swipeHint = 'ready'));
  });

  $effect(() => {
    if (swipeHint !== 'ready' || !nextArrow || reducedMotion || !slideFitsViewport || slideControlsDisabled) return;
    swipeHint = 'done';
    nudgeForward(nextArrow);
    interactions()?.reveal('swipe-hint');
  });

  $effect(() => () => syncThemeColor(DEFAULT_THEME_COLOR, true));

  function holdMotion() {
    if (motionHold || reducedMotion) return;
    const release = acquireProMotionBoost();
    const restoreLighting = prioritizeFloatingGlass();
    motionHold = () => {
      release();
      restoreLighting();
    };
  }

  function releaseMotion() {
    motionHold?.();
    motionHold = null;
  }

  function motionSettled() {
    if (dragging || !motionHold) return;
    for (const node of frameNodes.values()) if (isFlying(node)) return;
    releaseMotion();
    void tick().then(measureSlide);
  }

  function exitPose(from: FramePose): FramePose {
    return { x: -direction * Math.max(EXIT_TRAVEL, -direction * from.x + ENTER_TRAVEL), opacity: 0 };
  }

  function retire(slide: SlideId) {
    if (slide !== activeSlide) deck = stageDeck.filter(candidate => candidate !== slide);
    motionSettled();
  }

  function mountFrame(slide: SlideId) {
    return (node: HTMLElement) => {
      frameNodes.set(slide, node);
      if (turned) {
        untrack(() => flyFrame(node, RESTING_POSE, {
          from: { x: direction * ENTER_TRAVEL, opacity: 0 },
          onSettle: motionSettled,
        }));
      }
      return () => {
        if (frameNodes.get(slide) === node) frameNodes.delete(slide);
        motionSettled();
      };
    };
  }

  function focusDock(backward: boolean) {
    const target = backward ? previousButton : nextButton;
    (target?.isConnected ? target : menuButton)?.focus({ preventScroll: true });
  }

  $effect(() => {
    if (!pendingNavigation) return;
    const backward = pendingNavigation.index < currentIndex;
    const timer = setTimeout(() => (slowNavigation = true), SLOW_NAVIGATION_MS);
    return () => {
      clearTimeout(timer);
      if (cancelButton && document.activeElement === cancelButton) focusDock(backward);
      slowNavigation = false;
    };
  });

  $effect(() => {
    const next = pendingNavigation;
    if (!next || dragging || !slideComponents[next.slide]) return;
    untrack(() => goTo(next.index, next.method));
  });

  function goTo(index: number, method?: Navigation, velocity?: FramePose) {
    const target = Math.max(0, Math.min(lastIndex, index));
    const slide = slides[target];
    if (dragging) restFrame(releaseFrame(0));
    if (target !== currentIndex) swipeHint = 'done';
    if (activeSlide !== 'color-ribbon' || slide !== 'top-song') {
      wavePlayed = true;
      waveHandle?.release();
    }
    if (!slideComponents[slide]) {
      pendingNavigation = { index: target, slide, method };
      preloadSlide(slide);
      return;
    }
    pendingNavigation = null;
    if (target === currentIndex) return;
    const leavingButton = (target === 0 && document.activeElement === previousButton)
      || (target === lastIndex && document.activeElement === nextButton);
    if (method) interactions()?.navigate(slide, method);
    holdMotion();
    const leaving = activeSlide;
    const leavingNode = frameNodes.get(leaving);
    const returningNode = frameNodes.get(slide);
    direction = target > currentIndex ? 1 : -1;
    turned = true;
    const outgoing = captureOutgoingHero();
    const turn = ++navigation;
    destinationScroll = pinExitingFrames(frameNodes.values(), leavingNode, returningNode, window.scrollY);
    slideFitsViewport = false;
    deck = stageDeck.includes(slide) ? stageDeck : [...stageDeck, slide];
    activeIndex = target;
    if (leavingNode) flyFrame(leavingNode, exitPose(framePose(leavingNode)), { velocity, onSettle: () => retire(leaving) });
    else retire(leaving);
    if (returningNode) flyFrame(returningNode, RESTING_POSE, { onSettle: motionSettled });
    void tick().then(() => {
      if (turn !== navigation) return;
      if (leavingButton) progressMeter?.focus({ preventScroll: true });
      measureSlide();
      runCoverTransition(outgoing);
      if (dragging) carryCoverWithFrame();
    });
  }

  function measureSlide() {
    if (!dragging && frameNodes.size) slideFitsViewport = !pageScrollsVertically();
  }

  $effect(() => {
    void activeSlide;
    if (window.scrollY !== destinationScroll) window.scrollTo({ top: destinationScroll, behavior: 'instant' });
  });

  const step = (delta: -1 | 1, method: Navigation, velocity?: FramePose) => goTo(requestedIndex + delta, method, velocity);
  const canStep = (delta: -1 | 1) => (delta === 1 ? requestedIndex < lastIndex : requestedIndex > 0);

  function paintDrag() {
    const node = frameNodes.get(activeSlide);
    if (!node) return;
    holdFrame(node, {
      x: grip.x + dragProgress * SCRUB_TRAVEL,
      opacity: Math.max(0, 1 - Math.abs(dragProgress) * SCRUB_FADE - catchDeficit),
    });
  }

  function grabFrame() {
    const node = frameNodes.get(activeSlide);
    carryCoverWithFrame();
    grip = node ? holdFrame(node) : RESTING_POSE;
    holdMotion();
    catchRig.set('deficit', 1 - grip.opacity);
    catchRig.to('deficit', 0, CATCH_TUNING);
    dragging = true;
  }

  function releaseFrame(spin: number): FramePose {
    const velocity = { x: spin * SCRUB_TRAVEL, opacity: -Math.sign(dragProgress) * spin * SCRUB_FADE };
    dragging = false;
    dragProgress = 0;
    catchRig.set('deficit', 0);
    return velocity;
  }

  function restFrame(velocity: FramePose) {
    const node = frameNodes.get(activeSlide);
    if (node) flyFrame(node, RESTING_POSE, { velocity, onSettle: motionSettled });
    else motionSettled();
  }

  function stageGestures(node: HTMLElement) {
    const observer = new ResizeObserver(() => measureSlide());
    window.addEventListener('resize', measureSlide);
    observer.observe(node);
    const gesture = attachStageGestures(node, {
      isVerticallyScrollable: () => !slideFitsViewport,
      canStep,
      isBlocked: () => overlayOpen,
      onProgress: (progress) => {
        if (!dragging) grabFrame();
        dragProgress = progress;
        paintDrag();
      },
      onSwipe: () => (swipeHint = 'done'),
      onCommit: (delta, spin) => {
        const held = activeSlide;
        const velocity = releaseFrame(spin);
        step(delta, 'swipe', velocity);
        if (activeSlide === held) restFrame(velocity);
      },
      onCancel: (spin) => {
        if (dragging) restFrame(releaseFrame(spin));
      },
      onTapEdge: (delta) => step(delta, 'edge'),
    });
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measureSlide);
      gesture.destroy();
    };
  }

  function dockOptics(node: HTMLElement) {
    const source = node.parentElement?.querySelector<HTMLElement>('main.canvas');
    if (!source || lightweightReport() || nativeGlassOptics(true)) return;
    let live = true;
    let stop: (() => void) | undefined;
    void import('../ui/dock-projection').then(({ projectDock }) => {
      if (live) stop = projectDock(node, source);
    }).catch(() => {});
    return () => {
      live = false;
      stop?.();
    };
  }

  function primeGlass(node: HTMLElement) {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => delete node.dataset.priming);
    });
    return () => cancelAnimationFrame(frame);
  }

  function isEditableTarget(target: EventTarget | null) {
    return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    if (overlayOpen || isEditableTarget(event.target)) return;
    if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
    const actions: Record<string, () => void> = {
      ArrowRight: () => step(1, 'keyboard'),
      ArrowLeft: () => step(-1, 'keyboard'),
      Home: () => goTo(0, 'keyboard'),
      End: () => goTo(lastIndex, 'keyboard'),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  function openTierB() {
    menuOpen = false;
    factsOpen = false;
    onOpenTierB();
  }

  function connectApple() {
    menuOpen = false;
    onConnectAppleMusic();
  }

  function disconnectApple() {
    menuOpen = false;
    onDisconnectAppleMusic?.();
  }

  function openFactsFromMenu() {
    menuOpen = false;
    void showFacts();
  }

  function backHome() {
    menuOpen = false;
    onBackToLanding();
  }

  function setTintFor(slide: SlideId): SlideTintHandler {
    const identity = reportIdentity;
    return (palette, song) => {
      if (identity !== reportIdentity) return;
      if (palette) slideTints[slide] = { identity, palette, song };
      else delete slideTints[slide];
    };
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<AmbientMesh palette={effectivePalette} {reducedMotion} breathing={!reducedMotion} held={overlayOpen} />

<div
  class="stage"
  data-scroll-lock={slideFitsViewport && !overlayOpen}
  data-surface={effectivePalette.isDark ? 'dark' : 'light'}
  data-edition={edition}
  data-genre={design?.treatment}
  data-heavy={heavy || undefined}
  data-reveal-bounds
  style={cssVars}
  style:--dock-height="{DOCK_HEIGHT}px"
  {@attach trackPress}
  {@attach stageGestures}
>
  <div
    class="thread"
    data-gesture="thread"
    class:is-revealable={showChromaticThread}
    class:is-engaged={threadEngaged}
    aria-hidden="true"
    {@attach node => registerRibbonTrack(node, rank => ribbonPosition(report.colorRibbon, rank))}
    use:coverReveal={{
      items: threadCovers,
      direction: 'down',
      size: 44,
      reach: 4.5,
      lift: 12,
      hoverMargin: 44,
      cellRadius: 0,
      disabled: !showChromaticThread || overlayOpen || dragging || !!pendingNavigation,
      onEngage: engageThread,
    }}
    bind:this={threadNode}
  >
    <span class="thread-bar">
      {#if showChromaticThread}
        <span class="thread-ribbon" style={`background: ${threadGradient}`}></span>
        <span class="thread-veil" style:transform={`scaleX(${1 - threadProgress})`}></span>
        <span class="thread-marker" style:transform={`translateX(clamp(0px, calc(${threadProgress * 100}% - 5px), calc(100% - 10px)))`}></span>
      {:else}
        <span class="thread-line" style={`transform: scaleX(${((currentIndex + 1) / slides.length).toFixed(4)})`}></span>
      {/if}
    </span>
    {#if waving && showChromaticThread}
      <span class="thread-wave" aria-hidden="true" {@attach runWave}>
        {#each report.colorRibbon as stop (stop.rank)}
          <span data-center={(stop.start + stop.end) / 2} style:width={`${100 * (stop.end - stop.start)}%`} style:background={stop.hex}></span>
        {/each}
      </span>
    {/if}
    {#each pulses as pulse (pulse.id)}
      <span
        class="thread-pulse"
        style={`left: ${(pulse.position * 100).toFixed(3)}%; background: ${pulse.hex ?? 'var(--text-primary)'}`}
        aria-hidden="true"
      ></span>
    {/each}
  </div>

  <header class="chrome" {@attach dockOptics}>
    <div class="chrome-left" bind:this={chromeLeft}>
      <span class="wordmark"><Wordmark /></span>
    </div>
    <div class="chrome-actions">
      <div class="listen" class:is-held={entryOpen}>
        <button
          data-action="preview-toggle"
          type="button"
          class="listen-toggle"
          bind:this={listenButton}
          title={listenCopy.listen}
          aria-label={listenCopy.listen}
          aria-pressed={previewing}
          data-interactive
          disabled={slideControlsDisabled}
          onclick={togglePreviews}
        >
          <GlassLens backdrop="floating" refraction={glassSource} />
          <ListenIcon on={previewing} />
        </button>
        <span class="listen-hint" role="status">{listenHintVisible ? listenHint : ''}</span>
      </div>
      <PosterDownload
        bind:button={downloadButton}
        expanded={!!download}
        onOpen={request => {
          player.stop();
          downloadButton?.focus({ preventScroll: true });
          download = request;
        }}
        source={posters.get(activeSlide)}
        slide={activeSlide}
        label={activeLabel}
        palette={effectivePalette}
        disabled={slideControlsDisabled}
        {heavy}
        {report}
        {onReportAction}
        {onReloadNotice}
      />
    </div>
  </header>

  {#if warning && currentIndex === 0}
    <p class="notice" role="status" {@attach node => fitReading(node, i18n.locale)}><ReadingText text={warning.message} /></p>
  {/if}

  <main class="canvas" aria-label={activeLabel} aria-busy={!!pendingNavigation} onerrorcapture={replaceUnavailableCover}>
    {#each stageDeck as slideId (slideId)}
      {@const ActiveSlideComponent = slideComponents[slideId]}
      {@const palette = tintedPalette(slideId)}
      <div class="slide-frame" data-slide={slideId} data-priming {@attach primeGlass} {@attach mountFrame(slideId)} class:has-era={slideId === 'release-era'} inert={slideId !== activeSlide}>
        <div class="slide-palette" data-surface={palette.isDark ? 'dark' : 'light'} style={paletteStyle(palette)}>
          {#if ActiveSlideComponent}
            {@const onTintOverride = setTintFor(slideId)}
            {#if slideId === 'color-ribbon'}
              <ActiveSlideComponent {report} {player} {onTintOverride} {entryOpen} />
            {:else if slideId === 'top-song' || slideId === 'top-songs' || slideId === 'artists-albums'}
              <ActiveSlideComponent {report} {player} {onTintOverride} />
            {:else if analysisSlides.includes(slideId)}
              {#if detailsMissing(slideId)}
                <section class="missing-details">
                  <h1>{i18n.t(`chapter.${slideId}`)}</h1>
                  <p>{i18n.t('analysis.missing')}</p>
                </section>
              {:else if slideId === 'release-era'}
                <ActiveSlideComponent {report} {player} {onTintOverride} />
              {:else}
                <ActiveSlideComponent {report} {onTintOverride} />
              {/if}
            {:else if slideId === 'share-poster'}
              <ActiveSlideComponent
                {report}
                onRestart={() => goTo(0, 'restart')}
                {onBackToLanding}
                {onConnectAppleMusic}
                {onReportAction}
                onOpenTierB={openTierB}
                {onTintOverride}
              />
            {:else}
              <ActiveSlideComponent {report} {onTintOverride} />
            {/if}
          {/if}
        </div>
      </div>
    {/each}
  </main>

  <nav class="dock-bar" class:over-content={!slideFitsViewport} aria-label={i18n.t('common.reportControls')} {@attach dockOptics}>
    <div
      class="dock-pager"
      class:at-start={currentIndex === 0}
      class:at-end={currentIndex === lastIndex}
      data-interactive
      dir="ltr"
      style:--dock-width="{DOCK_PROGRESS_WIDTH}px"
    >
      <GlassLens backdrop="floating" refraction={glassSource} veil={dockVeil} />
      {#if currentIndex > 0}
        <button
          type="button"
          class="dock-turn dock-prev"
          data-action="slide-prev"
          bind:this={previousButton}
          aria-label={i18n.t('common.previousSlide')}
          title={i18n.t('common.previousSlide')}
          aria-disabled={slideControlsDisabled}
          onclick={() => {
            if (!slideControlsDisabled) step(-1, 'button');
          }}
        >
          <svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true">
            <path d="M20 12H4m7-7-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      {/if}
      {#if slowNavigation}
        <button
          type="button"
          class="dock-cancel"
          data-action="slide-cancel"
          bind:this={cancelButton}
          aria-label="{i18n.t('landing.loading')}… {i18n.t('common.cancelSlide')}"
          title={i18n.t('common.cancelSlide')}
          disabled={overlayOpen || dragging}
          onclick={() => {
            focusDock(requestedIndex < currentIndex);
            pendingNavigation = null;
          }}
        >
          {i18n.t('landing.loading')}
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M6 6l12 12M6 18 18 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      {:else}
        <div
          class="dock-pill"
          bind:this={progressMeter}
          tabindex="-1"
          role="progressbar"
          aria-label={i18n.t('common.readingProgress')}
          aria-valuemin={1}
          aria-valuemax={slides.length}
          aria-valuenow={currentIndex + 1}
          aria-valuetext={`${currentIndex + 1} / ${slides.length}, ${activeLabel}`}
        >
          <span class="dock-track" class:is-loading={!!pendingNavigation} aria-hidden="true">
            <span style:transform={`scaleX(${(requestedIndex + 1) / slides.length})`}></span>
          </span>
          <span class="dock-count">
            <span class="dock-current"><RollingNumber value={currentIndex + 1} columns={String(slides.length).length} /></span>
            <span class="dock-slash">/</span>
            <span class="dock-total"><RollingNumber value={slides.length} /></span>
          </span>
        </div>
      {/if}
      {#if currentIndex < lastIndex}
        <button
          type="button"
          class="dock-turn dock-next"
          data-action="slide-next"
          bind:this={nextButton}
          aria-label={i18n.t('common.nextSlide')}
          title={i18n.t('common.nextSlide')}
          aria-disabled={slideControlsDisabled}
          onclick={() => {
            if (!slideControlsDisabled) step(1, 'button');
          }}
        >
          <svg bind:this={nextArrow} viewBox="0 0 24 24" width="23" height="23" aria-hidden="true">
            <path d="M4 12h16m-7-7 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      {/if}
    </div>
    <button
      data-action="menu-open"
      bind:this={menuButton}
      type="button"
      class="dock-menu"
      aria-label={i18n.t('common.menu')}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      onclick={() => (menuOpen = true)}
    >
      <GlassLens backdrop="floating" refraction={glassSource} veil={dockVeil} />
      <svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true">
        <path d="M4 9h16M4 15h16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />
      </svg>
    </button>
  </nav>
</div>

<div class="sheet-palette" {...sheetPalette}>
  <DownloadSheet request={download} {reducedMotion} {onReportAction} onClose={() => (download = undefined)} />

  <NativeSheet analysisScreen="menu" open={menuOpen} title={i18n.t('common.menu')} showHandle={false} onClose={() => (menuOpen = false)}>
    <SheetMenu
      {onLoadError}
      disabled={!menuOpen}
      onFacts={openFactsFromMenu}
      onHistory={openTierB}
      hasHistory={!!report.tierB}
      onHome={backHome}
      onConnect={canConnectHistory ? connectApple : undefined}
      onSignOut={appleConnected && onDisconnectAppleMusic ? disconnectApple : undefined}
    />
  </NativeSheet>

  {#if FactsSheetComponent}
    <FactsSheetComponent
      open={factsOpen}
      {report}
      slide={activeSlide}
      onClose={() => (factsOpen = false)}
      onOpenTierB={openTierB}
    />
  {/if}

  <ReportEntryNotice open={entryOpen} canListen={!!openingPreview} onListen={startPreviews} onDismiss={() => (entryOpen = false)} />
</div>

<style>
  .stage {
    --dock-inset: max(8px, env(safe-area-inset-bottom));
    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
    touch-action: pan-y pinch-zoom;
    min-height: 100dvh;
    padding-bottom: calc(8px + var(--dock-height) + var(--dock-inset));
    overflow-y: clip;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    background-color: transparent;
    color: var(--text-primary);
    transition: color var(--dur-color-bleed) var(--ease-color);
  }

  @media (prefers-reduced-motion: reduce) {
    .stage { transition: none; }
  }

  @media (min-width: 560px) {
    .stage {
      background-color: color-mix(in srgb, var(--bg) 32%, transparent);
      box-shadow:
        0 0 0 1px color-mix(in srgb, var(--text-primary) 10%, transparent),
        0 40px 120px -40px rgba(0, 0, 0, 0.5);
    }
  }

  .thread {
    position: sticky;
    top: 0;
    z-index: 6;
    height: 3px;
    overflow: visible;
  }

  .thread.is-engaged {
    z-index: 9;
  }

  .thread-bar {
    overflow: hidden;
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    transform: scaleY(calc(1 + var(--reveal-engage, 0) * 1.6667));
    transform-origin: 50% 0;
    pointer-events: none;
  }

  .thread-wave {
    position: absolute;
    inset: 100% 0 auto;
    height: 3px;
    display: flex;
    pointer-events: none;
  }

  .thread-wave > span {
    transform: scaleY(0);
    transform-origin: center top;
  }

  .thread.is-revealable {
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
  }

  .thread.is-revealable::after {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 24px;
  }

  @media (pointer: coarse) {
    .thread.is-revealable::after {
      height: 32px;
    }
  }

  .thread-pulse {
    position: absolute;
    top: 50%;
    z-index: 2;
    width: 10px;
    height: 10px;
    margin: -5px 0 0 -5px;
    border-radius: 1px;
    box-shadow:
      0 0 0 1px rgba(255, 255, 255, 0.9),
      0 0 18px 5px currentColor;
    color: rgba(255, 255, 255, 0.7);
    pointer-events: none;
    animation: thread-pulse 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  @keyframes thread-pulse {
    0% {
      opacity: 0;
      transform: scale(0.4);
    }
    20% {
      opacity: 1;
      transform: scale(1.8);
    }
    100% {
      opacity: 0;
      transform: scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .thread-pulse {
      animation: none;
      opacity: 0;
    }
  }

  .thread-line {
    position: absolute;
    inset: 0;
    background: var(--text-primary);
    transform-origin: left center;
    transition: transform var(--dur-chapter) var(--ease-stage);
  }

  .thread-ribbon {
    position: absolute;
    inset: 0;
  }

  .thread-veil {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    transform-origin: right center;
    background: color-mix(in srgb, var(--bg) 55%, transparent);
    transition: transform var(--dur-chapter) var(--ease-stage);
  }

  .thread-marker {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 100%;
    transition: transform var(--dur-chapter) var(--ease-stage);
  }

  .thread-marker::before {
    content: '';
    display: block;
    width: 10px;
    height: 100%;
    background: var(--text-primary);
    box-shadow: 0 0 8px color-mix(in srgb, var(--text-primary) 70%, transparent);
  }

  .chrome {
    --chrome-gutter: clamp(16px, 5vw, 24px);
    --chrome-size: 38px;
    --chrome-gap: 10px;
    display: contents;
  }

  .chrome-left {
    position: absolute;
    top: calc(3px + var(--chrome-inset));
    left: var(--chrome-gutter);
    z-index: 5;
    display: flex;
    align-items: center;
    height: var(--chrome-size);
    max-width: calc(100% - 2 * (var(--chrome-gutter) + var(--chrome-size) + var(--chrome-gap)));
    pointer-events: none;
    transition: opacity 240ms ease;
  }

  .wordmark {
    overflow: hidden;
    font-size: 18px;
    line-height: 1.2;
    color: var(--lg-ink);
    white-space: nowrap;
    text-overflow: ellipsis;
    transition: color var(--glass-ink-fade);
  }

  .chrome-left:global(.is-yielding) {
    opacity: 0;
  }

  .chrome-actions {
    position: sticky;
    top: calc(3px + var(--chrome-inset));
    z-index: 10;
    display: flex;
    flex: none;
    gap: var(--chrome-gap);
    margin: var(--chrome-inset) var(--chrome-gutter) 0 auto;
  }

  .listen {
    position: relative;
    width: var(--chrome-size);
    height: var(--chrome-size);
  }

  .listen.is-held {
    visibility: hidden;
  }

  .listen-toggle {
    position: relative;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--lg-ink);
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    transition:
      var(--glass-color-transition),
      transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .listen-toggle::after {
    content: '';
    position: absolute;
    inset: -5px;
    border-radius: 50%;
  }

  .listen-toggle:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .listen-hint:not(:empty) {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    width: max-content;
    max-width: min(240px, 60vw);
    padding: 7px 12px;
    border-radius: 12px;
    background: var(--bg);
    color: var(--text-primary);
    font: 500 13px/1.4 var(--font-ui);
    pointer-events: none;
  }

  .notice {
    margin: 0 clamp(16px, 5vw, 24px);
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  :global(html):has(.stage[data-scroll-lock='true']) {
    overscroll-behavior-y: none;
    overflow-y: hidden;
  }

  .stage[data-scroll-lock='true'] {
    touch-action: pinch-zoom;
    overscroll-behavior-y: none;
  }

  .canvas {
    position: relative;
    flex: 1;
    display: grid;
    overflow-x: clip;
  }

  .missing-details {
    color: var(--text-secondary);
    font-family: var(--font-ui);
  }

  .missing-details h1 {
    color: var(--text-primary);
    font-size: 24px;
  }

  .slide-frame[data-priming] {
    --glass-color-transition: color 0s;
  }

  .slide-frame {
    grid-area: 1 / 1;
    min-width: 0;
    padding: 0 clamp(16px, 5vw, 24px) 12px;
    will-change: transform;
    transition-property: none;
  }

  .slide-frame[inert] {
    position: absolute;
    inset-inline: 0;
  }

  .slide-palette {
    display: contents;
    color: var(--text-primary);
  }

  @media (min-width: 720px) {
    .stage {
      --stage-max-width: 932px;
      width: calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right));
    }

    .slide-frame {
      align-self: center;
    }

    .slide-frame.has-era {
      align-self: start;
      padding-top: calc(clamp(8px, 50dvh - 24rem, 14dvh) - 2px);
    }

    .slide-frame :global(article.slide) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: clamp(28px, 5vw, 56px);
      align-content: center;
    }
  }

  .dock-bar {
    position: fixed;
    inset: auto 0 0;
    width: inherit;
    max-width: inherit;
    margin-inline: auto;
    z-index: 8;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px clamp(16px, 5vw, 24px) var(--dock-inset);
    pointer-events: none;
  }

  .dock-bar::before {
    content: '';
    position: absolute;
    inset: -20px 0 0;
    z-index: -1;
    background-color: var(--bg);
    mask-image: linear-gradient(transparent, #000c 38px, #000);
    opacity: 0;
  }

  .dock-bar.over-content::before {
    opacity: 1;
  }

  @media (prefers-reduced-motion: no-preference) {
    .dock-bar::before {
      transition: opacity var(--dur-glass-glow-fall), background-color var(--dur-color-bleed) var(--ease-color);
    }
  }

  .dock-pager,
  .dock-menu {
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: var(--dock-width, var(--dock-height));
    height: var(--dock-height);
    border-radius: 999px;
    color: var(--lg-ink);
    text-shadow: 0 1px 3px var(--lg-base);
    pointer-events: auto;
    touch-action: manipulation;
    transition: transform var(--dur-glass-settle) var(--ease-glass-settle), color var(--glass-ink-fade);
  }

  .dock-bar button {
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    touch-action: manipulation;
  }

  .dock-menu {
    margin-inline-start: auto;
  }

  .dock-turn {
    --glass-press-scale: 0.9;
    position: absolute;
    z-index: 1;
    display: grid;
    place-items: center;
    width: var(--dock-height);
    height: var(--dock-height);
    border-radius: 50%;
    color: inherit;
  }

  .dock-prev {
    left: 0;
  }

  .dock-next {
    right: 0;
  }

  .dock-turn[aria-disabled='true'] {
    cursor: default;
    opacity: 0.4;
  }

  .dock-turn::before {
    content: '';
    position: absolute;
    inset: 4px;
    border-radius: 50%;
    background: currentColor;
    opacity: 0;
    transition: opacity var(--dur-glass-glow-fall);
  }

  @media (hover: hover) {
    .dock-turn[aria-disabled='false']:hover::before {
      opacity: 0.09;
    }
  }

  .dock-turn[aria-disabled='false']:active::before {
    opacity: 0.16;
    transition: none;
  }

  .dock-pill:focus-visible,
  .dock-bar button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }

  .dock-pill,
  .dock-cancel {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex: 1;
    min-width: 0;
    height: 100%;
    margin-inline: var(--dock-height);
    gap: 5px;
    border-radius: 999px;
    color: inherit;
  }

  .at-start :is(.dock-pill, .dock-cancel) {
    margin-left: 0;
  }

  .at-end :is(.dock-pill, .dock-cancel) {
    margin-right: 0;
  }

  .dock-pill {
    padding: 1px 12px 0;
  }

  .at-start .dock-pill {
    padding-left: 16px;
  }

  .at-end .dock-pill {
    padding-right: 16px;
  }

  .dock-cancel {
    font: 500 11px/14px var(--font-ui);
  }

  .dock-count {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font: 500 13px/15px var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .dock-current:has(:global(.roll-cell.empty)) {
    margin-inline-start: -1ch;
  }

  @media (prefers-reduced-motion: no-preference) {
    .dock-current {
      transition: margin-inline-start 180ms ease-out;
    }
  }

  .dock-slash {
    opacity: 0.55;
  }

  .dock-total {
    opacity: 0.78;
  }

  .dock-track {
    flex: none;
    width: 100%;
    height: 4px;
    border-radius: 999px;
    overflow: hidden;
    background: color-mix(in srgb, currentColor 22%, transparent);
  }

  .dock-track span {
    display: block;
    height: 100%;
    border-radius: inherit;
    transform-origin: left center;
    background: currentColor;
  }

  @media (prefers-reduced-motion: no-preference) {
    .dock-pill {
      transition: margin 240ms var(--ease-stage), padding 240ms var(--ease-stage);
    }

    .dock-turn {
      animation: show-turn 160ms ease-out;
    }

    .dock-track.is-loading span {
      animation: loading 740ms ease-in-out 150ms alternate infinite;
    }

    .dock-track span {
      transition: transform var(--dur-chapter) var(--ease-stage);
    }
  }

  @keyframes show-turn {
    from { opacity: 0; }
  }

  @keyframes loading {
    to { opacity: 0.4; }
  }

  .sheet-palette {
    display: contents;
  }
</style>
