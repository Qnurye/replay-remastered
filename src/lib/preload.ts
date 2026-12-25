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

export const loadFactsSheet = createModuleLoader(() => import('./components/FactsSheet.svelte'));
export const loadTierBParser = createModuleLoader(() => import('./components/tier-b'));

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
