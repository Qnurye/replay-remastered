export interface TimeoutOptions {
  foreground?: boolean;
  signal?: AbortSignal;
}

function foregroundTimer(expire: () => void, milliseconds: number) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let remaining = milliseconds;
  let started: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function pause() {
    if (started === undefined) return;
    remaining = Math.max(0, remaining - (performance.now() - started));
    started = undefined;
    clearTimeout(timer);
  }

  function resume() {
    if (document.hidden || started !== undefined) return;
    started = performance.now();
    timer = setTimeout(() => document.hidden ? pause() : expire(), remaining);
  }

  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume(), { signal });
  document.defaultView?.addEventListener('pagehide', pause, { signal });
  document.defaultView?.addEventListener('pageshow', resume, { signal });
  resume();
  return () => {
    clearTimeout(timer);
    listeners.abort();
  };
}

export async function withTimeout<T>(
  work: T | Promise<T>,
  milliseconds: number,
  failure: () => Error = () => new DOMException('Timed out', 'TimeoutError'),
  { foreground, signal }: TimeoutOptions = {},
): Promise<T> {
  let stop: (() => void) | undefined;
  let abort: (() => void) | undefined;
  const timeout = new Promise<never>((_, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    if (signal) {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
    }
    const expire = () => reject(failure());
    if (foreground && typeof document !== 'undefined') {
      stop = foregroundTimer(expire, milliseconds);
    } else {
      const timer = setTimeout(expire, milliseconds);
      stop = () => clearTimeout(timer);
    }
  });
  try {
    return await Promise.race([timeout, work]);
  } finally {
    stop?.();
    if (abort) signal?.removeEventListener('abort', abort);
  }
}
