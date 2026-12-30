export type SlideId =
  | 'color-ribbon'
  | 'top-song'
  | 'top-songs'
  | 'artists-albums'
  | 'release-era'
  | 'new-vs-old'
  | 'composers'
  | 'genre-map'
  | 'genre-seasons'
  | 'year-pulse'
  | 'listening-clock'
  | 'identity'
  | 'share-poster';

export interface AppleMusicArtwork {
  width: number;
  height: number;
  url: string;
  bgColor?: string;
  textColor1?: string;
  textColor2?: string;
  textColor3?: string;
  textColor4?: string;
}

export interface AppleMusicPreview {
  url: string;
}

export interface AppleMusicSongAttributes {
  name: string;
  artistName: string;
  albumName: string;
  composerName?: string;
  releaseDate?: string;
  genreNames: string[];
  durationInMillis: number;
  isrc?: string;
  url: string;
  workName?: string;
  movementName?: string;
  movementNumber?: number;
  movementCount?: number;
  audioTraits?: string[];
  audioVariants?: string[];
  isAppleDigitalMaster?: boolean;
  contentRating?: string;
  previews?: AppleMusicPreview[];
  artwork?: AppleMusicArtwork;
}

export interface AppleMusicAlbumAttributes {
  name: string;
  artistName: string;
  releaseDate?: string;
  genreNames: string[];
  trackCount?: number;
  recordLabel?: string;
  editorialNotes?: { short?: string; standard?: string };
  url: string;
  artwork?: AppleMusicArtwork;
}

export interface AppleMusicArtistAttributes {
  name: string;
  genreNames: string[];
  url: string;
  artwork?: AppleMusicArtwork;
}

export interface AppleMusicResource<TType extends string, TAttr> {
  id: string;
  type: TType;
  attributes?: TAttr;
  relationships?: Record<
    string,
    {
      data?: Array<{ id: string; type: string }>;
    }
  >;
}

export type AppleMusicSongResource = AppleMusicResource<'songs', AppleMusicSongAttributes>;
export type AppleMusicAlbumResource = AppleMusicResource<'albums', AppleMusicAlbumAttributes>;
export type AppleMusicArtistResource = AppleMusicResource<'artists', AppleMusicArtistAttributes>;

export interface MusicSummaryPeriodItem {
  id: string;
  type: string;
  attributes?: {
    rank?: number;
  };
  relationships?: {
    song?: { data?: Array<{ id: string; type: 'songs' }> };
    album?: { data?: Array<{ id: string; type: 'albums' }> };
    artist?: { data?: Array<{ id: string; type: 'artists' }> };
  };
}

export interface MusicSummaryView {
  data: MusicSummaryPeriodItem[];
  next?: string;
}

export interface MusicSummaryResponse {
  data: Array<{
    id: string;
    type: 'music-summaries';
    attributes: {
      period: 'year' | 'month';
      year: number;
      month?: number;
    };
    views?: {
      'top-songs'?: MusicSummaryView;
      'top-albums'?: MusicSummaryView;
      'top-artists'?: MusicSummaryView;
    };
  }>;
  included?: Array<
    AppleMusicSongResource | AppleMusicAlbumResource | AppleMusicArtistResource
  >;
}

export interface ResolvedArtwork {
  url: string;
  urlTemplate?: string;
  isPlaceholder?: boolean;
  hasSourceBg?: boolean;
  bgColor: string;
  textColor1: string;
  textColor2: string;
  textColor3: string;
  textColor4: string;
}

export interface SongHistory {
  plays: number;
  ms: number;
  months?: number[];
  monthWeights?: number[];
}

export interface CatalogRef {
  type: 'songs' | 'artists' | 'albums';
  id: string;
  storefront: string;
}

export type CatalogNames = Partial<Pick<AppleMusicSongAttributes,
  'name' | 'artistName' | 'albumName' | 'composerName' | 'genreNames'>>;

export interface RankedSong {
  source?: ReplayDataset['source'];
  appleRank?: number;
  catalogRef?: CatalogRef;
  original?: RankedSong;
  localizedGenre?: string;
  earlierCredits?: Pick<RankedSong, 'composerName' | 'genreNames'>;
  catalogMatch?: { id: string; by: 'equivalent' | 'title' };
  importedArtistName?: string;
  history?: SongHistory;
  rank: number;
  id: string;
  name: string;
  artistName: string;
  albumName: string;
  albumId?: string;
  composerName?: string;
  releaseDate: string;
  releaseYear: number;
  genreNames: string[];
  durationInMillis: number;
  estimatedDuration?: boolean;
  isrc?: string;
  workName?: string;
  movementName?: string;
  movementNumber?: number;
  movementCount?: number;
  audioTraits?: string[];
  isAppleDigitalMaster?: boolean;
  contentRating?: string;
  previewUrl?: string;
  appleMusicUrl: string;
  artwork: ResolvedArtwork;
  audioSeed: number;
}

