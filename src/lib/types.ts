export type SlideId =
  | 'color-ribbon'
  | 'top-song'
  | 'top-songs'
  | 'artists-albums'
  | 'release-era'
  | 'new-vs-old'
  | 'composers'
  | 'genre-map'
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
  previews?: AppleMusicPreview[];
  artwork?: AppleMusicArtwork;
}

export interface AppleMusicAlbumAttributes {
  name: string;
  artistName: string;
  releaseDate?: string;
  genreNames: string[];
  trackCount?: number;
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
  bgColor: string;
  textColor1: string;
  textColor2: string;
  textColor3: string;
  textColor4: string;
}

export interface RankedSong {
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
  isrc?: string;
  previewUrl?: string;
  appleMusicUrl: string;
  artwork: ResolvedArtwork;
  audioSeed: number;
}

export interface RankedAlbum {
  rank: number;
  id: string;
  name: string;
  artistName: string;
  releaseDate: string;
  releaseYear: number;
  genreNames: string[];
  trackCount?: number;
  appleMusicUrl: string;
  artwork: ResolvedArtwork;
}

export interface RankedArtist {
  rank: number;
  id: string;
  name: string;
  genreNames: string[];
  appleMusicUrl: string;
  artwork: ResolvedArtwork;
}

export interface ReplayDataset {
  year: number;
  expectedYear: number;
  period: 'year' | 'month';
  storefront: string;
  source: 'apple-music' | 'demo';
  personaId?: string;
  personaLabel?: string;
  songs: RankedSong[];
  albums: RankedAlbum[];
  artists: RankedArtist[];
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

export interface ColorRibbonStop {
  rank: number;
  songId: string;
  songName: string;
  artistName: string;
  hex: string;
  hue: number;
  lightness: number;
}

export interface ReleaseYearBucket {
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

export interface TierBEnrichment {
  totalMinutes: number;
  totalPlays: number;
  skipRate: number;
  longestStreakDays: number;
  busiestDay: {
    date: string;
    minutes: number;
    plays: number;
    topTrack?: string;
  };
  monthlyTop: Array<{
    month: string;
    minutes: number;
    topTrack: string;
    topArtist: string;
  }>;
  hourlyDistribution: number[];
  rowCount: number;
  sourceFileName: string;
}

export interface ReplayReport {
  year: number;
  expectedYear: number;
  isOutdatedYear: boolean;
  source: 'apple-music' | 'demo';
  personaLabel?: string;
  summaryCounts: {
    songs: number;
    albums: number;
    artists: number;
  };
  masterPalette: SlidePalette;
  colorRibbon: ColorRibbonStop[];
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
    stance: 'fresh' | 'balanced' | 'archival';
    stanceLabel: '追新' | '新旧并置' | '守旧';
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
  slides: SlideId[];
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
  | 'curator-2026'
  | 'classical-archivist'
  | 'singles-chaser'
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

export type PosterVariant = 'ribbon' | 'index';

export interface PreviewPlayerSnapshot {
  activeSongId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  mode: 'audio' | 'synth' | 'idle';
}
