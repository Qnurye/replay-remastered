import { count } from '../count';
import { readSession as readStoredSession, writeSession, sessionLifetime, type SavedSession } from './saved-apple-session';
import { diagnostics } from '../diagnostics';
import type { AuthMethod } from '../metrics';
import type { AuthFailure, AuthSignals } from '../metric-fields';
import { APP_TITLE } from '../season';
import { startTimer, withTimeout } from '../timeout';
import { AppleAuthError, httpReason, musicKitReason } from './auth-failure';
import type { AuthorizationInstance } from './authorization-observer';
import { waitForAuthorization, type WaitingHandler } from './authorization-wait';
import { pendingAccountCheck } from './authorization-window';

export { AppleAuthError, describeMusicKitError, httpReason, musicKitFailure } from './auth-failure';

export interface MusicKitSession {
  musicUserToken: string;
  developerToken: string;
  storefront: string;
}

export interface MusicKitAvailability {
  configured: boolean;
  tokenEndpoint: string;
}

interface MusicKitInstance extends AuthorizationInstance {
  authorize(): Promise<string | undefined>;
  unauthorize?(): Promise<void>;
  storefrontId?: string;
  isAuthorized?: boolean;
  musicUserToken?: string;
}

interface MusicKitStatic {
  configure(options: {
    developerToken: string;
    app: { name: string; build: string };
  }): Promise<MusicKitInstance> | MusicKitInstance;
  getInstance?(): MusicKitInstance | undefined;
}

interface DeveloperToken {
  developerToken: string;
  expiresAt: number;
}

interface PreparedMusicKit extends DeveloperToken {
  endpoint: string;
  instance: MusicKitInstance;
}

const scriptUrl = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
let loadingScript: Promise<MusicKitStatic> | undefined;
let failedScripts = 0;
let prepared: PreparedMusicKit | undefined;
let preparing: { endpoint: string; promise: Promise<PreparedMusicKit> } | undefined;
let tokenRequest: { endpoint: string; promise: Promise<DeveloperToken> } | undefined;
let sessionVersion = 0;
let cachedSession: { session: MusicKitSession; endpoint: string; expiresAt: number } | undefined;
const rejectedUserTokens = new Set<string>();
const transientLoads: Partial<Record<AuthFailure['auth_stage'], readonly AuthFailure['auth_reason'][]>> = {
  'developer-token': ['timeout', 'network'],
  'sdk-load': ['timeout', 'script-error'],
};

export function getMusicKitAvailability(): MusicKitAvailability {
  const tokenEndpoint = import.meta.env.VITE_TOKEN_ENDPOINT?.trim() || '/token';
  return { configured: import.meta.env.VITE_ENABLE_LIVE_MUSICKIT === 'true', tokenEndpoint };
}

function loadMusicKit(): Promise<MusicKitStatic> {
  if (typeof document === 'undefined') return Promise.reject(new AppleAuthError('sdk-load', 'unsupported'));
  const browser = window as Window & { MusicKit?: MusicKitStatic };
  if (browser.MusicKit) return Promise.resolve(browser.MusicKit);
  if (loadingScript) return loadingScript;
  loadingScript = new Promise<MusicKitStatic>((resolve, reject) => {
    const src = failedScripts ? `${scriptUrl}?retry=${failedScripts}` : scriptUrl;
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    const script = existing ?? document.createElement('script');
    const stopTimer = startTimer(() => failed('timeout'), 10_000, { foreground: true });
    const onError = () => failed('script-error');
    function cleanup() {
      stopTimer();
      document.removeEventListener('musickitloaded', ready);
      script.removeEventListener('load', ready);
      script.removeEventListener('error', onError);
    }
    function ready() {
      if (!browser.MusicKit) return;
      cleanup();
      resolve(browser.MusicKit);
    }
    function failed(reason: 'timeout' | 'script-error') {
      cleanup();
      failedScripts++;
      if (!existing) script.remove();
      reject(new AppleAuthError('sdk-load', reason));
    }
    document.addEventListener('musickitloaded', ready);
    script.addEventListener('load', ready);
    script.addEventListener('error', onError);
    if (!existing) {
      script.src = src;
      script.async = true;
      document.head.append(script);
    }
  }).finally(() => {
    loadingScript = undefined;
  });
  return loadingScript;
}

