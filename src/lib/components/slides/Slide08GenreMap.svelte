<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import { artworkThumb } from '../../api/apple-artwork';
  import GenreCoverStack from './GenreCoverStack.svelte';
  import GenreLettering from './GenreLettering.svelte';
  import { alignSerifTitle } from '../../styles/align-serif-title';
  import { fitReading } from '../../ui/reading-layout';
  import type { RankedSong, ReplayReport, SlideTintHandler } from '../../types';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { distinctColors, toneFor, type GenreTone } from '../../genre-tones';
  import { genreTitle } from '../../genre-title';
  import GlassList from '../../ui/GlassList.svelte';
  import { appleMusicLink } from '../../ui/apple-music-link';
  import { coverSamples, genreTreemap, type CoverTile, type Rect } from '../../genre-treemap';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { trackAt } from '../../report-tracks';
  import { onFontsReady } from '../../styles/font-loading';
  import { usePagePoster } from '../../poster/page';
  import { genrePoster, OTHER_KEY } from '../../poster/pages/genres';

  interface Props {
    report: ReplayReport;
    onTintOverride?: SlideTintHandler;
  }

  let { report, onTintOverride }: Props = $props();

  const CARD_LIMIT = 6;
  const MAP_WIDTH = 400;
  const MAP_HEIGHT = 300;
  const CLUSTER_GAP = 6;
  const PLATE_PAD = 3;
  const TILE_GAP = 2.5;
  const MIN_TILE_SIDE = 26;
  const COVER_SIZE = 44;
  const RESULT_HEIGHT = 156;

  interface Genre {
    key: string;
    name: string;
    count: number;
    songs: RankedSong[];
    color: string;
  }

  let selectedKey = $state<string | null>(null);

  const library = $derived(report.library);
  const imported = $derived(report.source === 'local' || Boolean(report.tierB));
  const allGenres = $derived.by<Genre[]>(() => {
    const { groups, unknown } = library.territories;
    const cells = report.genreMap.genres;
    const genres = groups.map(group => {
      const songs = group.ranks.map(rank => trackAt(library, rank)!);
      const first = group.ranks[0];
      const color = cells.find(cell => cell.songs[0].rank === first)?.dominantColor ?? songs[0].artwork.bgColor;
      return { key: String(first), name: catalogLabel(group.name), count: songs.length, songs, color };
    });
    if (unknown.length) {
      const songs = unknown.map(rank => trackAt(library, rank)!);
      genres.push({ key: OTHER_KEY, name: i18n.t('slide08.other'), count: songs.length, songs, color: 'var(--text-muted)' });
    }
    return genres;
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
  const total = $derived(Math.max(library.tracks.length, counted, 1));
  const percent = (count: number) => i18n.percent(count / total);
  const selected = $derived(genres.find((genre) => genre.key === selectedKey) ?? null);
  const leadingGenre = $derived(allGenres.find(genre => genre.key !== OTHER_KEY));
  const lettering = $derived(leadingGenre ? genreTitle(leadingGenre.name) : null);
  const focusSong = $derived((selected ?? leadingGenre ?? allGenres[0])?.songs[0]);
  const palette = $derived(focusSong ? buildSlidePalette(focusSong.artwork) : null);

  const restingPalette = $derived(leadingGenre ? buildSlidePalette(leadingGenre.songs[0].artwork) : palette);
  const colors = $derived(distinctColors(genres, restingPalette));
  const tones = $derived(new Map(genres.map((genre) => [genre.key, toneFor(colors.get(genre.key)!, palette)])));
  const toneOf = (genre: Genre): GenreTone => tones.get(genre.key) ?? { fill: genre.color, ringed: false };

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

  const share = (value: number, span: number) => `${((value / span) * 100).toFixed(3)}%`;
  const placeIn = (rect: Rect, frame: Rect) =>
    `left: ${share(rect.x - frame.x, frame.width)}; top: ${share(rect.y - frame.y, frame.height)}; width: ${share(rect.width, frame.width)}; height: ${share(rect.height, frame.height)}`;
  const mapFrame: Rect = { x: 0, y: 0, width: MAP_WIDTH, height: MAP_HEIGHT };
  const hasCover = (url: string) => Boolean(url) && !brokenCovers[url];
  const swatchOf = (song: RankedSong, tone: GenreTone) => normalizeHex(song.artwork.bgColor, '') || tone.fill;
  const tileStyle = (tile: CoverTile<RankedSong>, content: Rect, tone: GenreTone) =>
    `${placeIn(tile.rect, content)}; --swatch: ${swatchOf(tile.song, tone)}`;
  const genreSummary = (genre: Genre) => `${genre.name}, ${percent(genre.count)}`;

  function markBroken(url: string) {
    if (!brokenCovers[url]) brokenCovers = { ...brokenCovers, [url]: true };
  }

  const breakable = (name: string) => name.replaceAll('/', '/\u200b');

  function fitWords(name: string) {
    return (node: HTMLElement) => {
      let frame = 0;
      const fit = () => {
        frame = 0;
        node.style.removeProperty('--word-fit');
        const { clientWidth, scrollWidth } = node;
        if (name && scrollWidth > clientWidth) node.style.setProperty('--word-fit', (clientWidth / (scrollWidth + 1)).toFixed(4));
      };
      const schedule = () => frame ||= requestAnimationFrame(fit);
      const observer = new ResizeObserver(schedule);
      observer.observe(node.parentElement!);
      const stopFonts = onFontsReady(schedule);
      return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        stopFonts();
      };
    };
  }

  function choose(genre: Genre) {
    selectedKey = selectedKey === genre.key ? null : genre.key;
  }

  $effect(() => {
    if (palette) onTintOverride?.(palette, focusSong);
  });

  $effect(() => () => onTintOverride?.(null));

  usePagePoster('genre-map', page => genrePoster(page, {
    genres: genres.map(genre => ({ ...genre, color: normalizeHex(toneOf(genre).fill, page.palette.textMuted) })),
    allGenres,
    total,
    selectedKey,
  }));
</script>

<article class="slide" class:is-dark={palette?.isDark}>
  <header class="hero">
    {#if leadingGenre}
      <h1 class="headline">
        <span class="report-lead">{i18n.t(imported ? 'slide08.leadHistory' : 'slide08.leadChart')}</span>
        <span class="report-result">
          {#if lettering && palette}
            <span class="genre-mark-slot"><GenreLettering name={leadingGenre.name} title={lettering} {palette} /></span>
          {:else}
            <span
              class="genre-name"
              {@attach alignSerifTitle(leadingGenre.name)}
              {@attach node => fitReading(node, i18n.locale, '', 'title', RESULT_HEIGHT)}
              {@attach fitWords(leadingGenre.name)}
            >{breakable(leadingGenre.name)}</span>
          {/if}
        </span>
        <span class="share">{i18n.t(imported ? 'slide08.shareHistory' : 'slide08.shareChart', { percent: percent(leadingGenre.count) })}</span>
      </h1>
    {:else}
      <h1 class="headline"><span class="report-lead">{i18n.t('slide08.empty')}</span></h1>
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
                  {#each territory.tiles as tile (tile.key)}
                    <span class="tile" style={tileStyle(tile, territory.content, tone)}>
                      {#if hasCover(tile.song.artwork.url)}
                        <img
                          data-artwork-color={tile.song.artwork.bgColor}
                          src={artworkThumb(tile.song.artwork.url)}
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

    <div class="genres" style:--cover-size={COVER_SIZE}>
      <GlassList
        items={genres}
        label={i18n.t('chapter.genre-map')}
        key={(genre) => genre.key}
        name={(genre) => genre.name}
        meta={(genre) => percent(genre.count)}
        ordered={false}
        expands
        active={(genre) => selected?.key === genre.key}
        action="genre-select"
        onselect={choose}
      >
        {#snippet lead(genre)}
          {@const tone = toneOf(genre)}
          <span class="key" class:is-ringed={tone.ringed} style:--tone={tone.fill} aria-hidden="true"></span>
          <span class="row-light" class:is-focus={selected?.key === genre.key} aria-hidden="true"></span>
        {/snippet}
        {#snippet trail(genre)}
          <GenreCoverStack
            songs={coverSamples(genre.songs)}
            open={selected?.key === genre.key}
            tone={toneOf(genre).fill}
            missing={brokenCovers}
            onmissing={markBroken}
          />
        {/snippet}
        {#snippet below(genre)}
          <ul class="samples" aria-label={genre.name}>
            {#each coverSamples(genre.songs) as song (song.id)}
              <li lang={catalogLang(i18n.locale, song.name, song.artistName)}>
                <span class="track">
                  <a class="track-name" data-action="song-link" {...appleMusicLink(song.appleMusicUrl)}>{catalogLabel(song.name)}</a>
                  {#if song.artistName}
                    <span class="track-artist">{catalogLabel(song.artistName)}</span>
                  {/if}
                </span>
                <span class="cover-slot" aria-hidden="true"></span>
              </li>
            {/each}
          </ul>
        {/snippet}
      </GlassList>
    </div>
  {/if}
</article>

<style>
  .slide {
    --lift: #ffffff;
    --halo: rgb(255 255 255 / 0.62);
    --row-sheen: rgb(255 255 255 / 0.5);
    --row-base: rgb(255 255 255 / 0.1);
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
  }

  .slide.is-dark {
    --lift: color-mix(in srgb, var(--text-primary) 42%, var(--bg));
    --halo: color-mix(in srgb, var(--text-primary) 20%, transparent);
    --row-sheen: color-mix(in srgb, var(--text-primary) 17%, transparent);
    --row-base: color-mix(in srgb, var(--text-primary) 9%, transparent);
  }

  .hero {
    min-width: 0;
  }

  .headline {
    isolation: isolate;
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    color: var(--text-primary);
    font-weight: var(--display-weight, 400);
  }

  .headline .report-lead,
  .share {
    letter-spacing: 0;
  }

  .headline .report-result {
    letter-spacing: var(--display-tracking, -0.015em);
  }

  .genre-name {
    display: block;
    font-size: calc(var(--reading-size, 1em) * var(--word-fit, 1));
    overflow-wrap: normal;
    text-wrap: balance;
  }

  .genre-mark-slot {
    position: relative;
    z-index: -1;
    display: block;
    container-type: inline-size;
  }

  .share {
    font: 500 17px/1.35 var(--font-ui);
    font-variant-numeric: tabular-nums;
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
    --plate-radius: 12px;
    border-radius: var(--plate-radius);
    background: var(--tone);
    box-shadow:
      inset 0 0 0 0 transparent,
      0 0 0 0 transparent,
      0 6px 16px -12px rgba(0, 0, 0, 0.5);
    transition:
      background-color 420ms var(--ease-color, ease),
      box-shadow 320ms var(--ease-editorial),
      translate 320ms var(--ease-editorial);
    animation: plate-in 520ms var(--ease-editorial) var(--delay) backwards;
  }

  .territory.is-ringed .plate {
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 26%, transparent),
      0 0 0 0 transparent,
      0 6px 16px -12px rgba(0, 0, 0, 0.5);
  }

  .territory.is-focus .plate {
    translate: 0 -2px;
    background: color-mix(in srgb, var(--tone) 24%, var(--lift));
    box-shadow:
      inset 0 0 0 0 transparent,
      0 0 26px 0 var(--halo),
      0 18px 32px -14px rgba(0, 0, 0, 0.55);
  }

  .territory:focus-visible .plate {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .tiles {
    position: absolute;
    inset: var(--plate-pad);
    contain: paint;
    --edge: calc(var(--tile-gap) / 2);
    --tile-limit: max(0px, calc(var(--plate-radius) - var(--plate-pad) - var(--edge)));
    clip-path: inset(var(--edge) round var(--tile-limit));
  }

  @media (prefers-reduced-motion: no-preference) {
    .territory {
      will-change: opacity;
    }

    .tiles {
      transform: translateZ(0);
    }
  }

  .tile {
    position: absolute;
  }

  .tile::before,
  .tile img {
    position: absolute;
    inset: calc(var(--tile-gap) / 2);
    display: block;
    border-radius: min(var(--tile-limit), max(3px, var(--sleeve-radius)));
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
      transform: scale(0.96);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .genres {
    min-width: 0;
  }

  .key {
    display: block;
    width: 14px;
    height: 14px;
    border-radius: 4px;
    background: var(--tone);
    transition: background-color 420ms var(--ease-color, ease);
  }

  .key.is-ringed {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 26%, transparent);
  }

  .row-light {
    position: absolute;
    z-index: -1;
    inset: 0;
    border-radius: var(--row-radius);
    background: linear-gradient(180deg, var(--row-sheen), var(--row-base) 72%);
    box-shadow:
      0 1px 2px rgb(0 0 0 / 0.05),
      0 14px 30px -16px rgb(0 0 0 / 0.38);
    opacity: 0;
    pointer-events: none;
    transition: opacity 320ms var(--ease-editorial);
  }

  .row-light.is-focus {
    opacity: 1;
  }

  .samples {
    list-style: none;
    margin: 0;
    padding: 0 12px 8px 38px;
  }

  .samples li {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    padding: 6px 0;
  }

  .cover-slot {
    width: calc(var(--cover-size) * 1px);
    height: calc(var(--cover-size) * 1px);
  }

  .track {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .track-name {
    font-size: 14px;
    text-wrap: pretty;
  }

  .track-name[href]::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-xs);
  }

  .track-name[href]:hover,
  .track-name:focus-visible {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .track-name:focus-visible {
    outline: none;
  }

  .track-name:focus-visible::after {
    z-index: 4;
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }

  .track-artist {
    font-size: 12px;
    color: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .territory,
    .plate,
    .key,
    .row-light {
      transition: none;
    }

    .plate {
      animation: none;
    }
  }

  @media (min-width: 720px) {
    .hero {
      align-self: end;
    }

    .genres {
      grid-area: 1 / 2 / 3 / 3;
      align-self: center;
    }
  }
</style>
