<script lang="ts">
  import type { RankedSong, ReplayReport } from '../../types';
  import { observeReducedMotion } from '../../motion/transition';
  import { cueFor, trackAt } from './Slide05ReleaseEra.svelte';

  interface Props {
    report: ReplayReport;
  }

  let { report }: Props = $props();

  const FOLD_DELAY = 480;

  interface Credit {
    name: string;
    songs: RankedSong[];
    artists: Array<{ name: string; songs: RankedSong[] }>;
  }

  let reducedMotion = $state(false);
  let view = $state<'performers' | 'credit'>('performers');
  let userChose = $state(false);
  let indexOpen = $state(false);

  $effect(() => observeReducedMotion((reduced) => (reducedMotion = reduced)));

  const canonical = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const tracks = $derived(report.portrait.tracks.length ? report.portrait.tracks : report.topSongs);

  const credits = $derived.by<Credit[]>(() => {
    const resolve = (ranks: number[]) => ranks.map((rank) => trackAt(report, rank)).filter((song): song is RankedSong => !!song);
    if (report.portrait.credits.length) {
      return report.portrait.credits.map((credit) => ({
        name: credit.name,
        songs: resolve(credit.ranks),
        artists: credit.artists.map((artist) => ({ name: artist.name, songs: resolve(artist.ranks) })),
      }));
    }
    return report.composers.items.map((item) => {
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
      return { name: item.name, songs, artists };
    })
      .sort((a, b) => b.songs.length - a.songs.length || b.artists.length - a.artists.length || (a.songs[0]?.rank ?? Infinity) - (b.songs[0]?.rank ?? Infinity))
      .slice(0, 6);
  });

  const lead = $derived<Credit | undefined>(credits[0]);
  const slices = $derived(lead ? lead.artists.slice(0, 3).map((artist) => ({ name: artist.name, song: artist.songs[0] })) : []);

  const cue = $derived(cueFor(report, 'composers'));
  const fallback = $derived.by(() => {
    if (!lead) return { line: '这期没有署名。', proof: null };
    if (lead.artists.length >= 2) {
      const counts = lead.artists.slice(0, 3).map((artist) => artist.songs.length);
      const total = lead.songs.length;
      return {
        line: '演的人不同，落款却一样。',
        proof: lead.artists.length <= 3 ? `${counts.join(' + ')} = ${total} 首` : `${lead.artists.length} 位演绎 · ${total} 首`,
      };
    }
    return { line: `${lead.name}，署了 ${lead.songs.length} 首。`, proof: lead.artists[0]?.name ?? null };
  });
  const line = $derived(cue?.line ?? fallback.line);
  const proof = $derived(cue ? cue.proof : fallback.proof);

  $effect(() => {
    if (userChose) return;
    if (reducedMotion) {
      view = 'credit';
      return;
    }
    const timer = setTimeout(() => (view = 'credit'), FOLD_DELAY);
    return () => clearTimeout(timer);
  });

  function show(next: 'performers' | 'credit') {
    userChose = true;
    view = next;
  }
</script>

<article class="slide">
  {#if lead}
    <button
      type="button"
      class="liner"
      class:is-credit={view === 'credit'}
      aria-label={view === 'credit' ? '看台前演绎' : '看幕后署名'}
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
      <span class="credit-name">{lead.name}</span>
    </button>

    <div class="switch" role="group" aria-label="切换视角" data-interactive>
      <button type="button" aria-pressed={view === 'performers'} onclick={() => show('performers')}>看台前演绎</button>
      <button type="button" aria-pressed={view === 'credit'} onclick={() => show('credit')}>看幕后署名</button>
    </div>
  {/if}

  <section class="copy">
    <h1 class="line">{line}</h1>
    {#if proof}
      <p class="proof tabular">{proof}</p>
    {/if}
  </section>

  {#if credits.length > 1}
    <div class="index">
      <button type="button" class="index-toggle" aria-expanded={indexOpen} onclick={() => (indexOpen = !indexOpen)}>
        {indexOpen ? '收起署名' : '看全部署名'}
      </button>
      {#if indexOpen}
        <ol class="index-list">
          {#each credits.slice(0, 6) as credit, index (credit.name)}
            <li>
              <span class="tabular index-rank">{index + 1}</span>
              <span class="index-name">{credit.name}</span>
              <span class="tabular index-count">{credit.songs.length} 首</span>
            </li>
          {/each}
        </ol>
      {/if}
    </div>
  {/if}
</article>

<style>
  .slide {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .liner {
    position: relative;
    display: block;
    width: 100%;
    height: 300px;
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
    display: grid;
    place-items: center;
    padding: 0 28px;
    font-family: var(--font-display);
    font-size: 38px;
    line-height: 1.1;
    text-align: center;
    color: var(--text-primary);
    opacity: 0;
    transform: scale(0.96);
    transition:
      opacity 420ms var(--ease-editorial) 160ms,
      transform 420ms var(--ease-editorial) 160ms;
    pointer-events: none;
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
    padding: 5px 14px;
    border: 0;
    background: none;
    font-size: 12px;
    letter-spacing: 0.06em;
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
    font-size: 28px;
    line-height: 1.2;
  }

  .proof {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .index-toggle {
    padding: 4px 0;
    border: 0;
    border-bottom: 1px solid var(--text-muted);
    background: none;
    font-family: var(--font-ui);
    font-size: 12px;
    letter-spacing: 0.08em;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .index-toggle:hover,
  .index-toggle:focus-visible {
    color: var(--text-primary);
    border-color: var(--text-primary);
    outline: none;
  }

  .index-list {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    border-top: 1px solid var(--border);
  }

  .index-list li {
    display: grid;
    grid-template-columns: 18px 1fr auto;
    gap: 10px;
    align-items: baseline;
    padding: 8px 0;
    border-bottom: 1px solid var(--border);
    font-size: 14px;
  }

  .index-rank,
  .index-count {
    font-size: 11px;
    color: var(--text-muted);
  }

  .index-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .slice,
    .slice-artist,
    .credit-name {
      animation: none;
      transition: none;
    }
  }
</style>