export function fetchDeveloperToken(endpoint: string): Promise<DeveloperToken> {
  if (prepared?.endpoint === endpoint && prepared.expiresAt > Date.now()) {
    return Promise.resolve(prepared);
  }
  if (tokenRequest?.endpoint === endpoint) return tokenRequest.promise;
  const controller = new AbortController();
  const promise = withTimeout(requestDeveloperToken(endpoint, controller.signal), 10_000, () => {
    controller.abort();
    return new AppleAuthError('developer-token', 'timeout', controller.signal.reason);
  }, { foreground: true }).catch(error => {
    if (error instanceof AppleAuthError) throw error;
    throw new AppleAuthError('developer-token', 'network', error);
  }).finally(() => {
    if (tokenRequest?.promise === promise) tokenRequest = undefined;
  });
  tokenRequest = { endpoint, promise };
  return promise;
}

async function requestDeveloperToken(tokenEndpoint: string, signal: AbortSignal): Promise<DeveloperToken> {
  const response = await fetch(tokenEndpoint, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  });
  if (!response.ok) throw new AppleAuthError('developer-token', httpReason(response.status));
  const body = await response.json().catch(error => {
    if (error instanceof SyntaxError) throw new AppleAuthError('developer-token', 'invalid-response', error);
    throw error;
  });
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!token) throw new AppleAuthError('developer-token', 'invalid-response');
  const expiresInSeconds = Number(body.expiresIn);
  const ttlMs = Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
    ? (expiresInSeconds - Math.min(60, expiresInSeconds / 2)) * 1000
    : 11 * 60 * 60 * 1000;
  return { developerToken: token, expiresAt: Date.now() + ttlMs };
}

export async function prepareMusicKit(
  tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
): Promise<PreparedMusicKit> {
  if (prepared && prepared.endpoint === tokenEndpoint && prepared.expiresAt > Date.now()) {
    return prepared;
  }
  if (preparing?.endpoint === tokenEndpoint) return preparing.promise;
  const promise = Promise.all([fetchDeveloperToken(tokenEndpoint), loadMusicKit()]).then(async ([developer, kit]) => {
    const configured = await withTimeout(kit.configure({
      developerToken: developer.developerToken,
      app: { name: APP_TITLE, build: '1' },
    }), 10_000, () => new AppleAuthError('sdk-configure', 'timeout'), { foreground: true });
    const instance = configured ?? kit.getInstance?.();
    if (!instance) {
      throw new AppleAuthError('sdk-configure', 'no-instance');
    }
    const next = { endpoint: tokenEndpoint, ...developer, instance };
    if (preparing?.promise === promise) prepared = next;
    return next;
  }).catch(error => {
    const authError = error instanceof AppleAuthError
      ? error : new AppleAuthError('sdk-configure', musicKitReason(error), error);
    count({
      event: 'client_error', issue: 'musickit-init', ...authError.failure,
      ...diagnostics('musickit', authError.cause ?? error),
    });
    throw authError;
  }).finally(() => {
    if (preparing?.promise === promise) preparing = undefined;
  });
  preparing = { endpoint: tokenEndpoint, promise };
  return promise;
}

export interface AuthorizeOptions {
  onAuthMethod?: (method: AuthMethod, signals?: AuthSignals) => void;
  signal?: AbortSignal;
  onWaiting?: WaitingHandler;
  onTokenRetry?: () => void;
  forceReauth?: boolean;
  restoreOnly?: boolean;
}

function readSession() {
  return readStoredSession(rejectedUserTokens);
}

function authorizedUser(instance?: MusicKitInstance): SavedSession | undefined {
  if (!instance?.isAuthorized || pendingAccountCheck(instance)) return;
  if (!instance.musicUserToken?.trim() || rejectedUserTokens.has(instance.musicUserToken)) return;
  return {
    musicUserToken: instance.musicUserToken,
    storefront: instance.storefrontId || 'us',
    savedAt: Date.now(),
  };
}

async function resumeAccountCheck(
  instance: MusicKitInstance,
  checking: Promise<string | undefined>,
  { signal, onWaiting }: AuthorizeOptions,
) {
  const version = sessionVersion;
  const provisional = instance.musicUserToken;
  onWaiting?.({ kind: 'verifying' });
  try {
    const token = await withTimeout(checking, 15_000, () => new AppleAuthError('authorize', 'timeout'), {
      foreground: true, signal,
    });
    if (version !== sessionVersion || token !== instance.musicUserToken || (provisional && token !== provisional)) {
      throw new AppleAuthError('session', 'session-changed');
    }
    if (!token?.trim() || !instance.isAuthorized) throw new AppleAuthError('authorize', 'account-info');
    return token;
  } catch (error) {
    if (signal?.aborted) throw new AppleAuthError('authorize', 'cancelled');
    if (version !== sessionVersion) throw new AppleAuthError('session', 'session-changed');
    if (provisional && provisional === instance.musicUserToken) rejectedUserTokens.add(provisional);
    if (error instanceof AppleAuthError) throw error;
    throw new AppleAuthError('authorize', musicKitReason(error, 'authorized'), error);
  } finally {
    onWaiting?.(undefined);
  }
}

