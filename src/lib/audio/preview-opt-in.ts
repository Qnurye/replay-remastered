import type { RankedSong, ReplayReport } from '../types';

export function reportPreview(report: ReplayReport, connected: boolean, focused?: RankedSong) {
  if (connected && report.source !== 'demo' && focused?.previewUrl) return focused;
}
