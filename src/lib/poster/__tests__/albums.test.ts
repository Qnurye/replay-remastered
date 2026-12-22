import { expect, it } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { featuredArtwork, sameCover, shelfAlbums, thumbnail } from '../albums';
import { computePosterLayout, posterSides } from '../render-poster';

function fixture() {
  const demo = loadDemoScenario('curator-2026');
  if (demo.kind !== 'dataset') throw new Error(demo.kind);
  const report = buildReplayReport(structuredClone(demo.dataset));
  report.source = 'apple-music';
  const [base] = report.artistsAndAlbums.albums;
  const album = (id: string, rank: number) => ({
    ...base, id, rank, name: 'Album ' + id, artistName: 'Artist',
    artwork: { ...base.artwork, url: 'https://is1-ssl.mzstatic.com/image/' + id + '/1200x1200bb.jpg' },
  });
  return { report, album, ...posterSides(report) };
}

it('fills the shelf from ranked albums only, skipping the featured albums, repeats and placeholders', () => {
  const { report, a, b, album } = fixture();
  const first = album('first', 3);
  const repeat = album('edition', 4);
  repeat.name = '  ＡＬＢＵＭ   First ';
  const sameImage = album('same-image', 5);
  sameImage.artwork.url = first.artwork.url.replace('1200x1200', '600x600') + '?v=2';
  const differentArtist = { ...album('other', 6), artistName: 'Other', name: first.name };
  const missing = album('missing', 7);
  Object.assign(missing.artwork, { isPlaceholder: true });
  a.albumId = 'front';
  b!.albumId = 'back';
  const others = Array.from({ length: 14 }, (_, i) => album('extra' + i, i + 8));
  report.artistsAndAlbums.albums = [
    album('front', 1), album('back', 2), first, repeat, sameImage, differentArtist, missing, ...others,
  ];
  expect(shelfAlbums(report, [a, b!])).toEqual([first, differentArtist, ...others.slice(0, 10)]);
  report.artistsAndAlbums.albums = [];
  expect(shelfAlbums(report, [a, b!])).toEqual([]);
  expect(computePosterLayout(report).blocks.some(block => block.kind === 'album')).toBe(false);
});

it('recovers absent song art from an album ID before trying the normalized title and artist', () => {
  const { report, a, b, album } = fixture();
  const sameName = { ...album('title', 1), name: a.albumName.toUpperCase(), artistName: a.artistName };
  const match = album('by-id', 2);
  report.artistsAndAlbums.albums = [sameName, match];
  a.artwork = { ...a.artwork, isPlaceholder: true };
  a.albumId = match.id;
  expect(featuredArtwork(report, a)).toEqual(match.artwork);
  a.albumId = undefined;
  expect(featuredArtwork(report, a)).toEqual(sameName.artwork);
  b!.artwork = sameName.artwork;
  expect(sameCover(report, a, b!)).toBe(true);
  expect(posterSides(report).canFlip).toBe(false);
  expect(shelfAlbums(report, [a, b!])).toEqual([match]);
  report.artistsAndAlbums.albums = [];
  report.portrait.tracks = [a, b!];
  expect(featuredArtwork(report, a)).toBeUndefined();
  expect(sameCover(report, a, b!)).toBe(false);
  a.albumId = b!.albumId = 'one-album';
  expect(featuredArtwork(report, a)).toEqual(b!.artwork);
  expect(sameCover(report, a, b!)).toBe(true);
  expect(shelfAlbums(report, [a, b!])).toEqual([]);
});

it('omits a local track-derived sleeve if the file had no album title', () => {
  const { report, a } = fixture();
  report.source = 'local';
  a.albumName = '';
  expect(featuredArtwork(report, a)).toBeUndefined();
});

it('keeps real Apple artwork for singles and music videos without an album title', () => {
  const { report, a, album } = fixture();
  report.source = 'local';
  a.albumName = '';
  a.artwork = album('single', 1).artwork;
  expect(featuredArtwork(report, a)).toBe(a.artwork);
});

it('requests shelf thumbnails and collapses the column when every thumbnail fails', () => {
  const { report, album } = fixture();
  const item = album('A', 1);
  const urlTemplate = 'https://is1-ssl.mzstatic.com/image/A/{w}x{h}bb.{f}';
  item.artwork = { ...item.artwork, urlTemplate };
  expect(thumbnail(item.artwork)).toBe('https://is1-ssl.mzstatic.com/image/A/192x192bb.jpg');
  report.artistsAndAlbums.albums = [item, album('B', 2), album('C', 3)];
  const before = computePosterLayout(report).blocks;
  const loaded = new Map([[thumbnail(item.artwork), {} as HTMLImageElement]]);
  const after = computePosterLayout(report, 'a-front', 'en', null, loaded).blocks;
  expect(after.filter(block => block.kind === 'album')).toMatchObject([{ url: thumbnail(item.artwork) }]);
  const empty = computePosterLayout(report, 'a-front', 'en', null, new Map()).blocks;
  expect(empty.filter(block => block.kind === 'album')).toHaveLength(0);
  const front = (blocks: typeof before) => blocks.find(block => block.kind === 'cover')!;
  expect(front(empty).width).toBeGreaterThan(front(before).width);
  expect(front(empty).x).toBeGreaterThan(front(before).x);
});
