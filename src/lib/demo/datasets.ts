import { appleSearchUrl } from '../api/apple-search';
import { annualSnapshot } from '../api/apple-music';
import { genreSamples, type GenreSampleId } from './genre-samples';
import type { SampleId } from '../season';
import type {
  AppleMusicAlbumResource,
  AppleMusicArtistResource,
  AppleMusicArtwork,
  AppleMusicSongResource,
  DemoScenarioId,
  ExtendedAppleData,
  MultiYearSnapshot,
  MusicSummaryPeriodItem,
  MusicSummaryResponse,
  RankedAlbum,
  RankedArtist,
  RankedSong,
  RecentRotationItem,
  ReplayDataset,
  ResolvedArtwork,
} from '../types';
import { createRng, derivePalette, generateArtwork, hashString, type ArtworkPalette } from './artwork-generator';
import { withListening, type ListeningProfile } from './listening';
export { DEMO_SCENARIOS } from './meta';

type TrackSpec = string | readonly [title: string, composer: string];

interface AlbumSpec {
  name: string;
  artist: string;
  date: string;
  genres: string[];
  bg: string;
  composer?: string;
  tracks: TrackSpec[];
  trackCount: number;
}

interface PulseSpec {
  history: [MultiYearSnapshot, MultiYearSnapshot];
  monthly: [songRank: number, artistRank: number][];
  returningArtists: number[];
  returningSongs: number[];
  loved: number;
  lovesFirst: boolean;
  inLibrary: number;
  recent: (number | AlbumSpec)[];
}

interface PersonaSpec {
  id: DemoScenarioId;
  label: string;
  year: number;
  expectedYear: number;
  albumCount: number;
  artistCount: number;
  songLimit: number;
  topAlbums: AlbumSpec[];
  otherAlbums: AlbumSpec[];
  topWeight: number;
  otherWeight: number;
  freshBoost: number;
  pulse?: PulseSpec;
  listening?: ListeningProfile;
}

type ScenarioError = {
  kind: 'error';
  code: 'auth-cancelled' | 'auth-unavailable' | 'network' | 'no-developer-token';
  message: string;
  detail: string;
};

type ScenarioDataset = { kind: 'dataset'; dataset: ReplayDataset; rawResponse: MusicSummaryResponse };

const STOREFRONT = 'cn';
const CURRENT_YEAR = 2026;

const GENRE = {
  alt: '另类音乐',
  rock: '摇滚',
  postRock: '后摇滚',
  pop: '流行音乐',
  mandopop: '国语流行',
  jpop: '日本流行乐',
  kpop: '韩国流行乐',
  jazz: '爵士乐',
  hiphop: '嘻哈/说唱',
  electronic: '电子音乐',
  ambient: '氛围音乐',
  classical: '古典音乐',
  soundtrack: '原声音乐',
  newAge: '新世纪',
  rnb: 'R&B/灵魂乐',
  indiePop: '独立流行',
  dance: '舞曲',
  singer: '创作歌手',
  latin: '拉丁音乐',
  world: '世界音乐',
  folk: '民谣',
} as const;

function album(
  artist: string,
  name: string,
  date: string,
  genres: string[],
  bg: string,
  tracks: TrackSpec[],
  composer?: string,
): AlbumSpec {
  return {
    name,
    artist,
    date,
    genres,
    bg,
    composer,
    tracks,
    trackCount: tracks.length + 3 + (hashString(`${artist}${name}`) % 7),
  };
}

function single(artist: string, title: string, date: string, genres: string[], bg: string, composer?: string): AlbumSpec {
  return { ...album(artist, `${title} - Single`, date, genres, bg, [title], composer), trackCount: 1 };
}

function singles(rows: Array<[artist: string, title: string, date: string, genres: string[], bg: string, composer?: string]>): AlbumSpec[] {
  return rows.map(([artist, title, date, genres, bg, composer]) => single(artist, title, date, genres, bg, composer));
}

const MANWAN = album(
  '万能青年旅店',
  '冀西南林路行',
  '2020-12-12',
  [GENRE.rock, GENRE.alt],
  '#262b4f',
  ['山雀', '采石', '泥河', '河北墨麒麟', '郊眠寺'],
  '董亚千',
);

const SAKAMOTO_12 = album(
  '坂本龍一',
  '12',
  '2023-01-17',
  [GENRE.ambient, GENRE.classical],
  '#e4dccb',
  ['20210310', '20211130', '20211201', '20220123', '20220202', '20220207', '20220302 - sarabande'],
  '坂本龍一',
);

const GUODING = album(
  '郭顶',
  '飞行器的执行周期',
  '2016-09-23',
  [GENRE.mandopop, GENRE.singer],
  '#8fa3b5',
  ['水星记', '凄美地', '我们俩'],
  '郭顶',
);

const CURATOR_TOP: AlbumSpec[] = [
  MANWAN,
  SAKAMOTO_12,
  album(
    '潮间带',
    '低潮期的光',
    '2026-03-20',
    [GENRE.postRock, GENRE.alt],
    '#b8862f',
    ['涨潮之前', '低潮期的光', '灯塔与盐', '慢镜头', '海雾停留的第七天', '回声的余温'],
    '陈屿',
  ),
  album(
    'Nujabes',
    'Modal Soul',
    '2005-11-11',
    [GENRE.hiphop, GENRE.jazz],
    '#4d5b3a',
    ['Feather', 'Reflection Eternal', 'Luv(sic) Part 3', 'Modal Soul', 'Flowers', 'Horizon'],
    'Nujabes',
  ),
  album(
    '草东没有派对',
    '丑奴儿',
    '2016-01-08',
    [GENRE.rock, GENRE.alt],
    '#a4492f',
    ['大风吹', '烂泥', '山海', '情歌', '勇敢的人'],
    '草东没有派对',
  ),
  album(
    'Radiohead',
    'In Rainbows',
    '2007-10-10',
    [GENRE.alt, GENRE.rock],
    '#3e5a73',
    ['Weird Fishes / Arpeggi', 'Reckoner', 'Nude', 'House of Cards', '15 Step', 'Videotape'],
    'Radiohead',
  ),
  album(
    'Floating Points, Pharoah Sanders & London Symphony Orchestra',
    'Promises',
    '2021-03-26',
    [GENRE.jazz, GENRE.electronic],
    '#1f2a33',
    ['Movement 1', 'Movement 4', 'Movement 6', 'Movement 7', 'Movement 9'],
    'Sam Shepherd',
  ),
  album(
    'Lumen Atlas',
    'Quiet Instruments',
    '2026-05-08',
    [GENRE.ambient, GENRE.classical],
    '#6b7a4a',
    ['Glasshouse', 'Low Sun Over Water', 'Instrument for a Room', 'Paper Weather', 'Field Notes'],
    'Ines Halvorsen',
  ),
  album(
    'Ólafur Arnalds',
    'some kind of peace',
    '2020-11-06',
    [GENRE.classical, GENRE.ambient],
    '#5b6b7f',
    ['Saman', 'Loom', 'Woven Song', 'Spiral', 'Back to the Sky'],
    'Ólafur Arnalds',
  ),
  album(
    'Khruangbin',
    'Con Todo El Mundo',
    '2018-01-26',
    [GENRE.alt, GENRE.world],
    '#c2683f',
    ['Maria También', 'August 10', 'Lady and Man', 'Evan Finds the Third Room', 'Friday Morning'],
  ),
  album(
    '青葉市子',
    'アダンの風',
    '2020-12-02',
    [GENRE.folk, GENRE.jpop],
    '#9fb3ad',
    ['Porcelain', 'Asleep Among Endives', 'Dawn in the Adan', 'Easter Lily'],
    '青葉市子',
  ),
  album('窦唯', '黑梦', '1994-10-28', [GENRE.rock, GENRE.alt], '#17161c', ['高级动物', '黑梦', '窗外', '明天更漂亮'], '窦唯'),
];

