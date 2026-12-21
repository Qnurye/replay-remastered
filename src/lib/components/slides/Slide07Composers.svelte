<script lang="ts" module>
  import { i18n } from '../../i18n/store.svelte';
  import { catalogLang } from '../../i18n/catalog-language';
  import type { MessageKey } from '../../i18n';

  export function countLabel(key: MessageKey, params: Record<string, number>): string {
    const text = i18n.t(key, params);
    const value = Object.values(params)[0];
    return i18n.locale === 'en' && value === 1 ? text.replace(/(\w+)s\b/, '$1') : text;
  }
</script>

<script lang="ts">
  import type { PortraitComposerAlbum, RankedSong, ReplayReport, SlidePalette } from '../../types';
  import { observeReducedMotion } from '../../motion/transition';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { autoHeight, reveal, swapIn, swapOut } from '../../motion/auto-height';
  import { buildSlidePalette, normalizeHex } from '../../color';
  import { fitReading } from '../../ui/reading-layout';
  import { liquidGlass } from '../../ui/liquid-glass';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
    onTintOverride?: (palette: SlidePalette | null) => void;
  }

  let { report, onTintOverride }: Props = $props();

  const FOLD_DELAY = 480;
  const MORPH_MS = 760;
  const ROW_LIMIT = 6;
  const STACK_LIMIT = 4;
  const STACK_ANGLES = ['-3deg', '2deg', '-1.5deg', '2.5deg'];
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

  let reducedMotion = $state(false);
  let view = $state<'performers' | 'credit'>('performers');
  let introFolded = $state(false);
  let userChose = $state(false);
  let focusName = $state<string | null>(null);
  let detailTab = $state<'tracks' | 'performers'>('tracks');
  let detailOpen = $state(false);
  const expanded = $derived(view === 'credit' && detailOpen);

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  const canonical = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);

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
    const resolve = (ranks: number[]) => ranks.map((rank) => trackAt(report, rank)).filter((song): song is RankedSong => !!song);
    if (report.portrait.credits.length) {
      return report.portrait.credits.slice(0, ROW_LIMIT).map((credit) => {
        const songs = resolve(credit.ranks);
        return {
          name: credit.name,
          songs,
          artists: credit.artists.map((artist) => ({ name: artist.name, songs: resolve(artist.ranks) })),
          albums: credit.albums.length ? credit.albums : albumsFrom(songs),
        };
      });
    }
    return report.composers.items
      .map((item) => {
        const key = canonical(item.name);
        const songs = tracks.filter((song) =>
          (song.composerName ?? '').normalize('NFKC').split(/[&,、;]/).some((part) => canonical(part) === key),
        );
        const byArtist = new Map<string, { name: string; songs: RankedSong[] }>();
        for (const song of songs) {
          const entry = byArtist.get(canonical(song.artistName)) ?? { name: song.artistName, songs: [] };
          entry.songs.push(song);
          byArtist.set(canonical(song.artistName), entry);
        }
        const artists = [...byArtist.values()].sort((a, b) => b.songs.length - a.songs.length || a.songs[0].rank - b.songs[0].rank);
        return { name: item.name, songs, artists, albums: albumsFrom(songs) };
      })
      .filter((credit) => credit.songs.length > 0)
      .sort(
        (a, b) =>
          b.songs.length - a.songs.length ||
          b.artists.length - a.artists.length ||
          (a.songs[0]?.rank ?? Infinity) - (b.songs[0]?.rank ?? Infinity),
      )
      .slice(0, ROW_LIMIT);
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
    if (credit.name === focus?.name) return;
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
        url: cover.url,
        tone: cover.tone,
        artist: width * height >= CAPTION_AREA ? artist : null,
        area: `${row} / ${column} / span ${height} / span ${width}`,
        origin: originOf(cell),
      };
    });
  }

  const albumTitle = (name: string) => i18n.quote(name);

  const albumLine = (credit: Credit, limit: number) =>
    credit.albums
      .slice(0, limit)
      .map((album) => albumTitle(album.albumName))
      .join(i18n.isZh ? ' ' : ', ');

  const pad = (rank: number) => String(rank).padStart(2, '0');
