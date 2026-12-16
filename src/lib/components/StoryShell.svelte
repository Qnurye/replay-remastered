<script lang="ts">
  import { tick, type Component } from 'svelte';
  import { expoOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import type { DemoScenarioId, DemoScenarioMeta, ReplayReport, SlideId, SlidePalette } from '../types';
  import type { PreviewPlayerController } from '../audio/preview-player';
  import { buildSlidePalette, paletteToCssVars } from '../color';
  import { attachStageGestures, dialogFocus, observeReducedMotion } from '../motion/transition';
  import {
    captureOutgoingHero,
    registerRibbonTrack,
    runCoverTransition,
    subscribeRibbonPulse,
    type RibbonPulseEvent,
  } from '../motion/ribbon-drop';
  import AmbientMesh, { stagePalette } from './AmbientMesh.svelte';
  import FactsSheet from './FactsSheet.svelte';
  import { liquidGlass } from '../ui/liquid-glass';
  import Slide01ColorRibbon from './slides/Slide01ColorRibbon.svelte';
  import Slide02TopSong from './slides/Slide02TopSong.svelte';
  import Slide03TopSongs from './slides/Slide03TopSongs.svelte';
  import Slide04ArtistsAlbums from './slides/Slide04ArtistsAlbums.svelte';
  import Slide05ReleaseEra from './slides/Slide05ReleaseEra.svelte';
  import Slide06NewVsOld from './slides/Slide06NewVsOld.svelte';
  import Slide07Composers from './slides/Slide07Composers.svelte';
  import Slide08GenreMap from './slides/Slide08GenreMap.svelte';
  import Slide09Identity from './slides/Slide09Identity.svelte';
  import Slide10SharePoster from './slides/Slide10SharePoster.svelte';
  import SlideYearPulse from './slides/SlideYearPulse.svelte';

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
  type PlayerSlideProps = { report: ReplayReport; player: PreviewPlayerController; onOpenFacts?: () => void };
  type FactsSlideProps = { report: ReplayReport; onOpenFacts?: () => void };

  const ColorRibbonSlide = Slide01ColorRibbon as Component<TintSlideProps>;
  const TopSongsSlide = Slide03TopSongs as Component<TintSlideProps>;
  const GenreMapSlide = Slide08GenreMap as Component<TintSlideProps>;
  const NewVsOldSlide = Slide06NewVsOld as Component<TintSlideProps>;
  const MusicAgeSlide = Slide05ReleaseEra as Component<PlayerSlideProps>;
  const IdentitySlide = Slide09Identity as Component<FactsSlideProps>;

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

  const CHAPTER_LABELS: Record<SlideId, string> = {
    'color-ribbon': '唱片架',
    'top-song': '年度第一',
    'top-songs': '前十时长',
    'artists-albums': '专辑重合',
    'release-era': '音乐年龄',
    'new-vs-old': '新旧跨度',
    composers: '作曲人',
    'genre-map': '音乐流派',
    'year-pulse': '年度轨迹',
    identity: '听歌画像',
    'share-poster': '分享海报',
  };
  const PLAYER_SLIDES: SlideId[] = ['top-song', 'release-era'];
  const COMMIT_MS = 440;
  const SCRUB_TRAVEL = 68;
  const EXIT_TRAVEL = 40;
  const ENTER_TRAVEL = 14;
  const PULSE_MS = 900;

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
    void report;
    activeIndex = 0;
    tintOverride = null;
  });

  $effect(() => () => {
    navigation += 1;
    player.stop();
  });

  function goTo(index: number) {
    const target = Math.max(0, Math.min(lastIndex, index));
    if (target === currentIndex) return;
    if (PLAYER_SLIDES.includes(activeSlide)) player.stop();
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
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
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
    if (event.key === 'Escape' && (menuOpen || chaptersOpen)) {
      event.preventDefault();
      menuOpen = false;
      chaptersOpen = false;
      return;
    }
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
    factsOpen = true;
  }

  function backHome() {
    menuOpen = false;
    onBackToLanding();
  }

  function drawerUp(_node: Element): TransitionConfig {
    return {
      duration: reducedMotion ? 0 : 220,
      easing: expoOut,
      css: (_t, u) => `transform: translate3d(0, calc(${(u * 100).toFixed(2)}% + ${(u * 24).toFixed(2)}px), 0)`,
    };
  }

  function fade(_node: Element): TransitionConfig {
    return { duration: reducedMotion ? 0 : 220, css: (t) => `opacity: ${t}` };
  }

  const setTint: TintHandler = (palette) => (tintOverride = palette);
  const openFacts = () => (factsOpen = true);
  const pad = (value: number) => String(value).padStart(2, '0');
