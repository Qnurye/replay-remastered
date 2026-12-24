import type { AuthSignals } from '../metric-fields';
import { AppleAuthError, musicKitReason } from './auth-failure';
import { observeAuthorization, type AuthorizationInstance } from './authorization-observer';

const foregroundLimit = 90_000;
const hintDelay = 15_000;
const safariWindowDelay = 4_000;
const tokenGrace = 750;
const confirmationGrace = 2_000;

export type WaitingHandler = (waiting: boolean, openLogin?: () => void) => void;

interface AuthorizationRequest extends AuthorizationInstance {
  authorize(): Promise<string | undefined>;
}

interface WaitOptions {
  signal?: AbortSignal;
  onWaiting?: WaitingHandler;
  isCurrent: () => boolean;
  readToken: () => string | undefined;
  onObserved: (signals: AuthSignals) => void;
}

function mobileSafari() {
  const ua = globalThis.navigator?.userAgent ?? '';
  return /iPhone|iPad|iPod/i.test(ua) && /Version\/.*Safari\//i.test(ua);
}

export async function waitForAuthorization(instance: AuthorizationRequest, options: WaitOptions) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let hint: ReturnType<typeof setTimeout> | undefined;
  let windowHint: ReturnType<typeof setTimeout> | undefined;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  let confirmation: ReturnType<typeof setTimeout> | undefined;
  let pendingFailure: { error: unknown } | undefined;
  let foregroundMs = 0;
  let hintAt = hintDelay;
  let foregroundStart: number | undefined;
  let waiting = false;
  let leftPage = false;
  let launches = 0;
  let status: AuthSignals['auth_status'];
  let activation: boolean | undefined;
  const recovery: AuthSignals = {};
  let finish: () => AuthSignals = () => ({});

  try {
    return await new Promise<string | undefined>((resolve, reject) => {
      function stopped() {
        return signal.aborted || options.signal?.aborted || status === 'denied' || status === 'unavailable';
      }

      function recover() {
        if (stopped() || !options.isCurrent()) return false;
        try {
          const token = options.readToken();
          if (token) {
            recovery.auth_recovery = pendingFailure ? 'late' : 'confirmed';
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

      function confirmOnReturn() {
        if (!pendingFailure || document.hidden || confirmation !== undefined) return;
        const { error } = pendingFailure;
        confirmation = setTimeout(() => {
          confirmation = undefined;
          if (!document.hidden && !recover()) reject(error);
        }, confirmationGrace);
      }

      function unconfirmed(error: unknown) {
        const reason = error instanceof AppleAuthError ? error.failure.auth_reason : musicKitReason(error, status);
        const ambiguous = reason === 'unauthorized' || reason === 'authorization-error' || reason === 'missing-user-token';
        if (!ambiguous || stopped() || (!leftPage && status !== 'authorized' && status !== 'restricted')) return reject(error);
        clearTimeout(hint);
        pendingFailure = { error };
        confirmOnReturn();
        checkToken();
      }

      function launch() {
        if (!options.isCurrent()) return reject(new AppleAuthError('session', 'session-changed'));
        const id = ++launches;
        activation = globalThis.navigator?.userActivation?.isActive;
        if (id === 1 && mobileSafari()) {
          windowHint = setTimeout(() => {
            if (!leftPage && (!status || status === 'undetermined')) prompt();
          }, safariWindowDelay);
        }
        try {
          instance.authorize().then(token => {
            if (id !== launches || signal.aborted) return;
            if (status === 'denied' || status === 'unavailable') return reject(new AppleAuthError('authorize', status));
            if (typeof token === 'string' && token.trim()) resolve(token);
            else unconfirmed(new AppleAuthError('authorize', 'missing-user-token'));
          }, error => {
            if (id === launches && !signal.aborted) unconfirmed(error);
          });
        } catch (error) {
          reject(error);
        }
      }

      function prompt() {
        if (waiting || document.hidden || signal.aborted || pendingFailure || recover()) return;
        waiting = true;
        if (!canOpen()) return options.onWaiting?.(true);
        const current = launches;
        options.onWaiting?.(true, () => {
          if (!waiting || current !== launches || stopped() || document.hidden || !canOpen() || recover()) return;
          recovery.auth_prompt = launches ? 'stalled' : 'activation';
          waiting = false;
          options.onWaiting?.(false);
          clearTimeout(hint);
          hintAt = foregroundMs + (foregroundStart === undefined ? 0 : performance.now() - foregroundStart) + hintDelay;
          hint = setTimeout(prompt, hintDelay);
          launch();
        });
      }

      function canOpen() {
        return !pendingFailure && !leftPage && launches < 2 && (!status || status === 'undetermined');
      }

      function startClock() {
        if (foregroundStart !== undefined || document.hidden) return;
        foregroundStart = performance.now();
        clearTimeout(hint);
        if (!waiting) hint = setTimeout(prompt, hintAt - foregroundMs);
        deadline = setTimeout(() => {
          if (document.hidden) return pause();
          if (!recover()) reject(new AppleAuthError('authorize', 'timeout'));
        }, foregroundLimit - foregroundMs);
      }

      function pause() {
        clearTimeout(windowHint);
        if (document.hidden) {
          clearTimeout(confirmation);
          confirmation = undefined;
        }
        if (launches && !leftPage) {
          leftPage = true;
          if (waiting) options.onWaiting?.(true);
        }
        if (foregroundStart === undefined) return;
        foregroundMs += performance.now() - foregroundStart;
        foregroundStart = undefined;
        clearTimeout(deadline);
      }

      function resume() {
        if (document.hidden) return;
        startClock();
        if (!launches) return prompt();
        confirmOnReturn();
        checkToken();
      }

      const cancel = () => reject(new AppleAuthError('authorize', 'cancelled'));
      if (options.signal?.aborted) return cancel();
      finish = observeAuthorization(instance, value => {
        status = value;
        if (status === 'denied' || status === 'unavailable') return reject(new AppleAuthError('authorize', status));
        if (waiting && status !== 'undetermined') options.onWaiting?.(true);
        if (value === 'authorized' || value === 'restricted') checkToken();
      });
      options.signal?.addEventListener('abort', cancel, { once: true, signal });
      window.addEventListener?.('blur', pause, { signal });
      window.addEventListener?.('pagehide', pause, { signal });
      window.addEventListener?.('focus', resume, { signal });
      window.addEventListener?.('pageshow', resume, { signal });
      document.addEventListener?.('visibilitychange', () => document.hidden ? pause() : resume(), { signal });
      startClock();
      if (options.onWaiting && (document.hidden || globalThis.navigator?.userActivation?.isActive === false)) {
        clearTimeout(hint);
        prompt();
      } else {
        launch();
      }
    });
  } catch (error) {
    if (error instanceof AppleAuthError) throw error;
    throw new AppleAuthError('authorize', musicKitReason(error, finish().auth_status), error);
  } finally {
    listeners.abort();
    clearTimeout(deadline);
    clearTimeout(hint);
    clearTimeout(windowHint);
    clearTimeout(recheck);
    clearTimeout(confirmation);
    if (waiting) options.onWaiting?.(false);
    const observed = finish();
    if (typeof activation === 'boolean') observed.auth_activation = activation;
    else delete observed.auth_activation;
    options.onObserved({ ...observed, ...recovery });
  }
}
