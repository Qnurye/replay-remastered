import type { Locale } from './i18n';
import type { DemoVariant } from './season';
import type { ReplayDataset } from './types';

export const referrals = ['direct', 'poster', 'v2ex', 'jike', 'x', 'hn', 'github', 'sspai', 'wechat', 'xhs', 'other'] as const;
export type Referral = typeof referrals[number];
export type ReportSource = Exclude<ReplayDataset['source'], 'demo'>;
export const apiFailures = ['401', '403', '429', '5xx'] as const;
export type ApiFailure = typeof apiFailures[number];
export const reportActions = ['report_ready', 'report_end', 'poster_flip', 'poster_share', 'poster_save'] as const;
export const entryActions = ['landing_view', 'demo_start', 'connect_click', 'import_start', 'import_error'] as const;
export const connectionFailures = [
  'auth-cancelled', 'auth-unavailable', 'no-developer-token', 'network', 'empty', 'outdated-year', 'load-error',
] as const;
export const reportDurations = ['under-2s', '2-5s', '5-10s', '10-30s', '30s-plus'] as const;
export const exportStages = ['render', 'download', 'share'] as const;
export type ExportStage = typeof exportStages[number];
export type ClientIssue = 'musickit-init' | 'module-load' | `poster-${ExportStage}`;
type ConnectionFailure = typeof connectionFailures[number];
type ConnectionResult =
  | { result: 'success'; report_duration: typeof reportDurations[number] }
  | { result: ConnectionFailure };
type DemoContext = { demo_variant?: DemoVariant };
type ExportFailure = { event: 'poster_export_error'; stage: ExportStage };
export type ReportAction = typeof reportActions[number] | ExportFailure;
export type Metric =
  | { event: typeof entryActions[number] }
  | { event: 'demo_start' | 'connect_click'; demo_variant: DemoVariant }
  | ({ event: 'connect_result' } & DemoContext & ConnectionResult)
  | { event: 'api_error'; status: ApiFailure }
  | { event: 'client_error'; issue: ClientIssue }
  | { event: typeof reportActions[number]; source: ReportSource }
  | (ExportFailure & { source: ReportSource });

export type Visit = { ref: Referral; locale: Locale };
export type Counter = Visit & (Metric | { event: 'poster_visit' });

const domains: [string, Referral][] = [
  ['v2ex.com', 'v2ex'],
  ['okjike.com', 'jike'],
  ['jikeapp.com', 'jike'],
  ['x.com', 'x'],
  ['twitter.com', 'x'],
  ['t.co', 'x'],
  ['news.ycombinator.com', 'hn'],
  ['github.com', 'github'],
  ['sspai.com', 'sspai'],
  ['weixin.qq.com', 'wechat'],
  ['xiaohongshu.com', 'xhs'],
  ['xhslink.com', 'xhs'],
];

export function referralFor(referrer: string): Referral {
  if (!referrer) return 'direct';
  try {
    const { hostname } = new URL(referrer);
    return domains.find(([domain]) => hostname === domain || hostname.endsWith('.' + domain))?.[1] ?? 'other';
  } catch {
    return 'other';
  }
}

export function apiFailure(status: number): ApiFailure | undefined {
  if (status === 401 || status === 403 || status === 429) return `${status}`;
  if (status >= 500 && status < 600) return '5xx';
}

type ReportData = Pick<ReplayDataset, 'source' | 'year' | 'expectedYear' | 'songs'>;
type Send = (metric: Metric) => void;

export function reportResult({ songs, year, expectedYear }: ReportData) {
  if (!songs.length) return 'empty';
  return year === expectedYear ? 'success' : 'outdated-year';
}

function durationBucket(ms: number) {
  if (ms < 2000) return 'under-2s';
  if (ms < 5000) return '2-5s';
  if (ms < 10000) return '5-10s';
  if (ms < 30000) return '10-30s';
  return '30s-plus';
}

export function beginConnection(send: Send, variant?: DemoVariant) {
  const context = variant ? { demo_variant: variant } : {};
  const start = performance.now();
  let finished = false;
  send({ event: 'connect_click', ...context });
  return (result: ConnectionResult['result']) => {
    if (finished) return;
    finished = true;
    const outcome: ConnectionResult = result === 'success'
      ? { result, report_duration: durationBucket(performance.now() - start) }
      : { result };
    send({ event: 'connect_result', ...context, ...outcome });
  };
}

export function reportCounter(dataset: ReportData, send: Send) {
  const { source } = dataset;
  const eligible = reportResult(dataset) === 'success';
  const seen = new Set<ReportAction>();
  return (action: ReportAction) => {
    if (source === 'demo' || !eligible) {
      if (typeof action === 'object') send({ event: 'client_error', issue: `poster-${action.stage}` });
      return;
    }
    if (typeof action === 'object') return send({ ...action, source });
    if (action !== 'poster_save' && action !== 'poster_share') {
      if (seen.has(action)) return;
      seen.add(action);
    }
    send({ event: action, source });
  };
}
