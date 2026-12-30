import type { PortraitEffectiveYear, RankedSong } from './types';

interface Composer {
  label: string;
  year: number;
  full: string[];
  short?: string[];
}

interface Work {
  label: (text: string) => string;
  year: number;
  composer: string;
  test: (text: string) => boolean;
  strictComposer?: boolean;
}

const COMPOSERS: Composer[] = [
  { label: 'Carl Philipp Emanuel Bach', year: 1755, full: ['Carl Philipp Emanuel Bach', 'C\\. ?P\\. ?E\\. ?Bach', 'C\\.P\\.E\\. Bach'] },
  { label: 'Johann Sebastian Bach', year: 1725, full: ['Johann Sebastian Bach', 'J\\. ?S\\. ?Bach', '巴赫'], short: ['Bach'] },
  { label: 'Erik Satie', year: 1890, full: ['Erik Satie', '萨蒂'], short: ['Satie'] },
  { label: 'Claude Debussy', year: 1905, full: ['Claude Debussy', '德彪西'], short: ['Debussy'] },
  { label: 'Maurice Ravel', year: 1912, full: ['Maurice Ravel', '拉威尔'], short: ['Ravel'] },
  { label: 'Wolfgang Amadeus Mozart', year: 1784, full: ['Wolfgang Amadeus Mozart', '莫扎特'], short: ['Mozart'] },
  { label: 'Ludwig van Beethoven', year: 1808, full: ['Ludwig van Beethoven', '贝多芬'], short: ['Beethoven'] },
  { label: 'Frédéric Chopin', year: 1836, full: ['Frederic Chopin', 'Fryderyk Chopin', '肖邦'], short: ['Chopin'] },
  { label: 'Franz Schubert', year: 1824, full: ['Franz Schubert', '舒伯特'], short: ['Schubert'] },
  { label: 'Robert Schumann', year: 1840, full: ['Robert Schumann', '舒曼'], short: ['Schumann'] },
  { label: 'Johannes Brahms', year: 1875, full: ['Johannes Brahms', '勃拉姆斯'], short: ['Brahms'] },
  { label: 'Pyotr Ilyich Tchaikovsky', year: 1880, full: ['Pyotr Ilyich Tchaikovsky', '柴可夫斯基'], short: ['Tchaikovsky'] },
  { label: 'Sergei Rachmaninoff', year: 1908, full: ['Sergei Rachmaninoff', '拉赫玛尼诺夫'], short: ['Rachmaninoff', 'Rachmaninov'] },
  { label: 'Antonio Vivaldi', year: 1725, full: ['Antonio Vivaldi', '维瓦尔第'], short: ['Vivaldi'] },
  { label: 'George Frideric Handel', year: 1735, full: ['George Frideric Handel', '亨德尔'], short: ['Handel'] },
  { label: 'Joseph Haydn', year: 1785, full: ['Joseph Haydn', '海顿'], short: ['Haydn'] },
  { label: 'Gustav Mahler', year: 1900, full: ['Gustav Mahler', '马勒'], short: ['Mahler'] },
  { label: 'Dmitri Shostakovich', year: 1945, full: ['Dmitri Shostakovich', '肖斯塔科维奇'], short: ['Shostakovich'] },
  { label: 'Sergei Prokofiev', year: 1935, full: ['Sergei Prokofiev', '普罗科菲耶夫'], short: ['Prokofiev'] },
  { label: 'Igor Stravinsky', year: 1915, full: ['Igor Stravinsky', '斯特拉文斯基'], short: ['Stravinsky'] },
  { label: 'Franz Liszt', year: 1850, full: ['Franz Liszt', '李斯特'], short: ['Liszt'] },
  { label: 'Felix Mendelssohn', year: 1838, full: ['Felix Mendelssohn', '门德尔松'], short: ['Mendelssohn'] },
  { label: 'Antonín Dvořák', year: 1885, full: ['Antonin Dvorak', '德沃夏克'], short: ['Dvorak'] },
  { label: 'Edward Elgar', year: 1900, full: ['Edward Elgar', '埃尔加'], short: ['Elgar'] },
  { label: 'Samuel Barber', year: 1936, full: ['Samuel Barber'], short: ['Barber'] },
  { label: 'Béla Bartók', year: 1930, full: ['Bela Bartok'], short: ['Bartok'] },
  { label: 'Olivier Messiaen', year: 1941, full: ['Olivier Messiaen'], short: ['Messiaen'] },
  { label: 'Domenico Scarlatti', year: 1740, full: ['Domenico Scarlatti'], short: ['Scarlatti'] },
  { label: 'Henry Purcell', year: 1685, full: ['Henry Purcell'], short: ['Purcell'] },
  { label: 'Claudio Monteverdi', year: 1610, full: ['Claudio Monteverdi'], short: ['Monteverdi'] },
  { label: 'Gabriel Fauré', year: 1890, full: ['Gabriel Faure'], short: ['Faure'] },
  { label: 'Camille Saint-Saëns', year: 1880, full: ['Camille Saint-Saens'], short: ['Saint-Saens'] },
  { label: 'Richard Wagner', year: 1865, full: ['Richard Wagner', '瓦格纳'], short: ['Wagner'] },
  { label: 'Giuseppe Verdi', year: 1860, full: ['Giuseppe Verdi', '威尔第'], short: ['Verdi'] },
  { label: 'Giacomo Puccini', year: 1900, full: ['Giacomo Puccini', '普契尼'], short: ['Puccini'] },
  { label: 'Richard Strauss', year: 1905, full: ['Richard Strauss'] },
  { label: 'Jean Sibelius', year: 1905, full: ['Jean Sibelius'], short: ['Sibelius'] },
  { label: 'Edvard Grieg', year: 1876, full: ['Edvard Grieg'], short: ['Grieg'] },
  { label: 'Niccolò Paganini', year: 1815, full: ['Niccolo Paganini'], short: ['Paganini'] },
  { label: 'Arcangelo Corelli', year: 1695, full: ['Arcangelo Corelli'], short: ['Corelli'] },
  { label: 'Georg Philipp Telemann', year: 1730, full: ['Georg Philipp Telemann'], short: ['Telemann'] },
];

