import { describe, expect, it } from 'vitest';
import { buildReplayReport } from '../../../analytics';
import { loadDemoScenario } from '../../../demo/datasets';
import { eraCoverMotion, eraFocus } from '../../../motion/era-focus';

const jazz = loadDemoScenario('jazz');
if (jazz.kind !== 'dataset') throw new Error('Missing jazz chart');
const report = buildReplayReport(jazz.dataset);
const { buckets } = report.releaseEra;
const first = report.topSong;
const last = buckets[buckets.length - 1];
const other = buckets.find(bucket => bucket.year !== first.releaseYear && bucket.year !== last.year)!;

describe('listening age timeline', () => {
  it('keeps the live song on top when a touch ends and the timeline loupe closes', () => {
    const drag = eraFocus(buckets, first, null, last.year, true);
    const released = eraFocus(buckets, first, last.year, null, true);
    expect(drag.live).toBe(last.topSong);
    expect(released.live).toBeUndefined();
    expect(released.pinned).toBe(drag.live);
    expect(released.song).toBe(drag.song);
    expect(released.bucket).toBe(last);
    expect(released.homeYear).toBe(first.releaseYear);
  });

  it('previews a desktop thumbnail independently and hands it to the deck on selection', () => {
    const hover = eraFocus(buckets, first, other.year, last.year, false);
    expect(hover.bucket).toBe(last);
    expect(hover.song).toBe(other.topSong);
    const selected = eraFocus(buckets, first, last.year, null, false);
    expect(selected.pinned).toBe(last.topSong);
    expect(selected.song.artwork).toBe(last.topSong.artwork);
  });

  it('restores the previous pick on cancellation and the tab on reselection', () => {
    expect(eraFocus(buckets, first, other.year, last.year, true).song).toBe(last.topSong);
    expect(eraFocus(buckets, first, other.year, null, true).song).toBe(other.topSong);
    expect(eraFocus(buckets, first, null, null, true).song).toBe(first);
  });

  it('restores the exact tab song even when the year is led by a different album', () => {
    const representative = { ...other.topSong, releaseYear: last.year };
    const focus = eraFocus(buckets, representative, null, null, true);
    expect(focus.bucket).toBe(last);
    expect(focus.song).toBe(representative);
    expect(focus.pinned).toBeUndefined();
    expect(eraFocus(buckets, representative, last.year, null, true).pinned).toBe(last.topSong);
  });

  it('does not stack another copy of the front track', () => {
    const focus = eraFocus(buckets, first, first.releaseYear, null, true);
    expect(focus.song).toBe(first);
    expect(focus.pinned).toBeUndefined();
  });

  it('ignores a stale selection after the underlying chart changes', () => {
    const focus = eraFocus([other], first, last.year, last.year, true);
    expect(focus.homeYear).toBe(other.year);
    expect(focus.song).toBe(first);
    expect(eraFocus([], first, last.year, null, false).bucket).toBeUndefined();
  });
});

describe('year cover handoff', () => {
  const deck = { left: 50, top: 100, width: 200, height: 200 };
  const thumbnail = { left: 310, top: 410, width: 80, height: 80 };

  it('starts at the visible thumbnail and ends precisely on the stack', () => {
    const motion = eraCoverMotion(deck, thumbnail);
    expect(motion.css?.(0, 1)).toContain('translate3d(200px, 250px, 0) scale(0.4)');
    expect(motion.css?.(1, 0)).toContain('translate3d(0px, 0px, 0) scale(1)');
  });

  it('returns from the current position if interrupted before landing', () => {
    const motion = eraCoverMotion(deck, thumbnail, { left: 200, top: 250, width: 100, height: 100 });
    expect(motion.css?.(1, 0)).toContain('translate3d(100px, 100px, 0) scale(0.5)');
    expect(motion.css?.(0, 1)).toContain('opacity: 0');
  });

  it('skips a missing origin and uses a shorter settle for a full-size preview', () => {
    expect(eraCoverMotion(deck, { ...thumbnail, width: 0 }).duration).toBe(0);
    expect(eraCoverMotion(deck, deck).duration).toBeLessThan(eraCoverMotion(deck, thumbnail).duration);
  });
});
