import { genreTreemap } from '../../genre-treemap';
import { formatPercent, t } from '../../i18n';
import type { RankedSong } from '../../types';
import { posterCaption, type PosterPage } from '../page';

interface Genre {
  key: string;
  name: string;
  songs: RankedSong[];
  count: number;
  color: string;
}

interface GenreStory {
  genres: Genre[];
  total: number;
  selectedKey: string | null;
  island?: { title: string; song: RankedSong };
}

export function genrePoster(page: PosterPage, { genres, total, selectedKey, island }: GenreStory) {
  const { palette, locale } = page;
  const selection = genres.find(genre => genre.key === selectedKey);
  const percent = (count: number) => formatPercent(count / total, locale);
  if (selection) page.headline(selection.name, `${t('chapter.genre-map', undefined, locale)} ${percent(selection.count)}`);
  else page.headline(t('slide08.kicker', undefined, locale));

  const mapHeight = selection ? 710 : 780;
  const mapTop = selection ? 516 : 464;
  const map = genreTreemap(genres, { width: 952, height: mapHeight, trackTotal: total, minTileSide: 134, inset: 14 });
  for (const { key, rect, tiles } of map) {
    const color = genres.find(genre => genre.key === key)!.color;
    const place = (ctx: CanvasRenderingContext2D) => {
      ctx.roundRect(69 + rect.x, mapTop + 5 + rect.y, rect.width - 10, rect.height - 10, 20);
      ctx.fill();
    };
    if (rect.width <= 10 || rect.height <= 10) continue;
    page.draw(ctx => {
      ctx.fillStyle = color;
      place(ctx);
    });
    for (const { song, rect: box } of tiles) {
      if (box.width <= 6 || box.height <= 6) continue;
      page.cover(song.artwork, 67 + box.x, mapTop + box.y + 3, box.width - 6, {
        height: box.height - 6, radius: 9, shadow: false, rank: song.rank,
      });
    }
    if (selection && selection.key !== key) {
      page.draw(ctx => {
        ctx.fillStyle = palette.bg;
        ctx.globalAlpha = 0.68;
        place(ctx);
      });
    }
  }

  if (selection) {
    const songs = selection.songs.slice(0, 3);
    const top = 1290 + (3 - songs.length) * 62;
    songs.forEach((song, index) => page.row({
      title: song.name, detail: song.artistName, artwork: song.artwork, leading: String(song.rank).padStart(2, '0'),
    }, top + 146 * index, 146));
    return;
  }

  const single = genres.length <= 3;
  const width = single ? 936 : 432;
  const rows = single ? genres.length : Math.ceil(genres.length / 2);
  const pitch = island ? 84 : 99;
  const start = 1268 + ((island ? 338 : 432) - rows * pitch) / 2;
  genres.forEach((genre, index) => {
    const x = 72 + Math.floor(index / rows) * 504;
    const y = start + index % rows * pitch;
    page.draw(ctx => {
      ctx.fillStyle = genre.color;
      ctx.arc(x + 13, y + pitch / 2, 13, 0, Math.PI * 2);
      ctx.fill();
    });
    page.text(genre.name, x + 45, y, width - 176, single ? 46 : 38, { height: pitch, minSize: 24 });
    page.text(percent(genre.count), x + width - 128, y, 128, 37, { align: 'right', height: pitch, color: palette.textSecondary });
  });
  if (island) page.row({
    artwork: island.song.artwork, title: island.song.name, detail: posterCaption(island.title, island.song.artistName),
  }, 1620, 134);
}
