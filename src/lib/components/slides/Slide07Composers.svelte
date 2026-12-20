<script lang="ts" module>
  import { i18n } from '../../i18n/store.svelte';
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

  interface Credit {
    name: string;
    songs: RankedSong[];
    artists: Array<{ name: string; songs: RankedSong[] }>;
    albums: PortraitComposerAlbum[];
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
  let detailTab = $state<'tracks' | 'performers' | null>(null);
  let drawer = $state<{ tab: 'tracks' | 'performers'; credit: Credit } | null>(null);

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
  const slices = $derived(focus ? focus.artists.slice(0, 3).map((artist) => ({ name: artist.name, song: artist.songs[0] })) : []);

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
    if (view !== 'credit') detailTab = null;
    if (reducedMotion) return;
    const release = acquireProMotionBoost();
    const timer = setTimeout(release, MORPH_MS);
    return () => {
      clearTimeout(timer);
      release();
    };
  });

  function show(next: 'performers' | 'credit') {
    userChose = true;
    introFolded = true;
    view = next;
  }

  function pick(credit: Credit) {
    if (credit.name === focus?.name) return;
    userChose = true;
    introFolded = true;
    focusName = credit.name;
    detailTab = null;
  }

  function toggleDetail(tab: 'tracks' | 'performers', event: MouseEvent) {
    event.stopPropagation();
    detailTab = detailTab === tab ? null : tab;
    if (detailTab && focus) drawer = { tab: detailTab, credit: focus };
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
    {#key focus.name}
      <div
        class="liner"
        class:is-credit={view === 'credit'}
        style={`--bloom: ${bloom}`}
      >
        {#each slices as slice, index (slice.name)}
          <span class="slice" style={`--i: ${index}; --n: ${slices.length}`}>
            {#if slice.song}
              <img src={slice.song.artwork.url} alt="" decoding="async" />
            {/if}
            <span class="slice-artist">{slice.name}</span>
          </span>
        {/each}
        <span class="meridian" aria-hidden="true"></span>
        <div class="credit-name">
          <span class="credit-value" class:has-quotes={useCornerQuotes}>
            {#if useCornerQuotes}
              <span class="credit-quote is-open" aria-hidden="true">「</span>
            {/if}
            <span class="credit-label">{focus.name}</span>
            {#if useCornerQuotes}
              <span class="credit-quote is-close" aria-hidden="true">」</span>
            {/if}
          </span>
          <div class="credit-pills">
            <button
              type="button"
              class="credit-pill tabular"
              class:is-selected={detailTab === 'tracks'}
              aria-expanded={detailTab === 'tracks'}
              onclick={(event) => toggleDetail('tracks', event)}
            >
              <span>{countLabel('slide07.songs', { count: focus.songs.length })}</span>
              <span class="pill-caret" class:is-open={detailTab === 'tracks'} aria-hidden="true"></span>
            </button>
            <button
              type="button"
              class="credit-pill tabular"
              class:is-selected={detailTab === 'performers'}
              aria-expanded={detailTab === 'performers'}
              onclick={(event) => toggleDetail('performers', event)}
            >
              <span>{countLabel('slide07.performers', { count: focus.artists.length })}</span>
              <span class="pill-caret" class:is-open={detailTab === 'performers'} aria-hidden="true"></span>
            </button>
          </div>
        </div>
      </div>
    {/key}

    {#if view === 'credit' && detailTab && drawer}
      <div class="detail-shell" transition:reveal {@attach autoHeight()}>
        <section class="detail-drawer" aria-label={i18n.t(drawer.tab === 'tracks' ? 'slide07.tracksTitle' : 'slide07.performersTitle')}>
          {#key drawer.tab}
            <div class="detail-pane" in:swapIn out:swapOut>
              <p class="detail-title">
                {i18n.t(drawer.tab === 'tracks' ? 'slide07.tracksTitle' : 'slide07.performersTitle')}
              </p>
              {#if drawer.tab === 'tracks'}
                <ol class="detail-list">
                  {#each drawer.credit.songs as song (song.id)}
                    <li>
                      <a class="detail-row" href={song.appleMusicUrl} target="_blank" rel="noopener noreferrer">
                        <img class="detail-art" src={song.artwork.url} alt="" width="34" height="34" loading="lazy" decoding="async" />
                        <span class="detail-copy">
                          <span class="detail-name">{song.name}</span>
                          <span class="detail-meta">{song.artistName}</span>
                        </span>
                        <span class="detail-badge tabular">#{pad(song.rank)}</span>
                      </a>
                    </li>
                  {/each}
                </ol>
              {:else}
                <ul class="detail-list">
                  {#each drawer.credit.artists as artist (artist.name)}
                    {@const sample = artist.songs[0]}
                    <li class="detail-row is-static">
                      {#if sample}
                        <img class="detail-art" src={sample.artwork.url} alt="" width="34" height="34" loading="lazy" decoding="async" />
                      {/if}
                      <span class="detail-copy">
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
            </div>
          {/key}
        </section>
      </div>
    {/if}

    <div class="switch">
      <LiquidLensSegmented
        options={viewOptions}
        value={view}
        ariaLabel={i18n.t('slide07.switchAria')}
        onChange={(value) => show(value as 'performers' | 'credit')}
      />
    </div>
  {/if}

  {#if credits.length}
    <ul class="roster" aria-label={i18n.t('chapter.composers')}>
      {#each credits as credit (credit.name)}
        {@const albums = credit.albums.slice(0, STACK_LIMIT)}
        {@const active = credit.name === focus?.name}
        <li>
          <button
            type="button"
            class="row"
            class:is-active={active}
            aria-pressed={active}
            aria-label={`${credit.name}, ${countLabel('slide07.songs', { count: credit.songs.length })}`}
            onclick={() => pick(credit)}
          >
            <span class="who">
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
                  <img src={album.artworkUrl} alt="" width="36" height="36" loading="lazy" decoding="async" />
                </span>
              {/each}
            </span>
            {#if active && credit.albums.length}
              <span class="row-albums" transition:reveal>
                <span class="row-albums-text">{albumLine(credit, credit.albums.length)}</span>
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

  .slice {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(100% / var(--n) * var(--i));
    width: calc(100% / var(--n));
    overflow: hidden;
    transform: translate3d(0, 0, 0) scaleX(1);
    opacity: 1;
    will-change: transform, opacity;
    animation: slice-in 240ms var(--ease-editorial) backwards;
    animation-delay: calc(var(--i) * 60ms);
    transition:
      transform 560ms cubic-bezier(0.16, 1, 0.3, 1) 180ms,
      opacity 320ms ease 180ms;
  }

  .slice img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .slice-artist {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 28px 10px 10px;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.66), transparent);
    font-size: clamp(10px, 3vw, 12px);
    line-height: 1.25;
    text-align: left;
    color: #fff;
    transition: opacity 240ms ease 260ms;
    overflow-wrap: anywhere;
  }

  .liner.is-credit .slice {
    transform: translate3d(calc(((var(--n) - 1) / 2 - var(--i)) * 100%), 0, 0) scaleX(0);
    opacity: 0;
    transition:
      transform 340ms cubic-bezier(0.4, 0, 0.2, 1),
      opacity 300ms cubic-bezier(0.4, 0, 0.2, 1) 40ms;
  }

  .liner.is-credit .slice-artist {
    opacity: 0;
    transition: opacity 140ms ease;
  }

  .meridian {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    z-index: 2;
    width: 2px;
    margin-left: -1px;
    pointer-events: none;
    background: linear-gradient(to bottom, transparent, rgba(255, 255, 255, 0.96) 18%, rgba(255, 255, 255, 0.96) 82%, transparent);
    box-shadow: 0 0 14px 2px color-mix(in srgb, var(--bloom) 70%, #fff);
    transform: scaleY(0);
    opacity: 0;
  }

  .liner.is-credit .meridian {
    animation: meridian-flash 180ms linear 240ms both;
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
    line-height: 1.04;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .credit-value.has-quotes {
    padding: 6px 28px;
  }

  .credit-label {
    display: inline;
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
    position: relative;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  }

  .detail-drawer {
    position: relative;
    display: flex;
    flex-direction: column;
    padding: 12px 14px;
    max-height: 240px;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .detail-drawer::-webkit-scrollbar {
    display: none;
  }

  .detail-pane {
    display: flex;
    flex-direction: column;
    gap: 8px;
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
    border-radius: 6px;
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

  @keyframes slice-in {
    from {
      clip-path: inset(0 0 100% 0);
    }
    to {
      clip-path: inset(0 0 0 0);
    }
  }

  @keyframes meridian-flash {
    0% {
      transform: scaleY(0.4);
      opacity: 0;
    }
    45% {
      transform: scaleY(1);
      opacity: 0.9;
    }
    100% {
      transform: scaleY(0);
      opacity: 0;
    }
  }

  .switch {
    display: flex;
    justify-content: center;
    font-family: var(--font-ui);
  }

  .roster {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
  }

  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto clamp(74px, 22vw, 112px);
    align-items: center;
    gap: 0 12px;
    width: 100%;
    min-height: 62px;
    padding: 10px 12px 10px 16px;
    border: 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--text-primary) 5.5%, transparent);
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--dur-micro) ease;
  }

  .row:hover {
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  }

  .row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .row.is-active {
    background: rgba(255, 255, 255, 0.11);
    box-shadow: 0 10px 28px -14px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.08);
  }

  :global([data-surface='light']) .row.is-active {
    background: rgba(255, 255, 255, 0.42);
    box-shadow: 0 10px 28px -14px rgba(0, 0, 0, 0.18), 0 1px 3px rgba(0, 0, 0, 0.05);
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
    margin-top: 12px;
  }

  .row-albums-text {
    display: block;
    padding-top: 10px;
    border-top: 0.5px solid color-mix(in srgb, var(--text-primary) 14%, transparent);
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
    border-radius: 4px;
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

  @media (prefers-reduced-motion: reduce) {
    .slice,
    .slice-artist,
    .meridian,
    .credit-name,
    .liner.is-credit .slice,
    .liner.is-credit .slice-artist,
    .liner.is-credit .meridian,
    .liner.is-credit .credit-name,
    .sleeve {
      animation: none;
      transition: none;
    }
  }

  @media (min-width: 720px) {
    .slide {
      grid-template-rows: 1fr auto auto 1fr;
    }

    .head {
      align-self: end;
    }

    .roster {
      grid-area: 1 / 2 / 5 / 3;
      align-self: center;
    }

    .switch {
      align-self: start;
    }
  }
</style>
