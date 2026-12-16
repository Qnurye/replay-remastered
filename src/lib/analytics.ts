import { buildSlidePalette, hexToRgb, normalizeHex, rgbToHsl } from './color';
import { sanitizeDisplayText } from './copy/zh';
import { buildPortrait, composerCoverage } from './portrait';
import type {
  GenreCell, IdentityAxis, Portrait, RankedSong, ReplayDataset, ReplayReport,
  ReportState, SlideId, TierBEnrichment, TreemapRect,
} from './types';

const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
const byRank = (a: { rank: number }, b: { rank: number }) => a.rank - b.rank;
const canonical = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

function groupSongs<Key>(songs: RankedSong[], keyFor: (song: RankedSong) => Key) {
  const groups = new Map<Key, RankedSong[]>();
  for (const song of songs) {
    const key = keyFor(song);
    const group = groups.get(key);
    if (group) group.push(song);
    else groups.set(key, [song]);
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length);
}

function ribbon(songs: RankedSong[]) {
  let count = 0;
  let warmth = 0;
  let lightnessSum = 0;
  const colorRibbon = songs.slice(0, 100).map(song => {
    const hex = normalizeHex(song.artwork.bgColor);
    const { h: hue, s, l: lightness } = rgbToHsl(hexToRgb(hex));
    const hasSourceBg = song.artwork.hasSourceBg !== false;
    if (hasSourceBg) {
      count++;
      warmth += s * Math.cos((hue - 30) * Math.PI / 180);
      lightnessSum += lightness;
    }
    return {
      rank: song.rank, songId: song.id, songName: song.name, artistName: song.artistName,
      hex, hue, lightness, hasSourceBg, artworkUrl: song.artwork.url,
    };
  });
  const averageLightness = lightnessSum / (count || 1);
  const temperatureLabel = !count ? '暂无' : warmth / count > 0.1 ? '暖调' : warmth / count < -0.1 ? '冷调' : '中性';
  const dominantTone = !count ? '暂无' : averageLightness < 0.35 ? '低明度' : averageLightness > 0.65 ? '明亮' : '均衡';
  return {
    colorRibbon,
    ribbonVerdict: {
      temperatureLabel, dominantTone, averageLightness,
      headline: count ? `${temperatureLabel}，${dominantTone}` : '暂无封面底色',
      detail: `${count} 张封面带有原始底色。`,
    },
  };
}

function albumComparison({ tracks, overlap, verdict, cues }: Portrait, dataset: ReplayDataset) {
  const albums = [...dataset.albums].sort(byRank);
  const artists = [...dataset.artists].sort(byRank);
  const topFive = new Set(albums.slice(0, 5).map(album => album.rank));
  const top10InTop5Albums = overlap.byAlbum.filter(album => topFive.has(album.albumRank))
    .flatMap(album => album.songRanks).filter(rank => rank <= 10).length;
  const chapter = cues['artists-albums'];
  return {
    albums, artists, top10InTop5Albums, top50InTop10Albums: overlap.hits.length,
    overlapRatio: verdict.format.ratio, isAlbumListener: verdict.format.ratio >= 0.45,
    headline: chapter?.line ?? '本期缺少专辑榜',
    judgment: chapter?.proof ?? chapter?.line ?? '本期没有专辑榜，暂时无法对照歌曲的出处。',
    palette: buildSlidePalette(albums[0]?.artwork ?? tracks[0].artwork),
  };
}

function releaseEra(dated: RankedSong[], fallback: RankedSong): ReplayReport['releaseEra'] {
  const timeline = [...dated].sort((a, b) => a.releaseYear - b.releaseYear || byRank(a, b));
  const count = timeline.length;
  const oldestSong = timeline[0] ?? fallback;
  const newestSong = dated.find(song => song.releaseYear === timeline.at(-1)?.releaseYear) ?? fallback;
  const averageYear = timeline.reduce((sum, song) => sum + song.releaseYear, 0) / (count || 1);
  const medianYear = count
    ? (timeline[Math.floor((count - 1) / 2)].releaseYear + timeline[Math.floor(count / 2)].releaseYear) / 2
    : 0;
  const years = groupSongs(dated, song => song.releaseYear);
  const [year, peak] = years[0] ?? [0, []];
  const [decade, tracks] = groupSongs(dated, song => `${Math.floor(song.releaseYear / 10) * 10}s`)[0] ?? ['暂无', []];
  const buckets = years.map(([year, group]) => ({
    year, count: group.length, share: group.length / count, topSong: group[0],
  })).sort((a, b) => a.year - b.year);
  return {
    averageYear, medianYear, oldestSong, newestSong, buckets,
    peakYear: { year, count: peak.length },
    peakDecade: { decade, count: tracks.length, share: tracks.length / (count || 1) },
    headline: count ? `你今年最常听的音乐，平均发行于 ${Math.round(averageYear)} 年` : '这期榜单没有发行年份',
    judgment: count ? `${year} 年发行的歌最多，共 ${peak.length} 首，占 ${percent(peak.length / count)}。`
      : '曲库暂未提供这些歌曲的发行日期。',
    palette: buildSlidePalette((peak[0] ?? fallback).artwork),
  };
}

