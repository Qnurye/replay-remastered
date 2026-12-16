export interface MusicKitSession {
  musicUserToken: string;
  developerToken: string;
  storefront: string;
}

export interface MusicKitAvailability {
  configured: boolean;
  tokenEndpoint: string;
}

interface MusicKit {
  configure(options: {
    developerToken: string;
    app: { name: string; build: string };
  }): Promise<{ authorize(): Promise<string>; storefrontId?: string }>;
}

const scriptUrl = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
let loading: Promise<MusicKit> | undefined;
let cached: { session: MusicKitSession; endpoint: string; expiresAt: number } | undefined;

export function getMusicKitAvailability(): MusicKitAvailability {
  const tokenEndpoint = import.meta.env.VITE_TOKEN_ENDPOINT?.trim() || '/token';
  return { configured: import.meta.env.VITE_ENABLE_LIVE_MUSICKIT === 'true', tokenEndpoint };
}

function loadMusicKit(): Promise<MusicKit> {
  if (typeof document === 'undefined') return Promise.reject(new Error('auth-unavailable'));
  const browser = window as Window & { MusicKit?: MusicKit };
  if (browser.MusicKit) return Promise.resolve(browser.MusicKit);
  if (loading) return loading;
  loading = new Promise<MusicKit>((resolve, reject) => {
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
      reject(new Error('auth-unavailable'));
    }
    document.addEventListener('musickitloaded', ready);
    script.addEventListener('load', ready);
    script.addEventListener('error', failed);
    if (!existing) {
      script.src = scriptUrl;
      script.async = true;
      document.head.append(script);
    }
  }).finally(() => { loading = undefined; });
  return loading;
}

export async function authorizeAppleMusic(
  tokenEndpoint = getMusicKitAvailability().tokenEndpoint,
): Promise<MusicKitSession> {
  if (cached?.endpoint === tokenEndpoint && cached.expiresAt > Date.now()) return cached.session;
  cached = undefined;
  const response = await fetch(tokenEndpoint, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('no-developer-token');
  const { token, expiresIn } = await response.json().catch(() => ({}));
  const expiresAt = Date.now() + (Number(expiresIn) - 60) * 1000;
  if (typeof token !== 'string' || !token) throw new Error('no-developer-token');
  const kit = await loadMusicKit();
  const music = await kit.configure({ developerToken: token, app: { name: 'Replay, Rewritten', build: '1' } });
  const musicUserToken = await music.authorize();
  if (!musicUserToken) throw new Error('auth-cancelled');
  const session = { developerToken: token, musicUserToken, storefront: music.storefrontId || 'us' };
  if (expiresAt > Date.now()) cached = { session, endpoint: tokenEndpoint, expiresAt };
  return session;
}

export function clearInMemoryMusicTokens(): void {
  cached = undefined;
}
