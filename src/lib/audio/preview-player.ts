import type { PreviewPlayerSnapshot, RankedSong } from '../types';

export interface PreviewPlayerController {
  subscribe: (listener: (snapshot: PreviewPlayerSnapshot) => void) => () => void;
  toggle: (song: RankedSong) => Promise<void>;
  stop: () => void;
  seek: (seconds: number) => void;
  destroy: () => void;
}

export function createPreviewPlayer(): PreviewPlayerController {
  const snapshot: PreviewPlayerSnapshot = {
    activeSongId: null,
    isPlaying: false,
    currentTime: 0,
    duration: 30,
    mode: 'idle',
  };

  return {
    subscribe(listener) {
      listener(snapshot);
      return () => {};
    },
    async toggle() {},
    stop() {},
    seek() {},
    destroy() {},
  };
}
