<script lang="ts">
  import RollingNumber from '../ui/RollingNumber.svelte';
  import { nativeGlassOptics } from '../ui/glass-optics';
  import { ribbonGradient, ribbonPosition } from '../analytics';
  import { analysisSlides } from '../portrait';
  import { resolveSides } from '../report-tracks';
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import { onMount, tick, untrack, type Component } from 'svelte';
  import '../styles/fonts-mono.css';
  import '../styles/liquid-lens-segmented.css';
  import { cubicOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import type { ReplayReport, SlideId, SlidePalette } from '../types';
  import type { ReportAction } from '../metrics';
  import type { DemoVariant } from '../season';
  import type { Navigation } from '../engagement';
  import { interactions, observeReveal } from '../interactions';
  import { watchSwipeHint } from '../motion/swipe-hint';
  import { reportTracker } from '../report-engagement';
  import type { PreviewPlayerController } from '../audio/preview-player';
  import { i18n } from '../i18n/store.svelte';
  import { buildSlidePalette, paletteToCssVars, plainSleeve } from '../color';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { loadFactsSheet, warmReportOverlays } from '../preload';
  import { genreDesign, usesHeavyType } from '../genre-design';
  import { posterEdition } from '../poster/edition';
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
  import { provideLensPool } from '../ui/lens-pool';
  import { DOCK_HEIGHT, DOCK_PROGRESS_WIDTH } from '../ui/dock-optics';
  import { prioritizeFloatingGlass } from '../ui/liquid-glass';
  import { coverReveal, ghostReveal, revealExtent, type RevealItem } from '../ui/cover-reveal';
  import { playThreadWave, type ThreadWaveHandle, type WaveCrest } from '../motion/thread-wave';
  import LanguagePicker from '../ui/LanguagePicker.svelte';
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
    onConnectAppleMusic: () => void;
    onPrepareAppleMusic: () => void;
    onReportAction: (event: ReportAction) => void;
    canConnectHistory?: boolean;
    appleConnected?: boolean;
    onDisconnectAppleMusic?: () => void;
  }

  type TintHandler = (palette: SlidePalette | null) => void;

  function replaceUnavailableCover({ target }: Event) {
    if (target instanceof HTMLImageElement && /^https?:/.test(target.src)) {
      target.src = plainSleeve(effectivePalette.bg);
    }
  }
  type TintSlideProps = { report: ReplayReport; onTintOverride?: TintHandler };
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
    return loader().then((mod) => {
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
    onConnectAppleMusic,
    onPrepareAppleMusic,
    onReportAction,
    canConnectHistory = false,
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  provideLensPool();
  onMount(() => onReportAction('report_ready'));

  onMount(() => {
    void warmReportOverlays().then((module) => {
      if (module) FactsSheetComponent ??= module.default;
    });
  });

  const PLAYER_SLIDES: SlideId[] = ['color-ribbon', 'top-song', 'top-songs', 'artists-albums', 'release-era'];
  const SCRUB_TRAVEL = 68;
  const SCRUB_FADE = 0.4;
  const EXIT_TRAVEL = 40;
  const ENTER_TRAVEL = 14;
  const CATCH_TUNING = { dampingRatio: 1, response: 0.14 };
  const PRELOAD_GAP_MS = 240;
  const PULSE_MS = 900;
  const WAVE_DELAY_MS = 900;
  const WAVE_PULSE_GAP_MS = 400;
  const YIELD_MARGIN_PX = 8;

  let activeIndex = $state(0);
  let pendingNavigation = $state.raw<{ index: number; slide: SlideId; method?: Navigation } | null>(null);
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
  const slideTints = $state<Partial<Record<SlideId, { identity: string; palette: SlidePalette }>>>({});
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
      (slide === 'genre-map' && !report.analysis.territories.groups.length);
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
  const overlayOpen = $derived(factsOpen || menuOpen || entryOpen);
  const reportIdentity = $derived(`${report.source}:${report.year}:${report.summaryCounts.songs}`);
  const activeLabel = $derived(chapterLabel(activeSlide));
  const edition = $derived(posterEdition(report));
  const design = $derived(genreDesign(report.portrait.verdict));
  const heavy = $derived(design ? usesHeavyType(design) : edition === 'modern');

  function chapterLabel(slide: SlideId) {
    return i18n.t(`chapter.${slide}`);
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
        const artwork = report.portrait.pulse.monthly[0]?.topSong?.artwork;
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
    return `${paletteToCssVars(palette)}; --glass-scene: ${palette.bg}`;
  }

  const effectivePalette = $derived(tintedPalette(activeSlide));
  const cssVars = $derived(paletteStyle(effectivePalette));

  const threadGradient = $derived(ribbonGradient(report.colorRibbon));
  const threadProgress = $derived(lastIndex > 0 ? currentIndex / lastIndex : 1);
  const showChromaticThread = $derived(activeSlide !== 'color-ribbon' && threadGradient !== null);
  const threadCovers = $derived<RevealItem[]>(report.colorRibbon.map((stop) => ({ hex: stop.hex, artwork: stop.artworkUrl, end: stop.end })));
  let threadEngaged = $state(false);
  let threadNode = $state<HTMLElement | null>(null);
  let waving = $state(false);
  let chromeLeft = $state<HTMLElement | null>(null);
  let helpButton = $state<HTMLButtonElement>();
  let hintLearned = $state(false);
  let hintReady = $state(false);
  const hintVisible = $derived(hintReady && !hintLearned && activeSlide === 'color-ribbon' && !overlayOpen && !pendingNavigation);

  let wavePlayed = $state(false);
  let waveHandle: ThreadWaveHandle | null = null;

  function engageThread(engaged: boolean) {
    threadEngaged = engaged;
    if (!engaged) return;
    wavePlayed = true;
    waveHandle?.release();
  }

  function runWave(surface: HTMLElement) {
    const wordmark = chromeLeft;
    const help = helpButton;
    let wordmarkBounds: DOMRect | undefined;
    let helpBounds: DOMRect | undefined;
    const measure = () => {
      wordmarkBounds = wordmark?.getBoundingClientRect();
      helpBounds = help?.getBoundingClientRect();
    };
    measure();
    const observer = new ResizeObserver(measure);
    window.addEventListener('resize', measure);
    if (wordmark) observer.observe(wordmark);
    if (help) observer.observe(help);
    window.addEventListener('scroll', measure, { passive: true });
    const peek = (crest: WaveCrest | null) => {
      if (!threadNode) return;
      const live = crest && crest.strength > 0 ? crest : null;
      ghostReveal(threadNode, live);
      const covers = live && !threadEngaged ? revealExtent(threadNode) : null;
      const overlaps = (bounds?: DOMRect) => Boolean(bounds && covers && covers.bottom > bounds.top
        && covers.right > bounds.left - YIELD_MARGIN_PX && covers.left < bounds.right + YIELD_MARGIN_PX);
      wordmark?.classList.toggle('is-yielding', overlaps(wordmarkBounds));
      if (overlaps(helpBounds)) waveHandle?.release();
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
    void preloadSlide(slides[currentIndex + 1]);
    void preloadSlide(slides[currentIndex - 1]);
  });

  $effect(() => {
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
    hintLearned = false;
    hintReady = false;
    waving = false;
  });

  $effect(() => () => {
    navigation += 1;
    pendingNavigation = null;
    player.stop();
    catchRig.destroy();
    releaseMotion();
  });

  $effect(() => {
    void reportIdentity;
    if (activeSlide !== 'color-ribbon' || !slideComponents[activeSlide] || !lastIndex || entryOpen || hintLearned || hintReady) return;
    return watchSwipeHint(document, () => (hintReady = true));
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

  $effect(() => {
    const next = pendingNavigation;
    if (!next || dragging || !slideComponents[next.slide]) return;
    untrack(() => goTo(next.index, next.method));
  });

  function goTo(index: number, method?: Navigation, velocity?: FramePose) {
    const target = Math.max(0, Math.min(lastIndex, index));
    const slide = slides[target];
    if (dragging) restFrame(releaseFrame(0));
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
    if (method) interactions()?.navigate(slide, method);
    if (PLAYER_SLIDES.includes(activeSlide)) player.stop();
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
      onSwipe: () => (hintLearned = true),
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
    if (!source || nativeGlassOptics()) return;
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

  function setTintFor(slide: SlideId): TintHandler {
    const identity = reportIdentity;
    return (palette) => {
      if (identity !== reportIdentity) return;
      if (palette) slideTints[slide] = { identity, palette };
      else delete slideTints[slide];
    };
  }
  const openFacts = () => void showFacts();
</script>

<svelte:window onkeydown={handleKeydown} />

<AmbientMesh palette={effectivePalette} {reducedMotion} />

<div class="stage" data-scroll-lock={slideFitsViewport && !overlayOpen} data-surface={effectivePalette.isDark ? 'dark' : 'light'} data-edition={edition} data-genre={design?.treatment} data-heavy={heavy || undefined} data-reveal-bounds style={cssVars} {@attach trackPress} {@attach stageGestures}>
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
      cellRadius: 0,
      disabled: !showChromaticThread,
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

  <header class="chrome">
    <div class="chrome-left" bind:this={chromeLeft}>
      <span class="wordmark"><Wordmark /></span>
    </div>
    <button
      data-action="facts-open"
      type="button"
      class="method"
      bind:this={helpButton}
      aria-label={`${i18n.t('coverage.button')}, ${activeLabel}`}
      aria-haspopup="dialog"
      data-interactive
      onclick={openFacts}
    >
      <GlassLens backdrop="floating" />
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M6.5 6.7a3.5 3.5 0 1 1 5.3 3c-1.2.7-1.8 1.2-1.8 2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        <circle cx="10" cy="15.8" r="1.1" fill="currentColor" />
      </svg>
    </button>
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
                <ActiveSlideComponent {report} {player} onOpenFacts={openFacts} {onTintOverride} />
              {:else}
                <ActiveSlideComponent {report} {onTintOverride} />
              {/if}
            {:else if slideId === 'identity'}
              <ActiveSlideComponent {report} onOpenFacts={openFacts} {onTintOverride} />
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

  <nav class="dock-bar" {@attach dockOptics} aria-label={i18n.t('common.reportControls')}>
    {#if hintVisible}
      <div
        class="swipe-hint"
        role="status"
        out:fade={{ duration: reducedMotion ? 0 : 160, easing: cubicOut }}
        use:observeReveal={'swipe-hint'}
      >
        <GlassLens backdrop="floating" />
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m10 5-7 7 7 7M3 12h18" />
        </svg>
        {i18n.t('slide01.nextHint')}
      </div>
    {/if}
    <div
      class="dock-pill"
      data-interactive
      dir="ltr"
      role="progressbar"
      aria-label={i18n.t('common.readingProgress')}
      aria-valuemin={1}
      aria-valuemax={slides.length}
      aria-valuenow={currentIndex + 1}
      aria-valuetext={`${currentIndex + 1} / ${slides.length}, ${activeLabel}`}
      style:--dock-width="{DOCK_PROGRESS_WIDTH}px"
      style:--dock-height="{DOCK_HEIGHT}px"
    >
      <GlassLens backdrop="floating" refractive />
      <span class="dock-count">
        <span class="dock-current"><RollingNumber value={currentIndex + 1} columns={String(slides.length).length} /></span>
        <span class="dock-slash">/</span>
        <span class="dock-total"><RollingNumber value={slides.length} /></span>
      </span>
      <span class="dock-track" class:is-loading={!!pendingNavigation} aria-hidden="true">
        <span style:transform={`scaleX(${(requestedIndex + 1) / slides.length})`}></span>
      </span>
    </div>
    <button
      data-action="menu-open"
      type="button"
      class="dock-menu"
      style:--dock-width="{DOCK_HEIGHT}px"
      style:--dock-height="{DOCK_HEIGHT}px"
      aria-label={i18n.t('common.menu')}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      onclick={() => (menuOpen = true)}
    >
      <GlassLens backdrop="floating" refractive />
      <svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true">
        <path d="M4 9h16M4 15h16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />
      </svg>
    </button>
  </nav>
</div>

<div class="sheet-palette" data-surface={effectivePalette.isDark ? 'dark' : 'light'} style={cssVars}>
  <NativeSheet analysisScreen="menu" open={menuOpen} title={i18n.t('common.menu')} onClose={() => (menuOpen = false)}>
    <div class="group">
      <LanguagePicker />
    </div>

    <ul class="group group-spaced">
      <li>
        <button data-action="facts-open" type="button" class="option" aria-haspopup="dialog" onclick={openFactsFromMenu}>
          <span class="option-title">{i18n.t('common.howItWorks')}</span>
          {@render chevron()}
        </button>
      </li>
      <li>
        <button data-action="history-open" type="button" class="option" aria-haspopup="dialog" onclick={openTierB}>
          <span class="option-title">{i18n.t(report.tierB ? 'facts.manageAction' : 'tierB.title')}</span>
          {@render chevron()}
        </button>
      </li>
    </ul>

    <ul class="group group-spaced">
      <li>
        <button data-action="home" type="button" class="option" onclick={backHome}>
          <span class="option-title">{i18n.t('common.home')}</span>
          {@render chevron()}
        </button>
      </li>
      {#if canConnectHistory}
        <li>
          <button data-action="connect" type="button" class="option" onclick={onConnectAppleMusic}>
            <span class="option-title">{i18n.t('tierB.connect')}</span>
            {@render chevron()}
          </button>
        </li>
      {/if}
      {#if appleConnected && onDisconnectAppleMusic}
        <li>
          <button data-action="sign-out" type="button" class="option option-destructive" onclick={disconnectApple}>
            <span class="option-title">{i18n.t('common.signOut')}</span>
          </button>
        </li>
      {/if}
    </ul>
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

  <ReportEntryNotice open={entryOpen} onDismiss={() => (entryOpen = false)} />
</div>

{#snippet chevron()}
  <svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<style>
  .stage {
    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
    touch-action: pan-y pinch-zoom;
    min-height: 100dvh;
    overflow-y: clip;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    background-color: transparent;
    color: var(--text-primary);
    transition: color var(--dur-color-bleed) var(--ease-color);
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
    height: 20px;
  }

  @media (pointer: coarse) {
    .thread.is-revealable::after {
      height: 32px;
    }
  }

  .thread.is-revealable.is-engaged::after {
    height: calc(100% + var(--reveal-reach, 56px) + 28px);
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
    --chrome-inset: max(3px, env(safe-area-inset-top));
    --help-size: 38px;
    display: contents;
  }

  .chrome-left {
    position: absolute;
    top: calc(3px + var(--chrome-inset));
    left: var(--chrome-gutter);
    z-index: 5;
    display: flex;
    align-items: center;
    height: var(--help-size);
    max-width: calc(100% - 2 * var(--chrome-gutter) - var(--help-size) - 8px);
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

  .method {
    --glass-press-scale: 1.1;
    position: sticky;
    top: calc(3px + var(--chrome-inset));
    z-index: 10;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    flex: none;
    width: var(--help-size);
    height: var(--help-size);
    margin: var(--chrome-inset) var(--chrome-gutter) 3px auto;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--lg-ink);
    cursor: pointer;
    pointer-events: auto;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 240ms ease,
      var(--glass-color-transition),
      transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .method:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .chrome-left:global(.is-yielding) {
    opacity: 0;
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
    padding: 2px clamp(16px, 5vw, 24px) 12px;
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
      padding-top: clamp(8px, 50dvh - 24rem, 14dvh);
    }

    .slide-frame :global(article.slide) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: clamp(28px, 5vw, 56px);
      align-content: center;
    }
  }

  .swipe-hint {
    isolation: isolate;
    border-radius: var(--radius-pill, 999px);
    position: absolute;
    inset-inline-start: 50%;
    bottom: calc(100% + 2px);
    translate: -50% 0;
    display: flex;
    align-items: center;
    gap: 8px;
    width: max-content;
    max-width: calc(100% - 32px);
    padding: 9px 16px;
    color: var(--lg-ink);
    font: 550 13px/18px var(--font-ui);
    pointer-events: none;
  }

  .swipe-hint svg {
    flex: none;
  }

  @media (max-height: 800px), (max-width: 359px) {
    .dock-pill {
      order: -1;
    }

    .swipe-hint {
      position: relative;
      inset: auto;
      translate: none;
      justify-content: center;
      min-width: 0;
      margin-inline: 6px;
      gap: 5px;
      padding: 5px 8px;
      font-size: 12px;
      line-height: 15px;
      text-align: center;
      text-wrap: balance;
    }
  }

  .stage:has(:global([data-action="player-expand"][aria-expanded="true"])) .swipe-hint {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: no-preference) {
    .swipe-hint {
      animation: hint-in 320ms cubic-bezier(.22, .68, .18, 1) backwards;
    }

    .swipe-hint svg {
      animation: hint-left 1.5s cubic-bezier(.32, .72, 0, 1) infinite;
    }
  }

  @keyframes hint-in {
    from { opacity: 0; transform: translateY(5px); }
  }

  @keyframes hint-left {
    0%, 85%, 100% { transform: translateX(1px); }
    42% { transform: translateX(-4px); }
  }

  .dock-bar {
    position: sticky;
    bottom: 0;
    z-index: 8;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px clamp(16px, 5vw, 24px) max(8px, env(safe-area-inset-bottom));
    pointer-events: none;
  }

  .dock-pill,
  .dock-menu {
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    flex: none;
    width: var(--dock-width);
    height: var(--dock-height);
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--lg-ink);
    text-shadow: 0 1px 3px var(--lg-base);
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
    transition: transform var(--dur-glass-settle) var(--ease-glass-settle), color var(--glass-ink-fade);
  }

  @media (prefers-reduced-motion: no-preference) {
    .dock-menu:active {
      transform: scale(1.055);
      transition: transform var(--dur-glass-rise) var(--ease-glass-rise);
    }

    .dock-track.is-loading span {
      animation: loading 740ms ease-in-out 150ms alternate infinite;
    }

    .dock-track span {
      transition: transform var(--dur-chapter) var(--ease-stage);
    }
  }

  @keyframes loading {
    to { opacity: 0.4; }
  }

  .dock-track {
    width: 44px;
    height: 5px;
    border-radius: 999px;
    background: color-mix(in srgb, currentColor 22%, transparent);
  }

  .dock-track span {
    display: block;
    height: 100%;
    border-radius: inherit;
    transform-origin: left center;
    background: currentColor;
  }

  .dock-pill {
    cursor: default;
  }

  .dock-count {
    min-width: 3.5em;
    justify-content: flex-end;
    font-family: var(--font-ui);
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-size: 12px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .dock-slash {
    opacity: 0.55;
  }

  .dock-total {
    opacity: 0.78;
  }

  .dock-menu:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .sheet-palette {
    display: contents;
  }

  .group {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
  }

  [data-surface='light'] .group {
    background: rgba(255, 255, 255, 0.32);
  }

  .group-spaced {
    margin-top: 16px;
  }

  .option {
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 48px;
    padding: 10px 16px;
    border: 0;
    background: transparent;
    text-align: left;
    font-family: var(--font-ui);
    font-size: 15px;
    color: var(--lg-ink);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms ease;
  }

  .option:hover,
  .option:focus-visible {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    outline: none;
  }

  .option:active {
    background-color: color-mix(in srgb, var(--text-primary) 12%, transparent);
    transition-duration: 0ms;
  }

  .option-title {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .option-destructive .option-title {
    text-align: center;
  }

  .chevron {
    flex-shrink: 0;
    margin-left: -4px;
    color: color-mix(in srgb, currentColor 55%, transparent);
  }
</style>
