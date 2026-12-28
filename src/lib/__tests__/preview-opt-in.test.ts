import { expect, it, onTestFinished, vi } from 'vitest';
import { reportPreview } from '../audio/preview-opt-in';
import { createPreviewPlayer, IDLE_PREVIEW } from '../audio/preview-player';
import type { RankedSong, ReplayReport } from '../types';

const intro = { id: 'first', previewUrl: 'preview:first' } as RankedSong;
const selection = { id: 'chosen', previewUrl: 'preview:chosen' } as RankedSong;
const silent = { id: 'silent' } as RankedSong;
const report = { source: 'apple-music', portrait: { tracks: [silent, intro, selection] } } as ReplayReport;

it('never substitutes a different song when focus is missing or has no preview', () => {
  expect(reportPreview(report, true, selection)).toBe(selection);
  expect(reportPreview(report, true, silent)).toBeUndefined();
  expect(reportPreview(report, true)).toBeUndefined();
});

it('offers no automatic preview for an unconnected library or sample data', () => {
  expect(reportPreview(report, false, selection)).toBeUndefined();
  expect(reportPreview({ ...report, source: 'demo' }, true, selection)).toBeUndefined();
  expect(reportPreview({ ...report, source: 'local' }, false, selection)).toBeUndefined();
});

function setup() {
  const starts: { src: string; muted: boolean }[] = [];
  class Audio extends EventTarget {
    currentTime = 0;
    muted = false;
    src = '';
    ended = false;
    pause = vi.fn();
    load() { this.currentTime = 0; }
    removeAttribute() { this.src = ''; }
    async play() {
      starts.push({ src: this.src, muted: this.muted });
      this.dispatchEvent(new Event('loadedmetadata'));
    }
  }
  const audio = new Audio();
  vi.stubGlobal('window', { Audio: class { constructor() { return audio; } } });
  const player = createPreviewPlayer();
  let snapshot = IDLE_PREVIEW;
  player.subscribe(next => (snapshot = next));
  onTestFinished(() => {
    player.destroy();
    vi.unstubAllGlobals();
  });
  return { player, audio, starts, latest: () => snapshot };
}

it('starts the transport muted and changes sound without reloading or losing the playhead', async () => {
  const { player, audio, starts, latest } = setup();
  await player.follow(intro);
  expect(starts).toEqual([]);
  await player.toggle(intro);
  player.seek(12);
  expect(starts).toEqual([{ src: intro.previewUrl, muted: true }]);
  for (const muted of [false, true, false]) {
    await player.toggleSound(intro);
    expect(audio.muted).toBe(muted);
    expect(latest()).toMatchObject({ muted, isPlaying: true, currentTime: 12 });
  }
  expect(audio.pause).not.toHaveBeenCalled();
  expect(starts).toHaveLength(1);
});

it('starts from idle, respects an explicit pause across focus changes and resumes on the sound button', async () => {
  const { player, audio, starts, latest } = setup();
  await player.toggleSound(intro);
  player.seek(7);
  await player.toggle(intro);
  await player.follow(selection);
  expect(latest()).toMatchObject({ isPlaying: false, currentTime: 7, activeSongId: intro.id });
  expect(starts).toHaveLength(1);
  await player.toggleSound(intro);
  expect(audio.currentTime).toBe(7);
  expect(latest()).toMatchObject({ isPlaying: true, muted: false });
  await player.toggleSound(intro);
  await player.toggle(intro);
  await player.toggleSound(selection);
  expect(latest()).toMatchObject({ activeSongId: selection.id, currentTime: 0, muted: false, isPlaying: true });
});

it('follows a selection once, skips gaps and resets sound on leaving the report', async () => {
  const { player, audio, starts, latest } = setup();
  await player.toggleSound(intro);
  await player.follow({ ...intro });
  await player.follow(selection);
  expect(starts).toEqual([intro, selection].map(song => ({ src: song.previewUrl, muted: false })));
  await player.follow(silent);
  expect(audio.src).toBe('');
  expect(latest()).toMatchObject({ activeSongId: null, isPlaying: false });
  await player.follow(intro);
  expect(audio.src).toBe(intro.previewUrl);
  expect(audio.muted).toBe(false);
  player.stop();
  await player.follow(selection);
  expect(latest()).toEqual(IDLE_PREVIEW);
  await player.toggle(selection);
  expect(audio.muted).toBe(true);
});

it('allows a completed clip to replay on request without looping it', async () => {
  const { player, audio, starts, latest } = setup();
  await player.toggleSound(intro);
  audio.ended = true;
  audio.dispatchEvent(new Event('ended'));
  expect(latest().isPlaying).toBe(false);
  expect(starts).toHaveLength(1);
  await player.toggleSound(intro);
  expect(starts).toHaveLength(2);
  expect(latest()).toMatchObject({ isPlaying: true, muted: false, currentTime: 0 });
});
