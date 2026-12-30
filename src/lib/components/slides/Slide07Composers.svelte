<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { catalogLabel } from '../../copy/display-text';
  import RollingNumber from '../../ui/RollingNumber.svelte';
  import { artworkThumb } from '../../api/apple-artwork';
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import { alignSerifTitle } from '../../styles/align-serif-title';
  import { countLabel } from '../../i18n/count-label';
  import { creditLine, creditPhrases, type CreditDetail } from '../../i18n/credit-line';
  import { canonical, nameKey, original } from '../../catalog-name';
  import type { PortraitComposerAlbum, RankedSong, ReplayReport, SlideTintHandler } from '../../types';
  import { observeReducedMotion } from '../../motion/transition';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { fitReading } from '../../ui/reading-layout';
  import ListExpansion from '../../ui/ListExpansion.svelte';
  import GlassList from '../../ui/GlassList.svelte';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { usePagePoster } from '../../poster/page';
  import { composerPoster } from '../../poster/pages/composers';
  import { trackAt } from '../../report-tracks';

  interface Props {
    report: ReplayReport;
    onTintOverride?: SlideTintHandler;
  }

  let { report, onTintOverride }: Props = $props();

  const FOLD_DELAY = 480;
  const MORPH_MS = 600;
  const ROW_LIMIT = 6;
  const MOSAIC_COLUMNS = 12;
  const MOSAIC_ROWS = 6;
  const CAPTION_AREA = 10;
  const LIST_ROWS = 5;
  const LIST_HEIGHT = '262px';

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
    key: string;
    name: string;
    songs: RankedSong[];
    artists: Array<{ key: string; name: string; songs: RankedSong[] }>;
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
  let focusKey = $state<string | null>(null);
  let albumsOpen = $state(true);
  let detailTab = $state<CreditDetail | null>(null);
  let detailOpen = $state(false);
  let performerKey = $state<string | null>(null);
  const opened = new SvelteSet<string>();

  const library = $derived(report.library);

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  function albumsFrom(songs: RankedSong[]): PortraitComposerAlbum[] {
    const seen = new Map<string, PortraitComposerAlbum>();
    const titled = songs.filter((song) => nameKey(song.albumName));
    for (const song of titled.length ? titled : songs) {
      const key = `${canonical(original(song).albumName)}\u0000${canonical(original(song).artistName)}`;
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
    const resolve = (ranks: number[]) => ranks.map((rank) => trackAt(library, rank)).filter((song): song is RankedSong => !!song);
    return library.credits.slice(0, ROW_LIMIT).map((credit) => {
      const songs = resolve(credit.ranks);
      return {
        key: credit.key ?? credit.name,
        name: credit.name,
        songs,
        artists: credit.artists.map((artist) => ({ key: String(artist.ranks[0]), name: artist.name, songs: resolve(artist.ranks) })),
        albums: albumsFrom(songs),
      };
    });
  });

  const lead = $derived<Credit | undefined>(credits[0]);
  const focus = $derived<Credit | undefined>(credits.find((credit) => credit.key === focusKey) ?? lead);
  const phrases = $derived(focus ? creditPhrases(focus.songs.length, focus.artists.length, i18n.locale) : []);
  const expanded = $derived(view === 'credit' && detailOpen && phrases.some((phrase) => phrase.detail === detailTab));
  const tiles = $derived(focus ? mosaicOf(focus.songs) : []);

  const bloom = $derived(normalizeHex(focus?.albums[0]?.bgColor ?? focus?.songs[0]?.artwork.bgColor ?? '#8a7f72'));
  const useCornerQuotes = $derived(i18n.locale === 'zh' || i18n.locale === 'zh-TW' || i18n.locale === 'ja');

  $effect(() => {
    const song = focus?.songs[0];
    if (song) onTintOverride?.(buildSlidePalette(song.artwork), song);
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

  const openKey = (composer: string, performer = '') => `${composer}\u0000${performer}`;

  function pick(credit: Credit) {
    opened.add(openKey(credit.key));
    const changed = credit.key !== focus?.key;
    albumsOpen = changed || !albumsOpen;
    if (changed) performerKey = null;
    userChose = true;
    introFolded = true;
    focusKey = credit.key;
  }

  function toggleDetail(tab: CreditDetail, event: MouseEvent) {
    event.stopPropagation();
    detailOpen = !detailOpen || detailTab !== tab;
    detailTab = tab;
    performerKey = null;
  }

  function pickPerformer(composer: string, performer: string) {
    opened.add(openKey(composer, performer));
    performerKey = performer === performerKey ? null : performer;
  }

  function rankLabel({ appleRank }: RankedSong) {
    return appleRank === undefined ? undefined : i18n.t('slide07.rank', { rank: appleRank });
  }

  const listHeight = (rows: number) => rows > LIST_ROWS ? LIST_HEIGHT : undefined;

  function scrollRegion(node: HTMLElement) {
    node.tabIndex = 0;
    const scroll = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) event.stopPropagation();
    };
    node.addEventListener('keydown', scroll);
    return () => {
      node.removeAttribute('tabindex');
      node.removeEventListener('keydown', scroll);
    };
  }

  function shelvesOf(songs: RankedSong[]): Shelf[] {
    const shelves = new Map<string, Shelf & { byAlbum: Map<string, Cover> }>();
    for (const song of songs) {
      const artistKey = canonical(original(song).artistName);
      const shelf = shelves.get(artistKey) ?? {
        artist: song.artistName,
        count: 0,
        rank: song.rank,
        covers: [],
        byAlbum: new Map<string, Cover>(),
      };
      shelf.count += 1;
      shelf.rank = Math.min(shelf.rank, song.rank);
      const albumKey = canonical(original(song).albumName) || song.artwork.url;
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
        rows: credit.songs.map(song => ({ title: song.name, detail: song.artistName, trailing: rankLabel(song) })),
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
      stats: creditLine(focus.songs.length, focus.artists.length, i18n.locale),
      mosaic: tiles,
      columns: MOSAIC_COLUMNS,
      bands: MOSAIC_ROWS,
      ...posterList(focus),
    });
  });