export interface RankedAlbum {
  catalogRef?: CatalogRef;
  original?: RankedAlbum;
  rank: number;
  id: string;
  name: string;
  artistName: string;
  releaseDate: string;
  releaseYear: number;
  genreNames: string[];
  trackCount?: number;
  recordLabel?: string;
  editorialNotes?: string;
  appleMusicUrl: string;
  artwork: ResolvedArtwork;
}

export interface RankedArtist {
  catalogRef?: CatalogRef;
  original?: RankedArtist;
  rank: number;
  id: string;
  name: string;
  genreNames: string[];
  appleMusicUrl: string;
  artwork: ResolvedArtwork;
}

export interface MonthlyArtist {
  catalogRef?: CatalogRef;
  original?: MonthlyArtist;
  songId?: string;
  name: string;
  id?: string;
  artwork?: ResolvedArtwork;
  appleMusicUrl?: string;
}

export interface MonthlyAlbum extends MonthlyArtist {
  original?: MonthlyAlbum;
  artistName: string;
}

export interface MonthlyHighlight {
  month: number;
  topSong?: {
    catalogRef?: CatalogRef;
    durationInMillis?: number;
    estimatedDuration?: boolean;
    id: string;
    name: string;
    artistName: string;
    albumName: string;
    artwork: ResolvedArtwork;
    appleMusicUrl: string;
  };
  topArtist?: MonthlyArtist;
  topAlbum?: MonthlyAlbum;
}

export interface PreviousYearSummary {
  year: number;
  topSongIds: string[];
  topSongKeys: string[];
  topArtistNames: string[];
  topAlbumKeys: string[];
  topSongName?: string;
  topArtistName?: string;
}

export interface RecentRotationItem {
  id: string;
  name: string;
  artistName: string;
  albumName: string;
  artwork: ResolvedArtwork;
  appleMusicUrl: string;
  inAnnualRank: number | null;
}

export interface SongSignalFlags {
  rating?: 1 | -1;
  inLibrary?: boolean;
}

export interface MultiYearSnapshot {
  year: number;
  topSongName?: string;
  topArtistName?: string;
  songCount: number;
  averageYear: number | null;
}

export interface RecentlyAddedItem {
  id: string;
  name: string;
  artistName: string;
  dateAdded?: string;
  artwork: ResolvedArtwork;
  inAnnualRank: number | null;
}

export interface ExtendedAppleData {
  monthly: MonthlyHighlight[];
  previousYear?: PreviousYearSummary;
  multiYear?: MultiYearSnapshot[];
  recentlyAdded?: RecentlyAddedItem[];
  songSignals: Record<string, SongSignalFlags>;
  ratingsAvailable: boolean;
  libraryAvailable: boolean;
  recentRotation: RecentRotationItem[];
}

export interface ClockSong {
  id?: string;
  name: string;
  artistName: string;
  albumName: string;
  hourlyMs: number[];
}

export interface ListeningInsights {
  totalMinutes: number;
  monthlyMs: number[];
  hourlyMs: number[] | null;
  clockSongs?: ClockSong[];
}

export interface GenreSeason {
  key: string;
  name: string;
  share: number[];
  cover: ResolvedArtwork | null;
}

export interface GenreSeasons {
  genres: GenreSeason[];
  other: number[];
  covered: number;
}

export interface GenreShift {
  month: number;
  from: GenreSeason;
  to: GenreSeason;
}

export interface ReplayDataset {
  year: number;
  expectedYear: number;
  period: 'year' | 'month';
  storefront: string;
  source: 'apple-music' | 'demo' | 'local';
  personaId?: string;
  personaLabel?: string;
  songs: RankedSong[];
  earlierSongs?: RankedSong[];
  unavailableSongs?: Array<{ rank: number; id?: string }>;
  albums: RankedAlbum[];
  artists: RankedArtist[];
  extended?: ExtendedAppleData;
  insights?: ListeningInsights;
}

export interface SlidePalette {
  bg: string;
  bgElevated: string;
  bgSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  border: string;
  isDark: boolean;
  contrastPrimary: number;
  contrastSecondary: number;
  sourceBg: string;
}

