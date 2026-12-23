import { vi } from 'vitest';
import type { Locale } from '../../i18n';
import type { ReplayReport } from '../../types';
import type { PosterPage } from '../page';

export function mockPage(report: ReplayReport, locale: Locale) {
  return {
    locale, report, palette: report.masterPalette,
    headline: vi.fn<PosterPage['headline']>(),
    text: vi.fn<PosterPage['text']>(),
    cover: vi.fn<PosterPage['cover']>(),
    lettering: vi.fn<PosterPage['lettering']>(),
    draw: vi.fn<PosterPage['draw']>(),
    row: vi.fn<PosterPage['row']>(),
  } satisfies PosterPage;
}
