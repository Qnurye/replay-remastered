<script lang="ts">
  import { fitReading } from '../../ui/reading-layout';
  import type { RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { buildSlidePalette, hexToRgb, hslToHex, normalizeHex, relativeLuminance, rgbToHsl } from '../../color';
  import { reveal } from '../../motion/auto-height';
  import { dropFromRibbon } from '../../motion/ribbon-drop';
  import { liquidGlass } from '../../ui/liquid-glass';
  import { genreTreemap, type CoverTile, type Rect } from '../../genre-treemap';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { trackAt } from './Slide05ReleaseEra.svelte';
  import { countLabel } from './Slide07Composers.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const CARD_LIMIT = 6;
  const OTHER_KEY = '__other__';
  const MAP_WIDTH = 400;
  const MAP_HEIGHT = 300;
  const CLUSTER_GAP = 6;
  const PLATE_PAD = 3;
  const TILE_GAP = 2.5;
  const MIN_TILE_SIDE = 26;
  const CONTRAST_FLOOR = 0.18;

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

  const territories = $derived(
    genreTreemap(genres, {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      trackTotal: total,
      inset: CLUSTER_GAP / 2 + PLATE_PAD,
      minTileSide: MIN_TILE_SIDE,
    }),
  );
  const genreByKey = $derived(new Map(genres.map((genre) => [genre.key, genre])));

  let brokenCovers = $state<Record<string, boolean>>({});

  const island = $derived.by(() => {
    const found = report.portrait.territories.island;
    if (found) return found;
    const lone = allGenres.find((genre) => genre.count === 1 && genre.songs.length === 1);
    return lone ? { name: lone.name, rank: lone.songs[0].rank } : null;
  });
  const islandTrack = $derived(island ? (trackAt(report, island.rank) ?? tracks.find((song) => song.rank === island.rank) ?? null) : null);
  const ribbonTotal = $derived(report.colorRibbon.length || report.portrait.tracks.length);

  const songTitle = (name: string) => i18n.quote(name);
  const share = (value: number, span: number) => `${((value / span) * 100).toFixed(3)}%`;
  const placeIn = (rect: Rect, frame: Rect) =>
    `left: ${share(rect.x - frame.x, frame.width)}; top: ${share(rect.y - frame.y, frame.height)}; width: ${share(rect.width, frame.width)}; height: ${share(rect.height, frame.height)}`;
  const mapFrame: Rect = { x: 0, y: 0, width: MAP_WIDTH, height: MAP_HEIGHT };
  const hasCover = (url: string) => Boolean(url) && !brokenCovers[url];
  const swatchOf = (song: RankedSong, tone: Tone) => normalizeHex(song.artwork.bgColor, '') || tone.fill;
  const tileStyle = (tile: CoverTile<RankedSong>, content: Rect, tone: Tone, delay: number) =>
    `${placeIn(tile.rect, content)}; --side: ${(Math.min(tile.rect.width, tile.rect.height) - TILE_GAP).toFixed(2)}; --swatch: ${swatchOf(tile.song, tone)}; --delay: ${delay}ms`;
  const genreSummary = (genre: Genre) =>
    `${genre.name}, ${countLabel('slide08.songsCount', { count: genre.count })}, ${percent(genre.count)}%`;

  function markBroken(url: string) {
    if (!brokenCovers[url]) brokenCovers = { ...brokenCovers, [url]: true };
  }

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
      <h1 class="hero-empty" {@attach node => fitReading(node, i18n.locale, '', 'title')}>{i18n.t('slide08.empty')}</h1>
    {/if}
  </header>

  {#if genres.length}
    <div
      class="map"
      class:has-focus={selected !== null}
      role="group"
      aria-label={i18n.t('chapter.genre-map')}
      style={`aspect-ratio: ${MAP_WIDTH} / ${MAP_HEIGHT}; --cluster-gap: ${CLUSTER_GAP}px; --plate-pad: ${PLATE_PAD}px; --tile-gap: ${TILE_GAP}px`}
    >
      <div class="field">
        {#each territories as territory, order (territory.key)}
          {@const genre = genreByKey.get(territory.key)}
          {#if genre}
            {@const tone = toneOf(genre)}
            {@const focus = selected?.key === genre.key}
            <button
              data-action="genre-key"
              type="button"
              class="territory"
              class:is-focus={focus}
              class:is-dim={selected !== null && !focus}
              class:is-ringed={tone.ringed}
              style={`${placeIn(territory.rect, mapFrame)}; --tone: ${tone.fill}; --delay: ${order * 60}ms`}
              aria-label={genreSummary(genre)}
              aria-pressed={focus}
              onclick={() => choose(genre)}
            >
              <span class="plate" aria-hidden="true">
                <span class="tiles">
                  {#each territory.tiles as tile, index (tile.key)}
                    <span class="tile" style={tileStyle(tile, territory.content, tone, Math.min(order * 60 + index * 14, 720))}>
                      {#if hasCover(tile.song.artwork.url)}
                        <img
                          data-artwork-color={tile.song.artwork.bgColor}
                          src={tile.song.artwork.url}
                          alt=""
                          width={Math.round(tile.rect.width)}
                          height={Math.round(tile.rect.height)}
                          loading="lazy"
                          decoding="async"
                          draggable="false"
                          onerror={() => markBroken(tile.song.artwork.url)}
                        />
                      {/if}
                    </span>
                  {/each}
                </span>
              </span>
            </button>
          {/if}
        {/each}
      </div>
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
                  <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt="" width="34" height="34" loading="lazy" decoding="async" />
                </span>
              {/each}
            </span>
          </button>

          {#if open}
            <ol class="strip" aria-label={genre.name} transition:reveal={{ duration: 360 }}>
              {#each genre.songs.slice(0, 3) as song (song.id)}
                <li>
                  <a data-action="song-link" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
                    <img data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt="" width="40" height="40" loading="lazy" decoding="async" />
                    <span class="track" lang={catalogLang(i18n.locale, song.name, song.artistName)}>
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
      <p class="island-label" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{i18n.t('slide08.loneTrack', { genre: island.name })}</p>
      <a data-action="song-link" class="island-body" href={islandTrack.appleMusicUrl} target="_blank" rel="noopener noreferrer">
        <img
          class="island-cover"
          data-artwork-color={islandTrack.artwork.bgColor}
          src={islandTrack.artwork.url}
          alt={islandTrack.name}
          width="48"
          height="48"
          decoding="async"
          use:dropFromRibbon={{ rank: island.rank, total: ribbonTotal, hex: islandTrack.artwork.bgColor, delay: 120 }}
        />
        <span class="track" lang={catalogLang(i18n.locale, islandTrack.name, islandTrack.artistName)}>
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

  .slogan-em:lang(zh) {
    word-break: keep-all;
    overflow-wrap: break-word;
  }

  .slogan-pct {
    color: var(--accent);
    font-size: 1.22em;
    white-space: nowrap;
  }

  :global([data-edition='modern']) .slogan {
    font-size: clamp(24px, 7vw, 32px);
    overflow-wrap: anywhere;
  }

  :global([data-edition='modern']) .slogan-soft {
    font-size: 0.78em;
    font-weight: 500;
    letter-spacing: 0;
  }

  :global([data-edition='modern']) .slogan-pct {
    font-family: var(--font-heavy);
    font-size: 1.55em;
    letter-spacing: -0.055em;
    color: var(--text-primary);
  }

  .hero-empty {
    margin: 2px 0 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 30px;
    line-height: 1.15;
    color: var(--text-secondary);
  }

  .map {
    position: relative;
    container-type: inline-size;
    -webkit-tap-highlight-color: transparent;
  }

  .field {
    position: absolute;
    inset: calc(var(--cluster-gap) / -2);
  }

  .territory {
    position: absolute;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition:
      opacity 320ms var(--ease-editorial),
      filter 320ms var(--ease-editorial);
  }

  .territory.is-focus {
    z-index: 1;
  }

  .territory.is-dim {
    opacity: 0.52;
    filter: saturate(0.7);
  }

  .territory:focus:not(:focus-visible) {
    outline: none;
  }

  .territory:focus-visible {
    outline: none;
  }

  .plate {
    position: absolute;
    inset: calc(var(--cluster-gap) / 2);
    border-radius: 12px;
    background: color-mix(in srgb, var(--tone) 44%, color-mix(in srgb, var(--text-primary) 6%, transparent));
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--tone) 64%, transparent),
      0 0 0 0 transparent,
      0 6px 16px -12px rgba(0, 0, 0, 0.5);
    transition:
      background-color 420ms var(--ease-color, ease),
      box-shadow 320ms var(--ease-editorial),
      translate 320ms var(--ease-editorial);
    animation: plate-in 520ms var(--ease-editorial) var(--delay) both;
  }

  .territory.is-ringed .plate {
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 28%, transparent),
      0 0 0 0 transparent,
      0 6px 16px -12px rgba(0, 0, 0, 0.5);
  }

  .territory.is-focus .plate {
    translate: 0 -2px;
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.32),
      0 0 0 1.5px color-mix(in srgb, var(--text-primary) 64%, transparent),
      0 0 22px 2px color-mix(in srgb, var(--tone) 62%, transparent),
      0 16px 30px -14px rgba(0, 0, 0, 0.62);
  }

  .territory:focus-visible .plate {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .tiles {
    position: absolute;
    inset: var(--plate-pad);
  }

  .tile {
    position: absolute;
    animation: tile-in 560ms var(--ease-editorial) var(--delay) both;
  }

  .tile::before,
  .tile img {
    position: absolute;
    inset: calc(var(--tile-gap) / 2);
    display: block;
    border-radius: clamp(5px, calc(var(--side) * 0.045cqw), 8px);
  }

  .tile::before {
    content: '';
    background:
      radial-gradient(120% 90% at 28% 18%, rgba(255, 255, 255, 0.22), transparent 62%),
      var(--swatch);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 16%, transparent);
  }

  .tile img {
    width: calc(100% - var(--tile-gap));
    height: calc(100% - var(--tile-gap));
    object-fit: cover;
    box-shadow: 0 2px 6px -3px rgba(0, 0, 0, 0.45);
    -webkit-user-drag: none;
    user-select: none;
  }

  @media (hover: hover) {
    .territory:not(.is-focus):hover .plate {
      box-shadow:
        inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 30%, transparent),
        0 0 0 0 transparent,
        0 10px 22px -12px rgba(0, 0, 0, 0.55);
    }

    .territory.is-dim:hover {
      opacity: 0.6;
    }
  }

  @keyframes plate-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes tile-in {
    from {
      opacity: 0;
      transform: scale(0.82);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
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
    transition: opacity var(--dur-micro) ease, var(--glass-color-transition);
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
    .territory,
    .plate,
    .dot,
    .genre {
      transition: none;
    }

    .plate,
    .tile {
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