export type SlideTintHandler = (palette: SlidePalette | null, song?: RankedSong) => void;

export interface ColorRibbonStop {
  rank: number;
  songId: string;
  ranks: number[];
  start: number;
  end: number;
  hex: string;
  hasSourceBg: boolean;
  artworkUrl: string;
}

export interface ReleaseYearBucket {
  songs: RankedSong[];
  year: number;
  count: number;
  share: number;
  topSong: RankedSong;
}

export interface ComposerEntry {
  rank: number;
  name: string;
  songCount: number;
  albumCount: number;
  topSongs: RankedSong[];
  artists: Array<{ name: string; songCount: number; topSong: RankedSong }>;
  artwork: ResolvedArtwork;
  score: number;
}

export interface TreemapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GenreCell {
  name: string;
  count: number;
  share: number;
  songs: RankedSong[];
  dominantColor: string;
  textColor: string;
  rect: TreemapRect;
}

export interface IdentityAxis {
  id: 'format' | 'recency' | 'focus';
  leftLabel: string;
  rightLabel: string;
  chosenLabel: string;
  score: number;
  threshold: number;
  metricText: string;
  formulaText: string;
}

export interface HistoryCoverage {
  firstPlayDate: string;
  lastPlayDate: string;
  activeDays: number;
  longestStreakDays: number;
}

export interface TierBEnrichment extends HistoryCoverage {
  recordKind: 'plays' | 'activity' | 'tracks' | 'recent';
  activityCoverage?: HistoryCoverage;
  recentExtension?: { dailyEnd: string; plays: number };
  chart?: {
    total: number;
    covers: number;
    details: number;
    shared?: number;
    officialTotal?: number;
    searched: number;
    equivalents: number;
    canSearch: boolean;
    canRetry: boolean;
  };
  totalMinutes: number | null;
  totalPlays: number;
  timedPlays: number;
  skipRate: number | null;
  skipCount?: number;
  playsWithSkipData: number;
  busiestDay: {
    date: string;
    minutes: number | null;
    plays: number;
    topTrack?: string;
  };
  monthlyTop: Array<{
    month: string;
    minutes: number | null;
    topTrack: string;
    topArtist: string;
  }>;
  rowCount: number;
  sourceFileName: string;
}

export type PortraitRank = number;
export type PortraitPair = [PortraitRank, PortraitRank];
export type PortraitFormatPole = 'album' | 'single';
export type PortraitStance = 'fresh' | 'balanced' | 'archival';
export type PortraitFocusPole = 'loyal' | 'open';
export type PortraitArchetypeKey = `${PortraitFormatPole}-${PortraitStance}-${PortraitFocusPole}`;

export interface PortraitAxisValue {
  hits: number;
  base: number;
  ratio: number;
  reason: 'missing' | 'partial' | 'small' | null;
}

export interface PortraitCue {
  line: string;
  proof: string | null;
  ranks: PortraitRank[];
  reveal: string | null;
}

export interface FactsSheetRow {
  label: string;
  value: string;
  detail?: string;
}

export interface FactsSheetSection {
  local?: boolean;
  title: string;
  rows: FactsSheetRow[];
  footnote?: string;
}

export interface PortraitEffectiveYear {
  year: number;
  source: 'composition' | 'recording-title' | 'release';
  workLabel?: string;
}

export interface PortraitComposerAlbum {
  albumName: string;
  artistName: string;
  artworkUrl: string;
  bgColor: string;
}

export interface PortraitCraft {
  labels: Array<{ name: string; count: number; artworks: string[] }>;
  origins: Array<{ code: string; name: string; count: number; share: number }>;
  audioQuality: {
    losslessCount: number;
    hiResCount: number;
    atmosCount: number;
    digitalMasterCount: number;
    explicitCount: number;
    trackedCount: number;
  };
  classicalWorks: Array<{
    workName: string;
    composerName?: string;
    ranks: PortraitRank[];
    totalMovements?: number;
  }>;
  multiYear: MultiYearSnapshot[];
  recentlyAdded: RecentlyAddedItem[];
}

export interface PortraitPulse {
  available: boolean;
  monthly: MonthlyHighlight[];
  previousYear: {
    year: number;
    returningSongRanks: PortraitRank[];
    returningArtists: string[];
    highestNewArtist: string | null;
    highestNewSongRank: PortraitRank | null;
  } | null;
  signals: {
    ratingsAvailable: boolean;
    libraryAvailable: boolean;
    lovedRanks: PortraitRank[];
    dislikedRanks: PortraitRank[];
    inLibraryRanks: PortraitRank[];
    highestUnlovedRank: PortraitRank | null;
    highestOutsideLibraryRank: PortraitRank | null;
  };
  recentRotation: RecentRotationItem[];
}