const CURATOR_OTHERS: AlbumSpec[] = [
  album(
    'Yellow Magic Orchestra',
    'Yellow Magic Orchestra',
    '1978-11-25',
    [GENRE.electronic, GENRE.jpop],
    '#c9302c',
    [['Firecracker', 'Martin Denny'], ['Computer Game "Theme from the Circus"', 'Yellow Magic Orchestra']],
  ),
  GUODING,
  album('落日飞车', 'Jinji Kikko', '2016-11-25', [GENRE.indiePop, GENRE.mandopop], '#d98a6c', ['My Jinji', 'Candy Lips']),
  album('坂本龍一', 'async', '2017-03-29', [GENRE.ambient, GENRE.electronic], '#3a3a38', ['andata', 'solari'], '坂本龍一'),
  album(
    'Bill Evans',
    'You Must Believe in Spring',
    '1981-02-01',
    [GENRE.jazz],
    '#2f4858',
    [['B Minor Waltz (For Ellaine)', 'Bill Evans'], ['You Must Believe in Spring', 'Michel Legrand']],
  ),
  album('細野晴臣', 'Philharmony', '1982-05-21', [GENRE.electronic, GENRE.jpop], '#e6c84f', ['Sports Men'], '細野晴臣'),
  album('吉村弘', 'Music for Nine Post Cards', '1982-11-01', [GENRE.ambient, GENRE.newAge], '#e8e2d2', ['Water Copy', 'Clouds'], '吉村弘'),
  album('王菲', '浮躁', '1996-06-01', [GENRE.mandopop, GENRE.alt], '#7a2e3b', ['浮躁'], '王菲'),
  album('Bonobo', 'Migration', '2017-01-13', [GENRE.electronic], '#25404f', ['Kerala']),
  album('Four Tet', 'Sixteen Oceans', '2020-03-13', [GENRE.electronic], '#c5d1c0', ['Baby']),
  album(
    'Sufjan Stevens',
    'Carrie & Lowell',
    '2015-03-31',
    [GENRE.singer, GENRE.folk],
    '#5e6f63',
    ['Should Have Known Better', 'Fourth of July'],
    'Sufjan Stevens',
  ),
  album('Fishmans', '空中キャンプ', '1996-02-01', [GENRE.jpop, GENRE.alt], '#86a8c4', ['ナイトクルージング'], '佐藤伸治'),
  album('Cocteau Twins', 'Heaven or Las Vegas', '1990-09-17', [GENRE.alt], '#d6a5b3', ['Cherry-Coloured Funk']),
  album('Hania Rani', 'Esja', '2019-04-05', [GENRE.classical], '#d0d3d0', ['Eden'], 'Hania Rani'),
  album('Kiasmos', 'Kiasmos', '2014-10-27', [GENRE.electronic], '#101418', ['Looped']),
  album('陈绮贞', '华丽的冒险', '2005-09-23', [GENRE.mandopop, GENRE.folk], '#b9c7a5', ['旅行的意义'], '陈绮贞'),
  album(
    'Penguin Cafe Orchestra',
    'Signs of Life',
    '1987-03-01',
    [GENRE.classical, GENRE.world],
    '#c7b28a',
    ['Perpetuum Mobile'],
    'Simon Jeffes',
  ),
  album('Talk Talk', 'Laughing Stock', '1991-09-16', [GENRE.alt, GENRE.postRock], '#355c4b', ['New Grass']),
  ...singles([
    ['盐湖公路', '冬季航线', '2026-01-09', [GENRE.indiePop, GENRE.mandopop], '#38507a', '林舟'],
    ['Velvet Meridian', 'Paper Lanterns', '2026-02-13', [GENRE.indiePop, GENRE.alt], '#e0b878'],
    ['青苔信号', '慢速的城', '2026-03-06', [GENRE.postRock], '#506b45', '许原'],
    ['Sora Tanabe', 'Late Train to Kamakura', '2026-04-17', [GENRE.jpop, GENRE.jazz], '#d3735a'],
    ['午夜植物园', '叶脉', '2026-05-22', [GENRE.alt, GENRE.mandopop], '#2e4a3f', '周叶'],
    ['The Northern Rooms', 'Slow Arithmetic', '2026-06-12', [GENRE.postRock, GENRE.alt], '#47566e'],
    ['雾港', '灯塔守夜人', '2026-07-03', [GENRE.folk, GENRE.mandopop], '#c9b99a', '雾港'],
    ['Amaro Field', 'Tidal Hymn', '2026-08-21', [GENRE.classical, GENRE.ambient], '#1c2440', 'Amaro Field'],
    ['纸飞机合作社', '二〇二六的夏天', '2026-07-31', [GENRE.indiePop, GENRE.mandopop], '#e9d8a6'],
    ['Ines Halvorsen', 'Glass Orchard', '2026-09-18', [GENRE.classical], '#a7896b', 'Ines Halvorsen'],
    ['蓝调公寓', '第七层的雨', '2026-10-30', [GENRE.jazz, GENRE.mandopop], '#3b4c6b', '蓝调公寓'],
  ]),
];

const CLASSICAL_TOP: AlbumSpec[] = [
  album(
    'Glenn Gould',
    'Bach: The Goldberg Variations, BWV 988 (1981 Recording)',
    '1982-09-01',
    [GENRE.classical],
    '#d7cfbf',
    [
      'Goldberg Variations, BWV 988: Aria',
      'Goldberg Variations, BWV 988: Variation 1',
      'Goldberg Variations, BWV 988: Variation 2',
      'Goldberg Variations, BWV 988: Variation 3, Canone all’Unisono',
      'Goldberg Variations, BWV 988: Variation 5',
      'Goldberg Variations, BWV 988: Variation 13',
      'Goldberg Variations, BWV 988: Variation 25',
      'Goldberg Variations, BWV 988: Aria da capo',
    ],
    'Johann Sebastian Bach',
  ),
  album(
    'Max Richter',
    'The Blue Notebooks',
    '2004-02-23',
    [GENRE.classical, GENRE.ambient],
    '#2c3f5c',
    [
      'On the Nature of Daylight',
      'The Blue Notebooks',
      'Horizon Variations',
      'Shadow Journal',
      'Vladimir’s Blues',
      'Arboretum',
      'Written on the Sky',
      'The Trees',
    ],
    'Max Richter',
  ),
  album(
    '久石譲 & London Symphony Orchestra',
    'Melodyphony: Best of Joe Hisaishi',
    '2010-10-06',
    [GENRE.soundtrack, GENRE.classical],
    '#e9e1cf',
    ['Summer', 'Departures', 'Kiki’s Delivery Service', 'Princess Mononoke', 'Ponyo on the Cliff by the Sea', 'One Summer’s Day', 'The Wind Forest'],
    '久石譲',
  ),
  album(
    'Víkingur Ólafsson',
    'Debussy · Rameau',
    '2020-03-27',
    [GENRE.classical],
    '#7e8f99',
    [
      ['Debussy: La damoiselle élue: Prélude', 'Claude Debussy'],
      ['Rameau: Le rappel des oiseaux', 'Jean-Philippe Rameau'],
      ['Debussy: Préludes, Book 1: VI. Des pas sur la neige', 'Claude Debussy'],
      ['Rameau: Les tendres plaintes', 'Jean-Philippe Rameau'],
      ['Debussy: Children’s Corner: VI. Golliwogg’s Cakewalk', 'Claude Debussy'],
      ['Rameau: Les Cyclopes', 'Jean-Philippe Rameau'],
      ['Rameau: The Arts and the Hours', 'Jean-Philippe Rameau'],
      ['Debussy: Images, Book 2: III. Poissons d’or', 'Claude Debussy'],
    ],
  ),
  album(
    'Jean-Yves Thibaudet',
    'Ravel: Complete Works for Solo Piano',
    '1992-01-01',
    [GENRE.classical],
    '#40243a',
    [
      'Pavane pour une infante défunte',
      'Jeux d’eau',
      'Gaspard de la nuit: I. Ondine',
      'Gaspard de la nuit: II. Le gibet',
      'Gaspard de la nuit: III. Scarbo',
      'Le tombeau de Couperin: I. Prélude',
      'Miroirs: III. Une barque sur l’océan',
    ],
    'Maurice Ravel',
  ),
  album(
    '坂本龍一',
    'BTTB',
    '1998-11-24',
    [GENRE.classical, GENRE.newAge],
    '#f0ece2',
    ['energy flow', 'opus', 'Bachata', 'Lorenz and Watson', 'Prelude', 'Chanson', 'Intermezzo'],
    '坂本龍一',
  ),
  album(
    'Nils Frahm',
    'All Melody',
    '2018-01-26',
    [GENRE.classical, GENRE.electronic],
    '#1e3a3a',
    ['Sunson', 'A Place', 'My Friend the Forest', 'Human Range', 'Forever Changeless', 'All Melody', '#2'],
    'Nils Frahm',
  ),
  album(
    'Jóhann Jóhannsson',
    'Orphée',
    '2016-09-16',
    [GENRE.classical, GENRE.ambient],
    '#0f1a24',
    ['Flight from the City', 'A Song for Europa', 'Good Night, Day', 'Fragment I', 'Orphée', 'By the Roes, and by the Hinds of the Field'],
    'Jóhann Jóhannsson',
  ),
  album(
    'Hilary Hahn',
    'Hilary Hahn Plays Bach: Violin Sonatas Nos. 1 & 2, Partita No. 1',
    '2018-09-28',
    [GENRE.classical],
    '#b25d3b',
    [
      'Violin Sonata No. 1 in G Minor, BWV 1001: I. Adagio',
      'Violin Sonata No. 1 in G Minor, BWV 1001: II. Fuga',
      'Violin Sonata No. 1 in G Minor, BWV 1001: III. Siciliana',
      'Violin Sonata No. 1 in G Minor, BWV 1001: IV. Presto',
      'Partita No. 1 in B Minor, BWV 1002: I. Allemanda',
      'Violin Sonata No. 2 in A Minor, BWV 1003: III. Andante',
    ],
    'Johann Sebastian Bach',
  ),
  album(
    'Hanna Lindqvist Quartet',
    'Night Chorales',
    '2026-02-20',
    [GENRE.classical],
    '#29314d',
    [
      ['Spiegel im Spiegel', 'Arvo Pärt'],
      ['Rain Tree Sketch II', '武満徹'],
      ['Für Alina', 'Arvo Pärt'],
      ['Litany I: Adagio', '武満徹'],
      ['Rêverie, L. 68', 'Claude Debussy'],
      ['Gnossienne No. 1', 'Erik Satie'],
    ],
  ),
];

