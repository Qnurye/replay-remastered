import type { Locale } from './i18n';
import type { ReplayDataset } from './types';

export const referrals = ['direct', 'poster', 'v2ex', 'jike', 'x', 'hn', 'github', 'sspai', 'wechat', 'xhs', 'other'] as const;
export type Referral = typeof referrals[number];
export type ReportSource = Exclude<ReplayDataset['source'], 'demo'>;
export const apiFailures = ['401', '403', '429', '5xx'] as const;
export type ApiFailure = typeof apiFailures[number];
export const reportActions = ['report_ready', 'report_end', 'poster_share', 'poster_save', 'remind'] as const;
export const entryActions = ['demo_start', 'connect_click', 'import_start', 'import_error'] as const;
export type ReportAction = typeof reportActions[number];
export type Metric =
  | { event: typeof entryActions[number] }
  | { event: 'api_error'; status: ApiFailure }
  | { event: ReportAction; source: ReportSource };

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

export function reportCounter(dataset: Pick<ReplayDataset, 'source' | 'year' | 'expectedYear' | 'songs'>, send: (metric: Metric) => void) {
  const { source, year, expectedYear, songs } = dataset;
  let reachedEnd = false;
  return (event: ReportAction) => {
    if (source === 'demo' || year !== expectedYear || !songs.length) return;
    if (event === 'report_end') {
      if (reachedEnd) return;
      reachedEnd = true;
    }
    send({ event, source });
  };
}
