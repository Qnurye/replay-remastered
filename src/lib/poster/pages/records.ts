import { nameKey } from '../../catalog-name';
import { normalizeHex } from '../../color';
import type { GenreDesign } from '../../genre-design';
import { t } from '../../i18n';
import { eraPosterLine, type EraFace } from '../../i18n/era-explain';
import type { RankedSong } from '../../types';
import { paintDisc } from '../disc';
import { posterCaption, type ComparisonPane, type MovieStory, type PosterPage } from '../page';

type RecordFace = {
  song: RankedSong;
  year: number;
  back?: RankedSong | null;
};

type Metric = { kicker: string; hero: string; unit: string };

function metric(page: PosterPage, { kicker, hero, unit }: Metric) {
  const space = page.locale === 'fr' || page.locale === 'es' || (page.locale === 'en' && unit !== '%');
  page.text(kicker, 72, 192, 936, 46, { align: 'center', color: page.palette.textSecondary });
  page.text(hero + (space ? '\u00a0' : '') + unit, 72, 252, 936, 178, { family: 'display', align: 'center' });
}

function sleeve(page: PosterPage, { song, back }: RecordFace, x: number, y: number, size: number, rotation = 0) {
  if (back && back.id !== song.id) {
    page.cover(back.artwork, x - size * 0.09, y + size * 0.06, size * 0.91, {
      rank: back.rank, rotation: rotation - 0.052, shadow: true,
    });
  }
  page.cover(song.artwork, x, y, size, { rank: song.rank, rotation, shadow: true });
}

function caption(page: PosterPage, { song, year }: RecordFace, y: number) {
  const detail = posterCaption(song.artistName, year > 0 ? year : '');
  page.text(song.name, 72, y, 936, 57, { catalogContext: song.artistName, family: 'display', align: 'center', lines: 2 });
  if (detail) page.text(detail, 72, y + 142, 936, 36, { catalogContext: song.name, align: 'center', color: page.palette.textSecondary, lines: 2 });
}

type EraSelection = RecordFace & {
  face: EraFace | 'year';
  ageGap: string;
  activeYear: number;
  tones: readonly string[];
};

function timeline(page: PosterPage, { activeYear, tones }: EraSelection) {
  const { buckets } = page.report.releaseEra;
  const gap = Math.min(6, 180 / buckets.length);
  const weighted = 936 + gap - 2 * gap * buckets.length;
  let x = 72;
  const bars = buckets.map(({ year, share }, index) => {
    const width = gap + weighted * share;
    const bar = { x, width, color: tones[index], year };
    x += width + gap;
    return bar;
  });

  page.text(t('slide05.timelineTitle', undefined, page.locale), 72, 1492, 936, 34, { color: page.palette.textSecondary });
  page.draw(ctx => {
    for (const bar of bars) {
      const height = bar.year === activeYear ? 96 : 68;
      ctx.fillStyle = bar.color;
      ctx.fillRect(bar.x, 1656 - height, bar.width, height);
    }
  });

  const tick = { family: 'mono', color: page.palette.textSecondary } as const;
  page.text(String(bars[0].year), 72, 1678, 130, 34, tick);
  page.text(String(bars[bars.length - 1].year), 878, 1678, 130, 34, { ...tick, align: 'right' });
  const selected = bars.find(bar => bar.year === activeYear);
  if (!selected || selected === bars[0] || selected === bars.at(-1)) return;
  const center = selected.x + selected.width / 2;
  if (center < 268 || center > 812) return;
  page.text(String(activeYear), center - 65, 1678, 130, 34, { family: 'mono', align: 'center' });
}