</script>

<article class="slide" class:is-credit={view === 'credit'} style:--bloom={bloom}>
  <header class="head">
    <h1 class="report-lead">{i18n.t('chapter.composers')}</h1>
  </header>

  {#if focus}
    <div class="spotlight">
      <div class="plate">
        <div class="liner" class:intro={!userChose}>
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
                {@const name = catalogLabel(focus.name)}
                <span
                  class="credit-value report-result"
                  lang={catalogLang(i18n.locale, focus.name)}
                  class:has-quotes={useCornerQuotes}
                  {@attach alignSerifTitle(useCornerQuotes ? `「${name}」` : name)}
                >
                  {#if useCornerQuotes}
                    <span class="credit-quote is-open" aria-hidden="true">「</span>
                  {/if}
                  <span class="credit-label" {@attach node => fitReading(node, i18n.locale, '', 'title', 132)}>{name}</span>
                  {#if useCornerQuotes}
                    <span class="credit-quote is-close" aria-hidden="true">」</span>
                  {/if}
                </span>
              {/key}
              <p class="credit-line">
                {#each phrases as { text, detail }}
                  {#if detail}
                    <button
                      data-action={detail === 'tracks' ? 'credit-tracks' : 'credit-performers'}
                      type="button"
                      class="credit-stat tabular"
                      aria-controls={detailId}
                      aria-expanded={expanded && detailTab === detail}
                      onclick={(event) => toggleDetail(detail, event)}
                    >
                      <RollingNumber value={text} />
                      <span class="stat-caret" class:is-open={expanded && detailTab === detail} aria-hidden="true"></span>
                    </button>
                  {:else}
                    {text}
                  {/if}
                {/each}
              </p>
            </div>
          </div>
        </div>

        <ListExpansion id={detailId} open={expanded}>
          {#if focus && detailTab}
            {#key detailTab + ':' + focus.name}
              <div class="detail-drawer" data-interactive>
                {#if detailTab === 'tracks'}
                  {@render tracks(focus.songs, (song) => song.artistName, i18n.t('slide07.tracksTitle'), listHeight(focus.songs.length))}
                {:else}
                  <GlassList
                    plain
                    items={focus.artists}
                    key={(artist) => artist.key}
                    name={(artist) => artist.name}
                    meta={(artist) => artist.songs[0]?.name}
                    lang={(artist) => catalogLang(i18n.locale, artist.name, artist.songs[0]?.name)}
                    label={i18n.t('slide07.performersTitle')}
                    ordered={false}
                    scroll={listHeight(focus.artists.length + focus.songs.length)}
                    expands
                    active={(artist) => artist.key === performerKey}
                    action="artist-select"
                    onselect={(artist) => pickPerformer(focus.key, artist.key)}
                  >
                    {#snippet lead(artist)}
                      {#if artist.songs[0]}
                        {@render cover(artist.songs[0])}
                      {/if}
                    {/snippet}
                    {#snippet trail(artist)}
                      <span class="count tabular">{songCount(artist.songs.length)}</span>
                      <span class="stat-caret" class:is-open={artist.key === performerKey} aria-hidden="true"></span>
                    {/snippet}
                    {#snippet below(artist)}
                      {#if opened.has(openKey(focus.key, artist.key))}
                        {@render tracks(artist.songs, (song) => song.albumName, artist.name)}
                      {/if}
                    {/snippet}
                  </GlassList>
                {/if}
              </div>
            {/key}
          {/if}
        </ListExpansion>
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
    </div>
  {/if}

  {#if credits.length}
    <div class="roster">
      <GlassList
        items={credits}
        key={(credit) => credit.key}
        name={(credit) => credit.name}
        lang={(credit) => catalogLang(i18n.locale, credit.name)}
        label={i18n.t('chapter.composers')}
        ordered={false}
        expands
        active={(credit) => albumsOpen && credit.key === focus?.key}
        action="credit-select"
        onselect={pick}
      >
        {#snippet trail(credit)}
          <span class="count tabular" class:is-folded={view === 'credit' && albumsOpen && credit.key === focus?.key}>{songCount(credit.songs.length)}</span>
          <span class="stat-caret" class:is-open={albumsOpen && credit.key === focus?.key} aria-hidden="true"></span>
        {/snippet}
        {#snippet below(credit)}
          {#if credit.key === focus?.key || opened.has(openKey(credit.key))}
            <ul
              class="albums"
              class:is-scroll={credit.albums.length > LIST_ROWS}
              aria-label={catalogLabel(credit.name)}
              {@attach credit.albums.length > LIST_ROWS && scrollRegion}
            >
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
          {/if}
        {/snippet}
      </GlassList>
    </div>
  {/if}
</article>

{#snippet cover({ artwork }: RankedSong)}
  <img class="detail-art" data-artwork-color={artwork.bgColor} src={artworkThumb(artwork.url)} alt="" width="34" height="34" loading="lazy" decoding="async" />
{/snippet}

{#snippet tracks(songs: RankedSong[], meta: (song: RankedSong) => string, label: string, scroll?: string)}
  <GlassList
    plain
    items={songs}
    key={(song) => String(song.rank)}
    name={(song) => song.name}
    {meta}
    lang={(song) => catalogLang(i18n.locale, song.name, meta(song))}
    {label}
    {scroll}
    action="song-link"
    href={(song) => song.appleMusicUrl}
    lead={cover}
  >
    {#snippet trail(song)}
      <span class="rank">{rankLabel(song)}</span>
    {/snippet}
  </GlassList>
{/snippet}

<style>
  .slide {
    --credit-bloom: radial-gradient(closest-side, color-mix(in srgb, var(--bloom) 28%, transparent), transparent);
    --credit-tint: color-mix(in srgb, var(--text-primary) 5%, transparent);
    --handoff: 320ms cubic-bezier(0.4, 0, 0.2, 1);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .head {
    display: flex;
    flex-direction: column;
  }

  .spotlight {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .plate {
    border-radius: var(--radius-lg);
    overflow: hidden;
    overflow-anchor: none;
    background: var(--credit-tint);
  }

  .liner {
    position: relative;
    isolation: isolate;
    height: 224px;
    overflow: hidden;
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

  .is-credit .tile {
    transform: scale(0.2);
    opacity: 0;
    transition:
      transform 360ms cubic-bezier(0.4, 0, 0.2, 1) calc((var(--n) - 1 - var(--i)) * 18ms),
      opacity var(--handoff);
  }

  .is-credit .tile-artist {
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
    background: var(--credit-bloom);
  }

  .credit-value {
    position: relative;
    display: inline-block;
    max-width: 100%;
    box-sizing: border-box;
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
    font-size: 0.42em;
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

  .credit-line {
    isolation: isolate;
    max-width: 100%;
    margin: 0;
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 26px;
    color: var(--text-secondary);
    text-wrap: balance;
  }

  .credit-stat {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0 4px 0 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: none;
    font: inherit;
    font-weight: 600;
    color: var(--lg-ink);
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .credit-stat::after {
    content: '';
    position: absolute;
    inset: -9px -4px;
    z-index: -1;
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

  .is-credit .credit-name {
    opacity: 1;
    transform: scale(1);
    pointer-events: auto;
    transition:
      opacity var(--handoff),
      transform 400ms var(--ease-editorial);
  }

  .detail-drawer {
    --glass-row-active: var(--credit-tint);
    --text-primary: var(--lg-ink);
    --text-secondary: color-mix(in srgb, var(--lg-ink) 94%, var(--lg-base));
    --text-muted: color-mix(in srgb, var(--lg-ink) 88%, var(--lg-base));
    color: var(--text-primary);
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
    --row-fold: 56px;
    min-width: 0;
  }

  .is-credit .roster {
    --glass-row-active: var(--credit-bloom), var(--credit-tint);
  }

  .roster :global(.main) {
    transition: min-height 240ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .roster :global(.below) {
    transition: margin-top 240ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .roster :global(.name),
  .roster .count {
    transition: opacity 120ms ease;
  }

  .is-credit .roster :global(.is-active > .main) {
    z-index: 1;
    min-height: var(--row-fold);
  }

  .is-credit .roster :global(.is-active > .below) {
    margin-top: calc(-1 * var(--row-fold));
  }

  .is-credit .roster :global(.is-active .name),
  .roster .count.is-folded {
    opacity: 0;
  }

  .count,
  .rank {
    white-space: nowrap;
  }

  .rank {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  .albums {
    margin: 0;
    padding: 4px 10px 10px;
    list-style: none;
    transition: padding 240ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .is-credit .albums {
    padding-inline-end: 32px;
  }

  .albums.is-scroll {
    max-height: 270px;
    padding-bottom: 18px;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    mask-image: linear-gradient(to bottom, #000 calc(100% - 18px), transparent);
  }

  .albums:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
    border-radius: var(--radius-sm);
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
    .is-credit .tile,
    .is-credit .tile-artist,
    .is-credit .credit-name,
    .stat-caret,
    .albums,
    .roster .count,
    .roster :global(:is(.main, .below, .name)) {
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