function recency(dated: RankedSong[], year: number, portrait: Portrait): ReplayReport['newVsOld'] {
  const current = dated.filter(song => song.releaseYear === year);
  const recent = dated.filter(song => song.releaseYear >= year - 4 && song.releaseYear < year);
  const catalog = dated.filter(song => song.releaseYear < year - 4);
  const count = dated.length || 1;
  const currentYearShare = current.length / count;
  const stance = portrait.split.stance ?? 'balanced';
  const stanceLabel = { fresh: '追新', archival: '守旧', balanced: '新旧并置' } as const;
  const representativeNew = current[0] ?? recent[0];
  const representativeOld = catalog[0];
  return {
    currentYearCount: current.length, currentYearShare,
    recentFiveYearsCount: recent.length, recentFiveYearsShare: recent.length / count,
    catalogCount: catalog.length, catalogShare: catalog.length / count,
    stance, stanceLabel: stanceLabel[stance], representativeNew, representativeOld,
    headline: dated.length ? `${year} 年的新歌占 ${percent(currentYearShare)}` : '暂时无法区分新歌与旧歌',
    judgment: dated.length
      ? `另有 ${recent.length} 首来自此前四年，${catalog.length} 首发行得更早。`
      : '这些歌曲都缺少可用的发行年份。',
    palette: buildSlidePalette((representativeNew ?? representativeOld ?? portrait.tracks[0]).artwork),
  };
}

function composerRanking({ tracks, credits, cues }: Portrait, bySongRank: Map<number, RankedSong>): ReplayReport['composers'] {
  const coveredCount = composerCoverage(credits);
  const items = credits.map(({ name, ranks, artists }, index) => {
    const songs = ranks.map(rank => bySongRank.get(rank)!);
    const albums = new Set(songs.map(song => song.albumId || canonical(song.albumName)).filter(Boolean));
    return {
      name, rank: index + 1, songCount: ranks.length, score: ranks.length, albumCount: albums.size,
      topSongs: songs.slice(0, 3), artwork: songs[0].artwork,
      artists: artists.map(artist => ({
        name: artist.name, songCount: artist.ranks.length, topSong: bySongRank.get(artist.ranks[0])!,
      })),
    };
  });
  return {
    enabled: !!cues.composers, coveredCount, coverageRatio: coveredCount / tracks.length, totalCount: tracks.length, items,
    headline: cues.composers?.line ?? '作曲署名不足',
    judgment: cues.composers?.proof ?? `${coveredCount} 首歌有作曲署名。`,
    palette: buildSlidePalette(items[0]?.artwork ?? tracks[0].artwork),
  };
}

function squarify(weights: number[]): TreemapRect[] {
  const rectangles: TreemapRect[] = [];
  let x = 0;
  let y = 0;
  let remaining = weights.reduce((sum, weight) => sum + weight, 0);
  while (rectangles.length < weights.length) {
    const start = rectangles.length;
    const width = 100 - x;
    const height = 100 - y;
    const vertical = width >= height;
    const side = Math.min(width, height);
    const unitArea = width * height / remaining;
    let rowWeight = 0;
    let worst = Infinity;
    let end = start;
    while (end < weights.length) {
      const nextWeight = rowWeight + weights[end];
      const thickness = nextWeight * unitArea / side;
      const aspect = Math.max(
        weights[start] * unitArea / thickness ** 2,
        thickness ** 2 / (weights[end] * unitArea),
      );
      if (aspect > worst) break;
      rowWeight = nextWeight;
      worst = aspect;
      end++;
    }
    const fraction = rowWeight / remaining;
    const nextX = vertical && end < weights.length ? x + width * fraction : 100;
    const nextY = !vertical && end < weights.length ? y + height * fraction : 100;
    let cursor = vertical ? y : x;
    for (let i = start; i < end; i++) {
      const edge = i === end - 1 ? 100 : cursor + side * weights[i] / rowWeight;
      rectangles.push(vertical
        ? { x, y: cursor, w: nextX - x, h: edge - cursor }
        : { x: cursor, y, w: edge - cursor, h: nextY - y });
      cursor = edge;
    }
    if (vertical) x = nextX;
    else y = nextY;
    remaining -= rowWeight;
  }
  return rectangles;
}

