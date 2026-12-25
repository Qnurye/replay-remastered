import { expect, it, vi } from 'vitest';
import { reportPreview, watchPreview } from '../audio/preview-opt-in';
import type { PreviewPlayerController } from '../audio/preview-player';
import type { PreviewPlayerSnapshot, RankedSong, ReplayReport } from '../types';

const intro = { id: 'first', previewUrl: 'preview:first' } as RankedSong;
const selection = { id: 'chosen', previewUrl: 'preview:chosen' } as RankedSong;
const silent = { id: 'silent' } as RankedSong;
const report = { source: 'apple-music', portrait: { tracks: [silent, intro, selection] } } as ReplayReport;

it('previews the same record that is on screen, without substituting another artist', () => {
  expect(reportPreview(report, true, selection)).toBe(selection);
  expect(reportPreview(report, true, silent)).toBeUndefined();
  expect(reportPreview(report, true, null)).toBeUndefined();
  expect(reportPreview(report, true)).toBe(intro);
});

it('offers no automatic preview for an unconnected library or sample data', () => {
  expect(reportPreview(report, false, selection)).toBeUndefined();
  expect(reportPreview({ ...report, source: 'demo' }, true, selection)).toBeUndefined();
  expect(reportPreview({ ...report, source: 'local' }, false)).toBeUndefined();
});

it('tracks loading, pause, resume and end without starting audio or repeating progress updates', () => {
  const update = vi.fn();
  const unsubscribe = vi.fn();
  let emit!: (value: PreviewPlayerSnapshot) => void;
  const idle: PreviewPlayerSnapshot = {
    activeSongId: null, isPlaying: false, currentTime: 0, duration: 30, mode: 'idle', amplitude: 0,
  };
  const player: PreviewPlayerController = {
    subscribe(notify) {
      emit = notify;
      emit(idle);
      return unsubscribe;
    },
    stop: vi.fn(), toggle: vi.fn(), seek: vi.fn(), destroy: vi.fn(),
  };
  const close = watchPreview(player, update);
  const playing = { ...idle, activeSongId: 'first', mode: 'audio' as const, isPlaying: true };
  emit({ ...idle, activeSongId: 'first' });
  emit(playing);
  emit({ ...playing, currentTime: 1 });
  emit({ ...playing, isPlaying: false });
  emit(playing);
  emit(idle);
  emit({ ...idle, activeSongId: 'chosen' });
  emit(idle);
  expect(update.mock.calls.flat()).toEqual([false, true, false, true, false, true, false]);
  expect(player.toggle).not.toHaveBeenCalled();
  expect(player.stop).not.toHaveBeenCalled();
  close();
  expect(unsubscribe).toHaveBeenCalledOnce();
});
