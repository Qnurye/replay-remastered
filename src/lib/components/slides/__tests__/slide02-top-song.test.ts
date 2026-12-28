import { render } from 'svelte/server';
import { afterEach, expect, it } from 'vitest';
import { buildReplayReport } from '../../../analytics';
import type { PreviewPlayerController } from '../../../audio/preview-player';
import { loadDemoScenario } from '../../../demo/datasets';
import { LOCALE_LIST, setLocale, t } from '../../../i18n';
import { topSongNote } from '../../../i18n/song-note';
import type { ReplayReport } from '../../../types';
import Slide from '../Slide02TopSong.svelte';

const player: PreviewPlayerController = {
  subscribe: () => () => {}, toggle: async () => {}, stop() {}, seek() {}, destroy() {},
};

function fixture() {
  const demo = loadDemoScenario('curator-2026');
  if (demo.kind !== 'dataset') throw new Error(demo.kind);
  return buildReplayReport(structuredClone(demo.dataset), undefined, 'zh');
}

function tripleWinner() {
  const report = fixture();
  const [song] = report.portrait.tracks;
  const [album] = report.artistsAndAlbums.albums;
  song.artistName = 'Winner';
  song.name = 'Winning Song';
  song.albumName = 'Winning Album';
  song.appleMusicUrl = 'https://music.apple.com/us/song/1';
  album.appleMusicUrl = 'https://music.apple.com/us/album/2';
  report.portrait.lead.tripleFirst = true;
  return report;
}

const text = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '\n')
  .split('\n').map(line => line.trim()).filter(Boolean);
const show = (report: ReplayReport) => render(Slide, { props: { report, player } }).body;

afterEach(() => setLocale('zh'));

it.each(LOCALE_LIST)('reads as rank, linked song, artist, cover and note in $value', ({ value: locale }) => {
  setLocale(locale);
  const report = fixture();
  const [song] = report.portrait.tracks;
  song.appleMusicUrl = 'https://music.apple.com/us/song/1';
  const body = show(report);
  const [, header] = /<header[^>]*>([\s\S]*?)<\/header>/.exec(body)!;
  expect(text(header)).toEqual([t('slide02.topSong'), song.name, song.artistName]);
  expect(header).toMatch(/<p class="[^"]*\breport-lead\b/);
  expect(header).toMatch(/<h1 class="[^"]*\breport-result\b/);
  expect(header).toMatch(/<h1[\s\S]*<a [^>]*data-action="song-link"[^>]*href="https:\/\/music\.apple\.com\/us\/song\/1"/);
  expect(body.match(/data-action="song-link"/g)).toHaveLength(1);
  expect(body.indexOf('</header>')).toBeLessThan(body.indexOf('<figure'));
  const [, note] = body.split('</figure>');
  expect(text(note).join('')).toBe(topSongNote(report, song, locale));
});

it.each(LOCALE_LIST)('pairs each chart with its own winner for a triple first in $value', ({ value: locale }) => {
  setLocale(locale);
  const body = show(tripleWinner());
  const [, header] = /<header[^>]*>([\s\S]*?)<\/header>/.exec(body)!;
  expect(text(header)).toEqual([
    t('slide02.tripleLead'), 'Winner',
    t('slide02.songLabel'), 'Winning Song',
    t('slide02.albumLabel'), 'Winning Album',
  ]);
  const [, heading] = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(header)!;
  expect(heading).not.toContain('<a');
  expect(header).toMatch(/href="https:\/\/music\.apple\.com\/us\/song\/1"[^>]*>Winning Song</);
  expect(header).toMatch(/href="https:\/\/music\.apple\.com\/us\/album\/2"[^>]*>Winning Album</);
});

it('leaves a song or album without an Apple Music address unlinked', () => {
  const report = tripleWinner();
  report.portrait.tracks[0].appleMusicUrl = '';
  report.artistsAndAlbums.albums[0].appleMusicUrl = 'https://example.com/album';
  const body = show(report);
  expect(body).not.toContain('href=');
  expect(body).toMatch(/<a [^>]*data-action="song-link"[^>]*aria-disabled="true"/);
  expect(body).not.toContain('data-action="album-link"');
});

it('only offers a preview on the cover when Apple supplies one', () => {
  const report: ReplayReport = { ...fixture(), source: 'apple-music' };
  expect(show(report)).not.toContain('data-action="preview-toggle"');
  report.portrait.tracks[0].previewUrl = 'https://audio.invalid/preview.m4a';
  expect(show(report)).toContain('data-action="preview-toggle"');
});
