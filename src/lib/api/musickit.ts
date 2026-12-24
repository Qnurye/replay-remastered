import { count } from '../count';
import { diagnostics } from '../diagnostics';
import type { AuthMethod } from '../metrics';
import type { AuthSignals } from '../metric-fields';
import { APP_TITLE } from '../season';
import { withTimeout } from '../timeout';
import { AppleAuthError, httpReason, musicKitReason } from './auth-failure';
import type { AuthorizationInstance } from './authorization-observer';
import { waitForAuthorization, type WaitingHandler } from './authorization-wait';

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
let prepared: PreparedMusicKit | undefined;
let preparing: { endpoint: string; promise: Promise<PreparedMusicKit> } | undefined;
let tokenRequest: { endpoint: string; promise: Promise<DeveloperToken> } | undefined;
let sessionVersion = 0;
let cachedSession: { session: MusicKitSession; endpoint: string; expiresAt: number } | undefined;
const rejectedUserTokens = new Set<string>();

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
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`);
    const script = existing ?? document.createElement('script');
    const timeout = window.setTimeout(() => failed('timeout'), 10000);
    const onError = () => failed('script-error');
    function cleanup() {
      window.clearTimeout(timeout);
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
      if (!existing) script.remove();
      reject(new AppleAuthError('sdk-load', reason));
    }
    document.addEventListener('musickitloaded', ready);
    script.addEventListener('load', ready);
    script.addEventListener('error', onError);
    if (!existing) {
      script.src = scriptUrl;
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
  const timeout = setTimeout(() => controller.abort(), 10000);
  const promise = requestDeveloperToken(endpoint, controller.signal).catch(error => {
    if (error instanceof AppleAuthError) throw error;
    throw new AppleAuthError('developer-token', controller.signal.aborted ? 'timeout' : 'network', error);
  }).finally(() => {
    clearTimeout(timeout);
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
    }), 10_000, () => new AppleAuthError('sdk-configure', 'timeout'));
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

const sessionKey = 'replay-rewritten:apple-music-session:v1';
const sessionLifetime = 30 * 24 * 60 * 60 * 1000;

interface SavedSession {
  musicUserToken: string;
  storefront: string;
  savedAt: number;
}

function writeSession(session: SavedSession | null) {
  if (typeof window === 'undefined') return;
  try {
    if (session) window.localStorage.setItem(sessionKey, JSON.stringify(session));
    else window.localStorage.removeItem(sessionKey);
  } catch {
    return;
  }
}

function readSession(): SavedSession | undefined {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(sessionKey);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<SavedSession> | null;
    if (
      typeof saved?.musicUserToken === 'string' && saved.musicUserToken.trim() &&
      !rejectedUserTokens.has(saved.musicUserToken) &&
      typeof saved.storefront === 'string' && saved.storefront.trim() &&
      typeof saved.savedAt === 'number' && saved.savedAt <= Date.now() &&
      saved.savedAt + sessionLifetime > Date.now()
    ) {
      return { musicUserToken: saved.musicUserToken, storefront: saved.storefront, savedAt: saved.savedAt };
    }
  } catch {
    return;
  }
  writeSession(null);
}

function authorizedUser(instance?: MusicKitInstance): SavedSession | undefined {
  if (!instance?.isAuthorized || !instance.musicUserToken?.trim() || rejectedUserTokens.has(instance.musicUserToken)) return;
  return {
    musicUserToken: instance.musicUserToken,
    storefront: instance.storefrontId || 'us',
    savedAt: Date.now(),
  };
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
  async function withTokenRetry<T>(load: () => Promise<T>) {
    try {
      return await load();
    } catch (error) {
      if (!(error instanceof AppleAuthError) || error.failure.auth_stage !== 'developer-token'
        || !['timeout', 'network'].includes(error.failure.auth_reason) || options.restoreOnly
        || version !== sessionVersion || options.signal?.aborted || globalThis.navigator?.onLine === false) throw error;
      options.onTokenRetry?.();
      return load();
    }
  }

  if (options.restoreOnly || !options.forceReauth) {
    const cached = freshSession(tokenEndpoint);
    const saved = cached ? undefined : readSession();
    if (cached || saved) options.onAuthMethod?.('restored');
    if (cached) return cached;
    if (saved) return withTokenRetry(() => restoreSession(tokenEndpoint, saved));
    if (options.restoreOnly) throw new AppleAuthError('session', 'session-changed');
  } else {
    options.onAuthMethod?.('reauth');
  }

  const ready =
    prepared && prepared.endpoint === tokenEndpoint && prepared.expiresAt > Date.now()
      ? prepared
      : await withTokenRetry(() => prepareMusicKit(tokenEndpoint));

  if (version !== sessionVersion) throw new AppleAuthError('session', 'session-changed');
  if (options.signal?.aborted) throw new AppleAuthError('authorize', 'cancelled');
  const { instance } = ready;
  const reconnect = !!instance.musicUserToken && rejectedUserTokens.has(instance.musicUserToken);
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
  if (musicUserToken) {
    options.onAuthMethod?.('restored');
  } else {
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
    && error.failure.auth_reason !== 'invalid-token' && !prepared?.instance.isAuthorized) return;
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
