<script lang="ts">
  import { artworkThumb } from '../api/apple-artwork';
  import type { RankedSong, ReplayReport, SlideId } from '../types';
  import { canonical } from '../catalog-name';
  import { i18n } from '../i18n/store.svelte';
  import { catalogLang } from '../i18n/catalog-language';
  import { playFilterLabel } from '../history-summary';
  import GlassLens from '../ui/GlassLens.svelte';
  import NativeSheet from './NativeSheet.svelte';

  interface Props {
    report: ReplayReport;
    slide: SlideId;
    minimum: number;
    open: boolean;
    onClose: () => void;
  }

  let { report, slide, minimum, open, onClose }: Props = $props();
  const pageSize = 50;
  let query = $state('');
  let limit = $state(pageSize);

  const tracks = $derived(report.analysis.tracks);
  const uncounted = $derived(open && report.tierB && minimum === 1
    ? tracks.reduce((total, song) => song.history ? total : total + 1, 0) : 0);
  const unit = $derived(playFilterLabel(report.tierB, i18n.locale));
  const details = $derived.by(() => {
    const values = new Map<number, string>();
    if (!open) return values;
    if (slide === 'genre-map') {
      for (const group of report.analysis.territories.groups) {
        for (const rank of group.ranks) values.set(rank, group.name);
      }
    } else if (slide === 'composers') {
      for (const credit of report.analysis.credits) {
        for (const rank of credit.ranks) {
          const previous = values.get(rank);
          values.set(rank, previous ? `${previous} · ${credit.name}` : credit.name);
        }
      }
    } else {
      for (const track of tracks) {
        const year = slide === 'release-era' ? report.analysis.age.effectiveYears[track.rank]?.year : track.releaseYear;
        if (year && year <= report.year && (slide === 'release-era' || year > 1900)) values.set(track.rank, String(year));
      }
    }
    return values;
  });

  function matches(song: RankedSong, key: string) {
    if (key.startsWith('#')) return String(song.rank) === key.slice(1);
    return [song.name, song.artistName, song.albumName, details.get(song.rank)].some(part => canonical(part).includes(key));
  }

  const results = $derived.by(() => {
    const key = canonical(query);
    return key ? tracks.filter(song => matches(song, key)) : tracks;
  });

  function close() {
    onClose();
    query = '';
    limit = pageSize;
  }
</script>

<NativeSheet analysisScreen="analysis-tracks" {open} title={i18n.t(`chapter.${slide}`)} onClose={close}>
  <div class="track-list" data-private>
    <input type="search" aria-label={i18n.t('analysis.search')} placeholder={i18n.t('analysis.search')} autocomplete="off"
      bind:value={query} oninput={() => (limit = pageSize)} />
    <div class="counts tabular" aria-live="polite">
      <span>{report.tierB ? unit + ' · ' : ''}{minimum === 1 ? i18n.t('analysis.all') : `≥ ${minimum}`}</span>
      <span>{i18n.t('slide05.songsCount', { count: i18n.number(results.length) })}</span>
    </div>
    {#if !query && uncounted}
      <div class="counts">
        <span>{i18n.t('analysis.uncounted')}</span>
        <span class="tabular">{i18n.t('slide05.songsCount', { count: i18n.number(uncounted) })}</span>
      </div>
    {/if}
    {#if !query && details.size < tracks.length}
      <div class="counts">
        <span>{i18n.t('analysis.missing')}</span>
        <span class="tabular">{i18n.t('slide05.songsCount', { count: i18n.number(tracks.length - details.size) })}</span>
      </div>
    {/if}
    <ol>
      {#each results.slice(0, limit) as song (song.id)}
        <li>
          <span class="rank tabular">#{song.rank}</span>
          <img src={artworkThumb(song.artwork.url)} alt="" width="42" height="42" decoding="async" loading="lazy" />
          <span class="copy" lang={catalogLang(i18n.locale, song.name, song.artistName)}>
            <strong>{song.name}</strong>
            <span>{song.artistName}</span>
            <span>{details.get(song.rank) ?? '—'}</span>
          </span>
          {#if report.tierB}
            <span class="plays tabular">{song.history ? `×${i18n.number(song.history.plays)}` : '—'}</span>
          {/if}
        </li>
      {/each}
    </ol>
    {#if results.length > limit}
      <button type="button" data-action="analysis-more" onclick={() => (limit += pageSize)}>
        <GlassLens />
        {i18n.t('common.more')}
      </button>
    {/if}
  </div>
</NativeSheet>

<style>
  .track-list {
    display: grid;
    gap: 12px;
    color: var(--lg-ink);
    font: 14px/1.3 var(--font-ui);
  }

  input, button {
    min-width: 0;
    width: 100%;
    border-radius: 22px;
    border: 0;
    padding: 12px 16px;
    color: inherit;
    font: inherit;
  }

  input { background: color-mix(in srgb, currentColor 8%, transparent); }
  input::placeholder { color: color-mix(in srgb, currentColor 65%, transparent); }
  button {
    position: relative;
    isolation: isolate;
    background: none;
    cursor: pointer;
  }

  .counts {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
  }

  ol { list-style: none; margin: 0; padding: 0; min-width: 0; }
  li {
    display: grid;
    grid-template-columns: 4em auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px;
    padding: 10px 0;
    border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  }

  .rank, .copy span { opacity: .72; font-size: 12px; }
  img { border-radius: 7px; object-fit: cover; }
  .copy { display: grid; gap: 2px; overflow-wrap: anywhere; }
  .plays { font-weight: 600; }
</style>
