import type { PortraitArchetypeKey, SlideId } from './types';

export const reportScreens = [
  'color-ribbon', 'top-song', 'top-songs', 'artists-albums', 'release-era', 'new-vs-old',
  'composers', 'genre-map', 'year-pulse', 'identity', 'share-poster',
] as const satisfies readonly SlideId[];
export const baseScreens = ['landing', 'loading', 'empty', 'error', ...reportScreens] as const;
export const overlays = [
  'menu', 'privacy', 'chapters', 'facts', 'analysis-tracks', 'import-guide', 'import-upload', 'poster-preview', 'reload',
  'entry-notice',
] as const;
export const listenerTypes = [
  'album-archival-loyal', 'album-archival-open', 'album-balanced-loyal', 'album-balanced-open',
  'album-fresh-loyal', 'album-fresh-open', 'single-archival-loyal', 'single-archival-open',
  'single-balanced-loyal', 'single-balanced-open', 'single-fresh-loyal', 'single-fresh-open',
  'album-pop', 'single-pop', 'unclassified',
] as const satisfies readonly (PortraitArchetypeKey | 'album-pop' | 'single-pop' | 'unclassified')[];
export const contentVariants = [
  'standard', 'sparse', 'album', 'single', 'composition', 'release', 'fresh', 'balanced', 'archival',
  'programme', 'gatefold', 'modern', 'vinyl', 'monthly', 'highlights', 'classified', 'unclassified',
] as const;

export const featureScreens = {
  'swipe-hint': 'color-ribbon',
  'album-tracks': 'artists-albums',
  'year-preview': 'release-era',
  'comparison-change': 'new-vs-old',
} as const satisfies Record<string, SlideId>;
export type Feature = keyof typeof featureScreens;

export const actions = [
  'menu-open', 'connect', 'reconnect', 'history-open', 'sign-out-arm', 'sign-out', 'privacy-open', 'language-open',
  'language-select', 'sheet-close', 'sheet-backdrop', 'copy-link', 'retry', 'try-demo', 'home',
  'import-guide', 'import-upload', 'import-pick', 'import-clear', 'import-lookup', 'apple-privacy-link', 'reload-cancel', 'reload-confirm',
  'facts-open', 'facts-more', 'analysis-tracks', 'analysis-more', 'chapters-open', 'chapter-select', 'rewatch', 'preview-toggle',
  'player-expand', 'player-back', 'player-play', 'player-forward', 'player-pause',
  'song-link', 'artist-link', 'album-link', 'palette-open', 'swatch-select', 'mix-replay',
  'longest-select', 'shortest-select', 'song-select', 'crate-open', 'crate-close', 'crate-track', 'artists-toggle', 'albums-toggle',
  'artist-select', 'album-select', 'age-facts', 'era-flip', 'compare-left', 'compare-right',
  'credit-tracks', 'credit-performers', 'credit-select', 'genre-select', 'genre-key', 'month-select',
  'pulse-library', 'pulse-previous', 'pulse-recent', 'pulse-labels', 'pulse-origins', 'pulse-audio',
  'pulse-history', 'identity-flip', 'poster-enlarge', 'poster-close', 'poster-connect', 'poster-save',
  'poster-share', 'entry-fullscreen', 'entry-continue',
] as const;
export const surfaces = [
  'background', 'tab-bar', 'thread', 'player-seek', 'ribbon-dial', 'ribbon-cover', 'ribbon-rail',
  'song-dial', 'crate', 'era-stage', 'era-rail', 'compare-slider', 'compare-grip', 'compare-axis', 'month-rail',
] as const;
export const tabs = {
  'release-era': ['a', 'b'],
  composers: ['performers', 'credit'],
  'share-poster': ['a-front', 'b-front'],
} as const;
export const batchLimit = 8;
export const grid = { width: 16, height: 24, samples: 20, resolution: 50 } as const;

export type Control = typeof actions[number];
export type Surface = typeof surfaces[number];
export type TabBar = keyof typeof tabs;
export type TabValue = typeof tabs[TabBar][number];
export type Overlay = typeof overlays[number];
export type BaseScreen = typeof baseScreens[number];
export type Screen = BaseScreen | Overlay;
export type Variant = typeof contentVariants[number];
