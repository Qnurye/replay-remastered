import { chapterLabel, monthCoverage, reportCoverage } from './coverage';
import { albumMinimum, artistMinimum, datedMinimum, titleTrackMinimum } from './eligibility';
import { formatPercent, t, type Locale } from './i18n';
import { clockHeadline, seasonsHeadline } from './i18n/listening-copy';
import { methods } from './i18n/methods';
import { analysisSlides } from './portrait';
import { summaryStats } from './poster/summary-stats';
import { shelfAlbums } from './poster/albums';
import { clock, durationPair, featuredTracks } from './report-tracks';
import type { FactsSheetRow, FactsSheetSection, ReplayReport, SlideId } from './types';

export function chapterFacts(report: ReplayReport, slide: SlideId, locale: Locale): FactsSheetSection {
  const { year, portrait, source } = report;
  const { mix, overlap, verdict } = portrait;
  const { age, sides, tracks, split } = analysisSlides.includes(slide) ? report.analysis : portrait;
  const { library } = report;
  const spansYears = library !== report.analysis;
  const total = tracks.length;
  const hasCatalogCovers = source === 'apple-music' || !!report.tierB?.chart?.covers;
  const copy = methods[locale];
  const title = chapterLabel(report, slide, locale);
  const rows: FactsSheetRow[] = [];
  function row(label: string, value: string, detail?: string) {
    rows.push({ label, value, detail });
  }
  function gap(label: string, current: number, target: number) {
    if (current < target) row(label, `${current} / ${target} (${copy.need} ${target - current})`);
  }
  const share = (n: number, base: number) => base
    ? `${n} / ${base} (${formatPercent(n / base, locale)})` : '-';
  const ranks = sides.b === null ? `A #${sides.a}` : `A #${sides.a} / B #${sides.b}`;
  const releases = t('slide06.axisCurrent', { year }, locale);
  const newShare = share(split.current.length, split.current.length + split.earlier.length);
  const overlapShare = share(overlap.hits.length, overlap.eligible.length);
  const chart = t('slide05.songsCount', { count: total }, locale);
  const years = age.effectiveYears;
  switch (slide) {
    case 'color-ribbon':
      row(copy.chart, chart, hasCatalogCovers ? copy.colors : copy.generated);
      break;
    case 'top-song':
      row(sides.a === 1 ? `#1 / ${total}` : `#${sides.a}`, report.topSong.name, report.topSong.artistName);
      if (source !== 'local') row(copy.chart, chart, copy.rank);
      break;
    case 'top-songs': {
      const estimated = report.topSongs.filter(song => song.estimatedDuration).length;
      if (mix.totalSeconds !== null) row(title, (estimated ? '≈' : '') + clock(mix.totalSeconds), copy.mix);
      const pair = durationPair(report);
      if (pair) row(`#${pair.longest.rank} ÷ #${pair.shortest.rank}`, `×${pair.fits}`);
      if (mix.totalSeconds !== null && source === 'local' && estimated) row('≈', String(estimated), copy.estimated);
      break;
    }
    case 'artists-albums':
      row(copy.catalog, overlapShare, copy.overlap);
      break;
    case 'release-era':
      row(copy.dated, share(age.dated.length, total), copy.age);
      if (age.birthYear !== null && age.listeningAge !== null) {
        const uncapped = year - age.birthYear + 18;
        const formula = `${year} − ${age.birthYear} + 18 = ${uncapped}`;
        row(t('poster.ageLabel', undefined, locale), t('poster.ageValue', { age: age.listeningAge }, locale),
          age.listeningAge === uncapped ? formula : `${formula} → ${age.listeningAge}`);
      } else gap(t('poster.ageLabel', undefined, locale), age.dated.length, datedMinimum(total));
      row('A / B', ranks, sides.a === 1 ? copy.side : copy.rank);
      break;
    case 'new-vs-old':
      row(releases, newShare, copy.split);
      if (split.newestRank !== null && split.oldestRank !== null && split.yearSpan !== null) {
        row(title, `${years[split.newestRank].year} − ${years[split.oldestRank].year} = ${split.yearSpan}`);
      }
      break;
    case 'composers':
      row(title, share(report.composers.coveredCount, library.tracks.length),
        source === 'local' || report.tierB ? undefined : copy.credits);
      break;
    case 'genre-map':
      for (const group of library.territories.groups.slice(0, 3)) {
        row(group.name, share(group.ranks.length, library.tracks.length), rows.length ? undefined : copy.genres);
      }
      break;
    case 'genre-seasons':
      if (report.genreSeasons) row(title, seasonsHeadline(report.genreSeasons.bands, locale));
      break;
    case 'listening-clock':
      if (report.listeningClock) row(title, clockHeadline(report.listeningClock.peakHour, locale));
      break;
    case 'year-pulse': {
      const months = monthCoverage(report, locale);
      row(months ? t('pulse.monthlyTitle', undefined, locale) : copy.chart, months || chart,
        source === 'local' ? copy.localMonths : copy.pulse);
      break;
    }
    case 'identity': {
      const front = tracks.filter(song => song.rank <= 50).length;
      gap(copy.chart, total, titleTrackMinimum);
      gap(copy.albums, verdict.format.base, albumMinimum(front, report.summaryCounts.albums));
      gap(copy.releases, verdict.recency.base, datedMinimum(total));
      gap(copy.artists, verdict.focus.base, artistMinimum(total));
      row(copy.catalog, overlapShare, copy.profile);
      row(releases, newShare);
      row(copy.focus, share(verdict.focus.hits, verdict.focus.base), verdict.focusNames.join(', '));
      if (verdict.example) rows.push(verdict.example);
      break;
    }
    case 'share-poster': {
      const { a, b } = featuredTracks(report);
      const shelf = shelfAlbums(report, b ? [a, b] : [a]);
      const stats = summaryStats(report, locale);
      row(stats.lead.label, stats.lead.value);
      for (const stat of stats.details) row(stat.label, stat.value);
      row(copy.shelf, String(shelf.length), hasCatalogCovers ? copy.covers : copy.localCovers);
      break;
    }
  }
  if (spansYears && (slide === 'composers' || slide === 'genre-map')) return { title, rows };
  const coverage = reportCoverage(report, locale);
  const details = source === 'local' ? [copy.file, copy.localOrder]
    : source === 'demo' ? [copy.sample]
    : report.tierB ? [copy.hybrid, copy.apple] : [copy.apple];
  row(`${year} ${coverage.source}`, coverage.range, details.join(' '));
  return { title, rows };
}
