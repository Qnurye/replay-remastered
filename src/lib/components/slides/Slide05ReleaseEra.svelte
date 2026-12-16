<script lang="ts" module>
  import type { PortraitCue, RankedSong, ReplayReport, SlideId } from '../../types';

  export interface ResolvedSides {
    a: RankedSong;
    b: RankedSong | null;
    birthYear: number | null;
    listeningAge: number | null;
  }

  export function trackAt(report: ReplayReport, rank: number | null | undefined): RankedSong | null {
    if (rank === null || rank === undefined) return null;
    return report.portrait.tracks.find((song) => song.rank === rank) ?? null;
  }

  export function cueFor(report: ReplayReport, id: SlideId): PortraitCue | null {
    const cue = report.portrait.cues[id];
    return cue && cue.line.trim() ? cue : null;
  }

  export function clock(seconds: number): string {
    const whole = Math.max(0, Math.round(seconds));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const rest = String(whole % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
  }

  export function resolveSides(report: ReplayReport): ResolvedSides {
    const { portrait } = report;
    const tracks = portrait.tracks.length ? portrait.tracks : report.topSongs;
    const a = trackAt(report, portrait.sides.a) ?? tracks[0] ?? report.topSong;
    const dated = tracks.filter((song) => song.releaseYear > 0 && song.releaseYear <= report.year);
    const meanYear = dated.length ? dated.reduce((sum, song) => sum + song.releaseYear, 0) / dated.length : null;
    const birthYear = portrait.age.birthYear ?? (meanYear === null ? null : Math.floor(meanYear + 0.5));
    const listeningAge =
      portrait.age.listeningAge ??
      (birthYear === null ? null : Math.min(88, Math.max(16, report.year - birthYear + 18)));
    const portraitComputed = portrait.age.birthYear !== null;
    const nearest = () => {
      if (birthYear === null) return null;
      const candidates = dated.filter((song) => song.id !== a.id && !(song.isrc && song.isrc === a.isrc));
      return (
        [...candidates].sort(
          (x, y) => Math.abs(x.releaseYear - birthYear) - Math.abs(y.releaseYear - birthYear) || x.rank - y.rank,
        )[0] ?? null
      );
    };
    const b = trackAt(report, portrait.sides.b) ?? (portraitComputed ? null : nearest());
    return { a, b, birthYear, listeningAge };
  }
</script>


<script lang="ts">
  import { tick } from 'svelte';
  import type { PreviewPlayerSnapshot, ReleaseYearBucket } from '../../types';
  import type { PreviewPlayerController } from '../../audio/preview-player';
  import { normalizeHex } from '../../color';
  import { observeReducedMotion } from '../../motion/transition';
  import { dropFromRibbon, triggerRibbonDrop } from '../../motion/ribbon-drop';

  type Face = 'a' | 'b';
  type Side = -1 | 1;

  interface Props {
    report: ReplayReport;
    player?: PreviewPlayerController;
    onOpenFacts?: () => void;
  }

  interface Press {
    pointerId: number;
    face: Face;
    startX: number;
    startY: number;
    bounds: DOMRect;
    samples: Array<{ t: number; x: number }>;
    pulled: boolean;
  }

  interface Pose {
    x?: string;
    y?: number;
    rz?: number;
    rx?: number;
    ry?: number;
    scale?: number;
  }

  let { report, player, onOpenFacts }: Props = $props();

  const START_AGE = 18;
  const ROLL_MS = 1100;
  const PAUSE_MS = 260;
  const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
  const PEEK_PX = 36;
  const BACK_SCALE = 0.94;
  const SWAP_DISTANCE = 52;
  const TAP_SLOP = 8;
  const PULL_DISTANCE = 20;
  const FLICK_DISTANCE = 18;
  const FLICK_VELOCITY = 0.5;
  const VELOCITY_WINDOW_MS = 90;
  const DRAG_TILT = 18;
  const HOVER_TILT = 9;
  const ARC_MS = 580;
  const ARC_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const LEGACY_LINE = /谱子另算|按发行年算/;
  const VAGUE_SENTENCE = /B 面|藏在/;
  const LEGACY_PROOF = /B 面|藏在|谱子|按发行年算|^\s*\d+\s*岁\s*$/;

  let reducedMotion = $state(false);
  let shownAge = $state(START_AGE);
  let settled = $state(false);
  let introDone = $state(false);
  let activeFace = $state<Face>('a');
  let backSide = $state<Side>(1);
  let arcing = $state<Face | null>(null);
  let lifted = $state(false);
  let hovering = $state(false);
  let dragX = $state(0);
  let tiltX = $state(0);
  let tiltY = $state(0);
  let glossX = $state(50);
  let glossY = $state(30);
  let peekYear = $state<number | null>(null);
  let rail = $state<HTMLElement>();
  let stage = $state<HTMLElement>();
  let sleeve = $state<HTMLElement>();
  let faceA = $state<HTMLElement>();
  let faceB = $state<HTMLElement>();
  let bodyB = $state<HTMLElement>();
  let snapshot = $state<PreviewPlayerSnapshot>({
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
    amplitude: 0,
  });

  let press: Press | null = null;

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));
  $effect(() => player?.subscribe((next) => (snapshot = next)));

  const sides = $derived(resolveSides(report));
  const sideA = $derived(sides.a);
  const sideB = $derived(sides.b);
  const age = $derived(sides.listeningAge);
  const cue = $derived(cueFor(report, 'release-era'));
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const front = $derived(activeFace === 'b' && sideB ? sideB : sideA);
  const frontFace = $derived<Face>(activeFace === 'b' && sideB ? 'b' : 'a');

  function effectiveYear(song: RankedSong) {
    return report.portrait.age.effectiveYears[song.rank]?.year ?? song.releaseYear;
  }

  const cueLine = $derived.by(() => {
    if (!cue || LEGACY_LINE.test(cue.line)) return null;
    const kept = cue.line
      .split(/(?<=。)/)
      .filter((sentence) => sentence.trim() && !VAGUE_SENTENCE.test(sentence))
      .join('');
    return kept.trim() || null;
  });

  const line = $derived.by(() => {
    if (cueLine) return cueLine;
    if (sides.birthYear === null) return '这份榜单没写发行年份，算不出音乐年龄。';
    return report.portrait.age.basis === 'composition'
      ? `你常听的曲子，平均写成于 ${sides.birthYear} 年。`
      : `你常听的歌，平均发行于 ${sides.birthYear} 年。`;
  });
  const proof = $derived(cue?.proof && !LEGACY_PROOF.test(cue.proof) ? cue.proof : null);
  const caption = $derived(
    frontFace === 'b' && sideB
      ? `最贴近音乐年龄 · 年度单曲第 ${sideB.rank} 名 · 《${sideB.name}》 · ${sideB.artistName}（${effectiveYear(sideB)}）`
      : `年度单曲第 ${sideA.rank} 名 · 《${sideA.name}》 · ${sideA.artistName}（${effectiveYear(sideA)}）`,
  );

  const buckets = $derived(report.releaseEra.buckets);
  const homeYear = $derived(front.releaseYear);
  const activeYear = $derived(peekYear ?? homeYear);
  const activeBucket = $derived<ReleaseYearBucket | undefined>(buckets.find((bucket) => bucket.year === activeYear));
  const railTotal = $derived(buckets.reduce((sum, bucket) => sum + bucket.count, 0) || 1);

  const activePreview = $derived(
    snapshot.activeSongId === sideA.id ? sideA : sideB && snapshot.activeSongId === sideB.id ? sideB : null,
  );
  const previewProgress = $derived(
    activePreview && snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0,
  );
  const frontPlaying = $derived(activePreview?.id === front.id && snapshot.isPlaying);

  const columnCount = $derived(age === null ? 1 : age >= 100 ? 3 : age >= 10 ? 2 : 1);
  const digitColumns = $derived.by(() => {
    const value = Math.max(0, shownAge);
    return Array.from({ length: columnCount }, (_, index) => {
      const place = 10 ** (columnCount - 1 - index);
      if (place === 1) return { position: value % 10, lead: false };
      const carry = Math.max(0, (value % place) - (place - 1));
      return { position: (Math.floor(value / place) % 10) + carry, lead: index === 0 && value < place };
    });
  });

  function pose({ x = '0px', y = 0, rz = 0, rx = 0, ry = 0, scale = 1 }: Pose) {
    return `translate3d(${x}, ${y.toFixed(2)}px, 0) rotate(${rz.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${scale})`;
  }

  function backPose(side: Side) {
    return pose({ x: `calc(${side} * (${PEEK_PX}px + ${((1 - BACK_SCALE) * 50).toFixed(1)}%))`, scale: BACK_SCALE });
  }

  const frontPose = $derived(pose({ x: `${dragX.toFixed(1)}px`, y: lifted ? -4 : 0, rx: tiltX, ry: tiltY }));
  const frontShadow = $derived.by(() => {
    const lift = lifted ? 1 : hovering ? 0.6 : 0;
    const x = -tiltY * 1.4 - dragX * 0.06;
    const y = 22 + tiltX * 1.2 + lift * 8;
    return `${x.toFixed(1)}px ${y.toFixed(1)}px ${(44 + lift * 18).toFixed(0)}px -18px rgba(0, 0, 0, ${(0.62 + lift * 0.1).toFixed(2)})`;
  });

  function faceStyle(face: Face) {
    if (face === frontFace) {
      return `transform: ${frontPose}; box-shadow: ${frontShadow}; --gx: ${glossX.toFixed(1)}%; --gy: ${glossY.toFixed(1)}%; --gloss: ${lifted ? 1 : hovering ? 0.8 : 0.32}`;
    }
    return `transform: ${backPose(backSide)}; --gloss: 0`;
  }

  function nodeFor(face: Face) {
    return face === 'a' ? faceA : faceB;
  }

  function other(face: Face): Face {
    return face === 'a' ? 'b' : 'a';
  }

  function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
  }

  function rest() {
    dragX = 0;
    tiltX = 0;
    tiltY = 0;
    glossX = 50;
    glossY = 30;
    lifted = false;
    hovering = false;
  }

  function runArc(face: Face, frames: Keyframe[]) {
    const node = nodeFor(face);
    if (!node || typeof node.animate !== 'function') {
      arcing = null;
      return;
    }
    const animation = node.animate(frames, { duration: ARC_MS, easing: ARC_EASING });
    const clear = () => {
      if (arcing === face) arcing = null;
    };
    animation.onfinish = clear;
    animation.oncancel = clear;
  }

  async function bringForward(face: Face, intro = false) {
    if (!sideB || face === frontFace) return;
    introDone = true;
    const fromSide = backSide;
    const from = backPose(fromSide);
    backSide = (-fromSide) as Side;
    activeFace = face;
    rest();
    if (reducedMotion) return;
    arcing = face;
    await tick();
    if (intro && bodyB && sideB) {
      triggerRibbonDrop(bodyB, { rank: sideB.rank, total: ribbonTotal, hex: sideB.artwork.bgColor });
      if (bodyB.getAnimations().length) {
        arcing = null;
        return;
      }
    }
    const out = pose({ x: `${fromSide * 64}%`, y: -8, rz: fromSide * 3 });
    runArc(face, [
      { transform: from, zIndex: 1, filter: 'brightness(0.72)' },
      { transform: out, zIndex: 1, filter: 'brightness(0.92)', offset: 0.46 },
      { transform: out, zIndex: 5, filter: 'brightness(0.96)', offset: 0.5 },
      { transform: pose({}), zIndex: 5, filter: 'brightness(1)' },
    ]);
  }

  async function throwFront(direction: Side) {
    if (!sideB) return;
    introDone = true;
    const outgoing = frontFace;
    const from = frontPose;
    backSide = direction;
    activeFace = other(outgoing);
    rest();
    if (reducedMotion) return;
    arcing = outgoing;
    await tick();
    const out = pose({ x: `${direction * 72}%`, y: -10, rz: direction * 4, ry: direction * 10 });
    runArc(outgoing, [
      { transform: from, zIndex: 5, filter: 'brightness(1)' },
      { transform: out, zIndex: 5, filter: 'brightness(0.94)', offset: 0.44 },
      { transform: out, zIndex: 0, filter: 'brightness(0.86)', offset: 0.5 },
      { transform: backPose(direction), zIndex: 1, filter: 'brightness(0.72)' },
    ]);
  }

  function show(face: Face) {
    introDone = true;
    void bringForward(face);
  }

  function listen(song: RankedSong | null) {
    if (!song || !player) return;
    void player.toggle(song);
  }

  function activateFront() {
    if (player) listen(front);
    else if (sideB) void bringForward(other(frontFace));
  }

  function faceKey(face: Face, event: MouseEvent) {
    if (event.detail !== 0) return;
    if (face === frontFace) activateFront();
    else show(face);
  }

  function aim(event: PointerEvent, bounds: DOMRect, strength: number, dx = 0) {
    const x = clamp((event.clientX - bounds.left - dx) / bounds.width, 0, 1);
    const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
    tiltX = (0.5 - y) * 2 * strength;
    tiltY = clamp(dx / 7 + (x - 0.5) * 2 * strength, -DRAG_TILT, DRAG_TILT);
    glossX = x * 100;
    glossY = y * 100;
  }

  function stageDown(event: PointerEvent) {
    event.stopPropagation();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!sleeve || !stage) return;
    const hit = (event.target as Element | null)?.closest<HTMLElement>('[data-face]');
    const face = hit?.dataset.face === 'b' ? 'b' : hit?.dataset.face === 'a' ? 'a' : null;
    if (!face || (face === 'b' && !sideB)) return;
    if (face === 'b' && !introDone) return;
    stage.setPointerCapture(event.pointerId);
    press = {
      pointerId: event.pointerId,
      face,
      startX: event.clientX,
      startY: event.clientY,
      bounds: sleeve.getBoundingClientRect(),
      samples: [{ t: event.timeStamp, x: event.clientX }],
      pulled: false,
    };
    if (face === frontFace && arcing !== face) {
      lifted = true;
      aim(event, press.bounds, HOVER_TILT * 0.6);
    }
  }

  function stageMove(event: PointerEvent) {
    if (press && press.pointerId === event.pointerId) {
      const dx = event.clientX - press.startX;
      const dy = event.clientY - press.startY;
      press.samples.push({ t: event.timeStamp, x: event.clientX });
      if (press.samples.length > 12) press.samples.shift();
      if (press.pulled) return;
      if (press.face !== frontFace) {
        if (Math.hypot(dx, dy) >= PULL_DISTANCE) {
          press.pulled = true;
          void bringForward(press.face);
        }
        return;
      }
      if (arcing === press.face) return;
      dragX = dx;
      aim(event, press.bounds, HOVER_TILT * 0.6, dx);
      return;
    }
    if (event.pointerType !== 'mouse' || !sleeve || arcing) return;
    const bounds = sleeve.getBoundingClientRect();
    const inside =
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom;
    if (!inside) {
      if (hovering) rest();
      return;
    }
    hovering = true;
    aim(event, bounds, HOVER_TILT);
  }

  function releaseVelocity(samples: Press['samples']) {
    const last = samples[samples.length - 1];
    const first = samples.find((sample) => last.t - sample.t <= VELOCITY_WINDOW_MS) ?? last;
    const elapsed = last.t - first.t;
    return elapsed > 0 ? (last.x - first.x) / elapsed : 0;
  }

  function stageUp(event: PointerEvent) {
    event.stopPropagation();
    if (!press || press.pointerId !== event.pointerId) return;
    const finished = press;
    press = null;
    if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    if (finished.pulled) return;
    const dx = event.clientX - finished.startX;
    const dy = event.clientY - finished.startY;
    if (finished.face !== frontFace) {
      void bringForward(finished.face);
      return;
    }
    if (Math.hypot(dx, dy) < TAP_SLOP) {
      rest();
      activateFront();
      return;
    }
    finished.samples.push({ t: event.timeStamp, x: event.clientX });
    const velocity = releaseVelocity(finished.samples);
    const flicked =
      Math.abs(dx) >= FLICK_DISTANCE && Math.abs(velocity) > FLICK_VELOCITY && Math.sign(velocity) === Math.sign(dx);
    if (sideB && (Math.abs(dx) >= SWAP_DISTANCE || flicked)) {
      void throwFront(dx < 0 ? -1 : 1);
      return;
    }
    rest();
  }

  function stageCancel(event: PointerEvent) {
    if (press?.pointerId === event.pointerId) press = null;
    rest();
  }

  function stageLeave(event: PointerEvent) {
    if (!press && event.pointerType === 'mouse') rest();
  }

  $effect(() => {
    const target = age;
    if (target === null) {
      settled = true;
      return;
    }
    if (reducedMotion) {
      shownAge = target;
      settled = true;
      return;
    }
    const from = Math.min(START_AGE, target);
    const started = performance.now();
    settled = false;
    let frame = requestAnimationFrame(function roll(now) {
      const t = Math.min(1, (now - started) / ROLL_MS);
      shownAge = from + (target - from) * (1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(roll);
      else {
        shownAge = target;
        settled = true;
      }
    });
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (!settled || introDone || !sideB) return;
    const timer = setTimeout(() => void bringForward('b', true), reducedMotion ? 0 : PAUSE_MS);
    return () => clearTimeout(timer);
  });

  function yearAt(event: PointerEvent) {
    if (!rail || !buckets.length) return;
    const bounds = rail.getBoundingClientRect();
    const target = ((event.clientX - bounds.left) / bounds.width) * railTotal;
    let cursor = 0;
    for (const bucket of buckets) {
      cursor += bucket.count;
      if (target <= cursor) {
        peekYear = bucket.year;
        return;
      }
    }
    peekYear = buckets[buckets.length - 1].year;
  }

  function railDown(event: PointerEvent) {
    event.stopPropagation();
    rail?.setPointerCapture(event.pointerId);
    yearAt(event);
  }

  function railMove(event: PointerEvent) {
    if (rail?.hasPointerCapture(event.pointerId)) yearAt(event);
  }

  function railKey(event: KeyboardEvent) {
    const index = buckets.findIndex((bucket) => bucket.year === activeYear);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const next = buckets[Math.min(buckets.length - 1, Math.max(0, index + step))];
    if (next) peekYear = next.year;
  }

  const stop = (event: Event) => event.stopPropagation();
</script>

<article class="slide">
  <button
    type="button"
    class="age"
    aria-label={age === null ? '音乐年龄未知，查看怎么算的' : `你的音乐年龄 ${age} 岁，查看怎么算的`}
    onclick={() => onOpenFacts?.()}
  >
    <span class="kicker">你的音乐年龄</span>
    <span class="reading">
      <span class="numeral tabular" aria-hidden="true">
        {#if age === null}
          <span class="digit-static">--</span>
        {:else}
          {#each digitColumns as column, index (index)}
            <span class="digit-window" class:is-lead={column.lead}>
              <span class="digit-reel" style={`transform: translateY(${-column.position}em)`}>
                {#each DIGITS as digit, slot (slot)}
                  <span class="digit">{digit}</span>
                {/each}
              </span>
            </span>
          {/each}
        {/if}
      </span>
      <span class="unit">岁</span>
    </span>
  </button>

  <div
    bind:this={stage}
    class="sleeve-stage"
    class:is-lifted={lifted}
    data-interactive
    role="group"
    aria-label="两张唱片封套，可拖动或点按切换"
    onpointerdown={stageDown}
    onpointermove={stageMove}
    onpointerup={stageUp}
    onpointercancel={stageCancel}
    onpointerleave={stageLeave}
  >
    <div bind:this={sleeve} class="sleeve">
      <button
        bind:this={faceA}
        type="button"
        class="face"
        class:is-front={frontFace === 'a'}
        class:is-back={frontFace !== 'a'}
        class:is-arcing={arcing === 'a'}
        class:is-playing={activePreview?.id === sideA.id && snapshot.isPlaying}
        data-face="a"
        aria-label={frontFace === 'a'
          ? `年度单曲第 ${sideA.rank} 名《${sideA.name}》，${player ? '点按试听' : sideA.artistName}`
          : `换到年度单曲第 ${sideA.rank} 名《${sideA.name}》`}
        aria-current={frontFace === 'a'}
        style={faceStyle('a')}
        onclick={(event) => faceKey('a', event)}
      >
        <span
          class="body"
          use:dropFromRibbon={{ rank: sideA.rank, total: ribbonTotal, hex: sideA.artwork.bgColor }}
        >
          <img src={sideA.artwork.url} alt="" width="260" height="260" decoding="async" draggable="false" />
          <span class="gloss" aria-hidden="true"></span>
          <span class="badge tabular">年度单曲 #{sideA.rank}</span>
          {#if activePreview?.id === sideA.id}
            <span class="hairline" style={`transform: scaleX(${previewProgress})`} aria-hidden="true"></span>
          {/if}
        </span>
      </button>
      {#if sideB}
        <button
          bind:this={faceB}
          type="button"
          class="face"
          class:is-front={frontFace === 'b'}
          class:is-back={frontFace !== 'b'}
          class:is-waiting={!introDone}
          class:is-arcing={arcing === 'b'}
          class:is-playing={activePreview?.id === sideB.id && snapshot.isPlaying}
          data-face="b"
          aria-label={frontFace === 'b'
            ? `音乐年龄代表曲，单曲第 ${sideB.rank} 名《${sideB.name}》，${player ? '点按试听' : sideB.artistName}`
            : `换到音乐年龄代表曲，单曲第 ${sideB.rank} 名《${sideB.name}》`}
          aria-current={frontFace === 'b'}
          style={faceStyle('b')}
          onclick={(event) => faceKey('b', event)}
        >
          <span bind:this={bodyB} class="body">
            <img src={sideB.artwork.url} alt="" width="260" height="260" decoding="async" draggable="false" />
            <span class="gloss" aria-hidden="true"></span>
            <span class="badge tabular">
              单曲 #{sideB.rank}
              <span class="badge-sub">音乐年龄代表</span>
            </span>
            {#if activePreview?.id === sideB.id}
              <span class="hairline" style={`transform: scaleX(${previewProgress})`} aria-hidden="true"></span>
            {/if}
          </span>
        </button>
      {/if}
    </div>
  </div>

  <div class="controls" role="group" aria-label="封面切换与试听" data-interactive onpointerdown={stop}>
    {#if sideB}
      <div class="switch" role="group" aria-label="切换前面的封面">
        <button type="button" class="pill" aria-pressed={frontFace === 'a'} onclick={() => show('a')}>
          看第 {sideA.rank} 名
        </button>
        <button type="button" class="pill" aria-pressed={frontFace === 'b'} onclick={() => show('b')}>
          看代表曲 #{sideB.rank}
        </button>
      </div>
    {/if}
    {#if player}
      <button type="button" class="pill pill-listen" aria-pressed={frontPlaying} onclick={() => listen(front)}>
        {frontPlaying ? '暂停试听' : '试听当前这首'}
      </button>
      {#if activePreview && snapshot.mode === 'synth'}
        <span class="synth-tag">合成示范</span>
      {/if}
    {/if}
  </div>

  <section class="copy" aria-live="polite">
    <p class="caption tabular">{caption}</p>
    <p class="line">{line}</p>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>

  {#if buckets.length > 1}
    <section class="years">
      <div
        bind:this={rail}
        class="rail"
        role="slider"
        tabindex="0"
        aria-label="发行年份"
        aria-valuemin={buckets[0].year}
        aria-valuemax={buckets[buckets.length - 1].year}
        aria-valuenow={activeYear}
        aria-valuetext={activeBucket ? `${activeBucket.year} 年，${activeBucket.count} 首` : String(activeYear)}
        data-interactive
        onpointerdown={railDown}
        onpointermove={railMove}
        onkeydown={railKey}
      >
        {#each buckets as bucket (bucket.year)}
          <span
            class="year-cell"
            class:is-active={bucket.year === activeYear}
            class:is-home={bucket.year === homeYear}
            style={`flex-grow: ${bucket.count}; background: ${normalizeHex(bucket.topSong.artwork.bgColor)}`}
          ></span>
        {/each}
      </div>
      <div class="year-readout">
        {#if activeBucket}
          <p class="tabular">
            <span class="year-number">{activeBucket.year} 年</span>
            <span>{activeBucket.count} 首 · {activeBucket.topSong.name}</span>
          </p>
        {/if}
        {#if peekYear !== null && peekYear !== homeYear}
          <button
            type="button"
            class="text-button"
            data-interactive
            onpointerdown={stop}
            onclick={() => (peekYear = null)}
          >
            回到当前这首
          </button>
        {/if}
      </div>
    </section>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding-top: 4px;
  }

  .age {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    color: var(--text-primary);
  }

  .age:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 6px;
  }

  .kicker {
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.16em;
    color: var(--text-secondary);
  }

  .reading {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }

  .numeral {
    display: inline-flex;
    font-family: var(--font-display);
    font-size: 108px;
    line-height: 1;
    letter-spacing: -0.04em;
  }

  .digit-window {
    display: inline-block;
    height: 1em;
    overflow: hidden;
    transition: opacity 240ms ease;
  }

  .digit-window.is-lead {
    opacity: 0;
  }

  .digit-reel {
    display: flex;
    flex-direction: column;
    will-change: transform;
  }

  .digit,
  .digit-static {
    display: block;
    height: 1em;
    line-height: 1;
    text-align: center;
  }

  .unit {
    font-family: var(--font-display);
    font-size: 30px;
    color: var(--text-secondary);
  }

  .sleeve-stage {
    display: flex;
    justify-content: center;
    width: 100%;
    padding: 6px 0 14px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .sleeve {
    position: relative;
    width: min(260px, 66vw);
    aspect-ratio: 1;
    perspective: 900px;
  }

  .face {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: var(--bg-elevated);
    cursor: pointer;
    transform-origin: 50% 60%;
    will-change: transform;
    transition:
      transform 520ms var(--ease-tactile),
      filter 420ms var(--ease-editorial),
      box-shadow 260ms ease,
      opacity 200ms ease;
  }

  .face.is-front {
    z-index: 3;
    cursor: grab;
  }

  .face.is-back {
    z-index: 1;
    filter: brightness(0.72) saturate(0.9);
    box-shadow: 0 18px 36px -22px rgba(0, 0, 0, 0.7);
  }

  .face.is-back:hover {
    filter: brightness(0.86) saturate(0.95);
  }

  .face.is-waiting {
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .sleeve-stage.is-lifted .face.is-front {
    cursor: grabbing;
    transition:
      filter 420ms var(--ease-editorial),
      opacity 200ms ease;
  }

  .face.is-arcing,
  .sleeve-stage.is-lifted .face.is-arcing {
    transition: none;
  }

  .body {
    position: absolute;
    inset: 0;
    display: block;
    overflow: hidden;
  }

  .body img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    -webkit-user-drag: none;
  }

  .gloss {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: var(--gloss, 0.3);
    background:
      radial-gradient(circle at var(--gx, 50%) var(--gy, 30%), rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0) 52%),
      linear-gradient(
        calc(100deg + (var(--gx, 50%) - 50%) * 0.4),
        rgba(255, 255, 255, 0) 30%,
        rgba(255, 255, 255, 0.12) 48%,
        rgba(255, 255, 255, 0) 62%
      );
    mix-blend-mode: screen;
    transition: opacity 260ms ease;
  }

  .face:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 3px;
  }

  .face.is-playing {
    outline: 1px solid var(--accent);
    outline-offset: 2px;
  }

  .badge {
    position: absolute;
    left: 10px;
    top: 10px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    padding: 4px 8px;
    border-radius: 3px;
    background: rgba(17, 16, 15, 0.66);
    font-family: var(--font-ui);
    font-size: 12px;
    line-height: 1.3;
    letter-spacing: 0.04em;
    color: #fff;
    text-align: left;
  }

  .badge-sub {
    font-size: 10px;
    letter-spacing: 0.08em;
    color: rgba(255, 255, 255, 0.78);
  }

  .hairline {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: var(--accent);
    transform-origin: left center;
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 30px;
    font-family: var(--font-ui);
  }

  .switch {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: 999px;
    overflow: hidden;
  }

  .pill {
    padding: 6px 14px;
    border: 0;
    background: none;
    font-size: 12px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
    cursor: pointer;
    transition:
      background 200ms ease,
      color 200ms ease;
  }

  .pill-listen {
    border: 1px solid var(--border);
    border-radius: 999px;
  }

  .pill[aria-pressed='true'] {
    background: var(--text-primary);
    color: var(--bg);
  }

  .pill:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -3px;
  }

  .synth-tag {
    font-size: 10px;
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }

  .copy {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    text-align: center;
  }

  .caption {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    letter-spacing: 0.02em;
    color: var(--accent);
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-size: 24px;
    line-height: 1.3;
    color: var(--text-primary);
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .text-button {
    flex: none;
    padding: 4px 0;
    border: 0;
    border-bottom: 1px solid var(--text-muted);
    background: none;
    font-size: 13px;
    letter-spacing: 0.08em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .text-button:hover,
  .text-button:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
  }

  .years {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .rail {
    display: flex;
    align-items: flex-end;
    height: 22px;
    cursor: ew-resize;
    touch-action: pan-y;
  }

  .rail:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .year-cell {
    flex-basis: 0;
    min-width: 1px;
    height: 10px;
    transition: height 180ms var(--ease-tactile);
  }

  .year-cell.is-home {
    height: 14px;
  }

  .year-cell.is-active {
    height: 22px;
  }

  .year-readout {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    min-height: 26px;
  }

  .year-readout p {
    display: flex;
    gap: 10px;
    min-width: 0;
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .year-number {
    color: var(--text-primary);
  }

  @media (prefers-reduced-motion: reduce) {
    .face,
    .gloss,
    .pill,
    .year-cell,
    .digit-window,
    .digit-reel {
      transition: none;
    }
  }
</style>