const CLASSICAL_OTHERS: AlbumSpec[] = [
  album(
    'Yo-Yo Ma',
    'Six Evolutions - Bach: Cello Suites',
    '2018-08-17',
    [GENRE.classical],
    '#cbb38c',
    [
      'Cello Suite No. 1 in G Major, BWV 1007: I. Prélude',
      'Cello Suite No. 1 in G Major, BWV 1007: II. Allemande',
      'Cello Suite No. 5 in C Minor, BWV 1011: IV. Sarabande',
    ],
    'Johann Sebastian Bach',
  ),
  album(
    'Krystian Zimerman',
    'Debussy: Préludes',
    '1994-03-01',
    [GENRE.classical],
    '#5e4b6b',
    ['Préludes, Book 1: VIII. La fille aux cheveux de lin', 'Préludes, Book 1: X. La cathédrale engloutie'],
    'Claude Debussy',
  ),
  album(
    'Seong-Jin Cho',
    'Debussy',
    '2017-11-10',
    [GENRE.classical],
    '#a9bfd1',
    ['Suite bergamasque, L. 75: III. Clair de lune', 'Estampes, L. 100: II. La soirée dans Grenade'],
    'Claude Debussy',
  ),
  album(
    'Yuja Wang',
    'The Berlin Recital',
    '2018-03-02',
    [GENRE.classical],
    '#141414',
    [
      ['Piano Sonata No. 10, Op. 70', 'Alexander Scriabin'],
      ['Études, Book 1: No. 3, Touches bloquées', 'György Ligeti'],
      ['Piano Sonata No. 8 in B-Flat Major, Op. 84: II. Andante sognando', 'Sergei Prokofiev'],
    ],
  ),
  album(
    'Gidon Kremer',
    'Tabula Rasa',
    '1984-09-01',
    [GENRE.classical],
    '#e2dfd6',
    ['Fratres', 'Cantus in Memory of Benjamin Britten', 'Tabula Rasa: II. Silentium'],
    'Arvo Pärt',
  ),
  album(
    'Ennio Morricone',
    'Nuovo Cinema Paradiso (Original Motion Picture Soundtrack)',
    '1988-11-17',
    [GENRE.soundtrack],
    '#9c3d2f',
    [['Cinema Paradiso', 'Ennio Morricone'], ['Love Theme', 'Andrea Morricone']],
  ),
  album(
    '坂本龍一',
    'Merry Christmas Mr. Lawrence (Original Motion Picture Soundtrack)',
    '1983-05-01',
    [GENRE.soundtrack],
    '#d9b04f',
    ['Merry Christmas Mr. Lawrence', 'The Seed and the Sower'],
    '坂本龍一',
  ),
  album(
    'Hans Zimmer',
    'Interstellar (Original Motion Picture Soundtrack)',
    '2014-11-17',
    [GENRE.soundtrack],
    '#0d1117',
    ['Cornfield Chase', 'Day One', 'No Time for Caution'],
  ),
  album(
    '马友友',
    'Crouching Tiger, Hidden Dragon (Original Motion Picture Soundtrack)',
    '2000-06-27',
    [GENRE.soundtrack, GENRE.classical],
    '#556b45',
    ['Crouching Tiger, Hidden Dragon', 'The Eternal Vow'],
    '谭盾',
  ),
  album(
    'Víkingur Ólafsson',
    'Philip Glass: Piano Works',
    '2017-01-27',
    [GENRE.classical],
    '#cfd8dc',
    ['Opening', 'Etude No. 2'],
    'Philip Glass',
  ),
  album(
    'Hildur Guðnadóttir',
    'Chernobyl (Music from the Original TV Series)',
    '2019-05-31',
    [GENRE.soundtrack, GENRE.ambient],
    '#3b4a3f',
    ['Bridge of Death'],
    'Hildur Guðnadóttir',
  ),
  album(
    'Alexandre Tharaud',
    'Satie: Avant-dernières pensées',
    '2009-03-01',
    [GENRE.classical],
    '#e7d9c4',
    ['Gymnopédie No. 1', 'Gnossienne No. 3'],
    'Erik Satie',
  ),
  album('Lang Lang', 'Piano Book', '2019-03-29', [GENRE.classical], '#22303f', ['Für Elise, WoO 59'], 'Ludwig van Beethoven'),
  ...singles([
    ['Clara Wynn', 'Nocturne in Blue Hours', '2026-04-10', [GENRE.classical], '#1f3550', 'Clara Wynn'],
    ['Kioi Strings', 'Air: For Flute', '2026-09-25', [GENRE.classical], '#a6b0a0', '武満徹'],
  ]),
];

const SINGLES_TOP: AlbumSpec[] = [
  album('Neon Diary', 'Soft Machines', '2026-04-10', [GENRE.electronic, GENRE.indiePop], '#ff6f61', [
    'Soft Machines',
    'Afterimage',
    'Night Bus Bloom',
  ]),
  album('Magdalena Bay', 'Imaginal Disk', '2024-08-23', [GENRE.pop, GENRE.electronic], '#7a3fa0', ['Image', 'Death & Romance']),
  album('Caroline Polachek', 'Desire, I Want to Turn Into You', '2023-02-14', [GENRE.pop, GENRE.alt], '#3d7dd8', [
    'Welcome to My Island',
    'Bunny Is a Rider',
  ]),
  album('Fred again..', 'Actual Life 3 (January 1 - September 9 2022)', '2022-10-28', [GENRE.electronic, GENRE.dance], '#d8d4cc', [
    'Delilah (pull me out of this)',
    'Danielle (smile on my face)',
  ]),
  album('Kaya Shore', 'Satellite Heart', '2026-06-19', [GENRE.rnb, GENRE.pop], '#2a1b3d', ['Satellite Heart']),
  album('Charli xcx', 'BRAT', '2024-06-07', [GENRE.pop, GENRE.dance], '#8ace00', ['360']),
  album('Jamie xx', 'In Waves', '2024-09-20', [GENRE.electronic, GENRE.dance], '#e8e0d0', ['Baddy on the Floor']),
  album('Clairo', 'Charm', '2024-07-12', [GENRE.indiePop, GENRE.singer], '#a26b3f', ['Sexy to Someone']),
  album('Mk.gee', 'Two Star & the Dream Police', '2024-02-02', [GENRE.alt, GENRE.rnb], '#1d1d22', ['Are You Looking Up']),
  album('夜行动物园', '霓虹之下', '2026-01-16', [GENRE.indiePop, GENRE.mandopop], '#14324a', ['霓虹之下']),
  album('Kali Uchis', 'Orquídeas', '2024-01-12', [GENRE.rnb, GENRE.latin], '#d95f8a', ['Igual Que Un Ángel']),
  album('Aster Vale', 'Afterglow Season', '2026-09-04', [GENRE.indiePop, GENRE.alt], '#f2c14e', []),
];

