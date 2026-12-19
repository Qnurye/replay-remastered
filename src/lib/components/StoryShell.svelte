<script lang="ts">
  import { tick, type Component } from 'svelte';
  import '../styles/fonts-mono.css';
  import { expoOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { DemoScenarioId, DemoScenarioMeta, ReplayReport, SlideId, SlidePalette } from '../types';
  import type { PreviewPlayerController } from '../audio/preview-player';
  import type { Locale, MessageKey } from '../i18n';
  import { i18n } from '../i18n/store.svelte';
  import { buildSlidePalette, paletteToCssVars } from '../color';
  import { acquireProMotionBoost } from '../motion/promotion';
  import { attachStageGestures, observeReducedMotion } from '../motion/transition';
  import {
    captureOutgoingHero,
    registerRibbonTrack,
    runCoverTransition,
    subscribeRibbonPulse,
    type RibbonPulseEvent,
  } from '../motion/ribbon-drop';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import NativeSheet, { trackPress } from './NativeSheet.svelte';
  import { liquidGlass } from '../ui/liquid-glass';
  import Slide01ColorRibbon from './slides/Slide01ColorRibbon.svelte';

  interface Props {
    report: ReplayReport;
    warning?: { kind: 'outdated-year'; reportedYear: number; expectedYear: number; message: string };
    sparseNotice?: string;
    scenarios: DemoScenarioMeta[];
    currentScenarioId: DemoScenarioId | null;
    player: PreviewPlayerController;
    onSelectScenario: (id: DemoScenarioId) => void;
    onBackToLanding: () => void;
    onOpenTierB: () => void;
    appleConnected?: boolean;
    onDisconnectAppleMusic?: () => void;
  }

  type TintHandler = (palette: SlidePalette | null) => void;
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
    });
  }

  async function showFacts() {
    if (!FactsSheetComponent) {
      FactsSheetComponent = (await import('./FactsSheet.svelte')).default;
    }
    factsOpen = true;
  }

  let {
    report,
    warning,
    sparseNotice,
    scenarios,
    currentScenarioId,
    player,
    onSelectScenario,
    onBackToLanding,
    onOpenTierB,
    appleConnected = false,
    onDisconnectAppleMusic,
  }: Props = $props();

  const PERSONA_KEYS: Partial<Record<DemoScenarioId, MessageKey>> = {
    'curator-2026': 'landing.personaCurator',
    'classical-archivist': 'landing.personaClassical',
    'singles-chaser': 'landing.personaSingles',
  };
  const LOCALES: { value: Locale; key: MessageKey }[] = [
    { value: 'zh', key: 'common.langZh' },
    { value: 'en', key: 'common.langEn' },
  ];
  const PLAYER_SLIDES: SlideId[] = ['top-song', 'release-era'];
  const COMMIT_MS = 440;
  const SCRUB_TRAVEL = 68;
  const EXIT_TRAVEL = 40;
  const ENTER_TRAVEL = 14;
  const PULSE_MS = 900;
  const BOOST_TAIL_MS = 120;
  const DEFAULT_THEME_COLOR = '#0f0e0d';

  let activeIndex = $state(0);
  let direction = $state<-1 | 1>(1);
  let dragProgress = $state(0);
  let dragging = $state(false);
  let releaseOffset = 0;
  let tintOverride = $state<SlidePalette | null>(null);
  let factsOpen = $state(false);
  let menuOpen = $state(false);
  let chaptersOpen = $state(false);
  let reducedMotion = $state(false);
  let pulses = $state<(RibbonPulseEvent & { id: number })[]>([]);
  let navigation = 0;
  let turnBoost: { release: () => void; timer: ReturnType<typeof setTimeout> } | null = null;

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));

  $effect(() => {
    let serial = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const unsubscribe = subscribeRibbonPulse((event) => {
      const id = ++serial;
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
  const notice = $derived(warning?.message ?? sparseNotice);
  const overlayOpen = $derived(factsOpen || menuOpen || chaptersOpen);
  const personas = $derived(scenarios.filter((scenario) => scenario.category === 'persona'));
  const showPersonaSwitcher = $derived(report.source === 'demo' && personas.length > 0);
  const reportIdentity = $derived(`${report.source}:${currentScenarioId ?? 'live'}:${report.year}`);
  const activeLabel = $derived(chapterLabel(activeSlide));

  function chapterLabel(slide: SlideId) {
    return i18n.t(`chapter.${slide}`);
  }

  function personaLabel(scenario: DemoScenarioMeta) {
    const key = PERSONA_KEYS[scenario.id];
    return key ? i18n.t(key) : scenario.title;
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
        return stagePalette(report.newVsOld.palette.accent || report.masterPalette.accent);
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
  const meshPalette = $derived(tintOverride ?? activePalette);
  const cssVars = $derived(paletteToCssVars(activePalette));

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
  });

  $effect(() => () => {
    navigation += 1;
    player.stop();
    releaseTurnBoost();
  });

  $effect(() => setThemeColor(meshPalette.bg));

  $effect(() => () => setThemeColor(DEFAULT_THEME_COLOR));

  $effect(() => {
    if (dragging) return acquireProMotionBoost();
  });

  function setThemeColor(color: string) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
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

  function goTo(index: number) {
    const target = Math.max(0, Math.min(lastIndex, index));
    if (target === currentIndex) return;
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
    void tick().then(() => requestAnimationFrame(() => {
      if (turn === navigation) runCoverTransition(outgoing);
    }));
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }

  const step = (delta: -1 | 1) => goTo(currentIndex + delta);
  const canStep = (delta: -1 | 1) => (delta === 1 ? currentIndex < lastIndex : currentIndex > 0);

  function stageGestures(node: HTMLElement) {
    const gesture = attachStageGestures(node, {
      canStep,
      isBlocked: () => overlayOpen,
      onProgress: (progress) => {
        dragging = progress !== 0;
        dragProgress = progress;
      },
      onCommit: step,
      onCancel: () => {
        dragging = false;
        dragProgress = 0;
      },
      onTapEdge: step,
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
      ArrowRight: () => step(1),
      ArrowLeft: () => step(-1),
      Home: () => goTo(0),
      End: () => goTo(lastIndex),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  function selectScenario(id: DemoScenarioId) {
    menuOpen = false;
    if (id !== currentScenarioId) onSelectScenario(id);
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
    goTo(index);
  }

  const setTint: TintHandler = (palette) => (tintOverride = palette);
  const openFacts = () => void showFacts();
  const pad = (value: number) => String(value).padStart(2, '0');
</script>

<svelte:window onkeydown={handleKeydown} />

<AmbientMesh palette={meshPalette} {reducedMotion} />

<div class="stage" data-surface={activePalette.isDark ? 'dark' : 'light'} style={cssVars} {@attach trackPress}>
  <div
    class="thread"
    role="progressbar"
    aria-label={i18n.t('common.chapters')}
    aria-valuemin={1}
    aria-valuemax={slides.length}
    aria-valuenow={currentIndex + 1}
    {@attach registerRibbonTrack}
  >
    {#if showChromaticThread}
      <span class="thread-ribbon" style={`background: ${threadGradient}`}></span>
      <span class="thread-veil" style={`left: ${(threadProgress * 100).toFixed(2)}%`}></span>
      <span class="thread-marker" style={`left: clamp(5px, ${(threadProgress * 100).toFixed(2)}%, calc(100% - 5px))`}></span>
    {:else}
      <span class="thread-line" style={`transform: scaleX(${((currentIndex + 1) / slides.length).toFixed(4)})`}></span>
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
    <div class="chrome-left">
      <span class="year tabular">{report.year}</span>
      {#if report.source === 'demo'}
        <span class="badge">{i18n.t('common.demo')}</span>
      {/if}
    </div>
    <div class="chrome-right">
      <button
        type="button"
        class="index-pill tabular"
        use:liquidGlass={{ variant: 'pill' }}
        aria-haspopup="dialog"
        aria-expanded={chaptersOpen}
        aria-label={`${i18n.t('common.chapters')}, ${currentIndex + 1} / ${slides.length}, ${activeLabel}`}
        onclick={() => (chaptersOpen = true)}
      >
        <svg class="index-icon" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <path d="M2.5 4h1M6 4h7.5M2.5 8h1M6 8h7.5M2.5 12h1M6 12h7.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
        </svg>
        <span class="index-label">{i18n.t('common.chapters')}</span>
        <span class="index-count">
          <span class="index-current">{pad(currentIndex + 1)}</span>
          <span class="index-rule" aria-hidden="true"></span>
          <span class="index-total">{pad(slides.length)}</span>
        </span>
      </button>
      <button
        type="button"
        class="icon-button"
        aria-label={i18n.t('common.menu')}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        use:liquidGlass={{ variant: 'pill' }}
        onclick={() => (menuOpen = true)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M5 9h14M5 15h14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  </header>

  {#if notice && currentIndex === 0}
    <p class="notice" role="status">{notice}</p>
  {/if}

  <main class="canvas" aria-label={activeLabel} {@attach stageGestures}>
    {#key activeSlide}
      {@const ActiveSlideComponent = slideComponents[activeSlide]}
      <div class="slide-frame" style={frameStyle} in:enterSlide out:exitSlide>
        {#if ActiveSlideComponent}
          {#if activeSlide === 'color-ribbon' || activeSlide === 'top-songs' || activeSlide === 'new-vs-old' || activeSlide === 'genre-map'}
            <ActiveSlideComponent {report} onTintOverride={setTint} />
          {:else if activeSlide === 'top-song'}
            <ActiveSlideComponent {report} {player} />
          {:else if activeSlide === 'release-era'}
            <ActiveSlideComponent {report} {player} onOpenFacts={openFacts} />
          {:else if activeSlide === 'identity'}
            <ActiveSlideComponent {report} onOpenFacts={openFacts} />
          {:else if activeSlide === 'share-poster'}
            <ActiveSlideComponent {report} onRestart={() => goTo(0)} {onBackToLanding} />
          {:else}
            <ActiveSlideComponent {report} />
          {/if}
        {/if}
      </div>
    {/key}
  </main>

</div>

{#snippet checkmark()}
  <svg class="check" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<div class="sheet-palette" data-surface={activePalette.isDark ? 'dark' : 'light'} style={cssVars}>
  <NativeSheet open={chaptersOpen} title={i18n.t('common.chapters')} tint={62} blur={14} onClose={() => (chaptersOpen = false)}>
    <ol class="group">
      {#each slides as slide, index (slide)}
        <li>
          <button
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

  <NativeSheet open={menuOpen} title={i18n.t('common.menu')} tint={62} blur={14} onClose={() => (menuOpen = false)}>
    <ul class="group">
      <li class="row">
        <span class="row-title">{i18n.t('common.language')}</span>
        <div class="locale-switch" role="radiogroup" aria-label={i18n.t('common.language')} style={`--locale-index: ${i18n.locale === 'zh' ? 0 : 1}`}>
          <span class="locale-thumb" aria-hidden="true"></span>
          {#each LOCALES as option (option.value)}
            <button
              type="button"
              role="radio"
              class="locale-option"
              lang={option.value === 'zh' ? 'zh-CN' : 'en'}
              aria-checked={i18n.locale === option.value}
              onclick={() => i18n.setLocale(option.value)}
            >
              {i18n.t(option.key)}
            </button>
          {/each}
        </div>
      </li>
    </ul>

    {#if showPersonaSwitcher}
      <h3 class="group-title">{i18n.t('common.switchPersona')}</h3>
      <ul class="group">
        {#each personas as scenario (scenario.id)}
          <li>
            <button
              type="button"
              class="option"
              aria-current={scenario.id === currentScenarioId ? 'true' : undefined}
              onclick={() => selectScenario(scenario.id)}
            >
              <span class="swatch" style={`background: ${scenario.accentHex}`} aria-hidden="true"></span>
              <span class="option-title">{personaLabel(scenario)}</span>
              {#if scenario.id === currentScenarioId}
                {@render checkmark()}
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <ul class="group group-spaced">
      <li>
        <button type="button" class="option" aria-haspopup="dialog" onclick={openFactsFromMenu}>
          <span class="option-title">{i18n.t('common.howItWorks')}</span>
          {@render chevron()}
        </button>
      </li>
      <li>
        <button type="button" class="option" aria-haspopup="dialog" onclick={openTierB}>
          <span class="option-title">{i18n.t('common.localHistory')}</span>
          <span class="option-value">{i18n.t(report.tierB ? 'common.loaded' : 'common.import')}</span>
          {@render chevron()}
        </button>
      </li>
    </ul>

    <ul class="group group-spaced">
      <li>
        <button type="button" class="option" onclick={backHome}>
          <span class="option-title">{i18n.t('common.home')}</span>
          {@render chevron()}
        </button>
      </li>
      {#if appleConnected && onDisconnectAppleMusic}
        <li>
          <button type="button" class="option option-destructive" onclick={disconnectApple}>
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
    sections={report.portrait.facts}
    tierB={report.tierB}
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
    background-color: color-mix(in srgb, var(--bg) 84%, transparent);
    color: var(--text-primary);
    transition:
      background-color var(--dur-color-bleed) var(--ease-color),
      color var(--dur-color-bleed) var(--ease-color);
  }

  @media (min-width: 560px) {
    .stage {
      box-shadow:
        0 0 0 1px var(--border),
        0 40px 120px -40px rgba(0, 0, 0, 0.6);
    }
  }

  .thread {
    position: sticky;
    top: 0;
    z-index: 6;
    height: 3px;
    overflow: visible;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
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
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 56px;
    padding: env(safe-area-inset-top) clamp(12px, 3.6vw, 16px) 0 clamp(16px, 5vw, 24px);
    background: transparent;
    font-family: var(--font-ui);
    pointer-events: none;
  }

  .chrome-left,
  .chrome-right {
    display: flex;
    align-items: center;
    min-width: 0;
    pointer-events: auto;
  }

  .chrome-left {
    gap: 8px;
  }

  .chrome-right {
    gap: 10px;
  }

  .year {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }

  .badge {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 12%, transparent);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .index-pill,
  .icon-button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .index-pill {
    gap: 7px;
    height: 40px;
    padding: 0 15px 0 13px;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 14px;
    font-weight: 500;
  }

  .index-icon {
    flex-shrink: 0;
  }

  .index-label {
    letter-spacing: 0.02em;
  }

  .index-count {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }

  .index-rule {
    width: 1px;
    height: 10px;
    background: color-mix(in srgb, var(--text-primary) 30%, transparent);
    transform: rotate(18deg);
  }

  .index-total {
    color: var(--text-muted);
  }

  .icon-button {
    --glass-press-scale: 1.12;
    width: 40px;
    height: 40px;
    border-radius: 50%;
  }

  .index-pill:focus-visible,
  .icon-button:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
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
    overflow: hidden;
    touch-action: pan-y pinch-zoom;
  }

  .slide-frame {
    grid-area: 1 / 1;
    min-width: 0;
    padding: 4px clamp(16px, 5vw, 24px) calc(env(safe-area-inset-bottom) + 24px);
    transition:
      transform 160ms var(--ease-tactile),
      opacity 160ms var(--ease-tactile);
    will-change: transform;
  }

  .sheet-palette {
    display: contents;
  }

  .group-title {
    margin: 18px 16px 7px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-muted);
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
    margin-top: 22px;
  }

  .group li {
    position: relative;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 52px;
    padding: 8px 8px 8px 16px;
    font-family: var(--font-ui);
  }

  .row-title {
    min-width: 0;
    font-size: 15px;
    color: var(--text-primary);
  }

  .locale-switch {
    position: relative;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    flex-shrink: 0;
    width: 168px;
    height: 34px;
    padding: 2px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .locale-thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 2px;
    width: calc(50% - 2px);
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 18%, var(--bg));
    box-shadow:
      0 0 0 0.5px color-mix(in srgb, var(--text-primary) 14%, transparent) inset,
      0 3px 8px rgba(0, 0, 0, 0.2);
    transform: translate3d(calc(var(--locale-index) * 100%), 0, 0);
    transition: transform 320ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  [data-surface='light'] .locale-thumb {
    background: #ffffff;
  }

  .locale-option {
    position: relative;
    z-index: 1;
    min-width: 0;
    padding: 0 8px;
    border: 0;
    border-radius: 999px;
    background: none;
    font-family: var(--font-ui);
    font-size: 13px;
    font-weight: 500;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 200ms ease;
  }

  .locale-option[aria-checked='true'] {
    color: var(--text-primary);
  }

  .locale-option:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: -2px;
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .option-value {
    flex-shrink: 0;
    font-size: 14px;
    font-weight: 400;
    color: var(--text-muted);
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

  .swatch {
    flex-shrink: 0;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  @media (prefers-reduced-motion: reduce) {
    .locale-thumb {
      transition: none;
    }
  }
</style>