const fold = (text = '') => text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();
const ascii = (alias: string) => /^[\x20-\x7e]+$/.test(alias);
const bounded = (alias: string) => ascii(alias) ? `(?:^|[^A-Za-z])${alias}(?![A-Za-z])` : alias;
const pattern = (aliases: string[], suffix = '') => new RegExp(`(?:${aliases.map(bounded).join('|')})${suffix}`, 'iu');

const MATCHERS = COMPOSERS.map(composer => {
  const aliases = [...composer.full, ...(composer.short ?? [])];
  const anywhere = pattern(composer.full);
  return {
    ...composer,
    anywhere,
    credited: composer.short ? pattern(aliases) : anywhere,
    exact: new RegExp(`^(?:${aliases.join('|')})$`, 'iu'),
    headed: composer.short ? pattern(composer.short, '\\s*[:：]') : null,
  };
});

const BACH = 'Johann Sebastian Bach';
const SCHUBERT = 'Franz Schubert';
const BEETHOVEN = 'Ludwig van Beethoven';
const CHOPIN = 'Frédéric Chopin';

function bwv(text: string) {
  const match = /(?:^|[^A-Za-z])BWV\.?\s*(\d{1,4})(?!\d)/iu.exec(text);
  return match ? Number(match[1]) : null;
}

function deutsch(text: string) {
  const match = /(?:^|[^A-Za-z])D\.?\s*(\d{1,4})(?!\d)/iu.exec(text);
  return match ? Number(match[1]) : null;
}

function opus(text: string) {
  const match = /(?:^|[^A-Za-z])Op\.?\s*(\d{1,3})(?!\d)/iu.exec(text);
  return match ? Number(match[1]) : null;
}

function catalog(range: [number, number], words: RegExp, fallback: string) {
  return {
    test: (text: string) => {
      const number = bwv(text);
      return number !== null ? number >= range[0] && number <= range[1] : words.test(text);
    },
    label: (text: string) => {
      const number = bwv(text);
      return number === null ? fallback : `BWV ${number}`;
    },
  };
}

function schubertWork(number: number, words?: RegExp) {
  return {
    composer: SCHUBERT,
    test: (text: string) => deutsch(text) === number || Boolean(words?.test(text)),
    label: () => `D. ${number}`,
  };
}

function opusWork(composer: string, number: number, year: number): Work {
  return {
    year,
    composer,
    strictComposer: true,
    test: text => opus(text) === number,
    label: () => `Op. ${number}`,
  };
}