function genreMap({ tracks: songs, territories }: Portrait, bySongRank: Map<number, RankedSong>): ReplayReport['genreMap'] {
  const { groups, unknown } = territories;
  const main = groups.slice(0, 6);
  const tail = groups.slice(6).flatMap(group => group.ranks).concat(unknown);
  if (tail.length) main.push({ name: '其他', ranks: tail.sort((a, b) => a - b) });
  const rects = squarify(main.map(group => group.ranks.length));
  const genres: GenreCell[] = main.map(({ name, ranks }, index) => {
    const tracks = ranks.map(rank => bySongRank.get(rank)!);
    const palette = buildSlidePalette(tracks[0].artwork);
    return {
      name, count: tracks.length, share: tracks.length / songs.length, songs: tracks,
      dominantColor: palette.bg, textColor: palette.textPrimary, rect: rects[index],
    };
  });
  const first = genres[0];
  return {
    genres,
    headline: first.name === '其他' ? '曲风分布' : sanitizeDisplayText(`${first.name} 占了 ${percent(first.share)}`),
    judgment: groups.length ? sanitizeDisplayText(`「${first.name}」来了 ${first.count} 首。`) : '暂无流派标注。',
    palette: buildSlidePalette(first.songs[0].artwork),
  };
}

function axis(
  id: IdentityAxis['id'], leftLabel: string, rightLabel: string,
  score: number, threshold: number, metric: string,
): IdentityAxis {
  return {
    id, leftLabel, rightLabel, score, threshold,
    chosenLabel: score >= threshold ? leftLabel : rightLabel,
    metricText: `${metric} · ${percent(score)}`,
    formulaText: `${metric} ≥ ${percent(threshold)} 为${leftLabel}，低于则为${rightLabel}`,
  };
}

function identity({ verdict, tracks, split }: Portrait): ReplayReport['identity'] {
  const { format, recency, focus, title, aside } = verdict;
  const axes = [
    axis('format', '专辑型', '单曲型', format.ratio, 0.45, '前 50 名中来自前 10 张专辑的比例'),
    {
      ...axis('recency', '追新', '守旧', recency.ratio, 0.35, '有发行年份的歌中当年新歌的比例'),
      chosenLabel: split.stance === 'fresh' ? '追新' : split.stance === 'archival' ? '守旧' : '新旧并置',
      formulaText: '当年新歌不超过 15% 为守旧，达到 35% 为追新，其余为新旧并置。',
    },
    axis('focus', '集中', '分散', focus.ratio, 0.35, '曲数前五组艺人合计的曲目比例'),
  ];
  return {
    axes, label: title, subtitle: aside,
    ruleSummary: '对照专辑榜、当年新歌和曲数前五组艺人。榜单资料不足时，只写下榜首的名字。',
    palette: buildSlidePalette(tracks[0].artwork),
  };
}

export function buildReportState(dataset: ReplayDataset, tierB?: TierBEnrichment): ReportState {
  const { year, expectedYear, personaLabel, source } = dataset;
  if (!dataset.songs.length) {
    return {
      kind: 'empty', year, message: `${year} 年还没有上榜歌曲`,
      detail: 'Apple Music 尚未提供这段时间的歌曲榜单。积累更多收听记录后，榜单才会出现。',
    };
  }
  const portrait = buildPortrait(dataset, undefined, tierB);
  const { tracks: songs, cues } = portrait;
  const slides = Object.keys(cues) as SlideId[];
  const bySongRank = new Map(songs.map(song => [song.rank, song]));
  const dated = songs.filter(song => song.releaseYear > 1900 && song.releaseYear <= year);
  const topSongs = songs.slice(0, 10).map(song => ({ ...song, palette: buildSlidePalette(song.artwork) }));
  const first = topSongs[0];
  const report: ReplayReport = {
    year, expectedYear, isOutdatedYear: year < expectedYear, source, personaLabel: personaLabel && sanitizeDisplayText(personaLabel),
    summaryCounts: { songs: songs.length, artists: dataset.artists.length, albums: dataset.albums.length },
    masterPalette: first.palette, sharePalette: first.palette,
    ...ribbon(songs),
    topSong: { ...first, judgment: cues['top-song']!.line },
    topSongs, topSongsVerdict: cues['top-songs']?.line ?? cues['top-song']!.line,
    artistsAndAlbums: albumComparison(portrait, dataset),
    releaseEra: releaseEra(dated, first), newVsOld: recency(dated, year, portrait),
    composers: composerRanking(portrait, bySongRank), genreMap: genreMap(portrait, bySongRank),
    identity: identity(portrait), slides, portrait, tierB,
  };
  if (songs.length < 10) {
    return {
      kind: 'sparse', report, songCount: songs.length,
      message: `${year} 年只有 ${songs.length} 首歌上榜，以下统计按实际曲目数计算。`,
    };
  }
  if (report.isOutdatedYear) {
    return {
      kind: 'ready', report,
      warning: {
        kind: 'outdated-year', reportedYear: year, expectedYear,
        message: `Apple Music 暂未提供 ${expectedYear} 年的榜单，当前显示 ${year} 年的记录。`,
      },
    };
  }
  return { kind: 'ready', report };
}
