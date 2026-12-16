<script lang="ts">
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import type { DemoScenarioId, DemoScenarioMeta, ReplayReport, SlideId, SlidePalette } from '../types';
  import type { PreviewPlayerController } from '../audio/preview-player';
  import { paletteToCssVars } from '../color';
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
  }: Props = $props();

  const CHAPTER_LABELS: Record<SlideId, string> = {
    'color-ribbon': '今年的颜色',
    'top-song': '年度第一首歌',
    'top-songs': 'Top 歌曲',
    'artists-albums': '歌手与专辑',
    'release-era': '音乐的年份',
    'new-vs-old': '新歌与老歌',
    composers: '作曲者',
    'genre-map': '流派地图',
    identity: '听众身份',
    'share-poster': '分享图',
  };

  const INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, label, summary, [data-interactive], [role="dialog"]';
  const SWIPE_THRESHOLD = 48;
  const TAP_TOLERANCE = 10;

  let activeIndex = $state(0);
  let direction = $state(1);
  let scenarioMenuOpen = $state(false);
  let reducedMotion = $state(false);

  const slides = $derived(report.slides);
  const lastIndex = $derived(slides.length - 1);
  const currentIndex = $derived(Math.min(activeIndex, lastIndex));
  const activeSlide = $derived(slides[currentIndex]);
  const notice = $derived(warning?.message ?? sparseNotice);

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
      case 'identity':
        return report.identity.palette;
      case 'share-poster':
        return report.sharePalette;
    }
  }

  const activePalette = $derived(paletteFor(activeSlide));
  const cssVars = $derived(paletteToCssVars(activePalette));

  $effect(() => {
    void report;
    activeIndex = 0;
  });

  $effect(() => () => player.stop());

  $effect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = query.matches;
    const update = (event: MediaQueryListEvent) => (reducedMotion = event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  });

  function goTo(index: number) {
    const target = Math.max(0, Math.min(lastIndex, index));
    if (target === currentIndex) return;
    if (activeSlide === 'top-song') player.stop();
    direction = target > currentIndex ? 1 : -1;
    activeIndex = target;
    scenarioMenuOpen = false;
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  }

  const next = () => goTo(currentIndex + 1);
  const prev = () => goTo(currentIndex - 1);

  function isEditableTarget(target: EventTarget | null) {
    return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    if (isEditableTarget(event.target)) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    const actions: Record<string, () => void> = {
      ArrowRight: next,
      ArrowLeft: prev,
      Home: () => goTo(0),
      End: () => goTo(lastIndex),
      Escape: () => (scenarioMenuOpen = false),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  function gestures(node: HTMLElement) {
    let origin: { x: number; y: number; id: number } | null = null;

    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      origin = { x: event.clientX, y: event.clientY, id: event.pointerId };
    };

    const up = (event: PointerEvent) => {
      if (!origin || origin.id !== event.pointerId) return;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      origin = null;

      if (Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) next();
        else prev();
        return;
      }

      const isTap = Math.abs(dx) < TAP_TOLERANCE && Math.abs(dy) < TAP_TOLERANCE;
      const target = event.target instanceof Element ? event.target : null;
      if (!isTap || target?.closest(INTERACTIVE_SELECTOR)) return;
      if (window.getSelection()?.toString()) return;

      const bounds = node.getBoundingClientRect();
      if (event.clientX - bounds.left < bounds.width / 3) prev();
      else next();
    };

    const cancel = () => (origin = null);

    node.addEventListener('pointerdown', down);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
    };
  }

  function selectScenario(id: DemoScenarioId) {
    scenarioMenuOpen = false;
    if (id !== currentScenarioId) onSelectScenario(id);
  }

  const pad = (value: number) => String(value).padStart(2, '0');
  const enterDistance = $derived(reducedMotion ? 0 : 28 * direction);
  const enterDuration = $derived(reducedMotion ? 0 : 420);
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="ambient" style={cssVars}>
  <div class="ambient-wash" aria-hidden="true"></div>

  <div class="stage">
    <header class="chrome">
      <nav class="progress" aria-label="章节">
        {#each slides as slide, index (slide)}
          <button
            type="button"
            class="progress-segment"
            class:is-done={index < currentIndex}
            class:is-active={index === currentIndex}
            aria-label={`${pad(index + 1)} ${CHAPTER_LABELS[slide]}`}
            aria-current={index === currentIndex ? 'step' : undefined}
            onclick={() => goTo(index)}
          >
            <span class="progress-line"></span>
          </button>
        {/each}
      </nav>

      <div class="header-row">
        <p class="locator">
          <span class="tabular index">{pad(currentIndex + 1)} / {pad(slides.length)}</span>
          <span class="chapter">{CHAPTER_LABELS[activeSlide]}</span>
        </p>

        <div class="header-actions">
          {#if scenarios.length > 0}
            <button
              type="button"
              class="chrome-button"
              aria-expanded={scenarioMenuOpen}
              aria-controls="scenario-menu"
              onclick={() => (scenarioMenuOpen = !scenarioMenuOpen)}
            >
              示例
            </button>
          {/if}
          <button type="button" class="chrome-button" onclick={onOpenTierB}>
            深度
            {#if report.tierB}
              <span class="badge" aria-label="已载入">B</span>
            {/if}
          </button>
          <button type="button" class="chrome-button" onclick={onBackToLanding}>首页</button>
        </div>
      </div>

      {#if scenarioMenuOpen}
        <ul class="scenario-menu" id="scenario-menu" transition:fly={{ y: -6, duration: enterDuration ? 220 : 0 }}>
          {#each scenarios as scenario (scenario.id)}
            <li>
              <button
                type="button"
                class="scenario-option"
                class:is-current={scenario.id === currentScenarioId}
                aria-current={scenario.id === currentScenarioId ? 'true' : undefined}
                onclick={() => selectScenario(scenario.id)}
              >
                <span class="swatch" style={`background: ${scenario.accentHex}`}></span>
                <span class="scenario-title">{scenario.title}</span>
                <span class="scenario-kind">{scenario.category === 'persona' ? '听众' : '边界'}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}

      {#if notice}
        <p class="notice" role="status">
          <span class="notice-mark">注</span>
          <span>{notice}</span>
        </p>
      {/if}
    </header>

    <main class="canvas" {@attach gestures}>
      <span class="edge-zone edge-left" aria-hidden="true"></span>
      <span class="edge-zone edge-right" aria-hidden="true"></span>

      {#key activeSlide}
        <div
          class="slide-frame"
          in:fly={{ x: enterDistance, duration: enterDuration, easing: cubicOut, opacity: 0 }}
        >
          {#if activeSlide === 'color-ribbon'}
            <Slide01ColorRibbon {report} />
          {:else if activeSlide === 'top-song'}
            <Slide02TopSong {report} {player} />
          {:else if activeSlide === 'top-songs'}
            <Slide03TopSongs {report} />
          {:else if activeSlide === 'artists-albums'}
            <Slide04ArtistsAlbums {report} />
          {:else if activeSlide === 'release-era'}
            <Slide05ReleaseEra {report} />
          {:else if activeSlide === 'new-vs-old'}
            <Slide06NewVsOld {report} />
          {:else if activeSlide === 'composers'}
            <Slide07Composers {report} />
          {:else if activeSlide === 'genre-map'}
            <Slide08GenreMap {report} />
          {:else if activeSlide === 'identity'}
            <Slide09Identity {report} />
          {:else if activeSlide === 'share-poster'}
            <Slide10SharePoster {report} onRestart={() => goTo(0)} {onBackToLanding} />
          {/if}
        </div>
      {/key}
    </main>

    <footer class="pager">
      <button type="button" class="pager-button" onclick={prev} disabled={currentIndex === 0}>上一页</button>
      <span class="key-hint tabular" aria-hidden="true">← / →</span>
      <button type="button" class="pager-button" onclick={next} disabled={currentIndex === lastIndex}>下一页</button>
    </footer>
    <p class="colophon">数据只在你的浏览器里计算 · 与 Apple 无关</p>
  </div>
</div>

<style>
  .ambient {
    position: relative;
    min-height: 100dvh;
    background-color: var(--bg);
    color: var(--text-primary);
    transition:
      background-color var(--duration-color) var(--ease-editorial),
      color var(--duration-color) var(--ease-editorial);
  }

  .ambient-wash {
    display: none;
  }

  .stage {
    position: relative;
    max-width: var(--stage-max-width);
    min-height: 100dvh;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    background-color: var(--bg);
    transition: background-color var(--duration-color) var(--ease-editorial);
  }

  @media (min-width: 560px) {
    .ambient {
      background-color: color-mix(in srgb, var(--bg) 62%, #050505);
    }

    .ambient-wash {
      display: block;
      position: fixed;
      inset: 0;
      pointer-events: none;
      background:
        radial-gradient(60% 50% at 50% 30%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 70%),
        radial-gradient(80% 60% at 50% 100%, color-mix(in srgb, var(--bg) 70%, transparent), transparent 80%);
      transition: background var(--duration-color) var(--ease-editorial);
    }

    .stage {
      box-shadow:
        0 0 0 1px var(--border),
        0 40px 120px -40px rgba(0, 0, 0, 0.6);
    }
  }

  .chrome {
    position: sticky;
    top: 0;
    z-index: 5;
    padding: calc(env(safe-area-inset-top) + 12px) 20px 10px;
    background: linear-gradient(to bottom, var(--bg) 70%, color-mix(in srgb, var(--bg) 0%, transparent));
    font-family: var(--font-ui);
  }

  .progress {
    display: flex;
    gap: 3px;
  }

  .progress-segment {
    flex: 1;
    padding: 6px 0;
    border: 0;
    background: none;
    cursor: pointer;
  }

  .progress-line {
    display: block;
    height: 1px;
    background: var(--border);
    transition: background-color var(--duration-slide) var(--ease-editorial);
  }

  .progress-segment.is-done .progress-line {
    background: var(--text-muted);
  }

  .progress-segment.is-active .progress-line {
    height: 2px;
    background: var(--text-primary);
  }

  .progress-segment:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 8px;
  }

  .locator {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
    font-size: 12px;
    letter-spacing: 0.02em;
  }

  .index {
    color: var(--text-muted);
    font-size: 11px;
  }

  .chapter {
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .header-actions {
    display: flex;
    gap: 4px;
    flex-shrink: 0;
  }

  .chrome-button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 9px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: transparent;
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
    cursor: pointer;
    transition:
      color 200ms ease,
      border-color 200ms ease;
  }

  .chrome-button:hover,
  .chrome-button:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-muted);
    outline: none;
  }

  .badge {
    display: inline-grid;
    place-items: center;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--bg);
    font-family: var(--font-mono);
    font-size: 9px;
  }

  .scenario-menu {
    list-style: none;
    margin: 10px 0 0;
    padding: 6px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    background: var(--bg);
  }

  .scenario-option {
    display: grid;
    grid-template-columns: 10px 1fr auto;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 2px;
    border: 0;
    background: none;
    text-align: left;
    font-size: 13px;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .scenario-option:hover,
  .scenario-option:focus-visible,
  .scenario-option.is-current {
    color: var(--text-primary);
    outline: none;
  }

  .swatch {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  .scenario-kind {
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .notice {
    display: flex;
    gap: 10px;
    margin: 10px 0 0;
    padding: 8px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .notice-mark {
    flex-shrink: 0;
    font-family: var(--font-display);
    font-style: italic;
    color: var(--accent);
  }

  .canvas {
    position: relative;
    flex: 1;
    touch-action: pan-y;
    overflow: hidden;
  }

  .slide-frame {
    padding: 8px 24px 32px;
  }

  .edge-zone {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 18%;
    pointer-events: none;
    opacity: 0;
    transition: opacity 260ms ease;
  }

  .edge-left {
    left: 0;
    background: linear-gradient(to right, color-mix(in srgb, var(--text-primary) 5%, transparent), transparent);
  }

  .edge-right {
    right: 0;
    background: linear-gradient(to left, color-mix(in srgb, var(--text-primary) 5%, transparent), transparent);
  }

  @media (hover: hover) and (pointer: fine) {
    .canvas:hover .edge-zone {
      opacity: 1;
    }
  }

  .pager {
    position: sticky;
    bottom: 0;
    z-index: 4;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 20px calc(env(safe-area-inset-bottom) + 10px);
    border-top: 1px solid var(--border);
    background: var(--bg);
    font-family: var(--font-ui);
    transition: background-color var(--duration-color) var(--ease-editorial);
  }

  .pager-button {
    padding: 6px 0;
    border: 0;
    background: none;
    font-size: 12px;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .pager-button:hover:not(:disabled),
  .pager-button:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  .pager-button:disabled {
    color: var(--text-muted);
    opacity: 0.4;
    cursor: default;
  }

  .key-hint {
    font-size: 10px;
    color: var(--text-muted);
    opacity: 0;
    transition: opacity 200ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .stage:hover .key-hint {
      opacity: 1;
    }
  }

  .colophon {
    margin: 0;
    padding: 0 20px 14px;
    background: var(--bg);
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.04em;
    text-align: center;
    color: var(--text-muted);
  }
</style>
