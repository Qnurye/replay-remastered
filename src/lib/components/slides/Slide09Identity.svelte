<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import { interruptDrag } from '../../motion/pointer-interruption';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import GenreMark from '../../ui/GenreMark.svelte';
  import { genreDesign } from '../../genre-design';
  import ReadingText from '../../ui/ReadingText.svelte';
  import type { ReplayReport, SlideTintHandler } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { turnRecord, type RecordTurn } from '../../motion/record-turn';
  import { heroCover } from '../../motion/ribbon-drop';
  import { observeReducedMotion, prefersReducedMotion } from '../../motion/transition';
  import { fitReading } from '../../ui/reading-layout';
  import LiquidGlassRenderer from '../../ui/LiquidGlassRenderer.svelte';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { alignSerifTitle } from '../../styles/align-serif-title';
  import { formatRecordRank } from '../../i18n/record-rank';
  import { recordingTitle, versionYear } from '../../recording-title';
  import { identityTracks } from '../../report-tracks';
  import { usePagePoster } from '../../poster/page';
  import { identityPoster } from '../../poster/pages/records';

  interface Props {
    report: ReplayReport;
    onTintOverride?: SlideTintHandler;
  }

  let { report, onTintOverride }: Props = $props();

  const REVEAL_MS = 1000;
  const PHASE_MS = { split: 200, settle: 260 } as const;
  const SPLIT_SHIFT = 50;
  const DRAG_SLOP = 8;
  const SWAP_DISTANCE = 44;
  let turn = $state.raw<RecordTurn>({ flipped: false, phase: null });
  const flipped = $derived(turn.flipped);
  const phase = $derived(turn.phase);
  let swapDir = $state<-1 | 1>(-1);
  let vinylTurn = $state(0);
  let dragX = $state(0);
  let held = $state.raw<{ front: string; back: string }>();
  const dragging = $derived(held !== undefined);
  let queuedFlip: -1 | 1 | undefined;
  let reducedMotion = $state(prefersReducedMotion());
  let airborne = $state(false);
  let opened = $state(prefersReducedMotion());
  let revealing = $state(false);
  let recordStage = $state<HTMLElement>();
  let press: { pointerId: number; startX: number; startY: number } | null = null;

  $effect(() => observeReducedMotion((value) => (reducedMotion = value)));
  $effect(() => () => onTintOverride?.(null));

  $effect(() => {
    if (!revealing) return;
    const timer = setTimeout(() => (revealing = false), REVEAL_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const step = phase;
    if (!step || dragging) return;
    const timer = setTimeout(() => {
      turn = turnRecord(turn, step === 'split' ? 'swap' : 'rest');
    }, reducedMotion ? 0 : PHASE_MS[step]);
    return () => clearTimeout(timer);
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

  const { a: sideA, b: sideB } = $derived(identityTracks(report));
  const shown = $derived(flipped && sideB ? sideB : sideA);
  const faces = $derived((sideB ? [sideA, sideB] : [sideA]).map(song => ({
    song,
    name: catalogLabel(recordingTitle(song, report.analysis.tracks)),
    version: versionYear(song, report.analysis.tracks),
    chartPosition: formatRecordRank(i18n.locale, song.appleRank),
  })));
  const shownName = $derived(faces.find(face => face.song === shown)?.name ?? catalogLabel(shown.name));
  const verdict = $derived(report.portrait.verdict);
  const design = $derived(genreDesign(verdict));
  const palette = $derived(buildSlidePalette(shown.artwork));

  $effect(() => {
    onTintOverride?.(palette, shown);
  });

  const portraitLine = $derived.by(() => {
    const { recordRanks, aside, summary, evidence } = verdict;
    if (recordRanks) return recordRanks.includes(shown.rank) ? aside : summary ?? evidence;
    return flipped && sideB ? summary ?? aside : aside;
  });
  const title = $derived(verdict.title);

  const activeLabel = $derived(i18n.t(flipped && sideB ? 'slide09.sideBMark' : 'slide09.sideAMark'));

  usePagePoster('identity', page => identityPoster(page, {
    design, portraitLine, flipped,
    song: shown, year: shown.releaseYear, back: flipped && sideB ? sideA : sideB,
  }));

  function openRecord() {
    airborne = false;
    if (opened) return;
    opened = true;
    if (queuedFlip) {
      flipRecord(queuedFlip);
      queuedFlip = undefined;
    } else {
      revealing = !reducedMotion;
    }
  }

  function trackLanding(state: 'pending' | 'landed') {
    if (state === 'landed') openRecord();
    else if (!opened) airborne = true;
  }

  function flipRecord(direction: -1 | 1 = -1) {
    if (!sideB) return;
    if (!opened) {
      queuedFlip = queuedFlip ? undefined : direction;
      return;
    }
    held = undefined;
    dragX = 0;
    revealing = false;
    vinylTurn += (phase === 'split' ? -swapDir : direction) * 360;
    swapDir = direction;
    turn = turnRecord(turn, reducedMotion ? 'instant' : 'flip');
  }

  function sleeveTransform(face: 'a' | 'b') {
    const isFront = (face === 'b') === flipped;
    if (held) {
      if (!isFront) return held.back;
      const angle = Math.max(-6, Math.min(6, dragX * 0.04));
      return `translate3d(${dragX.toFixed(1)}px, 0, 0) ${held.front} rotate(${angle.toFixed(2)}deg)`;
    }
    if (!isFront && !opened) return 'translate3d(0px, 0px, 0) scale(0.9) rotate(0deg)';
    if (phase === 'split') {
      const shift = isFront ? swapDir * SPLIT_SHIFT : -swapDir * SPLIT_SHIFT;
      return isFront
        ? `translate3d(${shift}%, 4px, 0) scale(0.93) rotate(${swapDir * 4}deg)`
        : `translate3d(${shift}%, -4px, 0) scale(0.96) rotate(${-swapDir * 2.5}deg)`;
    }
    if (!isFront) return 'translate3d(var(--back-x, -24px), var(--back-y, 6px), 0) scale(var(--back-scale, 0.9)) rotate(var(--back-tilt, -2.8deg))';
    return 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)';
  }

  const vinylShift = $derived(opened ? 'translate3d(0%, 0, 0)' : 'translate3d(var(--disc-inset, -28%), 0, 0)');
  const vinylTransform = $derived(`${vinylShift} rotate(${opened ? vinylTurn : -32}deg)`);

  function recordDown(event: PointerEvent) {
    if (!sideB || !event.isPrimary || press) return;
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    recordStage?.setPointerCapture(event.pointerId);
    press = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
  }

  function recordMove(event: PointerEvent) {
    if (!press || press.pointerId !== event.pointerId || !opened || !recordStage) return;
    const dx = event.clientX - press.startX;
    if (!dragging) {
      if (Math.abs(dx) < DRAG_SLOP || Math.abs(dx) < Math.abs(event.clientY - press.startY)) return;
      const front = recordStage.querySelector('.is-front');
      const back = recordStage.querySelector('.is-back');
      if (!front || !back) return;
      held = { front: getComputedStyle(front).transform, back: getComputedStyle(back).transform };
      revealing = false;
    }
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
    if (Math.abs(dx) >= SWAP_DISTANCE && (dragging || Math.abs(dx) > Math.abs(dy))) {
      flipRecord(dx < 0 ? -1 : 1);
      return;
    }
    held = undefined;
    dragX = 0;
  }

  function recordCancel(pointerId: number) {
    if (press?.pointerId !== pointerId) return;
    press = null;
    held = undefined;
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
  </span>
  <span class="vinyl-sheen" style={`transform: ${vinylShift}`} aria-hidden="true"></span>
{/snippet}

<article class="slide" class:styled={!!design} class:classical={design?.treatment === 'classical'}>
  <p class="page-title report-lead">{i18n.t('chapter.identity')}</p>

  <header class="persona">
    {#if design}
      <GenreMark {design} {palette} />
    {/if}
    <h1
      class="title"
      style:--characters={[...title].length}
      {@attach alignSerifTitle(title)}
      {@attach node => fitReading(node, i18n.locale, '', 'title')}
    >{title}</h1>
    <p class="portrait" {@attach node => fitReading(node, i18n.locale)}><ReadingText text={portraitLine} /></p>
    {#if verdict.fact}
      <p class="fact" class:is-spoken={verdict.fact === portraitLine} {@attach node => fitReading(node, i18n.locale)}><ReadingText text={verdict.fact} /></p>
    {/if}
  </header>

  <section class="record" aria-label={i18n.t('slide09.doubleSide')}>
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
          style:--phase-duration={phase ? `${PHASE_MS[phase]}ms` : null}
          aria-pressed={flipped}
          aria-label={`${activeLabel}: ${shownName}, ${i18n.t('slide09.flip')}`}
          data-interactive
          data-local-drag
          onpointerdown={recordDown}
          onpointermove={recordMove}
          onpointerup={recordUp}
          {@attach interruptDrag(recordCancel)}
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
              hex: sideA.artwork.bgColor,
              disabled: flipped,
              onLanding: trackLanding,
            }}
          >
            <img data-artwork-color={sideA.artwork.bgColor} src={sideA.artwork.url} alt="" width="212" height="212" decoding="async" draggable="false" />
            <SleeveGlass active={shown === sideA} />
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
              hex: sideB.artwork.bgColor,
              disabled: !flipped,
              onLanding: trackLanding,
            }}
          >
            <img data-artwork-color={sideB.artwork.bgColor} src={sideB.artwork.url} alt="" width="212" height="212" decoding="async" draggable="false" />
            <SleeveGlass active={shown === sideB} />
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
              hex: sideA.artwork.bgColor,
              onLanding: trackLanding,
            }}
          >
            <img data-artwork-color={sideA.artwork.bgColor} src={sideA.artwork.url} alt={catalogLabel(sideA.name)} width="212" height="212" decoding="async" />
            <SleeveGlass active={shown === sideA} />
          </span>
        </span>
      {/if}
    </div>

    <div class="readout" aria-live="polite">
      <LiquidGlassRenderer variant="card" />
      {#each faces as { song, name, version, chartPosition }}
        <div class="face" class:is-shown={song === shown} lang={catalogLang(i18n.locale, song.name, song.artistName)} aria-hidden={song !== shown}>
          <p class="readout-name" {@attach alignSerifTitle(name)}>{name}</p>
          <p class="readout-meta tabular">
            <span class="readout-artist">{catalogLabel(song.artistName)}</span>
            {#if version}
              <span class="readout-year" lang={i18n.meta.htmlLang}>{i18n.t(`slide09.${version.kind}`, { year: version.year })}</span>
            {/if}
          </p>
          {#if chartPosition}
            <p class="record-rank tabular" lang={i18n.meta.htmlLang} {@attach node => fitReading(node, i18n.locale, '', 'caption')}><ReadingText text={chartPosition} /></p>
          {/if}
        </div>
      {/each}
    </div>
  </section>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 26px;
  }

  .page-title {
    margin: 0;
  }

  .persona {
    container-type: inline-size;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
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

  .title:lang(ko) {
    word-break: keep-all;
  }

  .portrait {
    margin: 4px 0 0;
    max-width: 32em;
    font-family: var(--font-body);
    font-size: clamp(15px, 4.1vw, 18px);
    line-height: 1.58;
    letter-spacing: 0;
    color: color-mix(in srgb, var(--lg-ink) 88%, var(--lg-base));
    text-wrap: pretty;
    word-break: normal;
    overflow-wrap: break-word;
    line-break: strict;
  }

  .fact {
    margin: 0;
    max-width: 32em;
    font-family: var(--font-ui);
    font-size: 14px;
    line-height: 1.5;
    color: color-mix(in srgb, var(--lg-ink) 88%, var(--lg-base));
    text-wrap: pretty;
  }

  .fact.is-spoken {
    visibility: hidden;
  }

  .record {
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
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
    width: clamp(164px, min(62vw, 29dvh), 260px);
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    background: none;
    cursor: grab;
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .deck.is-dragging {
    cursor: grabbing;
  }

  .deck.is-solo {
    cursor: default;
    touch-action: auto;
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
    left: var(--disc-left, 33%);
    z-index: 0;
    width: 92%;
    height: 92%;
    border-radius: 50%;
    pointer-events: none;
    will-change: transform;
    transition: transform 620ms var(--spin-ease);
  }

  button.deck .vinyl-disc {
    pointer-events: auto;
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
    border-radius: var(--sleeve-radius);
    background: var(--bg-elevated);
    box-shadow:
      0 1px 2px rgba(0, 0, 0, 0.24),
      0 8px 16px -8px rgba(0, 0, 0, 0.38),
      0 26px 44px -24px rgba(0, 0, 0, 0.62);
    transform-origin: 50% 60%;
    will-change: transform;
    transition: transform 380ms var(--ease-tactile);
  }

  .deck.is-split .sleeve-card {
    transition: transform var(--phase-duration) cubic-bezier(0.33, 0, 0.2, 1);
  }

  .deck.is-settle .sleeve-card {
    transition: transform var(--phase-duration) cubic-bezier(0.45, 0, 0.15, 1);
  }

  .deck.is-dragging .sleeve-card {
    transition: none;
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
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    align-self: stretch;
    min-width: 0;
    padding: 14px 16px;
    border-radius: 18px;
    text-align: start;
  }

  .face {
    grid-area: 1 / 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    opacity: 0.68;
    visibility: hidden;
  }

  .face.is-shown {
    opacity: 1;
    visibility: visible;
    transition: opacity 220ms var(--ease-editorial);
  }

  .readout-name,
  .readout-meta {
    min-width: 0;
    margin: 0;
    text-wrap: pretty;
  }

  .readout-name {
    overflow-wrap: anywhere;
    font-size: 15px;
    line-height: 1.4;
    color: var(--text-primary);
  }

  .readout-meta {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.4;
    color: color-mix(in srgb, var(--lg-ink) 76%, var(--lg-base));
  }

  .readout-artist {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .readout-year {
    flex: none;
  }

  .record-rank {
    margin: 2px 0 0;
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.5;
    letter-spacing: 0.01em;
    color: color-mix(in srgb, var(--lg-ink) 88%, var(--lg-base));
    text-wrap: pretty;
  }

  .portrait:lang(zh),
  .fact:lang(zh) {
    text-wrap: wrap;
    text-rendering: auto;
    text-autospace: no-autospace;
  }

  .readout-meta:lang(zh),
  .record-rank:lang(zh) {
    line-height: 1.55;
  }

  .record-rank:lang(zh) {
    font-size: 13px;
    letter-spacing: normal;
  }

  :global([data-edition='modern']) .slide .title {
    font-family: var(--font-heavy);
    font-size: clamp(36px, 14cqi, 62px);
    letter-spacing: -0.05em;
    line-height: 1.03;
  }

  :global([data-edition='modern']) .slide .title:lang(zh) {
    font-size: min(19cqi, 80px, 99cqi / var(--characters));
    line-height: 1.16;
  }

  :global([data-edition='modern']) .vinyl-disc {
    background: var(--disc-finish);
    box-shadow: inset 0 0 0 1px #fff8;
  }

  :global([data-edition='modern']) .readout-name {
    font-weight: 600;
    font-size: 18px;
    letter-spacing: -0.025em;
  }

  :global([data-edition='programme']) .title {
    font-size: clamp(38px, 13cqi, 60px);
    line-height: 1.2;
  }

  :global([data-edition='programme']) .title:lang(zh) {
    letter-spacing: 0.05em;
  }

  :global([data-edition='programme']) .readout-name {
    font-family: var(--font-display);
    font-size: 20px;
    line-height: 1.22;
  }

  :global([data-edition='vinyl']) .record {
    container-type: inline-size;
  }

  :global([data-edition='vinyl']) .sleeve-row {
    --size: min(59cqi, 30dvh, 256px);
    padding-inline: calc(var(--size) * 0.06) calc(var(--size) * 0.42);
  }

  :global([data-edition='vinyl']) .deck {
    --disc-left: 56%;
    --disc-inset: -53%;
    width: var(--size);
  }

  :global([data-edition='gatefold']) .title {
    font-size: clamp(36px, 14cqi, 60px);
    line-height: 1.16;
  }

  :global([data-edition='gatefold']) .sleeve-row:has(button) {
    --size: min(51vw, 26dvh, 218px);
    padding: calc(var(--size) * 0.35) 0 6px calc(var(--size) * 0.16);
  }

  :global([data-edition='gatefold']) button.deck {
    --back-x: -46%;
    --back-y: -35%;
    --back-scale: 0.85;
    --back-tilt: -5deg;
    width: var(--size);
  }

  :global([data-edition='gatefold']) .sleeve-card.is-back .dim {
    opacity: 0.09;
  }

  @media (max-width: 719px) {
    .slide {
      padding-top: clamp(0px, 10dvh - 68px, 32px);
      gap: clamp(16px, 6dvh - 20px, 40px);
    }

    :global([data-edition='modern']) .record {
      display: contents;
    }

    .page-title {
      order: -2;
      margin-bottom: calc(-1 * clamp(0px, 3dvh - 15px, 10px));
    }

    :global([data-edition='modern']) .sleeve-row {
      order: -1;
      padding: 6px 16% 0 2%;
    }

    :global([data-edition='modern']) .deck {
      width: min(68vw, 33dvh, 298px);
    }

    :global([data-edition='programme']) .record {
      gap: clamp(16px, 5dvh - 12px, 36px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .deck.is-split .sleeve-card,
    .deck.is-settle .sleeve-card,
    .sleeve-card,
    .vinyl-shadow,
    .vinyl-disc,
    .vinyl-sheen,
    .face,
    .face.is-shown,
    .deck.is-revealing .vinyl-shadow,
    .deck.is-revealing .vinyl-disc,
    .deck.is-revealing .vinyl-sheen,
    .deck.is-revealing .sleeve-card.is-back {
      transition: none;
    }
  }

  @media (max-height: 680px) {
    .slide {
      gap: 14px;
    }

    .record {
      gap: 8px;
    }

    .readout {
      padding: 10px 14px;
    }
  }

  @media (max-width: 719px) and (max-height: 630px), (max-height: 480px) {
    :global([data-edition='vinyl']) .sleeve-row {
      padding-block: 4px 0;
    }

    .persona {
      gap: 5px;
    }

    .portrait {
      margin-top: 0;
      font-size: 14px;
      line-height: 1.45;
    }

    .fact {
      font-size: 13px;
      line-height: 1.45;
    }

    :global([data-edition='programme']) .readout-name {
      font-size: 17px;
    }

    :global([data-edition='programme']) .record {
      gap: 10px;
    }

    :global([data-edition='programme']) .deck {
      width: clamp(124px, 27dvh, 210px);
    }

    :global([data-edition='gatefold']) .title,
    :global([data-edition='programme']) .title {
      font-size: clamp(32px, 11.5cqi, 42px);
    }
  }

  @media (min-width: 720px) {
    .slide {
      grid-template-rows: 1fr auto auto 1fr;
      row-gap: 0;
      align-items: center;
    }

    .page-title,
    .persona {
      grid-column: 1;
    }

    .page-title {
      grid-row: 2;
      margin-bottom: clamp(12px, 3dvh, 24px);
    }

    .persona {
      grid-row: 3;
    }

    .record {
      grid-column: 2;
      grid-row: 1 / -1;
    }

    :global([data-edition='modern']) .page-title,
    :global([data-edition='modern']) .persona {
      grid-column: 2;
    }

    :global([data-edition='modern']) .record {
      grid-column: 1;
    }

    :global([data-edition='modern']) .deck {
      width: min(31vw, 38dvh, 302px);
    }

    :global([data-edition='gatefold']) .sleeve-row:has(button) {
      --size: min(23vw, 31dvh, 238px);
    }
  }

  @media (min-width: 720px) and (max-height: 480px) {
    .deck,
    :global([data-edition='modern']) .deck,
    :global([data-edition='programme']) .deck {
      width: clamp(108px, 33dvh, 158px);
    }

    :global([data-edition='gatefold']) .sleeve-row:has(button) {
      --size: 28dvh;
    }
  }
  .slide.styled .persona {
    gap: clamp(7px, 1.3dvh, 14px);
  }

  .slide.styled .persona .title {
    width: 100%;
    font-family: var(--font-heavy);
    font-weight: 900;
    font-size: clamp(27px, 9cqi, 46px);
    letter-spacing: -0.045em;
    line-height: 1.12;
  }

  .slide.styled .persona .title:lang(zh) {
    font-size: min(11cqi, 54px, 97cqi / var(--characters));
    letter-spacing: -0.025em;
  }

  .styled .portrait {
    margin: 0;
    line-height: 1.45;
  }

  .styled .persona :global(.genre-mark) {
    margin-bottom: 7px;
  }

  .slide.classical .persona .title,
  :global(:is([data-genre='soul'], [data-genre='folk'], [data-genre='cityPop'], [data-genre='jazz'], [data-genre='ambient'])) .slide.styled .persona .title {
    font-family: var(--font-display);
    font-weight: 400;
    letter-spacing: 0;
  }

  @media (max-width: 719px) {
    .slide.styled {
      gap: clamp(12px, 3dvh, 32px);
      padding-top: clamp(2px, 8dvh - 52px, 24px);
    }

    .slide.styled .record {
      display: contents;
    }

    .styled .sleeve-row {
      order: 0;
    }

    :global(:is([data-genre='soul'], [data-genre='pop'], [data-genre='hipHop'])) .styled .sleeve-row {
      order: -1;
    }

    :global(:is([data-genre='rock'], [data-genre='metal'])) .styled .sleeve-row {
      transform: rotate(-4deg);
      padding-block: 14px;
    }

    :global([data-edition='modern']) .styled .deck {
      width: min(63vw, 27dvh, 260px);
    }

    :global([data-edition='gatefold']) .styled .sleeve-row:has(button) {
      --size: min(48vw, 23dvh, 206px);
    }

    :global([data-edition='programme']) .styled .deck:not(:lang(zh)) {
      width: min(62vw, 24dvh);
    }

    :global([data-edition='gatefold']) .styled .sleeve-row:has(button):not(:lang(zh)) {
      --size: min(48vw, 20dvh);
    }

    :global([data-genre='jazz']) .styled .sleeve-row:has(button) {
      --back-tilt: 0deg;
      --back-scale: 0.99;
      --back-y: -31%;
      --back-x: -56%;
    }
  }

  @media (max-height: 710px) {
    .slide.styled {
      gap: 12px;
    }

    .slide.styled .persona {
      gap: 6px;
    }

    .styled .persona :global(.genre-mark) {
      max-height: 13dvh;
      margin-bottom: 2px;
    }

    .slide.styled .persona .title {
      font-size: min(9cqi, 34px);
    }
  }
  @media (max-width: 719px) and (max-height: 710px) {
    :global(:is([data-edition='programme'], [data-edition='modern'])) .slide.styled .deck {
      width: min(54vw, 25dvh);
    }

    :global([data-edition='vinyl']) .sleeve-row {
      --size: min(54cqi, 27dvh);
    }

    :global([data-edition='gatefold']) .sleeve-row:has(button) {
      --size: min(48vw, 24dvh);
    }

    :global([data-edition='gatefold']) .styled .sleeve-row:has(button) {
      --size: min(44vw, 20dvh);
    }

    .slide .portrait:not(:lang(zh)) {
      font-size: 14px;
      line-height: 1.4;
    }

    .slide .fact:not(:lang(zh)) {
      font-size: 13px;
      line-height: 1.4;
    }

    :global(:is([data-edition='programme'], [data-edition='modern'])) .slide.styled .deck:not(:lang(zh)) {
      width: min(50vw, 22dvh);
    }

    :global([data-edition='gatefold']) .slide .sleeve-row:has(button):not(:lang(zh)) {
      --size: min(42vw, 19dvh);
    }
  }

  @media (max-width: 719px) and (max-height: 630px) {
    .slide.styled {
      gap: 10px;
    }

    .slide.styled .persona .title:lang(zh) {
      font-size: min(9cqi, 32px, 97cqi / var(--characters));
    }

    .slide.styled .face {
      flex-direction: row;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 8px;
    }

    .slide.styled .record-rank {
      flex: 1 0 100%;
    }

    .slide.styled .sleeve-row {
      padding-block: 5px;
    }

    .slide.styled .deck {
      width: min(54vw, 25dvh);
    }

    :global([data-edition='gatefold']) .slide.styled .sleeve-row:has(button) {
      --size: min(42vw, 20dvh);
      padding-top: calc(var(--size) * 0.36);
    }

    :global([data-edition='gatefold']) .slide.styled .deck {
      width: var(--size, 25dvh);
    }

    .slide.styled .persona :global(.genre-mark) {
      max-height: 10.5dvh;
    }
  }
</style>