export type ListeningGenre = 'classical' | 'jazz' | 'rock' | 'metal' | 'hipHop' | 'electronic' | 'dance'
  | 'pop' | 'rnb' | 'folk' | 'country' | 'soundtrack' | 'ambient'
  | 'blues' | 'reggae' | 'latin' | 'alternative' | 'soul';

export type Subgenre = 'K-Pop' | 'J-Pop' | 'Mandopop' | 'Cantopop' | 'Indie Pop' | 'Synth Pop'
  | 'Post-Rock' | 'Indie Rock' | 'Britpop' | 'Punk' | 'Grunge' | 'Shoegaze' | 'Heavy Metal'
  | 'Trap' | 'Techno' | 'House' | 'Trance' | 'Disco' | 'Bebop' | 'Bossa Nova' | 'Reggaeton';

export type ListeningTrait = 'superfan' | 'albumFan' | 'liveFan' | 'remixFan' | 'nostalgic';

export type ListeningPreference = ListeningGenre | 'fresh' | 'older' | 'mixed' | 'albums' | 'favorites' | 'artists';

export interface Portrait {
  tracks: RankedSong[];
  isClassical: boolean;
  repertoire: 'classical' | 'recent-pop' | null;
  sides: {
    a: PortraitRank;
    b: PortraitRank | null;
    match: 'same' | 'nearest' | 'rank' | 'solo';
    sideYearGap: number | null;
  };
  light: {
    focusRank: number | null;
    validRanks: PortraitRank[];
    cut: PortraitPair | null;
    signedDelta: number | null;
    uniqueDarkest: PortraitRank | null;
    uniqueLightest: PortraitRank | null;
    darkCount: number;
    lightCount: number;
    warmCount: number;
    coolCount: number;
    mutedCount: number;
    paletteMood: 'dark' | 'light' | 'muted' | 'warm' | 'cool' | 'balanced';
  };
  lead: {
    shortest: boolean;
    tripleFirst: boolean;
    nextArtistRank: PortraitRank | null;
  };
  mix: {
    ranks: PortraitRank[];
    missingRanks?: PortraitRank[];
    endMs: number[] | null;
    totalSeconds: number | null;
    shortest: PortraitRank | null;
    longest: PortraitRank | null;
    shortestFitsInLongest: number;
    hourCrossIndex: number | null;
    hourCrossRank: PortraitRank | null;
  };
  overlap: {
    eligible: PortraitRank[];
    hits: PortraitRank[];
    misses: PortraitRank[];
    byAlbum: Array<{ albumRank: PortraitRank; songRanks: PortraitRank[] }>;
  };
  age: {
    dated: PortraitRank[];
    meanYear: number | null;
    birthYear: number | null;
    listeningAge: number | null;
    recordingAge: number | null;
    peers: PortraitRank[];
    bMinusBirth: number | null;
    basis: 'composition' | 'release';
    compositionMatchedCount: number;
    effectiveYears: Record<number, PortraitEffectiveYear>;
  };
  split: {
    current: PortraitRank[];
    earlier: PortraitRank[];
    boundary: PortraitPair | null;
    stance: PortraitStance | null;
    newestRank: PortraitRank | null;
    oldestRank: PortraitRank | null;
    yearSpan: number | null;
  };
  credits: Array<{
    key?: string;
    name: string;
    ranks: PortraitRank[];
    artists: Array<{ name: string; ranks: PortraitRank[] }>;
    albums: PortraitComposerAlbum[];
  }>;
  territories: {
    groups: Array<{ name: string; ranks: PortraitRank[] }>;
    unknown: PortraitRank[];
    aGenre: string | null;
    bGenre: string | null;
  };
  pulse: PortraitPulse;
  craft: PortraitCraft;
  verdict: {
    format: PortraitAxisValue;
    recency: PortraitAxisValue;
    focus: PortraitAxisValue;
    focusNames: string[];
    archetypeKey: PortraitArchetypeKey | null;
    preference: ListeningPreference | null;
    subgenre: Subgenre | null;
    trait: ListeningTrait | null;
    title: string;
    aside: string;
    summary?: string;
    evidence: string;
    fact: string;
    example?: FactsSheetRow;
    recordRanks?: PortraitRank[];
  };
  cues: Partial<Record<SlideId, PortraitCue>>;
  facts: FactsSheetSection[];
}

