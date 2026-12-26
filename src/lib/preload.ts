import { importWithRetry } from './asset-recovery';
import { withCancellation, withTimeout, type TimeoutOptions } from './timeout';

export function createModuleLoader<T>(importer: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => {
    cached ??= importWithRetry(importer).catch(error => {
      cached = undefined;
      throw error;
    });
    return cached;
  };
}

export const loadReadingMeasure = createModuleLoader(() => import('./ui/reading-measure'));
export const loadFactsSheet = createModuleLoader(() => import('./components/FactsSheet.svelte'));
export const loadTierBParser = createModuleLoader(() => import('./components/tier-b'));

function recentModuleDownload(milliseconds: number) {
  if (!globalThis.location || !globalThis.performance?.getEntriesByType) return false;
  const since = performance.now() - milliseconds / 2;
  const prefix = location.origin + '/assets/';
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  return resources.some(entry =>
    entry.responseEnd > since && entry.name.startsWith(prefix) && /\.(js|css)$/.test(entry.name) &&
    (!entry.responseStatus || entry.responseStatus < 400));
}

export async function withModuleTimeout<T>(
  work: Promise<T>,
  milliseconds: number,
  failure?: () => Error,
  options?: TimeoutOptions,
) {
  const timeout = new DOMException('Timed out', 'TimeoutError');
  try {
    return await withTimeout(work, milliseconds, () => timeout, options);
  } catch (error) {
    if (error !== timeout) throw error;
    if (!recentModuleDownload(milliseconds)) throw failure?.() ?? error;
    return withTimeout(work, milliseconds, failure, options);
  }
}

export class ReportModuleError extends Error {
  constructor(readonly component: 'musickit' | 'apple-api' | 'report', cause: unknown) {
    super(component, { cause });
  }
}

export async function prepareLiveReport<Session, Api>(
  authorization: Promise<Session>,
  appleApi: Promise<Api>,
  report: Promise<void>,
  signal?: AbortSignal,
) {
  const modules = Promise.allSettled([appleApi, report]);
  const session = await withCancellation(authorization, signal);
  const [api, shell] = await withModuleTimeout(
    modules, 15_000,
    () => new ReportModuleError('report', new DOMException('Report loading timed out', 'TimeoutError')),
    { foreground: true, signal },
  );
  if (api.status === 'rejected') throw new ReportModuleError('apple-api', api.reason);
  if (shell.status === 'rejected') throw new ReportModuleError('report', shell.reason);
  return { session, api: api.value };
}