const SINGLES_OTHERS: AlbumSpec[] = singles([
  ['PinkPantheress', 'Boy’s a liar', '2022-11-30', [GENRE.pop, GENRE.dance], '#f4b6c2'],
  ['NewJeans', 'Ditto', '2022-12-19', [GENRE.kpop], '#bcd4e6'],
  ['NewJeans', 'Super Shy', '2023-07-07', [GENRE.kpop], '#9ad0ec'],
  ['Tyla', 'Water', '2023-07-28', [GENRE.pop, GENRE.rnb], '#1f6f8b'],
  ['SZA', 'Snooze', '2022-12-09', [GENRE.rnb], '#2b5a7a'],
  ['Billie Eilish', 'BIRDS OF A FEATHER', '2024-05-17', [GENRE.alt, GENRE.pop], '#86b6d9'],
  ['Sabrina Carpenter', 'Espresso', '2024-04-11', [GENRE.pop], '#b2463c'],
  ['Chappell Roan', 'Good Luck, Babe!', '2024-04-05', [GENRE.pop], '#d65a8c'],
  ['beabadoobee', 'Glue Song', '2023-02-22', [GENRE.indiePop], '#d6c39a'],
  ['Japanese Breakfast', 'Be Sweet', '2021-03-02', [GENRE.indiePop], '#f0a94b'],
  ['KAYTRANADA & H.E.R.', 'Intimidated', '2021-02-26', [GENRE.rnb, GENRE.electronic], '#5c3d7a'],
  ['Four Tet', 'Three Drums', '2023-10-04', [GENRE.electronic], '#2f3e2f'],
  ['Overmono', 'Good Lies', '2023-03-28', [GENRE.electronic, GENRE.dance], '#a8b4bd'],
  ['Kelela', 'Happy Ending', '2023-01-04', [GENRE.rnb, GENRE.electronic], '#0e2a47'],
  ['Yaeji', 'For Granted', '2023-02-01', [GENRE.electronic, GENRE.dance], '#c4d65b'],
  ['Arlo Parks', 'Weightless', '2023-02-01', [GENRE.indiePop, GENRE.singer], '#e0b39a'],
  ['Steve Lacy', 'Bad Habit', '2022-06-29', [GENRE.rnb, GENRE.alt], '#d14b2f'],
  ['Daniel Caesar', 'Always', '2023-04-07', [GENRE.rnb], '#6d5741'],
  ['RAYE', 'Escapism.', '2022-10-12', [GENRE.pop, GENRE.rnb], '#1c1c1c'],
  ['ROSALÍA', 'DESPECHÁ', '2022-07-28', [GENRE.latin, GENRE.pop], '#f2d16b'],
  ['Peggy Gou', '(It Goes Like) Nanana', '2023-06-15', [GENRE.dance, GENRE.electronic], '#e86a3a'],
  ['Jai Paul', 'Do You Love Her Now', '2019-06-14', [GENRE.rnb, GENRE.electronic], '#3a2f5b'],
  ['Men I Trust', 'Billie Toppy', '2021-06-22', [GENRE.indiePop], '#9fb7a1'],
  ['Phoebe Bridgers', 'Kyoto', '2020-02-27', [GENRE.alt, GENRE.singer], '#3b3b4f'],
  ['Cigarettes After Sex', 'Tejano Blue', '2024-05-07', [GENRE.alt, GENRE.indiePop], '#202020'],
  ['Faye Webster', 'Lego Ring', '2024-02-08', [GENRE.indiePop, GENRE.singer], '#d7a6c4'],
  ['Tame Impala', 'Lost in Yesterday', '2020-01-30', [GENRE.alt, GENRE.rock], '#c96f2d'],
  ['宇多田ヒカル', 'Gold ~また逢う日まで~', '2023-07-14', [GENRE.jpop], '#e2c36b', '宇多田ヒカル'],
  ['藤井 風', '死ぬのがいいわ', '2020-05-20', [GENRE.jpop], '#4a4a63', '藤井 風'],
  ['Lorde', 'What Was That', '2025-04-24', [GENRE.alt, GENRE.pop], '#8faac2'],
  ['Bon Iver', 'Everything Is Peaceful Love', '2025-04-11', [GENRE.alt, GENRE.folk], '#c8a35b'],
  ['告五人', '唯一', '2021-10-29', [GENRE.mandopop, GENRE.indiePop], '#5d7a92', '潘云安'],
  ['Jungle', 'Back On 74', '2023-03-28', [GENRE.dance, GENRE.rnb], '#f05a28'],
  ['FKA twigs', 'Eusexua', '2024-09-25', [GENRE.electronic, GENRE.alt], '#b6c4cf'],
  ['Bad Bunny', 'DtMF', '2025-01-05', [GENRE.latin], '#3e6b3a'],
  ['Doechii', 'DENIAL IS A RIVER', '2024-08-30', [GENRE.hiphop], '#7d8c3a'],
  ['Mk.gee', 'Alesis', '2024-02-02', [GENRE.alt], '#26262c'],
  ['Neon Diary', 'Pink Static', '2026-01-23', [GENRE.electronic, GENRE.indiePop], '#ff8a7a'],
  ['Neon Diary', 'Summer Firmware', '2026-07-17', [GENRE.electronic, GENRE.indiePop], '#ff9f6e'],
  ['Kaya Shore', 'Low Orbit', '2026-03-13', [GENRE.rnb], '#3a2556'],
  ['Kaya Shore', 'Blue Hour Again', '2026-10-09', [GENRE.rnb, GENRE.pop], '#2f2350'],
  ['Aster Vale', 'Golden Static', '2026-05-29', [GENRE.indiePop], '#f4c95d'],
  ['夜行动物园', '凌晨三点的便利店', '2026-03-27', [GENRE.indiePop, GENRE.mandopop], '#183a56'],
  ['夜行动物园', '地铁末班', '2026-08-14', [GENRE.indiePop, GENRE.mandopop], '#1c4160', '程夜'],
  ['Halo Theory', 'Glasswing', '2026-02-06', [GENRE.electronic, GENRE.dance], '#5be0c8'],
  ['Halo Theory', 'Pressure Points', '2026-06-05', [GENRE.electronic, GENRE.dance], '#4fd1b9'],
  ['Mira Okafor', 'Sugar Cloud', '2026-01-30', [GENRE.rnb], '#c76d8e'],
  ['Mira Okafor', 'Slow Burn Club', '2026-09-11', [GENRE.rnb, GENRE.dance], '#b85c80'],
  ['橘子汽水', '晚风充电', '2026-04-24', [GENRE.indiePop, GENRE.mandopop], '#f7a541', '橘子汽水'],
  ['橘子汽水', '你好，七月', '2026-07-10', [GENRE.indiePop, GENRE.mandopop], '#f59f3a'],
  ['Pale Coast', 'Daydream Protocol', '2026-02-27', [GENRE.indiePop, GENRE.alt], '#a9d6e5'],
  ['Pale Coast', 'Weekend Ghosts', '2026-11-06', [GENRE.indiePop, GENRE.alt], '#95c8dc'],
  ['Juno Park', 'Static Love', '2026-03-20', [GENRE.kpop, GENRE.pop], '#e7b8d6'],
  ['Juno Park', 'Orbit Kiss', '2026-08-28', [GENRE.kpop], '#dca8cc'],
  ['星野ユウ', 'Midnight Tape', '2026-05-15', [GENRE.jpop, GENRE.electronic], '#3e4f8c', '星野ユウ'],
  ['星野ユウ', 'Summer Echo', '2026-07-24', [GENRE.jpop], '#4a5d9a'],
  ['Velvet Arcade', 'Polaroid Weather', '2026-04-03', [GENRE.indiePop], '#d4a373'],
  ['Velvet Arcade', 'Heartbeat Rental', '2026-10-16', [GENRE.indiePop, GENRE.dance], '#c99563'],
  ['Lumi Sato', 'Ferris Wheel', '2026-06-26', [GENRE.jpop, GENRE.indiePop], '#f1c0b9'],
  ['Saint Ivory', 'Cold Water Gospel', '2026-02-20', [GENRE.rnb, GENRE.alt], '#2d2a32'],
  ['Saint Ivory', 'Velvet Rope', '2026-09-25', [GENRE.rnb], '#38343f'],
  ['薄荷电台', '频率', '2026-05-08', [GENRE.electronic, GENRE.mandopop], '#6fcf97', '薄荷电台'],
  ['Glass Animals Club', 'Tidepool', '2026-03-06', [GENRE.alt, GENRE.indiePop], '#7fb7be'],
  ['Nova Reyes', 'Desert Radio', '2026-06-12', [GENRE.latin, GENRE.pop], '#e07a5f'],
  ['Nova Reyes', 'Luz de Neón', '2026-11-13', [GENRE.latin, GENRE.dance], '#d76f55'],
  ['Kite & Kettle', 'Small Hours', '2026-01-02', [GENRE.indiePop, GENRE.folk], '#b5c99a'],
  ['Echo Tamura', 'Ultraviolet Lullaby', '2026-04-17', [GENRE.electronic, GENRE.ambient], '#4b3f72'],
  ['Echo Tamura', 'Window Seat', '2026-10-02', [GENRE.electronic], '#574a80'],
  ['白昼梦工厂', '漂浮练习', '2026-06-19', [GENRE.indiePop, GENRE.mandopop], '#dfe7fd', '阿梦'],
  ['Ruby Lane', 'Honey Static', '2026-05-01', [GENRE.pop], '#e63946'],
  ['Ruby Lane', 'Second Skin', '2026-08-07', [GENRE.pop, GENRE.dance], '#d62f3c'],
  ['Moth & Moon', 'Paperweight', '2026-02-13', [GENRE.alt, GENRE.indiePop], '#6c6f7d'],
  ['Cobalt Youth', 'Overpass', '2026-07-03', [GENRE.alt, GENRE.rock], '#1d4e89'],
  ['Cobalt Youth', 'Signal Fire', '2026-11-20', [GENRE.alt, GENRE.rock], '#235a9c'],
  ['Yara Bloom', 'Petal Code', '2026-03-27', [GENRE.electronic, GENRE.pop], '#f4acb7'],
  ['Hollow Pines', 'Northbound', '2026-05-22', [GENRE.indiePop, GENRE.folk], '#2f5d50'],
  ['Hollow Pines', 'Campfire Static', '2026-09-04', [GENRE.indiePop], '#376a5c'],
  ['雨季信号', '潮湿的夏天', '2026-06-05', [GENRE.mandopop, GENRE.rnb], '#527c88'],
  ['Teo Marlowe', 'Phone Light', '2026-08-21', [GENRE.rnb, GENRE.pop], '#7b5ea7'],
  ['Soft Glitch', 'Buffering', '2026-10-23', [GENRE.electronic, GENRE.dance], '#00a6a6'],
  ['Soft Glitch', 'Loading Screen Love', '2026-04-10', [GENRE.electronic, GENRE.indiePop], '#0f9c9c'],
  ['Lumi Sato', 'Konbini Lights', '2026-11-27', [GENRE.jpop, GENRE.electronic], '#efb0a8'],
  ['Teo Marlowe', 'Late Checkout', '2026-02-27', [GENRE.rnb], '#6c519a'],
  ['Moth & Moon', 'Ceiling Stars', '2026-12-04', [GENRE.alt, GENRE.indiePop], '#5f6270'],
]);

const catalog = [...CURATOR_TOP, ...CURATOR_OTHERS, ...CLASSICAL_TOP, ...CLASSICAL_OTHERS]
  .filter(record => record.date < '2000' || (record.date < String(CURRENT_YEAR) && !record.genres.includes(GENRE.classical)))
  .sort((a, b) => a.date.localeCompare(b.date));
const earlyAlbums = catalog.filter(record => !record.genres.includes(GENRE.classical)).slice(0, 12);

