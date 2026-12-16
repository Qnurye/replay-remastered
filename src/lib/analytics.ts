import { buildSlidePalette, hexToRgb, normalizeHex, rgbToHsl } from './color';
import { buildPortrait } from './portrait';
import type {
  GenreCell, IdentityAxis, RankedAlbum, RankedSong, ReplayDataset, ReplayReport,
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
  let warmth = 0;
  let lightnessSum = 0;
  const colorRibbon = songs.slice(0, 100).map(song => {
    const hex = normalizeHex(song.artwork.bgColor);
    const { h: hue, s, l: lightness } = rgbToHsl(hexToRgb(hex));
    warmth += s * Math.cos((hue - 30) * Math.PI / 180);
    lightnessSum += lightness;
    return {
      rank: song.rank, songId: song.id, songName: song.name, artistName: song.artistName,
      hex, hue, lightness,
    };
  });
  const count = colorRibbon.length;
  const averageLightness = lightnessSum / count;
  const temperatureLabel = warmth / count > 0.1 ? '暖调' : warmth / count < -0.1 ? '冷调' : '中性';
  const dominantTone = averageLightness < 0.35 ? '低明度' : averageLightness > 0.65 ? '明亮' : '均衡';
  return {
    colorRibbon,
    ribbonVerdict: {
      temperatureLabel, dominantTone, averageLightness,
      headline: `${temperatureLabel}，${dominantTone}`,
      detail: `按歌曲排名排开 ${count} 张封面，底色的平均明度为 ${percent(averageLightness)}。`,
    },
  };
}

