import { storedRibbon, type RibbonCover } from '../landing/ribbon-artwork';

export const sessionKey = 'replay-rewritten:apple-music-session:v1';
export const sessionLifetime = 30 * 24 * 60 * 60 * 1000;

export interface SavedSession {
  musicUserToken: string;
  storefront: string;
  savedAt: number;
  ribbon?: RibbonCover[];
}

export function writeSession(session: SavedSession | null) {
  if (typeof window === 'undefined') return;
  try {
    if (session) window.localStorage.setItem(sessionKey, JSON.stringify(session));
    else window.localStorage.removeItem(sessionKey);
  } catch {
    return;
  }
}

export function readSession(rejected?: ReadonlySet<string>): SavedSession | undefined {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(sessionKey);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<SavedSession> | null;
    if (
      typeof saved?.musicUserToken === 'string' && saved.musicUserToken.trim() &&
      !rejected?.has(saved.musicUserToken) &&
      typeof saved.storefront === 'string' && saved.storefront.trim() &&
      typeof saved.savedAt === 'number' && saved.savedAt <= Date.now() &&
      saved.savedAt + sessionLifetime > Date.now()
    ) {
      return {
        musicUserToken: saved.musicUserToken,
        storefront: saved.storefront,
        savedAt: saved.savedAt,
        ribbon: saved.ribbon,
      };
    }
  } catch {
    return;
  }
  writeSession(null);
}

export function landingSession() {
  const session = readSession();
  return { connected: !!session, covers: storedRibbon(session?.ribbon) };
}

export function rememberCovers(user: Pick<SavedSession, 'musicUserToken' | 'storefront'>, covers: RibbonCover[]) {
  const session = readSession();
  if (!session || session.musicUserToken !== user.musicUserToken || session.storefront !== user.storefront) return;
  const ribbon = storedRibbon(covers);
  writeSession({ ...session, ribbon: ribbon.length ? ribbon : undefined });
}
