<script lang="ts">
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { fitReading } from '../../ui/reading-layout';
  import ReadingText from '../../ui/ReadingText.svelte';
  import type { PreviewPlayerSnapshot, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { prefersReducedMotion } from '../../motion/transition';
  import { liquidGlass } from '../../ui/liquid-glass';
  import GlassLens from '../../ui/GlassLens.svelte';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { coverReveal, type RevealItem } from '../../ui/cover-reveal';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { clock } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, player, onTintOverride }: Props = $props();

  const LONG_LAUNCH_MS = 450;
  const SHORT_LAUNCH_MS = 1100;
  const FLIGHT_MS = 600;
  const LAUNCH_GLOW_MS = 520;
  const THUD_MS = 320;

  type Slot = 'long' | 'short';

  let slide: HTMLElement;
  let strip = $state<HTMLElement>();
  let activeIndex = $state(0);
  let brokenCoverIds = $state<Record<string, boolean>>({});
  let rowNodes = $state<Record<string, HTMLElement>>({});
  let longestSlotNode = $state<HTMLElement>();
  let shortestSlotNode = $state<HTMLElement>();
  let longLanded = $state(false);
  let shortLanded = $state(false);
  let thud = $state<Slot | null>(null);
  let launched = $state<Record<string, boolean>>({});
  let packed = $state(0);
  let runId = $state(0);
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  const timers = new Set<ReturnType<typeof setTimeout>>();
  const clones = new Set<HTMLElement>();

  $effect(() => player?.subscribe((next) => (snapshot = next)));

  const songs = $derived((report.portrait.tracks.length ? report.portrait.tracks : report.topSongs).slice(0, 10));
  const totalMs = $derived(songs.reduce((sum, song) => sum + song.durationInMillis, 0));
  const totalSeconds = $derived(report.portrait.mix.totalSeconds);
  const timedCount = $derived(songs.filter(song => song.durationInMillis > 0).length);
  const runtime = $derived(totalSeconds === null ? '' : `${songs.some(song => song.estimatedDuration) ? '≈' : ''}${clock(totalSeconds)}`);
  const runtimeLabel = $derived(i18n.t('slide03.runtime', { count: songs.length }));
  const active = $derived(songs[Math.min(activeIndex, songs.length - 1)]);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const seconds = (song: RankedSong) => song.durationInMillis > 0
    ? `${song.estimatedDuration ? '≈' : ''}${clock(song.durationInMillis / 1000)}`
    : '-';

  const canPreviewActive = $derived(
    Boolean(player && active && ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(active.previewUrl))),
  );
  const isActivePlaying = $derived(Boolean(active && snapshot.activeSongId === active.id && snapshot.isPlaying));
  const activeProgress = $derived(
    active && snapshot.activeSongId === active.id && snapshot.duration > 0
      ? Math.min(1, snapshot.currentTime / snapshot.duration)
      : 0,
  );

  const extremes = $derived.by(() => {
    const { mix } = report.portrait;
    const longest = songs.find(song => song.rank === mix.longest);
    const shortest = songs.find(song => song.rank === mix.shortest);
    if (!longest || !shortest || longest.id === shortest.id) return null;
    return { longest, shortest, fits: mix.shortestFitsInLongest };
  });

  const packing = $derived(extremes && extremes.fits >= 2 ? extremes : null);
  const blockShare = $derived(packing ? packing.shortest.durationInMillis / packing.longest.durationInMillis : 0);
  const spareSeconds = $derived(
    packing ? Math.max(0, Math.round((packing.longest.durationInMillis - packing.fits * packing.shortest.durationInMillis) / 1000)) : 0,
  );
  const stepMs = $derived(packing ? Math.max(40, Math.min(110, Math.round(1100 / packing.fits))) : 0);

  const hasArt = (song: RankedSong) => Boolean(song.artwork.url) && !brokenCoverIds[song.id];
  const monogram = (song: RankedSong) => (Array.from(song.name.trim())[0] ?? '#').toUpperCase();
  const tone = (song: RankedSong) => normalizeHex(song.artwork.bgColor);
  const songCovers = $derived<RevealItem[]>(songs.map((song) => ({ hex: tone(song), artwork: song.artwork.url })));
  const pad = (rank: number) => String(rank).padStart(2, '0');
  const appleMusic = $derived(i18n.t('common.appleMusic'));

  function markBroken(id: string) {
    if (!brokenCoverIds[id]) brokenCoverIds = { ...brokenCoverIds, [id]: true };
  }

  $effect(() => {
    if (!active) return;
    onTintOverride?.(buildSlidePalette(active.artwork));
  });

  $effect(() => () => {
    clearRun();
    onTintOverride?.(null);
  });

  $effect(() => {
    const plan = packing;
    void runId;
    if (!plan) return;
    choreograph(plan);
    return clearRun;
  });

  function later(ms: number, task: () => void) {
    const id = setTimeout(() => {
      timers.delete(id);
      task();
    }, ms);
    timers.add(id);
  }

  function clearRun() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const clone of clones) {
      for (const animation of clone.getAnimations()) animation.cancel();
      clone.remove();
    }
    clones.clear();
  }

  function choreograph(plan: NonNullable<typeof packing>) {
    clearRun();
    thud = null;
    launched = {};
    if (prefersReducedMotion() || typeof document === 'undefined') {
      longLanded = true;
      shortLanded = true;
      packed = plan.fits;
      return;
    }
    longLanded = false;
    shortLanded = false;
    packed = 0;

    later(LONG_LAUNCH_MS, () =>
      launch(plan.longest, longestSlotNode, () => {
        longLanded = true;
        stamp('long');
      }),
    );

    later(SHORT_LAUNCH_MS, () =>
      launch(plan.shortest, shortestSlotNode, () => {
        shortLanded = true;
        stamp('short');
        pack(plan.fits, 1);
      }),
    );
  }

  function stamp(slot: Slot) {
    thud = slot;
    later(THUD_MS, () => {
      if (thud === slot) thud = null;
    });
  }

  function pack(fits: number, count: number) {
    packed = count;
    if (count < fits) later(stepMs, () => pack(fits, count + 1));
  }

  function release(id: string) {
    launched = Object.fromEntries(Object.entries(launched).filter(([key]) => key !== id));
  }

  function launch(song: RankedSong, target: HTMLElement | undefined, land: () => void) {
    const source = rowNodes[song.id];
    const from = source?.getBoundingClientRect();
    const to = target?.getBoundingClientRect();
    if (!source || !from || !to || !from.width || !to.width || typeof document.body.animate !== 'function') {
      land();
      return;
    }

    launched = { ...launched, [song.id]: true };
    const card = flightCard(song, source, to);
    const shadow = card.querySelector<HTMLElement>('.s03-flight-shadow');
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const sx = from.width / to.width;
    const sy = from.height / to.height;
    const lift = -Math.min(28, Math.max(10, Math.abs(dy) * 0.08));
    const pose = (x: number, y: number, scaleX: number, scaleY: number) =>
      `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;

    const flight = card.animate(
      [
        { transform: pose(dx, dy, sx, sy), easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
        { transform: pose(dx, dy - 8, sx * 1.05, sy * 1.05), offset: 0.14, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        { transform: pose(0, lift, 1.03, 1.03), offset: 0.8, easing: 'cubic-bezier(0.55, 0, 0.9, 0.4)' },
        { transform: pose(0, 0, 1, 1) },
      ],
      { duration: FLIGHT_MS, fill: 'forwards' },
    );
    shadow?.animate(
      [
        { opacity: 0 },
        { opacity: 1, offset: 0.14 },
        { opacity: 1, offset: 0.8 },
        { opacity: 0.2 },
      ],
      { duration: FLIGHT_MS, fill: 'forwards' },
    );

    flight.onfinish = () => {
      land();
      card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).onfinish = () => {
        card.remove();
        clones.delete(card);
      };
      later(LAUNCH_GLOW_MS, () => release(song.id));
    };
  }

  function flightCard(song: RankedSong, source: HTMLElement, rect: DOMRect) {
    const bounds = slide.getBoundingClientRect();
    const styles = getComputedStyle(source);
    const card = document.createElement('div');
    card.className = 's03-flight';
    card.setAttribute('aria-hidden', 'true');
    card.style.left = `${(rect.left - bounds.left).toFixed(1)}px`;
    card.style.top = `${(rect.top - bounds.top).toFixed(1)}px`;
    card.style.width = `${rect.width.toFixed(1)}px`;
    card.style.height = `${rect.height.toFixed(1)}px`;
    card.style.transformOrigin = 'top left';
    const shadow = document.createElement('span');
    shadow.className = 's03-flight-shadow';
    const face = document.createElement('div');
    face.className = 's03-flight-face';
    card.append(shadow, face);
    card.style.setProperty('--flight-fg', styles.getPropertyValue('--text-primary').trim() || styles.color);
    card.style.setProperty('--flight-muted', styles.getPropertyValue('--text-muted').trim() || styles.color);
    card.style.setProperty('--flight-bg', styles.getPropertyValue('--bg-elevated').trim() || '#1a1a1a');
    card.style.setProperty('--flight-tone', tone(song));
    card.style.fontFamily = styles.fontFamily;

    if (hasArt(song)) {
      const art = document.createElement('img');
      art.className = 's03-flight-art';
      art.src = song.artwork.url;
      art.alt = '';
      face.append(art);
    } else {
      const art = document.createElement('span');
      art.className = 's03-flight-art is-disc';
      art.textContent = monogram(song);
      face.append(art);
    }

    const rank = document.createElement('span');
    rank.className = 's03-flight-rank';
    rank.textContent = `#${pad(song.rank)}`;
    const name = document.createElement('span');
    name.className = 's03-flight-name';
    name.textContent = song.name;
    const time = document.createElement('span');
    time.className = 's03-flight-time';
    time.textContent = seconds(song);
    face.append(rank, name, time);

    slide.append(card);
    clones.add(card);
    return card;
  }

  function focus(index: number) {
    if (index < 0) return;
    activeIndex = index;
  }

  function focusSong(song: RankedSong) {
    focus(songs.findIndex((entry) => entry.id === song.id));
  }

  function replay() {
    runId += 1;
  }

  function scrubAt(event: PointerEvent) {
    if (!strip || !totalMs) return;
    const bounds = strip.getBoundingClientRect();
    const target = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * totalMs;
    let cursor = 0;
    for (let index = 0; index < songs.length; index += 1) {
      cursor += songs[index].durationInMillis;
      if (target <= cursor) {
        focus(index);
        return;
      }
    }
  }

  function down(event: PointerEvent) {
    event.stopPropagation();
    strip?.setPointerCapture(event.pointerId);
    scrubAt(event);
  }

  function move(event: PointerEvent) {
    if (strip?.hasPointerCapture(event.pointerId)) scrubAt(event);
  }

  function key(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    focus(Math.min(songs.length - 1, Math.max(0, activeIndex + step)));
  }
