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

interface PreparedMusicKit {
  endpoint: string;
  developerToken: string;
  expiresAt: number;
  instance: MusicKitInstance;
}

const scriptUrl = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
let loadingScript: Promise<MusicKitStatic> | undefined;
let prepared: PreparedMusicKit | undefined;
let preparing: Promise<PreparedMusicKit> | undefined;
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

async function fetchDeveloperToken(tokenEndpoint: string): Promise<{ token: string; expiresAt: number }> {
  const response = await fetch(tokenEndpoint, {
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
  const ttlMs = Number.isFinite(expiresInSeconds) && expiresInSeconds > 120
    ? (expiresInSeconds - 60) * 1000
    : 11 * 60 * 60 * 1000;
  return { token, expiresAt: Date.now() + ttlMs };
}

export async function prepareMusicKit(
  tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
): Promise<PreparedMusicKit> {
  if (prepared && prepared.endpoint === tokenEndpoint && prepared.expiresAt > Date.now()) {
    return prepared;
  }
  if (preparing) {
    return preparing;
  }
  preparing = (async () => {
    const [{ token, expiresAt }, kit] = await Promise.all([
      fetchDeveloperToken(tokenEndpoint),
      loadMusicKit(),
    ]);
    const configured = await kit.configure({
      developerToken: token,
      app: { name: 'Replay, Rewritten', build: '1' },
    });
    const instance = configured ?? kit.getInstance?.();
    if (!instance) {
      throw new Error('auth-unavailable: MusicKit 初始化失败');
    }
    const next: PreparedMusicKit = {
      endpoint: tokenEndpoint,
      developerToken: token,
      expiresAt,
      instance,
    };
    prepared = next;
    return next;
  })().finally(() => {
    preparing = undefined;
  });
  return preparing;
}

export interface AuthorizeOptions {
  forceReauth?: boolean;
}

export function hasSavedAppleSession(): boolean {
  return false;
}

export async function tryRestoreAppleSession(
  _tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
): Promise<MusicKitSession | null> {
  return null;
}

export async function disconnectAppleMusic(): Promise<void> {
  clearInMemoryMusicTokens();
}

export function invalidateSavedAppleSession(): void {
  clearInMemoryMusicTokens();
}

export async function authorizeAppleMusic(
  tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
  _options: AuthorizeOptions = {},
): Promise<MusicKitSession> {
  if (cachedSession?.endpoint === tokenEndpoint && cachedSession.expiresAt > Date.now()) {
    return cachedSession.session;
  }
  cachedSession = undefined;

  const ready =
    prepared && prepared.endpoint === tokenEndpoint && prepared.expiresAt > Date.now()
      ? prepared
      : await prepareMusicKit(tokenEndpoint);

  let musicUserToken = ready.instance.isAuthorized ? ready.instance.musicUserToken : undefined;
  if (!musicUserToken) {
    try {
      musicUserToken = await ready.instance.authorize();
    } catch (error) {
      const detail = describeMusicKitError(error);
      if (/cancel|closed|abort|USER_CANCELLED/i.test(detail)) {
        throw new Error(`auth-cancelled: ${detail}`);
      }
      if (/popup|blocked|window/i.test(detail)) {
        throw new Error(`auth-unavailable: 浏览器拦截了 Apple 授权弹窗，请允许弹出窗口后重试（${detail}）`);
      }
      throw new Error(`auth-unavailable: Apple Music 授权失败（${detail}）`);
    }
  }

  if (!musicUserToken) {
    throw new Error('auth-cancelled: 未获取到 Music User Token，授权窗口可能已关闭');
  }

  const session: MusicKitSession = {
    developerToken: ready.developerToken,
    musicUserToken,
    storefront: ready.instance.storefrontId || 'us',
  };
  if (ready.expiresAt > Date.now()) {
    cachedSession = { session, endpoint: tokenEndpoint, expiresAt: ready.expiresAt };
  }
  return session;
}

export function clearInMemoryMusicTokens(): void {
  cachedSession = undefined;
  prepared = undefined;
}
