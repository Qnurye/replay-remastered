export interface MusicKitSession {
  musicUserToken: string;
  developerToken: string;
  storefront: string;
}

export interface MusicKitAvailability {
  configured: boolean;
  tokenEndpoint: string;
}

export function getMusicKitAvailability(): MusicKitAvailability {
  const tokenEndpoint =
    (import.meta.env.VITE_TOKEN_ENDPOINT as string | undefined)?.trim() || '/token';
  const configured = Boolean(
    (import.meta.env.VITE_ENABLE_LIVE_MUSICKIT as string | undefined) === 'true',
  );
  return { configured, tokenEndpoint };
}

export async function authorizeAppleMusic(_tokenEndpoint?: string): Promise<MusicKitSession> {
  throw new Error('MusicKit adapter stub');
}

export function clearInMemoryMusicTokens(): void {}