const companionGenres: Record<GenreSampleId, string[]> = {
  rock: [GENRE.rock, GENRE.postRock, GENRE.alt, GENRE.folk],
  jazz: [GENRE.jazz, GENRE.world, GENRE.hiphop, GENRE.ambient],
  hiphop: [GENRE.hiphop, GENRE.rnb, GENRE.latin, GENRE.jazz, GENRE.electronic],
  electronic: [GENRE.electronic, GENRE.ambient, GENRE.dance],
  kpop: [GENRE.kpop, GENRE.dance, GENRE.pop, GENRE.indiePop],
  rnb: [GENRE.rnb, GENRE.latin, GENRE.hiphop, GENRE.singer, GENRE.pop, GENRE.indiePop],
  soundtrack: [GENRE.soundtrack, GENRE.newAge, GENRE.ambient, GENRE.classical],
  cantopop: [GENRE.mandopop, GENRE.jpop, GENRE.rock, GENRE.singer],
};

const sampleListening: Record<GenreSampleId, ListeningProfile> = {
  rock: { minutes: 33_000, day: 'commute', year: 'summer' },
  jazz: { minutes: 24_000, day: 'night', year: 'winter' },
  hiphop: { minutes: 41_000, day: 'night', year: 'summer' },
  electronic: { minutes: 36_000, day: 'night', year: 'autumn' },
  kpop: { minutes: 44_000, day: 'commute', year: 'rising' },
  rnb: { minutes: 29_000, day: 'evening', year: 'autumn' },
  soundtrack: { minutes: 31_000, day: 'desk', year: 'winter' },
  cantopop: { minutes: 26_000, day: 'evening', year: 'steady' },
};

function genreSample(id: GenreSampleId): PersonaSpec {
  const { tag, title, records } = genreSamples[id];
  const featured = records.map(([artist, name, year, bg, titles, composer]) =>
    album(artist, name, `${year}-06-12`, [tag], bg, titles.split('|'), composer));
  const genres = companionGenres[id];
  const companions = [...CURATOR_TOP, ...CURATOR_OTHERS, ...SINGLES_TOP, ...CLASSICAL_TOP]
    .filter(entry => entry.trackCount > 1 && genres.includes(entry.genres[0]))
    .sort((a, b) => genres.indexOf(a.genres[0]) - genres.indexOf(b.genres[0]))
    .slice(0, 12 - featured.length);
  const topAlbums = [...featured, ...companions];
  const others = [...SINGLES_OTHERS, ...CURATOR_OTHERS, ...CURATOR_TOP].filter(entry => !topAlbums.includes(entry));
  return {
    id, label: title, year: CURRENT_YEAR, expectedYear: CURRENT_YEAR, albumCount: 12, artistCount: 12, songLimit: 100,
    topAlbums, otherAlbums: others,
    topWeight: 1, otherWeight: 0.32, freshBoost: 1, listening: sampleListening[id],
  };
}

const PERSONA_SPECS: Record<SampleId, PersonaSpec> = {
  rock: genreSample('rock'),
  jazz: genreSample('jazz'),
  hiphop: genreSample('hiphop'),
  electronic: genreSample('electronic'),
  kpop: genreSample('kpop'),
  rnb: genreSample('rnb'),
  soundtrack: genreSample('soundtrack'),
  cantopop: genreSample('cantopop'),
  'catalog-favorites': {
    id: 'catalog-favorites',
    label: '爱听老歌',
    year: CURRENT_YEAR,
    expectedYear: CURRENT_YEAR,
    albumCount: 12,
    artistCount: 12,
    songLimit: 100,
    topAlbums: earlyAlbums,
    otherAlbums: catalog.filter(record => !earlyAlbums.includes(record)),
    topWeight: 1,
    otherWeight: 0.6,
    freshBoost: 1,
    listening: { minutes: 21_000, day: 'evening', year: 'autumn' },
    pulse: {
      history: [
        { year: 2024, topSongName: '浮躁', topArtistName: '王菲', songCount: 100, averageYear: 2002.3 },
        { year: 2025, topSongName: '高级动物', topArtistName: '窦唯', songCount: 100, averageYear: 2004.5 },
      ],
      monthly: [[1, 1], [5, 2], [9, 4], [1, 1], [14, 5], [6, 3], [12, 7], [3, 3], [4, 4], [6, 3], [2, 1], [1, 1]],
      returningArtists: [1, 2, 3, 4, 5, 6, 7],
      returningSongs: [1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15, 18, 20, 21, 22, 23, 27, 28, 30, 32, 35, 38, 44, 48, 51, 63, 66, 68, 71, 79, 81],
      loved: 29,
      lovesFirst: true,
      inLibrary: 81,
      recent: [6, 1, 13, 24],
    },
  },
  'curator-2026': {
    id: 'curator-2026',
    label: '什么都听',
    year: CURRENT_YEAR,
    expectedYear: CURRENT_YEAR,
    albumCount: 12,
    artistCount: 12,
    songLimit: 100,
    topAlbums: CURATOR_TOP,
    otherAlbums: CURATOR_OTHERS,
    topWeight: 1,
    otherWeight: 0.62,
    freshBoost: 1.1,
    listening: { minutes: 38_000, day: 'desk', year: 'steady' },
    pulse: {
      history: [
        { year: 2024, topSongName: 'Weird Fishes / Arpeggi', topArtistName: 'Radiohead', songCount: 88, averageYear: 2009.5 },
        { year: 2025, topSongName: 'Reflection Eternal', topArtistName: 'Nujabes', songCount: 100, averageYear: 2011.8 },
      ],
      monthly: [[3, 1], [1, 4], [2, 2], [6, 2], [4, 3], [7, 5], [9, 6], [27, 8], [12, 3], [10, 6], [1, 4], [3, 1]],
      returningArtists: [4, 1, 6, 7],
      returningSongs: [13, 1, 3, 9, 10, 19, 26, 28, 36, 41, 42, 44, 53, 55, 59, 63, 67, 75],
      loved: 38,
      lovesFirst: true,
      inLibrary: 76,
      recent: [3, 1, single('潮间带', '冬日潮汐', '2026-12-11', [GENRE.ambient], '#39586a'), 94],
    },
  },
  'classical-archivist': {
    id: 'classical-archivist',
    label: '古典乐迷',
    year: CURRENT_YEAR,
    expectedYear: CURRENT_YEAR,
    albumCount: 10,
    artistCount: 10,
    songLimit: 100,
    topAlbums: CLASSICAL_TOP,
    otherAlbums: CLASSICAL_OTHERS,
    topWeight: 1,
    otherWeight: 0.5,
    freshBoost: 1,
    listening: { minutes: 27_000, day: 'morning', year: 'winter' },
    pulse: {
      history: [
        { year: 2024, topSongName: 'On the Nature of Daylight', topArtistName: 'Max Richter', songCount: 100, averageYear: 2007.2 },
        { year: 2025, topSongName: 'Goldberg Variations, BWV 988: Aria', topArtistName: 'Glenn Gould', songCount: 100, averageYear: 2004.6 },
      ],
      monthly: [[4, 1], [34, 1], [3, 5], [1, 1], [9, 5], [26, 5], [14, 6], [23, 6], [16, 1], [29, 5], [37, 1], [1, 1]],
      returningArtists: [1, 5, 2, 6, 4, 8],
      returningSongs: [
        4, 1, 2, 3, 5, 8, 9, 12, 13, 14, 16, 17, 19, 22, 23, 25, 26,
        27, 28, 29, 32, 33, 34, 37, 38, 39, 42, 51, 54, 59, 68, 75, 81, 91,
      ],
      loved: 11,
      lovesFirst: false,
      inLibrary: 88,
      recent: [1, 59, 34, 9],
    },
  },
  'singles-chaser': {
    id: 'singles-chaser',
    label: '爱听新歌',
    year: CURRENT_YEAR,
    expectedYear: CURRENT_YEAR,
    albumCount: 12,
    artistCount: 12,
    songLimit: 100,
    topAlbums: SINGLES_TOP,
    otherAlbums: SINGLES_OTHERS,
    topWeight: 0.85,
    otherWeight: 1,
    freshBoost: 1.45,
    listening: { minutes: 46_000, day: 'commute', year: 'rising' },
    pulse: {
      history: [
        { year: 2024, topSongName: 'Espresso', topArtistName: 'Sabrina Carpenter', songCount: 95, averageYear: 2022.8 },
        { year: 2025, topSongName: 'What Was That', topArtistName: 'Lorde', songCount: 100, averageYear: 2023.9 },
      ],
      monthly: [[3, 1], [14, 10], [28, 7], [17, 3], [1, 2], [16, 9], [12, 1], [5, 5], [10, 6], [6, 3], [2, 12], [18, 8]],
      returningArtists: [1],
      returningSongs: [24, 23, 26, 34],
      loved: 42,
      lovesFirst: true,
      inLibrary: 34,
      recent: [
        single('Juno Park', 'Last Call', '2026-12-11', [GENRE.pop], '#81395c'),
        18,
        single('夜行动物园', '凌晨来电', '2026-12-04', [GENRE.mandopop], '#304066'),
        2,
      ],
    },
  },
};

const SPARSE_SPEC: PersonaSpec = {
  id: 'edge-sparse',
  label: '听歌较少（6 首）',
  year: CURRENT_YEAR,
  expectedYear: CURRENT_YEAR,
  albumCount: 2,
  artistCount: 3,
  songLimit: 6,
  topAlbums: [{ ...MANWAN, tracks: MANWAN.tracks.slice(0, 3) }, { ...SAKAMOTO_12, tracks: SAKAMOTO_12.tracks.slice(0, 2) }],
  otherAlbums: [{ ...GUODING, tracks: GUODING.tracks.slice(0, 1) }],
  topWeight: 1,
  otherWeight: 0.8,
  freshBoost: 1,
  listening: { minutes: 2_100, day: 'evening', year: 'steady' },
};

