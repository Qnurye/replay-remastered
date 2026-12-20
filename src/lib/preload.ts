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

export const loadNativeSheet = createModuleLoader(() => import('./components/NativeSheet.svelte'));
export const loadTierBModal = createModuleLoader(() => import('./components/TierBModal.svelte'));
export const loadFactsSheet = createModuleLoader(() => import('./components/FactsSheet.svelte'));
export const loadEdgeStateView = createModuleLoader(() => import('./components/EdgeStateView.svelte'));
export const loadTierBParser = createModuleLoader(() => import('./tier-b'));

export function scheduleWarm(task: () => void): () => void {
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