export type SongAnalysis = Pick<Portrait, 'tracks' | 'age' | 'sides' | 'split' | 'credits' | 'territories'>;

export type SongLibrary = Pick<SongAnalysis, 'tracks' | 'credits' | 'territories'>;

export interface ReplayReport {
  analysis: SongAnalysis;
  library: SongLibrary;
  year: number;
  expectedYear: number;
  isOutdatedYear: boolean;
  source: 'apple-music' | 'demo' | 'local';
  personaLabel?: string;
  summaryCounts: {
    songs: number;
    albums: number;
    artists: number;
  };
  masterPalette: SlidePalette;
  colorRibbon: ColorRibbonStop[];
  ribbonFocusIndex: number;
  ribbonVerdict: {
    headline: string;
    detail: string;
    dominantTone: string;
    temperatureLabel: string;
    averageLightness: number;
  };
  topSong: RankedSong & {
    palette: SlidePalette;
    judgment: string;
  };
  topSongs: Array<RankedSong & { palette: SlidePalette }>;
  topSongsVerdict: string;
  artistsAndAlbums: {
    artists: RankedArtist[];
    albums: RankedAlbum[];
    top10InTop5Albums: number;
    top50InTop10Albums: number;
    overlapRatio: number;
    isAlbumListener: boolean;
    headline: string;
    judgment: string;
    palette: SlidePalette;
  };
  releaseEra: {
    averageYear: number;
    medianYear: number;
    oldestSong: RankedSong;
    newestSong: RankedSong;
    peakYear: { year: number; count: number };
    peakDecade: { decade: string; count: number; share: number };
    buckets: ReleaseYearBucket[];
    headline: string;
    judgment: string;
    palette: SlidePalette;
  };
  newVsOld: {
    currentYearCount: number;
    currentYearShare: number;
    recentFiveYearsCount: number;
    recentFiveYearsShare: number;
    catalogCount: number;
    catalogShare: number;
    stance: PortraitStance;
    stanceLabel: string;
    headline: string;
    judgment: string;
    representativeNew?: RankedSong;
    representativeOld?: RankedSong;
    palette: SlidePalette;
  };
  composers: {
    enabled: boolean;
    coverageRatio: number;
    coveredCount: number;
    totalCount: number;
    items: ComposerEntry[];
    headline: string;
    judgment: string;
    palette: SlidePalette;
  };
  genreMap: {
    genres: GenreCell[];
    headline: string;
    judgment: string;
    palette: SlidePalette;
  };
  identity: {
    label: string;
    subtitle: string;
    axes: IdentityAxis[];
    ruleSummary: string;
    palette: SlidePalette;
  };
  sharePalette: SlidePalette;
  insights?: ListeningInsights;
  genreSeasons: { bands: GenreSeasons; palette: SlidePalette } | null;
  listeningClock: { peakHour: number; palette: SlidePalette } | null;
  slides: SlideId[];
  portrait: Portrait;
  tierB?: TierBEnrichment;
}

export type ReportState =
  | {
      kind: 'ready';
      report: ReplayReport;
      warning?: {
        kind: 'outdated-year';
        reportedYear: number;
        expectedYear: number;
        message: string;
      };
    }
  | {
      kind: 'sparse';
      report: ReplayReport;
      songCount: number;
      message: string;
    }
  | {
      kind: 'empty';
      year: number;
      message: string;
      detail: string;
    }
  | {
      kind: 'error';
      code: 'auth-cancelled' | 'auth-unavailable' | 'network' | 'no-developer-token';
      message: string;
      detail: string;
    };

export type DemoScenarioId =
  | import('./demo/genre-samples').GenreSampleId
  | 'curator-2026'
  | 'classical-archivist'
  | 'singles-chaser'
  | 'catalog-favorites'
  | 'edge-empty'
  | 'edge-sparse'
  | 'edge-outdated-year'
  | 'edge-auth-error';

export interface DemoScenarioMeta {
  id: DemoScenarioId;
  category: 'persona' | 'edge';
  title: string;
  subtitle: string;
  accentHex: string;
}

export type PosterVariant = 'a-front' | 'b-front';

export interface PreviewPlayerSnapshot {
  activeSongId: string | null;
  isPlaying: boolean;
  muted: boolean;
  currentTime: number;
  duration: number;
  mode: 'audio' | 'synth' | 'idle';
  amplitude: number;
}
