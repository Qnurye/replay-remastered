import type { Metric } from './counter-schema';
import {
  campaigns, channels, contents, mediums,
  type apiFailures, type apiGroups, type AuthFailure, type authMethods, type AuthSignals, type issueTypes, type referrals, type reportActions,
} from './metric-fields';
import type { DemoVariant } from './season';
import type { ReplayDataset } from './types';

export { apiFailures, connectionFailures, entryActions, exportStages, referrals, reportActions, reportDurations } from './metric-fields';
export type { Metric };
export type Referral = typeof referrals[number];
export type ApiFailure = typeof apiFailures[number];
export type ApiGroup = typeof apiGroups[number];
export type AuthMethod = typeof authMethods[number];
export type ClientIssue = typeof issueTypes[number];
type ExportFailure = Omit<Extract<Metric, { event: 'poster_export_error' }>, 'source'>;
export type ReportAction = typeof reportActions[number] | ExportFailure | { event: 'chapter_view'; chapter: number };
type Send = (metric: Metric) => void;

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
  ['weibo.com', 'weibo'],
  ['reddit.com', 'reddit'],
  ['producthunt.com', 'producthunt'],
  ['t.me', 'telegram'],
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

export function attribution(search: string, referrer: string, poster: boolean) {
  if (poster) return { ref: 'poster' as const };
  const params = new URLSearchParams(search);
  function tag<T extends string>(key: string, allowed: readonly T[]) {
    const values = params.getAll(key);
    if (values.length === 1) return allowed.find(value => value === values[0].toLowerCase());
  }
  const utm_source = tag('utm_source', channels);
  return {
    ref: utm_source ?? referralFor(referrer), utm_source,
    utm_campaign: tag('utm_campaign', campaigns),
    utm_medium: tag('utm_medium', mediums),
    utm_content: tag('utm_content', contents),
  };
}

export function apiFailure(status: number): ApiFailure | undefined {
  if (status === 401 || status === 403 || status === 429) return `${status}`;
  if (status >= 500 && status < 600) return '5xx';
}

type ReportData = Pick<ReplayDataset, 'source' | 'year' | 'expectedYear' | 'songs'>;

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

function rounded(ms: number) {
  return Math.min(3600000, Math.max(0, Math.round(ms / 50) * 50));
}

type Phase = 'auth_ms' | 'fetch_ms' | 'render_ms';
type ConnectionResult = Extract<Metric, { event: 'connect_result' }>['result'];

export function beginConnection(send: Send, variant?: DemoVariant, trigger: 'click' | 'resume' = 'click') {
  const context = variant ? { demo_variant: variant } : {};
  const start = performance.now();
  const times: Partial<Record<Phase, number>> = {};
  const failures = new Map<string, { status: ApiFailure; api_group: ApiGroup }>();
  let authMethod: AuthMethod | undefined;
  let authSignals: AuthSignals | undefined;
  let authorized = false;
  let fetched = false;
  let finished = false;
  if (trigger === 'click') send({ event: 'connect_click', ...context });

  async function measure<T>(phase: Phase, work: () => Promise<T>) {
    const before = performance.now();
    try {
      const value = await work();
      if (phase === 'auth_ms') authorized = true;
      if (phase === 'fetch_ms') fetched = true;
      return value;
    } finally {
      times[phase] = (times[phase] ?? 0) + performance.now() - before;
    }
  }

  function finish(result: ConnectionResult, failure?: AuthFailure) {
    if (finished) return;
    finished = true;
    const ms = performance.now() - start;
    for (const failure of failures.values()) {
      const impact = failure.api_group !== 'annual' ? 'degraded' : fetched ? 'recovered' : 'blocking';
      send({ event: 'api_error', ...failure, impact });
    }
    const elapsed = Object.fromEntries(Object.entries(times).map(([key, value]) => [key, rounded(value)]));
    const outcome = result === 'success' ? { result, report_duration: durationBucket(ms) } as const : { result, ...failure };
    send({
      event: 'connect_result', ...context, ...outcome, ...elapsed, report_ms: rounded(ms),
      ...(trigger === 'resume' && { asset_resume: true as const }),
      authorized, auth_method: authMethod,
      ...authSignals,
      retry_result: authMethod === 'reauth' ? (fetched ? 'succeeded' : 'failed') : undefined,
    });
  }

  return {
    finish, measure,
    onReplacement() {
      authMethod = 'reauth';
      authSignals = { auth_credential: 'different' };
      authorized = true;
    },
    onAuthMethod(method: AuthMethod, signals?: AuthSignals) {
      authMethod = method;
      authSignals = signals;
      authorized = false;
    },
    onApiFailure(status: ApiFailure, api_group: ApiGroup) {
      failures.set(api_group + status, { api_group, status });
    },
  };
}

export function importContext(file: File, enrich: boolean) {
  const import_mode = enrich ? 'enrich' : 'standalone';
  const file_type = /\.zip$/i.test(file.name) ? 'zip' : /\.csv$/i.test(file.name) ? 'csv' : 'other';
  return { import_mode, file_type } as const;
}

export function importReason(error: unknown) {
  if (error instanceof Error) {
    switch (error.message) {
      case 'history-load-failed': return 'module-load';
      case 'zip-extract': return 'zip-extract';
      case 'missing-csv': return 'missing-csv';
      case 'no-plays-in-year': return 'no-plays-in-year';
    }
  }
  return 'invalid-format';
}

export function reportCounter(dataset: ReportData, send: Send, variant?: DemoVariant) {
  const { source } = dataset;
  const eligible = reportResult(dataset) === 'success';
  const seen = new Set<string | number>();
  return (action: ReportAction) => {
    if (typeof action === 'object' && action.event === 'poster_export_error') {
      if (source === 'demo' || !eligible) {
        const { stage, component, error_kind, frames } = action;
        send({ event: 'client_error', issue: `poster-${stage}`, component, error_kind, frames });
      } else send({ ...action, source });
      return;
    }
    if (!eligible) return;
    const key = typeof action === 'object' ? action.chapter : action;
    if (key !== 'poster_save' && key !== 'poster_share') {
      if (seen.has(key)) return;
      seen.add(key);
    }
    if (source === 'demo') {
      if (!variant) return;
      if (typeof action === 'object') send({ ...action, source, demo_variant: variant });
      if (action === 'report_end') send({ event: 'demo_end', demo_variant: variant });
    } else if (typeof action === 'object') send({ ...action, source });
    else send({ event: action, source });
  };
}
