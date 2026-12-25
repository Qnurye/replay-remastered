import type { RankedSong, ReplayReport } from '../types';
import { isPlaybackEngaged, type PreviewPlayerController } from './preview-player';

export function reportPreview(report: ReplayReport, connected: boolean, focused?: RankedSong | null) {
  if (!connected || report.source === 'demo' || focused === null) return;
  if (focused) return focused.previewUrl ? focused : undefined;
  return report.portrait.tracks.find(song => song.previewUrl);
}

export function watchPreview(player: PreviewPlayerController, update: (engaged: boolean) => void) {
  let last: boolean | undefined;
  return player.subscribe(snapshot => {
    const engaged = isPlaybackEngaged(snapshot);
    if (engaged === last) return;
    last = engaged;
    update(engaged);
  });
}