function freshSession(endpoint: string) {
  if (cachedSession?.endpoint === endpoint && cachedSession.expiresAt > Date.now()) {
    return cachedSession.session;
  }
}

function cacheSession(endpoint: string, developer: DeveloperToken, user: SavedSession) {
  const { musicUserToken, storefront, savedAt } = user;
  const session = { musicUserToken, storefront, developerToken: developer.developerToken };
  const expiresAt = Math.min(developer.expiresAt, savedAt + sessionLifetime);
  cachedSession = { session, endpoint, expiresAt };
  return session;
}

async function restoreSession(endpoint: string, user: SavedSession) {
  const version = sessionVersion;
  const developer = await fetchDeveloperToken(endpoint);
  if (version !== sessionVersion || rejectedUserTokens.has(user.musicUserToken)) {
    throw new AppleAuthError('session', 'session-changed');
  }
  return cacheSession(endpoint, developer, user);
}

export function hasSavedAppleSession(): boolean {
  return Boolean(cachedSession || authorizedUser(prepared?.instance) || readSession());
}

export async function tryRestoreAppleSession(
  tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
): Promise<MusicKitSession | null> {
  const cached = freshSession(tokenEndpoint);
  if (cached) return cached;
  try {
    let user = authorizedUser(prepared?.instance) ?? readSession();
    if (!user && preparing?.endpoint === tokenEndpoint) {
      const ready = await preparing.promise;
      if (ready === prepared) user = authorizedUser(ready.instance);
    }
    return user ? await restoreSession(tokenEndpoint, user) : null;
  } catch {
    return null;
  }
}

export async function disconnectAppleMusic(): Promise<void> {
  const instance = prepared?.instance;
  writeSession(null);
  clearInMemoryMusicTokens();
  try {
    await instance?.unauthorize?.();
  } catch {
    return;
  }
}

export function invalidateSavedAppleSession(): void {
  const token = cachedSession?.session.musicUserToken ?? readSession()?.musicUserToken;
  if (token) rejectedUserTokens.add(token);
  sessionVersion++;
  cachedSession = undefined;
  writeSession(null);
}

export function rejectAppleSession(session: MusicKitSession): MusicKitSession | null {
  const token = session.musicUserToken;
  const saved = readSession();
  rejectedUserTokens.add(token);
  if (saved?.musicUserToken === token) writeSession(null);
  if (cachedSession?.session.musicUserToken !== token) return null;
  const { endpoint } = cachedSession;
  sessionVersion++;
  cachedSession = undefined;
  if (saved && saved.musicUserToken !== token) return null;
  if (prepared?.endpoint !== endpoint || prepared.expiresAt <= Date.now()) return null;
  const replacement = authorizedUser(prepared.instance);
  if (!replacement) return null;
  writeSession(replacement);
  return cacheSession(endpoint, prepared, replacement);
}

