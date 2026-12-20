<script lang="ts">
  import ReadingText from '../../ui/ReadingText.svelte';
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { titleTrackMinimum } from '../../eligibility';
  import { heroCover } from '../../motion/ribbon-drop';
  import { observeReducedMotion, prefersReducedMotion } from '../../motion/transition';
  import { fitReading } from '../../ui/reading-layout';
  import { i18n } from '../../i18n/store.svelte';
  import { formatRecordSpan } from '../../i18n/record-span';
  import { resolveSides } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onOpenFacts?: () => void;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const SPLIT_MS = 200;
  const SETTLE_MS = 260;
  const REVEAL_MS = 1000;
  const SPLIT_SHIFT = 50;
  const DRAG_SLOP = 8;
  const SWAP_DISTANCE = 44;
  let flipped = $state(false);
  let phase = $state<'split' | 'settle' | null>(null);
  let swapDir = $state<-1 | 1>(-1);
  let vinylTurn = $state(0);
  let dragX = $state(0);
  let dragging = $state(false);
  let reducedMotion = $state(prefersReducedMotion());
  let airborne = $state(false);
  let opened = $state(prefersReducedMotion());
  let revealing = $state(false);
  let recordStage = $state<HTMLElement>();
  let press: { pointerId: number; startX: number; startY: number } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));
  $effect(() => () => {
    timers.forEach(clearTimeout);
    onTintOverride?.(null);
  });

  $effect(() => {
    let settle = 0;
    const frame = requestAnimationFrame(() => {
      settle = requestAnimationFrame(() => {
        if (!airborne) openRecord();
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(settle);
    };
  });

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const shown = $derived(flipped && sideB ? sideB : sideA);
  const verdict = $derived(report.portrait.verdict);

  $effect(() => {
    onTintOverride?.(buildSlidePalette(shown.artwork));
  });

  const archetype = $derived(verdict.archetypeKey);
  const total = $derived(report.portrait.tracks.length);
  const portraitLine = $derived(archetype
    ? verdict.aside
    : total < titleTrackMinimum
      ? i18n.t('coverage.trackGap', { count: total, n: titleTrackMinimum - total })
      : i18n.t('coverage.partial'));
  const title = $derived(archetype ? verdict.title : i18n.t('poster.personalTitle'));

  const yearOf = (song: RankedSong) => report.portrait.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  const shownYear = $derived(yearOf(shown));
  const span = $derived.by(() => {
    if (!sideB) return null;
    const yearA = yearOf(sideA);
    const yearB = yearOf(sideB);
    if (yearA <= 0 || yearB <= 0) return null;
    return { yearA, yearB, gap: Math.abs(yearA - yearB) };
  });
  const spanNote = $derived(span ? formatRecordSpan(i18n.locale, span.yearA, span.yearB, span.gap) : null);
  const markA = $derived(i18n.t('slide09.sideAMark', { rank: sideA.rank }));
  const markB = $derived(sideB ? i18n.t('slide09.sideBMark', { rank: sideB.rank }) : null);
  const activeLabel = $derived(flipped && markB ? markB : markA);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  function later(ms: number, run: () => void) {
    const id = setTimeout(() => {
      timers = timers.filter((entry) => entry !== id);
      run();
    }, ms);
    timers.push(id);
  }

  function openRecord() {
    airborne = false;
    if (opened) return;
    opened = true;
    if (reducedMotion) return;
    revealing = true;
    later(REVEAL_MS, () => {
      revealing = false;
    });
  }

  function trackLanding(state: 'pending' | 'landed') {
    if (state === 'landed') openRecord();
    else if (!opened) airborne = true;
  }

  function flipRecord(direction: -1 | 1 = -1) {
    if (!sideB || !opened || phase !== null) return;
    dragging = false;
    dragX = 0;
    revealing = false;
    vinylTurn += direction * 360;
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
    if (!isFront && !opened) return 'translate3d(0px, 0px, 0) scale(0.9) rotate(0deg)';
    if (phase === 'split') {
      const shift = isFront ? swapDir * SPLIT_SHIFT : -swapDir * SPLIT_SHIFT;
      return isFront
        ? `translate3d(${shift}%, 4px, 0) scale(0.93) rotate(${swapDir * 4}deg)`
        : `translate3d(${shift}%, -4px, 0) scale(0.96) rotate(${-swapDir * 2.5}deg)`;
    }
    if (!isFront) return 'translate3d(-24px, 6px, 0) scale(0.9) rotate(-2.8deg)';
    if (!dragX) return 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
    const turn = Math.max(-6, Math.min(6, dragX * 0.04));
    return `translate3d(${dragX.toFixed(1)}px, 0px, 0) scale(1) rotate(${turn.toFixed(2)}deg)`;
  }

  const vinylShift = $derived(opened ? 'translate3d(0%, 0, 0)' : 'translate3d(-28%, 0, 0)');
  const vinylTransform = $derived(`${vinylShift} rotate(${opened ? vinylTurn : -32}deg)`);

  function recordDown(event: PointerEvent) {
    if (!sideB) return;
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    recordStage?.setPointerCapture(event.pointerId);
    press = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
  }

  function recordMove(event: PointerEvent) {
    if (!press || press.pointerId !== event.pointerId || !opened || phase !== null) return;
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

{#snippet vinyl(labelHex: string)}
  <span class="vinyl-shadow" style={`transform: ${vinylShift}`} aria-hidden="true"></span>
  <span class="vinyl-disc" style={`transform: ${vinylTransform}`} aria-hidden="true">
    <span class="vinyl-label" style={`background-color: ${normalizeHex(labelHex)}`}></span>
    <span class="engraving tabular" class:is-shown={!flipped || !markB}>{markA}</span>
    {#if markB}
      <span class="engraving tabular" class:is-shown={flipped}>{markB}</span>
    {/if}
  </span>
  <span class="vinyl-sheen" style={`transform: ${vinylShift}`} aria-hidden="true"></span>
{/snippet}

<article class="slide">
  <header class="persona">
    <p class="kicker">{i18n.t('slide09.kicker')}</p>
    <h1 class="title" {@attach node => fitReading(node, i18n.locale, '', 'title')}>{title}</h1>
    <p class="portrait" {@attach node => fitReading(node, i18n.locale)}><ReadingText text={portraitLine} /></p>
  </header>

  <section class="record" aria-label={i18n.t('slide09.doubleSide')}>
    <p class="section-label">{i18n.t('slide09.doubleSide')}</p>

    <div class="sleeve-row">
      {#if sideB}
        <button
          data-action="identity-flip"
          bind:this={recordStage}
          type="button"
          class="deck"
          class:is-airborne={airborne}
          class:is-tucked={!opened}
          class:is-revealing={revealing}
          class:is-dragging={dragging}
          class:is-split={phase === 'split'}
          class:is-settle={phase === 'settle'}
          aria-pressed={flipped}
          aria-label={`${activeLabel}: ${shown.name}, ${i18n.t('slide09.flip')}`}
          data-interactive
          data-local-drag
          onpointerdown={recordDown}
          onpointermove={recordMove}
          onpointerup={recordUp}
          onpointercancel={recordCancel}
          onclick={recordKey}
        >
          {@render vinyl(shown.artwork.bgColor)}
          <span
            class="sleeve-card"
            class:is-front={!flipped}
            class:is-back={flipped}
            style={`transform: ${sleeveTransform('a')}`}
            use:heroCover={{
              key: sideA.artwork.url,
              artworkUrl: sideA.artwork.url,
              rank: sideA.rank,
              total: ribbonTotal,
              hex: sideA.artwork.bgColor,
              disabled: flipped,
              onLanding: trackLanding,
            }}
          >
            <img src={sideA.artwork.url} alt="" width="212" height="212" decoding="async" draggable="false" />
            <span class="dim" aria-hidden="true"></span>
          </span>
          <span
            class="sleeve-card"
            class:is-front={flipped}
            class:is-back={!flipped}
            style={`transform: ${sleeveTransform('b')}`}
            use:heroCover={{
              key: sideB.artwork.url,
              artworkUrl: sideB.artwork.url,
              rank: sideB.rank,
              total: ribbonTotal,
              hex: sideB.artwork.bgColor,
              disabled: !flipped,
              onLanding: trackLanding,
            }}
          >
            <img src={sideB.artwork.url} alt="" width="212" height="212" decoding="async" draggable="false" />
            <span class="dim" aria-hidden="true"></span>
          </span>
        </button>
      {:else}
        <span
          class="deck is-solo"
          class:is-airborne={airborne}
          class:is-tucked={!opened}
          class:is-revealing={revealing}
        >
          {@render vinyl(sideA.artwork.bgColor)}
          <span
            class="sleeve-card is-front"
            use:heroCover={{
              key: sideA.artwork.url,
              artworkUrl: sideA.artwork.url,
              rank: sideA.rank,
              total: ribbonTotal,
              hex: sideA.artwork.bgColor,
              onLanding: trackLanding,
            }}
          >
            <img src={sideA.artwork.url} alt={sideA.name} width="212" height="212" decoding="async" />
          </span>
        </span>
      {/if}
    </div>

    <div class="readout" aria-live="polite">
      <p class="readout-title">
        <span class="readout-name">{shown.name}</span>
      </p>
      <p class="readout-meta tabular">
        <span class="readout-artist">{shown.artistName}</span>
        {#if shownYear > 0}
          <span class="readout-year">{shownYear}</span>
        {/if}
      </p>
    </div>

    {#if spanNote}
      <p class="span-note tabular" {@attach node => fitReading(node, i18n.locale, '', 'caption')}><ReadingText text={spanNote} /></p>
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
    font-weight: var(--display-weight, 400);
    font-size: clamp(34px, 10vw, 46px);
    line-height: 1.08;
    letter-spacing: -0.01em;
    text-wrap: balance;
    word-break: normal;
    overflow-wrap: break-word;
    line-break: strict;
  }

  .portrait {
    margin: 4px 0 0;
    max-width: 32em;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(15px, 4.1vw, 18px);
    line-height: 1.58;
    letter-spacing: 0;
    color: var(--text-secondary);
    text-wrap: pretty;
    word-break: normal;
    overflow-wrap: break-word;
    line-break: strict;
  }

  .record {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;
  }

  .section-label {
    align-self: stretch;
    text-align: left;
  }

  .sleeve-row {
    display: flex;
    justify-content: center;
    padding: 8px 48px 4px 18px;
  }

  .deck {
    --spin-ease: cubic-bezier(0.32, 0.72, 0, 1);
    --record-spring: linear(0, 0.004 0.9%, 0.023 2.3%, 0.066 4%, 0.133 6%, 0.22 8.1%, 0.323 10.5%, 0.434 13%, 0.546 15.7%, 0.652 18.5%, 0.747 21.5%, 0.828 24.5%, 0.894 27.7%, 0.945 31%, 0.981 34.4%, 1.004 37.9%, 1.018 41.5%, 1.024 45.2%, 1.025 48.9%, 1.023 52.8%, 1.019 56.7%, 1.015 60.7%, 1.01 64.8%, 1.007 68.9%, 1.004 73.2%, 1.002 77.5%, 1.001 81.8%, 1 86.3%, 0.999 90.8%, 0.999 95.4%, 1);
    position: relative;
    isolation: isolate;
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

  .vinyl-shadow,
  .vinyl-disc,
  .vinyl-sheen {
    position: absolute;
    top: 4%;
    left: 33%;
    z-index: 0;
    width: 92%;
    height: 92%;
    border-radius: 50%;
    pointer-events: none;
    will-change: transform;
    transition: transform 620ms var(--spin-ease);
  }

  .vinyl-shadow {
    box-shadow:
      0 1px 1.5px rgba(0, 0, 0, 0.4),
      0 5px 10px -3px rgba(0, 0, 0, 0.34),
      0 18px 30px -14px rgba(0, 0, 0, 0.6);
  }

  .vinyl-disc {
    background:
      radial-gradient(circle, transparent 0 22%, #0e0e0e 22.5% 24%, transparent 24.5%),
      repeating-radial-gradient(circle, #171717 0 1.5px, #0b0b0b 1.5px 3px);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.05),
      inset 0 0 0 3px rgba(0, 0, 0, 0.5);
  }

  .vinyl-sheen {
    background: conic-gradient(
      from 190deg,
      rgba(255, 255, 255, 0.09),
      transparent 22%,
      rgba(255, 255, 255, 0.05) 48%,
      transparent 74%,
      rgba(255, 255, 255, 0.08) 92%,
      transparent
    );
  }

  .vinyl-label {
    position: absolute;
    inset: 34.45%;
    border-radius: 50%;
    background-image: radial-gradient(circle closest-side, #111 0 18%, transparent 19.5%);
    transition: background-color 420ms var(--ease-color);
  }

  .engraving {
    position: absolute;
    top: 50%;
    left: 88%;
    writing-mode: vertical-rl;
    transform: translate(-50%, -50%);
    font-family: var(--font-ui);
    font-size: 9.5px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    white-space: nowrap;
    color: #f0e6ce;
    text-shadow:
      0 -0.5px 0 rgba(0, 0, 0, 0.75),
      0 0.5px 0 rgba(255, 255, 255, 0.16);
    opacity: 0;
    transition: opacity 220ms ease;
  }

  .engraving.is-shown {
    opacity: 0.92;
  }

  .deck.is-tucked .engraving {
    opacity: 0;
  }

  .deck.is-revealing .engraving {
    transition: opacity 360ms ease 420ms;
  }

  .deck.is-airborne .vinyl-shadow,
  .deck.is-airborne .vinyl-disc,
  .deck.is-airborne .vinyl-sheen,
  .deck.is-airborne .sleeve-card.is-back {
    visibility: hidden;
  }

  .deck.is-revealing .vinyl-shadow,
  .deck.is-revealing .vinyl-disc,
  .deck.is-revealing .vinyl-sheen {
    transition: transform 900ms var(--record-spring);
  }

  .deck.is-revealing .sleeve-card.is-back {
    transition: transform 900ms var(--record-spring) 90ms;
  }

  .sleeve-card {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 4px;
    background: var(--bg-elevated);
    box-shadow:
      0 1px 2px rgba(0, 0, 0, 0.24),
      0 8px 16px -8px rgba(0, 0, 0, 0.38),
      0 26px 44px -24px rgba(0, 0, 0, 0.62);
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
    box-shadow:
      0 1px 2px rgba(0, 0, 0, 0.24),
      6px 0 14px -8px rgba(0, 0, 0, 0.55),
      0 8px 16px -8px rgba(0, 0, 0, 0.38),
      0 26px 44px -24px rgba(0, 0, 0, 0.62);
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
    text-wrap: balance;
  }

  .readout p.readout-title {
    align-items: flex-start;
  }

  .readout-name {
    min-width: 0;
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
    overflow-wrap: anywhere;
  }

  .readout-year {
    flex: none;
  }

  .span-note {
    max-width: 28em;
    margin: 2px 0 0;
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.5;
    letter-spacing: 0.01em;
    color: var(--text-secondary);
    text-wrap: balance;
  }

  .portrait:lang(zh) {
    text-wrap: wrap;
    text-rendering: auto;
    text-autospace: no-autospace;
  }

  .record:lang(zh),
  .readout-name:lang(zh) {
    text-align: start;
  }

  .readout:lang(zh) {
    align-items: flex-start;
  }

  .readout:lang(zh) p,
  .span-note:lang(zh) {
    text-wrap: pretty;
    line-height: 1.55;
  }

  .span-note:lang(zh) {
    align-self: flex-start;
    font-size: 13px;
    letter-spacing: normal;
  }

  @media (prefers-reduced-motion: reduce) {
    .sleeve-card,
    .vinyl-shadow,
    .vinyl-disc,
    .vinyl-sheen,
    .engraving,
    .deck.is-revealing .vinyl-shadow,
    .deck.is-revealing .vinyl-disc,
    .deck.is-revealing .vinyl-sheen,
    .deck.is-revealing .engraving,
    .deck.is-revealing .sleeve-card.is-back {
      transition: none;
    }
  }

  @media (min-width: 720px) {
    .slide {
      align-items: center;
    }
  }
</style>
