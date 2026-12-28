import { isZhLocale, quoteTitle, t, type Locale } from './i18n';
import { shortLabel } from './genre-reading';
import { chartedSongs } from './report-tracks';
import type { RankedSong, ReplayReport } from './types';

const CHART_FRONT = 50;

interface Collection {
  kind: 'album' | 'artist';
  name: string;
}

export function chartFront(tracks: readonly RankedSong[]) {
  return chartedSongs(tracks).filter(song => song.rank <= CHART_FRONT);
}

export function chartScope(front: readonly RankedSong[], source: ReplayReport['source'], locale: Locale) {
  const base = front.length;
  const limit = front.at(-1)?.rank ?? 0;
  if (limit > base) return t('slide04.partialChart', { limit, base }, locale);
  const countsPlays = source === 'local' && front.every(song => song.history?.plays);
  return t(countsPlays ? 'slide04.mostPlayed' : 'slide04.mostHeard', { base }, locale);
}

function nameInSentence({ kind, name }: Collection, locale: Locale) {
  if (kind === 'album') return quoteTitle(name, locale);
  if (!isZhLocale(locale)) return name;
  return name.replace(/^(?=[A-Za-z0-9])/, ' ').replace(/(?<=[A-Za-z0-9])$/, ' ');
}

export function collectionLead(scope: string, collection: Collection, locale: Locale) {
  const { kind, name } = collection;
  const label = shortLabel(name) && nameInSentence(collection, locale);
  const key = kind === 'artist'
    ? label ? 'slide04.namedArtistKicker' : 'slide04.artistKicker'
    : label ? 'slide04.namedKicker' : 'slide04.kicker';
  const statement = t(key, { scope: '', name: label }, locale);
  const pause = /^[，、,]?/.exec(statement)![0];
  const body = statement.slice(pause.length);
  const subject = label.trim();
  const at = subject ? body.indexOf(subject) : body.length;
  return {
    text: scope + statement,
    lines: `${scope}${pause}\n${body.trim()}`,
    opening: scope + pause,
    before: body.slice(0, at),
    subject,
    after: body.slice(at + subject.length),
  };
}
