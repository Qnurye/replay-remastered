<script lang="ts">
  import { filterCharts, playThresholds } from '../analytics';
  import { analysisSlides } from '../portrait';
  import PlayCountFilter from './PlayCountFilter.svelte';
  import AnalysisTracks from './AnalysisTracks.svelte';
  import { fitReading } from '../ui/reading-layout';
  import ReadingText from '../ui/ReadingText.svelte';
  import { onMount, tick, untrack, type Component } from 'svelte';
  import '../styles/fonts-mono.css';
  import '../styles/liquid-lens-segmented.css';
  import { cubicOut, expoOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import type { TransitionConfig } from 'svelte/transition';
  import type { ReplayReport, SlideId, SlidePalette } from '../types';
  import type { ReportAction } from '../metrics';
  import { OVERVIEW_TRACKS, type DemoVariant } from '../season';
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
  import {
    attachStageGestures,
    blendPose,
    framePose,
    observeReducedMotion,
    pageScrollsVertically,
    poseStyle,
    RESTING_POSE,
    seizeFrame,
    type FramePose,
  } from '../motion/transition';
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
  import DockGlass from '../ui/DockGlass.svelte';
  import { DOCK_HEIGHT, DOCK_PROGRESS_WIDTH, trackDock } from '../ui/dock-optics';
  import { glassLighting, liquidGlass, prioritizeFloatingGlass } from '../ui/liquid-glass';
  import { coverReveal, ghostReveal, revealExtent, type RevealItem } from '../ui/cover-reveal';
  import { playThreadWave, type ThreadWaveHandle, type WaveCrest } from '../motion/thread-wave';
  import LanguagePicker from '../ui/LanguagePicker.svelte';
  import Slide01ColorRibbon from './slides/Slide01ColorRibbon.svelte';

  interface Props {
    report: ReplayReport;
    demoVariant?: DemoVariant;
    warning?: { kind: 'outdated-year'; reportedYear: number; expectedYear: number; message: string };
    sparseNotice?: string;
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
    'year-pulse': () => import('./slides/SlideYearPulse.svelte'),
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
    void loader().then((mod) => {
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
    sparseNotice,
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

  onMount(() => onReportAction('report_ready'));

  onMount(() => {
    void warmReportOverlays().then((module) => {
      if (module) FactsSheetComponent ??= module.default;
    });
  });

  const PLAYER_SLIDES: SlideId[] = ['color-ribbon', 'top-song', 'top-songs', 'artists-albums', 'release-era'];
  const COMMIT_MS = 440;
  const SCRUB_TRAVEL = 68;
  const EXIT_TRAVEL = 40;
  const ENTER_TRAVEL = 14;
  const PULSE_MS = 900;
  const BOOST_TAIL_MS = 120;
  const WAVE_DELAY_MS = 900;
  const WAVE_PULSE_GAP_MS = 400;
  const YIELD_MARGIN_PX = 8;

  let activeIndex = $state(0);
  let pendingNavigation = $state.raw<{ index: number; slide: SlideId; method?: Navigation } | null>(null);
  let direction = $state<-1 | 1>(1);
  let dragProgress = $state(0);
  let slideFitsViewport = $state(false);
  let dragging = $state(false);
  let grip = $state.raw<FramePose>(RESTING_POSE);
  const leavingFrames = new WeakSet<Element>();
  const slideTints = $state<Partial<Record<SlideId, { identity: string; palette: SlidePalette }>>>({});
  let factsOpen = $state(false);
  let entryOpen = $state(entryNoticeDue());
  let menuOpen = $state(false);
  let chaptersOpen = $state(false);
  let tracksOpen = $state(false);
  let minimum = $state(1);
  const thresholds = $derived(report.tierB ? playThresholds(report.analysis.tracks) : []);
  const filtered = $derived(filterCharts(report, minimum, i18n.locale));

  function changeMinimum(value: number) {
    if (activeSlide === 'release-era') player.stop();
    minimum = value;
  }
  let reducedMotion = $state(false);
  let pulses = $state<(RibbonPulseEvent & { id: number })[]>([]);
  let navigation = 0;
  let lastPulseAt = -Infinity;
  let turnBoost: { release: () => void; timer: ReturnType<typeof setTimeout> } | null = null;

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
  const showFilter = $derived(analysisSlides.includes(activeSlide) &&
    (thresholds.length > 0 || report.analysis.tracks.length > OVERVIEW_TRACKS));
  const missingDetails = $derived(
    (activeSlide === 'new-vs-old' && !filtered.analysis.split.current.length && filtered.analysis.age.dated.length < 2) ||
    (activeSlide === 'composers' && !filtered.composers.coveredCount) ||
    (activeSlide === 'genre-map' && !filtered.analysis.territories.groups.length)
  );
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
  const notice = $derived(warning?.message ?? sparseNotice);
  const overlayOpen = $derived(factsOpen || menuOpen || chaptersOpen || tracksOpen || entryOpen);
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
      case 'release-era':
        return filtered.releaseEra.palette;
      case 'new-vs-old':
        return filtered.newVsOld.palette;
      case 'composers':
        return filtered.composers.palette;
      case 'genre-map':
        return filtered.genreMap.palette;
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

  const activeTint = $derived(slideTints[activeSlide]);
  const effectivePalette = $derived(activeTint?.identity === reportIdentity ? activeTint.palette : paletteFor(activeSlide));
  const cssVars = $derived(`${paletteToCssVars(effectivePalette)}; --glass-scene: ${effectivePalette.bg}`);

  const threadGradient = $derived.by(() => {
    const stops = report.colorRibbon;
    if (stops.length === 0) return null;
    const step = 100 / stops.length;
    return `linear-gradient(to right, ${stops
      .map((stop, index) => `${stop.hex} ${(index * step).toFixed(3)}% ${((index + 1) * step).toFixed(3)}%`)
      .join(', ')})`;
  });
  const threadProgress = $derived(lastIndex > 0 ? currentIndex / lastIndex : 1);
  const showChromaticThread = $derived(activeSlide !== 'color-ribbon' && threadGradient !== null);
  const threadCovers = $derived<RevealItem[]>(report.colorRibbon.map((stop) => ({ hex: stop.hex, artwork: stop.artworkUrl })));
  let threadEngaged = $state(false);
  let content = $state<HTMLElement>();
  let mesh = $state<ReturnType<typeof AmbientMesh>>();
  let threadNode = $state<HTMLElement | null>(null);
  let waving = $state(false);
  let chromeLeft = $state<HTMLElement | null>(null);
  let chromeYield = $state(false);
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

  function yieldChrome(covers: { left: number; right: number; bottom: number } | null) {
    const intersects = (element?: HTMLElement | null) => {
      if (!element || !covers) return false;
      const bounds = element.getBoundingClientRect();
      return covers.bottom > bounds.top && covers.right > bounds.left - YIELD_MARGIN_PX
        && covers.left < bounds.right + YIELD_MARGIN_PX;
    };
    chromeYield = intersects(chromeLeft);
    if (intersects(helpButton)) waveHandle?.release();
  }

  function runWave(surface: HTMLElement) {
    const peek = (crest: WaveCrest | null) => {
      if (!threadNode) return;
      const live = crest && crest.strength > 0 ? crest : null;
      ghostReveal(threadNode, live);
      yieldChrome(live && !threadEngaged ? revealExtent(threadNode) : null);
    };
    const handle = playThreadWave(surface, { onCrest: peek, onEnd: () => (waving = false) });
    waveHandle = handle;
    return () => {
      handle.stop();
      peek(null);
      if (waveHandle === handle) waveHandle = null;
    };
  }

  $effect(() => {
    if (currentIndex !== 1 || !showChromaticThread || reducedMotion || threadEngaged || wavePlayed || overlayOpen || dragging || pendingNavigation) return;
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
    else if (dragging || overlayOpen || currentIndex !== 1) waveHandle?.release();
  });

  const frameStyle = $derived(
    dragging
      ? `${poseStyle({ x: grip.x + dragProgress * SCRUB_TRAVEL, opacity: 1 - Math.abs(dragProgress) * 0.4 })}; transition: none; --caught-opacity: ${grip.opacity};`
      : '',
  );

  $effect(() => {
    preloadSlide(slides[currentIndex]);
    preloadSlide(slides[currentIndex + 1]);
    preloadSlide(slides[currentIndex - 1]);
    for (const slide of slides) preloadSlide(slide);
  });

  $effect(() => {
    void reportIdentity;
    activeIndex = 0;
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
    releaseTurnBoost();
  });

  $effect(() => {
    void reportIdentity;
    if (activeSlide !== 'color-ribbon' || !slideComponents[activeSlide] || !lastIndex || entryOpen || hintLearned || hintReady) return;
    return watchSwipeHint(document, () => (hintReady = true));
  });

  $effect(() => () => syncThemeColor(DEFAULT_THEME_COLOR, true));

  $effect(() => {
    if (dragging && !reducedMotion) return boostSlideMotion();
  });

  function boostSlideMotion() {
    const release = acquireProMotionBoost();
    const restoreLighting = prioritizeFloatingGlass();
    return () => {
      release();
      restoreLighting();
    };
  }

  function releaseTurnBoost() {
    if (!turnBoost) return;
    clearTimeout(turnBoost.timer);
    turnBoost.release();
    turnBoost = null;
  }

  function boostTurn() {
    releaseTurnBoost();
    if (reducedMotion) return;
    turnBoost = { release: boostSlideMotion(), timer: setTimeout(releaseTurnBoost, COMMIT_MS + BOOST_TAIL_MS) };
  }

  $effect(() => {
    const next = pendingNavigation;
    if (!next || dragging || !slideComponents[next.slide]) return;
    untrack(() => goTo(next.index, next.method));
  });

  function goTo(index: number, method?: Navigation) {
    const target = Math.max(0, Math.min(lastIndex, index));
    const slide = slides[target];
    chaptersOpen = false;
    dragging = false;
    dragProgress = 0;
    if (currentIndex > 0 || target !== 1) {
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
    boostTurn();
    direction = target > currentIndex ? 1 : -1;
    const outgoing = captureOutgoingHero();
    const turn = ++navigation;
    activeIndex = target;
    void tick().then(() =>
      requestAnimationFrame(() => {
        if (turn !== navigation) return;
        runCoverTransition(outgoing);
        if (dragging) carryCoverWithFrame();
      }),
    );
  }

  function measureSlide() {
    slideFitsViewport = !pageScrollsVertically();
  }

  $effect(() => {
    void activeSlide;
    if (window.scrollY !== 0) window.scrollTo({ top: 0, behavior: 'instant' });
    const frame = requestAnimationFrame(measureSlide);
    return () => cancelAnimationFrame(frame);
  });

  const step = (delta: -1 | 1, method: Navigation) => goTo(requestedIndex + delta, method);
  const canStep = (delta: -1 | 1) => (delta === 1 ? requestedIndex < lastIndex : requestedIndex > 0);

  function stageGestures(node: HTMLElement) {
    const observer = new ResizeObserver(measureSlide);
    observer.observe(node);
    const gesture = attachStageGestures(node, {
      isVerticallyScrollable: () => !slideFitsViewport,
      canStep,
      isBlocked: () => overlayOpen,
      onProgress: (progress) => {
        if (!dragging && progress !== 0) {
          grip = holdActiveFrame();
          dragging = true;
        }
        dragProgress = progress;
      },
      onSwipe: () => (hintLearned = true),
      onCommit: (delta) => step(delta, 'swipe'),
      onCancel: () => {
        dragging = false;
        dragProgress = 0;
      },
      onTapEdge: (delta) => step(delta, 'edge'),
    });
    return () => {
      observer.disconnect();
      gesture.destroy();
    };
  }

  function holdActiveFrame() {
    const frame = content?.querySelector<HTMLElement>(':scope > .slide-frame:not([inert])');
    carryCoverWithFrame();
    return frame && !reducedMotion ? seizeFrame(frame) : RESTING_POSE;
  }

  function primeGlass(node: HTMLElement) {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => delete node.dataset.priming);
    });
    return () => cancelAnimationFrame(frame);
  }

  function enterSlide(node: HTMLElement): TransitionConfig {
    const resumed = leavingFrames.delete(node);
    if (reducedMotion) return { duration: 0 };
    const from = resumed ? framePose(node) : { x: direction * ENTER_TRAVEL, opacity: 0 };
    return { duration: COMMIT_MS, easing: expoOut, css: (t) => poseStyle(blendPose(from, RESTING_POSE, t)) };
  }

  function exitSlide(node: HTMLElement) {
    leavingFrames.add(node);
    return (): TransitionConfig => {
      if (reducedMotion) return { duration: 0 };
      const from = framePose(node);
      const to = { x: -direction * Math.max(EXIT_TRAVEL, -direction * from.x + ENTER_TRAVEL), opacity: 0 };
      return { duration: COMMIT_MS, easing: expoOut, css: (t) => poseStyle(blendPose(to, from, t)) };
    };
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

  function selectChapter(index: number) {
    chaptersOpen = false;
    goTo(index, 'chapters');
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
  const pad = (value: number) => String(value).padStart(2, '0');
</script>

<svelte:window onresize={measureSlide} onkeydown={handleKeydown} />

<AmbientMesh bind:this={mesh} palette={effectivePalette} {reducedMotion} />

<div class="stage" data-scroll-lock={slideFitsViewport && !overlayOpen} data-surface={effectivePalette.isDark ? 'dark' : 'light'} data-edition={edition} data-genre={design?.treatment} data-heavy={heavy || undefined} data-reveal-bounds style={cssVars} {@attach trackPress} {@attach stageGestures}>
  <div
    class="thread"
    data-gesture="thread"
    class:is-revealable={showChromaticThread}
    class:is-engaged={threadEngaged}
    role="progressbar"
    aria-label={i18n.t('common.chapters')}
    aria-valuemin={1}
    aria-valuemax={slides.length}
    aria-valuenow={currentIndex + 1}
    {@attach registerRibbonTrack}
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
    {#snippet threadFill()}
      <span class="thread-ribbon" style={`background: ${threadGradient}`}></span>
      <span class="thread-veil" style={`left: ${(threadProgress * 100).toFixed(2)}%`}></span>
      <span class="thread-marker" style={`left: clamp(5px, ${(threadProgress * 100).toFixed(2)}%, calc(100% - 5px))`}></span>
    {/snippet}
    <span class="thread-bar">
      {#if showChromaticThread}
        {@render threadFill()}
      {:else}
        <span class="thread-line" style={`transform: scaleX(${((currentIndex + 1) / slides.length).toFixed(4)})`}></span>
      {/if}
    </span>
    {#if waving && showChromaticThread}
      <span class="thread-wave" aria-hidden="true" {@attach runWave}>
        {@render threadFill()}
      </span>
    {/if}
    {#each pulses as pulse (pulse.id)}
      <span
        class="thread-pulse"
        style={`left: ${(((pulse.index + 0.5) / pulse.total) * 100).toFixed(3)}%; background: ${pulse.hex ?? 'var(--text-primary)'}`}
        aria-hidden="true"
      ></span>
    {/each}
  </div>

  <header class="chrome">
    <div class="chrome-left" class:with-filter={showFilter} class:is-yielding={chromeYield} bind:this={chromeLeft}>
      {#if showFilter}
        <PlayCountFilter
          history={report.tierB} options={thresholds} {minimum} count={filtered.analysis.tracks.length}
          onChange={changeMinimum} onOpen={() => (tracksOpen = true)}
        />
      {:else}
        <span class="wordmark">{i18n.t('app.title')}</span>
      {/if}
    </div>
    <button
      data-action="facts-open"
      type="button"
      class="method"
      bind:this={helpButton}
      aria-label={`${i18n.t('coverage.button')}, ${activeLabel}`}
      aria-haspopup="dialog"
      data-interactive
      use:liquidGlass={{ variant: 'pill', backdrop: 'floating' }}
      onclick={openFacts}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M6.5 6.7a3.5 3.5 0 1 1 5.3 3c-1.2.7-1.8 1.2-1.8 2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        <circle cx="10" cy="15.8" r="1.1" fill="currentColor" />
      </svg>
    </button>
  </header>

  {#if notice && currentIndex === 0}
    <p class="notice" role="status" {@attach node => fitReading(node, i18n.locale)}><ReadingText text={notice} /></p>
  {/if}

  <main bind:this={content} class="canvas" aria-label={activeLabel} aria-busy={!!pendingNavigation} onerrorcapture={replaceUnavailableCover}>
    {#key activeSlide}
      {@const slideId = untrack(() => activeSlide)}
      {@const ActiveSlideComponent = slideComponents[slideId]}
      <div class="slide-frame" data-priming {@attach primeGlass} class:catching={dragging && grip.opacity < 1} class:has-era={slideId === 'release-era'} style={frameStyle} in:enterSlide out:exitSlide onintroend={measureSlide}>
        {#if ActiveSlideComponent}
          {@const onTintOverride = setTintFor(slideId)}
          {#if slideId === 'color-ribbon' || slideId === 'top-song' || slideId === 'top-songs' || slideId === 'artists-albums'}
            <ActiveSlideComponent {report} {player} {onTintOverride} />
          {:else if analysisSlides.includes(slideId)}
            {#key minimum}
              {#if missingDetails}
                <section class="missing-details">
                  <h1>{i18n.t(`chapter.${slideId}`)}</h1>
                  <p>{i18n.t('analysis.missing')}</p>
                </section>
              {:else if slideId === 'release-era'}
                <ActiveSlideComponent report={filtered} {player} onOpenFacts={openFacts} {onTintOverride} />
              {:else}
                <ActiveSlideComponent report={filtered} {onTintOverride} />
              {/if}
            {/key}
          {:else if slideId === 'identity'}
            <ActiveSlideComponent report={filtered} onOpenFacts={openFacts} {onTintOverride} />
          {:else if slideId === 'share-poster'}
            <ActiveSlideComponent
              report={filtered}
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
    {/key}
  </main>

  <nav
    class="dock-bar"
    aria-label={i18n.t('common.chapters')}
    {@attach node => content && mesh && !overlayOpen ? trackDock(node, content, mesh.backgroundLayers()) : undefined}
  >
    {#if hintVisible}
      <div
        class="swipe-hint"
        role="status"
        out:fade={{ duration: reducedMotion ? 0 : 160, easing: cubicOut }}
        use:liquidGlass={{ variant: 'pill' }}
        use:observeReveal={'swipe-hint'}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m10 5-7 7 7 7M3 12h18" />
        </svg>
        {i18n.t('slide01.nextHint')}
      </div>
    {/if}
    <button
      data-action="chapters-open"
      type="button"
      class="dock-pill tabular"
      {@attach node => glassLighting(node, 'floating')}
      aria-haspopup="dialog"
      aria-expanded={chaptersOpen}
      aria-label={`${i18n.t('common.chapters')}, ${currentIndex + 1} / ${slides.length}, ${activeLabel}`}
      onclick={() => (chaptersOpen = true)}
    >
      <DockGlass width={DOCK_PROGRESS_WIDTH}>
        <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
          <path d="M2 4h.25M6 4h10M2 9h.25M6 9h10M2 14h.25M6 14h10" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
        </svg>
        <span class="dock-track" class:is-loading={!!pendingNavigation} aria-hidden="true">
          <span style:width={`${100 * (requestedIndex + 1) / slides.length}%`}></span>
        </span>
        <span class="dock-count">
          <span class="dock-current">{pad(currentIndex + 1)}</span>
          <span class="dock-slash" aria-hidden="true">/</span>
          <span class="dock-total">{pad(slides.length)}</span>
        </span>
      </DockGlass>
    </button>
    <button
      data-action="menu-open"
      type="button"
      class="dock-menu"
      {@attach node => glassLighting(node, 'floating')}
      aria-label={i18n.t('common.menu')}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      onclick={() => (menuOpen = true)}
    >
      <DockGlass width={DOCK_HEIGHT}>
        <svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true">
          <path d="M4 9h16M4 15h16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />
        </svg>
      </DockGlass>
    </button>
  </nav>
</div>

{#snippet checkmark()}
  <svg class="check" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<div class="sheet-palette" data-surface={effectivePalette.isDark ? 'dark' : 'light'} style={cssVars}>
  {#if showFilter}
    <AnalysisTracks open={tracksOpen} report={filtered} slide={activeSlide} {minimum} onClose={() => (tracksOpen = false)} />
  {/if}

  <NativeSheet analysisScreen="chapters" open={chaptersOpen} title={i18n.t('common.chapters')} tint={62} blur={14} onClose={() => (chaptersOpen = false)}>
    <ol class="group">
      {#each slides as slide, index (slide)}
        <li>
          <button
            data-action="chapter-select"
            type="button"
            class="option"
            aria-current={index === currentIndex ? 'step' : undefined}
            onclick={() => selectChapter(index)}
          >
            <span class="option-index tabular">{pad(index + 1)}</span>
            <span class="option-title">{chapterLabel(slide)}</span>
            {#if index === currentIndex}
              {@render checkmark()}
            {/if}
          </button>
        </li>
      {/each}
    </ol>
  </NativeSheet>

  <NativeSheet analysisScreen="menu" open={menuOpen} title={i18n.t('common.menu')} tint={62} blur={14} onClose={() => (menuOpen = false)}>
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
      report={filtered}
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
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    transform: scaleY(calc(1 + var(--reveal-engage, 0) * 1.6667));
    transform-origin: 50% 0;
    pointer-events: none;
  }

  .thread-wave {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 1;
    height: 12px;
    clip-path: inset(0 0 calc(100% - 3px) 0);
    pointer-events: none;
  }

  .thread-wave::after {
    --glint: calc(var(--wave-lift, 0) * 0.26);
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to right,
      transparent calc(var(--wave-x, -200px) - var(--wave-spread, 20px) * 3),
      rgb(255 255 255 / calc(var(--glint) * 0.135)) calc(var(--wave-x, -200px) - var(--wave-spread, 20px) * 2),
      rgb(255 255 255 / calc(var(--glint) * 0.607)) calc(var(--wave-x, -200px) - var(--wave-spread, 20px)),
      rgb(255 255 255 / var(--glint)) var(--wave-x, -200px),
      rgb(255 255 255 / calc(var(--glint) * 0.607)) calc(var(--wave-x, -200px) + var(--wave-spread, 20px)),
      rgb(255 255 255 / calc(var(--glint) * 0.135)) calc(var(--wave-x, -200px) + var(--wave-spread, 20px) * 2),
      transparent calc(var(--wave-x, -200px) + var(--wave-spread, 20px) * 3)
    );
    mix-blend-mode: screen;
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
    right: 0;
    bottom: 0;
    background: color-mix(in srgb, var(--bg) 55%, transparent);
    transition: left var(--dur-chapter) var(--ease-stage);
  }

  .thread-marker {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 10px;
    margin-left: -5px;
    background: var(--text-primary);
    box-shadow: 0 0 8px color-mix(in srgb, var(--text-primary) 70%, transparent);
    transition: left var(--dur-chapter) var(--ease-stage);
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

  .chrome-left.with-filter {
    z-index: 10;
    pointer-events: auto;
    right: calc(var(--chrome-gutter) + var(--help-size) + 8px);
  }

  .wordmark {
    overflow: hidden;
    padding-inline-end: 0.08em;
    font-family: var(--font-wordmark);
    font-style: italic;
    font-size: 19px;
    line-height: 1.2;
    letter-spacing: -0.01em;
    color: var(--text-primary);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .method {
    --glass-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 10%, transparent);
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
    color: var(--text-secondary);
    cursor: pointer;
    pointer-events: auto;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 240ms ease,
      var(--glass-color-transition),
      transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .method:hover,
  .method:focus-visible {
    color: var(--text-primary);
  }

  .method:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .is-yielding {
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
    transition:
      transform 160ms var(--ease-tactile),
      opacity 160ms var(--ease-tactile);
    will-change: transform;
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

  @media (max-width: 359px), (max-height: 700px) {
    .swipe-hint {
      gap: 6px;
      padding: 5px 12px;
      font-size: 12px;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .swipe-hint {
      animation: hint-in 320ms cubic-bezier(.22, .68, .18, 1) backwards;
    }

    .swipe-hint svg {
      animation: hint-left 1.5s cubic-bezier(.32, .72, 0, 1) 3;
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
    display: inline-flex;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--text-primary);
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
    transition: transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  @media (prefers-reduced-motion: no-preference) {
    .dock-pill:active,
    .dock-menu:active {
      transform: scale(1.055);
      transition: transform var(--dur-glass-rise) var(--ease-glass-rise);
    }

    .slide-frame.catching {
      animation: restore-opacity 140ms var(--ease-tactile);
    }

    .dock-track.is-loading span {
      animation: loading 740ms ease-in-out 150ms alternate infinite;
    }

    .dock-track span {
      transition: width var(--dur-chapter) var(--ease-stage);
    }
  }

  @keyframes restore-opacity {
    from { opacity: var(--caught-opacity); }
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
    min-width: 5px;
    background: currentColor;
  }

  .dock-count {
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

  .dock-pill:focus-visible,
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
    background: rgba(255, 255, 255, 0.58);
  }

  .group-spaced {
    margin-top: 16px;
  }

  .option {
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
    color: var(--text-primary);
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

  .option[aria-current] {
    font-weight: 600;
  }

  .option-index {
    width: 22px;
    font-size: 12px;
    font-weight: 400;
    color: var(--text-muted);
  }

  .option-title {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .option-destructive .option-title {
    text-align: center;
    color: #e0503f;
  }

  [data-surface='dark'] .option-destructive .option-title {
    color: #ff8a7a;
  }

  .check {
    flex-shrink: 0;
    color: var(--text-primary);
  }

  .chevron {
    flex-shrink: 0;
    margin-left: -4px;
    color: color-mix(in srgb, var(--text-primary) 36%, transparent);
  }
</style>
