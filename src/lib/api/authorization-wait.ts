import type { AuthSignals } from '../metric-fields';
import { AppleAuthError, musicKitReason } from './auth-failure';
import { observeAuthorization, type AuthorizationInstance } from './authorization-observer';

const foregroundLimit = 90_000;
const hintDelay = 15_000;
const tokenGrace = 750;

interface AuthorizationRequest extends AuthorizationInstance {
  authorize(): Promise<string | undefined>;
}

interface WaitOptions {
  signal?: AbortSignal;
  onWaiting?: (waiting: boolean) => void;
  readToken: () => string | undefined;
  onObserved: (signals: AuthSignals) => void;
}

export async function waitForAuthorization(instance: AuthorizationRequest, options: WaitOptions) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let hint: ReturnType<typeof setTimeout> | undefined;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  let foregroundMs = 0;
  let foregroundStart: number | undefined;
  let waiting = false;
  let finish: () => AuthSignals = () => ({});

  try {
    return await new Promise<string | undefined>((resolve, reject) => {
      function recover() {
        if (signal.aborted) return false;
        try {
          const token = options.readToken();
          if (token) {
            resolve(token);
            return true;
          }
        } catch {
          return false;
        }
        return false;
      }

      function checkToken() {
        clearTimeout(recheck);
        recheck = setTimeout(() => {
          if (!recover()) recheck = setTimeout(recover, tokenGrace);
        }, 0);
      }

      function startClock() {
        if (foregroundStart !== undefined || document.hidden) return;
        foregroundStart = performance.now();
        clearTimeout(hint);
        if (!waiting) {
          hint = setTimeout(() => {
            if (document.hidden || recover()) return;
            waiting = true;
            options.onWaiting?.(true);
          }, hintDelay - foregroundMs);
        }
        deadline = setTimeout(() => {
          if (document.hidden) return pause();
          if (!recover()) reject(new AppleAuthError('authorize', 'timeout'));
        }, foregroundLimit - foregroundMs);
      }

      function pause() {
        if (foregroundStart === undefined) return;
        foregroundMs += performance.now() - foregroundStart;
        foregroundStart = undefined;
        clearTimeout(deadline);
      }

      function resume() {
        if (document.hidden) return;
        checkToken();
        startClock();
      }

      const cancel = () => reject(new AppleAuthError('authorize', 'cancelled'));
      if (options.signal?.aborted) return cancel();
      finish = observeAuthorization(instance, checkToken);
      options.signal?.addEventListener('abort', cancel, { once: true, signal });
      window.addEventListener?.('blur', pause, { signal });
      window.addEventListener?.('pagehide', pause, { signal });
      window.addEventListener?.('focus', resume, { signal });
      window.addEventListener?.('pageshow', resume, { signal });
      document.addEventListener?.('visibilitychange', () => document.hidden ? pause() : resume(), { signal });
      startClock();
      instance.authorize().then(resolve, reject);
    });
  } catch (error) {
    if (error instanceof AppleAuthError) throw error;
    throw new AppleAuthError('authorize', musicKitReason(error, finish().auth_status), error);
  } finally {
    listeners.abort();
    clearTimeout(deadline);
    clearTimeout(hint);
    clearTimeout(recheck);
    if (waiting) options.onWaiting?.(false);
    options.onObserved(finish());
  }
}