export function releaseEraPoster(page: PosterPage, selection: EraSelection) {
  const { age, sides } = page.report.analysis;
  const { listeningAge, birthYear, recordingAge } = age;
  const kicker = t('slide05.kicker', undefined, page.locale);
  if (listeningAge === null) page.headline(kicker, selection.ageGap);
  else metric(page, { kicker, hero: String(listeningAge), unit: t('slide05.ageUnit', undefined, page.locale) });
  if (birthYear !== null && recordingAge !== null) {
    const years = ['en', 'fr', 'es'].includes(page.locale)
      ? new Intl.NumberFormat(page.locale, { style: 'unit', unit: 'year', unitDisplay: 'long' }).format(recordingAge)
      : recordingAge;
    page.text(t('poster.averageAge', { age: years }, page.locale), 72, 482, 936, 36, {
      align: 'center', color: page.palette.textSecondary,
    });
  }

  const showTimeline = page.report.releaseEra.buckets.length > 1;
  const size = showTimeline ? 664 : 808;
  const x = 540 - size / 2 + (selection.back ? 32 : 0);
  const y = showTimeline ? 574 : 606;
  sleeve(page, selection, x, y, size);
  const { song, year, face } = selection;
  const role = face === 'year' ? 'year'
    : face === 'a' && song.rank === 1 ? 'top'
    : face === 'b' && (sides.match === 'same' || sides.match === 'nearest') ? 'representative' : 'rank';
  const line = eraPosterLine(page.locale, {
    role, year, rank: song.rank, title: song.name, artist: nameKey(song.artistName) ? song.artistName : '',
    origin: age.effectiveYears[song.rank]?.source ?? 'release',
  });
  page.text(line, 72, y + size + 12, 936, 48, { lines: 3, height: 204, minSize: 30 });
  if (showTimeline) timeline(page, selection);
}

export function newVsOldPoster(page: PosterPage, header: Metric, comparison: [ComparisonPane, ComparisonPane] | null, seam: number) {
  metric(page, header);
  if (!comparison) {
    const song = page.report.analysis.tracks[0];
    if (song) {
      const single = { song, year: song.releaseYear };
      sleeve(page, single, 120, 548, 840);
      caption(page, single, 1440);
    }
    return;
  }

  const focus = seam >= 50 ? 0 : 1;
  for (const index of [1 - focus, focus]) {
    const left = index === 0;
    const size = 540 + 1.8 * (left ? seam : 100 - seam);
    sleeve(page, comparison[index], left ? 72 : 1008 - size, (left ? 844 : 948) - size / 2, size);
  }

  const muted = { align: 'center', color: page.palette.textSecondary } as const;
  comparison.forEach(({ song, role, year }, index) => {
    const x = 72 + index * 486;
    const color = index === focus ? page.palette.textPrimary : page.palette.textSecondary;
    const title = { family: 'display', align: 'center', color } as const;
    page.text(role, x, 1320, 450, 34, { ...muted, lines: 2 });
    page.text(String(year), x, 1406, 450, 92, title);
    page.text(song.name, x, 1534, 450, 43, { ...title, catalogContext: song.artistName, lines: 2 });
    if (song.artistName) page.text(song.artistName, x, 1652, 450, 32, { ...muted, catalogContext: song.name, lines: 2 });
  });
}

type IdentitySelection = RecordFace & {
  design: GenreDesign | null;
  portraitLine: string;
  flipped?: boolean;
};

export function identityPoster(page: PosterPage, selection: IdentitySelection): MovieStory | void {
  const { design, portraitLine, song, year, back, flipped } = selection;
  const artFirst = design && ['soul', 'pop', 'hipHop'].includes(design.treatment);
  const tilt = design && ['rock', 'metal'].includes(design.treatment) ? -0.06 : 0;
  const artY = artFirst ? 204 : design ? 744 : 672;
  const markY = artFirst ? 868 : 186;
  const label = normalizeHex(song.artwork.bgColor);

  if (design) {
    page.lettering(design, 72, markY, 936, 300);
    page.text(portraitLine, 72, markY + 358, 936, 38, { lines: 4, height: 128, color: page.palette.textSecondary });
  } else {
    page.text(portraitLine, 72, 250, 936, 54, { lines: 4, height: 288 });
  }
  page.draw(ctx => paintDisc(ctx, { x: 716, y: artY + 300, radius: 280, material: 'vinyl', label }));
  sleeve(page, selection, 166, artY, 600, tilt);
  caption(page, selection, design ? 1412 : artY + 668);

  if (!back || song.id === back.id) return;
  return {
    kind: 'identity', genre: design?.name ?? null, portraitLine,
    front: { song, year, side: flipped ? 'b' : 'a' },
    back: { song: back, year: back.releaseYear, side: flipped ? 'a' : 'b' },
  };
}
