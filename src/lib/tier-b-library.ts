interface LibraryTrack {
  album: string;
  genre: string;
  composer: string;
  workName?: string;
  movementName?: string;
  movementNumber?: number;
  movementCount?: number;
  releaseDate: string;
  releaseYear: number;
  duration: number;
}

export type TrackLibrary = Map<string, LibraryTrack>;

function text(value: unknown) {
  return typeof value === 'string' && value.trim() !== 'N/A' ? value.trim() : '';
}

function integer(value: unknown) {
  if (typeof value !== 'number' && !/^\d+$/.test(text(value))) return 0;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

export function parseTrackLibrary(input: string, reportYear: number): TrackLibrary {
  const items: unknown = JSON.parse(input);
  const tracks: TrackLibrary = new Map();
  if (!Array.isArray(items)) return tracks;
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const id = integer(item['Apple Music Track Identifier']);
    if (!id) continue;
    const date = text(item['Release Date']).slice(0, 10);
    const dateYear = Number(date.slice(0, 4));
    const validDate = dateYear >= 1900 && dateYear <= reportYear && /^\d{4}-\d{2}-\d{2}$/.test(date)
      && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date);
    const year = validDate ? dateYear : integer(item['Track Year']);
    const track = {
      album: text(item.Album),
      genre: text(item.Genre),
      composer: text(item.Composer),
      workName: text(item['Work Name']) || undefined,
      movementName: text(item['Movement Name']) || undefined,
      movementNumber: integer(item['Movement Number']) || undefined,
      movementCount: integer(item['Movement Count']) || undefined,
      releaseDate: validDate ? date : '',
      releaseYear: year >= 1900 && year <= reportYear ? year : 0,
      duration: integer(item['Track Duration']),
    };
    const existing = tracks.get(String(id));
    if (!existing || Object.values(track).filter(Boolean).length > Object.values(existing).filter(Boolean).length) {
      tracks.set(String(id), track);
    }
  }
  return tracks;
}