const OUTDATED_YEAR = 2024;

const OUTDATED_SPEC: PersonaSpec = {
  id: 'edge-outdated-year',
  label: '接口返回往年（2024）',
  year: OUTDATED_YEAR,
  expectedYear: CURRENT_YEAR,
  albumCount: 10,
  artistCount: 10,
  songLimit: 40,
  topAlbums: CURATOR_TOP.filter((spec) => Number(spec.date.slice(0, 4)) <= OUTDATED_YEAR),
  otherAlbums: CURATOR_OTHERS.filter((spec) => Number(spec.date.slice(0, 4)) <= OUTDATED_YEAR),
  topWeight: 1,
  otherWeight: 0.7,
  freshBoost: 1,
  listening: { minutes: 30_000, day: 'desk', year: 'summer' },
};

const EMPTY_SPEC: PersonaSpec = {
  id: 'edge-empty',
  label: '新用户（无数据）',
  year: CURRENT_YEAR,
  expectedYear: CURRENT_YEAR,
  albumCount: 0,
  artistCount: 0,
  songLimit: 0,
  topAlbums: [],
  otherAlbums: [],
  topWeight: 1,
  otherWeight: 1,
  freshBoost: 1,
};

const AUTH_ERROR: ScenarioError = {
  kind: 'error',
  code: 'auth-cancelled',
  message: 'Apple Music 授权已取消',
  detail: '授权窗口被关闭，或当前 Apple ID 尚未开通 Apple Music 订阅。重新授权即可继续，数据只在你的浏览器里计算。',
};

const DATASET_SPECS: Record<Exclude<DemoScenarioId, 'edge-auth-error'>, PersonaSpec> = {
  ...PERSONA_SPECS,
  'edge-empty': EMPTY_SPEC,
  'edge-sparse': SPARSE_SPEC,
  'edge-outdated-year': OUTDATED_SPEC,
};

interface Candidate {
  album: AlbumSpec;
  title: string;
  composer?: string;
  score: number;
}

interface AlbumEntry {
  spec: AlbumSpec;
  id: string;
  artistId: string;
  palette: ArtworkPalette;
  artwork: ResolvedArtwork;
  releaseYear: number;
}

function catalogId(kind: string, key: string): string {
  return String(1_000_000_000 + (hashString(`${kind}:${key}`) % 899_999_999));
}

function trackTitle(track: TrackSpec): string {
  return typeof track === 'string' ? track : track[0];
}

function trackComposer(track: TrackSpec, fallback?: string): string | undefined {
  return typeof track === 'string' ? fallback : track[1];
}

function rankCandidates(spec: PersonaSpec): Candidate[] {
  const rand = createRng(hashString(spec.id));
  const freshness = (albumSpec: AlbumSpec) => (albumSpec.date.startsWith(String(CURRENT_YEAR)) ? spec.freshBoost : 1);
  const fromTop = spec.topAlbums.flatMap((albumSpec, albumIndex) =>
    albumSpec.tracks.map((track, trackIndex) => ({
      album: albumSpec,
      title: trackTitle(track),
      composer: trackComposer(track, albumSpec.composer),
      score:
        spec.topWeight *
        freshness(albumSpec) *
        (1 - albumIndex * 0.035) *
        (1 - trackIndex * 0.045) *
        (0.72 + 0.56 * rand()),
    })),
  );
  const fromOthers = spec.otherAlbums.flatMap((albumSpec) =>
    albumSpec.tracks.map((track, trackIndex) => ({
      album: albumSpec,
      title: trackTitle(track),
      composer: trackComposer(track, albumSpec.composer),
      score: spec.otherWeight * freshness(albumSpec) * (1 - trackIndex * 0.06) * (0.45 + 0.9 * rand()),
    })),
  );
  return [...fromTop, ...fromOthers].sort((a, b) => b.score - a.score).slice(0, spec.songLimit);
}

function durationFor(key: string, genres: string[]): number {
  const rand = createRng(hashString(`duration:${key}`));
  const long = genres.includes('Techno') || genres.includes(GENRE.classical) || genres.includes(GENRE.postRock) || genres.includes(GENRE.ambient);
  const [min, max] = long ? [150_000, 520_000] : [138_000, 312_000];
  return Math.round((min + (max - min) * rand()) / 1000) * 1000;
}

const recordLabels: Record<string, string> = {
  万能青年旅店: '万能青年旅店', 坂本龍一: 'commmons', 潮间带: '摩登天空', Nujabes: 'Hydeout Productions',
  草东没有派对: '石皮有限公司', Radiohead: 'XL Recordings', 'Lumen Atlas': 'ECM Records',
  'Floating Points, Pharoah Sanders & London Symphony Orchestra': 'Luaka Bop',
  'Ólafur Arnalds': 'Decca Classics', Khruangbin: 'Dead Oceans', 青葉市子: 'hermine', 窦唯: '魔岩唱片',
  'Cocteau Twins': '4AD', Bonobo: 'Ninja Tune', Kiasmos: 'Erased Tapes', 'Four Tet': 'Text Records',
  'Glenn Gould': 'Sony Classical', 'Max Richter': 'Deutsche Grammophon',
  '久石譲 & London Symphony Orchestra': 'Universal Sigma', 'Víkingur Ólafsson': 'Deutsche Grammophon',
  'Jean-Yves Thibaudet': 'Decca Classics', 'Nils Frahm': 'Erased Tapes', 'Jóhann Jóhannsson': 'Deutsche Grammophon',
  'Hilary Hahn': 'Decca Classics', 'Hanna Lindqvist Quartet': 'ECM Records', 'Yo-Yo Ma': 'Sony Classical',
  'Gidon Kremer': 'ECM Records', 'Krystian Zimerman': 'Deutsche Grammophon', 'Seong-Jin Cho': 'Deutsche Grammophon',
  'Neon Diary': 'Ninja Tune', 'Magdalena Bay': 'Mom+Pop', 'Caroline Polachek': 'Perpetual Novice',
  'Fred again..': 'Atlantic Records', 'Kaya Shore': 'RCA Records', 'Charli xcx': 'Atlantic Records',
  'Jamie xx': 'Young', Clairo: 'Clairo Records', 'Mk.gee': 'R&R Digital', 夜行动物园: '摩登天空',
  'Kali Uchis': 'Geffen Records', 'Aster Vale': 'Domino', SZA: 'Top Dawg Entertainment',
};

const artistsByCountry: Record<string, string[]> = {
  CN: ['万能青年旅店', '窦唯', '郭顶', '潮间带', '盐湖公路', '青苔信号', '午夜植物园', '雾港', '纸飞机合作社',
    '蓝调公寓', '夜行动物园', '橘子汽水', '薄荷电台', '白昼梦工厂', '雨季信号'],
  TW: ['草东没有派对', '落日飞车', '陈绮贞', '告五人'],
  HK: ['王菲'],
  JP: ['坂本龍一', 'Nujabes', '青葉市子', 'Yellow Magic Orchestra', '細野晴臣', '吉村弘', 'Fishmans',
    '久石譲 & London Symphony Orchestra', 'Sora Tanabe', 'Kioi Strings', '宇多田ヒカル', '藤井 風', '星野ユウ', 'Lumi Sato', 'Echo Tamura'],
  DE: ['Max Richter', 'Víkingur Ólafsson', 'Nils Frahm', 'Jóhann Jóhannsson', 'Gidon Kremer',
    'Yuja Wang', 'Lang Lang', 'Hildur Guðnadóttir'],
  GB: ['Radiohead', 'Kiasmos', 'Floating Points, Pharoah Sanders & London Symphony Orchestra', 'Bonobo', 'Four Tet',
    'Cocteau Twins', 'Talk Talk', 'Penguin Cafe Orchestra', 'Hania Rani', 'The Northern Rooms', 'Hilary Hahn',
    'Neon Diary', 'Fred again..', 'Charli xcx', 'Jamie xx', 'Aster Vale', 'PinkPantheress', 'beabadoobee', 'Overmono',
    'Arlo Parks', 'RAYE', 'Jai Paul', 'Jungle', 'FKA twigs', 'Soft Glitch'],
  FR: ['Jean-Yves Thibaudet', 'Alexandre Tharaud'],
  IS: ['Ólafur Arnalds'],
  NO: ['Ines Halvorsen', 'Lumen Atlas'],
  SE: ['Hanna Lindqvist Quartet'],
  IT: ['Ennio Morricone'],
  KR: ['NewJeans', 'Juno Park', 'Peggy Gou'],
  NZ: ['Lorde'],
  AU: ['Tame Impala'],
  CA: ['KAYTRANADA & H.E.R.', 'Men I Trust', 'Daniel Caesar'],
  ES: ['ROSALÍA', 'Nova Reyes'],
};

const countryByArtist = new Map(Object.entries(artistsByCountry)
  .flatMap(([code, artists]) => artists.map(artist => [artist, code] as const)));

