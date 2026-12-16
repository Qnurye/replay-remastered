<script lang="ts">
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { prefersReducedMotion } from '../../motion/transition';
  import { liquidGlass } from '../../ui/liquid-glass';
  import { clock } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const LONG_LAUNCH_MS = 450;
  const SHORT_LAUNCH_MS = 1100;
  const FLIGHT_MS = 600;
  const LAUNCH_GLOW_MS = 520;
  const THUD_MS = 320;

  type Slot = 'long' | 'short';

  let strip = $state<HTMLElement>();
  let activeIndex = $state(0);
  let touched = $state(false);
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

  const timers = new Set<ReturnType<typeof setTimeout>>();
  const clones = new Set<HTMLElement>();

  const songs = $derived((report.portrait.tracks.length ? report.portrait.tracks : report.topSongs).slice(0, 10));
  const totalMs = $derived(songs.reduce((sum, song) => sum + song.durationInMillis, 0));
  const totalSeconds = $derived(report.portrait.mix.totalSeconds ?? totalMs / 1000);
  const active = $derived(songs[Math.min(activeIndex, songs.length - 1)]);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);
  const seconds = (song: RankedSong) => clock(song.durationInMillis / 1000);

  const extremes = $derived.by(() => {
    const timed = songs.filter((song) => Number.isFinite(song.durationInMillis) && song.durationInMillis > 0);
    if (timed.length < 2) return null;
    const { mix } = report.portrait;
    const byRank = (rank: number | null) => (rank === null ? undefined : timed.find((song) => song.rank === rank));
    const longest = byRank(mix.longest) ?? timed.reduce((a, b) => (b.durationInMillis > a.durationInMillis ? b : a));
    const shortest = byRank(mix.shortest) ?? timed.reduce((a, b) => (b.durationInMillis < a.durationInMillis ? b : a));
    if (longest.id === shortest.id) return null;
    const fits = mix.shortestFitsInLongest || Math.floor(longest.durationInMillis / Math.max(1, shortest.durationInMillis));
    return { longest, shortest, fits };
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
  const pad = (rank: number) => String(rank).padStart(2, '0');

  function markBroken(id: string) {
    if (!brokenCoverIds[id]) brokenCoverIds = { ...brokenCoverIds, [id]: true };
  }

  $effect(() => {
    if (!touched || !active) return;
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
    const styles = getComputedStyle(source);
    const card = document.createElement('div');
    card.className = 's03-flight';
    card.setAttribute('aria-hidden', 'true');
    card.style.left = `${rect.left.toFixed(1)}px`;
    card.style.top = `${rect.top.toFixed(1)}px`;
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

    document.body.append(card);
    clones.add(card);
    return card;
  }

  function focus(index: number) {
    if (index < 0) return;
    touched = true;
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

<article class="slide">
  <div class="hero">
    {#if active}
      <span
        class="hero-cover"
        use:heroCover={{
          key: active.artwork.url,
          artworkUrl: active.artwork.url,
          rank: active.rank,
          total: ribbonTotal,
          hex: active.artwork.bgColor,
        }}
      >
        {@render art(active, 112, 'is-hero')}
      </span>
    {/if}
    {#if packing}
      <div class="total" aria-label={`最长单曲 ${seconds(packing.longest)}，等于最短单曲循环 ${packing.fits} 遍`}>
        <p class="micro">最长单曲</p>
        <p class="duration tabular">{seconds(packing.longest)}</p>
        <p class="multiplier">
          <span class="times tabular">×{packing.fits}</span>
          <span class="times-note">遍最短单曲</span>
        </p>
      </div>
    {:else}
      <div class="total">
        <p class="micro tabular">前 {songs.length} 连播总时长</p>
        <p class="duration tabular">{clock(totalSeconds)}</p>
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
        type="button"
        class="replay"
        aria-label="重播最长与最短的飞入动画"
        data-interactive
        onclick={replay}
        use:liquidGlass={{ variant: 'pill' }}
      >
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
          <path d="M2.2 6a3.8 3.8 0 1 0 1.1-2.7M2.2 1.6v2h2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>重播</span>
      </button>
      <section
        class="pack"
        data-interactive
        aria-label="最长与最短单曲时长对比"
        style={`--long: ${tone(longest)}; --short: ${tone(shortest)}; --short-art: ${shortArt}`}
        use:liquidGlass={{ variant: 'card', radius: 16, tint: 18, blur: 6 }}
      >
        <div bind:this={longestSlotNode} class="slot is-long" class:is-filled={longLanded} class:is-thud={thud === 'long'}>
          {#if longLanded}
            <button type="button" class="slot-face" onclick={() => focusSong(longest)}>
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
                  <span class="slot-tag">最长</span>
                  <span class="tabular">#{pad(longest.rank)}</span>
                  <span class="slot-name">{longest.name}</span>
                  <span class="slot-time tabular">{seconds(longest)}</span>
                </span>
              </span>
            </button>
          {/if}
        </div>

        <div class="foot">
          <div bind:this={shortestSlotNode} class="slot is-short" class:is-filled={shortLanded} class:is-thud={thud === 'short'}>
            {#if shortLanded}
              <button type="button" class="slot-face is-pill" onclick={() => focusSong(shortest)}>
                {@render art(shortest, 28, 'is-pill-art')}
                <span class="slot-tag">最短</span>
                <span class="tabular">#{pad(shortest.rank)}</span>
                <span class="slot-name">{shortest.name}</span>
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
  {:else}
    <div
      bind:this={strip}
      class="strip"
      role="slider"
      tabindex="0"
      aria-label="年度前十单曲时长"
      aria-valuemin={1}
      aria-valuemax={songs.length}
      aria-valuenow={activeIndex + 1}
      aria-valuetext={active ? `年度单曲第 ${active.rank} 名，${active.name}，${seconds(active)}` : ''}
      data-interactive
      onpointerdown={down}
      onpointermove={move}
      onkeydown={key}
    >
      {#each songs as song, index (song.id)}
        <span class="segment" class:is-active={index === activeIndex} style={`flex-grow: ${song.durationInMillis}; background: ${tone(song)}`}></span>
      {/each}
    </div>
  {/if}

  {#if packing}
    <p class="tracks-head">
      <span>前 {songs.length} 连播总时长</span>
      <span class="tracks-total tabular">{clock(totalSeconds)}</span>
    </p>
  {/if}

  <ol class="tracks">
    {#each songs as song, index (song.id)}
      <li bind:this={rowNodes[song.id]} class:is-active={index === activeIndex} class:is-launched={launched[song.id]}>
        <button type="button" class="row" aria-current={index === activeIndex ? 'true' : undefined} onclick={() => focus(index)}>
          <span class="rank tabular">{pad(song.rank)}</span>
          <span class="name">{song.name}</span>
          <span class="artist">{song.artistName}</span>
          <span class="length tabular">{seconds(song)}</span>
        </button>
        <a class="external" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`在 Apple Music 打开 ${song.name}`}>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.1" />
          </svg>
        </a>
      </li>
    {/each}
  </ol>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .hero {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr);
    gap: 16px;
    align-items: end;
  }

  .hero-cover {
    display: block;
    width: 112px;
    height: 112px;
    box-shadow: 0 18px 36px -18px rgba(0, 0, 0, 0.6);
  }

  .art {
    display: block;
    flex: none;
    object-fit: cover;
  }

  .art.is-hero {
    width: 112px;
    height: 112px;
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
    gap: 4px;
    min-width: 0;
  }

  .micro {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .duration {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(40px, 11.5vw, 54px);
    line-height: 0.95;
    letter-spacing: -0.02em;
    color: var(--text-primary);
  }

  .multiplier {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 8px;
    margin: 4px 0 0;
    padding-top: 6px;
    border-top: 1px solid var(--border);
  }

  .times {
    font-family: var(--font-display);
    font-size: clamp(40px, 11.5vw, 54px);
    line-height: 0.95;
    letter-spacing: -0.02em;
    color: var(--text-primary);
  }

  .times-note {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    white-space: nowrap;
    color: var(--text-muted);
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
    background: transparent;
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
    transition: transform 200ms var(--ease-tactile, ease);
  }

  .replay:hover {
    transform: translateY(-1px);
  }

  .replay:active {
    transform: scale(0.95);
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
    height: 40px;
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
    border-radius: 4px 0 0 4px;
    box-shadow: 4px 0 10px -4px rgba(0, 0, 0, 0.5);
  }

  .lane {
    position: relative;
    display: flex;
    align-items: center;
    height: 32px;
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
    padding: 0 8px;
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

  .slot-tag {
    flex: none;
    padding: 0 5px;
    border-radius: 3px;
    font-family: var(--font-ui);
    font-size: 10px;
    line-height: 16px;
    letter-spacing: 0.08em;
    text-shadow: none;
    color: var(--bg);
    background: var(--text-primary);
  }

  .slot-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slot-time {
    flex: none;
    margin-left: auto;
    opacity: 0.85;
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .slot.is-short {
    flex: 1;
    min-width: 0;
    height: 28px;
  }

  .slot-face.is-pill {
    display: flex;
    gap: 6px;
    padding-right: 8px;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .art.is-pill-art {
    width: 28px;
    height: 28px;
    border-radius: 4px 0 0 4px;
  }

  .counter {
    display: inline-flex;
    flex: none;
    align-items: baseline;
    gap: 3px;
    min-width: 44px;
    justify-content: flex-end;
    font-family: var(--font-display);
    font-size: 26px;
    line-height: 1;
    color: var(--text-primary);
    transition: opacity 200ms ease;
  }

  .counter.is-idle {
    opacity: 0.25;
  }

  .spare {
    font-family: var(--font-ui);
    font-size: 10px;
    color: var(--text-muted);
  }

  .strip {
    display: flex;
    align-items: center;
    height: 34px;
    gap: 1px;
    cursor: ew-resize;
    touch-action: pan-y;
  }

  .strip:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .segment {
    flex-basis: 0;
    min-width: 2px;
    height: 34px;
    opacity: 0.72;
    transform: scaleY(0.5882);
    transition:
      transform 160ms var(--ease-tactile),
      opacity 160ms ease;
  }

  .segment.is-active {
    opacity: 1;
    transform: scaleY(1);
  }

  .tracks-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin: 4px 0 -10px;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .tracks-total {
    font-size: 12px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .tracks {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .tracks li {
    display: grid;
    grid-template-columns: 1fr 28px;
    align-items: center;
    border-bottom: 1px solid var(--border);
    content-visibility: auto;
    contain-intrinsic-size: auto 34px;
    transition: background-color 240ms ease;
  }

  .tracks li.is-launched {
    background-color: color-mix(in srgb, var(--text-primary) 6%, transparent);
    box-shadow:
      inset 0 2px 6px rgba(0, 0, 0, 0.35),
      inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 30%, transparent);
  }

  .tracks li.is-launched .row {
    opacity: 0.35;
  }

  .row {
    display: grid;
    grid-template-columns: 22px minmax(0, 1.3fr) minmax(0, 1fr) auto;
    gap: 8px;
    align-items: baseline;
    width: 100%;
    padding: 7px 0 7px 4px;
    border: 0;
    background: none;
    text-align: left;
    color: var(--text-secondary);
    cursor: pointer;
    transition: opacity 200ms ease;
  }

  .row:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -1px;
  }

  .tracks li.is-active .row {
    color: var(--text-primary);
  }

  .rank,
  .length {
    font-size: 11px;
    color: var(--text-muted);
  }

  .name,
  .artist {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .name {
    font-size: 14px;
  }

  .artist {
    font-size: 12px;
    color: var(--text-muted);
  }

  .external {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--text-muted);
    transition: color 200ms ease;
  }

  .external:hover,
  .external:focus-visible {
    color: var(--text-primary);
    outline: none;
  }

  :global(.s03-flight) {
    position: fixed;
    z-index: 9999;
    box-sizing: border-box;
    color: var(--flight-fg);
    font-size: 12px;
    pointer-events: none;
    will-change: transform, opacity;
    backface-visibility: hidden;
  }

  :global(.s03-flight-shadow) {
    position: absolute;
    inset: 0;
    border-radius: 5px;
    box-shadow: 0 24px 42px -15px rgba(0, 0, 0, 0.7);
    opacity: 0;
    will-change: opacity;
  }

  :global(.s03-flight-face) {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    padding-right: 10px;
    overflow: hidden;
    border-radius: 5px;
    background: var(--flight-bg);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--flight-fg) 22%, transparent);
  }

  :global(.s03-flight-art) {
    display: grid;
    place-items: center;
    flex: none;
    height: 100%;
    aspect-ratio: 1;
    object-fit: cover;
  }

  :global(.s03-flight-art.is-disc) {
    font-size: 11px;
    color: #fff;
    background:
      radial-gradient(circle, var(--flight-tone) 0 17%, rgba(0, 0, 0, 0.55) 17.5% 19%, transparent 19.5%),
      radial-gradient(circle, #151515 0 64%, transparent 64.5%),
      var(--flight-tone);
  }

  :global(.s03-flight-rank),
  :global(.s03-flight-time) {
    flex: none;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--flight-muted);
  }

  :global(.s03-flight-time) {
    margin-left: auto;
  }

  :global(.s03-flight-name) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .segment,
    .tracks li,
    .row,
    .counter {
      transition: none;
    }

    .trough,
    .block,
    .block.is-last,
    .lane-label,
    .slot.is-thud {
      animation: none;
    }
  }
</style>
