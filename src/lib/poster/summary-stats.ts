import { nameKey, original } from '../catalog-name';
import { formatNumber, isZhLocale, t, type Locale } from '../i18n';
import { clockRangeLabel } from '../i18n/clock';
import { hourPhrase, monthName } from '../i18n/listening-copy';
import { annualMinutes, peakHour, peakMonth } from '../listening-insights';
import type { ReplayReport } from '../types';
import { posterCaption } from './page';

interface Stat {
  label: string;
  value: string;
}

function uniquePeak(values: number[], index: number | null): index is number {
  return index !== null && values.every((ms, i) => Number.isFinite(ms) && ms >= 0 && (index === i || ms < values[index]));
}

function peakTime(hour: number, locale: Locale) {
  if (isZhLocale(locale) || locale === 'en') return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
  return locale === 'fr' || locale === 'es' ? clockRangeLabel([hour], locale) : hourPhrase(hour, locale);
}

function chartCounts({ tracks }: ReplayReport['analysis']) {
  const artists = new Set<string>();
  const albums = new Set<string>();
  for (const track of tracks) {
    const song = original(track);
    const artist = nameKey(song.artistName);
    const title = nameKey(song.albumName);
    if (artist) artists.add(artist);
    if (song.albumId) albums.add(song.albumId);
    else if (title && artist) albums.add(`${artist}\0${title}`);
  }
  return { artists: artists.size, albums: albums.size, songs: tracks.length };
}

export function summaryStats({ insights, tierB, analysis, newVsOld }: ReplayReport, locale: Locale) {
  const label = (key: Parameters<typeof t>[0]) => t(key, undefined, locale);
  const count = (n: number) => formatNumber(n, locale);
  const minutes = annualMinutes({ insights, tierB });
  const stats: Stat[] = [];
  let lead: Stat | undefined;
  if (minutes) {
    lead = { value: count(minutes), label: label(minutes === 1 ? 'slide01.heroSingleUnit' : 'slide01.heroUnit') };
  }
  if (insights?.monthlyMs?.length === 12) {
    const month = peakMonth(insights);
    if (uniquePeak(insights.monthlyMs, month)) {
      stats.push({ label: label('poster.peakMonth'), value: monthName(month, locale) });
    }
  }
  if (insights?.hourlyMs?.length === 24) {
    const hour = peakHour(insights);
    if (uniquePeak(insights.hourlyMs, hour)) {
      stats.push({ label: label('poster.peakHour'), value: peakTime(hour, locale) });
    }
  }
  const bothPeaks = stats.length === 2;
  if (!lead || !bothPeaks) {
    const { artists, albums, songs } = chartCounts(analysis);
    if (!lead && artists > 1) {
      lead = { value: count(artists), label: label('poster.artistUnit') };
    } else if (artists && songs > 1 && (lead || !albums)) {
      stats.push({ label: label('poster.chartArtists'), value: count(artists) });
    }
    if (albums && songs > 1) stats.push({ label: label('poster.chartAlbums'), value: count(albums) });
    const releases = newVsOld.currentYearCount;
    if (releases > 0 && releases < songs) stats.push({ label: label('poster.chartNew'), value: count(releases) });
    if (lead) stats.push({ label: label('poster.chartTracks'), value: count(songs) });
    else lead = { value: count(songs), label: label(songs === 1 ? 'poster.chartSong' : 'poster.chartSongs') };
  }
  const details = bothPeaks
    ? [{ label: label('poster.peaks'), value: posterCaption(stats[0].value, stats[1].value) }]
    : stats.slice(0, 2);
  const age = analysis.age.listeningAge;
  if (age !== null && age > 0 && Number.isFinite(age)) {
    details.push({ label: label('poster.ageLabel'), value: t('poster.ageValue', { age }, locale) });
  }
  return { lead, details };
}