function isrcFor({ album, composer }: Candidate, key: string, year: number): string {
  const country = composer === 'Claude Debussy' || composer === 'Maurice Ravel' ? 'FR' : countryByArtist.get(album.artist) ?? 'US';
  const hash = hashString(`isrc:${key}`);
  const registrant = (hash % 46656).toString(36).toUpperCase().padStart(3, 'A');
  const designation = String(hash % 100000).padStart(5, '0');
  return `${country}${registrant}${String(year % 100).padStart(2, '0')}${designation}`;
}

function audioFormat({ artist, name, genres, date }: AlbumSpec) {
  const audioTraits = ['lossless'];
  const classical = genres.includes(GENRE.classical);
  const modern = date >= '2020';
  const edition = hashString(`${artist}/${name}`);
  if (classical || (modern && edition % 3 === 0)) audioTraits.push('hi-res-lossless');
  if ((modern && edition % 2 === 0) || artist === 'Max Richter') audioTraits.push('atmos');
  return { audioTraits, isAppleDigitalMaster: classical || (modern && edition % 4 !== 0) };
}

const movementCounts: Record<string, number> = {
  'Goldberg Variations, BWV 988': 32,
  'Violin Sonata No. 1 in G Minor, BWV 1001': 4,
  'Partita No. 1 in B Minor, BWV 1002': 8,
  'Violin Sonata No. 2 in A Minor, BWV 1003': 4,
  'Cello Suite No. 1 in G Major, BWV 1007': 6,
  'Cello Suite No. 5 in C Minor, BWV 1011': 6,
  'Préludes, Book 1': 12, 'Children’s Corner': 6, 'Images, Book 2': 3,
  'Suite bergamasque, L. 75': 4, 'Estampes, L. 100': 3,
  'Gaspard de la nuit': 3, 'Le tombeau de Couperin': 6, Miroirs: 5,
};

function classicalMovement({ composer, title }: Candidate) {
  if (composer !== 'Johann Sebastian Bach' && composer !== 'Claude Debussy' && composer !== 'Maurice Ravel') return;
  const [workName, movementName = workName] = title.replace(/^Debussy: /, '').split(': ');
  const movementCount = movementCounts[workName] ?? 1;
  const variation = movementName.match(/^Variation (\d+)/);
  const roman = movementName.match(/^([IVX]+)\./)?.[1] ?? '';
  const movementNumber = variation ? Number(variation[1]) + 1 : movementName === 'Aria da capo' ? 32
    : Math.max(1, ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'].indexOf(roman));
  return { workName, movementName, movementNumber, movementCount };
}

function toAppleArtwork(artwork: ResolvedArtwork): AppleMusicArtwork {
  return {
    width: 3000,
    height: 3000,
    url: artwork.url,
    bgColor: artwork.bgColor.slice(1),
    textColor1: artwork.textColor1.slice(1),
    textColor2: artwork.textColor2.slice(1),
    textColor3: artwork.textColor3.slice(1),
    textColor4: artwork.textColor4.slice(1),
  };
}

function resolveArtwork(seed: number, title: string, artist: string, palette: ArtworkPalette): ResolvedArtwork {
  return {
    url: generateArtwork(seed, title, artist, palette),
    hasSourceBg: true,
    bgColor: `#${palette.bgColor}`,
    textColor1: `#${palette.textColor1}`,
    textColor2: `#${palette.textColor2}`,
    textColor3: `#${palette.textColor3}`,
    textColor4: `#${palette.textColor4}`,
  };
}

function albumEntry(spec: AlbumSpec): AlbumEntry {
  const key = `${spec.artist}/${spec.name}`;
  const palette = derivePalette(spec.bg);
  return {
    spec,
    id: catalogId('album', key),
    artistId: catalogId('artist', spec.artist),
    palette,
    artwork: resolveArtwork(hashString(key), spec.name.replace(/ - Single$/, ''), spec.artist, palette),
    releaseYear: Number(spec.date.slice(0, 4)),
  };
}

function albumUrl({ spec }: AlbumEntry) {
  return appleSearchUrl(`${spec.name} ${spec.artist}`);
}

function rotationItem(item: RankedSong | AlbumSpec): RecentRotationItem {
  if ('rank' in item) {
    const { id, name, artistName, albumName, artwork, appleMusicUrl, rank } = item;
    return { id, name, artistName, albumName, artwork, appleMusicUrl, inAnnualRank: rank };
  }
  const entry = albumEntry(item);
  const name = trackTitle(item.tracks[0]);
  const id = catalogId('song', `${item.artist}/${item.name}/${name}`);
  return {
    id, name, artistName: item.artist, albumName: item.name, artwork: entry.artwork,
    appleMusicUrl: appleSearchUrl(`${name} ${item.artist}`), inAnnualRank: null,
  };
}

function demoPulse(dataset: ReplayDataset, spec: PulseSpec): ExtendedAppleData {
  const { songs, artists, year, personaId } = dataset;
  const songAt = (rank: number) => songs[rank - 1];
  const artistAt = (rank: number) => artists[rank - 1];
  const returning = spec.returningSongs.map(songAt);
  const topArtistNames = spec.returningArtists.map(rank => artistAt(rank).name);
  const previousLeader = spec.history[1].topArtistName;
  if (previousLeader && !topArtistNames.includes(previousLeader)) topArtistNames.unshift(previousLeader);
  const key = (title: string, artist: string) => `${title}::${artist}`.normalize('NFKC').toLowerCase();
  const sample = (signal: string, count: number, includeFirst: boolean) => {
    const rand = createRng(hashString(`${personaId}:${signal}`));
    const choices = songs.slice(1).map(song => ({ id: song.id, score: rand() + song.rank / songs.length * 0.5 }));
    const ids = choices.sort((a, b) => a.score - b.score).map(song => song.id);
    if (includeFirst) ids.unshift(songs[0].id);
    return new Set(ids.slice(0, count));
  };
  const loved = sample('rating', spec.loved, spec.lovesFirst);
  const library = sample('library', spec.inLibrary, true);
  const songSignals: ExtendedAppleData['songSignals'] = {};
  for (const { id } of songs) {
    songSignals[id] = { inLibrary: library.has(id) };
    if (loved.has(id)) songSignals[id].rating = 1;
  }
  return {
    monthly: spec.monthly.map(([songRank, artistRank], index) => {
      const { id, name, artistName, albumName, artwork, appleMusicUrl } = songAt(songRank);
      const artist = artistAt(artistRank);
      return {
        month: index + 1,
        topSong: { id, name, artistName, albumName, artwork, appleMusicUrl },
        topArtist: { id: artist.id, name: artist.name },
      };
    }),
    multiYear: [...spec.history, annualSnapshot(dataset)],
    previousYear: {
      year: year - 1,
      topSongIds: returning.map(song => song.id),
      topSongKeys: returning.map(song => key(song.name, song.artistName)),
      topArtistNames,
      topAlbumKeys: [...new Set(returning.map(song => key(song.albumName, song.artistName)))].slice(0, 15),
      topSongName: spec.history[1].topSongName,
      topArtistName: previousLeader,
    },
    ratingsAvailable: true,
    libraryAvailable: true,
    songSignals,
    recentRotation: spec.recent.map(item => rotationItem(typeof item === 'number' ? songAt(item) : item)),
  };
}

function buildScenario(spec: PersonaSpec): ScenarioDataset {
  const entries = new Map<AlbumSpec, AlbumEntry>();
  const entriesById = new Map<string, AlbumEntry>();
  const entryFor = (albumSpec: AlbumSpec) => {
    const existing = entries.get(albumSpec);
    if (existing) return existing;
    const created = albumEntry(albumSpec);
    entries.set(albumSpec, created);
    entriesById.set(created.id, created);
    return created;
  };

  const charted: RankedSong[] = rankCandidates(spec).map((candidate, index) => {
    const entry = entryFor(candidate.album);
    const key = `${candidate.album.artist}/${candidate.album.name}/${candidate.title}`;
    const id = catalogId('song', key);
    return {
      rank: index + 1,
      id,
      name: candidate.title,
      artistName: candidate.album.artist,
      albumName: candidate.album.name,
      albumId: entry.id,
      composerName: candidate.composer,
      releaseDate: candidate.album.date,
      releaseYear: entry.releaseYear,
      genreNames: [...candidate.album.genres],
      durationInMillis: durationFor(key, candidate.album.genres),
      isrc: isrcFor(candidate, key, entry.releaseYear),
      ...audioFormat(candidate.album),
      ...classicalMovement(candidate),
      appleMusicUrl: appleSearchUrl(`${candidate.title} ${candidate.album.artist}`),
      artwork: entry.artwork,
      audioSeed: hashString(`audio:${key}`),
    };
  });
  const listening = spec.listening && charted.length ? withListening(charted, spec.year, spec.listening, spec.id) : undefined;
  const songs = listening?.songs ?? charted;

  const albums: RankedAlbum[] = spec.topAlbums.slice(0, spec.albumCount).map((albumSpec, index) => {
    const entry = entryFor(albumSpec);
    return {
      rank: index + 1,
      id: entry.id,
      name: albumSpec.name,
      artistName: albumSpec.artist,
      releaseDate: albumSpec.date,
      releaseYear: entry.releaseYear,
      genreNames: [...albumSpec.genres],
      trackCount: albumSpec.trackCount,
      recordLabel: recordLabels[albumSpec.artist],
      appleMusicUrl: albumUrl(entry),
      artwork: entry.artwork,
    };
  });

  const artistScores = new Map<string, { score: number; genres: Set<string>; best: AlbumEntry }>();
  for (const song of songs) {
    const entry = song.albumId ? entriesById.get(song.albumId) : undefined;
    if (!entry) continue;
    const current = artistScores.get(song.artistName) ?? { score: 0, genres: new Set<string>(), best: entry };
    current.score += spec.songLimit + 1 - song.rank;
    song.genreNames.forEach((genre) => current.genres.add(genre));
    artistScores.set(song.artistName, current);
  }
  const artists: RankedArtist[] = [...artistScores.entries()]
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, spec.artistCount)
    .map(([name, info], index) => {
      const id = catalogId('artist', name);
      return {
        rank: index + 1,
        id,
        name,
        genreNames: [...info.genres].slice(0, 3),
        appleMusicUrl: appleSearchUrl(name),
        artwork: resolveArtwork(hashString(`artist:${name}`), name, info.best.spec.name.replace(/ - Single$/, ''), info.best.palette),
      };
    });

  const dataset: ReplayDataset = {
    year: spec.year,
    expectedYear: spec.expectedYear,
    period: 'year',
    storefront: STOREFRONT,
    source: 'demo',
    personaId: spec.id,
    personaLabel: spec.label,
    songs,
    albums,
    artists,
    ...(listening && { insights: listening.insights }),
  };

  if (spec.pulse) dataset.extended = demoPulse(dataset, spec.pulse);
  let cachedRaw: MusicSummaryResponse | undefined;
  return {
    kind: 'dataset',
    dataset,
    get rawResponse() {
      cachedRaw ??= buildRawResponse(dataset, entries);
      return cachedRaw;
    },
  };
}

