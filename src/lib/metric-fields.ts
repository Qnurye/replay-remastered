export const channels = ['v2ex', 'jike', 'x', 'hn', 'github', 'sspai', 'wechat', 'xhs', 'weibo', 'reddit', 'producthunt', 'telegram',
  'google', 'bing', 'baidu', 'duckduckgo', 'zhihu', 'douban', 'bilibili', 'douyin', 'juejin', 'coolapk',
  'bluesky', 'threads', 'instagram', 'facebook', 'linkedin', 'youtube', 'discord', 'whatsapp', 'chatgpt', 'perplexity',
  'bonjour', 'appinn',
] as const;
export const referrals = ['direct', 'poster', ...channels, 'other'] as const;
export const campaigns = ['launch', 'launch26', 'replay-2026', 'followup', 'demo', 'poster', 'share'] as const;
export const mediums = ['social', 'community', 'referral', 'email', 'qr', 'share', 'organic', 'paid'] as const;
export const contents = ['home', 'post', 'reply', 'bio', 'crate', 'classical', 'singles', 'poster', 'link', 'a', 'b', 'smoke'] as const;
export const attributionMethods = ['poster', 'utm', 'link', 'referrer', 'in-app', 'direct', 'other'] as const;
export const connectionStages = ['opening', 'auth', 'fetch', 'render'] as const;
export const connectionSteps = ['start', 'phase', 'hidden', 'blur', 'visible', 'focus', 'pagehide', 'pending'] as const;
export const posterIntents = ['save', 'share'] as const;
export const posterOutcomes = ['web-share', 'download', 'preview', 'cancelled', 'failed'] as const;
export const entryActions = ['landing_view', 'demo_start', 'connect_click', 'import_start', 'import_error'] as const;
export const reportActions = ['report_ready', 'report_end', 'poster_flip', 'poster_share', 'poster_save'] as const;
export const apiFailures = ['401', '403', '429', '5xx'] as const;
export const apiGroups = ['annual', 'pagination', 'catalog', 'monthly', 'history', 'ratings', 'library', 'rotation'] as const;
export const authMethods = ['restored', 'interactive', 'reauth'] as const;
export const authPageStates = ['unchanged', 'blurred', 'hidden'] as const;
export const authStatuses = ['unavailable', 'undetermined', 'denied', 'restricted', 'authorized'] as const;
export const authStatusSources = ['event', 'snapshot'] as const;
export const authCredentials = ['same', 'different'] as const;
export const authPrompts = ['activation', 'stalled', 'focus', 'reload'] as const;
export const authRecoveries = ['confirmed', 'late'] as const;
export type AuthSignals = {
  auth_activation?: boolean;
  auth_page?: typeof authPageStates[number];
  auth_status?: typeof authStatuses[number];
  auth_status_source?: typeof authStatusSources[number];
  auth_credential?: typeof authCredentials[number];
  auth_prompt?: typeof authPrompts[number];
  auth_recovery?: typeof authRecoveries[number];
};
export const authStages = ['developer-token', 'sdk-load', 'sdk-configure', 'authorize', 'session', 'apple-api'] as const;
export const authReasons = [
  'disabled', 'http-401', 'http-403', 'http-429', 'http-4xx', 'http-5xx', 'invalid-response',
  'script-error', 'no-instance', 'invalid-token', 'popup-blocked', 'popup-closed', 'cancelled',
  'invalid-developer-token', 'account-info', 'access-denied', 'rate-limited', 'service-unavailable',
  'denied', 'unavailable', 'not-allowed', 'aborted', 'timeout', 'network', 'unsupported', 'security',
  'unauthorized', 'authorization-error', 'missing-user-token', 'session-changed', 'unknown',
] as const;
export type AuthFailure = { auth_stage: typeof authStages[number]; auth_reason: typeof authReasons[number] };
export const connectionFailures = [
  'auth-cancelled', 'auth-unavailable', 'popup-blocked', 'no-developer-token', 'network', 'empty', 'outdated-year', 'load-error',
] as const;
export const reportDurations = ['under-2s', '2-5s', '5-10s', '10-30s', '30s-plus'] as const;
export const exportStages = ['render', 'download', 'share'] as const;
export const importFailures = ['zip-extract', 'missing-csv', 'nested-zip', 'invalid-format', 'no-plays-in-year', 'module-load'] as const;
export const issueTypes = ['musickit-init', 'module-load', 'poster-render', 'poster-download', 'poster-share', 'uncaught', 'unhandled-rejection'] as const;
export const components = ['app', 'landing', 'report', 'chapter', 'poster', 'musickit', 'apple-api', 'import', 'demo', 'error-page'] as const;
export const errorKinds = [
  'Error', 'TypeError', 'SyntaxError', 'RangeError', 'ReferenceError', 'SecurityError', 'NotAllowedError', 'NetworkError',
  'InvalidStateError', 'AbortError', 'QuotaExceededError', 'NotSupportedError', 'NotFoundError', 'TimeoutError', 'EncodingError',
  'DataCloneError', 'HierarchyRequestError', 'IndexSizeError', 'OperationError', 'MKError', 'Unknown',
] as const;
export const errorOrigins = [
  'resize-observer', 'masked-script', 'site-chunk', 'site-page', 'musickit', 'injected-script', 'external-script',
  'thrown-value', 'thrown-object', 'thrown-empty', 'no-location',
] as const;
export const appChunks = [
  'index', 'musickit', 'apple-music', 'preview-player', 'analytics', 'StoryShell', 'LandingView', 'EdgeStateView',
  'tier-b', 'tier-b.worker', 'TierBModal', 'NativeSheet', 'FactsSheet', 'datasets', 'Slide10SharePoster',
  'Slide02TopSong', 'Slide03TopSongs', 'Slide04ArtistsAlbums', 'Slide05ReleaseEra', 'Slide06NewVsOld',
  'Slide07Composers', 'Slide08GenreMap', 'Slide09Identity', 'SlideYearPulse', 'SlideGenreSeasons', 'SlideListeningClock',
  'InsightSlide', 'MonthTicks', 'GenreMark', 'CoverPlayButton', 'GlassList', 'GlassPanel', 'LiquidLensSegmented', 'PrivacyNotice', 'RollingNumber',
  'align-serif-title', 'apple-music-link', 'artwork-generator', 'calculator', 'canvas-fonts', 'catalog-language', 'catalog-name', 'chart-clock', 'charts', 'clock',
  'color', 'count-label', 'counter-schema', 'coverage',
  'cover-ribbon', 'disc', 'display-text', 'dock-projection', 'facts-summary', 'genre-lettering', 'glass-list', 'history-catalog', 'history-merge',
  'history-summary', 'liquid-lens.worker', 'listening-age', 'listening-preference', 'monthly-leaders', 'print', 'reading-measure', 'records', 'render-page',
  'ribbon.worker', 'SantaHat', 'scene', 'encode', 'catalog-names', 'sonic-blast', 'surface-material', 'transport-glyphs', 'web-vitals', 'zh', 'zh-TW', 'en', 'ja', 'ko', 'fr', 'es',
] as const;
