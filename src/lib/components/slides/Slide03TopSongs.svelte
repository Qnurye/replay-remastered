<script lang="ts">
  import { tick } from 'svelte';
  import { on } from 'svelte/events';
  import { cubicOut } from 'svelte/easing';
  import { catalogLabel } from '../../copy/display-text';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { fitReading } from '../../ui/reading-layout';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import { focusStep } from '../../ui/glass-list';
  import type { PreviewPlayerSnapshot, RankedSong, ReplayReport, SlideTintHandler } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { prefersReducedMotion } from '../../motion/transition';
  import GlassLens from '../../ui/GlassLens.svelte';
  import GlassPanel from '../../ui/GlassPanel.svelte';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { coverReveal, type RevealItem } from '../../ui/cover-reveal';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { durationComparison } from '../../i18n/duration-comparison';
  import { readingUnits } from '../../i18n/typography';
  import { clock, durationPair } from '../../report-tracks';
  import { validDuration } from '../../catalog-name';
  import { chapterLabel } from '../../coverage';
  import { usePagePoster } from '../../poster/page';
  import { topSongsPoster } from '../../poster/pages/library';

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onTintOverride?: SlideTintHandler;
  }

  let { report, player, onTintOverride }: Props = $props();

  const LONG_LAUNCH_MS = 450;
  const SHORT_LAUNCH_MS = 1100;
  const FLIGHT_MS = 600;
  const LAUNCH_GLOW_MS = 520;
  const THUD_MS = 320;
  const MAX_BLOCKS = 64;
  const DENSE_BLOCKS = 24;
  const UNFOLD_MS = 280;
  const ROW_TEXT_HEIGHT = 34;
  const ROW_ART_INSET = 4;

  type Slot = 'long' | 'short';

  let slide: HTMLElement;
  let strip = $state<HTMLElement>();
  let lineupList = $state<HTMLElement>();
  let activeIndex = $state(0);
  let brokenCoverIds = $state<Record<string, boolean>>({});
  let longestSlotNode = $state<HTMLElement>();
  let shortestSlotNode = $state<HTMLElement>();
  let longLanded = $state(false);
  let shortLanded = $state(false);
  let thud = $state<Slot | null>(null);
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
  const dims = new Set<Animation>();

  $effect(() => player?.subscribe((next) => (snapshot = next)));

  const songs = $derived(report.topSongs);
  const packing = $derived(durationPair(report));
  const lineup = $derived.by(() => {
    if (!packing) return songs;
    const extra = [packing.longest, packing.shortest]
      .filter(track => !songs.some(song => song.id === track.id))
      .sort((a, b) => a.rank - b.rank);
    return [...songs, ...extra];
  });
  const totalMs = $derived(songs.reduce((sum, song) => sum + song.durationInMillis, 0));
  const totalSeconds = $derived(report.portrait.mix.totalSeconds);
  const runtime = $derived(totalSeconds === null ? '' : `${songs.some(song => song.estimatedDuration) ? '≈' : ''}${clock(totalSeconds)}`);
  const chartLabel = $derived(chapterLabel(report, 'top-songs', i18n.locale));
  const active = $derived(lineup[Math.min(activeIndex, lineup.length - 1)]);
  const seconds = (song: RankedSong) => validDuration(song)
    ? `${song.estimatedDuration ? '≈' : ''}${clock(song.durationInMillis / 1000)}`
    : '';

  const canPreview = (song: RankedSong) =>
    Boolean(player && ((report.source !== 'apple-music' && report.source !== 'local') || song.previewUrl));
  const isPlaying = (song: RankedSong) => snapshot.activeSongId === song.id && snapshot.isPlaying;
  const progressOf = (song: RankedSong) => snapshot.activeSongId === song.id && snapshot.duration > 0
    ? Math.min(1, snapshot.currentTime / snapshot.duration)
    : 0;

  const title = $derived(i18n.t(songs.length === 10 ? 'slide03.title' : 'slide03.chart'));
  const comparison = $derived(packing && durationComparison(packing.longest, packing.shortest, i18n.locale));
  const palette = $derived(active && buildSlidePalette(active.artwork));
  const playsPerBlock = $derived(packing ? Math.ceil(packing.fits / MAX_BLOCKS) : 1);
  const blockCount = $derived(packing ? Math.ceil(packing.fits / playsPerBlock) : 0);
  const playShare = $derived(packing ? packing.shortest.durationInMillis / packing.longest.durationInMillis : 0);
  const stepMs = $derived(blockCount ? Math.min(110, Math.round(1100 / blockCount)) : 0);

  const hasArt = (song: RankedSong) => Boolean(song.artwork.url) && !brokenCoverIds[song.id];
  const monogram = (song: RankedSong) => (Array.from(catalogLabel(song.name).trim())[0] ?? '#').toUpperCase();
  const tone = (song: RankedSong) => normalizeHex(song.artwork.bgColor);
  const songCovers = $derived<RevealItem[]>(songs.map((song) => ({ hex: tone(song), artwork: song.artwork.url })));
  const pad = (rank: number) => String(rank).padStart(2, '0');
  const appleMusic = $derived(i18n.t('common.appleMusic'));
  const spoken = (...parts: string[]) => parts.filter(Boolean).join(', ');

  usePagePoster('top-songs', page => topSongsPoster(page, {
    songs, active, seconds,
  }));

  function markBroken(id: string) {
    if (!brokenCoverIds[id]) brokenCoverIds = { ...brokenCoverIds, [id]: true };
  }

  $effect(() => {
    if (!active || !palette) return;
    onTintOverride?.(palette, active);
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
    for (const fade of dims) fade.cancel();
    dims.clear();
  }

  function choreograph(plan: NonNullable<typeof packing>) {
    clearRun();
    thud = null;
    if (prefersReducedMotion() || typeof document === 'undefined') {
      longLanded = true;
      shortLanded = true;
      packed = blockCount;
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
        pack(1);
      }),
    );
  }

  function stamp(slot: Slot) {
    thud = slot;
    later(THUD_MS, () => {
      if (thud === slot) thud = null;
    });
  }

  function pack(count: number) {
    packed = count;
    if (count < blockCount) later(stepMs, () => pack(count + 1));
  }

  function dim(row: HTMLElement) {
    const fade = row.animate([{ opacity: 1 }, { opacity: 0.45 }], { duration: 180, easing: 'ease', fill: 'both' });
    dims.add(fade);
    return () => {
      fade.reverse();
      fade.onfinish = () => {
        fade.cancel();
        dims.delete(fade);
      };
    };
  }

  function launch(song: RankedSong, target: HTMLElement | undefined, land: () => void) {
    const source = slide.querySelector<HTMLElement>(`[data-key="${CSS.escape(song.id)}"]`) ?? undefined;
    const from = source?.getBoundingClientRect();
    const to = target?.getBoundingClientRect();
    if (!source || !from || !to || !from.width || !to.width || typeof document.body.animate !== 'function') {
      land();
      return;
    }

    const restore = dim(source);
    const card = flightCard(song, source, to);
    const shadow = card.querySelector<HTMLElement>('.s03-flight-shadow');
    const size = from.width / to.width;
    const dx = from.left - to.left;
    const dy = from.top + (from.height - to.height * size) / 2 - to.top;
    const lift = -Math.min(28, Math.max(10, Math.abs(dy) * 0.08));
    const pose = (x: number, y: number, scale: number) =>
      `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;

    const flight = card.animate(
      [
        { transform: pose(dx, dy, size), easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
        { transform: pose(dx, dy - 8, size * 1.05), offset: 0.14, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        { transform: pose(0, lift, 1.03), offset: 0.8, easing: 'cubic-bezier(0.55, 0, 0.9, 0.4)' },
        { transform: pose(0, 0, 1) },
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
      later(LAUNCH_GLOW_MS, restore);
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
    const language = catalogLang(i18n.locale, song.name, song.artistName);
    if (language) card.lang = language;
    else card.style.fontFamily = styles.fontFamily;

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

    const name = document.createElement('span');
    name.className = 's03-flight-name';
    name.textContent = catalogLabel(song.name);
    face.append(name);
    const time = document.createElement('span');
    time.className = 's03-flight-time tabular';
    time.textContent = seconds(song);
    face.append(time);

    slide.append(card);
    clones.add(card);
    return card;
  }

  function focus(index: number) {
    if (index < 0) return;
    activeIndex = index;
  }

  async function focusSong(song: RankedSong) {
    const index = lineup.findIndex((entry) => entry.id === song.id);
    focus(index);
    await tick();
    lineupList?.children[index]?.scrollIntoView({
      block: 'nearest',
      behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    });
  }

  function roam(event: KeyboardEvent) {
    if (!lineupList || event.altKey || event.metaKey || event.ctrlKey) return;
    const rows = Array.from(lineupList.children);
    const next = focusStep(event.key, rows.findIndex(row => row.contains(document.activeElement)), rows.length);
    if (next === null) return;
    event.preventDefault();
    rows[next].querySelector<HTMLElement>('.select')?.focus();
  }

  function unfold(_node: HTMLElement) {
    const spare = `(var(--row-art) - ${ROW_TEXT_HEIGHT}px)`;
    return {
      duration: prefersReducedMotion() ? 0 : UNFOLD_MS,
      easing: cubicOut,
      css: (t: number) => [
        `width: calc(var(--row-art) * ${t})`,
        `height: calc(${ROW_TEXT_HEIGHT}px + ${spare} * ${t})`,
        `margin-block: ${ROW_ART_INSET * t}px`,
        `margin-inline-end: calc(var(--row-gap) * ${t - 1})`,
        `opacity: ${t}`,
      ].join('; '),
    };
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

{#snippet sleeve(song: RankedSong)}
  {@const playing = isPlaying(song)}
  <span
    class="cover"
    transition:unfold
    use:heroCover={{
      key: song.artwork.url,
      artworkUrl: song.artwork.url,
      rank: song.rank,
      hex: song.artwork.bgColor,
    }}
  >
    {#if canPreview(song)}
      <button
        data-action="preview-toggle"
        type="button"
        class="preview"
        aria-pressed={playing}
        aria-label={`${i18n.t(playing ? 'slide02.pause' : 'slide02.play')} ${catalogLabel(song.name)}`}
        data-interactive
        onclick={() => player?.toggle(song)}
      >
        {@render art(song, 72, 'is-cover')}
        <CoverPlayButton {playing} size="sm" />
      </button>
    {:else}
      {@render art(song, 72, 'is-cover')}
    {/if}
    <SleeveGlass />
    <span class="hairline" style={`transform: scaleX(${progressOf(song)})`} aria-hidden="true"></span>
  </span>
{/snippet}

{#snippet slotLabel(song: RankedSong)}
  <span class="slot-label" lang={catalogLang(i18n.locale, song.name, song.artistName)}>
    <span class="slot-name">{catalogLabel(song.name)}</span>
    <span class="slot-time tabular">{seconds(song)}</span>
  </span>
{/snippet}

<article bind:this={slide} class="slide" data-locale={i18n.locale}>
  <div class="story">
    <h1 class="report-lead" {@attach node => fitReading(node, i18n.locale, '', 'title')}>{title}</h1>

    {#if packing}
      {@const { longest, shortest, fits } = packing}
      <div class="figure">
        {#if comparison}
          {@const [length, plays] = i18n.isZh ? comparison.map(readingUnits) : comparison}
          <p class="caption story-line" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{length}<span class="phrase" data-reading-tail>{plays}</span></p>
        {/if}
        <GlassPanel as="section" interactive label={spoken(i18n.t('slide03.longestSingle'), i18n.t('slide03.shortestSingle'))}>
          <div class="pack" class:is-dense={blockCount > DENSE_BLOCKS}>
            <button
              data-action="mix-replay"
              type="button"
              class="replay"
              aria-label={i18n.t('slide03.replay')}
              onclick={replay}
            >
              <GlassLens />
              <svg viewBox="0 0 12 12" width="13" height="13" aria-hidden="true">
                <path d="M2.2 6a3.8 3.8 0 1 0 1.1-2.7M2.2 1.6v2h2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>

            <div bind:this={longestSlotNode} class="slot is-long" class:is-filled={longLanded} class:is-thud={thud === 'long'}>
              <button
                data-action="longest-select"
                type="button"
                class="slot-face"
                aria-label={spoken(i18n.t('slide03.longestSingle'), catalogLabel(longest.name), seconds(longest))}
                onclick={() => focusSong(longest)}
              >
                {@render art(longest, 44, 'is-slot')}
                <span class="lane">
                  {@render slotLabel(longest)}
                  <span class="track">
                    {#if longLanded}
                      <span class="whole"></span>
                    {/if}
                  </span>
                </span>
              </button>
            </div>

            <div bind:this={shortestSlotNode} class="slot is-short" class:is-filled={shortLanded} class:is-thud={thud === 'short'}>
              <button
                data-action="shortest-select"
                type="button"
                class="slot-face"
                aria-label={spoken(i18n.t('slide03.shortestSingle'), catalogLabel(shortest.name), seconds(shortest))}
                onclick={() => focusSong(shortest)}
              >
                {@render art(shortest, 44, 'is-slot')}
                <span class="lane">
                  {@render slotLabel(shortest)}
                  <span class="track is-trough">
                    {#each { length: packed } as _, index (index)}
                      {@const start = index * playsPerBlock}
                      {@const plays = Math.min(playsPerBlock, fits - start)}
                      <span
                        class="block"
                        class:is-last={index === blockCount - 1}
                        style:left={`${(start * playShare * 100).toFixed(3)}%`}
                        style:--share={`${(plays * playShare * 100).toFixed(3)}%`}
                      ></span>
                    {/each}
                  </span>
                </span>
              </button>
            </div>
          </div>
        </GlassPanel>
      </div>
    {:else if totalSeconds !== null}
      <div class="figure">
        <p class="caption total">
          <span>{chartLabel}</span>
          <span class="duration tabular">{runtime}</span>
        </p>
        <div
          bind:this={strip}
          class="strip"
          role="slider"
          data-gesture="song-dial"
          tabindex="0"
          aria-label={chartLabel}
          aria-valuemin={1}
          aria-valuemax={songs.length}
          aria-valuenow={activeIndex + 1}
          aria-valuetext={active ? `#${active.rank} ${catalogLabel(active.name)}, ${seconds(active)}` : ''}
          data-interactive
          onpointerdown={down}
          onpointermove={move}
          onkeydown={key}
          use:coverReveal={{ items: songCovers, cells: '.segment', size: 46, reach: 3, lift: 12 }}
        >
          <div class="segments">
            {#each songs as song, index (song.id)}
              <span class="segment" class:is-active={index === activeIndex} style={`flex-grow: ${song.durationInMillis}; background: ${tone(song)}`}></span>
            {/each}
          </div>
        </div>
      </div>
    {/if}
  </div>

  <div class="lineup">
    <GlassPanel stretch>
      <ol bind:this={lineupList} class="rows" role="list" aria-label={i18n.t('slide03.chart')} {@attach node => on(node, 'keydown', roam)}>
        {#each lineup as song, index (song.id)}
          {@const isActive = index === activeIndex}
          <li
            class="glass-row"
            class:is-active={isActive}
            class:is-apart={index > 0 && index === songs.length}
            data-key={song.id}
            lang={catalogLang(i18n.locale, song.name, song.artistName)}
          >
            <button
              data-action="song-select"
              type="button"
              class="select"
              aria-current={isActive ? 'true' : undefined}
              aria-label={spoken(pad(song.rank), catalogLabel(song.name), catalogLabel(song.artistName), seconds(song))}
              onclick={() => focus(index)}
            ></button>
            <span class="rank tabular" aria-hidden="true">{pad(song.rank)}</span>
            {#if isActive}
              {@render sleeve(song)}
            {/if}
            <span class="body">
              <a
                class="name"
                data-action={isActive ? 'song-link' : undefined}
                aria-hidden={isActive ? undefined : 'true'}
                aria-label={isActive ? spoken(catalogLabel(song.name), appleMusic) : undefined}
                {...(isActive ? appleMusicLink(song.appleMusicUrl) : {})}
              >{catalogLabel(song.name)}</a>
              {#if song.artistName}
                <span class="meta" aria-hidden="true">{catalogLabel(song.artistName)}</span>
              {/if}
            </span>
            {#if validDuration(song)}
              <span class="time tabular" aria-hidden="true">{seconds(song)}</span>
            {/if}
          </li>
        {/each}
      </ol>
    </GlassPanel>
  </div>
</article>

<style>
  .slide {
    --pack-inset: 16px;
    --slot-radius: max(0px, calc(var(--radius-panel) - var(--pack-inset)));
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 28px;
    padding-top: 12px;
  }

  .story,
  .figure {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .story {
    gap: 24px;
  }

  .figure {
    gap: 12px;
  }

  h1,
  .caption {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .caption {
    font: 15px/1.5 var(--font-ui);
    color: var(--text-primary);
  }

  .caption:lang(ko) {
    word-break: keep-all;
  }

  .phrase {
    display: inline-block;
    max-width: 100%;
    text-wrap: balance;
  }

  .total {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 2px 12px;
  }

  .art {
    display: block;
    flex: none;
    object-fit: cover;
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
    font-size: 14px;
    line-height: 1;
    color: #fff;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
  }

  .pack {
    --bar-gap: 3px;
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: var(--pack-inset);
  }

  .pack.is-dense {
    --bar-gap: 1px;
  }

  .replay {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--text-primary);
    cursor: pointer;
  }

  .replay::after {
    content: '';
    position: absolute;
    inset: -8px;
  }

  .replay:focus-visible,
  .slot-face:focus-visible,
  .strip:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .slot {
    position: relative;
    border-radius: var(--slot-radius);
  }

  .slot:not(.is-filled) {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 16%, transparent);
    background: repeating-linear-gradient(
      -45deg,
      transparent 0 6px,
      color-mix(in srgb, var(--text-primary) 5%, transparent) 6px 7px
    );
  }

  .slot:not(.is-filled) .slot-face {
    visibility: hidden;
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
    grid-template-columns: 44px minmax(0, 1fr);
    gap: 12px;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: inherit;
    background: none;
    text-align: start;
    color: var(--text-primary);
    cursor: pointer;
  }

  .art.is-slot {
    width: 44px;
    height: 44px;
    border-radius: var(--sleeve-radius);
  }

  .lane {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
  }

  .slot-label {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    font: 13px/18px var(--font-ui);
  }

  .is-long .slot-label {
    padding-inline-end: 28px;
  }

  .slot-name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .slot-time {
    flex: none;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .track {
    position: relative;
    display: block;
    height: 18px;
    border-radius: var(--rail-cell-radius);
  }

  .track.is-trough {
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  .whole,
  .block {
    position: absolute;
    inset-block: 0;
    border-radius: var(--rail-cell-radius);
  }

  .whole {
    inset-inline: 0;
    background: color-mix(in srgb, var(--text-primary) 34%, transparent);
    transform-origin: left center;
    animation: grow 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .block {
    width: calc(var(--share) - var(--bar-gap));
    background: color-mix(in srgb, var(--text-primary) 86%, transparent);
    animation: pop 380ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
  }

  .block.is-last {
    animation-name: pop-last;
  }

  @keyframes grow {
    from {
      transform: scaleX(0.04);
    }
    to {
      transform: scaleX(1);
    }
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

  .strip {
    --strip-inset: 2px;
    height: 24px;
    padding: var(--strip-inset);
    border-radius: calc(var(--rail-cell-radius) + var(--strip-inset));
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    cursor: ew-resize;
    touch-action: pan-y;
  }

  .segments {
    display: flex;
    align-items: center;
    gap: var(--strip-inset);
    height: 100%;
    overflow: clip;
    border-radius: var(--rail-cell-radius);
  }

  .segment {
    flex-basis: 0;
    min-width: 0;
    height: 100%;
    border-radius: inherit;
    opacity: 0.55;
    transform: scaleY(0.9);
    transition: opacity 160ms ease, transform 160ms ease;
  }

  .segment.is-active {
    opacity: 1;
    transform: scaleY(1);
  }

  .lineup {
    min-width: 0;
  }

  .rows {
    --row-inset: 6px;
    --row-gap: 10px;
    --row-art: 72px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: var(--row-inset);
    list-style: none;
  }

  .glass-row {
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: center;
    gap: var(--row-gap);
    min-width: 0;
    min-height: 44px;
    padding: 6px 10px;
    border-radius: max(0px, calc(var(--radius-panel) - var(--row-inset)));
    font-family: var(--font-ui);
    color: var(--text-primary);
    scroll-margin-block: 72px calc(var(--dock-height, 0px) + var(--dock-inset, 0px) + 64px);
  }

  .glass-row.is-apart {
    margin-top: 12px;
  }

  .glass-row::before,
  .glass-row::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur-micro) ease;
  }

  .glass-row::before {
    background: var(--glass-row-active);
    box-shadow:
      inset 0 0.5px 0 color-mix(in srgb, var(--lg-tint-edge) 22%, transparent),
      inset 0 0 0 0.5px color-mix(in srgb, var(--lg-ink) 10%, transparent);
  }

  .glass-row::after {
    background: var(--glass-row-hover);
  }

  .glass-row.is-active::before,
  .glass-row:not(.is-active):active::after {
    opacity: 1;
  }

  @media (hover: hover) {
    .glass-row:not(.is-active):hover::after {
      opacity: 1;
    }
  }

  .select {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    border-radius: inherit;
    background: none;
    cursor: pointer;
  }

  .select:focus-visible,
  .preview:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }

  .rank,
  .body,
  .time {
    position: relative;
    pointer-events: none;
  }

  .rank {
    flex: none;
    min-width: 18px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--text-muted);
  }

  .is-active :is(.rank, .time) {
    color: var(--text-primary);
  }

  .cover {
    position: relative;
    flex: none;
    width: var(--row-art);
    height: var(--row-art);
    margin-block: 4px;
    border-radius: var(--sleeve-radius);
    overflow: hidden;
    box-shadow: 0 10px 20px -12px rgba(0, 0, 0, 0.6);
  }

  .preview {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: inherit;
    background: none;
    cursor: pointer;
  }

  .preview :global(.play-glyph.is-sm) {
    right: 6px;
    bottom: 6px;
  }

  .art.is-cover {
    width: 100%;
    height: 100%;
  }

  .hairline {
    position: absolute;
    inset: auto 0 0;
    z-index: 4;
    height: 2px;
    background: var(--text-primary);
    transform-origin: left center;
    pointer-events: none;
  }

  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: start;
    gap: 1px;
    min-width: 0;
  }

  .name,
  .meta {
    max-width: 100%;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .name {
    position: relative;
    font-size: 14px;
    text-wrap: pretty;
    transition: font-size 280ms cubic-bezier(0.33, 1, 0.68, 1);
  }

  .is-active .name {
    font-size: 17px;
  }

  .name[href] {
    pointer-events: auto;
  }

  .name[href]::after {
    content: '';
    position: absolute;
    inset: -14px -6px -8px;
  }

  .name[href]:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
    border-radius: var(--radius-xs);
  }

  @media (hover: hover) {
    .name[href]:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }

  .meta {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: 12px;
    color: var(--text-muted);
  }

  .time {
    flex: none;
    font-size: 12px;
    color: var(--text-secondary);
  }

  :global(.s03-flight) {
    position: absolute;
    border-radius: var(--slot-radius);
    z-index: 60;
    pointer-events: none;
  }

  :global(.s03-flight-shadow) {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: 0 18px 34px -4px rgba(0, 0, 0, 0.55);
  }

  :global(.s03-flight-face) {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 100%;
    padding-inline-end: 12px;
    border-radius: inherit;
    background: var(--flight-bg);
    color: var(--flight-fg);
    font-size: 13px;
    overflow: hidden;
  }

  :global(.s03-flight-art) {
    width: 44px;
    height: 44px;
    border-radius: var(--sleeve-radius);
    object-fit: cover;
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
    font-size: 12px;
    color: var(--flight-muted);
    flex: none;
  }

  @media (max-width: 359px) {
    .rows {
      --row-art: 56px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .slot.is-thud,
    .whole,
    .block,
    .block.is-last {
      animation: none;
    }

    .name,
    .glass-row::before,
    .glass-row::after {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    .glass-row.is-active {
      outline: 1px solid CanvasText;
      outline-offset: -1px;
    }

    .whole,
    .block {
      background: CanvasText;
    }
  }

  @media (min-width: 720px) {
    .slide {
      align-items: center;
      padding-top: 0;
    }
  }
</style>