</script>

{#snippet art(song: RankedSong, size: number, variant: string)}
  {#if hasArt(song)}
    <img
      class={`art ${variant}`}
      data-artwork-color={song.artwork.bgColor}
      src={song.artwork.url}
      alt=""
      width={size}
      height={size}
      decoding="async"
      draggable="false"
      onerror={() => markBroken(song.id)}
    />
  {:else}
    <span class={`art is-disc ${variant}`} style={`--tone: ${tone(song)}`} aria-hidden="true">
      <span class="mono">{monogram(song)}</span>
    </span>
  {/if}
{/snippet}

<article bind:this={slide} class="slide" data-locale={i18n.locale}>
  <div class="hero">
    {#if active}
      <div
        class="hero-cover"
        class:is-playing={isActivePlaying}
        use:heroCover={{
          key: active.artwork.url,
          artworkUrl: active.artwork.url,
          rank: active.rank,
          total: ribbonTotal,
          hex: active.artwork.bgColor,
        }}
      >
        {#if canPreviewActive}
          <button
            data-action="preview-toggle"
            type="button"
            class="hero-play-wrap"
            aria-pressed={isActivePlaying}
            aria-label={`${i18n.t(isActivePlaying ? 'slide02.pause' : 'slide02.play')} ${active.name}`}
            data-interactive
            onclick={() => player?.toggle(active)}
          >
            {@render art(active, 118, 'is-hero')}
            <CoverPlayButton playing={isActivePlaying} size="sm" />
          </button>
        {:else}
          {@render art(active, 118, 'is-hero')}
        {/if}
        <SleeveGlass />
        <span class="hairline" style={`transform: scaleX(${activeProgress})`} aria-hidden="true"></span>
      </div>
    {/if}
    {#if packing}
      <div
        class="total"
        role="group"
        aria-label={`${i18n.t('slide03.longestLead', { count: songs.length })} ${seconds(packing.longest)}, ${i18n.t('slide03.shortestBridge')} ${packing.fits} ${i18n.t('slide03.loopUnit')}`}
      >
        <p class="story-line" {@attach node => fitReading(node, i18n.locale, '', 'caption')}><ReadingText text={i18n.t('slide03.longestLead', { count: songs.length })} /></p>
        <p class="duration tabular">{seconds(packing.longest)}</p>
        <p class="story-bridge" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{i18n.t('slide03.shortestBridge')}</p>
        <p class="multiplier">
          <span class="times tabular">{packing.fits}</span>
          <span class="times-unit">{i18n.t('slide03.loopUnit')}</span>
        </p>
      </div>
    {:else}
      <div class="total">
        {#if totalSeconds === null}
          <p class="story-line" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{i18n.t('slide03.timed')}</p>
          <p class="duration tabular">{timedCount} / {songs.length}</p>
        {:else}
          <p class="story-line" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{runtimeLabel}</p>
          <p class="duration tabular">{runtime}</p>
        {/if}
      </div>
    {/if}
  </div>

  {#if packing}
    {@const longest = packing.longest}
    {@const shortest = packing.shortest}
    {@const fits = packing.fits}
    {@const shortArt = hasArt(shortest) ? `url(${JSON.stringify(shortest.artwork.url)})` : 'none'}
    <div class="pack-stage" data-interactive>
      <button
        data-action="mix-replay"
        type="button"
        class="replay"
        data-interactive
        onclick={replay}
      >
        <GlassLens />
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
          <path d="M2.2 6a3.8 3.8 0 1 0 1.1-2.7M2.2 1.6v2h2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>{i18n.t('slide03.replay')}</span>
      </button>
      <section
        class="pack"
        data-interactive
        aria-label={`${i18n.t('slide03.longestSingle')}, ${i18n.t('slide03.shortestSingle')}`}
        style={`--long: ${tone(longest)}; --short: ${tone(shortest)}; --short-art: ${shortArt}`}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 18, blur: 6 }}
      >
        <div bind:this={longestSlotNode} class="slot is-long" class:is-filled={longLanded} class:is-thud={thud === 'long'}>
          {#if longLanded}
            <button data-action="longest-select" type="button" class="slot-face" onclick={() => focusSong(longest)}>
              {@render art(longest, 40, 'is-slot')}
              <span class="lane">
                <span class="trough" aria-hidden="true">
                  {#each { length: packed } as _, index (index)}
                    <span
                      class="block"
                      class:is-last={index === fits - 1}
                      style={`left: ${(index * blockShare * 100).toFixed(3)}%; width: ${(blockShare * 100).toFixed(3)}%`}
                    ></span>
                  {/each}
                </span>
                <span class="lane-label">
                  <span class="tabular">#{pad(longest.rank)}</span>
                  <span class="slot-name" lang={catalogLang(i18n.locale, longest.name)}>{longest.name}</span>
                  <span class="slot-time tabular">{seconds(longest)}</span>
                </span>
              </span>
            </button>
          {/if}
        </div>

        <div class="foot">
          <div bind:this={shortestSlotNode} class="slot is-short" class:is-filled={shortLanded} class:is-thud={thud === 'short'}>
            {#if shortLanded}
              <button data-action="shortest-select" type="button" class="slot-face is-pill" onclick={() => focusSong(shortest)}>
                {@render art(shortest, 28, 'is-pill-art')}
                <span class="tabular">#{pad(shortest.rank)}</span>
                <span class="slot-name" lang={catalogLang(i18n.locale, shortest.name)}>{shortest.name}</span>
                <span class="slot-time tabular">{seconds(shortest)}</span>
              </button>
            {/if}
          </div>
          <span class="counter tabular" class:is-idle={packed === 0} aria-live="polite">
            ×{packed}{#if packed === fits && spareSeconds > 0}<span class="spare">+{spareSeconds}s</span>{/if}
          </span>
        </div>
      </section>
    </div>
  {:else if totalSeconds !== null}
    <div
      bind:this={strip}
      class="strip"
      role="slider"
      data-gesture="song-dial"
      tabindex="0"
      aria-label={runtimeLabel}
      aria-valuemin={1}
      aria-valuemax={songs.length}
      aria-valuenow={activeIndex + 1}
      aria-valuetext={active ? `#${active.rank} ${active.name}, ${seconds(active)}` : ''}
      data-interactive
      onpointerdown={down}
      onpointermove={move}
      onkeydown={key}
      use:coverReveal={{ items: songCovers, cells: '.segment', size: 46, reach: 3, lift: 12, cellRadius: 4 }}
    >
      {#each songs as song, index (song.id)}
        <span class="segment" class:is-active={index === activeIndex} style={`flex-grow: ${song.durationInMillis}; background: ${tone(song)}`}></span>
      {/each}
    </div>
  {/if}

  <section class="lineup" aria-label={runtimeLabel} use:liquidGlass={{ variant: 'card', radius: 20, tint: 18, blur: 8 }}>
    {#if packing}
      <header class="lineup-head">
        <span class="lineup-label">{runtimeLabel}</span>
        {#if runtime}
          <span class="lineup-runtime tabular">{runtime}</span>
        {/if}
      </header>
    {/if}

    <ol class="tracks">
      {#each songs as song, index (song.id)}
        <li bind:this={rowNodes[song.id]} class:is-active={index === activeIndex} class:is-launched={launched[song.id]}>
          <button data-action="song-select" type="button" class="row" lang={catalogLang(i18n.locale, song.name, song.artistName)} aria-current={index === activeIndex ? 'true' : undefined} onclick={() => focus(index)}>
            <span class="rank tabular">{pad(song.rank)}</span>
            <span class="name" class:is-long={song.name.length > 38}>{song.name}</span>
            <span class="artist">{song.artistName}</span>
            <span class="length tabular">{seconds(song)}</span>
          </button>
          <a data-action="song-link" class="external" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`${song.name}, ${appleMusic}`}>
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
              <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
            </svg>
          </a>
        </li>
      {/each}
    </ol>
  </section>
</article>

<style>
  .slide {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .hero {
    display: grid;
    grid-template-columns: 118px minmax(0, 1fr);
    gap: 16px;
    align-items: center;
  }

  .hero-cover {
    position: relative;
    display: block;
    width: 118px;
    height: 118px;
    border-radius: var(--sleeve-radius);
    overflow: hidden;
    box-shadow: 0 18px 36px -18px rgba(0, 0, 0, 0.6);
  }

  .hero-play-wrap {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .hero-play-wrap:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .hero-play-wrap:hover :global(.play-glyph) {
    transform: scale(1.06);
  }

  .hero-play-wrap:active :global(.play-glyph) {
    transform: scale(0.94);
  }

  .hairline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 4;
    height: 2px;
    background: var(--accent);
    transform-origin: left center;
    pointer-events: none;
  }

  .art {
    display: block;
    flex: none;
    object-fit: cover;
  }

  .art.is-hero {
    width: 118px;
    height: 118px;
  }

  .art.is-disc {
    position: relative;
    display: grid;
    place-items: center;
    overflow: hidden;
    background:
      radial-gradient(circle at 50% 50%, var(--tone) 0 17%, rgba(0, 0, 0, 0.55) 17.5% 19%, transparent 19.5%),
      repeating-radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 3px),
      radial-gradient(circle at 50% 50%, #151515 0 64%, transparent 64.5%),
      linear-gradient(135deg, color-mix(in srgb, var(--tone) 80%, #fff), color-mix(in srgb, var(--tone) 70%, #000));
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }

  .mono {
    font-family: var(--font-display);
    line-height: 1;
    color: #fff;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
  }

  .art.is-hero .mono {
    font-size: 20px;
  }

  .art.is-slot .mono,
  .art.is-pill-art .mono {
    font-size: 10px;
  }

  .total {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .story-line,
  .story-bridge {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-secondary);
  }

  .story-bridge {
    margin-top: 12px;
  }

  .duration {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(36px, 10.5vw, 50px);
    line-height: 0.96;
    letter-spacing: -0.02em;
    color: var(--text-primary);
  }

  .multiplier {
    display: flex;
    align-items: baseline;
    gap: 4px;
    margin: 0;
  }

  .times {
    font-family: var(--font-display);
    font-size: clamp(36px, 10.5vw, 50px);
    line-height: 0.96;
    letter-spacing: -0.02em;
    color: var(--text-primary);
  }

  .times-unit {
    font-family: var(--font-display);
    font-size: 22px;
    color: var(--text-secondary);
  }

  .pack-stage {
    position: relative;
  }

  .pack {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 18px 12px 12px;
    border-radius: 16px;
  }

  .replay {
    position: absolute;
    top: -13px;
    right: 12px;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 0 11px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--text-primary);
    cursor: pointer;
  }

  .replay:focus-visible,
  .slot-face:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .slot {
    position: relative;
    border-radius: 5px;
  }

  .slot.is-long {
    min-height: 40px;
  }

  .slot:not(.is-filled) {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 16%, transparent);
    background: repeating-linear-gradient(
      -45deg,
      transparent 0 6px,
      color-mix(in srgb, var(--text-primary) 5%, transparent) 6px 7px
    );
  }

  .slot.is-thud {
    animation: thud 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  @keyframes thud {
    0% {
      transform: translateY(3px) scale(1.015, 0.9);
    }
    55% {
      transform: translateY(-1px) scale(0.995, 1.03);
    }
    100% {
      transform: none;
    }
  }

  .slot-face {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr);
    align-items: center;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
    color: var(--text-primary);
    cursor: pointer;
  }

  .art.is-slot {
    position: relative;
    z-index: 1;
    width: 40px;
    height: 40px;
    border-radius: var(--sleeve-radius);
    box-shadow: 4px 0 10px -4px rgba(0, 0, 0, 0.5);
  }

  .lane {
    position: relative;
    display: flex;
    align-items: center;
    min-height: 32px;
    min-width: 0;
  }

  .trough {
    position: absolute;
    inset: 0;
    border-radius: 0 4px 4px 0;
    background: color-mix(in srgb, var(--long) 72%, #000);
    box-shadow:
      inset 0 2px 5px rgba(0, 0, 0, 0.55),
      inset 0 -1px 0 rgba(255, 255, 255, 0.08);
    transform-origin: left center;
    animation: grow 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes grow {
    from {
      transform: scaleX(0.04);
    }
    to {
      transform: scaleX(1);
    }
  }

  .block {
    position: absolute;
    top: 3px;
    bottom: 3px;
    border-radius: 2px;
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.3), transparent 50%),
      linear-gradient(0deg, color-mix(in srgb, var(--short) 55%, transparent), color-mix(in srgb, var(--short) 55%, transparent)),
      var(--short-art) center / cover,
      var(--short);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.18),
      inset -1px 0 0 rgba(0, 0, 0, 0.4);
    animation: pop 380ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
  }

  .block.is-last {
    animation-name: pop-last;
  }

  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(-16px) scale(0.6);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @keyframes pop-last {
    0% {
      opacity: 0;
      transform: translateY(-16px) scale(0.6);
    }
    70% {
      opacity: 1;
      transform: scale(1.12);
    }
    100% {
      opacity: 1;
      transform: none;
    }
  }

  .lane-label {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-width: 0;
    padding: 3px 8px;
    font-size: 11px;
    color: #fff;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
    animation: label-in 360ms 220ms ease both;
  }

  @keyframes label-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  .slot-name {
    line-height: 1.25;
    text-wrap: pretty;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .slot-time {
    flex: none;
    margin-left: auto;
    opacity: 0.85;
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .slot.is-short {
    flex: 1;
    min-width: 0;
    min-height: 32px;
  }

  .slot-face.is-pill {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 8px 0 2px;
    font-size: 11px;
  }

  .art.is-pill-art {
    width: 28px;
    height: 28px;
    border-radius: var(--sleeve-radius);
  }

  .counter {
    flex: none;
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    transition: opacity 240ms ease;
  }

  .counter.is-idle {
    opacity: 0.35;
  }

  .spare {
    margin-left: 3px;
    font-size: 11px;
    font-weight: 400;
    color: var(--text-muted);
  }

  .strip {
    display: flex;
    gap: 2px;
    height: 24px;
    padding: 2px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    cursor: ew-resize;
    touch-action: pan-y;
  }

  .segment {
    flex-basis: 0;
    min-width: 4px;
    height: 100%;
    border-radius: 4px;
    opacity: 0.55;
    transition: opacity 160ms ease, transform 160ms ease;
  }

  .segment.is-active {
    opacity: 1;
    transform: scaleY(1.12);
  }

  .lineup {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px;
    border-radius: 20px;
  }

  .lineup-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 34px 6px 10px;
  }

  .lineup-label {
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.08em;
    color: var(--text-muted);
  }

  .lineup-runtime {
    font-family: var(--font-ui);
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-primary);
  }

  .tracks {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .tracks li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 28px;
    align-items: center;
    gap: 4px;
    border-radius: 12px;
    transition: background-color var(--dur-micro) ease, opacity var(--dur-micro) ease;
  }

  .tracks li.is-active {
    background: color-mix(in srgb, var(--text-primary) 9%, transparent);
  }

  @media (hover: hover) {
    .tracks li:not(.is-active):hover {
      background: color-mix(in srgb, var(--text-primary) 5%, transparent);
    }
  }

  .tracks li.is-launched {
    opacity: 0.45;
  }

  .row {
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr) auto;
    grid-template-areas: 'rank song time' 'rank artist time';
    align-items: center;
    gap: 2px 8px;
    min-height: 44px;
    width: 100%;
    padding: 6px 4px 6px 8px;
    border: 0;
    background: none;
    text-align: left;
    font-family: var(--font-ui);
    font-size: 13px;
    color: var(--text-primary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .rank {
    grid-area: rank;
    font-size: 11px;
    color: var(--text-muted);
  }

  .tracks li.is-active .rank {
    color: var(--accent);
  }

  .name,
  .artist {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .name {
    grid-area: song;
    line-height: 1.3;
    text-wrap: pretty;
  }

  .name.is-long {
    font-size: 12px;
  }

  .artist {
    grid-area: artist;
    line-height: 1.25;
    font-size: 11px;
    color: var(--text-muted);
  }

  .length {
    grid-area: time;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .external {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 6px;
    color: var(--text-muted);
  }

  .external:hover,
  .external:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  :global(.s03-flight) {
    position: absolute;
    z-index: 60;
    pointer-events: none;
  }

  :global(.s03-flight-shadow) {
    position: absolute;
    inset: 4px;
    border-radius: 8px;
    box-shadow: 0 18px 34px rgba(0, 0, 0, 0.55);
  }

  :global(.s03-flight-face) {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 100%;
    padding: 0 8px;
    border-radius: 8px;
    background: var(--flight-bg);
    color: var(--flight-fg);
    font-size: 11px;
    overflow: hidden;
  }

  :global(.s03-flight-art) {
    width: 24px;
    height: 24px;
    border-radius: var(--sleeve-radius);
    object-fit: cover;
    flex: none;
  }

  :global(.s03-flight-rank) {
    color: var(--flight-muted);
    flex: none;
  }

  :global(.s03-flight-name) {
    max-height: 100%;
    overflow: hidden;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  :global(.s03-flight-time) {
    margin-left: auto;
    color: var(--flight-muted);
    flex: none;
  }

  @media (min-width: 720px) {
    .slide {
      grid-template-rows: 1fr auto 1fr;
    }

    .hero {
      align-self: end;
    }

    .lineup {
      grid-area: 1 / 2 / 4 / 3;
      align-self: center;
    }
  }
</style>
