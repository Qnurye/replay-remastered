<script lang="ts">
  import { onMount, tick, type Component } from 'svelte';
  import '../styles/fonts-mono.css';
  import '../styles/liquid-lens-segmented.css';
  import { expoOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { ReplayReport, SlideId, SlidePalette } from '../types';
  import type { ReportAction } from '../metrics';
  import type { DemoVariant } from '../season';
  import type { Navigation } from '../engagement';
  import { interactions } from '../interactions';
  import { reportTracker } from '../report-engagement';
  import type { PreviewPlayerController } from '../audio/preview-player';
  import { i18n } from '../i18n/store.svelte';
  import { historyHint } from '../history-summary';
  import { buildSlidePalette, paletteToCssVars, plainSleeve } from '../color';
  import { reportCoverage } from '../coverage';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { attachStageGestures, observeReducedMotion } from '../motion/transition';
  import {
    captureOutgoingHero,
    registerRibbonTrack,
    runCoverTransition,
    subscribeRibbonPulse,
    type RibbonPulseEvent,
  } from '../motion/ribbon-drop';
  import AmbientMesh from './AmbientMesh.svelte';
  import NativeSheet, { trackPress } from './NativeSheet.svelte';
  import { liquidGlass } from '../ui/liquid-glass';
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

  let slideComponents = $state.raw<Partial<Record<SlideId, Component<any>>>>({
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
      slideComponents = { ...slideComponents, [slide]: mod.default };
    }).catch(error => {
      pendingSlides.delete(slide);
      if (slide === activeSlide) {
        goTo(slides.indexOf(lastLoadedSlide));
        onLoadError(error);
      }
    });
  }

  async function showFacts() {
    if (!FactsSheetComponent) {
      const module = await import('./FactsSheet.svelte').catch(onLoadError);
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
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  onMount(() => onReportAction('report_ready'));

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
  const DEFAULT_THEME_COLOR = '#11100f';

  let activeIndex = $state(0);
  let lastLoadedSlide: SlideId = 'color-ribbon';
  let direction = $state<-1 | 1>(1);
  let dragProgress = $state(0);
  let dragging = $state(false);
  let releaseOffset = 0;
  let tintOverride = $state<{ slide: SlideId; palette: SlidePalette } | null>(null);
  let factsOpen = $state(false);
  let menuOpen = $state(false);
  let chaptersOpen = $state(false);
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
  const measureReport = reportTracker();
  $effect(() => {
    const timeline = interactions();
    if (!slideComponents[activeSlide]) {
      timeline?.screen({ screen: 'loading' });
      return;
    }
    if (timeline) measureReport(timeline, report, currentIndex, demoVariant);
    onReportAction({ event: 'chapter_view', chapter: currentIndex + 1 });
  });
  $effect(() => {
    if (report.source === 'demo' && activeSlide === 'share-poster') onPrepareAppleMusic();
  });
  const notice = $derived(warning?.message ?? sparseNotice);
  const overlayOpen = $derived(factsOpen || menuOpen || chaptersOpen);
  const reportIdentity = $derived(`${report.source}:${report.year}:${report.summaryCounts.songs}`);
  const activeLabel = $derived(chapterLabel(activeSlide));
  const coverage = $derived(reportCoverage(report, i18n.locale));

  function chapterLabel(slide: SlideId) {
    return i18n.t(`chapter.${slide}`);
  }

  function paletteFor(slide: SlideId): SlidePalette {
    switch (slide) {
      case 'color-ribbon':
        return report.masterPalette;
      case 'top-song':
        return report.topSong.palette;
      case 'top-songs':
        return report.topSongs[0]?.palette ?? report.masterPalette;
      case 'artists-albums':
        return report.artistsAndAlbums.palette;
      case 'release-era':
        return report.releaseEra.palette;
      case 'new-vs-old':
        return report.newVsOld.palette;
      case 'composers':
        return report.composers.palette;
      case 'genre-map':
        return report.genreMap.palette;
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

  const activePalette = $derived(paletteFor(activeSlide));
  const effectivePalette = $derived(
    tintOverride && tintOverride.slide === activeSlide ? tintOverride.palette : activePalette,
  );
  const cssVars = $derived(paletteToCssVars(effectivePalette));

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
  let threadNode = $state<HTMLElement | null>(null);
  let waving = $state(false);
  let chromeLeft = $state<HTMLElement | null>(null);
  let chromeYield = $state(false);
  let helpButton = $state<HTMLButtonElement>();
  let helpYield = $state(false);
  let wavePlayed = false;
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
    helpYield = intersects(helpButton);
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
    if (!showChromaticThread || reducedMotion || threadEngaged || wavePlayed) return;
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
  });

  const frameStyle = $derived(
    dragging
      ? `transform: translate3d(${(dragProgress * SCRUB_TRAVEL).toFixed(2)}%, 0, 0); opacity: ${(1 - Math.abs(dragProgress) * 0.4).toFixed(3)}; transition: none;`
      : '',
  );

  $effect(() => {
    preloadSlide(slides[currentIndex]);
    preloadSlide(slides[currentIndex + 1]);
    preloadSlide(slides[currentIndex + 2]);
    preloadSlide(slides[currentIndex - 1]);
  });

  $effect(() => {
    const queue = slides.slice();
    const frame = requestAnimationFrame(() => {
      for (const slide of queue) preloadSlide(slide);
    });
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    void reportIdentity;
    activeIndex = 0;
    tintOverride = null;
    wavePlayed = false;
    waving = false;
  });

  $effect(() => () => {
    navigation += 1;
    player.stop();
    releaseTurnBoost();
  });

  $effect(() => setThemeColor(effectivePalette.bg));

  $effect(() => () => setThemeColor(DEFAULT_THEME_COLOR));

  $effect(() => {
    if (dragging) return acquireProMotionBoost();
  });

  function setThemeColor(color: string) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    document.documentElement.style.setProperty('--bg', color);
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
  }

  function releaseTurnBoost() {
    if (!turnBoost) return;
    clearTimeout(turnBoost.timer);
    turnBoost.release();
    turnBoost = null;
  }

  function boostTurn() {
    releaseTurnBoost();
    turnBoost = { release: acquireProMotionBoost(), timer: setTimeout(releaseTurnBoost, COMMIT_MS + BOOST_TAIL_MS) };
  }

  function goTo(index: number, method?: Navigation) {
    const target = Math.max(0, Math.min(lastIndex, index));
    if (target === currentIndex) return;
    if (method) interactions()?.navigate(slides[target], method);
    if (slideComponents[activeSlide]) lastLoadedSlide = activeSlide;
    if (PLAYER_SLIDES.includes(activeSlide)) player.stop();
    boostTurn();
    releaseOffset = dragging ? dragProgress * SCRUB_TRAVEL : 0;
    dragging = false;
    dragProgress = 0;
    direction = target > currentIndex ? 1 : -1;
    tintOverride = null;
    chaptersOpen = false;
    const outgoing = captureOutgoingHero();
    const turn = ++navigation;
    activeIndex = target;
    void tick().then(() =>
      requestAnimationFrame(() => {
        if (turn === navigation) runCoverTransition(outgoing);
      }),
    );
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }

  const step = (delta: -1 | 1, method: Navigation) => goTo(currentIndex + delta, method);
  const canStep = (delta: -1 | 1) => (delta === 1 ? currentIndex < lastIndex : currentIndex > 0);

  function stageGestures(node: HTMLElement) {
    const gesture = attachStageGestures(node, {
      canStep,
      isBlocked: () => overlayOpen,
      onProgress: (progress) => {
        dragging = progress !== 0;
        dragProgress = progress;
      },
      onCommit: (delta) => step(delta, 'swipe'),
      onCancel: () => {
        dragging = false;
        dragProgress = 0;
      },
      onTapEdge: (delta) => step(delta, 'edge'),
    });
    return gesture.destroy;
  }

  function enterSlide(_node: Element): TransitionConfig {
    return {
      duration: reducedMotion ? 0 : COMMIT_MS,
      easing: expoOut,
      css: (t, u) => `transform: translate3d(${(direction * ENTER_TRAVEL * u).toFixed(2)}%, 0, 0); opacity: ${t}`,
    };
  }

  function exitSlide(_node: Element): TransitionConfig {
    const from = releaseOffset;
    const to = -direction * EXIT_TRAVEL;
    const startOpacity = 1 - Math.min(1, Math.abs(from) / SCRUB_TRAVEL) * 0.4;
    return {
      duration: reducedMotion ? 0 : COMMIT_MS,
      easing: expoOut,
      css: (t, u) =>
        `transform: translate3d(${(from * t + to * u).toFixed(2)}%, 0, 0); opacity: ${(startOpacity * t).toFixed(3)}`,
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

  function setTintFor(slide: SlideId, palette: SlidePalette | null) {
    if (slide !== activeSlide) return;
    tintOverride = palette ? { slide, palette } : null;
  }
  const openFacts = () => void showFacts();
  const pad = (value: number) => String(value).padStart(2, '0');
</script>

<svelte:window onkeydown={handleKeydown} />

<AmbientMesh palette={effectivePalette} {reducedMotion} />

<div class="stage" data-surface={effectivePalette.isDark ? 'dark' : 'light'} data-reveal-bounds style={cssVars} {@attach trackPress}>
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
    <div class="chrome-left" class:is-yielding={chromeYield} bind:this={chromeLeft}>
      <span class="year tabular">{report.year}</span>
      <span class="badge">{coverage.source}</span>
      {#if currentIndex === 0}
        <span class="range">{coverage.range}</span>
      {/if}
    </div>
    <button
      data-action="facts-open"
      type="button"
      class="method"
      class:is-yielding={helpYield}
      bind:this={helpButton}
      aria-label={`${i18n.t('coverage.button')} · ${activeLabel}`}
      aria-haspopup="dialog"
      data-interactive
      onclick={openFacts}
    >
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" stroke-width="1.4" />
        <circle cx="10" cy="6.1" r="1" fill="currentColor" />
        <path d="M10 9v5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      </svg>
      <span>{i18n.t('coverage.button')}</span>
    </button>
  </header>

  {#if notice && currentIndex === 0}
    <p class="notice" role="status">{notice}</p>
  {/if}

  <main class="canvas" aria-label={activeLabel} onerrorcapture={replaceUnavailableCover} {@attach stageGestures}>
    {#key activeSlide}
      {@const ActiveSlideComponent = slideComponents[activeSlide]}
      <div class="slide-frame" style={frameStyle} in:enterSlide out:exitSlide>
        {#if ActiveSlideComponent}
          {@const slideId = activeSlide}
          {@const onTintOverride = (palette: SlidePalette | null) => setTintFor(slideId, palette)}
          {#if slideId === 'color-ribbon' || slideId === 'top-song' || slideId === 'top-songs' || slideId === 'artists-albums'}
            <ActiveSlideComponent {report} {player} {onTintOverride} />
          {:else if slideId === 'release-era'}
            <ActiveSlideComponent {report} {player} onOpenFacts={openFacts} {onTintOverride} />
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
    {/key}
  </main>

  <nav class="dock-bar" aria-label={i18n.t('common.chapters')}>
    <button
      data-action="chapters-open"
      type="button"
      class="dock-pill tabular"
      use:liquidGlass={{ variant: 'pill' }}
      aria-haspopup="dialog"
      aria-expanded={chaptersOpen}
      aria-label={`${i18n.t('common.chapters')}, ${currentIndex + 1} / ${slides.length}, ${activeLabel}`}
      onclick={() => (chaptersOpen = true)}
    >
      <svg class="dock-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M2.5 4h1M6 4h7.5M2.5 8h1M6 8h7.5M2.5 12h1M6 12h7.5" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" />
      </svg>
      <span class="dock-count">
        <span class="dock-current">{pad(currentIndex + 1)}</span>
        <span class="dock-slash" aria-hidden="true">/</span>
        <span class="dock-total">{pad(slides.length)}</span>
      </span>
    </button>

    <button
      data-action="menu-open"
      type="button"
      class="dock-menu"
      aria-label={i18n.t('common.menu')}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      use:liquidGlass={{ variant: 'pill' }}
      onclick={() => (menuOpen = true)}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M5 9h14M5 15h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      </svg>
    </button>
  </nav>
</div>

{#snippet checkmark()}
  <svg class="check" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<div class="sheet-palette" data-surface={effectivePalette.isDark ? 'dark' : 'light'} style={cssVars}>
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
        <button data-action="history-open" type="button" class="option option-stack" aria-haspopup="dialog" onclick={openTierB}>
          <span class="option-copy">
            <span class="option-top">
              <span class="option-title">{i18n.t('common.localHistory')}</span>
              <span class="option-value" class:is-loaded={Boolean(report.tierB)}>
                {i18n.t(report.tierB ? 'common.loaded' : 'common.import')}
              </span>
            </span>
            <span class="option-sub">{historyHint(report.tierB, i18n.locale)}</span>
          </span>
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
      {#if appleConnected && onDisconnectAppleMusic}
        <li>
          <button data-action="sign-out" type="button" class="option option-destructive" onclick={disconnectApple}>
            <span class="option-title">{i18n.t('common.signOut')}</span>
          </button>
        </li>
      {/if}
    </ul>
  </NativeSheet>
</div>

{#snippet chevron()}
  <svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

{#if FactsSheetComponent}
  <FactsSheetComponent
    open={factsOpen}
    {report}
    slide={activeSlide}
    onClose={() => (factsOpen = false)}
    onOpenTierB={openTierB}
  />
{/if}

<style>
  .stage {
    position: relative;
    z-index: 1;
    max-width: var(--stage-max-width);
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
    position: sticky;
    top: 3px;
    z-index: 7;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 44px;
    padding: env(safe-area-inset-top) clamp(16px, 5vw, 24px) 0;
    background: transparent;
    font-family: var(--font-ui);
    pointer-events: none;
  }

  .chrome-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    pointer-events: auto;
    transition: opacity 240ms ease;
  }

  .method {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    gap: 5px;
    flex: none;
    min-width: 44px;
    min-height: 44px;
    margin: 0 -6px 0 0;
    padding: 0 6px;
    border: 0;
    background: none;
    font: 500 12px/1.2 var(--font-ui);
    color: var(--text-secondary);
    cursor: pointer;
    pointer-events: auto;
    transition: opacity 240ms ease;
  }

  .method:hover, .method:focus-visible {
    color: var(--text-primary);
  }

  .is-yielding {
    opacity: 0;
    pointer-events: none;
  }

  @media (max-width: 380px) {
    .chrome-left:has(.range) + .method span {
      display: none;
    }
    .chrome-left:has(.range) + .method {
      margin-right: -12px;
    }
  }

  .year {
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0.02em;
    color: var(--text-secondary);
  }

  .badge {
    display: inline-flex;
    align-items: center;
    height: 19px;
    padding: 0 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .range {
    font-size: 12px;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
    text-wrap: balance;
  }

  .notice {
    margin: 0 clamp(16px, 5vw, 24px);
    padding: 8px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .canvas {
    position: relative;
    flex: 1;
    display: grid;
    overflow-x: hidden;
    overflow-y: visible;
    touch-action: pan-y pinch-zoom;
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

    .slide-frame :global(article.slide) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: clamp(28px, 5vw, 56px);
      align-content: center;
    }
  }

  .dock-bar {
    position: sticky;
    bottom: 0;
    z-index: 8;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px clamp(16px, 5vw, 24px) max(12px, env(safe-area-inset-bottom));
    pointer-events: none;
  }

  .dock-pill,
  .dock-menu {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-secondary);
    opacity: 0.84;
    cursor: pointer;
    pointer-events: auto;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 180ms ease,
      color 180ms ease,
      transform var(--dur-glass-settle) var(--ease-glass-settle);
  }

  .dock-pill:hover,
  .dock-menu:hover,
  .dock-pill:focus-visible,
  .dock-menu:focus-visible {
    opacity: 1;
    color: var(--text-primary);
  }

  .dock-pill {
    gap: 6px;
    height: 34px;
    padding: 0 12px 0 11px;
    border-radius: 999px;
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .dock-icon {
    flex-shrink: 0;
  }

  .dock-count {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .dock-current {
    color: var(--text-primary);
    font-weight: 500;
  }

  .dock-slash {
    color: var(--text-muted);
    opacity: 0.65;
  }

  .dock-total {
    color: var(--text-muted);
  }

  .dock-menu {
    --glass-press-scale: 1.1;
    width: 34px;
    height: 34px;
    border-radius: 50%;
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

  .group li {
    position: relative;
  }

  .group li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 16px;
    right: 0;
    z-index: 1;
    height: 1px;
    background: color-mix(in srgb, var(--text-primary) 14%, transparent);
    transform: scaleY(0.5);
    transform-origin: top;
    pointer-events: none;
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

  .option-stack {
    padding: 12px 16px;
  }

  .option-copy {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .option-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .option-sub {
    font-size: 12px;
    line-height: 1.45;
    color: var(--text-muted);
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

  .option-value {
    flex-shrink: 0;
    font-size: 13px;
    font-weight: 400;
    color: var(--text-muted);
  }

  .option-value.is-loaded {
    color: #5ea87b;
  }

  [data-surface='dark'] .option-value.is-loaded {
    color: #7fc79a;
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