export async function authorizeAppleMusic(
  tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
  options: AuthorizeOptions = {},
): Promise<MusicKitSession> {
  if (options.signal?.aborted) throw new AppleAuthError('authorize', 'cancelled');
  const version = sessionVersion;
  const retried = new Set<AuthFailure['auth_stage']>();
  const offline = () => globalThis.navigator?.onLine === false;
  async function withLoadRetry<T>(load: () => Promise<T>): Promise<T> {
    try {
      return await load();
    } catch (error) {
      if (!(error instanceof AppleAuthError)) throw error;
      const { auth_stage: stage, auth_reason: reason } = error.failure;
      if (!transientLoads[stage]?.includes(reason) || retried.has(stage) || options.restoreOnly
        || version !== sessionVersion || options.signal?.aborted || offline()) throw error;
      if (stage === 'developer-token' && reason === 'network') {
        await new Promise(resolve => setTimeout(resolve, 500));
        if (version !== sessionVersion) throw new AppleAuthError('session', 'session-changed');
        if (options.signal?.aborted) throw new AppleAuthError('authorize', 'cancelled');
        if (offline()) throw error;
      }
      retried.add(stage);
      if (stage === 'developer-token') options.onTokenRetry?.();
      return withLoadRetry(load);
    }
  }

  if (options.restoreOnly || !options.forceReauth) {
    const cached = freshSession(tokenEndpoint);
    const saved = cached ? undefined : readSession();
    if (cached || saved) options.onAuthMethod?.('restored');
    if (cached) return cached;
    if (saved) return withLoadRetry(() => restoreSession(tokenEndpoint, saved));
    if (options.restoreOnly) throw new AppleAuthError('session', 'session-changed');
  } else {
    options.onAuthMethod?.('reauth');
  }

  const ready =
    prepared && prepared.endpoint === tokenEndpoint && prepared.expiresAt > Date.now()
      ? prepared
      : await withLoadRetry(() => prepareMusicKit(tokenEndpoint));

  if (version !== sessionVersion) throw new AppleAuthError('session', 'session-changed');
  if (options.signal?.aborted) throw new AppleAuthError('authorize', 'cancelled');
  const { instance } = ready;
  const reconnect = !!instance.musicUserToken && rejectedUserTokens.has(instance.musicUserToken);
  const checking = !reconnect && pendingAccountCheck(instance);
  if (reconnect) {
    options.onAuthMethod?.('reauth');
    try {
      await withTimeout(instance.unauthorize?.(), 10_000, () => new AppleAuthError('authorize', 'timeout'));
    } catch (error) {
      if (error instanceof AppleAuthError) throw error;
      throw new AppleAuthError('authorize', musicKitReason(error), error);
    }
    if (version !== sessionVersion) throw new AppleAuthError('session', 'session-changed');
    if (instance.musicUserToken && rejectedUserTokens.has(instance.musicUserToken)) {
      options.onAuthMethod?.('reauth', { auth_credential: 'same' });
      throw new AppleAuthError('authorize', 'invalid-token');
    }
  }
  let musicUserToken = options.forceReauth ? undefined : authorizedUser(instance)?.musicUserToken;
  if (!options.forceReauth && (checking || musicUserToken)) options.onAuthMethod?.('restored');
  if (checking) {
    const verified = await resumeAccountCheck(instance, checking, options);
    if (!options.forceReauth) musicUserToken = verified;
  }
  if (!musicUserToken) {
    const previous = options.forceReauth ? instance.musicUserToken : undefined;
    const reauth = options.forceReauth || reconnect || rejectedUserTokens.size > 0;
    let signals: AuthSignals = {};
    try {
      musicUserToken = await waitForAuthorization(instance, {
        signal: options.signal,
        isCurrent: () => version === sessionVersion,
        onWaiting: options.onWaiting,
        onObserved: value => { signals = value; },
        readToken: () => {
          const token = authorizedUser(instance)?.musicUserToken;
          return token !== previous ? token : undefined;
        },
      });
    } finally {
      if (reauth && rejectedUserTokens.size && musicUserToken) {
        signals.auth_credential = rejectedUserTokens.has(musicUserToken) ? 'same' : 'different';
      }
      options.onAuthMethod?.(reauth ? 'reauth' : 'interactive', signals);
    }
  }

  if (options.signal?.aborted) throw new AppleAuthError('authorize', 'cancelled');
  if (typeof musicUserToken !== 'string' || !musicUserToken.trim()) {
    throw new AppleAuthError('authorize', 'missing-user-token');
  }

  if (version !== sessionVersion) throw new AppleAuthError('session', 'session-changed');
  if (rejectedUserTokens.has(musicUserToken)) throw new AppleAuthError('authorize', 'invalid-token');
  const user = {
    musicUserToken,
    storefront: instance.storefrontId || 'us',
    savedAt: Date.now(),
  };
  sessionVersion++;
  writeSession(user);
  return cacheSession(tokenEndpoint, ready, user);
}

export function resetAfterConnectionFailure(error: unknown) {
  if (error instanceof AppleAuthError && error.failure.auth_reason === 'session-changed') return;
  if (error instanceof AppleAuthError && error.failure.auth_stage === 'authorize'
    && error.failure.auth_reason !== 'invalid-token' && error.failure.auth_reason !== 'invalid-developer-token'
    && (!prepared?.instance.isAuthorized || pendingAccountCheck(prepared.instance))) return;
  resetMusicKit();
}

export function clearInMemoryMusicTokens(): void {
  rejectedUserTokens.clear();
  resetMusicKit();
}

function resetMusicKit(): void {
  sessionVersion++;
  cachedSession = undefined;
  prepared = undefined;
  preparing = undefined;
  tokenRequest = undefined;
}
