import { describe, expect, it } from 'vitest';
import { loadDemoScenario } from '../demo/datasets';
import { monthlyLeaders } from '../monthly-leaders';

const sample = loadDemoScenario('curator-2026');
if (sample.kind !== 'dataset') throw new Error(sample.kind);
const template = sample.dataset.songs[0];

function song(artistName: string, albumName: string, months: number[], albumId?: string) {
  return { ...template, artistName, albumName, albumId, history: { months, plays: 1, ms: months.reduce((a, b) => a + b) } };
}

describe('monthly listening leaders', () => {
  const tracks = [
    song('A', 'Solo', [80, 10]),
    song('B', 'Together', [55, 20], 'compilation'),
    song('C', 'Together', [50, 30], 'compilation'),
    song('B', 'Live', [40, 5]),
  ];
  it('totals artists and albums independently of the top song', () => {
    const [jan, feb, mar] = monthlyLeaders(tracks, [{ month: 1, topArtist: { id: 'local-month-artist-01', name: 'A' } }]);
    expect(jan).toEqual({ artist: 'B', album: 'Together' });
    expect(feb).toEqual({ artist: 'C', album: 'Together' });
    expect(mar).toEqual({ artist: undefined, album: undefined });
  });
  it('skips placeholder names without hiding known leaders', () => {
    const songs = [song('未知艺人', 'N/A', [100]), ...tracks];
    const [jan] = monthlyLeaders(songs, [{ month: 1, topArtist: { id: '1', name: 'Unknown Artist' } }]);
    expect(jan).toEqual({ artist: 'B', album: 'Together' });
  });
  it('keeps an Apple monthly winner and does not invent one from the song', () => {
    const months = monthlyLeaders([], [{ month: 3, topArtist: { id: 'a1', name: 'A' } }]);
    expect(months[2]).toEqual({ artist: 'A', album: undefined });
    expect(months[0].artist).toBeUndefined();
  });
});
