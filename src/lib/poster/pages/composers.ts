import { t } from '../../i18n';
import type { PageRow, PosterPage } from '../page';

interface ComposerStory {
  name: string;
  stats: string;
  mosaic: Array<{ url: string; tone: string; cell: readonly [number, number, number, number] }>;
  columns: number;
  bands: number;
  label?: string;
  rows: PageRow[];
}

export function composerPoster(page: PosterPage, story: ComposerStory) {
  const { palette, locale } = page;
  const { mosaic, name, stats, label, rows } = story;
  page.text(t('chapter.composers', undefined, locale), 72, 202, 936, 42, {
    align: 'center', color: palette.textSecondary,
  });
  page.text(name, 72, 258, 936, 102, {
    align: 'center', family: 'display', height: 210, lines: 2, minSize: 46,
  });
  page.text(stats, 72, 470, 936, 40, {
    align: 'center', height: 84, lines: 2, minSize: 30, color: palette.textSecondary,
  });

  const count = Math.min(rows.length, 4);
  const rowHeight = count > 3 ? 127 : 156;
  const height = Math.min(892, 1094 - count * rowHeight - (label ? 78 : 0));
  const width = mosaic.length === 1 ? height : 936;
  const x = (1080 - width) / 2;
  const pitchX = (width + 10) / story.columns;
  const pitchY = (height + 10) / story.bands;
  for (const [i, tile] of mosaic.entries()) {
    const art = { url: tile.url, bgColor: tile.tone };
    if (mosaic.length === 2) {
      const size = Math.min(594, height);
      const left = i ? 1008 - size : 72;
      const y = 590 + (i ? height - size : 0);
      page.cover(art, left, y, size, { shadow: true });
      continue;
    }
    const [column, row, w, h] = tile.cell;
    page.cover(art, x + (column - 1) * pitchX, 590 + (row - 1) * pitchY, w * pitchX - 10, {
      height: h * pitchY - 10, shadow: false,
    });
  }

  const listTop = mosaic.length ? 634 + height : 800;
  if (label) page.text(label, 72, listTop, 936, 37, { color: palette.textSecondary });
  rows.slice(0, count).forEach((row, index) => page.row(row, listTop + (label ? 66 : 0) + index * rowHeight, rowHeight));
}
