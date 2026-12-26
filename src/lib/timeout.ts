export interface TimeoutOptions {
  foreground?: boolean;
  signal?: AbortSignal;
}

export function startTimer(expire: () => void, milliseconds: number, { foreground }: Pick<TimeoutOptions, 'foreground'>) {
  if (!foreground || typeof globalThis.document?.addEventListener !== 'function') {
    const timer = setTimeout(expire, milliseconds);
    return () => clearTimeout(timer);
  }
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

export async function withCancellation<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([cancelled, work]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export async function withTimeout<T>(
  work: T | Promise<T>,
  milliseconds: number,
  failure: () => Error = () => new DOMException('Timed out', 'TimeoutError'),
  { foreground, signal }: TimeoutOptions = {},
): Promise<T> {
  let stop: (() => void) | undefined;
  const timeout = new Promise<never>((_, reject) => {
    stop = startTimer(() => reject(failure()), milliseconds, { foreground });
  });
  try {
    return await withCancellation(Promise.race([timeout, work]), signal);
  } finally {
    stop?.();
  }
}