function albumComparison(songs: RankedSong[], albums: RankedAlbum[], artists: ReplayDataset['artists']) {
  function countMatches(limit: number, albumLimit: number) {
    const selected = albums.slice(0, albumLimit);
    return songs.slice(0, limit).filter(song => selected.some(album =>
      song.albumId ? album.id === song.albumId :
        song.albumName && canonical(album.name) === canonical(song.albumName) &&
        canonical(album.artistName) === canonical(song.artistName),
    )).length;
  }
  const top10InTop5Albums = countMatches(10, 5);
  const top50InTop10Albums = countMatches(50, 10);
  const count = Math.min(50, songs.length);
  const overlapRatio = top50InTop10Albums / count;
  const isAlbumListener = overlapRatio >= 0.45;
  return {
    albums, artists, top10InTop5Albums, top50InTop10Albums, overlapRatio, isAlbumListener,
    headline: !albums.length ? '本期缺少专辑榜'
      : isAlbumListener ? '常听的歌，也在常听的专辑里' : '歌曲榜与专辑榜交集较少',
    judgment: albums.length
      ? `前 ${count} 首歌里，${top50InTop10Albums} 首来自专辑榜前十，占 ${percent(overlapRatio)}。`
      : '本期没有专辑榜，暂时无法对照歌曲的出处。',
    palette: buildSlidePalette(albums[0]?.artwork ?? songs[0].artwork),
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

function recency(dated: RankedSong[], year: number, fallback: RankedSong): ReplayReport['newVsOld'] {
  const current = dated.filter(song => song.releaseYear === year);
  const recent = dated.filter(song => song.releaseYear >= year - 4 && song.releaseYear < year);
  const catalog = dated.filter(song => song.releaseYear < year - 4);
  const count = dated.length || 1;
  const currentYearShare = current.length / count;
  const stance = currentYearShare >= 0.35 ? 'fresh' : currentYearShare <= 0.15 ? 'archival' : 'balanced';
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
    palette: buildSlidePalette((representativeNew ?? representativeOld ?? fallback).artwork),
  };
}

function composerRanking(songs: RankedSong[]): ReplayReport['composers'] {
  const credits = new Map<string, { name: string; songs: Map<string, RankedSong> }>();
  let coveredCount = 0;
  for (const song of songs) {
    const names = (song.composerName ?? '').normalize('NFKC').split(/[&,、;]/)
      .map(name => name.trim().replace(/\s+/g, ' '))
      .filter(name => name && !/^(?:unknown(?: composer| artist)?|n\/a|none|null|-|未知(?:作曲者)?|佚名)$/i.test(name));
    if (names.length) coveredCount++;
    for (const name of names) {
      const key = canonical(name);
      const credit = credits.get(key) ?? { name, songs: new Map<string, RankedSong>() };
      if (!credit.songs.has(song.id)) credit.songs.set(song.id, song);
      credits.set(key, credit);
    }
  }
  const items = [...credits.values()].map(credit => {
    const tracks = [...credit.songs.values()];
    const albums = new Set(tracks.map(song => song.albumId || canonical(song.albumName)).filter(Boolean));
    return {
      name: credit.name, songCount: tracks.length, albumCount: albums.size,
      topSongs: tracks.slice(0, 3), artists: [], artwork: tracks[0].artwork,
      score: tracks.reduce((score, song) => score + 1 / Math.max(1, song.rank), 0),
    };
  }).sort((a, b) => b.score - a.score || b.songCount - a.songCount || b.albumCount - a.albumCount)
    .map((item, index) => ({ ...item, rank: index + 1 }));
  const coverageRatio = coveredCount / songs.length;
  const first = items[0];
  return {
    enabled: coverageRatio >= 0.3 && items.length >= 3,
    coveredCount, coverageRatio, totalCount: songs.length, items,
    headline: first ? `作曲署名里，${first.name} 排在首位` : '暂无作曲署名',
    judgment: first
      ? `${coveredCount} 首歌有作曲署名。按歌曲名次的倒数计分，${first.name} 参与了其中 ${first.songCount} 首。`
      : '曲库未提供作曲者信息。',
    palette: buildSlidePalette(first?.artwork ?? songs[0].artwork),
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

function genreMap(songs: RankedSong[]): ReplayReport['genreMap'] {
  const groups = groupSongs(songs, song => song.genreNames.map(name => name.trim())
    .find(name => name && !/^(music|音乐|音樂)$/i.test(name)) ?? '其他');
  const main = groups.filter(([name]) => name !== '其他').slice(0, 6);
  const tail = groups.filter(group => !main.includes(group)).flatMap(([, tracks]) => tracks);
  if (tail.length) main.push(['其他', tail.sort(byRank)]);
  main.sort((a, b) => b[1].length - a[1].length);
  const rects = squarify(main.map(([, tracks]) => tracks.length));
  const genres: GenreCell[] = main.map(([name, tracks], index) => {
    const palette = buildSlidePalette(tracks[0].artwork);
    return {
      name, count: tracks.length, share: tracks.length / songs.length, songs: tracks,
      dominantColor: palette.bg, textColor: palette.textPrimary, rect: rects[index],
    };
  });
  const first = genres[0];
  return {
    genres,
    headline: first.name === '其他' ? '曲风分布' : `${first.name} 占了 ${percent(first.share)}`,
    judgment: `按每首歌标注的首个具体流派归类，归入「${first.name}」的有 ${first.count} 首。`,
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

function identity(songs: RankedSong[], overlap: number, current: number): ReplayReport['identity'] {
  const artistGroups = groupSongs(songs, song => canonical(song.artistName));
  const focus = artistGroups.slice(0, 5).reduce((sum, [, group]) => sum + group.length, 0) / songs.length;
  const axes = [
    axis('format', '专辑型', '单曲型', overlap, 0.45, '前 50 首中来自前 10 张专辑的比例'),
    axis('recency', '追新', '守旧', current, 0.25, '有发行年份的歌中当年新歌的比例'),
    axis('focus', '集中', '分散', focus, 0.35, '入榜歌曲最多的五位歌手所占的曲目比例'),
  ];
  const labels: Record<string, string> = {
    专辑型追新集中: '熟悉歌手的新专辑听众',
    专辑型追新分散: '新专辑漫游者',
    专辑型守旧集中: '旧唱片收藏家',
    专辑型守旧分散: '唱片档案漫游者',
    单曲型追新集中: '新作追随者',
    单曲型追新分散: '新歌采集者',
    单曲型守旧集中: '旧歌常听客',
    单曲型守旧分散: '旧曲选编者',
  };
  const choices = axes.map(item => item.chosenLabel);
  return {
    axes, label: labels[choices.join('')], subtitle: choices.join(' · '),
    ruleSummary: '每首歌计一次。榜单不足指定名次时，按实际曲目数计算。三项判断共同决定听众类型。',
    palette: buildSlidePalette(artistGroups[0][1][0].artwork),
  };
}

export function buildReportState(dataset: ReplayDataset, tierB?: TierBEnrichment): ReportState {
  const { year, expectedYear, personaLabel, source } = dataset;
  const songs = [...dataset.songs].sort(byRank);
  if (!songs.length) {
    return {
      kind: 'empty', year, message: `${year} 年还没有上榜歌曲`,
      detail: 'Apple Music 尚未提供这段时间的歌曲榜单。积累更多收听记录后，榜单才会出现。',
    };
  }
  const artistsAndAlbums = albumComparison(songs, [...dataset.albums].sort(byRank), [...dataset.artists].sort(byRank));
  const dated = songs.filter(song => song.releaseYear > 0 && song.releaseYear <= year);
  const newVsOld = recency(dated, year, songs[0]);
  const composers = composerRanking(songs);
  const slides: SlideId[] = [
    'color-ribbon', 'top-song', 'top-songs', 'artists-albums', 'release-era', 'new-vs-old',
  ];
  if (composers.enabled) slides.push('composers');
  slides.push('genre-map', 'identity', 'share-poster');
  const topSongs = songs.slice(0, 10).map(song => ({ ...song, palette: buildSlidePalette(song.artwork) }));
  const first = topSongs[0];
  const peers = topSongs.filter(song => song.artistName === first.artistName).length;
  const artistCount = new Set(topSongs.map(song => song.artistName)).size;
  const report: ReplayReport = {
    year, expectedYear, isOutdatedYear: year < expectedYear, source, personaLabel,
    summaryCounts: { songs: songs.length, artists: dataset.artists.length, albums: dataset.albums.length },
    masterPalette: first.palette, sharePalette: first.palette,
    ...ribbon(songs),
    topSong: {
      ...first,
      judgment: songs.length === 1 ? `这期榜单只收录了 ${first.artistName} 的《${first.name}》。`
        : peers > 1
          ? `${first.artistName} 在前 ${topSongs.length} 名占了 ${peers} 席，《${first.name}》排在最前。`
          : `《${first.name}》是前 ${topSongs.length} 名里唯一一首由 ${first.artistName} 演唱或演奏的作品。`,
    },
    topSongs,
    topSongsVerdict: artistCount === topSongs.length
      ? `这 ${topSongs.length} 首歌来自 ${artistCount} 位歌手。`
      : `前 ${topSongs.length} 首来自 ${artistCount} 位歌手，有些名字反复出现。`,
    artistsAndAlbums, releaseEra: releaseEra(dated, first), newVsOld, composers,
    genreMap: genreMap(songs), identity: identity(songs, artistsAndAlbums.overlapRatio, newVsOld.currentYearShare),
    slides, portrait: buildPortrait(dataset, slides, tierB), tierB,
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
