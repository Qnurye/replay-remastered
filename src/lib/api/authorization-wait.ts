import type { AuthSignals } from '../metric-fields';
import { AppleAuthError, musicKitReason } from './auth-failure';
import { authorizationStatus, observeAuthorization } from './authorization-observer';
import { loginWindow, retireLogin, type AuthorizationRequest } from './authorization-window';

const foregroundLimit = 90_000;
const hintDelay = 15_000;
const windowHintDelay = 4_000;
const tokenGrace = 750;
const confirmationGrace = 2_000;

export type LoginPrompt =
  | { kind: 'open' | 'reload'; proceed: () => void }
  | { kind: 'pending' | 'verifying' | 'manual'; proceed?: never };

export type WaitingHandler = (prompt: LoginPrompt | undefined) => void;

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
  let tabCheck: ReturnType<typeof setTimeout> | undefined;
  let pendingFailure: { error: unknown; inferredClose?: true } | undefined;
  let foregroundMs = 0;
  let hintAt = hintDelay;
  let foregroundStart: number | undefined;
  let waiting: LoginPrompt | undefined;
  let leftPage = false;
  let login: ReturnType<typeof loginWindow> | undefined;
  let closeLogin = true;
  const initial = authorizationStatus(instance);
  const canObserve = () => !!login?.fromCurrentWindow();
  let launches = 0;
  let status: AuthSignals['auth_status'];
  let activation: boolean | undefined;
  const recovery: AuthSignals = {};
  let finish: () => AuthSignals = () => ({});

  function display(next?: LoginPrompt) {
    if (waiting?.kind === next?.kind) return;
    waiting = next;
    options.onWaiting?.(next);
  }

  try {
    return await new Promise<string>((resolve, reject) => {
      function currentStatus() {
        return canObserve() ? authorizationStatus(instance, status, initial) : status;
      }

      function stopped() {
        return signal.aborted || options.signal?.aborted || status === 'denied' || status === 'unavailable';
      }

      function recover() {
        if (!canObserve() || login?.verifyingAccount || stopped() || !options.isCurrent()) return false;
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
          if (!options.isCurrent()) return reject(new AppleAuthError('session', 'session-changed'));
          const { error } = pendingFailure;
          status = currentStatus();
          if (status === 'unavailable' || status === 'denied') return reject(new AppleAuthError('authorize', status));
          if (recover()) return;
          if (pendingFailure.inferredClose && (login?.verifyingAccount || status === 'authorized' || status === 'restricted')) {
            pendingFailure = undefined;
            return;
          }
          reject(error);
        }, confirmationGrace);
      }

      function continueLogin() {
        display();
        clearTimeout(hint);
        clearTimeout(windowHint);
        hintAt = foregroundMs + (foregroundStart === undefined ? 0 : performance.now() - foregroundStart) + hintDelay;
        hint = setTimeout(prompt, hintDelay);
        launch(true);
      }

      function unconfirmed(id: number, error: unknown) {
        if (id !== launches || signal.aborted) return;
        status = currentStatus();
        const reason = error instanceof AppleAuthError ? error.failure.auth_reason : musicKitReason(error, status);
        const ambiguous = reason === 'unauthorized' || reason === 'authorization-error' || reason === 'missing-user-token';
        const closed = reason === 'popup-closed' || (ambiguous && login?.tab?.closed);
        const awaitConfirmation = closed || (ambiguous && (leftPage || status !== undefined));
        if (stopped() || !awaitConfirmation) return reject(error);
        clearTimeout(hint);
        pendingFailure = { error: closed ? new AppleAuthError('authorize', 'popup-closed', error) : error };
        confirmOnReturn();
      }

      function checkLoginTab() {
        if (pendingFailure || login?.verifyingAccount || !login?.tab?.closed || stopped()) return;
        const current = currentStatus();
        if (current && current !== 'undetermined') return;
        pendingFailure = { error: new AppleAuthError('authorize', 'popup-closed'), inferredClose: true };
        confirmOnReturn();
      }

      function launch(tapped = false) {
        if (!options.isCurrent()) return reject(new AppleAuthError('session', 'session-changed'));
        clearTimeout(tabCheck);
        const id = ++launches;
        login = loginWindow(instance, signal, () => {
          if (id === launches && waiting) display({ kind: 'verifying' });
        });
        activation = globalThis.navigator?.userActivation?.isActive;
        if (id === 1 && mobileSafari()) windowHint = setTimeout(() => {
          if (canOpen()) prompt();
        }, windowHintDelay);
        try {
          login.start().then(token => {
            if (id !== launches || signal.aborted) return;
            if (status === 'denied' || status === 'unavailable') return reject(new AppleAuthError('authorize', status));
            if (typeof token === 'string' && token.trim()) resolve(token);
            else unconfirmed(id, new AppleAuthError('authorize', 'missing-user-token'));
          }, error => unconfirmed(id, error));
        } catch (error) {
          return unconfirmed(id, error);
        }
        if (login.tab !== null) return;
        if (tapped || !options.onWaiting) reject(new AppleAuthError('authorize', 'popup-blocked'));
        else prompt();
      }

      function prompt() {
        if (document.hidden || stopped() || pendingFailure || recover()) return;
        if (login?.verifyingAccount || status === 'authorized' || status === 'restricted') return display({ kind: 'verifying' });
        checkLoginTab();
        if (pendingFailure) return;
        const reload = reloadAction();
        if (!reload && !canOpen()) return display({ kind: 'pending' });
        function proceed() {
          if (waiting?.proceed !== proceed || stopped() || document.hidden || recover()) return;
          if (!options.isCurrent()) return reject(new AppleAuthError('session', 'session-changed'));
          const tab = login?.tab;
          if (tab?.closed) return checkLoginTab();
          if (reload) {
            if (reload !== reloadAction()) return;
            clearTimeout(hint);
            clearTimeout(windowHint);
            recovery.auth_prompt = 'reload';
            try {
              reload();
              display({ kind: 'pending' });
            } catch {
              display({ kind: 'manual' });
            }
            return;
          }
          if (!canOpen()) return;
          if (tab) {
            recovery.auth_prompt = 'focus';
            return tab.focus();
          }
          recovery.auth_prompt = launches ? 'stalled' : 'activation';
          continueLogin();
        }
        display({ kind: reload ? 'reload' : 'open', proceed });
      }

      function canOpen() {
        return !pendingFailure && !login?.verifyingAccount && !leftPage && launches < 2 && (!status || status === 'undetermined');
      }

      function reloadAction() {
        if (!leftPage || foregroundStart === undefined || pendingFailure) return;
        const current = currentStatus();
        if (!current || current === 'undetermined') return login?.reload;
      }

      function startClock() {
        if (foregroundStart !== undefined || document.hidden) return;
        foregroundStart = performance.now();
        clearTimeout(hint);
        if (!waiting) hint = setTimeout(prompt, hintAt - foregroundMs);
        if (canObserve() && (login?.verifyingAccount || reloadAction())) windowHint = setTimeout(prompt, windowHintDelay);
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
        if (launches) {
          leftPage = true;
          if (waiting?.proceed) display({ kind: 'pending' });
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
        if (login?.tab?.closed) checkLoginTab();
        else if (login?.tab && !pendingFailure) tabCheck = setTimeout(checkLoginTab, confirmationGrace);
      }

      const cancel = () => reject(new AppleAuthError('authorize', 'cancelled'));
      if (options.signal?.aborted) return cancel();
      finish = observeAuthorization(instance, value => {
        status = value;
        if (status === 'denied' || status === 'unavailable') return reject(new AppleAuthError('authorize', status));
        if (waiting && status !== 'undetermined') display({ kind: 'verifying' });
        if (value === 'authorized' || value === 'restricted') checkToken();
        else checkLoginTab();
      }, canObserve);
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
    const failure = error instanceof AppleAuthError
      ? error : new AppleAuthError('authorize', musicKitReason(error, finish().auth_status), error);
    const reason = failure.failure.auth_reason;
    closeLogin = reason === 'cancelled' || reason === 'session-changed' || reason === 'timeout'
      || (!!login?.approved && reason !== 'denied' && reason !== 'unavailable');
    throw failure;
  } finally {
    listeners.abort();
    clearTimeout(deadline);
    clearTimeout(hint);
    clearTimeout(windowHint);
    clearTimeout(recheck);
    clearTimeout(confirmation);
    clearTimeout(tabCheck);
    display();
    const observed = finish();
    retireLogin(login?.tab, closeLogin);
    if (typeof activation === 'boolean') observed.auth_activation = activation;
    else delete observed.auth_activation;
    options.onObserved({ ...observed, ...recovery });
  }
}
