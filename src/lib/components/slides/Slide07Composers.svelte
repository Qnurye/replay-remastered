<script lang="ts">
  import type { PortraitComposerAlbum, RankedSong, ReplayReport } from '../../types';
  import { observeReducedMotion } from '../../motion/transition';
  import { cueFor, trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const FOLD_DELAY = 480;
  const ROW_LIMIT = 6;
  const STACK_LIMIT = 4;
  const STACK_ANGLES = ['-3deg', '2deg', '-1.5deg', '2.5deg'];
  const SLOP = /落款|台前|演的人不同/;

  interface Credit {
    name: string;
    songs: RankedSong[];
    artists: Array<{ name: string; songs: RankedSong[] }>;
    albums: PortraitComposerAlbum[];
  }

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

  const cue = $derived(cueFor(report, 'composers'));
  const line = $derived.by(() => {
    if (cue && !SLOP.test(cue.line)) return cue.line;
    if (!lead) return '这份榜单没有作曲人信息。';
    if (lead.artists.length >= 2) return `不管谁在演奏或演唱，有 ${lead.songs.length} 首歌的作曲人都是 ${lead.name}。`;
    return `今年有 ${lead.songs.length} 首歌由 ${lead.name} 作曲。`;
  });
  const proof = $derived(lead ? `${lead.artists.length} 组演奏/演唱者 · 共 ${lead.songs.length} 首` : null);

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

  function show(next: 'performers' | 'credit') {
    userChose = true;
    view = next;
  }

  function pick(credit: Credit) {
    if (credit.name === focus?.name) return;
    userChose = false;
    focusName = credit.name;
  }

  const albumLine = (credit: Credit, limit: number) =>
    credit.albums
      .slice(0, limit)
      .map((album) => `《${album.albumName}》`)
      .join(' ');
</script>

<article class="slide">
  <p class="kicker">最常听的作曲人</p>

  {#if focus}
    {#key focus.name}
      <button
        type="button"
        class="liner"
        class:is-credit={view === 'credit'}
        aria-label={view === 'credit' ? `按演奏/演唱者看 ${focus.name} 的作品` : `按作曲人看：${focus.name}`}
        data-interactive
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
        <span class="credit-name">
          <span class="credit-type">作曲人</span>
          <span class="credit-value">{focus.name}</span>
        </span>
      </button>
    {/key}

    <div class="switch" role="group" aria-label="切换视角" data-interactive>
      <button type="button" aria-pressed={view === 'performers'} onclick={() => show('performers')}>按演奏/演唱者看</button>
      <button type="button" aria-pressed={view === 'credit'} onclick={() => show('credit')}>按作曲人看</button>
    </div>
  {/if}

  <section class="copy">
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>

  {#if credits.length}
    <ul class="roster" aria-label="作曲人列表">
      {#each credits as credit (credit.name)}
        {@const albums = credit.albums.slice(0, STACK_LIMIT)}
        {@const active = credit.name === focus?.name}
        <li>
          <button
            type="button"
            class="row"
            class:is-active={active}
            aria-pressed={active}
            aria-label={`${credit.name}，${credit.songs.length} 首，${credit.albums.length} 张专辑`}
            data-interactive
            onclick={() => pick(credit)}
          >
            <span class="who">
              <span class="who-name">{credit.name}</span>
              {#if credit.albums.length && !active}
                <span class="who-albums">{albumLine(credit, 2)}</span>
              {/if}
            </span>
            <span class="count tabular">{credit.songs.length} 首</span>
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
              <span class="row-albums">
                <span class="row-albums-type">听过的专辑 · {credit.albums.length} 张</span>
                <span class="row-albums-value">{albumLine(credit, credit.albums.length)}</span>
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
    display: block;
    width: 100%;
    height: 240px;
    padding: 0;
    border: 0;
    overflow: hidden;
    background: var(--bg-elevated);
    cursor: pointer;
  }

  .liner:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 4px;
  }

  .slice {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(100% / var(--n) * var(--i));
    width: calc(100% / var(--n));
    overflow: hidden;
    animation: slice-in 240ms var(--ease-editorial) both;
    animation-delay: calc(var(--i) * 60ms);
    transition:
      transform 620ms var(--ease-editorial),
      opacity 620ms var(--ease-editorial);
  }

  .slice img {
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
    transition: opacity 240ms ease;
  }

  .liner.is-credit .slice {
    transform: translateX(calc((var(--n) - 1) / 2 * 100% - var(--i) * 100% + (var(--i) - (var(--n) - 1) / 2) * 6px)) scaleX(0.03);
  }

  .liner.is-credit .slice-artist {
    opacity: 0;
  }

  .credit-name {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 0 28px;
    text-align: center;
    color: var(--text-primary);
    opacity: 0;
    transform: scale(0.96);
    transition:
      opacity 420ms var(--ease-editorial) 160ms,
      transform 420ms var(--ease-editorial) 160ms;
    pointer-events: none;
  }

  .credit-type {
    font-family: var(--font-ui);
    font-size: 11px;
    letter-spacing: 0.14em;
    color: var(--text-muted);
  }

  .credit-value {
    font-family: var(--font-display);
    font-size: 36px;
    line-height: 1.1;
  }

  .liner.is-credit .credit-name {
    opacity: 1;
    transform: none;
  }

  @keyframes slice-in {
    from {
      opacity: 0;
      clip-path: inset(0 0 100% 0);
    }
    to {
      opacity: 1;
      clip-path: inset(0 0 0 0);
    }
  }

  .switch {
    display: inline-flex;
    align-self: center;
    border: 1px solid var(--border);
    border-radius: 999px;
    overflow: hidden;
    font-family: var(--font-ui);
  }

  .switch button {
    min-height: 32px;
    padding: 5px 14px;
    border: 0;
    background: none;
    font-size: 12px;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .switch button[aria-pressed='true'] {
    background: var(--text-primary);
    color: var(--bg);
  }

  .switch button:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -3px;
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .line {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 26px;
    line-height: 1.25;
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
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
    grid-template-columns: minmax(0, 1fr) 52px 120px;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 60px;
    padding: 10px 12px 10px 14px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: color-mix(in srgb, var(--bg-elevated) 70%, transparent);
    color: var(--text-primary);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
    transition:
      border-color var(--dur-micro) ease,
      background-color var(--dur-micro) ease;
  }

  .row:hover,
  .row:focus-visible {
    border-color: color-mix(in srgb, var(--text-primary) 40%, transparent);
    outline: none;
  }

  .row.is-active {
    border-color: var(--text-primary);
    background: var(--bg-elevated);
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
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    line-height: 1.5;
  }

  .row-albums-type {
    font-size: 11px;
    color: var(--text-muted);
  }

  .row-albums-value {
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  .count {
    justify-self: end;
    font-size: 13px;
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
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 2px;
    background: var(--tone);
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.45);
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
    border-radius: 1px;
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
    .credit-name,
    .sleeve {
      animation: none;
      transition: none;
    }
  }
</style>
