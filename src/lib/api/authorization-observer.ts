import type { AuthSignals } from '../metric-fields';

const statusChange = 'authorizationStatusDidChange';
type StatusListener = (event?: unknown) => void;

export interface AuthorizationInstance {
  readonly authorizationStatus?: number;
  addEventListener?(name: typeof statusChange, listener: StatusListener): void;
  removeEventListener?(name: typeof statusChange, listener: StatusListener): void;
}

function statusName(value: unknown): AuthSignals['auth_status'] {
  switch (value) {
    case -1: return 'unavailable';
    case 0: return 'undetermined';
    case 1: return 'denied';
    case 2: return 'restricted';
    case 3: return 'authorized';
  }
}

function eventStatus(event: unknown) {
  if (event && typeof event === 'object') {
    if ('authorizationStatus' in event) return statusName(event.authorizationStatus);
    if ('status' in event) return statusName(event.status);
  }
  return statusName(event);
}

function tryObservation<T>(observe: () => T) {
  try {
    return observe();
  } catch {
    return undefined;
  }
}

export function authorizationStatus(
  instance: AuthorizationInstance,
  observed?: AuthSignals['auth_status'],
  initial?: AuthSignals['auth_status'],
) {
  if (observed && observed !== 'undetermined') return observed;
  const current = tryObservation(() => statusName(instance.authorizationStatus));
  if (current === initial && (current === 'denied' || current === 'unavailable')) return observed;
  return current ?? observed;
}

export function observeAuthorization(
  instance: AuthorizationInstance,
  onStatus?: (status: NonNullable<AuthSignals['auth_status']>) => void,
  canObserve = () => true,
): () => AuthSignals {
  const initial = authorizationStatus(instance);
  const signals: AuthSignals = {};
  const activation = typeof navigator !== 'undefined' ? navigator.userActivation?.isActive : undefined;
  if (typeof activation === 'boolean') signals.auth_activation = activation;

  const controller = new AbortController();
  const { signal } = controller;
  if (typeof window !== 'undefined' && typeof document !== 'undefined'
    && typeof window.addEventListener === 'function' && typeof document.addEventListener === 'function') {
    signals.auth_page = document.hidden ? 'hidden' : 'unchanged';
    window.addEventListener('blur', () => {
      if (signals.auth_page === 'unchanged') signals.auth_page = 'blurred';
    }, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) signals.auth_page = 'hidden';
    }, { signal });
  }

  function recordStatus(event?: unknown) {
    if (signal.aborted || !canObserve()) return;
    const emitted = tryObservation(() => eventStatus(event));
    const status = emitted ?? authorizationStatus(instance, undefined, initial);
    if (status && (status !== 'undetermined' || !signals.auth_status)) {
      signals.auth_status = status;
      signals.auth_status_source = emitted ? 'event' : 'snapshot';
      onStatus?.(status);
    }
  }

  let removeListener: (() => void) | undefined;
  tryObservation(() => {
    const { addEventListener, removeEventListener } = instance;
    if (typeof addEventListener !== 'function' || typeof removeEventListener !== 'function') return;
    removeListener = () => removeEventListener.call(instance, statusChange, recordStatus);
    addEventListener.call(instance, statusChange, recordStatus);
  });

  return () => {
    if (signal.aborted) return signals;
    const status = canObserve() && authorizationStatus(instance, signals.auth_status, initial);
    if (status && status !== signals.auth_status) {
      signals.auth_status = status;
      signals.auth_status_source = 'snapshot';
    }
    controller.abort();
    if (removeListener) tryObservation(removeListener);
    return signals;
  };
}