const WORKS: Work[] = [
  { year: 1741, composer: BACH, ...catalog([988, 988], /Goldberg|哥德堡/iu, 'BWV 988') },
  { year: 1722, composer: BACH, ...catalog([846, 893], /Well-Tempered Clavier|Wohltemperierte|平均律/iu, 'BWV 846–893') },
  { year: 1720, composer: BACH, ...catalog([1007, 1012], /Cello Suite|无伴奏大提琴组曲/iu, 'BWV 1007–1012') },
  { year: 1721, composer: BACH, ...catalog([1046, 1051], /Brandenburg|勃兰登堡/iu, 'BWV 1046–1051') },
  { year: 1725, composer: BACH, test: text => bwv(text) !== null, label: text => `BWV ${bwv(text)}` },
  { year: 1824, ...schubertWork(810, /Death and the Maiden|死神与少女/iu) },
  { year: 1827, ...schubertWork(911, /Winterreise|冬之旅/iu) },
  { year: 1828, ...schubertWork(956) },
  { year: 1828, ...schubertWork(960) },
  opusWork(BEETHOVEN, 111, 1822),
  opusWork(BEETHOVEN, 27, 1801),
  opusWork(CHOPIN, 9, 1832),
  { year: 1890, composer: 'Erik Satie', test: text => /Gnossienne|Gymnopedie/iu.test(text), label: () => 'Erik Satie' },
  { year: 1890, composer: 'Claude Debussy', test: text => /Clair de lune|Suite bergamasque/iu.test(text), label: () => 'Suite bergamasque' },
];

export function chineseComposerName(name: string) {
  const credit = fold(name);
  const composer = MATCHERS.find(({ exact }) => exact.test(credit));
  return composer?.full.find(alias => /^\p{Script=Han}+$/u.test(alias));
}

function creditedComposer(song: RankedSong) {
  const credit = fold(song.composerName);
  return credit ? MATCHERS.find(matcher => matcher.credited.test(credit)) ?? null : null;
}

function namedComposer(song: RankedSong) {
  const fields = [song.name, song.albumName, song.artistName].map(fold);
  return MATCHERS.find(matcher => fields.some(field => matcher.anywhere.test(field) || matcher.headed?.test(field))) ?? null;
}

function compositionYear(song: RankedSong): PortraitEffectiveYear | null {
  const credited = creditedComposer(song);
  const named = namedComposer(song);
  const hasComposerCredit = Boolean(fold(song.composerName));
  const title = fold(song.name);
  const album = fold(song.albumName);
  const fitsTitle = (work: Work) =>
    work.strictComposer
      ? credited
        ? credited.label === work.composer
        : !hasComposerCredit && (!named || named.label === work.composer)
      : !credited || credited.label === work.composer;
  const fitsAlbum = (work: Work) =>
    credited
      ? credited.label === work.composer
      : !hasComposerCredit && (!work.strictComposer || !named || named.label === work.composer);
  for (const work of WORKS) {
    if (work.test(title) && fitsTitle(work)) return { year: work.year, source: 'composition', workLabel: work.label(title) };
  }
  for (const work of WORKS) {
    if (work.test(album) && fitsAlbum(work)) return { year: work.year, source: 'composition', workLabel: work.label(album) };
  }
  const composer = credited ?? (hasComposerCredit ? null : named);
  return composer ? { year: composer.year, source: 'composition', workLabel: composer.label } : null;
}

function recordingYear(song: RankedSong): PortraitEffectiveYear | null {
  if (!(song.releaseYear > 1900)) return null;
  const years = new Set<number>();
  for (const group of song.name.matchAll(/[(\[（【]([^)\]）】]*)[)\]）】]/gu)) {
    for (const match of group[1].matchAll(/(?:^|\D)(\d{4})(?!\d)/gu)) {
      const year = Number(match[1]);
      if (year >= 1901 && year <= song.releaseYear) years.add(year);
    }
  }
  return years.size === 1 ? { year: [...years][0], source: 'recording-title' } : null;
}

export function resolveEffectiveYear(song: RankedSong, reportYear: number): PortraitEffectiveYear | null {
  const recording = song.originalName ? { ...song, name: song.originalName } : song;
  const composed = compositionYear(recording);
  if (composed && composed.year <= reportYear) return composed;
  const recorded = recordingYear(recording);
  if (recorded && recorded.year <= reportYear) return recorded;
  return song.releaseYear > 1900 && song.releaseYear <= reportYear ? { year: song.releaseYear, source: 'release' } : null;
}
