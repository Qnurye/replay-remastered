import { genreTreemap } from '../../genre-treemap';
import { formatPercent, t } from '../../i18n';
import type { RankedSong } from '../../types';
import { POSTER_WIDTH } from '../layout';
import { posterCaption, type PosterPage } from '../page';

export const OTHER_KEY = '__other__';

interface Genre {
  key: string;
  name: string;
  songs: RankedSong[];
  count: number;
  color: string;
}

interface GenreStory {
  genres: Genre[];
  allGenres?: Genre[];
  total: number;
  selectedKey: string | null;
  island?: { title: string; song: RankedSong };
}

export function genrePoster(page: PosterPage, { genres, allGenres = genres, total, selectedKey, island }: GenreStory) {
  const { palette, locale } = page;
  const selection = genres.find(genre => genre.key === selectedKey);
  const percent = (count: number) => formatPercent(count / total, locale);
  const named = allGenres.filter(genre => genre.key !== OTHER_KEY);
  const largest = named.reduce((max, genre) => Math.max(max, genre.count), 0);
  const leaders = named.filter(genre => genre.count === largest);
  const focus = selection ?? (leaders.length === 1 ? leaders[0] : undefined);
  const chapter = t('chapter.genre-map', undefined, locale);
  if (selection) {
    page.headline(selection.name, `${chapter} ${percent(selection.count)}`);
  } else if (leaders.length) {
    const names = leaders.length > 2
      ? t('poster.tiedGenres', { count: leaders.length }, locale)
      : new Intl.ListFormat(locale).format(leaders.map(genre => genre.name));
    page.text(t('slide08.kicker', undefined, locale), 72, 204, 936, 40, {
      align: 'center', color: palette.textSecondary,
    });
    page.text(names, 72, 269, 936, 98, { family: 'display', align: 'center', height: 198, lines: 2, minSize: 44 });
  } else {
    page.headline(chapter);
  }

  const mapHeight = 710;
  const mapTop = 516;
  const mapLeft = 64;
  const frameRadius = 20;
  const frameGap = 10;
  const padding = 9;
  const tileGap = 6;
  const tileRadius = Math.max(0, frameRadius - padding - tileGap / 2);
  const map = genreTreemap(genres, {
    width: POSTER_WIDTH - mapLeft * 2, height: mapHeight, trackTotal: total, minTileSide: 134, inset: frameGap / 2 + padding,
  });
  for (const { key, rect, tiles } of map) {
    const color = genres.find(genre => genre.key === key)!.color;
    const place = (ctx: CanvasRenderingContext2D) => {
      ctx.roundRect(mapLeft + rect.x + frameGap / 2, mapTop + rect.y + frameGap / 2,
        rect.width - frameGap, rect.height - frameGap, frameRadius);
      ctx.fill();
    };
    if (rect.width <= frameGap || rect.height <= frameGap) continue;
    page.draw(ctx => {
      ctx.fillStyle = color;
      place(ctx);
    });
    for (const { song, rect: box } of tiles) {
      if (box.width <= tileGap || box.height <= tileGap) continue;
      page.cover(song.artwork, mapLeft + box.x + tileGap / 2, mapTop + box.y + tileGap / 2, box.width - tileGap, {
        height: box.height - tileGap, radius: tileRadius, shadow: false, rank: song.rank,
      });
    }
    if (focus && focus.key !== key) {
      page.draw(ctx => {
        ctx.fillStyle = palette.bg;
        ctx.globalAlpha = selection ? 0.68 : 0.28;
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
