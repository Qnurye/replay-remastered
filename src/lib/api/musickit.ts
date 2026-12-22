import { count } from '../count';
import { diagnostics } from '../diagnostics';
import type { AuthMethod } from '../metrics';
import { APP_TITLE } from '../season';

export interface MusicKitSession {
  musicUserToken: string;
  developerToken: string;
  storefront: string;
}

export interface MusicKitAvailability {
  configured: boolean;
  tokenEndpoint: string;
}

interface MusicKitInstance {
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

export function getMusicKitAvailability(): MusicKitAvailability {
  const tokenEndpoint = import.meta.env.VITE_TOKEN_ENDPOINT?.trim() || '/token';
  return { configured: import.meta.env.VITE_ENABLE_LIVE_MUSICKIT === 'true', tokenEndpoint };
}

export function describeMusicKitError(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const parts = [record.errorCode, record.code, record.name, record.description, record.message]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
    if (parts.length > 0) {
      return [...new Set(parts)].join(': ');
    }
  }
  return 'MusicKit 授权未返回有效结果';
}

export function musicKitFailure(error: unknown) {
  const message = describeMusicKitError(error);
  if (/no-developer-token/i.test(message)) return 'no-developer-token';
  if (/cancel|abort|denied|closed|拒绝|取消/i.test(message)) return 'auth-cancelled';
  if (/auth-unavailable|musickit|popup|configure|unavailable|授权失败|不可用/i.test(message)) return 'auth-unavailable';
  return 'network';
}

function loadMusicKit(): Promise<MusicKitStatic> {
  if (typeof document === 'undefined') return Promise.reject(new Error('auth-unavailable'));
  const browser = window as Window & { MusicKit?: MusicKitStatic };
  if (browser.MusicKit) return Promise.resolve(browser.MusicKit);
  if (loadingScript) return loadingScript;
  loadingScript = new Promise<MusicKitStatic>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`);
    const script = existing ?? document.createElement('script');
    const timeout = window.setTimeout(failed, 10000);
    function cleanup() {
      window.clearTimeout(timeout);
      document.removeEventListener('musickitloaded', ready);
      script.removeEventListener('load', ready);
      script.removeEventListener('error', failed);
    }
    function ready() {
      if (!browser.MusicKit) return;
      cleanup();
      resolve(browser.MusicKit);
    }
    function failed() {
      cleanup();
      if (!existing) script.remove();
      reject(new Error('auth-unavailable: 无法加载 Apple MusicKit JS 脚本'));
    }
    document.addEventListener('musickitloaded', ready);
    script.addEventListener('load', ready);
    script.addEventListener('error', failed);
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
  const promise = requestDeveloperToken(endpoint, controller.signal).finally(() => {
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
  if (!response.ok) {
    throw new Error(`no-developer-token: /token 返回 HTTP ${response.status}`);
  }
  const body = (await response.json().catch(() => ({}))) as { token?: unknown; expiresIn?: unknown };
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token) {
    throw new Error('no-developer-token: /token 响应缺少 token');
  }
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
    const configured = await kit.configure({
      developerToken: developer.developerToken,
      app: { name: APP_TITLE, build: '1' },
    });
    const instance = configured ?? kit.getInstance?.();
    if (!instance) {
      throw new Error('auth-unavailable: MusicKit 初始化失败');
    }
    const next = { endpoint: tokenEndpoint, ...developer, instance };
    if (preparing?.promise === promise) prepared = next;
    return next;
  }).catch(error => {
    count({ event: 'client_error', issue: 'musickit-init', ...diagnostics('musickit', error) });
    throw error;
  }).finally(() => {
    if (preparing?.promise === promise) preparing = undefined;
  });
  preparing = { endpoint: tokenEndpoint, promise };
  return promise;
}

export class PopupBlockedError extends Error {}

export interface AuthorizeOptions {
  onAuthMethod?: (method: AuthMethod) => void;
  forceReauth?: boolean;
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
  if (!instance?.isAuthorized || !instance.musicUserToken) return;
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
  if (version !== sessionVersion) throw new Error('auth-cancelled');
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
  try {
    await prepared?.instance.unauthorize?.();
  } catch {
    return;
  } finally {
    writeSession(null);
    clearInMemoryMusicTokens();
  }
}

export function invalidateSavedAppleSession(): void {
  sessionVersion++;
  cachedSession = undefined;
  writeSession(null);
}

export async function authorizeAppleMusic(
  tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
  options: AuthorizeOptions = {},
): Promise<MusicKitSession> {
  if (!options.forceReauth) {
    const cached = freshSession(tokenEndpoint);
    const saved = cached ? undefined : readSession();
    if (cached || saved) options.onAuthMethod?.('restored');
    if (cached) return cached;
    if (saved) return restoreSession(tokenEndpoint, saved);
  } else {
    options.onAuthMethod?.('reauth');
  }

  const version = sessionVersion;
  const ready =
    prepared && prepared.endpoint === tokenEndpoint && prepared.expiresAt > Date.now()
      ? prepared
      : await prepareMusicKit(tokenEndpoint);

  if (version !== sessionVersion) throw new Error('auth-cancelled');
  let musicUserToken = options.forceReauth ? undefined : authorizedUser(ready.instance)?.musicUserToken;
  if (!options.forceReauth) options.onAuthMethod?.(musicUserToken ? 'restored' : 'interactive');
  if (!musicUserToken) {
    try {
      musicUserToken = await ready.instance.authorize();
    } catch (error) {
      const detail = describeMusicKitError(error);
      if (/cancel|closed|abort|USER_CANCELLED/i.test(detail)) {
        throw new Error(`auth-cancelled: ${detail}`);
      }
      if (/popup|blocked|window/i.test(detail)) {
        throw new PopupBlockedError(`auth-unavailable: 浏览器拦截了 Apple 授权弹窗，请允许弹出窗口后重试（${detail}）`);
      }
      throw new Error(`auth-unavailable: Apple Music 授权失败（${detail}）`);
    }
  }

  if (!musicUserToken) {
    throw new Error('auth-cancelled: 未获取到 Music User Token，授权窗口可能已关闭');
  }

  if (version !== sessionVersion) throw new Error('auth-cancelled');
  const user = {
    musicUserToken,
    storefront: ready.instance.storefrontId || 'us',
    savedAt: Date.now(),
  };
  writeSession(user);
  return cacheSession(tokenEndpoint, ready, user);
}

export function clearInMemoryMusicTokens(): void {
  sessionVersion++;
  cachedSession = undefined;
  prepared = undefined;
  preparing = undefined;
  tokenRequest = undefined;
}