</script>

<svelte:window onkeydown={handleKeydown} />

<AmbientMesh palette={meshPalette} {reducedMotion} />

<div class="stage" style={cssVars}>
  <div
    class="thread"
    role="progressbar"
    aria-label="章节进度"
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
        <span class="badge">示例</span>
      {/if}
    </div>
    <div class="chrome-right">
      <button
        type="button"
        class="index-pill tabular"
        use:liquidGlass={{ variant: 'pill' }}
        aria-haspopup="dialog"
        aria-expanded={chaptersOpen}
        aria-label={`目录，第 ${currentIndex + 1} 章，共 ${slides.length} 章，${CHAPTER_LABELS[activeSlide]}`}
        onclick={() => (chaptersOpen = true)}
      >
        <svg class="index-icon" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <path d="M2.5 4h1M6 4h7.5M2.5 8h1M6 8h7.5M2.5 12h1M6 12h7.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
        </svg>
        <span class="index-label">目录</span>
        <span class="index-count">
          <span class="index-current">{pad(currentIndex + 1)}</span>
          <span class="index-rule" aria-hidden="true"></span>
          <span class="index-total">{pad(slides.length)}</span>
        </span>
      </button>
      <button
        type="button"
        class="icon-button"
        aria-label="菜单"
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

  <main class="canvas" aria-label={CHAPTER_LABELS[activeSlide]} {@attach stageGestures}>
    {#key activeSlide}
      <div class="slide-frame" style={frameStyle} in:enterSlide out:exitSlide>
        {#if activeSlide === 'color-ribbon'}
          <ColorRibbonSlide {report} onTintOverride={setTint} />
        {:else if activeSlide === 'top-song'}
          <Slide02TopSong {report} {player} />
        {:else if activeSlide === 'top-songs'}
          <TopSongsSlide {report} onTintOverride={setTint} />
        {:else if activeSlide === 'artists-albums'}
          <Slide04ArtistsAlbums {report} />
        {:else if activeSlide === 'release-era'}
          <MusicAgeSlide {report} {player} onOpenFacts={openFacts} />
        {:else if activeSlide === 'new-vs-old'}
          <NewVsOldSlide {report} onTintOverride={setTint} />
        {:else if activeSlide === 'composers'}
          <Slide07Composers {report} />
        {:else if activeSlide === 'genre-map'}
          <GenreMapSlide {report} onTintOverride={setTint} />
        {:else if activeSlide === 'year-pulse'}
          <SlideYearPulse {report} />
        {:else if activeSlide === 'identity'}
          <IdentitySlide {report} onOpenFacts={openFacts} />
        {:else if activeSlide === 'share-poster'}
          <Slide10SharePoster {report} onRestart={() => goTo(0)} {onBackToLanding} />
        {/if}
      </div>
    {/key}
  </main>

</div>

{#snippet sheetHead(title: string, close: () => void)}
  <div class="sheet-glass" aria-hidden="true" use:liquidGlass={{ variant: 'sheet', radius: 30, tint: 62, blur: 14 }}></div>
  <span class="grabber" aria-hidden="true"></span>
  <div class="drawer-head">
    <h2 class="drawer-title">{title}</h2>
    <button type="button" class="sheet-close" aria-label="关闭" use:liquidGlass={{ variant: 'pill' }} onclick={close}>
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
      </svg>
    </button>
  </div>
{/snippet}

{#snippet checkmark()}
  <svg class="check" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

{#if chaptersOpen}
  <div class="drawer-layer" style={cssVars}>
    <button type="button" class="backdrop" tabindex="-1" aria-label="关闭目录" onclick={() => (chaptersOpen = false)} transition:fade></button>
    <div
      class="drawer"
      role="dialog"
      aria-modal="true"
      aria-label="目录"
      tabindex="-1"
      {@attach dialogFocus}
      transition:drawerUp
    >
      {@render sheetHead('目录', () => (chaptersOpen = false))}
      <div class="drawer-body">
        <ol class="group">
          {#each slides as slide, index (slide)}
            <li>
              <button
                type="button"
                class="option"
                aria-current={index === currentIndex ? 'step' : undefined}
                onclick={() => goTo(index)}
              >
                <span class="option-index tabular">{pad(index + 1)}</span>
                <span class="option-title">{CHAPTER_LABELS[slide]}</span>
                {#if index === currentIndex}
                  {@render checkmark()}
                {/if}
              </button>
            </li>
          {/each}
        </ol>
      </div>
    </div>
  </div>
{/if}

{#if menuOpen}
  <div class="drawer-layer" style={cssVars}>
    <button type="button" class="backdrop" tabindex="-1" aria-label="关闭菜单" onclick={() => (menuOpen = false)} transition:fade></button>
    <div
      class="drawer"
      role="dialog"
      aria-modal="true"
      aria-label="菜单"
      tabindex="-1"
      {@attach dialogFocus}
      transition:drawerUp
    >
      {@render sheetHead('菜单', () => (menuOpen = false))}
      <div class="drawer-body">
        {#if scenarios.length > 0}
          <h3 class="group-title">换一位听众</h3>
          <ul class="group">
            {#each scenarios as scenario (scenario.id)}
              <li>
                <button
                  type="button"
                  class="option"
                  aria-current={scenario.id === currentScenarioId ? 'true' : undefined}
                  onclick={() => selectScenario(scenario.id)}
                >
                  <span class="swatch" style={`background: ${scenario.accentHex}`} aria-hidden="true"></span>
                  <span class="option-title">{scenario.title}</span>
                  <span class="option-kind">{scenario.category === 'persona' ? '听众' : '边界'}</span>
                  {#if scenario.id === currentScenarioId}
                    {@render checkmark()}
                  {/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}

        <h3 class="group-title">更多</h3>
        <ul class="group">
          <li>
            <button type="button" class="option" aria-haspopup="dialog" onclick={openFactsFromMenu}>
              <span class="option-title">怎么算的</span>
              <span class="option-kind">数据说明</span>
              {@render chevron()}
            </button>
          </li>
          <li>
            <button type="button" class="option" onclick={openTierB}>
              <span class="option-title">本机播放记录</span>
              <span class="option-kind">{report.tierB ? '已载入' : '导入'}</span>
              {@render chevron()}
            </button>
          </li>
          {#if appleConnected && onDisconnectAppleMusic}
            <li>
              <button type="button" class="option" onclick={disconnectApple}>
                <span class="option-title">退出 Apple Music 登录</span>
                <span class="option-kind">已记住</span>
              </button>
            </li>
          {/if}
          <li>
            <button type="button" class="option" onclick={backHome}>
              <span class="option-title">回到首页</span>
              {@render chevron()}
            </button>
          </li>
        </ul>
      </div>
    </div>
  </div>
{/if}

{#snippet chevron()}
  <svg class="chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M9 5.5l6.5 6.5L9 18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<FactsSheet
  open={factsOpen}
  sections={report.portrait.facts}
  tierB={report.tierB}
  onClose={() => (factsOpen = false)}
  onOpenTierB={openTierB}
/>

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
    transition:
      color var(--dur-micro) ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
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
    width: 40px;
    height: 40px;
    border-radius: 50%;
  }

  .index-pill:active,
  .icon-button:active {
    transform: scale(0.94);
    transition-duration: 90ms;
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

  .drawer-layer {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    justify-content: center;
    align-items: flex-end;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: rgba(0, 0, 0, 0.44);
    cursor: default;
  }

  .drawer {
    position: relative;
    display: flex;
    flex-direction: column;
    width: min(calc(100% - 20px), calc(var(--stage-max-width) - 20px));
    max-height: min(80dvh, 720px);
    margin: 0 10px calc(env(safe-area-inset-bottom) + 10px);
    overflow: hidden;
    border-radius: 30px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    outline: none;
  }

  .drawer {
    isolation: isolate;
  }

  .sheet-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .drawer > :not(.sheet-glass) {
    position: relative;
    z-index: 1;
  }

  .grabber {
    display: block;
    flex-shrink: 0;
    width: 36px;
    height: 4.5px;
    margin: 6px auto 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 26%, transparent);
  }

  .drawer-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 14px 8px 20px;
  }

  .drawer-title {
    margin: 0;
    font-family: var(--font-ui);
    font-weight: 600;
    font-size: 20px;
    letter-spacing: -0.01em;
  }

  .sheet-close {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      color var(--dur-micro) ease,
      transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .sheet-close:hover {
    color: var(--text-primary);
  }

  .sheet-close:active {
    transform: scale(0.9);
    transition-duration: 90ms;
  }

  .sheet-close:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--text-primary) 70%, transparent);
    outline-offset: 2px;
  }

  .drawer-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 2px 16px 18px;
  }

  .group-title {
    margin: 18px 16px 7px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .group-title:first-child {
    margin-top: 6px;
  }

  .group {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 6%, transparent);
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

  .option-kind {
    flex-shrink: 0;
    font-size: 13px;
    font-weight: 400;
    color: var(--text-muted);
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
</style>
