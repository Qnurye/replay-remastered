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
  import type { PortraitComposerAlbum, RankedSong, ReplayReport } from '../../types';
  import { observeReducedMotion } from '../../motion/transition';
  import { acquireProMotionBoost } from '../../motion/promotion';
  import { normalizeHex } from '../../color';
  import LiquidLensSegmented from '../../ui/LiquidLensSegmented.svelte';
  import { trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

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
  let userChose = $state(false);
  let focusName = $state<string | null>(null);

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

  $effect(() => {
    void focusName;
    if (userChose) return;
    if (reducedMotion) {
      view = 'credit';
      return;
    }
    view = 'performers';
    const timer = setTimeout(() => (view = 'credit'), FOLD_DELAY);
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
    userChose = true;
    view = next;
  }

  function pick(credit: Credit) {
    if (credit.name === focus?.name) return;
    userChose = false;
    focusName = credit.name;
  }

  const albumTitle = (name: string) => (i18n.locale === 'zh' ? `《${name}》` : name);

  const albumLine = (credit: Credit, limit: number) =>
    credit.albums
      .slice(0, limit)
      .map((album) => albumTitle(album.albumName))
      .join(i18n.locale === 'zh' ? ' ' : ', ');
</script>

<article class="slide">
  <p class="kicker">{i18n.t('slide07.kicker')}</p>

  {#if focus}
    {#key focus.name}
      <button
        type="button"
        class="liner"
        class:is-credit={view === 'credit'}
        aria-label={`${focus.name}, ${i18n.t(view === 'credit' ? 'slide07.byPerformer' : 'slide07.byComposer')}`}
        data-interactive
        style={`--bloom: ${bloom}`}
        onclick={() => show(view === 'credit' ? 'performers' : 'credit')}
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
        <span class="credit-name">
          <span class="credit-value">{focus.name}</span>
          <span class="credit-pills">
            <span class="credit-pill tabular">{countLabel('slide07.songs', { count: focus.songs.length })}</span>
            <span class="credit-pill tabular">{countLabel('slide07.performers', { count: focus.artists.length })}</span>
          </span>
        </span>
      </button>
    {/key}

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
            data-interactive
            onclick={() => pick(credit)}
          >
            <span class="who">
              <span class="who-name">{credit.name}</span>
              {#if credit.albums.length && !active}
                <span class="who-albums">{albumLine(credit, 2)}</span>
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
              <span class="row-albums">{albumLine(credit, credit.albums.length)}</span>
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
    gap: 18px;
  }

  .kicker {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.1em;
    color: var(--text-secondary);
  }

  .liner {
    position: relative;
    isolation: isolate;
    display: block;
    width: 100%;
    height: 240px;
    padding: 0;
    border: 0;
    border-radius: 20px;
    overflow: hidden;
    background: transparent;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .liner:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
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
    font-size: 12px;
    text-align: left;
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: opacity 240ms ease 260ms;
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
    transition:
      opacity 220ms ease,
      transform 220ms ease;
    pointer-events: none;
  }

  .credit-name::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--bloom) 26%, transparent), transparent);
  }

  .credit-value {
    max-width: 100%;
    font-family: var(--font-display);
    font-size: clamp(36px, 10.5vw, 50px);
    line-height: 1.04;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .credit-pills {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .credit-pill {
    padding: 6px 13px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--text-primary) 9%, transparent);
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.04em;
    color: var(--text-primary);
    white-space: nowrap;
  }

  .liner.is-credit .credit-name {
    opacity: 1;
    transform: scale(1);
    transition:
      opacity 400ms var(--ease-editorial) 280ms,
      transform 400ms cubic-bezier(0.16, 1, 0.3, 1) 280ms;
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
    grid-template-columns: minmax(0, 1fr) auto 112px;
    align-items: center;
    gap: 12px;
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
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .who-name {
    font-size: 15px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .who-albums {
    font-size: 11px;
    line-height: 1.4;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row-albums {
    grid-column: 1 / -1;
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
</style>
