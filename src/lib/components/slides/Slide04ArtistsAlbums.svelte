<script lang="ts">
  import { observeReveal } from '../../interactions';
  import SleeveGlass from '../../ui/SleeveGlass.svelte';
  import { fitReading } from '../../ui/reading-layout';
  import ReadingText from '../../ui/ReadingText.svelte';
  import { untrack } from 'svelte';
  import type { PreviewPlayerSnapshot, RankedAlbum, RankedArtist, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { heroCover } from '../../motion/ribbon-drop';
  import { observeReducedMotion, prefersReducedMotion } from '../../motion/transition';
  import { autoHeight, reveal, swapIn, swapOut } from '../../motion/auto-height';
  import { liquidGlass } from '../../ui/liquid-glass';
  import CoverPlayButton from '../../ui/CoverPlayButton.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  interface Shadow {
    cast: number;
    castX: number;
    castY: number;
    blur: number;
    floor: number;
    reach: number;
    skew: number;
  }

  interface Pose extends Shadow {
    x: number;
    y: number;
    z: number;
    rotY: number;
    rotZ: number;
    scale: number;
    opacity: number;
    shade: number;
  }

  interface DragState {
    pointerId: number;
    startX: number;
    startY: number;
    startPos: number;
    claimed: boolean;
    tappedIndex: number | null;
    samples: Array<{ t: number; pos: number }>;
  }

  let { report, player, onTintOverride }: Props = $props();

  const PX_PER_RECORD = 42;
  const DRAG_SLOP = 10;
  const VISIBLE_RADIUS = 5;
  const MAX_STACK_BACK = 3;
  const PERSPECTIVE = 780;
  const STACK_FRONT_Z = 24;
  const VELOCITY_WINDOW_MS = 90;
  const FRICTION_MS = 190;
  const MAX_FLING = 6;
  const EDGE_RESISTANCE = 0.3;
  const SUBSTEP_MS = 4;
  const MORPH_OMEGA = 0.0155;
  const MORPH_DAMPING = 0.86;
  const HOVER_OMEGA = 0.019;
  const HOVER_DAMPING = 0.92;
  const POS_OMEGA = 0.02;
  const POS_DAMPING = 0.84;

  let expanded = $state<'artists' | 'albums' | null>(null);
  let selection = $state<{ kind: 'album'; id: string } | { kind: 'artist'; id: string } | null>(null);
  let fanHover = $state(false);
  let crateMode = $state(false);
  let crateDragging = $state(false);
  let stageWidth = $state(360);
  let reducedMotion = $state(prefersReducedMotion());
  let morph = $state(0);
  let hoverMorph = $state(0);
  let displayPos = $state(0);
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  let stageViewportNode = $state<HTMLElement>();
  let trackList = $state<HTMLOListElement>();
  let trackPanel = $state<HTMLElement>();
  let drag: DragState | null = null;
  let morphTarget = 0;
  let morphVel = 0;
  let hoverTarget = 0;
  let hoverVel = 0;
  let posTarget = 0;
  let posVel = 0;
  let rafId = 0;
  let lastFrameTime = 0;

  $effect(() => player?.subscribe((next) => (snapshot = next)));
  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  const canonical = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
  const albums = $derived(report.artistsAndAlbums.albums);
  const artists = $derived(report.artistsAndAlbums.artists);
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);

  const overlap = $derived(report.portrait.overlap);
  const eligiblePool = $derived(tracks.filter(song => song.rank <= 50));

  const selectedAlbum = $derived<RankedAlbum | undefined>(
    selection?.kind === 'album' ? albums.find((a) => a.id === selection?.id) ?? albums[0] : albums[0],
  );
  const selectedArtist = $derived<RankedArtist | undefined>(
    selection?.kind === 'artist' ? artists.find((a) => a.id === selection?.id) : undefined,
  );
  const isArtistFocus = $derived(Boolean(selectedArtist));
  const leadArtistName = $derived(selectedArtist?.name ?? artists[0]?.name ?? '');
  const leadAlbumName = $derived(isArtistFocus ? albums[0]?.name ?? '' : selectedAlbum?.name ?? albums[0]?.name ?? '');

  const spines = $derived.by<RankedSong[]>(() => {
    if (selectedArtist) {
      const artistKey = canonical(selectedArtist.name);
      return eligiblePool.filter((song) => canonical(song.artistName) === artistKey);
    }
    if (!selectedAlbum) return [];
    const matched = overlap.byAlbum.find(entry => entry.albumRank === selectedAlbum.rank);
    if (matched) return eligiblePool.filter(song => matched.songRanks.includes(song.rank));
    const albumKey = canonical(selectedAlbum.name);
    const artistKey = canonical(selectedAlbum.artistName);
    return eligiblePool.filter(
      (song) =>
        (song.albumId && song.albumId === selectedAlbum.id) ||
        (canonical(song.albumName) === albumKey && canonical(song.artistName) === artistKey),
    );
  });

  const outlier = $derived(!selection && overlap.misses.length === 1 && overlap.hits.length > 1 ? trackAt(report, overlap.misses[0]) : null);
  const eligibleCount = $derived(eligiblePool.length);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const crateLast = $derived(Math.max(0, spines.length - 1));
  const crateCenter = $derived(Math.min(crateLast, Math.max(0, Math.round(displayPos))));
  const activeIndex = $derived(crateMode ? crateCenter : 0);
  const focusedTrack = $derived<RankedSong | undefined>(spines[activeIndex] ?? spines[0]);

  const heroArtwork = $derived(
    crateMode && focusedTrack
      ? focusedTrack.artwork
      : selectedArtist
        ? spines[0]?.artwork ?? selectedArtist.artwork
        : selectedAlbum?.artwork ?? tracks[0]?.artwork,
  );

  const heroTitle = $derived(
    selectedArtist ? selectedArtist.name : selectedAlbum ? i18n.quote(selectedAlbum.name) : '',
  );
  const heroMetaArtist = $derived(selectedArtist ? '' : selectedAlbum?.artistName ?? '');
  const kicker = $derived(
    selectedArtist
      ? i18n.t('slide04.artistKicker', { base: eligibleCount })
      : i18n.t('slide04.kicker', { base: eligibleCount }),
  );
  const countUnit = $derived(i18n.t('slide04.countUnit'));
  const appleMusic = $derived(i18n.t('common.appleMusic'));

  const canPreviewTrack = (song: RankedSong | undefined) =>
    Boolean(player && song && ((report.source !== 'apple-music' && report.source !== 'local') || Boolean(song.previewUrl)));

  const isTrackPlaying = (song: RankedSong | undefined) =>
    Boolean(song && snapshot.activeSongId === song.id && snapshot.isPlaying);

  const trackProgress = (song: RankedSong | undefined) =>
    song && snapshot.activeSongId === song.id && snapshot.duration > 0
      ? Math.min(1, snapshot.currentTime / snapshot.duration)
      : 0;

  const sleeveSize = $derived(Math.min(204, Math.round(stageWidth * 0.55)));
  const fanCount = $derived(Math.min(Math.max(0, spines.length - 1), MAX_STACK_BACK));
  const stackPeek = $derived.by(() => {
    if (fanCount === 0) return 0;
    const rest = Math.min(58, Math.round(stageWidth * 0.145), 14 + fanCount * 7);
    const hovered = Math.min(92, Math.round(stageWidth * 0.23), 24 + fanCount * 11);
    return lerp(rest, hovered, hoverMorph);
  });
  const stackShift = $derived(fanCount > 0 ? -stackPeek * 0.5 : 0);
  const stackFrontScale = PERSPECTIVE / (PERSPECTIVE - STACK_FRONT_Z);
  const stackFrontRightEdge = $derived((stackShift + sleeveSize * 0.5) * stackFrontScale);
  const stackRightEdge = $derived(stackFrontRightEdge + stackPeek);
  const stackOverlayOpacity = $derived(clamp01(1 - morph * 2.2));
  const captionStackOpacity = $derived(clamp01(1 - morph * 1.8));
  const captionReadoutOpacity = $derived(clamp01((morph - 0.18) * 1.5));

  const renderedIndices = $derived.by(() => {
    if (spines.length === 0) return [] as number[];
    const indices = new Set<number>();
    if (morph < 0.995) {
      const stackEnd = Math.min(crateLast, MAX_STACK_BACK);
      for (let i = 0; i <= stackEnd; i += 1) {
        indices.add(i);
      }
    }
    if (morph > 0.005) {
      const start = Math.max(0, crateCenter - VISIBLE_RADIUS);
      const end = Math.min(crateLast, crateCenter + VISIBLE_RADIUS);
      for (let i = start; i <= end; i += 1) {
        indices.add(i);
      }
    }
    return Array.from(indices).sort((a, b) => a - b);
  });

  $effect(() => {
    if (heroArtwork) onTintOverride?.(buildSlidePalette(heroArtwork));
  });

  $effect(() => {
    const nextMorphTarget = crateMode && spines.length > 1 ? 1 : 0;
    const nextHoverTarget = !crateMode && fanHover && spines.length > 1 ? 1 : 0;
    const reduced = reducedMotion;
    untrack(() => {
      morphTarget = nextMorphTarget;
      hoverTarget = nextHoverTarget;
      if (reduced || prefersReducedMotion()) snapSprings();
      else scheduleSpring();
    });
  });

  $effect(() => {
    const list = trackList;
    if (!list || !crateMode || crateDragging) return;
    const item = list.children[activeIndex] as HTMLElement | undefined;
    if (!item) return;
    const frame = requestAnimationFrame(() => {
      const top = item.offsetTop;
      const bottom = top + item.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    });
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (!crateMode) return;
    const handleOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (stageViewportNode?.contains(target) || trackPanel?.contains(target))) {
        return;
      }
      collapseCrate();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        collapseCrate();
        return;
      }
      const nextIndex =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? crateLast
            : event.key === 'ArrowRight'
              ? Math.round(posTarget) + 1
              : event.key === 'ArrowLeft'
                ? Math.round(posTarget) - 1
                : null;
      if (nextIndex === null) return;
      event.preventDefault();
      event.stopPropagation();
      aimCrate(nextIndex);
    };
    window.addEventListener('pointerdown', handleOutside, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutside, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  });

  $effect(() => () => {
    stopSpring();
    onTintOverride?.(null);
  });

  function clampCrate(value: number) {
    return Math.min(crateLast, Math.max(0, value));
  }

  function resistCrate(value: number) {
    if (value < 0) return value * EDGE_RESISTANCE;
    if (value > crateLast) return crateLast + (value - crateLast) * EDGE_RESISTANCE;
    return value;
  }

  function stepSpring(
    value: number,
    velocity: number,
    target: number,
    omega: number,
    damping: number,
    elapsed: number,
  ): [number, number] {
    let next = value;
    let vel = velocity;
    for (let step = 0; step < elapsed; step += SUBSTEP_MS) {
      const dt = Math.min(SUBSTEP_MS, elapsed - step);
      const accel = omega * omega * (target - next) - 2 * damping * omega * vel;
      vel += accel * dt;
      next += vel * dt;
    }
    return [next, vel];
  }

  function stopSpring() {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function snapSprings() {
    stopSpring();
    morph = morphTarget;
    morphVel = 0;
    hoverMorph = hoverTarget;
    hoverVel = 0;
    if (!crateDragging) {
      displayPos = posTarget;
      posVel = 0;
    }
    if (!crateMode && morph === 0) {
      displayPos = 0;
      posTarget = 0;
      posVel = 0;
    }
  }

  function tick(now: number) {
    const elapsed = Math.min(48, Math.max(1, now - lastFrameTime));
    lastFrameTime = now;
    let active = false;

    const [nextMorph, nextMorphVel] = stepSpring(morph, morphVel, morphTarget, MORPH_OMEGA, MORPH_DAMPING, elapsed);
    if (Math.abs(nextMorph - morphTarget) < 0.0008 && Math.abs(nextMorphVel) < 0.0001) {
      morph = morphTarget;
      morphVel = 0;
    } else {
      morph = nextMorph;
      morphVel = nextMorphVel;
      active = true;
    }

    const [nextHover, nextHoverVel] = stepSpring(hoverMorph, hoverVel, hoverTarget, HOVER_OMEGA, HOVER_DAMPING, elapsed);
    if (Math.abs(nextHover - hoverTarget) < 0.0008 && Math.abs(nextHoverVel) < 0.0001) {
      hoverMorph = hoverTarget;
      hoverVel = 0;
    } else {
      hoverMorph = nextHover;
      hoverVel = nextHoverVel;
      active = true;
    }

    if (!crateDragging) {
      const [nextPos, nextPosVel] = stepSpring(displayPos, posVel, posTarget, POS_OMEGA, POS_DAMPING, elapsed);
      if (Math.abs(nextPos - posTarget) < 0.001 && Math.abs(nextPosVel) < 0.00015) {
        displayPos = posTarget;
        posVel = 0;
      } else {
        displayPos = nextPos;
        posVel = nextPosVel;
        active = true;
      }
    }

    if (!crateMode && morph === 0 && displayPos !== 0 && !crateDragging) {
      displayPos = 0;
      posTarget = 0;
      posVel = 0;
    }

    if (active) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  function scheduleSpring() {
    if (reducedMotion || prefersReducedMotion()) {
      snapSprings();
      return;
    }
    if (rafId) return;
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function jumpCrate(index: number) {
    const clamped = clampCrate(index);
    posTarget = clamped;
    displayPos = clamped;
    posVel = 0;
  }

  function aimCrate(index: number) {
    posTarget = clampCrate(index);
    scheduleSpring();
  }

  function openCrate(index: number) {
    if (spines.length <= 1) return;
    fanHover = false;
    jumpCrate(index);
    crateMode = true;
  }

  function collapseCrate() {
    crateMode = false;
    fanHover = false;
  }

  function selectAlbum(album: RankedAlbum) {
    selection = { kind: 'album', id: album.id };
    crateMode = false;
    fanHover = false;
    jumpCrate(0);
  }

  function selectArtist(artist: RankedArtist) {
    selection = { kind: 'artist', id: artist.id };
    crateMode = false;
    fanHover = false;
    jumpCrate(0);
  }

  function toggle(panel: 'artists' | 'albums') {
    expanded = expanded === panel ? null : panel;
  }

  function stackShadow(depth: number): Shadow {
    const reach = 1 - depth * 0.45;
    return {
      cast: 1 - depth * 0.35,
      castX: (3 + hoverMorph * 5) * reach,
      castY: (6 + hoverMorph * 6) * reach,
      blur: (12 + hoverMorph * 10) * reach,
      floor: 1 - depth * 0.55,
      reach: (12 + hoverMorph * 6) * reach,
      skew: 14 + hoverMorph * 10,
    };
  }

  function crateShadow(side: number, near: number, far: number): Shadow {
    return {
      cast: clamp01(1 - near * 0.3 - far * 0.12),
      castX: side * near * 8,
      castY: 16 - near * 6,
      blur: 26 - near * 10,
      floor: clamp01(1 - near * 0.35 - far * 0.15),
      reach: 18 - near * 6,
      skew: side * near * 16,
    };
  }

  function stackPose(index: number): Pose {
    if (index === 0 || fanCount === 0) {
      return {
        x: stackShift,
        y: 0,
        z: STACK_FRONT_Z,
        rotY: 0,
        rotZ: 0,
        scale: 1,
        opacity: 1,
        shade: 0,
        ...stackShadow(0),
      };
    }
    const clampedIndex = Math.min(index, fanCount);
    const t = clampedIndex / fanCount;
    const minPeek = Math.min(12, stackPeek * 0.32);
    const desiredPeek = fanCount > 1 ? lerp(minPeek, stackPeek, (clampedIndex - 1) / (fanCount - 1)) : stackPeek;
    const z = -10 - clampedIndex * 4.5;
    const scale = 0.96 - t * 0.06;
    const rotY = -(4 + t * (8 + hoverMorph * 7));
    const rotZ = t * (5 + hoverMorph * 3);
    const zScale = PERSPECTIVE / (PERSPECTIVE - z);
    const projectedHalfWidth = sleeveSize * 0.5 * scale * Math.cos((rotY * Math.PI) / 180);
    const x = (stackFrontRightEdge + desiredPeek) / zScale - projectedHalfWidth;
    const y = -t * hoverMorph * 4;
    const visibleInStack = index <= MAX_STACK_BACK;
    return {
      x,
      y,
      z: visibleInStack ? z : z - 12,
      rotY,
      rotZ,
      scale,
      opacity: visibleInStack ? 1 : 0,
      shade: 0.14 + t * 0.34,
      ...stackShadow(t),
    };
  }

  function cratePose(index: number): Pose {
    const offset = index - displayPos;
    const abs = Math.abs(offset);
    const side = Math.sign(offset);
    const near = Math.min(1, abs);
    const far = Math.max(0, abs - 1);
    return {
      x: side * (near * 136 + far * 42 + Math.sin(near * Math.PI) * 16),
      y: 0,
      z: abs < 1 ? (1 - abs) * 30 - abs * 58 : -58 - far * 16,
      rotY: -side * near * 50,
      rotZ: 0,
      scale: abs < 1 ? 1 - abs * 0.14 : Math.max(0.72, 0.86 - far * 0.04),
      opacity: clamp01(VISIBLE_RADIUS + 0.5 - abs),
      shade: Math.min(0.66, near * 0.35 + far * 0.06),
      ...crateShadow(side, near, far),
    };
  }

  function recordStyle(index: number) {
    const stack = stackPose(index);
    const crate = cratePose(index);
    const at = (key: keyof Pose) => lerp(stack[key], crate[key], morph);
    const z = at('z');
    const opacity = clamp01(at('opacity'));
    return [
      `transform: translate3d(${at('x').toFixed(2)}px, ${at('y').toFixed(2)}px, ${z.toFixed(2)}px) rotateY(${at('rotY').toFixed(2)}deg) rotateZ(${at('rotZ').toFixed(2)}deg) scale(${at('scale').toFixed(4)})`,
      `z-index: ${Math.round(120 + z)}`,
      `opacity: ${opacity.toFixed(3)}`,
      `pointer-events: ${opacity > 0.06 ? 'auto' : 'none'}`,
      `--shade: ${clamp01(at('shade')).toFixed(3)}`,
      `--cast: ${clamp01(at('cast')).toFixed(3)}`,
      `--cast-x: ${at('castX').toFixed(2)}`,
      `--cast-y: ${at('castY').toFixed(2)}`,
      `--cast-blur: ${at('blur').toFixed(2)}`,
      `--floor: ${clamp01(at('floor')).toFixed(3)}`,
      `--floor-reach: ${at('reach').toFixed(2)}`,
      `--floor-skew: ${at('skew').toFixed(2)}`,
    ].join('; ');
  }

  function releaseVelocity(samples: DragState['samples']) {
    const latest = samples[samples.length - 1];
    const first = samples.find((sample) => latest.t - sample.t <= VELOCITY_WINDOW_MS) ?? latest;
    const elapsed = latest.t - first.t;
    return elapsed > 0 ? (latest.pos - first.pos) / elapsed : 0;
  }

  function readTappedIndex(target: EventTarget | null) {
    const recordEl = target instanceof Element ? target.closest<HTMLElement>('[data-record-index]') : null;
    if (!recordEl) return null;
    const parsed = Number(recordEl.dataset.recordIndex);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function stageDown(event: PointerEvent) {
    if (spines.length <= 1) return;
    if (event.target instanceof Element && event.target.closest('button.play-glyph')) return;
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const startPos = crateMode ? displayPos : 0;
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPos,
      claimed: false,
      tappedIndex: readTappedIndex(event.target),
      samples: [{ t: event.timeStamp, pos: startPos }],
    };
  }

  function stageMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.claimed) {
      if (Math.abs(dx) < DRAG_SLOP) return;
      if (Math.abs(dx) < Math.abs(dy)) {
        drag = null;
        return;
      }
      drag.claimed = true;
      drag.startX = event.clientX;
      fanHover = false;
      crateMode = true;
      crateDragging = true;
      stageViewportNode?.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    const next = resistCrate(drag.startPos - (event.clientX - drag.startX) / PX_PER_RECORD);
    drag.samples.push({ t: event.timeStamp, pos: next });
    if (drag.samples.length > 16) drag.samples.shift();
    displayPos = next;
    posTarget = next;
    posVel = 0;
  }

  function stageUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    drag = null;
    if (stageViewportNode?.hasPointerCapture(event.pointerId)) stageViewportNode.releasePointerCapture(event.pointerId);
    crateDragging = false;
    if (finished.claimed) {
      finished.samples.push({ t: event.timeStamp, pos: displayPos });
      const fling = Math.max(-MAX_FLING, Math.min(MAX_FLING, releaseVelocity(finished.samples) * FRICTION_MS));
      aimCrate(Math.round(displayPos + fling));
      return;
    }
    if (!crateMode) {
      openCrate(finished.tappedIndex ?? 0);
      return;
    }
    if (finished.tappedIndex !== null && finished.tappedIndex !== crateCenter) {
      aimCrate(finished.tappedIndex);
      return;
    }
    if (finished.tappedIndex === null && stageViewportNode) {
      const bounds = stageViewportNode.getBoundingClientRect();
      const offset = event.clientX - (bounds.left + bounds.width / 2);
      if (Math.abs(offset) > sleeveSize / 2) {
        aimCrate(crateCenter + Math.sign(offset));
      }
    }
  }

  function stageCancel(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const claimed = drag.claimed;
    drag = null;
    crateDragging = false;
    if (stageViewportNode?.hasPointerCapture(event.pointerId)) stageViewportNode.releasePointerCapture(event.pointerId);
    if (claimed) aimCrate(Math.round(displayPos));
  }

  const pad = (rank: number) => String(rank).padStart(2, '0');
</script>

{#snippet arrow()}
  <svg class="arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M3.5 2.5h6v6M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide" data-locale={i18n.locale}>
  <section class="copy">
    <div class="kicker-slot" {@attach autoHeight()}>
      <div class="swap-host">
        {#key kicker}
          <p class="kicker" in:swapIn out:swapOut {@attach node => fitReading(node, i18n.locale, '', 'caption')}><ReadingText text={kicker} /></p>
        {/key}
      </div>
    </div>
    <h1 class="stat tabular" aria-label={`${spines.length}${countUnit ? ` ${countUnit}` : ''}, ${kicker}`}>
      <span class="stat-big">{spines.length}</span>
      {#if countUnit}
        <span class="stat-unit">{countUnit}</span>
      {/if}
    </h1>
    {#if outlier}
      <div class="exception-slot" transition:reveal>
        <p class="exception">{i18n.t('slide04.onlyOneException')}</p>
      </div>
    {/if}
  </section>

  {#if heroArtwork}
    <figure class="stage" bind:clientWidth={stageWidth}>
      <div
        bind:this={stageViewportNode}
        class="stage-viewport"
        class:is-interactive={spines.length > 1}
        class:is-expanded={crateMode}
        class:is-dragging={crateDragging}
        role="group"
        aria-label={heroTitle}
        style={`--sleeve: ${sleeveSize}px; --spotlight: ${normalizeHex(heroArtwork.bgColor)}`}
        data-interactive={spines.length > 1 ? '' : undefined}
        onpointerenter={(event) => {
          if (event.pointerType === 'mouse' && !crateMode && spines.length > 1) fanHover = true;
        }}
        onpointerleave={() => (fanHover = false)}
        data-gesture={spines.length > 1 ? 'crate' : undefined}
        onpointerdown={stageDown}
        onpointermove={stageMove}
        onpointerup={stageUp}
        onpointercancel={stageCancel}
      >
        <div class="spotlight" style={`opacity: ${(0.35 + morph * 0.65).toFixed(3)}`} aria-hidden="true"></div>

        <div class="crate-row">
          {#if spines.length > 0}
            {#each renderedIndices as index (spines[index].id)}
              {@const song = spines[index]}
              {@const isFocused = index === activeIndex}
              <div
                class="crate-record"
                class:is-focused={isFocused}
                data-record-index={index}
                style={recordStyle(index)}
              >
                <span class="crate-floor" aria-hidden="true"></span>
                <span class="crate-shadow" aria-hidden="true"></span>
                {#if isFocused}
                  <span
                    class="crate-sleeve"
                    style={`background: ${normalizeHex(song.artwork.bgColor)}`}
                    use:heroCover={{
                      key: song.artwork.url,
                      artworkUrl: song.artwork.url,
                      rank: song.rank,
                      total: ribbonTotal,
                      hex: song.artwork.bgColor,
                    }}
                  >
                    <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt={index === 0 ? heroTitle : ''} width={sleeveSize} height={sleeveSize} decoding="async" draggable="false" />
                    <SleeveGlass artwork={song.artwork.url} active={isFocused} />
                    <span class="crate-shade" aria-hidden="true"></span>
                    {#if canPreviewTrack(song)}
                      <CoverPlayButton
                        interactive
                        playing={isTrackPlaying(song)}
                        ariaLabel={`${i18n.t(isTrackPlaying(song) ? 'slide02.pause' : 'slide02.play')} ${song.name}`}
                        onToggle={() => player?.toggle(song)}
                      />
                      <span class="hairline" style={`transform: scaleX(${trackProgress(song)})`} aria-hidden="true"></span>
                    {/if}
                  </span>
                {:else}
                  <span class="crate-sleeve" style={`background: ${normalizeHex(song.artwork.bgColor)}`}>
                    <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt="" width={sleeveSize} height={sleeveSize} decoding="async" draggable="false" />
                    <SleeveGlass artwork={song.artwork.url} active={isFocused} />
                    <span class="crate-shade" aria-hidden="true"></span>
                  </span>
                {/if}
              </div>
            {/each}
          {:else}
            <div class="crate-record is-focused" style={recordStyle(0)}>
              <span class="crate-floor" aria-hidden="true"></span>
              <span class="crate-shadow" aria-hidden="true"></span>
              <span
                class="crate-sleeve"
                style={`background: ${normalizeHex(heroArtwork.bgColor)}`}
                use:heroCover={{
                  key: heroArtwork.url,
                  artworkUrl: heroArtwork.url,
                  rank: 1,
                  total: ribbonTotal,
                  hex: heroArtwork.bgColor,
                }}
              >
                <img src={heroArtwork.url} alt={heroTitle} width={sleeveSize} height={sleeveSize} decoding="async" draggable="false" />
                <SleeveGlass artwork={heroArtwork.url} />
                <span class="crate-shade" aria-hidden="true"></span>
              </span>
            </div>
          {/if}
        </div>

        {#if outlier && stackOverlayOpacity > 0.01}
          <span
            class="loose"
            style={`transform: translate3d(${(stackRightEdge + 12).toFixed(2)}px, 0, 0); opacity: ${stackOverlayOpacity.toFixed(3)}`}
            aria-hidden="true"
          >
            <span class="loose-spine" style={`--tone: ${normalizeHex(outlier.artwork.bgColor)}`}></span>
            <span class="loose-rank tabular">#{outlier.rank}</span>
          </span>
        {/if}
      </div>

      <figcaption class="caption-frame" bind:this={trackPanel}>
        <div class="caption-main">
          <div class="caption-slot">
            <div
              class="caption-layer caption"
              class:is-resting={crateMode}
              style={`opacity: ${captionStackOpacity.toFixed(3)}; transform: translate3d(0, ${(-morph * 5).toFixed(2)}px, 0); pointer-events: ${crateMode ? 'none' : 'auto'}`}
              aria-hidden={crateMode}
            >
              {#key `${heroTitle}\u0000${heroMetaArtist}`}
                <div class="caption-body" in:swapIn out:swapOut lang={catalogLang(i18n.locale, heroTitle, heroMetaArtist)}>
                  <span class="caption-title">{heroTitle}</span>
                  {#if heroMetaArtist}
                    <span class="caption-artist">{heroMetaArtist}</span>
                  {/if}
                </div>
              {/key}
            </div>

            {#if focusedTrack}
              <div
                class="caption-layer crate-readout"
                class:is-resting={!crateMode}
                style={`opacity: ${captionReadoutOpacity.toFixed(3)}; transform: translate3d(0, ${((1 - morph) * 5).toFixed(2)}px, 0); pointer-events: ${crateMode ? 'auto' : 'none'}`}
                aria-hidden={!crateMode}
              >
                {#key focusedTrack.id}
                  <div class="caption-body" in:swapIn={{ duration: 220, delay: 0 }} out:swapOut={{ duration: 140 }} lang={catalogLang(i18n.locale, focusedTrack.name, focusedTrack.artistName)}>
                    <p class="crate-track">
                      <span class="crate-rank tabular">#{pad(focusedTrack.rank)}</span>
                      <span class="crate-name">{focusedTrack.name}</span>
                    </p>
                    <p class="crate-sub">{focusedTrack.artistName}</p>
                  </div>
                {/key}
              </div>
            {/if}
          </div>
          {#if spines.length > 1}
            <button
              type="button"
              class="show-tracks"
              aria-expanded={crateMode}
              data-action={crateMode ? 'crate-close' : 'crate-open'}
              use:liquidGlass={{ variant: 'pill' }}
              onclick={() => crateMode ? collapseCrate() : openCrate(0)}
            >
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M2 5h8M2 10h7M2 15h4M14 13V4l4-1" stroke="currentColor" stroke-linecap="round" stroke-width="1.65" />
                <ellipse cx="11.8" cy="14" rx="3" ry="2.45" fill="currentColor" />
              </svg>
              {i18n.t(crateMode ? 'slide04.collapseCrate' : 'slide04.viewTracks')}
            </button>
          {/if}
        </div>
        {#if crateMode}
          <div class="tracks" use:liquidGlass={{ variant: 'card' }} transition:reveal>
            <ol class="track-list" bind:this={trackList} use:observeReveal={'album-tracks'} aria-label={heroTitle}>
              {#each spines as song, index (song.id)}
                <li>
                  <button
                    type="button"
                    data-action="crate-track"
                    aria-current={index === activeIndex ? 'true' : undefined}
                    onclick={() => aimCrate(index)}
                    lang={catalogLang(i18n.locale, song.name, song.artistName)}
                  >
                    <span class="rank tabular">#{pad(song.rank)}</span>
                    <span>{song.name}</span>
                  </button>
                </li>
              {/each}
            </ol>
          </div>
        {/if}
      </figcaption>
    </figure>
  {/if}

  <div class="leaders">
    {#if artists.length}
      <div class="leader" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
        <button data-action="artists-toggle" type="button" class="leader-row" aria-expanded={expanded === 'artists'} onclick={() => toggle('artists')}>
          <span class="leader-body">
            <span class="leader-label">{i18n.t('slide04.topArtist')}</span>
            <span class="leader-name-slot" {@attach autoHeight()}>
              <span class="swap-host">
                {#key leadArtistName}
                  <span class="leader-name" in:swapIn out:swapOut lang={catalogLang(i18n.locale, leadArtistName)}>{leadArtistName}</span>
                {/key}
              </span>
            </span>
          </span>
          <span class="chevron" class:is-open={expanded === 'artists'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'artists'}
          <ol class="list" transition:reveal>
            {#each artists.slice(0, 5) as artist (artist.id)}
              {@const isSelected = isArtistFocus && selectedArtist?.id === artist.id}
              <li class:is-selected={isSelected}>
                <button data-action="artist-select" type="button" class="item-btn" aria-current={isSelected ? 'true' : undefined} onclick={() => selectArtist(artist)}>
                  <span class="rank tabular">{pad(artist.rank)}</span>
                  <span class="item-text">
                    <span class="item-name" lang={catalogLang(i18n.locale, artist.name)}>{artist.name}</span>
                  </span>
                </button>
                <a data-action="artist-link" class="external" href={artist.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`${artist.name}, ${appleMusic}`}>
                  {@render arrow()}
                </a>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {/if}
    {#if albums.length}
      <div class="leader" use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}>
        <button data-action="albums-toggle" type="button" class="leader-row" aria-expanded={expanded === 'albums'} onclick={() => toggle('albums')}>
          <span class="leader-body">
            <span class="leader-label">{i18n.t('slide04.topAlbum')}</span>
            <span class="leader-name-slot" {@attach autoHeight()}>
              <span class="swap-host">
                {#key leadAlbumName}
                  <span class="leader-name" in:swapIn out:swapOut lang={catalogLang(i18n.locale, leadAlbumName)}>{leadAlbumName}</span>
                {/key}
              </span>
            </span>
          </span>
          <span class="chevron" class:is-open={expanded === 'albums'} aria-hidden="true"></span>
        </button>
        {#if expanded === 'albums'}
          <ol class="list" transition:reveal>
            {#each albums.slice(0, 5) as album (album.id)}
              {@const isSelected = !isArtistFocus && selectedAlbum?.id === album.id}
              <li class:is-selected={isSelected}>
                <button data-action="album-select" type="button" class="item-btn" aria-current={isSelected ? 'true' : undefined} onclick={() => selectAlbum(album)}>
                  <span class="rank tabular">{pad(album.rank)}</span>
                  <span class="item-text" lang={catalogLang(i18n.locale, album.name, album.artistName)}>
                    <span class="item-name">{album.name}</span>
                    <span class="item-meta">{album.artistName}</span>
                  </span>
                </button>
                <a data-action="album-link" class="external" href={album.appleMusicUrl} target="_blank" rel="noopener noreferrer" aria-label={`${album.name}, ${appleMusic}`}>
                  {@render arrow()}
                </a>
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {/if}
  </div>
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 18px;
    width: 100%;
    min-width: 0;
  }

  .copy {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-width: 0;
  }

  .kicker-slot,
  .leader-name-slot {
    display: block;
    width: 100%;
    min-width: 0;
  }

  .swap-host {
    position: relative;
    display: block;
    width: 100%;
    min-width: 0;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.4;
    letter-spacing: 0.08em;
    overflow-wrap: break-word;
    word-break: normal;
    color: var(--text-muted);
  }

  .stat {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 6px 0 0;
    font-weight: 400;
  }

  .stat-big {
    font-family: var(--font-display);
    font-size: clamp(68px, 21vw, 96px);
    line-height: 0.9;
    letter-spacing: -0.03em;
    color: var(--text-primary);
  }

  .stat-unit {
    font-family: var(--font-display);
    font-size: clamp(24px, 7vw, 30px);
    color: var(--text-secondary);
  }

  .exception-slot {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding-top: 8px;
  }

  .exception {
    margin: 0;
    padding: 4px 11px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    line-height: 18px;
    color: var(--text-secondary);
  }

  .stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    margin: 0;
    width: 100%;
    min-width: 0;
  }

  .stage-viewport {
    position: relative;
    width: calc(100% + 48px);
    height: calc(var(--sleeve) + 56px);
    margin: 0 -24px;
    overflow-x: clip;
    overflow-y: visible;
    perspective: 780px;
    perspective-origin: 50% 42%;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .stage-viewport.is-interactive {
    cursor: pointer;
  }

  .stage-viewport.is-expanded {
    cursor: grab;
  }

  @media (pointer: coarse) {
    .stage-viewport {
      pointer-events: none;
    }
  }

  .stage-viewport.is-dragging {
    cursor: grabbing;
  }

  .spotlight {
    position: absolute;
    left: 50%;
    top: 46%;
    width: calc(var(--sleeve) * 1.45);
    height: calc(var(--sleeve) * 1.1);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--spotlight) 34%, transparent), transparent 74%);
    pointer-events: none;
    transition: background 380ms var(--ease-color);
  }

  .crate-row {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
  }

  .crate-record {
    position: absolute;
    top: 16px;
    left: calc(50% - var(--sleeve) / 2);
    width: var(--sleeve);
    height: var(--sleeve);
    transform-style: preserve-3d;
    will-change: transform, opacity;
  }

  .stage-viewport.is-interactive .crate-record {
    cursor: pointer;
  }

  .stage-viewport.is-expanded .crate-record.is-focused {
    cursor: inherit;
  }

  .crate-floor {
    position: absolute;
    left: 2px;
    right: 2px;
    top: calc(100% - 1px);
    height: calc(var(--floor-reach, 12) * 1px);
    opacity: var(--floor, 0);
    background: linear-gradient(
      180deg,
      rgba(0, 0, 0, 0.5) 0,
      rgba(0, 0, 0, 0.26) 2px,
      rgba(0, 0, 0, 0.1) 45%,
      transparent
    );
    transform: skewX(calc(var(--floor-skew, 0) * 1deg));
    transform-origin: 50% 0;
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent);
    mask-image: linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent);
    pointer-events: none;
  }

  .crate-shadow {
    position: absolute;
    inset: 0;
    border-radius: 3px;
    opacity: var(--cast, 0);
    box-shadow:
      0 0.5px 1px rgba(0, 0, 0, 0.55),
      0 1.5px 3px -1px rgba(0, 0, 0, 0.42),
      calc(var(--cast-x, 0) * 0.4px) calc(var(--cast-y, 0) * 0.4px) calc(var(--cast-blur, 0) * 0.4px) rgba(0, 0, 0, 0.3),
      calc(var(--cast-x, 0) * 1px) calc(var(--cast-y, 0) * 1px) calc(var(--cast-blur, 0) * 1px) -2px rgba(0, 0, 0, 0.36),
      calc(var(--cast-x, 0) * 2px) calc(var(--cast-y, 0) * 2px) calc(var(--cast-blur, 0) * 2px) -6px rgba(0, 0, 0, 0.2);
    pointer-events: none;
  }

  .crate-sleeve {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: var(--sleeve-radius);
  }

  .crate-sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .crate-shade {
    position: absolute;
    inset: 0;
    background: #000;
    opacity: var(--shade, 0);
    pointer-events: none;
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

  .loose {
    position: absolute;
    top: 24px;
    left: 50%;
    z-index: 40;
    width: 8px;
    height: calc(var(--sleeve) * 0.92);
    pointer-events: none;
    will-change: transform, opacity;
  }

  .loose-spine {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 0 2px 2px 0;
    background:
      repeating-linear-gradient(180deg, rgba(255, 255, 255, 0.07) 0 1px, transparent 1px 4px),
      linear-gradient(90deg, rgba(0, 0, 0, 0.35), transparent 30%, rgba(255, 255, 255, 0.22) 78%, rgba(0, 0, 0, 0.3)),
      var(--tone);
    box-shadow:
      1px 0 0 rgba(0, 0, 0, 0.45),
      inset -1px 0 0 rgba(255, 255, 255, 0.28),
      3px 0 6px -2px rgba(0, 0, 0, 0.4);
    transform: rotate(-3deg);
    transform-origin: 0 100%;
  }

  .loose-rank {
    position: absolute;
    top: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    font-size: 10px;
    color: var(--text-muted);
  }

  .caption-frame {
    width: 100%;
    min-width: 0;
  }

  .caption-main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    min-height: 66px;
  }

  .show-tracks {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    gap: 7px;
    padding: 8px 14px;
    color: var(--lg-ink);
    font: 550 13px/1.3 var(--font-ui);
    border: none;
    cursor: pointer;
  }

  .tracks {
    overflow: hidden;
    margin: 12px 0 0;
    padding: 6px;
  }

  .track-list {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: min(36dvh, 288px);
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }

  .track-list button {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    align-items: center;
    min-height: 44px;
    width: 100%;
    padding: 8px 12px;
    text-align: start;
    font: 500 14px/1.4 var(--font-ui);
    color: var(--text-primary);
    background: none;
    border: none;
    border-radius: 14px;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  .track-list button[aria-current] {
    background: color-mix(in srgb, currentColor 11%, transparent);
  }

  .track-list button:focus-visible,
  .show-tracks:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }

  .caption-slot {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    justify-items: center;
    width: 100%;
    min-width: 0;
    min-height: 48px;
  }

  .caption-layer {
    position: relative;
    grid-area: 1 / 1;
    align-self: start;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    text-align: start;
    will-change: opacity, transform;
  }

  .caption-layer.is-resting {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
  }

  .caption-body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    width: 100%;
    min-width: 0;
  }

  .crate-track {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    margin: 0;
  }

  .crate-rank {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 1px 7px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.06em;
    line-height: 16px;
    color: var(--accent);
  }

  .crate-name {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    font-family: var(--font-display);
    font-size: clamp(17px, 4.8vw, 20px);
    line-height: 1.32;
    letter-spacing: -0.005em;
    text-wrap: balance;
    overflow-wrap: break-word;
    word-break: normal;
    color: var(--text-primary);
  }

  .crate-sub {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    margin: 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.45;
    overflow-wrap: break-word;
    word-break: normal;
    text-wrap: pretty;
    color: var(--text-secondary);
  }

  .caption-title {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    font-family: var(--font-display);
    font-size: clamp(17px, 4.8vw, 20px);
    line-height: 1.32;
    letter-spacing: -0.005em;
    text-wrap: balance;
    overflow-wrap: break-word;
    word-break: normal;
    color: var(--text-primary);
  }

  .caption-artist {
    max-width: 100%;
    min-width: 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.45;
    overflow-wrap: break-word;
    word-break: normal;
    text-wrap: pretty;
    color: var(--text-secondary);
  }

  .caption-title:lang(zh),
  .crate-name:lang(zh) {
    text-wrap: pretty;
    line-height: 1.4;
  }

  .leaders {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
    min-width: 0;
  }

  .leader {
    overflow: hidden;
    width: 100%;
    min-width: 0;
    border: 0;
    border-radius: 18px;
  }

  .leader-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 16px;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-width: 0;
    padding: 13px 16px;
    border: 0;
    border-radius: inherit;
    background: none;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .leader-row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .leader-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    min-width: 0;
  }

  .leader-label {
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.06em;
    line-height: 1.25;
    color: var(--text-muted);
  }

  .leader-name {
    display: block;
    width: 100%;
    min-width: 0;
    font-size: 15px;
    font-weight: 500;
    line-height: 1.4;
    overflow-wrap: break-word;
    word-break: normal;
    text-wrap: pretty;
    color: var(--text-primary);
  }

  .chevron {
    justify-self: center;
    width: 7px;
    height: 7px;
    border-right: 1.25px solid var(--text-muted);
    border-bottom: 1.25px solid var(--text-muted);
    transform: translateY(-2px) rotate(45deg);
    transition: transform 200ms var(--ease-editorial);
  }

  .chevron.is-open {
    transform: translateY(2px) rotate(225deg);
  }

  .list {
    list-style: none;
    width: 100%;
    min-width: 0;
    margin: 0;
    padding: 0 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .list li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 28px;
    align-items: start;
    gap: 4px;
    width: 100%;
    min-width: 0;
    border-radius: 10px;
    transition: background-color 140ms ease;
  }

  .list li.is-selected {
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  @media (hover: hover) {
    .list li:not(.is-selected):hover {
      background: color-mix(in srgb, var(--text-primary) 5%, transparent);
    }
  }

  .item-btn {
    display: grid;
    grid-template-columns: 24px minmax(0, 1fr);
    align-items: start;
    gap: 8px;
    width: 100%;
    min-width: 0;
    padding: 8px 6px 8px 8px;
    border: 0;
    background: none;
    text-align: left;
    font-family: var(--font-ui);
    color: var(--text-secondary);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .item-btn:hover,
  .item-btn:focus-visible,
  .list li.is-selected .item-btn {
    color: var(--text-primary);
    outline: none;
  }

  .rank {
    padding-top: 2px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--text-muted);
  }

  .list li.is-selected .rank {
    color: var(--accent);
  }

  .item-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 100%;
    min-width: 0;
  }

  .item-name {
    font-size: 13.5px;
    line-height: 1.4;
    overflow-wrap: break-word;
    word-break: normal;
    text-wrap: pretty;
  }

  .item-meta {
    font-size: 12px;
    line-height: 1.4;
    overflow-wrap: break-word;
    word-break: normal;
    text-wrap: pretty;
    color: var(--text-muted);
  }

  .external {
    display: inline-grid;
    place-items: center;
    align-self: start;
    margin-top: 3px;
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

  @media (prefers-reduced-motion: reduce) {
    .chevron,
    .spotlight {
      transition: none;
    }
  }

  @media (width < 720px) and (height < 700px) {
    .slide {
      gap: 12px;
    }

    .stage {
      gap: 8px;
    }

    .stage-viewport {
      height: calc(var(--sleeve) + 24px);
    }
  }

  @media (min-width: 720px) {
    .stage {
      grid-area: 1 / 1 / 3 / 2;
      align-self: center;
    }

    .copy {
      align-self: end;
    }
  }
</style>
