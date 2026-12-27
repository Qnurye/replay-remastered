import { withTimeout } from '../../timeout';

export const movieConfig = {
  codec: 'avc1.42001f',
  width: 720,
  height: 900,
  framerate: 30,
  bitrate: 4_500_000,
};

export async function supportsMovie(signal: AbortSignal) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return false;
  try {
    const support = await withTimeout(VideoEncoder.isConfigSupported(movieConfig), 2500, undefined, { signal });
    return support.supported === true;
  } catch {
    return false;
  }
}