</script>

<article class="slide">
  <header class="head">
    <h1 class="slogan">{i18n.t('slide07.kicker')}</h1>
  </header>

  {#if focus}
    <div class="spotlight">
      <div
        class="liner"
        class:is-credit={view === 'credit'}
        style={`--bloom: ${bloom}`}
      >
        {#key focus.name}
          <div class="mosaic" aria-hidden={view === 'credit'} style={`--n: ${tiles.length}`}>
            {#each tiles as tile, index (tile.url)}
              <span
                class="tile"
                style={`grid-area: ${tile.area}; --i: ${index}; --tone: ${tile.tone}; --origin: ${tile.origin}`}
              >
                <img data-artwork-color={tile.tone} src={tile.url} alt="" decoding="async" draggable="false" />
                {#if tile.artist}
                  <span class="tile-artist" lang={catalogLang(i18n.locale, tile.artist)}>{tile.artist}</span>
                {/if}
              </span>
            {/each}
          </div>
        {/key}
        <div class="credit-name" inert={view !== 'credit'}>
          <span class="credit-value" lang={catalogLang(i18n.locale, focus.name)} class:has-quotes={useCornerQuotes}>
            {#if useCornerQuotes}
              <span class="credit-quote is-open" aria-hidden="true">「</span>
            {/if}
            <span class="credit-label" {@attach node => fitReading(node, i18n.locale, '', 'title', 132)}>{focus.name}</span>
            {#if useCornerQuotes}
              <span class="credit-quote is-close" aria-hidden="true">」</span>
            {/if}
          </span>
          <div class="credit-pills">
            <button
              data-action="credit-tracks"
              type="button"
              class="credit-pill tabular"
              class:is-selected={expanded && detailTab === 'tracks'}
              aria-expanded={expanded && detailTab === 'tracks'}
              onclick={(event) => toggleDetail('tracks', event)}
            >
              <span>{countLabel('slide07.songs', { count: focus.songs.length })}</span>
              <span class="pill-caret" class:is-open={expanded && detailTab === 'tracks'} aria-hidden="true"></span>
            </button>
            <button
              data-action="credit-performers"
              type="button"
              class="credit-pill tabular"
              class:is-selected={expanded && detailTab === 'performers'}
              aria-expanded={expanded && detailTab === 'performers'}
              onclick={(event) => toggleDetail('performers', event)}
            >
              <span>{countLabel('slide07.performers', { count: focus.artists.length })}</span>
              <span class="pill-caret" class:is-open={expanded && detailTab === 'performers'} aria-hidden="true"></span>
            </button>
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

      {#if expanded}
        <div class="detail-shell" transition:reveal>
          <div {@attach autoHeight()}>
            <div class="detail-content">
              {#key detailTab + ':' + focus.name}
                <section
                  class="detail-drawer"
                  aria-label={i18n.t(detailTab === 'tracks' ? 'slide07.tracksTitle' : 'slide07.performersTitle')}
                  in:swapIn
                  out:swapOut
                  use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}
                >
                  <p class="detail-title">
                    {i18n.t(detailTab === 'tracks' ? 'slide07.tracksTitle' : 'slide07.performersTitle')}
                  </p>
                  {#if detailTab === 'tracks'}
                    <ol class="detail-list" class:is-scrollable={focus.songs.length > 4}>
                      {#each focus.songs as song (song.id)}
                        <li>
                          <a data-action="song-link" class="detail-row" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
                            <img class="detail-art" data-artwork-color={song.artwork.bgColor} src={song.artwork.url} alt="" width="34" height="34" loading="lazy" decoding="async" />
                            <span class="detail-copy" lang={catalogLang(i18n.locale, song.name, song.artistName)}>
                              <span class="detail-name">{song.name}</span>
                              <span class="detail-meta">{song.artistName}</span>
                            </span>
                            <span class="detail-badge tabular">#{pad(song.rank)}</span>
                          </a>
                        </li>
                      {/each}
                    </ol>
                  {:else}
                    <ul class="detail-list" class:is-scrollable={focus.artists.length > 4}>
                      {#each focus.artists as artist (artist.name)}
                        {@const sample = artist.songs[0]}
                        <li class="detail-row is-static">
                          {#if sample}
                            <img class="detail-art" data-artwork-color={sample.artwork.bgColor} src={sample.artwork.url} alt="" width="34" height="34" loading="lazy" decoding="async" />
                          {/if}
                          <span class="detail-copy" lang={catalogLang(i18n.locale, artist.name, sample?.name)}>
                            <span class="detail-name">{artist.name}</span>
                            {#if sample}
                              <span class="detail-meta">{sample.name}</span>
                            {/if}
                          </span>
                          <span class="detail-badge tabular">{countLabel('slide07.songs', { count: artist.songs.length })}</span>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </section>
              {/key}
            </div>
          </div>
        </div>
      {/if}
    </div>
  {/if}

  {#if credits.length}
    <ul class="roster" aria-label={i18n.t('chapter.composers')}>
      {#each credits as credit (credit.name)}
        {@const albums = credit.albums.slice(0, STACK_LIMIT)}
        {@const active = credit.name === focus?.name}
        <li>
          <button
            data-action="credit-select"
            type="button"
            class="row"
            class:is-active={active}
            aria-pressed={active}
            aria-label={`${credit.name}, ${countLabel('slide07.songs', { count: credit.songs.length })}`}
            onclick={() => pick(credit)}
            use:liquidGlass={{ variant: 'card', radius: 18, tint: 18, blur: 8 }}
          >
            <span class="who" lang={catalogLang(i18n.locale, credit.name)}>
              <span class="who-name">{credit.name}</span>
              {#if credit.albums.length && !active}
                <span class="who-albums" transition:reveal>{albumLine(credit, 2)}</span>
              {/if}
            </span>
            <span class="count tabular">{countLabel('slide07.songs', { count: credit.songs.length })}</span>
            <span class="stack" style={`--n: ${albums.length}`} aria-hidden="true">
              {#each albums as album, index (`${album.albumName}-${album.artistName}`)}
                <span
                  class="sleeve"
                  style={`--i: ${index}; --r: ${STACK_ANGLES[index % STACK_ANGLES.length]}; --tone: ${album.bgColor}`}
                >
                  <img data-artwork-color={album.bgColor} src={album.artworkUrl} alt="" width="36" height="36" loading="lazy" decoding="async" />
                </span>
              {/each}
            </span>
            {#if active && credit.albums.length}
              <span class="row-albums" transition:reveal>
                <span class="row-albums-text" {@attach node => fitReading(node, i18n.locale, '', 'caption')}>{albumLine(credit, credit.albums.length)}</span>
              </span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</article>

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
    position: relative;
    isolation: isolate;
    display: block;
    width: 100%;
    height: 224px;
    border-radius: 20px;
    overflow: hidden;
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
    animation: tile-in 320ms var(--ease-editorial) backwards;
    animation-delay: calc(var(--i) * 45ms);
    transition:
      transform 560ms cubic-bezier(0.16, 1, 0.3, 1) calc(180ms + var(--i) * 28ms),
      opacity 320ms ease calc(180ms + var(--i) * 28ms);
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
      opacity 300ms cubic-bezier(0.4, 0, 0.2, 1) calc(40ms + (var(--n) - 1 - var(--i)) * 18ms);
  }

  .liner.is-credit .tile-artist {
    opacity: 0;
    transition: opacity 140ms ease;
  }

  .credit-name {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: 0 22px;
    text-align: center;
    color: var(--text-primary);
    opacity: 0;
    transform: scale(0.86);
    pointer-events: none;
    transition:
      opacity 220ms ease,
      transform 220ms ease;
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

  .credit-pills {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .credit-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 12%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.03em;
    color: var(--text-primary);
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 160ms ease, color 160ms ease, transform 140ms ease;
  }

  .credit-pill:hover {
    background: color-mix(in srgb, var(--text-primary) 18%, transparent);
  }

  .credit-pill.is-selected {
    background: var(--text-primary);
    color: var(--bg);
  }

  .pill-caret {
    width: 6px;
    height: 6px;
    border-right: 1.3px solid currentColor;
    border-bottom: 1.3px solid currentColor;
    transform: translateY(-2px) rotate(45deg);
    transition: transform 180ms var(--ease-editorial);
  }

  .pill-caret.is-open {
    transform: translateY(1px) rotate(225deg);
  }

  .liner.is-credit .credit-name {
    opacity: 1;
    transform: scale(1);
    pointer-events: auto;
    transition:
      opacity 400ms var(--ease-editorial) 280ms,
      transform 400ms cubic-bezier(0.16, 1, 0.3, 1) 280ms;
  }

  .detail-shell {
    margin-top: 14px;
  }

  .detail-content {
    position: relative;
  }

  .detail-drawer {
    display: grid;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 18px;
  }

  .detail-title {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }

  .detail-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 204px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .detail-list.is-scrollable {
    padding-bottom: 14px;
    -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 18px), transparent 100%);
    mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 18px), transparent 100%);
  }

  .detail-list::-webkit-scrollbar {
    display: none;
  }

  .detail-row {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px;
    padding: 5px 4px;
    border-radius: 10px;
    color: var(--text-primary);
    font-family: var(--font-ui);
  }

  a.detail-row:hover {
    background: color-mix(in srgb, var(--text-primary) 7%, transparent);
  }

  .detail-art {
    width: 34px;
    height: 34px;
    border-radius: var(--sleeve-radius);
    object-fit: cover;
  }

  .detail-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .detail-name {
    font-size: 13px;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }

  .detail-meta {
    font-size: 11px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .detail-badge {
    font-size: 11px;
    color: var(--text-secondary);
    white-space: nowrap;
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
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
  }

  .row {
    --glass-press-scale: 1.015;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto clamp(74px, 22vw, 112px);
    align-items: center;
    gap: 0 12px;
    width: 100%;
    min-height: 62px;
    padding: 10px 12px 10px 16px;
    border: 0;
    border-radius: 18px;
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .row.is-active {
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

  :global([data-surface='light']) .row.is-active {
    --glass-fill: rgba(255, 255, 255, 0.56);
  }

  .who {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .who-name {
    font-size: 15px;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .who-albums {
    display: block;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    margin-top: 3px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .row-albums {
    grid-column: 1 / -1;
    display: block;
    margin-top: 10px;
  }

  .row-albums-text {
    display: block;
    font-size: 12px;
    line-height: 1.55;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  .count {
    justify-self: end;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .stack {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 44px;
    padding-right: 4px;
  }

  .sleeve {
    position: relative;
    z-index: calc(10 - var(--i));
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    margin-left: -12px;
    border: 0;
    border-radius: var(--sleeve-radius);
    background: var(--tone);
    box-shadow: 0 4px 10px -2px rgba(0, 0, 0, 0.36);
    transform: rotate(var(--r));
    transition: transform 280ms var(--ease-editorial);
  }

  .sleeve:first-child {
    margin-left: 0;
  }

  .sleeve img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    object-fit: cover;
  }

  .row:hover .sleeve,
  .row:active .sleeve,
  .row.is-active .sleeve {
    transform: translateX(calc((var(--i) - var(--n) + 1) * 3px)) translateY(-2px) rotate(calc(var(--r) * 1.6));
  }

  @media (prefers-reduced-motion: no-preference) {
    .sleeve {
      will-change: transform;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tile,
    .tile-artist,
    .credit-name,
    .liner.is-credit .tile,
    .liner.is-credit .tile-artist,
    .liner.is-credit .credit-name,
    .sleeve {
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
