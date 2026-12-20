<script lang="ts">
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, hexToRgb, hslToHex, normalizeHex, relativeLuminance, rgbToHsl } from '../../color';
  import { reveal } from '../../motion/auto-height';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { liquidGlass } from '../../ui/liquid-glass';
  import { i18n } from '../../i18n/store.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { countLabel } from './Slide07Composers.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const CARD_LIMIT = 6;
  const OTHER_KEY = '__other__';
  const VIEW_WIDTH = 320;
  const VIEW_HEIGHT = 180;
  const FRAME_PAD = 14;
  const CLUSTER_GAP = 1.2;
  const SPIRAL_PITCH = 0.35;
  const STRETCHES = [1, 1.25, 1.5, 1.8, 2.2];
  const SETTLE_ROUNDS = [0, 60];
  const MAX_SCALE = 13;
  const HIT_PAD = 5;
  const HIT_MIN = 17;
  const LABEL_LIMIT = 3;
  const LABEL_OFFSET = 3;
  const LABEL_CLEARANCE = 18;
  const LABEL_INSET = 44;
  const CONTRAST_FLOOR = 0.18;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

  interface Genre {
    key: string;
    name: string;
    count: number;
    songs: RankedSong[];
    color: string;
  }

  interface Tone {
    fill: string;
    ringed: boolean;
  }

  interface Dot {
    x: number;
    y: number;
    r: number;
    delay: number;
  }

  interface Placement {
    x: number;
    y: number;
    radius: number;
  }

  interface Cluster {
    genre: Genre;
    x: number;
    y: number;
    radius: number;
    hit: number;
    dots: Dot[];
  }

  let selectedKey = $state<string | null>(null);

  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);

  const allGenres = $derived.by<Genre[]>(() => {
    const cells = report.genreMap.genres;
    const colorOf = (name: string, songs: RankedSong[]) =>
      cells.find((cell) => cell.name === name)?.dominantColor ?? songs[0]?.artwork.bgColor ?? 'var(--text-muted)';
    const groups = report.portrait.territories.groups;
    if (groups.length) {
      return groups
        .map((group) => {
          const songs = group.ranks.map((rank) => trackAt(report, rank)).filter((song): song is RankedSong => !!song);
          return { key: group.name, name: group.name, count: group.ranks.length, songs, color: colorOf(group.name, songs) };
        })
        .sort((a, b) => b.count - a.count || (a.songs[0]?.rank ?? Infinity) - (b.songs[0]?.rank ?? Infinity));
    }
    return [...cells]
      .sort((a, b) => b.count - a.count)
      .map((cell) => ({
        key: cell.name,
        name: cell.name,
        count: cell.count,
        songs: [...cell.songs].sort((a, b) => a.rank - b.rank),
        color: cell.dominantColor,
      }));
  });

  const genres = $derived.by<Genre[]>(() => {
    if (allGenres.length <= CARD_LIMIT + 1) return allGenres;
    const head = allGenres.slice(0, CARD_LIMIT);
    const rest = allGenres.slice(CARD_LIMIT);
    const songs = rest.flatMap((genre) => genre.songs).sort((a, b) => a.rank - b.rank);
    const count = rest.reduce((sum, genre) => sum + genre.count, 0);
    return [...head, { key: OTHER_KEY, name: i18n.t('slide08.other'), count, songs, color: 'var(--text-muted)' }];
  });

  const counted = $derived(allGenres.reduce((sum, genre) => sum + genre.count, 0));
  const total = $derived(Math.max(tracks.length, counted, 1));
  const percent = (count: number) => Math.round((count / total) * 100);
  const selected = $derived(genres.find((genre) => genre.key === selectedKey) ?? null);
  const lead = $derived<Genre | undefined>(allGenres[0]);
  const focusSong = $derived((selected ?? lead)?.songs[0]);
  const palette = $derived(focusSong ? buildSlidePalette(focusSong.artwork) : null);

  const tones = $derived(new Map(genres.map((genre) => [genre.key, toneFor(genre.color, palette)])));
  const toneOf = (genre: Genre): Tone => tones.get(genre.key) ?? { fill: genre.color, ringed: false };

  const clusters = $derived(constellation(genres, total));
  const hitOrder = $derived([...clusters].sort((a, b) => b.hit - a.hit));
  const labelled = $derived(
    selected ? clusters.filter((cluster) => cluster.genre.key === selected.key) : clusters.slice(0, LABEL_LIMIT),
  );

  const island = $derived.by(() => {
    const found = report.portrait.territories.island;
    if (found) return found;
    const lone = allGenres.find((genre) => genre.count === 1 && genre.songs.length === 1);
    return lone ? { name: lone.name, rank: lone.songs[0].rank } : null;
  });
  const islandTrack = $derived(island ? (trackAt(report, island.rank) ?? tracks.find((song) => song.rank === island.rank) ?? null) : null);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const songTitle = (name: string) => i18n.quote(name);
  const across = (value: number) => `${((value / VIEW_WIDTH) * 100).toFixed(3)}%`;
  const down = (value: number) => `${((value / VIEW_HEIGHT) * 100).toFixed(3)}%`;
  const labelAnchor = (cluster: Cluster) => {
    const above = cluster.y + cluster.radius + LABEL_CLEARANCE > VIEW_HEIGHT;
    const x = Math.min(VIEW_WIDTH - LABEL_INSET, Math.max(LABEL_INSET, cluster.x));
    const y = above ? cluster.y - cluster.radius - LABEL_OFFSET : cluster.y + cluster.radius + LABEL_OFFSET;
    return { above, left: across(x), top: down(y) };
  };
  const genreSummary = (genre: Genre) =>
    `${genre.name}, ${countLabel('slide08.songsCount', { count: genre.count })}, ${percent(genre.count)}%`;

  function toneFor(color: string, against: SlidePalette | null): Tone {
    const hex = normalizeHex(color, '');
    if (!hex || !against) return { fill: color, ringed: false };
    const backdrop = relativeLuminance(against.bg);
    if (Math.abs(relativeLuminance(hex) - backdrop) >= CONTRAST_FLOOR) return { fill: hex, ringed: false };
    return { fill: separate(hex, backdrop, against.isDark), ringed: true };
  }

  function separate(hex: string, backdrop: number, lighten: boolean) {
    const { h, s, l } = rgbToHsl(hexToRgb(hex));
    const chroma = Math.min(1, s * 1.2 + 0.12);
    let near = l;
    let far = lighten ? 1 : 0;
    let best = hslToHex({ h, s: chroma, l: far });
    for (let step = 0; step < 14; step++) {
      const middle = (near + far) / 2;
      const candidate = hslToHex({ h, s: chroma, l: middle });
      if (Math.abs(relativeLuminance(candidate) - backdrop) >= CONTRAST_FLOOR) {
        best = candidate;
        far = middle;
      } else {
        near = middle;
      }
    }
    return best;
  }

  function seedOf(text: string) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    return hash >>> 0;
  }

  function seeded(seed: number) {
    let state = seed || 1;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  function scatter(genre: Genre, trackTotal: number) {
    const random = seeded(seedOf(genre.key));
    const span = Math.max(1, trackTotal - 1);
    return genre.songs.map((song, index) => {
      const spread = Math.sqrt(index + 0.5) * (1 + (random() - 0.5) * 0.28);
      const angle = index * GOLDEN_ANGLE + (random() - 0.5) * 0.8;
      const prominence = 1 - Math.min(1, (song.rank - 1) / span);
      return { x: Math.cos(angle) * spread, y: Math.sin(angle) * spread, r: 0.42 + 0.24 * prominence };
    });
  }

  function arrange(radii: number[], stretch: number) {
    const placed: Placement[] = [];
    const fits = (x: number, y: number, radius: number) =>
      placed.every((other) => Math.hypot(other.x - x, other.y - y) >= other.radius + radius + CLUSTER_GAP);
    for (const radius of radii) {
      let turn = 0;
      let x = 0;
      let y = 0;
      while (!fits(x, y, radius) && turn < 2400) {
        turn += Math.min(0.3, 0.3 / Math.max(turn * SPIRAL_PITCH, 1));
        const reach = turn * SPIRAL_PITCH;
        x = Math.cos(turn) * reach * stretch;
        y = (Math.sin(turn) * reach) / stretch;
      }
      placed.push({ x, y, radius });
    }
    return placed;
  }

  function settle(placed: Placement[], rounds: number) {
    for (let round = 0; round < rounds; round++) {
      for (const cluster of placed) {
        cluster.x *= 0.985;
        cluster.y *= 0.94;
      }
      for (let first = 0; first < placed.length; first++) {
        for (let second = first + 1; second < placed.length; second++) {
          const a = placed[first];
          const b = placed[second];
          const distance = Math.hypot(b.x - a.x, b.y - a.y) || 0.001;
          const overlap = a.radius + b.radius + CLUSTER_GAP - distance;
          if (overlap <= 0) continue;
          const pushX = ((b.x - a.x) / distance) * (overlap / 2);
          const pushY = ((b.y - a.y) / distance) * (overlap / 2);
          a.x -= pushX;
          a.y -= pushY;
          b.x += pushX;
          b.y += pushY;
        }
      }
    }
    return placed;
  }

  function fit(centers: Placement[]) {
    const left = Math.min(...centers.map((center) => center.x - center.radius));
    const right = Math.max(...centers.map((center) => center.x + center.radius));
    const top = Math.min(...centers.map((center) => center.y - center.radius));
    const bottom = Math.max(...centers.map((center) => center.y + center.radius));
    const scale = Math.min(
      (VIEW_WIDTH - FRAME_PAD * 2) / (right - left),
      (VIEW_HEIGHT - FRAME_PAD * 2) / (bottom - top),
      MAX_SCALE,
    );
    return {
      centers,
      scale,
      shiftX: VIEW_WIDTH / 2 - ((left + right) / 2) * scale,
      shiftY: VIEW_HEIGHT / 2 - ((top + bottom) / 2) * scale,
    };
  }

  function constellation(list: Genre[], trackTotal: number): Cluster[] {
    if (!list.length) return [];
    const shapes = list.map((genre) => {
      const dots = scatter(genre, trackTotal);
      const radius = Math.max(0.9, ...dots.map((dot) => Math.hypot(dot.x, dot.y) + dot.r));
      return { genre, dots, radius };
    });
    const radii = shapes.map((shape) => shape.radius);
    const { centers, scale, shiftX, shiftY } = STRETCHES.flatMap((stretch) =>
      SETTLE_ROUNDS.map((rounds) => fit(settle(arrange(radii, stretch), rounds))),
    ).reduce((best, next) => (next.scale > best.scale ? next : best));
    return shapes.map((shape, order) => {
      const center = centers[order];
      const x = shiftX + center.x * scale;
      const y = shiftY + center.y * scale;
      const radius = shape.radius * scale;
      return {
        genre: shape.genre,
        x,
        y,
        radius,
        hit: Math.max(radius + HIT_PAD, HIT_MIN),
        dots: shape.dots.map((dot, index) => ({
          x: x + dot.x * scale,
          y: y + dot.y * scale,
          r: dot.r * scale,
          delay: Math.min(order * 70 + index * 9, 760),
        })),
      };
    });
  }

  const coversOf = (genre: Genre) => {
    const seen = new Set<string>();
    const covers: RankedSong[] = [];
    for (const song of genre.songs) {
      if (seen.has(song.artwork.url)) continue;
      seen.add(song.artwork.url);
      covers.push(song);
      if (covers.length === 3) break;
    }
    return covers;
  };

  function choose(genre: Genre) {
    selectedKey = selectedKey === genre.key ? null : genre.key;
  }

  $effect(() => {
    if (palette) onTintOverride?.(palette);
  });

  $effect(() => () => onTintOverride?.(null));
</script>

{#snippet linkIcon()}
  <svg class="link-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
    <path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5L7 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<article class="slide">
  <header class="hero">
    {#if lead}
      <h1 class="slogan">
        <span class="slogan-soft">{i18n.t('slide08.sloganBefore')}</span>
        <span class="slogan-em">{lead.name}</span><span class="slogan-soft">{i18n.t('slide08.sloganMid')}</span>
        <span class="slogan-pct tabular">{percent(lead.count)}%</span>
        {#if i18n.t('slide08.sloganAfter')}
          <span class="slogan-soft">{i18n.t('slide08.sloganAfter')}</span>
        {/if}
      </h1>
    {:else}
      <h1 class="hero-empty">{i18n.t('slide08.empty')}</h1>
    {/if}
  </header>

  {#if genres.length}
    <div class="plot" role="group" aria-label={i18n.t('chapter.genre-map')}>
      <svg class="plot-canvas" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} aria-hidden="true">
        {#each clusters as cluster (cluster.genre.key)}
          {@const tone = toneOf(cluster.genre)}
          <g
            class="cluster"
            class:is-focus={selected?.key === cluster.genre.key}
            class:is-dim={selected !== null && selected.key !== cluster.genre.key}
            class:is-ringed={tone.ringed}
            style={`--tone: ${tone.fill}`}
          >
            <circle class="halo" cx={cluster.x} cy={cluster.y} r={cluster.radius + 5} />
            {#each cluster.dots as dot, index (index)}
              <circle class="mark" cx={dot.x} cy={dot.y} r={dot.r} style={`--delay: ${dot.delay}ms`} />
            {/each}
          </g>
        {/each}
      </svg>

      {#each labelled as cluster (cluster.genre.key)}
        {@const anchor = labelAnchor(cluster)}
        <span
          class="cluster-label"
          class:is-above={anchor.above}
          style={`left: ${anchor.left}; top: ${anchor.top}`}
          aria-hidden="true"
        >
          <span class="cluster-name">{cluster.genre.name}</span>
          <span class="cluster-share tabular">{percent(cluster.genre.count)}%</span>
        </span>
      {/each}

      {#each hitOrder as cluster (cluster.genre.key)}
        <button
          data-action="genre-key"
          type="button"
          class="hit"
          style={`left: ${across(cluster.x)}; top: ${down(cluster.y)}; width: ${across(cluster.hit * 2)}`}
          aria-label={genreSummary(cluster.genre)}
          aria-pressed={selected?.key === cluster.genre.key}
          onclick={() => choose(cluster.genre)}
        ></button>
      {/each}
    </div>

    <ul class="genres">
      {#each genres as genre (genre.key)}
        {@const covers = coversOf(genre)}
        {@const open = selected?.key === genre.key}
        <li
          class="genre"
          class:is-open={open}
          class:is-dim={selected !== null && !open}
          use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}
        >
          <button
            data-action="genre-select"
            type="button"
            class="card"
            aria-expanded={open}
            onclick={() => choose(genre)}
          >
            <span class="facts">
              <span class="name-row">
                <span class="dot" class:is-ringed={toneOf(genre).ringed} style={`--tone: ${toneOf(genre).fill}`} aria-hidden="true"></span>
                <span class="genre-name">{genre.name}</span>
              </span>
              <span class="genre-count tabular">
                <span>{countLabel('slide08.songsCount', { count: genre.count })}</span>
                <span class="genre-percent">{percent(genre.count)}%</span>
              </span>
            </span>
            <span class="stack" style={`--n: ${covers.length}`} aria-hidden="true">
              {#each covers as song, index (song.artwork.url)}
                <span class="sleeve" style={`--i: ${index}`}>
                  <img src={song.artwork.url} alt="" width="34" height="34" loading="lazy" decoding="async" />
                </span>
              {/each}
            </span>
          </button>

          {#if open}
            <ol class="strip" aria-label={genre.name} transition:reveal={{ duration: 360 }}>
              {#each genre.songs.slice(0, 3) as song (song.id)}
                <li>
                  <a data-action="song-link" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
                    <img src={song.artwork.url} alt="" width="40" height="40" loading="lazy" decoding="async" />
                    <span class="track">
                      <span class="track-name">{song.name}</span>
                      <span class="track-meta track-meta-row">
                        <span class="tabular">#{song.rank}</span>
                        <span class="track-artist">{song.artistName}</span>
                      </span>
                    </span>
                    <span class="track-link">
                      {@render linkIcon()}
                      <span>{i18n.t('common.appleMusic')}</span>
                    </span>
                  </a>
                </li>
              {/each}
            </ol>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if island && islandTrack}
    <section
      class="island"
      aria-label={i18n.t('slide08.loneTrack', { genre: island.name })}
      use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}
    >
      <p class="island-label">{i18n.t('slide08.loneTrack', { genre: island.name })}</p>
      <a data-action="song-link" class="island-body" href={islandTrack.appleMusicUrl} target="_blank" rel="noopener noreferrer">
        <img
          class="island-cover"
          src={islandTrack.artwork.url}
          alt={islandTrack.name}
          width="48"
          height="48"
          decoding="async"
          use:dropFromRibbon={{ rank: island.rank, total: ribbonTotal, hex: islandTrack.artwork.bgColor, delay: 120 }}
        />
        <span class="track">
          <span class="island-name">{songTitle(islandTrack.name)}</span>
          <span class="track-meta track-meta-row">
            <span class="tabular">{i18n.t('pulse.annualRank', { rank: island.rank })}</span>
            <span class="track-artist">{islandTrack.artistName}</span>
          </span>
        </span>
        <span class="track-link">
          {@render linkIcon()}
          <span>{i18n.t('common.appleMusic')}</span>
        </span>
      </a>
    </section>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .slogan {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--display-weight, 400);
    font-size: clamp(26px, 7.6vw, 34px);
    line-height: 1.24;
    letter-spacing: var(--display-tracking, -0.015em);
    color: var(--text-primary);
    text-wrap: balance;
  }

  .slogan-soft {
    color: var(--text-secondary);
  }

  .slogan-em {
    color: var(--text-primary);
    font-size: 1.18em;
  }

  .slogan-pct {
    color: var(--accent);
    font-size: 1.22em;
  }

  .hero-empty {
    margin: 2px 0 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 30px;
    line-height: 1.15;
    color: var(--text-secondary);
  }

  .plot {
    position: relative;
    aspect-ratio: 16 / 9;
    border-radius: 18px;
    background: color-mix(in srgb, var(--text-primary) 5%, transparent);
    overflow: hidden;
    -webkit-tap-highlight-color: transparent;
  }

  .plot-canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  .cluster {
    transition: opacity var(--dur-micro) ease;
  }

  .cluster.is-dim {
    opacity: 0.22;
  }

  .halo {
    fill: color-mix(in srgb, var(--text-primary) 7%, transparent);
    opacity: 0;
    transform: scale(0.82);
    transform-box: fill-box;
    transform-origin: center;
    transition:
      opacity 320ms var(--ease-editorial),
      transform 420ms var(--ease-editorial);
  }

  .cluster.is-focus .halo {
    opacity: 1;
    transform: scale(1);
  }

  .mark {
    fill: var(--tone);
    transform-box: fill-box;
    transform-origin: center;
    transition: fill 420ms var(--ease-color, ease);
    animation: mark-in 560ms var(--ease-editorial) var(--delay) both;
  }

  .cluster.is-ringed .mark {
    stroke: color-mix(in srgb, var(--text-primary) 26%, transparent);
    stroke-width: 1px;
    vector-effect: non-scaling-stroke;
  }

  @keyframes mark-in {
    from {
      opacity: 0;
      transform: scale(0.2);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .cluster-label {
    position: absolute;
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    max-width: 46%;
    transform: translateX(-50%);
    font-family: var(--font-ui);
    font-size: 11px;
    line-height: 1.2;
    white-space: nowrap;
    color: var(--text-primary);
    text-shadow:
      0 0 3px var(--bg),
      0 0 6px var(--bg);
    pointer-events: none;
    animation: label-in 260ms var(--ease-editorial) both;
  }

  .cluster-label.is-above {
    transform: translate(-50%, -100%);
  }

  .cluster-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cluster-share {
    flex: none;
    font-size: 10px;
    color: var(--text-secondary);
  }

  @keyframes label-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  .hit {
    position: absolute;
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    transform: translate(-50%, -50%);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .hit:focus:not(:focus-visible) {
    outline: none;
  }

  .hit:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .genres {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
  }

  .genre {
    border: 0;
    border-radius: 18px;
    overflow: hidden;
    transition: opacity var(--dur-micro) ease;
  }

  .genre.is-open {
    --glass-fill: color-mix(in srgb, var(--lg-card-tone) 68%, color-mix(in srgb, var(--text-primary) 18%, transparent));
    --glass-rim:
      linear-gradient(
        135deg,
        color-mix(in srgb, var(--lg-tint-edge) 54%, transparent) 0%,
        transparent 38%,
        transparent 62%,
        color-mix(in srgb, var(--lg-tint-edge) 38%, transparent) 100%
      ),
      var(--lg-card-rim);
  }

  :global([data-surface='light']) .genre.is-open {
    --glass-fill: rgba(255, 255, 255, 0.56);
  }

  .genre.is-dim {
    opacity: 0.62;
  }

  .card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 12px 12px 12px 16px;
    border: 0;
    background: none;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .card:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    border-radius: inherit;
  }

  .facts {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .name-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .dot {
    flex-shrink: 0;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--tone);
    transition: background-color 420ms var(--ease-color, ease);
  }

  .dot.is-ringed {
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--text-primary) 26%, transparent);
  }

  .genre-name {
    font-size: 15px;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .genre-count {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }

  .genre-percent {
    color: var(--text-muted);
  }

  .stack {
    display: flex;
    align-items: center;
    padding: 4px 2px;
  }

  .sleeve {
    position: relative;
    z-index: calc(10 - var(--i));
    width: 34px;
    height: 34px;
    margin-left: -10px;
    border: 0;
    border-radius: 4px;
    overflow: hidden;
    box-shadow: 0 4px 10px -2px rgba(0, 0, 0, 0.34);
  }

  .sleeve:first-child {
    margin-left: 0;
  }

  .sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .strip {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0 12px 0 16px;
    padding: 0 0 8px;
  }

  .strip a,
  .island-body {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    padding: 8px 0;
  }

  .strip a:hover .track-name,
  .strip a:focus-visible .track-name,
  .island-body:hover .island-name,
  .island-body:focus-visible .island-name {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .strip a:focus-visible,
  .island-body:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: 8px;
  }

  .strip img {
    width: 40px;
    height: 40px;
    object-fit: cover;
    border-radius: 6px;
  }

  .track {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .track-name,
  .track-meta {
    overflow-wrap: anywhere;
  }

  .island-name {
    overflow-wrap: anywhere;
    line-height: 1.35;
  }

  .track-meta-row {
    display: flex;
    gap: 8px;
    min-width: 0;
  }

  .track-artist {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .track-name,
  .island-name {
    font-size: 14px;
  }

  .track-meta {
    font-size: 11px;
    color: var(--text-muted);
  }

  .track-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: var(--font-ui);
    font-size: 10px;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .link-icon {
    flex: none;
    display: block;
  }

  .island {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 12px 6px 16px;
    border: 0;
    border-radius: 18px;
  }

  .island-label {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--text-secondary);
  }

  .island-cover {
    width: 48px;
    height: 48px;
    object-fit: cover;
    border: 0;
    border-radius: 6px;
    box-shadow: 0 6px 14px -4px rgba(0, 0, 0, 0.36);
  }

  @media (prefers-reduced-motion: reduce) {
    .cluster,
    .halo,
    .mark,
    .dot,
    .genre {
      transition: none;
    }

    .mark,
    .cluster-label {
      animation: none;
    }
  }

  @media (min-width: 720px) {
    .hero {
      align-self: end;
    }

    .genres {
      grid-area: 1 / 2 / 4 / 3;
      align-self: center;
    }
  }
</style>
