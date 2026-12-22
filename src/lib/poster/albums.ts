import { catalogImage } from '../api/apple-artwork';
import type { RankedAlbum, RankedSong, ReplayReport, ResolvedArtwork } from '../types';

const catalogName = (name = '') => name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

function titleKey(name: string, artist: string) {
  const title = catalogName(name);
  return title ? title + '\0' + catalogName(artist) : '';
}

function imageKey(art: ResolvedArtwork) {
  if (art.isPlaceholder || !art.url) return '';
  if (art.url.startsWith('data:')) return art.url;
  return art.url.replace(/[?#].*$/, '').replace(/\/\d+x\d+[^/]*\.(?:jpg|jpeg|png|webp|avif)$/i, '');
}

export function featuredArtwork(report: ReplayReport, song: RankedSong) {
  if (report.source === 'local' && !song.albumName?.trim() && !catalogImage(song.artwork.url)) return;
  if (song.artwork.url && !song.artwork.isPlaceholder) return song.artwork;
  const title = titleKey(song.albumName, song.artistName);
  const albums = report.artistsAndAlbums.albums.filter(item => item.artwork.url && !item.artwork.isPlaceholder);
  const album = albums.find(item => item.id === song.albumId)
    ?? albums.find(item => title && titleKey(item.name, item.artistName) === title);
  if (album) return album.artwork;
  const sibling = report.analysis.tracks.find(track =>
    track.artwork.url && !track.artwork.isPlaceholder && (
      (song.albumId && track.albumId === song.albumId)
      || (title && titleKey(track.albumName, track.artistName) === title)
    ),
  );
  return sibling?.artwork;
}

export function sameCover(report: ReplayReport, a: RankedSong, b: RankedSong) {
  if (a.albumId && b.albumId && a.albumId === b.albumId) return true;
  const title = titleKey(a.albumName, a.artistName);
  if (title && title === titleKey(b.albumName, b.artistName)) return true;
  const first = featuredArtwork(report, a);
  const second = featuredArtwork(report, b);
  return !!first && !!second && imageKey(first) === imageKey(second);
}

export function shelfAlbums(report: ReplayReport, featured: RankedSong[]) {
  const ids = new Set<string>();
  const titles = new Set<string>();
  const images = new Set<string>();
  const shelf: RankedAlbum[] = [];

  function remember(id: string | undefined, name: string, artist: string, art: ResolvedArtwork) {
    const title = titleKey(name, artist);
    const image = imageKey(art);
    const duplicate = (id && ids.has(id)) || (title && titles.has(title)) || (image && images.has(image));
    if (id) ids.add(id);
    if (title) titles.add(title);
    if (image) images.add(image);
    return !duplicate;
  }

  for (const song of featured) {
    remember(song.albumId, song.albumName, song.artistName, featuredArtwork(report, song) ?? song.artwork);
  }
  for (const album of report.artistsAndAlbums.albums) {
    if (shelf.length >= 12) break;
    if (!album.name?.trim() || !album.artwork.url || album.artwork.isPlaceholder) continue;
    if (remember(album.id, album.name, album.artistName, album.artwork)) shelf.push(album);
  }
  return shelf;
}

export function thumbnail(art: ResolvedArtwork) {
  return art.urlTemplate?.includes('{w}')
    ? art.urlTemplate.trim().replaceAll('{w}', '192').replaceAll('{h}', '192').replaceAll('{f}', 'jpg')
    : art.url;
}
