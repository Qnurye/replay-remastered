<script lang="ts">
  import type { PortraitArchetypeKey, PortraitFocusPole, PortraitFormatPole, PortraitStance, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { ARCHETYPE_TITLES } from '../../copy/zh';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { observeReducedMotion } from '../../motion/transition';
  import { liquidGlass } from '../../ui/liquid-glass';
  import { i18n } from '../../i18n/store.svelte';
  import type { MessageKey } from '../../i18n';
  import { resolveSides } from './Slide05ReleaseEra.svelte';
  import { countLabel } from './Slide07Composers.svelte';

  interface Props {
    report: ReplayReport;
    onOpenFacts?: () => void;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const SPLIT_MS = 200;
  const SETTLE_MS = 260;
  const DRAG_SLOP = 8;
  const SWAP_DISTANCE = 44;

  const VAGUE = /碰个面|最暗的那格|最亮的那格|接通了/;
  const FORMAT_KEYS: Record<PortraitFormatPole, MessageKey> = { album: 'slide09.formatAlbum', single: 'slide09.formatSingle' };
  const STANCE_KEYS: Record<PortraitStance, MessageKey> = {
    archival: 'slide09.stanceArchival',
    balanced: 'slide09.stanceBalanced',
    fresh: 'slide09.stanceFresh',
  };
  const FOCUS_KEYS: Record<PortraitFocusPole, MessageKey> = { loyal: 'slide09.focusLoyal', open: 'slide09.focusOpen' };
  const VERBOSE_TAIL =
    /\s*[(\[（【][^()\[\]（）【】]*(?:recording|recorded|remaster|version|edition|live|mono|stereo|mix|take|录音|版|重制|现场)[^()\[\]（）【】]*[)\]）】]\s*$/i;
  const DASH_TAIL = /\s+[-–—]\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|live|mono|stereo|single version|radio edit)\b.*$/i;

  function compactTitle(title: string) {
    let next = title.trim();
    for (let pass = 0; pass < 3; pass += 1) {
      const stripped = next.replace(VERBOSE_TAIL, '').replace(DASH_TAIL, '').trim();
      if (!stripped || stripped === next) break;
      next = stripped;
    }
    return next || title;
  }

  let flipped = $state(false);
  let phase = $state<'split' | 'settle' | null>(null);
  let swapDir = $state<-1 | 1>(-1);
  let dragX = $state(0);
  let dragging = $state(false);
  let reducedMotion = $state(false);
  let recordStage = $state<HTMLElement>();
  let press: { pointerId: number; startX: number; startY: number } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));
  $effect(() => () => {
    timers.forEach(clearTimeout);
    onTintOverride?.(null);
  });

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const shown = $derived(flipped && sideB ? sideB : sideA);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);
  const verdict = $derived(report.portrait.verdict);

  $effect(() => {
    onTintOverride?.(buildSlidePalette(shown.artwork));
  });

  const formatRatio = $derived(verdict.format.base ? verdict.format.ratio : report.artistsAndAlbums.overlapRatio);
  const stance = $derived<PortraitStance>(report.portrait.split.stance ?? report.newVsOld.stance);
  const focusRatio = $derived.by(() => {
    if (verdict.focus.base) return verdict.focus.ratio;
    const counts = new Map<string, number>();
    for (const song of tracks) {
      const key = song.artistName.trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const top = [...counts.values()].sort((a, b) => b - a).slice(0, 5);
    return tracks.length ? top.reduce((sum, count) => sum + count, 0) / tracks.length : 0;
  });
  const focusPct = $derived(Math.round(focusRatio * 100));

  const archetypeKey = $derived.by<PortraitArchetypeKey | null>(() => {
    if (verdict.archetypeKey) return verdict.archetypeKey;
    if (report.summaryCounts.songs < 10) return null;
    const format: PortraitFormatPole = formatRatio >= 0.45 ? 'album' : 'single';
    const focus: PortraitFocusPole = focusRatio >= 0.35 ? 'loyal' : 'open';
    return `${format}-${stance}-${focus}`;
  });

  const title = $derived.by(() => {
    if (verdict.title.trim()) return verdict.title;
    if (archetypeKey && i18n.isZh) return ARCHETYPE_TITLES[archetypeKey];
    return i18n.quote(compactTitle(sideA.name));
  });

  const aside = $derived.by<string[]>(() => {
    if (verdict.aside.trim() && !VAGUE.test(verdict.aside)) return [verdict.aside];
    const format: PortraitFormatPole = formatRatio >= 0.45 ? 'album' : 'single';
    return [i18n.t(FORMAT_KEYS[format]), i18n.t(STANCE_KEYS[stance]), `${i18n.t('slide09.focusLabel')} ${focusPct}%`];
  });

  const chips = $derived.by(() => {
    if (!archetypeKey) return [];
    const [format, era, focus] = archetypeKey.split('-') as [PortraitFormatPole, PortraitStance, PortraitFocusPole];
    return [
      { id: 'format', type: i18n.t('slide09.formatLabel'), value: i18n.t(FORMAT_KEYS[format]) },
      { id: 'stance', type: i18n.t('slide09.stanceLabel'), value: i18n.t(STANCE_KEYS[era]) },
      { id: 'focus', type: i18n.t('slide09.focusLabel'), value: i18n.t(FOCUS_KEYS[focus]) },
    ];
  });

  const yearOf = (song: RankedSong) => report.portrait.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  const shownYear = $derived(yearOf(shown));
  const span = $derived.by(() => {
    if (!sideB) return null;
    const yearA = yearOf(sideA);
    const yearB = yearOf(sideB);
    if (yearA <= 0 || yearB <= 0) return null;
    return { yearA, yearB, gap: Math.abs(yearA - yearB) };
  });
  const activeLabel = $derived(
    flipped && sideB ? i18n.t('slide09.sideBMark', { rank: sideB.rank }) : i18n.t('slide09.sideAMark', { rank: sideA.rank }),
  );
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  function later(ms: number, run: () => void) {
    const id = setTimeout(() => {
      timers = timers.filter((entry) => entry !== id);
      run();
    }, ms);
    timers.push(id);
  }

  function flipRecord(direction: -1 | 1 = -1) {
    if (!sideB || phase !== null) return;
    dragging = false;
    dragX = 0;
    if (reducedMotion) {
      flipped = !flipped;
      return;
    }
    swapDir = direction;
    phase = 'split';
    later(SPLIT_MS, () => {
      flipped = !flipped;
      phase = 'settle';
      later(SETTLE_MS, () => {
        phase = null;
      });
    });
  }

  function sleeveTransform(face: 'a' | 'b') {
    const isFront = (face === 'b') === flipped;
    if (phase === 'split') {
      const shift = isFront ? swapDir * 44 : -swapDir * 44;
      return isFront
        ? `translate3d(${shift}%, 4px, 0) scale(0.93) rotate(${swapDir * 4}deg)`
        : `translate3d(${shift}%, -4px, 0) scale(0.96) rotate(${-swapDir * 2.5}deg)`;
    }
    if (!isFront) return 'translate3d(-24px, 6px, 0) scale(0.9) rotate(-2.8deg)';
    if (!dragX) return 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
    const turn = Math.max(-6, Math.min(6, dragX * 0.04));
    return `translate3d(${dragX.toFixed(1)}px, 0px, 0) scale(1) rotate(${turn.toFixed(2)}deg)`;
  }

  function recordDown(event: PointerEvent) {
    if (!sideB) return;
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    recordStage?.setPointerCapture(event.pointerId);
    press = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
  }

  function recordMove(event: PointerEvent) {
    if (!press || press.pointerId !== event.pointerId || phase !== null) return;
    const dx = event.clientX - press.startX;
    if (!dragging && Math.abs(dx) < DRAG_SLOP) return;
    dragging = true;
    dragX = dx;
  }

  function recordUp(event: PointerEvent) {
    if (!press || press.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const dx = event.clientX - press.startX;
    const dy = event.clientY - press.startY;
    press = null;
    if (recordStage?.hasPointerCapture(event.pointerId)) recordStage.releasePointerCapture(event.pointerId);
    if (!dragging && Math.hypot(dx, dy) < DRAG_SLOP) {
      flipRecord(-1);
      return;
    }
    if (Math.abs(dx) >= SWAP_DISTANCE) {
      flipRecord(dx < 0 ? -1 : 1);
      return;
    }
    dragging = false;
    dragX = 0;
  }

  function recordCancel(event: PointerEvent) {
    if (press?.pointerId !== event.pointerId) return;
    press = null;
    dragging = false;
    dragX = 0;
  }

  function recordKey(event: MouseEvent) {
    if (event.detail === 0) flipRecord(-1);
  }
</script>

<article class="slide">
  <header class="persona">
    <p class="kicker">{i18n.t('slide09.kicker', { year: report.year })}</p>
    <h1 class="title">{title}</h1>
    <p class="slogan">{i18n.t('slide09.slogan')}</p>
    {#if !chips.length}
      <p class="aside">
        {#each aside as part, index (index)}
          <span>{part}</span>
        {/each}
      </p>
    {/if}
    {#if chips.length}
      <ul class="chips" aria-label={i18n.t('chapter.identity')}>
        {#each chips as chip (chip.id)}
          <li class="chip">
            <span class="chip-type">{chip.type}</span>
            <span class="chip-value">{chip.value}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </header>

  <section class="record" aria-label={i18n.t('slide09.doubleSide')}>
    <div class="record-head">
      <p class="section-label">{i18n.t('slide09.doubleSide')}</p>
      <p class="section-desc">{i18n.t('slide09.doubleSideDesc')}</p>
    </div>

    <div class="sleeve-row">
      {#if sideB}
        <button
          bind:this={recordStage}
          type="button"
          class="deck"
          class:is-dragging={dragging}
          class:is-split={phase === 'split'}
          class:is-settle={phase === 'settle'}
          aria-pressed={flipped}
          aria-label={`${activeLabel}: ${shown.name}, ${i18n.t('slide09.flip')}`}
          data-interactive
          onpointerdown={recordDown}
          onpointermove={recordMove}
          onpointerup={recordUp}
          onpointercancel={recordCancel}
          onclick={recordKey}
          use:heroCover={{
            key: shown.artwork.url,
            artworkUrl: shown.artwork.url,
            rank: shown.rank,
            total: ribbonTotal,
            hex: shown.artwork.bgColor,
          }}
        >
          <span class="vinyl-disc" class:is-flipped={flipped} style={`--label: ${normalizeHex(shown.artwork.bgColor)}`} aria-hidden="true"></span>
          <span
            class="sleeve-card"
            class:is-front={!flipped}
            class:is-back={flipped}
            style={`transform: ${sleeveTransform('a')}`}
          >
            <img src={sideA.artwork.url} alt="" width="212" height="212" decoding="async" draggable="false" />
            <span class="mark tabular">{i18n.t('slide09.sideAMark', { rank: sideA.rank })}</span>
            <span class="dim" aria-hidden="true"></span>
          </span>
          <span
            class="sleeve-card"
            class:is-front={flipped}
            class:is-back={!flipped}
            style={`transform: ${sleeveTransform('b')}`}
          >
            <img src={sideB.artwork.url} alt="" width="212" height="212" decoding="async" draggable="false" />
            <span class="mark tabular">{i18n.t('slide09.sideBMark', { rank: sideB.rank })}</span>
            <span class="dim" aria-hidden="true"></span>
          </span>
        </button>
      {:else}
        <span
          class="deck is-solo"
          use:heroCover={{
            key: shown.artwork.url,
            artworkUrl: shown.artwork.url,
            rank: shown.rank,
            total: ribbonTotal,
            hex: shown.artwork.bgColor,
          }}
        >
          <span class="vinyl-disc" style={`--label: ${normalizeHex(sideA.artwork.bgColor)}`} aria-hidden="true"></span>
          <span class="sleeve-card is-front">
            <img src={sideA.artwork.url} alt={sideA.name} width="212" height="212" decoding="async" />
            <span class="mark tabular">{i18n.t('slide09.sideAMark', { rank: sideA.rank })}</span>
          </span>
        </span>
      {/if}
    </div>

    {#if sideB}
      <p class="tap-hint">{i18n.t('slide09.tapHint')}</p>
    {/if}

    <div class="readout" aria-live="polite">
      <p class="readout-title">
        <span class="rank-pill tabular">#{shown.rank}</span>
        <span class="readout-name" title={shown.name}>{compactTitle(shown.name)}</span>
      </p>
      <p class="readout-meta tabular">
        <span class="readout-artist">{shown.artistName}</span>
        {#if shownYear > 0}
          <span class="readout-year">{shownYear}</span>
        {/if}
      </p>
    </div>

    {#if span}
      <p
        class="span tabular"
        aria-label={`${span.yearA} ${span.yearB}, ${span.gap ? countLabel('slide09.gapYears', { gap: span.gap }) : i18n.t('slide09.sameYear')}`}
        use:liquidGlass={{ variant: 'pill' }}
      >
        <span class="span-years">{span.yearA}<span class="span-arrow" aria-hidden="true"><svg viewBox="0 0 18 10" width="16" height="9"><path d="M1 5h16M4 2L1 5l3 3M14 2l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" /></svg></span>{span.yearB}</span>
        <span class="span-gap">{span.gap ? countLabel('slide09.gapYears', { gap: span.gap }) : i18n.t('slide09.sameYear')}</span>
      </p>
    {/if}
  </section>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 26px;
  }

  .persona {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .kicker,
  .section-label {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.08em;
    color: var(--text-secondary);
  }

  .title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(34px, 10vw, 46px);
    line-height: 1.08;
    letter-spacing: -0.01em;
  }

  .slogan {
    margin: 2px 0 0;
    font-family: var(--font-ui);
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-secondary);
    text-wrap: balance;
  }

  .aside {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin: 0;
    font-size: 14px;
    line-height: 1.55;
    color: var(--text-secondary);
  }

  .chips {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 4px 0 0;
    padding: 0;
  }

  .chip {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    padding: 6px 12px;
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 12px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  }

  .chip-type {
    color: var(--text-muted);
  }

  .chip-value {
    color: var(--text-primary);
  }

  .record {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;
  }

  .record-head {
    align-self: stretch;
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: left;
  }

  .section-desc {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.45;
    color: var(--text-muted);
  }

  .sleeve-row {
    display: flex;
    justify-content: center;
    padding: 8px 34px 4px 18px;
  }

  .deck {
    position: relative;
    display: block;
    width: 212px;
    height: 212px;
    padding: 0;
    border: 0;
    background: none;
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .deck.is-dragging {
    cursor: grabbing;
  }

  .deck.is-solo {
    cursor: default;
  }

  .deck:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 8px;
  }

  .vinyl-disc {
    position: absolute;
    top: 4%;
    left: 26%;
    z-index: 2;
    width: 92%;
    height: 92%;
    border-radius: 50%;
    pointer-events: none;
    background:
      radial-gradient(circle, #111 0 4%, var(--label) 4.5% 22%, #0e0e0e 22.5% 24%, transparent 24.5%),
      conic-gradient(from 190deg, rgba(255, 255, 255, 0.08), transparent 22%, rgba(255, 255, 255, 0.05) 48%, transparent 74%, rgba(255, 255, 255, 0.07) 92%, transparent),
      repeating-radial-gradient(circle, #171717 0 1.5px, #0b0b0b 1.5px 3px);
    box-shadow: 0 18px 34px -14px rgba(0, 0, 0, 0.72);
    transition: transform 520ms var(--ease-editorial);
  }

  .vinyl-disc.is-flipped {
    transform: rotate(180deg);
  }

  .sleeve-card {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 4px;
    background: var(--bg-elevated);
    box-shadow: 0 24px 48px -22px rgba(0, 0, 0, 0.68);
    transform-origin: 50% 60%;
    will-change: transform;
    transition: transform 380ms var(--ease-tactile);
  }

  .deck.is-dragging .sleeve-card.is-front {
    transition: none;
  }

  .deck.is-split .sleeve-card {
    transition: transform 200ms cubic-bezier(0.33, 0, 0.2, 1);
  }

  .deck.is-settle .sleeve-card {
    transition: transform 260ms cubic-bezier(0.45, 0, 0.15, 1);
  }

  .sleeve-card.is-front {
    z-index: 3;
  }

  .sleeve-card.is-back {
    z-index: 1;
  }

  .sleeve-card img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .dim {
    position: absolute;
    inset: 0;
    background: #0b0a09;
    opacity: 0;
    pointer-events: none;
    transition: opacity 280ms ease;
  }

  .sleeve-card.is-back .dim {
    opacity: 0.34;
  }

  .mark {
    position: absolute;
    left: 8px;
    top: 8px;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(17, 16, 15, 0.68);
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    line-height: 1.3;
    color: #fff;
  }

  .tap-hint {
    margin: -2px 0 0;
    font-family: var(--font-ui);
    font-size: 11px;
    color: var(--text-muted);
  }

  .readout {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    width: 100%;
    min-width: 0;
  }

  .readout p {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    max-width: 100%;
    min-width: 0;
    margin: 0;
    white-space: nowrap;
  }

  .rank-pill {
    flex: none;
    margin-top: 1px;
    padding: 1px 8px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 11px;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .readout p.readout-title {
    align-items: flex-start;
    white-space: normal;
  }

  .readout-name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    min-width: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    text-align: center;
    font-size: 15px;
    line-height: 1.4;
    color: var(--text-primary);
  }

  .readout-meta {
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-muted);
  }

  .readout-artist {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .readout-year {
    flex: none;
  }

  .span {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    padding: 6px 14px;
    border: 0;
    border-radius: 999px;
    font-family: var(--font-ui);
    font-size: 12px;
    white-space: nowrap;
    background: transparent;
  }

  .span-years {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--text-primary);
  }

  .span-arrow {
    color: var(--text-muted);
  }

  .span-gap {
    color: var(--text-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .sleeve-card,
    .vinyl-disc {
      transition: none;
    }
  }
</style>
