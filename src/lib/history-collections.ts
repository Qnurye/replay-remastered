import { catalogImage } from './api/apple-artwork';
import { appleSearchUrl } from './api/apple-search';
import { hashString } from './demo/artwork-generator';
import type { RankedAlbum, RankedArtist, RankedSong, ReplayDataset } from './types';

type Collections = Pick<ReplayDataset, 'albums' | 'artists'>;

export function historyStorefront(country: string) {
  if (/^[a-z]{2}$/i.test(country)) return country.toLowerCase();
  if (!country || country === 'United States' || country === 'N/A' || !Intl.DisplayNames) return 'us';
  const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const a of letters) {
    for (const b of letters) {
      if (regions.of(a + b) === country) return (a + b).toLowerCase();
    }
  }
  return 'us';
}

export function localAlbumId(artist: string, album: string) {
  return `local-album-${hashString(artist.toLowerCase() + '\0' + album.toLowerCase())}`;
}

function groups(songs: RankedSong[], keyOf: (song: RankedSong) => string | undefined) {
  const items = new Map<string, { song: RankedSong; plays: number; ms: number; genres: Set<string>; year: number }>();
  for (const song of songs) {
    const key = keyOf(song);
    if (!key || song.artistName === 'Unknown Artist') continue;
    const item = items.get(key) ?? { song, plays: 0, ms: 0, genres: new Set<string>(), year: 0 };
    item.plays += song.history?.plays ?? 0;
    item.ms += song.history?.ms ?? 0;
    item.year ||= song.releaseYear;
    for (const genre of song.genreNames) item.genres.add(genre);
    items.set(key, item);
  }
  return [...items.values()].sort((a, b) => b.plays - a.plays || b.ms - a.ms).slice(0, 10);
}

function rankedDetail<T extends RankedArtist>(detail: T, song: RankedSong, rank: number) {
  const useSongCover = detail.artwork.isPlaceholder || (!catalogImage(detail.artwork.url) && catalogImage(song.artwork.url));
  return { ...detail, rank, catalogRef: detail.catalogRef ?? song.catalogRef, artwork: useSongCover ? song.artwork : detail.artwork };
}

export function historyCollections(songs: RankedSong[], catalog?: Collections): Collections {
  const albums = new Map(catalog?.albums.map(album => [album.id, album]));
  const artists = new Map(catalog?.artists.map(artist => [artist.name.toLowerCase(), artist]));
  return {
    albums: groups(songs, song => song.albumId).map(({ song, genres, year }, index): RankedAlbum => {
      const id = song.albumId!;
      const detail = albums.get(id);
      if (detail) return rankedDetail(detail, song, index + 1);
      return {
        id, rank: index + 1, catalogRef: song.catalogRef, name: song.albumName, artistName: song.artistName,
        releaseDate: year ? `${year}-01-01` : '', releaseYear: year, genreNames: [...genres],
        appleMusicUrl: appleSearchUrl(`${song.albumName} ${song.artistName}`), artwork: song.artwork,
      };
    }),
    artists: groups(songs, song => song.artistName.toLowerCase()).map(({ song, genres }, index): RankedArtist => {
      const name = song.artistName;
      const detail = artists.get(name.toLowerCase());
      if (detail) return rankedDetail(detail, song, index + 1);
      return {
        id: `local-artist-${index + 1}-${hashString(name)}`, rank: index + 1, catalogRef: song.catalogRef, name,
        genreNames: [...genres], appleMusicUrl: appleSearchUrl(name), artwork: song.artwork,
      };
    }),
  };
}
