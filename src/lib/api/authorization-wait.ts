import type { AuthSignals } from '../metric-fields';
import { AppleAuthError, musicKitReason } from './auth-failure';
import { authorizationStatus, observeAuthorization, type AuthorizationInstance } from './authorization-observer';

const foregroundLimit = 90_000;
const hintDelay = 15_000;
const safariWindowDelay = 4_000;
const reopenWindowDelay = 1_500;
const reopenLimit = 3;
const tokenGrace = 750;
const confirmationGrace = 2_000;
const musicKitPopupName = 'apple-music-service-view';
const musicKitLoginUrl = 'https://authorize.music.apple.com/woa?';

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

function authorizeInNewTab(instance: AuthorizationRequest, onOpen: (tab: Window | null) => void) {
  if (!mobileSafari()) return instance.authorize();
  const nativeOpen = window.open;
  if (typeof nativeOpen !== 'function') return instance.authorize();

  function openLoginTab(this: unknown, ...args: Parameters<typeof nativeOpen>) {
    const [url, target, ...features] = args;
    if (target !== musicKitPopupName || !String(url).startsWith(musicKitLoginUrl)) {
      return Reflect.apply(nativeOpen, this, args);
    }
    const opened = Reflect.apply(nativeOpen, this, [url, '_blank', ...features]);
    onOpen(opened);
    return opened;
  }

  try {
    window.open = openLoginTab;
  } catch {
    return instance.authorize();
  }
  try {
    return instance.authorize();
  } finally {
    window.open = nativeOpen;
  }
}

export async function waitForAuthorization(instance: AuthorizationRequest, options: WaitOptions) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let hint: ReturnType<typeof setTimeout> | undefined;
  let windowHint: ReturnType<typeof setTimeout> | undefined;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  let confirmation: ReturnType<typeof setTimeout> | undefined;
  let tabCheck: ReturnType<typeof setTimeout> | undefined;
  let pendingFailure: { error: unknown; inferredClose?: true } | undefined;
  let foregroundMs = 0;
  let hintAt = hintDelay;
  let foregroundStart: number | undefined;
  let waiting = false;
  let leftPage = false;
  let loginTab: Window | null | undefined;
  let launches = 0;
  let lastClosedLaunch = 0;
  let reopens = 0;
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
        checkToken();
        if (!pendingFailure || document.hidden || confirmation !== undefined) return;
        confirmation = setTimeout(() => {
          confirmation = undefined;
          if (!pendingFailure || document.hidden) return;
          const { error } = pendingFailure;
          status = authorizationStatus(instance, status);
          if (stopped()) return reject(error);
          if (recover()) return;
          if (pendingFailure.inferredClose && status === 'authorized') {
            pendingFailure = undefined;
            return;
          }
          if (reopens >= reopenLimit || status === 'authorized' || status === 'restricted') return reject(error);
          reopens++;
          lastClosedLaunch = launches;
          pendingFailure = undefined;
          leftPage = false;
          watchWindow(reopenWindowDelay);
          relaunch();
        }, confirmationGrace);
      }

      function relaunch(tapped = false) {
        if (waiting) {
          waiting = false;
          options.onWaiting?.(false);
        }
        clearTimeout(hint);
        hintAt = foregroundMs + (foregroundStart === undefined ? 0 : performance.now() - foregroundStart) + hintDelay;
        hint = setTimeout(prompt, hintDelay);
        launch(tapped);
      }

      function watchWindow(delay: number) {
        clearTimeout(windowHint);
        windowHint = setTimeout(() => {
          if (canOpen()) prompt();
        }, delay);
      }

      function unconfirmed(id: number, error: unknown) {
        if (id <= lastClosedLaunch || signal.aborted) return;
        status = authorizationStatus(instance, status);
        const reason = error instanceof AppleAuthError ? error.failure.auth_reason : musicKitReason(error, status);
        const ambiguous = reason === 'unauthorized' || reason === 'authorization-error' || reason === 'missing-user-token';
        const interrupted = reason === 'popup-closed' || (ambiguous && (leftPage || status !== undefined));
        if (!interrupted || stopped()) {
          if (id === launches) reject(error);
          return;
        }
        clearTimeout(hint);
        pendingFailure = { error };
        confirmOnReturn();
      }

      function checkLoginTab() {
        if (pendingFailure || !loginTab?.closed || stopped()) return;
        const current = authorizationStatus(instance, status);
        if (current && current !== 'undetermined') return;
        pendingFailure = { error: new AppleAuthError('authorize', 'popup-closed'), inferredClose: true };
        confirmOnReturn();
      }

      function launch(tapped = false) {
        if (!options.isCurrent()) return reject(new AppleAuthError('session', 'session-changed'));
        clearTimeout(tabCheck);
        const id = ++launches;
        loginTab = undefined;
        activation = globalThis.navigator?.userActivation?.isActive;
        if (id === 1 && mobileSafari()) watchWindow(safariWindowDelay);
        try {
          if (window.name === musicKitPopupName) window.name = '';
          authorizeInNewTab(instance, tab => { loginTab = tab; }).then(token => {
            if (id !== launches || signal.aborted) return;
            if (status === 'denied' || status === 'unavailable') return reject(new AppleAuthError('authorize', status));
            if (typeof token === 'string' && token.trim()) resolve(token);
            else unconfirmed(id, new AppleAuthError('authorize', 'missing-user-token'));
          }, error => unconfirmed(id, error));
        } catch (error) {
          return unconfirmed(id, error);
        }
        if (loginTab !== null) return;
        if (tapped || !options.onWaiting) reject(new AppleAuthError('authorize', 'popup-blocked'));
        else prompt();
      }

      function prompt() {
        if (waiting || document.hidden || signal.aborted || pendingFailure || recover()) return;
        waiting = true;
        if (!canOpen()) return options.onWaiting?.(true);
        const current = launches;
        options.onWaiting?.(true, () => {
          if (!waiting || current !== launches || stopped() || document.hidden || !canOpen() || recover()) return;
          recovery.auth_prompt = launches ? 'stalled' : 'activation';
          if (loginTab && !loginTab.closed) return loginTab.focus();
          relaunch(true);
        });
      }

      function canOpen() {
        return !pendingFailure && !leftPage && launches - lastClosedLaunch < 2 && (!status || status === 'undetermined');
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
        clearTimeout(tabCheck);
        if (loginTab && !pendingFailure) tabCheck = setTimeout(checkLoginTab, confirmationGrace);
      }

      const cancel = () => reject(new AppleAuthError('authorize', 'cancelled'));
      if (options.signal?.aborted) return cancel();
      finish = observeAuthorization(instance, value => {
        status = value;
        if (status === 'denied' || status === 'unavailable') return reject(new AppleAuthError('authorize', status));
        if (waiting && status !== 'undetermined') options.onWaiting?.(true);
        if (value === 'authorized' || value === 'restricted') checkToken();
        else checkLoginTab();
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
    clearTimeout(tabCheck);
    if (waiting) options.onWaiting?.(false);
    const observed = finish();
    if (typeof activation === 'boolean') observed.auth_activation = activation;
    else delete observed.auth_activation;
    options.onObserved({ ...observed, ...recovery });
  }
}
