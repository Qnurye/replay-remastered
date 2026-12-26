<script lang="ts">
  import { catalogLabel } from '../../copy/display-text';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { artworkThumb } from '../../api/apple-artwork';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { countLabel } from '../../i18n/count-label';
  import { canonical } from '../../catalog-name';
  import type { PortraitComposerAlbum, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { observeReducedMotion } from '../../motion/transition';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { fitReading } from '../../ui/reading-layout';
  import ListExpansion from '../../ui/ListExpansion.svelte';
  import GlassList from '../../ui/GlassList.svelte';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { posterCaption, usePagePoster } from '../../poster/page';
  import { composerPoster } from '../../poster/pages/composers';
  import { trackAt } from '../../report-tracks';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const FOLD_DELAY = 480;
  const MORPH_MS = 600;
  const ROW_LIMIT = 6;
  const MOSAIC_COLUMNS = 12;
  const MOSAIC_ROWS = 6;
  const CAPTION_AREA = 10;

  type Cell = readonly [column: number, row: number, width: number, height: number];

  const MOSAIC_LAYOUTS: ReadonlyArray<ReadonlyArray<Cell>> = [
    [[1, 1, 12, 6]],
    [[1, 1, 8, 6], [9, 1, 4, 6]],
    [[1, 1, 8, 6], [9, 1, 4, 3], [9, 4, 4, 3]],
    [[1, 1, 6, 6], [7, 1, 6, 3], [7, 4, 3, 3], [10, 4, 3, 3]],
    [[1, 1, 7, 4], [8, 1, 5, 4], [1, 5, 4, 2], [5, 5, 4, 2], [9, 5, 4, 2]],
    [[1, 1, 7, 4], [8, 1, 5, 2], [8, 3, 5, 2], [1, 5, 4, 2], [5, 5, 4, 2], [9, 5, 4, 2]],
    [[1, 1, 7, 4], [8, 1, 5, 2], [8, 3, 5, 2], [1, 5, 3, 2], [4, 5, 3, 2], [7, 5, 3, 2], [10, 5, 3, 2]],
    [[1, 1, 6, 4], [7, 1, 6, 2], [7, 3, 3, 2], [10, 3, 3, 2], [1, 5, 3, 2], [4, 5, 3, 2], [7, 5, 3, 2], [10, 5, 3, 2]],
    [[1, 1, 6, 4], [7, 1, 6, 2], [7, 3, 3, 2], [10, 3, 3, 2], [1, 5, 3, 2], [4, 5, 3, 2], [7, 5, 2, 2], [9, 5, 2, 2], [11, 5, 2, 2]],
  ];

  interface Credit {
    name: string;
    songs: RankedSong[];
    artists: Array<{ name: string; songs: RankedSong[] }>;
    albums: PortraitComposerAlbum[];
  }

  interface Cover {
    url: string;
    tone: string;
    count: number;
    rank: number;
  }

  interface Shelf {
    artist: string;
    count: number;
    rank: number;
    covers: Cover[];
  }

  interface Tile {
    cell: Cell;
    url: string;
    tone: string;
    artist: string | null;
    area: string;
    origin: string;
  }

  const viewOptions = $derived([
    { value: 'performers', label: i18n.t('slide07.byPerformer') },
    { value: 'credit', label: i18n.t('slide07.byComposer') },
  ]);

  const detailId = $props.id();
  let reducedMotion = $state(false);
  let view = $state<'performers' | 'credit'>('performers');
  let introFolded = $state(false);
  let userChose = $state(false);
  let focusName = $state<string | null>(null);
  let albumsOpen = $state(true);
  let detailTab = $state<'tracks' | 'performers' | null>(null);
  let detailOpen = $state(false);
  const expanded = $derived(view === 'credit' && detailOpen);

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  function albumsFrom(songs: RankedSong[]): PortraitComposerAlbum[] {
    const seen = new Map<string, PortraitComposerAlbum>();
    for (const song of songs) {
      const key = `${canonical(song.albumName)}\u0000${canonical(song.artistName)}`;
      if (seen.has(key)) continue;
      seen.set(key, {
        albumName: song.albumName,
        artistName: song.artistName,
        artworkUrl: song.artwork.url,
        bgColor: song.artwork.bgColor,
      });
    }
    return [...seen.values()];
  }

  const credits = $derived.by<Credit[]>(() => {
    const resolve = (ranks: number[]) => ranks.map((rank) => trackAt(report.analysis, rank)).filter((song): song is RankedSong => !!song);
    return report.analysis.credits.slice(0, ROW_LIMIT).map((credit) => {
      const songs = resolve(credit.ranks);
      return {
        name: credit.name,
        songs,
        artists: credit.artists.map((artist) => ({ name: artist.name, songs: resolve(artist.ranks) })),
        albums: credit.albums.length ? credit.albums : albumsFrom(songs),
      };
    });
  });

  const lead = $derived<Credit | undefined>(credits[0]);
  const focus = $derived<Credit | undefined>(credits.find((credit) => credit.name === focusName) ?? lead);
  const tiles = $derived(focus ? mosaicOf(focus.songs) : []);

  const bloom = $derived(normalizeHex(focus?.albums[0]?.bgColor ?? focus?.songs[0]?.artwork.bgColor ?? '#8a7f72'));
  const useCornerQuotes = $derived(i18n.locale === 'zh' || i18n.locale === 'zh-TW' || i18n.locale === 'ja');

  $effect(() => {
    const artwork = focus?.songs[0]?.artwork;
    if (artwork) onTintOverride?.(buildSlidePalette(artwork));
  });

  $effect(() => () => onTintOverride?.(null));

  $effect(() => {
    if (introFolded || userChose) return;
    if (reducedMotion) {
      view = 'credit';
      introFolded = true;
      return;
    }
    view = 'performers';
    const timer = setTimeout(() => {
      if (!userChose) view = 'credit';
      introFolded = true;
    }, FOLD_DELAY);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    void view;
    if (reducedMotion) return;
    const release = acquireProMotionBoost();
    const timer = setTimeout(release, MORPH_MS);
    return () => {
      clearTimeout(timer);
      release();
    };
  });

  function show(next: 'performers' | 'credit') {
    const changed = next !== view;
    userChose = true;
    introFolded = true;
    view = next;
    return changed ? 'switch' : 'reselect';
  }

  function pick(credit: Credit) {
    albumsOpen = credit.name !== focus?.name || !albumsOpen;
    userChose = true;
    introFolded = true;
    focusName = credit.name;
  }

  function toggleDetail(tab: 'tracks' | 'performers', event: MouseEvent) {
    event.stopPropagation();
    detailOpen = !detailOpen || detailTab !== tab;
    detailTab = tab;
  }

  function shelvesOf(songs: RankedSong[]): Shelf[] {
    const shelves = new Map<string, Shelf & { byAlbum: Map<string, Cover> }>();
    for (const song of songs) {
      const artistKey = canonical(song.artistName);
      const shelf = shelves.get(artistKey) ?? {
        artist: song.artistName,
        count: 0,
        rank: song.rank,
        covers: [],
        byAlbum: new Map<string, Cover>(),
      };
      shelf.count += 1;
      shelf.rank = Math.min(shelf.rank, song.rank);
      const albumKey = canonical(song.albumName) || song.artwork.url;
      const cover = shelf.byAlbum.get(albumKey) ?? { url: song.artwork.url, tone: song.artwork.bgColor, count: 0, rank: song.rank };
      cover.count += 1;
      if (song.rank < cover.rank) Object.assign(cover, { url: song.artwork.url, tone: song.artwork.bgColor, rank: song.rank });
      shelf.byAlbum.set(albumKey, cover);
      shelves.set(artistKey, shelf);
    }
    const byProminence = (a: { count: number; rank: number }, b: { count: number; rank: number }) =>
      b.count - a.count || a.rank - b.rank;
    return [...shelves.values()]
      .map(({ byAlbum, ...shelf }) => ({ ...shelf, covers: [...byAlbum.values()].sort(byProminence) }))
      .sort(byProminence);
  }

  function originOf([column, row, width, height]: Cell) {
    const x = ((MOSAIC_COLUMNS / 2 - (column - 1)) / width) * 100;
    const y = ((MOSAIC_ROWS / 2 - (row - 1)) / height) * 100;
    return `${x.toFixed(1)}% ${y.toFixed(1)}%`;
  }

  function mosaicOf(songs: RankedSong[]): Tile[] {
    const shelves = shelvesOf(songs);
    const limit = MOSAIC_LAYOUTS.length;
    const seen = new Set<string>();
    const picks: Array<{ cover: Cover; artist: string | null }> = [];
    const depth = Math.max(0, ...shelves.map((shelf) => shelf.covers.length));
    for (let round = 0; round < depth && picks.length < limit; round += 1) {
      for (const shelf of shelves) {
        const cover = shelf.covers[round];
        if (!cover || seen.has(cover.url) || picks.length >= limit) continue;
        seen.add(cover.url);
        picks.push({ cover, artist: round === 0 ? shelf.artist : null });
      }
    }
    if (!picks.length) return [];
    const layout = MOSAIC_LAYOUTS[picks.length - 1];
    return picks.map(({ cover, artist }, index) => {
      const cell = layout[index];
      const [column, row, width, height] = cell;
      return {
        cell,
        url: cover.url,
        tone: cover.tone,
        artist: width * height >= CAPTION_AREA ? artist : null,
        area: `${row} / ${column} / span ${height} / span ${width}`,
        origin: originOf(cell),
      };
    });
  }

  const pad = (rank: number) => String(rank).padStart(2, '0');

  const songCount = (count: number) => countLabel('slide07.songs', { count });

  function posterList(credit: Credit) {
    if (view === 'performers' || (expanded && detailTab === 'performers')) {
      return {
        label: i18n.t('slide07.performersTitle'),
        rows: credit.artists.map(artist => ({
          title: artist.name, detail: artist.songs[0]?.name, trailing: songCount(artist.songs.length),
        })),
      };
    }
    if (expanded && detailTab === 'tracks') {
      return {
        label: i18n.t('slide07.tracksTitle'),
        rows: credit.songs.map(song => ({ title: song.name, detail: song.artistName, leading: pad(song.rank) })),
      };
    }
    if (albumsOpen) {
      return {
        rows: credit.albums.map(album => ({
          title: album.albumName || album.artistName, detail: album.albumName ? album.artistName : undefined,
        })),
      };
    }
    return {
      rows: credits.filter(item => item !== credit).map(item => ({
        title: item.name, trailing: songCount(item.songs.length),
      })),
    };
  }

  usePagePoster('composers', page => {
    if (!focus) return;
    composerPoster(page, {
      name: focus.name,
      stats: posterCaption(songCount(focus.songs.length), countLabel('slide07.performers', { count: focus.artists.length })),
      mosaic: tiles,
      columns: MOSAIC_COLUMNS,
      bands: MOSAIC_ROWS,
      ...posterList(focus),
    });
  });
</script>

<article class="slide">
  <header class="head">
    <h1 class="slogan">{i18n.t('chapter.composers')}</h1>
  </header>

  {#if focus}
    <div class="spotlight">
      <div
        class="liner"
        class:intro={!userChose}
        class:is-credit={view === 'credit'}
        style={`--bloom: ${bloom}`}
      >
        <div class="mosaic" aria-hidden={view === 'credit'} style={`--n: ${tiles.length}`}>
          {#each tiles as tile, index (tile.url)}
            <span
              class="tile"
              style={`grid-area: ${tile.area}; --i: ${index}; --tone: ${tile.tone}; --origin: ${tile.origin}`}
            >
              <img data-artwork-color={tile.tone} src={artworkThumb(tile.url)} alt="" decoding="async" draggable="false" />
              {#if tile.artist}
                <span class="tile-artist" lang={catalogLang(i18n.locale, tile.artist)}>{catalogLabel(tile.artist)}</span>
              {/if}
            </span>
          {/each}
        </div>
        <div class="credit-name" inert={view !== 'credit'}>
          <div class="credit-face">
            {#key focus.name}
              <span class="credit-value" lang={catalogLang(i18n.locale, focus.name)} class:has-quotes={useCornerQuotes}>
                {#if useCornerQuotes}
                  <span class="credit-quote is-open" aria-hidden="true">「</span>
                {/if}
                <span class="credit-label" {@attach node => fitReading(node, i18n.locale, '', 'title', 132)}>{catalogLabel(focus.name)}</span>
                {#if useCornerQuotes}
                  <span class="credit-quote is-close" aria-hidden="true">」</span>
                {/if}
              </span>
            {/key}
            <div class="credit-stats">
              <button
                data-action="credit-tracks"
                type="button"
                class="credit-stat tabular"
                aria-controls={detailId}
                aria-expanded={expanded && detailTab === 'tracks'}
                onclick={(event) => toggleDetail('tracks', event)}
              >
                <span><RollingNumber value={songCount(focus.songs.length)} /></span>
                <span class="stat-caret" class:is-open={expanded && detailTab === 'tracks'} aria-hidden="true"></span>
              </button>
              <button
                data-action="credit-performers"
                type="button"
                class="credit-stat tabular"
                aria-controls={detailId}
                aria-expanded={expanded && detailTab === 'performers'}
                onclick={(event) => toggleDetail('performers', event)}
              >
                <span><RollingNumber value={countLabel('slide07.performers', { count: focus.artists.length })} /></span>
                <span class="stat-caret" class:is-open={expanded && detailTab === 'performers'} aria-hidden="true"></span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="switch">
        <LiquidLensSegmented
          bar="composers"
          options={viewOptions}
          value={view}
          ariaLabel={i18n.t('slide07.switchAria')}
          onChange={(value) => show(value as 'performers' | 'credit')}
        />
      </div>

      <ListExpansion id={detailId} open={expanded}>
        {#if detailTab}
          <div class="detail-shell">
            {#key detailTab + ':' + focus.name}
              <div class="detail-drawer">
                {#if detailTab === 'tracks'}
                  <GlassList
                    items={focus.songs}
                    key={(song) => song.id}
                    name={(song) => song.name}
                    meta={(song) => song.artistName}
                    lang={(song) => catalogLang(i18n.locale, song.name, song.artistName)}
                    label={i18n.t('slide07.tracksTitle')}
                    scroll={focus.songs.length > 4 ? '204px' : undefined}
                    action="song-link"
                    href={(song) => song.appleMusicUrl}
                    header={detailTitle}
                  >
                    {#snippet lead(song)}
                      <img class="detail-art" data-artwork-color={song.artwork.bgColor} src={artworkThumb(song.artwork.url)} alt="" width="34" height="34" loading="lazy" decoding="async" />
                    {/snippet}
                    {#snippet trail(song)}
                      <span class="tabular">#{pad(song.rank)}</span>
                    {/snippet}
                  </GlassList>
                {:else}
                  <GlassList
                    items={focus.artists}
                    key={(artist) => artist.name}
                    name={(artist) => artist.name}
                    meta={(artist) => artist.songs[0]?.name}
                    lang={(artist) => catalogLang(i18n.locale, artist.name, artist.songs[0]?.name)}
                    label={i18n.t('slide07.performersTitle')}
                    ordered={false}
                    scroll={focus.artists.length > 4 ? '204px' : undefined}
                    header={detailTitle}
                  >
                    {#snippet lead(artist)}
                      {#if artist.songs[0]}
                        <img class="detail-art" data-artwork-color={artist.songs[0].artwork.bgColor} src={artworkThumb(artist.songs[0].artwork.url)} alt="" width="34" height="34" loading="lazy" decoding="async" />
                      {/if}
                    {/snippet}
                    {#snippet trail(artist)}
                      <span class="tabular">{songCount(artist.songs.length)}</span>
                    {/snippet}
                  </GlassList>
                {/if}
              </div>
            {/key}
          </div>
        {/if}
      </ListExpansion>
    </div>
  {/if}

  {#if credits.length}
    <div class="roster">
      <GlassList
        items={credits}
        key={(credit) => credit.name}
        name={(credit) => credit.name}
        lang={(credit) => catalogLang(i18n.locale, credit.name)}
        label={i18n.t('chapter.composers')}
        ordered={false}
        expands
        active={(credit) => albumsOpen && credit.name === focus?.name}
        action="credit-select"
        onselect={pick}
      >
        {#snippet trail(credit)}
          <span class="count tabular">{songCount(credit.songs.length)}</span>
          <span class="stat-caret" class:is-open={albumsOpen && credit.name === focus?.name} aria-hidden="true"></span>
        {/snippet}
        {#snippet below(credit)}
          <ul class="albums" aria-label={catalogLabel(credit.name)}>
            {#each credit.albums as album}
              <li>
                <span lang={catalogLang(i18n.locale, album.albumName, album.artistName)}>{catalogLabel(album.albumName || album.artistName)}</span>
                <img
                  data-artwork-color={album.bgColor}
                  src={artworkThumb(album.artworkUrl)}
                  alt=""
                  width="40"
                  height="40"
                  loading="lazy"
                  decoding="async"
                />
              </li>
            {/each}
          </ul>
        {/snippet}
      </GlassList>
    </div>
  {/if}
</article>

{#snippet detailTitle()}
  <p class="detail-title">
    {i18n.t(detailTab === 'tracks' ? 'slide07.tracksTitle' : 'slide07.performersTitle')}
  </p>
{/snippet}

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .head {
    display: flex;
    flex-direction: column;
  }

  .slogan {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: clamp(22px, 6.2vw, 28px);
    line-height: 1.24;
    letter-spacing: -0.01em;
    color: var(--text-primary);
    text-wrap: balance;
  }

  .spotlight {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .liner {
    --handoff: 320ms cubic-bezier(0.4, 0, 0.2, 1);
    position: relative;
    isolation: isolate;
    display: block;
    width: 100%;
    height: 224px;
    border-radius: var(--radius-lg);
    overflow: hidden;
    overflow-anchor: none;
    background: color-mix(in srgb, var(--text-primary) 5%, transparent);
  }

  .mosaic {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    grid-template-rows: repeat(6, minmax(0, 1fr));
    gap: 5px;
  }

  .tile {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border-radius: var(--sleeve-radius);
    background: var(--tone);
    transform: scale(1);
    transform-origin: var(--origin);
    opacity: 1;
    will-change: transform, opacity;
    transition:
      transform 440ms cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i) * 18ms),
      opacity var(--handoff);
  }

  .tile::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.22), transparent 42%);
    pointer-events: none;
  }

  .tile img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    -webkit-user-drag: none;
  }

  .tile-artist {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 1;
    padding: 24px 10px 8px;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.58), transparent);
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.25;
    letter-spacing: 0.01em;
    text-align: left;
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: opacity 240ms ease 260ms;
  }

  .liner.is-credit .tile {
    transform: scale(0.2);
    opacity: 0;
    transition:
      transform 360ms cubic-bezier(0.4, 0, 0.2, 1) calc((var(--n) - 1 - var(--i)) * 18ms),
      opacity var(--handoff);
  }

  .liner.is-credit .tile-artist {
    opacity: 0;
    transition: opacity 140ms ease;
  }

  .credit-name {
    position: absolute;
    inset: 0;
    z-index: 1;
    opacity: 0;
    transform: scale(0.86);
    pointer-events: none;
    transition:
      opacity var(--handoff),
      transform 320ms ease;
  }

  .credit-face {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: 0 22px;
    text-align: center;
    color: var(--text-primary);
  }

  .credit-name::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--bloom) 28%, transparent), transparent);
  }

  .credit-value {
    position: relative;
    display: inline-block;
    max-width: 100%;
    box-sizing: border-box;
    font-family: var(--font-display);
    font-size: clamp(34px, 10vw, 48px);
    line-height: 1.12;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .credit-value.has-quotes {
    padding: 6px 28px;
  }

  .credit-label {
    display: block;
    font-size: var(--reading-size, inherit);
  }

  .credit-quote {
    position: absolute;
    font-family: var(--font-display);
    font-size: 0.62em;
    line-height: 1;
    color: color-mix(in srgb, var(--text-primary) 42%, transparent);
    pointer-events: none;
    user-select: none;
  }

  .credit-quote.is-open {
    top: -2px;
    left: 0;
  }

  .credit-quote.is-close {
    right: 0;
    bottom: -4px;
  }

  .credit-stats {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .credit-stat {
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 7px 6px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.03em;
    color: var(--lg-ink);
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .credit-stat[aria-expanded='true'] {
    color: var(--accent);
  }

  .credit-stat:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .stat-caret {
    width: 6px;
    height: 6px;
    border-right: 1.3px solid currentColor;
    border-bottom: 1.3px solid currentColor;
    transform: translateY(-2px) rotate(45deg);
    transition: transform 180ms var(--ease-editorial);
  }

  .stat-caret.is-open {
    transform: translateY(1px) rotate(225deg);
  }

  .liner.is-credit .credit-name {
    opacity: 1;
    transform: scale(1);
    pointer-events: auto;
    transition:
      opacity var(--handoff),
      transform 400ms var(--ease-editorial);
  }

  .detail-shell {
    margin-top: 14px;
  }

  @media (prefers-reduced-motion: no-preference) {
    .intro .tile {
      animation: tile-in 320ms var(--ease-editorial) calc(var(--i) * 45ms) backwards;
    }

    .credit-value,
    .detail-drawer {
      animation: selection-in 200ms var(--ease-editorial);
    }
  }

  @keyframes selection-in {
    from {
      opacity: 0.68;
      transform: translateY(3px);
    }
  }

  .detail-title {
    margin: 0;
    padding: 14px 16px 2px;
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }

  .detail-art {
    display: block;
    width: 34px;
    height: 34px;
    border-radius: var(--sleeve-radius);
    object-fit: cover;
  }

  @keyframes tile-in {
    from {
      clip-path: inset(0 0 100% 0);
    }
    to {
      clip-path: inset(0 0 0 0);
    }
  }

  .switch {
    display: flex;
    justify-content: center;
    margin-top: 16px;
    font-family: var(--font-ui);
  }

  .roster {
    min-width: 0;
  }

  .count {
    white-space: nowrap;
  }

  .albums {
    margin: 0;
    padding: 0 10px 10px;
    list-style: none;
  }

  .albums li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 40px;
    align-items: center;
    gap: 16px;
    padding-block: 4px;
    font: 13px/1.4 var(--font-ui);
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  .albums img {
    display: block;
    border-radius: 4px;
    object-fit: cover;
    box-shadow: 0 2px 6px -2px rgb(0 0 0 / 30%);
  }

  @media (prefers-reduced-motion: reduce) {
    .tile,
    .tile-artist,
    .credit-name,
    .liner.is-credit .tile,
    .liner.is-credit .tile-artist,
    .liner.is-credit .credit-name,
    .stat-caret {
      animation: none;
      transition: none;
    }
  }

  @media (min-width: 720px) {
    .slide {
      grid-template-rows: auto 1fr;
    }

    .head {
      align-self: end;
    }

    .spotlight {
      align-self: start;
    }

    .roster {
      grid-area: 1 / 2 / 3 / 3;
      align-self: center;
    }
  }
</style>