function summaryItem(kind: 'song' | 'album' | 'artist', rank: number, id: string): MusicSummaryPeriodItem {
  const type = `${kind}s` as 'songs' | 'albums' | 'artists';
  return {
    id: `${kind}-period-summary-${rank}`,
    type: `${kind}-period-summaries`,
    attributes: { rank },
    relationships: { [kind]: { data: [{ id, type }] } },
  };
}

function buildRawResponse(dataset: ReplayDataset, entries: Map<AlbumSpec, AlbumEntry>): MusicSummaryResponse {
  const byAlbumId = new Map([...entries.values()].map((entry) => [entry.id, entry]));

  const songResources: AppleMusicSongResource[] = dataset.songs.map((song) => ({
    id: song.id,
    type: 'songs',
    attributes: {
      name: song.name,
      artistName: song.artistName,
      albumName: song.albumName,
      composerName: song.composerName,
      releaseDate: song.releaseDate,
      genreNames: [...song.genreNames, '音乐'],
      durationInMillis: song.durationInMillis,
      isrc: song.isrc,
      workName: song.workName,
      movementName: song.movementName,
      movementNumber: song.movementNumber,
      movementCount: song.movementCount,
      audioTraits: song.audioTraits,
      isAppleDigitalMaster: song.isAppleDigitalMaster,
      contentRating: song.contentRating,
      url: song.appleMusicUrl,
      previews: [],
      artwork: toAppleArtwork(song.artwork),
    },
    relationships: {
      albums: { data: song.albumId ? [{ id: song.albumId, type: 'albums' }] : [] },
      artists: { data: [{ id: catalogId('artist', song.artistName), type: 'artists' }] },
    },
  }));

  const albumIds = new Set([...dataset.albums.map((item) => item.id), ...dataset.songs.flatMap((song) => (song.albumId ? [song.albumId] : []))]);
  const albumResources: AppleMusicAlbumResource[] = [...albumIds].flatMap((id) => {
    const entry = byAlbumId.get(id);
    if (!entry) return [];
    return [
      {
        id,
        type: 'albums' as const,
        attributes: {
          name: entry.spec.name,
          artistName: entry.spec.artist,
          releaseDate: entry.spec.date,
          genreNames: [...entry.spec.genres, '音乐'],
          trackCount: entry.spec.trackCount,
          recordLabel: recordLabels[entry.spec.artist],
          url: albumUrl(entry),
          artwork: toAppleArtwork(entry.artwork),
        },
        relationships: { artists: { data: [{ id: entry.artistId, type: 'artists' }] } },
      },
    ];
  });

  const artistNames = new Set([...dataset.artists.map((artist) => artist.name), ...dataset.songs.map((song) => song.artistName)]);
  const rankedArtists = new Map(dataset.artists.map((artist) => [artist.name, artist]));
  const artistResources: AppleMusicArtistResource[] = [...artistNames].map((name) => {
    const ranked = rankedArtists.get(name);
    const id = catalogId('artist', name);
    const firstSong = dataset.songs.find((song) => song.artistName === name);
    return {
      id,
      type: 'artists',
      attributes: {
        name,
        genreNames: ranked?.genreNames ?? firstSong?.genreNames.slice(0, 2) ?? [],
        url: appleSearchUrl(name),
        artwork: toAppleArtwork(ranked?.artwork ?? firstSong!.artwork),
      },
    };
  });

  return {
    data: [
      {
        id: `music-summary-${dataset.year}`,
        type: 'music-summaries',
        attributes: { period: dataset.period, year: dataset.year },
        views: {
          'top-songs': { data: dataset.songs.map((song) => summaryItem('song', song.rank, song.id)) },
          'top-albums': { data: dataset.albums.map((item) => summaryItem('album', item.rank, item.id)) },
          'top-artists': { data: dataset.artists.map((artist) => summaryItem('artist', artist.rank, artist.id)) },
        },
      },
    ],
    included: [...songResources, ...albumResources, ...artistResources],
  };
}

const scenarioCache = new Map<DemoScenarioId, ScenarioDataset>();

export function loadDemoScenario(id: DemoScenarioId): ScenarioDataset | ScenarioError {
  if (id === 'edge-auth-error') return { ...AUTH_ERROR };
  const cached = scenarioCache.get(id);
  if (cached) return cached;
  const built = buildScenario(DATASET_SPECS[id]);
  scenarioCache.set(id, built);
  return built;
}

const CSV_HEADER = [
  'Country',
  'Track Identifier',
  'Media type',
  'Date Played',
  'Hours',
  'Play Duration Milliseconds',
  'Source Type',
  'Play Count',
  'Skip Count',
  'Ignore For Recommendations',
  'Track Reference',
  'Track Description',
];

const LISTENING_HOURS = [7, 8, 9, 12, 13, 18, 19, 20, 21, 21, 22, 22, 23, 23, 0, 1];
const SOURCE_TYPES = ['IPHONE', 'IPHONE', 'IPHONE', 'MAC', 'MAC', 'IPAD', 'HOMEPOD'];
const TIER_B_ROWS = 180;

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function generateSampleTierBCsv(scenarioId: DemoScenarioId): string {
  const loaded = loadDemoScenario(scenarioId);
  const usable = loaded.kind === 'dataset' && loaded.dataset.songs.length > 0 ? loaded : loadDemoScenario('curator-2026');
  if (usable.kind !== 'dataset') return CSV_HEADER.join(',');
  const { songs, year } = usable.dataset;
  const rand = createRng(hashString(`tier-b:${scenarioId}`));
  const weights = songs.map((song) => 1 / song.rank ** 0.75);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const pickSong = () => {
    let cursor = rand() * totalWeight;
    for (let index = 0; index < songs.length; index += 1) {
      cursor -= weights[index];
      if (cursor <= 0) return songs[index];
    }
    return songs[songs.length - 1];
  };
  const lastDay = year === CURRENT_YEAR ? Date.UTC(year, 11, 15) : Date.UTC(year, 11, 31);
  const firstDay = Date.UTC(year, 0, 1);
  const daySpan = Math.floor((lastDay - firstDay) / 86_400_000) + 1;
  const seen = new Set<string>();
  const rows: Array<{ date: string; cells: string[] }> = [];
  while (rows.length < TIER_B_ROWS) {
    const song = pickSong();
    const day = new Date(firstDay + Math.floor(rand() * daySpan) * 86_400_000);
    const date = day.toISOString().slice(0, 10).replace(/-/g, '');
    const key = `${date}:${song.id}`;
    if (seen.has(key) && seen.size < songs.length * daySpan) continue;
    seen.add(key);
    const hourCount = 1 + Math.floor(rand() * 2.4);
    const firstHour = LISTENING_HOURS[Math.floor(rand() * LISTENING_HOURS.length)];
    const hours = Array.from({ length: hourCount }, (_, offset) => (firstHour + offset) % 24).join(', ');
    const plays = 1 + Math.floor(rand() ** 2 * 5);
    const skips = rand() < 0.14 ? 1 : 0;
    const listened = Math.round(plays * song.durationInMillis * (0.78 + 0.22 * rand()) + skips * (6_000 + rand() * 30_000));
    rows.push({
      date,
      cells: [
        'CHN',
        song.id,
        'AUDIO',
        date,
        hours,
        String(listened),
        SOURCE_TYPES[Math.floor(rand() * SOURCE_TYPES.length)],
        String(plays),
        String(skips),
        '',
        String(hashString(`ref:${song.id}`) % 900_000_000 + 100_000_000),
        `${song.artistName} - ${song.name}`,
      ].map(csvCell),
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return [CSV_HEADER.join(','), ...rows.map((row) => row.cells.join(','))].join('\n');
}
