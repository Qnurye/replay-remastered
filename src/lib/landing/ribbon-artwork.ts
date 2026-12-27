import { catalogImage } from '../api/apple-artwork';
import { normalizeHex } from '../color-rgb';
import type { ReplayDataset, ResolvedArtwork } from '../types';

export const RIBBON_CELLS = 48;

export interface RibbonCover {
  art: string;
  tone: string;
}

function catalogCover(url: string) {
  if (url.length > 1024 || !catalogImage(url)) return;
  return url.split(/[?#]/, 1)[0]
    .replaceAll('{f}', 'jpg')
    .replace(/\/\d+x\d+(\w*\.(?:jpe?g|png|webp|avif))$/i, '/{w}x{h}$1');
}

export function ribbonArtwork(dataset: ReplayDataset): RibbonCover[] {
  if (dataset.source === 'demo') return [];
  const selected: RibbonCover[] = [];
  const albums = new Set<string>();
  const images = new Set<string>();

  function add(artwork: ResolvedArtwork, id: string | undefined, local: boolean) {
    if (artwork.isPlaceholder || (id && albums.has(id))) return;
    const art = local
      ? artwork.url.startsWith('data:image/svg+xml;charset=utf-8,') && artwork.url
      : catalogCover(artwork.urlTemplate || artwork.url);
    if (!art) return;
    if (id) albums.add(id);
    const key = local ? art : art.replace(/\/\{w\}x\{h\}[^/]*$/, '');
    if (images.has(key)) return;
    images.add(key);
    selected.push({ art, tone: normalizeHex(artwork.bgColor) });
  }

  for (const local of [false, true]) {
    for (const album of dataset.albums) {
      add(album.artwork, album.id, local);
      if (selected.length === RIBBON_CELLS) return selected;
    }
    for (const song of dataset.songs) {
      add(song.artwork, song.albumId, local);
      if (selected.length === RIBBON_CELLS) return selected;
    }
    if (selected.length) break;
  }
  return selected;
}

export function storedRibbon(value: unknown): RibbonCover[] {
  if (!Array.isArray(value)) return [];
  const covers: RibbonCover[] = [];
  for (const item of value.slice(0, RIBBON_CELLS)) {
    if (typeof item?.art !== 'string' || typeof item.tone !== 'string') continue;
    const art = catalogCover(item.art);
    if (art) covers.push({ art, tone: normalizeHex(item.tone) });
  }
  return covers;
}
