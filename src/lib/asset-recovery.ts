const recoveryKey = 'replay-remastered:asset-recovery:v1';
const cooldownMs = 5 * 60 * 1000;

interface RecoveryOptions {
  canReload: () => boolean;
  resumeApple?: boolean;
}

export function isAssetLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'ChunkLoadError'
    || (error.name === 'SyntaxError' && /^Unexpected token ['"]?</i.test(error.message))
    || /^(?:Failed to fetch|error loading) dynamically imported module(?:[:\s]|$)/i.test(error.message)
    || /^Importing a module script failed\.?$/i.test(error.message)
    || /^Unable to preload CSS for \S+/i.test(error.message)
    || /^Loading (?:CSS )?chunk \S+ failed\b/i.test(error.message);
}

export function importWithRetry<T>(load: () => Promise<T>): Promise<T> {
  return load().catch(error => {
    if (globalThis.navigator?.onLine === false || !(error instanceof TypeError) || !isAssetLoadError(error)) throw error;
    return load();
  });
}

function entryScript(page: Document) {
  return page.querySelector('script[type="module"][src^="/assets/index-"][src$=".js"]')?.getAttribute('src');
}

async function entryChanged() {
  const current = entryScript(document);
  if (!current) return false;
  const response = await fetch('/', {
    cache: 'no-store',
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return false;
  const latest = entryScript(new DOMParser().parseFromString(await response.text(), 'text/html'));
  return Boolean(latest && latest !== current);
}

function recentRecovery() {
  const raw = sessionStorage.getItem(recoveryKey);
  if (!raw) return;
  const record: { at?: unknown; resumeApple?: unknown } | null = JSON.parse(raw);
  if (typeof record?.at !== 'number' || !Number.isSafeInteger(record.at)) return;
  const age = Date.now() - record.at;
  if (age >= 0 && age < cooldownMs) return { at: record.at, resumeApple: record.resumeApple === true };
}

function saveRecovery(at: number, resumeApple: boolean) {
  const value = JSON.stringify({ at, resumeApple });
  sessionStorage.setItem(recoveryKey, value);
  return sessionStorage.getItem(recoveryKey) === value;
}

export function consumeAppleResume(): boolean {
  try {
    const record = recentRecovery();
    return !!record?.resumeApple && saveRecovery(record.at, false);
  } catch {
    return false;
  }
}

export async function recoverReportAssets(
  error: unknown,
  { canReload, resumeApple = false }: RecoveryOptions,
): Promise<boolean> {
  const ready = () => navigator.onLine && canReload() && !recentRecovery();
  try {
    if (!isAssetLoadError(error) || !ready()) return false;
    if (!(await entryChanged()) || !ready()) return false;
    try {
      if (!saveRecovery(Date.now(), resumeApple)) {
        sessionStorage.removeItem(recoveryKey);
        return false;
      }
      location.reload();
      return true;
    } catch {
      sessionStorage.removeItem(recoveryKey);
      return false;
    }
  } catch {
    return false;
  }
}
