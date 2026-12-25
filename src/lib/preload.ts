import { withTimeout } from './timeout';

export function createModuleLoader<T>(importer: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => {
    cached ??= importer().catch(error => {
      cached = undefined;
      throw error;
    });
    return cached;
  };
}

export const loadLandingSheets = createModuleLoader(() => import('./components/landing-sheets'));
export const loadNativeSheet = createModuleLoader(() => import('./components/NativeSheet.svelte'));
export const loadTierBModal = createModuleLoader(() => import('./components/TierBModal.svelte'));
export const loadFactsSheet = createModuleLoader(() => import('./components/FactsSheet.svelte'));
export const loadEdgeStateView = createModuleLoader(() => import('./components/EdgeStateView.svelte'));
export const loadTierBParser = createModuleLoader(() => import('./tier-b'));

export class ReportModuleError extends Error {
  constructor(readonly component: 'musickit' | 'apple-api' | 'report', cause: unknown) {
    super(component, { cause });
  }
}

export async function prepareLiveReport<Session, Api>(
  authorization: Promise<Session>,
  appleApi: Promise<Api>,
  report: Promise<void>,
) {
  const modules = Promise.allSettled([appleApi, report]);
  const session = await authorization;
  const [api, shell] = await withTimeout(modules, 15_000, () =>
    new ReportModuleError('report', new DOMException('Report loading timed out', 'TimeoutError')));
  if (api.status === 'rejected') throw new ReportModuleError('apple-api', api.reason);
  if (shell.status === 'rejected') throw new ReportModuleError('report', shell.reason);
  return { session, api: api.value };
}

type NetworkHints = { saveData?: boolean; effectiveType?: string };
const landingWarmBudgetMs = 1800;

export function scheduleWarm(task: () => void): () => void {
  const network = (globalThis.navigator as Navigator & { connection?: NetworkHints })?.connection;
  const slowConnection = ['slow-2g', '2g', '3g'].includes(network?.effectiveType ?? '');
  const slowStartup = typeof window !== 'undefined' && performance.now() > landingWarmBudgetMs;
  if (network?.saveData || slowConnection || slowStartup) return () => {};

  const frame = requestAnimationFrame(() => {
    if (typeof requestIdleCallback === 'function') {
      const idle = requestIdleCallback(task, { timeout: 120 });
      cancel = () => cancelIdleCallback(idle);
    } else {
      const timer = setTimeout(task, 0);
      cancel = () => clearTimeout(timer);
    }
  });
  let cancel = () => cancelAnimationFrame(frame);
  return () => cancel();
}

type WarmErrorHandler = (error: unknown) => void;

export function warmLandingOverlays(onError?: WarmErrorHandler) {
  void loadNativeSheet().catch(error => onError?.(error));
  return loadTierBModal().catch(error => { onError?.(error); });
}

export function warmReportOverlays(onError?: WarmErrorHandler) {
  void loadNativeSheet().catch(error => onError?.(error));
  return loadFactsSheet().catch(error => { onError?.(error); });
}

export function warmImportRuntime(onError?: WarmErrorHandler) {
  void loadTierBModal().catch(error => onError?.(error));
  void loadTierBParser().catch(error => onError?.(error));
}
