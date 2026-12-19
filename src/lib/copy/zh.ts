import type { FactsSheetSection, Portrait, PortraitArchetypeKey, PortraitCue, SlideId, TierBEnrichment } from '../types';

export const ARCHETYPE_TITLES: Record<PortraitArchetypeKey, string> = {
  'album-archival-loyal': '旧唱片的长期租客',
  'album-archival-open': '旧唱片寻宝人',
  'album-balanced-loyal': '熟人唱片店掌柜',
  'album-balanced-open': '唱片架的两面',
  'album-fresh-loyal': '首发日排队的人',
  'album-fresh-open': '新碟试音员',
  'single-archival-loyal': '老朋友的点歌台',
  'single-archival-open': '旧歌拾遗人',
  'single-balanced-loyal': '熟人点歌台',
  'single-balanced-open': '跨年歌单选曲人',
  'single-fresh-loyal': '本命新歌雷达',
  'single-fresh-open': '冲浪耳朵',
};

export function sanitizeDisplayText(text: string): string {
  return text.replace(/[#*0-9]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\u20E3\uFE0E\uFE0F\u{E0020}-\u{E007F}]/gu, '')
    .replace(/\s+/gu, ' ').trim();
}

type Track = Portrait['tracks'][number];
type SongAt = (rank: number) => Track;

function cue(line: string, proof: string | null, ranks: number[], reveal: string | null = null): PortraitCue {
  return {
    line: sanitizeDisplayText(line), proof: proof && sanitizeDisplayText(proof),
    ranks, reveal: reveal && sanitizeDisplayText(reveal),
  };
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function songClock(song: Track) {
  return clock(Math.round(song.durationInMillis / 1000));
}

function frontLabel(count: number) {
  return count === 10 ? '前十首' : `前 ${count} 首`;
}

function colorCue({ light, tracks }: Portrait) {
  const { paletteMood, darkCount, lightCount, warmCount, coolCount, mutedCount, validRanks } = light;
  const n = validRanks.length;
  if (!n) return cue(`今年 ${tracks.length} 张封面都没有可用的底色。`, null, []);
  const tenths = Math.round((darkCount / n) * 10);
  const tones: Array<[string, number]> = [
    ['深色', darkCount], ['浅色', lightCount], ['暖色', warmCount], ['冷色', coolCount], ['低饱和', mutedCount],
  ];
  const [leader, most] = tones.reduce((best, tone) => tone[1] > best[1] ? tone : best);
  const lines: Record<Portrait['light']['paletteMood'], [string, string]> = {
    muted: [`今年 ${n} 张封面很克制，超过一半都是黑白和低饱和灰调。`, `低饱和 ${mutedCount} 张 · 共 ${n} 张`],
    dark: [
      tenths < 10 ? `十张里有 ${tenths} 张封面偏暗。` : '今年听的歌里，超过一半的封面底色偏暗。',
      `深色 ${darkCount} 张 · 浅色 ${lightCount} 张`,
    ],
    light: ['今年的唱片架很明亮，多半是浅色封面。', `浅色 ${lightCount} 张 · 深色 ${darkCount} 张`],
    warm: ['今年最常听的封面里，暖色调占了上风。', `暖色 ${warmCount} 张 · 冷色 ${coolCount} 张`],
    cool: ['今年最常听的封面里，冷色调占了上风。', `冷色 ${coolCount} 张 · 暖色 ${warmCount} 张`],
    balanced: [`今年 ${n} 张封面冷暖明暗都有，${leader}的最多，有 ${most} 张。`, `深色 ${darkCount} 张 · 浅色 ${lightCount} 张`],
  };
  const [line, proof] = lines[paletteMood];
  return cue(line, proof, validRanks);
}

function leadCue({ tracks, lead }: Portrait, year: number) {
  const a = tracks[0];
  if (lead.tripleFirst) return cue(`年度单曲、专辑、艺人三个榜的第一名，全都是 ${a.artistName}。`, null, [a.rank]);
  if (lead.shortest) {
    return cue(`今年前 ${tracks.length} 首单曲里，时长最短的一首反而听得最多。`, `单曲时长 ${songClock(a)}`, [a.rank]);
  }
  if (lead.nextArtistRank !== null) {
    return cue(`前十单曲里很快还会再遇到 ${a.artistName}，排在第 ${lead.nextArtistRank} 名。`, null, [a.rank, lead.nextArtistRank]);
  }
  if (a.releaseYear === year) return cue('今年刚发的新歌，直接成了你的年度单曲第一。', null, [a.rank]);
  if (a.releaseYear > 1900) return cue(`${a.releaseYear} 年发行的老歌，成了你 ${year} 年听得最多的一首。`, null, [a.rank]);
  return cue(`今年单曲榜的第一名，是这首《${a.name}》。`, null, [a.rank]);
}

function mixCue({ mix, tracks }: Portrait, song: SongAt) {
  const { totalSeconds, ranks, hourCrossIndex, longest, shortest, shortestFitsInLongest } = mix;
  const front = frontLabel(ranks.length);
  if (totalSeconds === null || longest === null || shortest === null) {
    return cue(`${front}从《${tracks[0].name}》开始，有几首缺少时长。`, null, ranks);
  }
  const long = song(longest);
  const short = song(shortest);
  if (shortestFitsInLongest >= 2) {
    if (long.name.length + short.name.length > 24) {
      return cue(`${front}里最长的一首放完一遍，够循环听 ${shortestFitsInLongest} 遍最短的那首。`,
        `#${long.rank}《${long.name}》${songClock(long)} 对比 #${short.rank}《${short.name}》${songClock(short)}`, [long.rank, short.rank]);
    }
    return cue(`放完一遍《${long.name}》的时间，够循环听 ${shortestFitsInLongest} 遍《${short.name}》。`,
      `#${long.rank} ${songClock(long)} 对比 #${short.rank} ${songClock(short)}`, [long.rank, short.rank]);
  }
  const proof = `${front.replace('前', '')}连播 ${clock(totalSeconds)}`;
  if (hourCrossIndex !== null) {
    return cue(`${front}连着听超过一小时，第 ${hourCrossIndex} 首刚好跨过 60 分钟。`, proof, ranks);
  }
  if (long.durationInMillis < 300000) return cue(`${front}都是干脆的短曲，没有一首超过 5 分钟。`, proof, ranks);
  const spare = 3600 - totalSeconds;
  if (!spare) return cue(`${front}连着放完，正好一小时。`, proof, ranks);
  return cue(`${front}连着放完要 ${clock(totalSeconds)}，离一小时只差 ${Math.floor(spare / 60)} 分 ${spare % 60} 秒。`, null, ranks);
}

function overlapCue({ overlap }: Portrait, song: SongAt) {
  const { eligible, hits, misses, byAlbum } = overlap;
  const [first, second] = byAlbum;
  const total = eligible.length;
  if (!total) return cue('单曲榜上的歌缺少专辑信息，和专辑榜对不上。', null, []);
  const front = `年度前 ${total} 首单曲`;
  if (misses.length === 1 && hits.length) {
    const outlier = song(misses[0]);
    return cue(`${front}几乎全在专辑前十里，只有《${outlier.name}》是例外。`, `单曲 #${outlier.rank}`, misses);
  }
  if (hits.length === 1) {
    const match = song(hits[0]);
    return cue(`${front}里，只有 1 首来自你的年度前十专辑。`, `单曲 #${match.rank}《${match.name}》`, hits);
  }
  if (!first) return cue(`${front}和前十专辑没有交集，你几乎全按单曲听。`, null, []);
  const count = first.songRanks.length;
  if (count < 2) return cue(`${front}里，有 ${hits.length} 首来自你的年度前十专辑。`, null, hits);
  if (second && second.songRanks.length === count) {
    const pair = [first.songRanks[0], second.songRanks[0]].sort((x, y) => x - y);
    return cue(`${front}里，这两张专辑各占了 ${count} 首。`, pair.map(rank => `《${song(rank).albumName}》`).join(' · '), pair);
  }
  return cue(`${front}里，有 ${count} 首来自《${song(first.songRanks[0]).albumName}》。`,
    `占前 ${total} 单曲的 ${Math.round((count / total) * 100)}%`, first.songRanks);
}

function ageCue({ age, sides }: Portrait, b?: Track) {
  const { birthYear, listeningAge, basis, effectiveYears } = age;
  const ranks = b ? [sides.a, b.rank] : [sides.a];
  const bYear = b ? effectiveYears[b.rank]?.year : undefined;
  const reveal = b ? `年度单曲第 ${b.rank} 名 · ${b.name} · ${b.artistName}${bYear ? `（${bYear} 年）` : ''}` : null;
  if (listeningAge === null || birthYear === null) {
    return cue('上榜的歌大多缺少年份，这次算不出音乐年龄。', b ? `年度单曲第 ${b.rank} 名` : null, ranks, reveal);
  }
  if (basis === 'composition') {
    const line = listeningAge >= 200
      ? `常听的作品横跨数百年，你的音乐年龄已有 ${listeningAge} 岁。`
      : `按作品写成年代算，你的音乐年龄已经有 ${listeningAge} 岁。`;
    return cue(line, `作品平均年代约 ${birthYear} 年`, ranks, reveal);
  }
  return cue(`你常听的歌平均发行于 ${birthYear} 年，音乐年龄 ${listeningAge} 岁。`,
    b ? `最贴近这年的是年度单曲第 ${b.rank} 名` : null, ranks, reveal);
}

function splitCue({ split, age }: Portrait, song: SongAt, year: number) {
  const { boundary, current, earlier, newestRank, oldestRank, yearSpan } = split;
  const released = current.length + earlier.length;
  if (!released && !age.dated.length) return cue('上榜的歌缺少发行年份，分不出新旧。', null, age.dated);
  const newest = newestRank === null ? null : song(newestRank);
  const oldest = oldestRank === null ? null : song(oldestRank);
  const effectiveYear = (track: Track) => age.effectiveYears[track.rank]?.year ?? track.releaseYear;
  const span = newest && oldest ? [newest.rank, oldest.rank] : [];
  if (!current.length) {
    const newestYear = newest ? effectiveYear(newest) : oldest ? effectiveYear(oldest) : null;
    if (!newest || !oldest || !yearSpan) {
      return cue(`你今年听的歌都发行于 ${newestYear} 年。`, null, span);
    }
    const oldestYear = effectiveYear(oldest);
    return cue(`你今年听的最新一首歌发行于 ${newestYear} 年，离最老那首隔了 ${yearSpan} 年。`,
      `最新 #${newest.rank}（${newestYear}） · 最老 #${oldest.rank}（${oldestYear}）`, span);
  }
  const line = `今年榜单里 ${year} 年新歌占 ${Math.round((current.length / released) * 100)}%（${current.length} 首）。`;
  if (boundary) {
    const right = song(boundary[1]);
    return cue(line, `第 ${right.rank} 名起出现${right.releaseYear === year ? ` ${year} 年新歌` : '往年旧歌'}`, boundary);
  }
  const proof = earlier.length && oldest ? `最老 #${oldest.rank}（${effectiveYear(oldest)}）` : null;
  return cue(line, proof, current);
}

function creditCue({ credits }: Portrait) {
  const first = credits[0];
  if (!first) return cue('这些歌没有作曲署名。', null, []);
  const { artists, ranks, name } = first;
  if (artists.length > 1) {
    return cue(`不管谁在演奏或演唱，有 ${ranks.length} 首歌的作曲人都是 ${name}。`,
      `${artists.length} 组演奏/演唱者 · 共 ${ranks.length} 首`, ranks, name);
  }
  const albums = first.albums.slice(0, 2).map(album => `《${album.albumName}》`).join(' · ');
  if (artists[0]?.name === name) return cue(`${name} 自己包揽了 ${ranks.length} 首歌的词曲与演唱。`, albums || null, ranks, name);
  return cue(`今年有 ${ranks.length} 首歌由 ${name} 作曲。`, albums || null, ranks, name);
}

function genreCue({ territories, tracks }: Portrait) {
  const [first, second] = territories.groups;
  if (!first) return cue('这些歌没有流派标签。', null, []);
  if (!second) return cue(`今年听的全是「${first.name}」，共 ${first.ranks.length} 首。`, null, first.ranks);
  const share = first.ranks.length / tracks.length;
  const pair = [first.ranks[0], second.ranks[0]];
  const both = `${first.name} ${first.ranks.length} 首 · ${second.name} ${second.ranks.length} 首`;
  if (share >= 0.45) {
    return cue(`今年听得最多的是「${first.name}」，占了全部单曲的 ${Math.round(share * 100)}%。`,
      `${first.name} ${first.ranks.length} 首 · 共 ${territories.groups.length} 种流派`, first.ranks);
  }
  if (second.ranks.length >= 0.75 * first.ranks.length) {
    return cue(`「${first.name}」和「${second.name}」是你今年听得最多的两种流派。`, both, pair);
  }
  return cue(`今年听得最多的是「${first.name}」，共有 ${first.ranks.length} 首上榜。`, both, pair);
}

function pulseCue({ tracks, pulse, craft }: Portrait, year: number) {
  const { signals, previousYear, monthly, recentRotation } = pulse;
  const { lovedRanks, highestUnlovedRank, inLibraryRanks, highestOutsideLibraryRank } = signals;
  if (signals.ratingsAvailable && highestUnlovedRank === 1 && lovedRanks.length < tracks.length * 0.3) {
    const name = sanitizeDisplayText(tracks[0].name);
    const line = name && [...name].length <= 12
      ? `单曲第一《${name}》听了一整年，却还没点过喜欢。`
      : '年度单曲第一听了一整年，你却还没给它点过喜欢。';
    return cue(line, `前 ${tracks.length} 首里共 ${lovedRanks.length} 首点了喜欢`, [1]);
  }
  if (previousYear && previousYear.returningArtists.length >= 3) {
    const { returningArtists, returningSongRanks } = previousYear;
    return cue(`对比 ${previousYear.year} 年，前十艺人里有 ${returningArtists.length} 位今年还在榜上。`,
      `另有 ${returningSongRanks.length} 首单曲连续两年上榜`, returningSongRanks);
  }
  if (monthly.length >= 6) {
    const artists = new Set(monthly.map(item => item.topArtist?.name ?? item.topSong?.artistName));
    const line = artists.size <= 3
      ? `一年 ${monthly.length} 个月里，月度第一几乎都在少数几张唱片之间打转。`
      : `有数据的 ${monthly.length} 个月里，一共换了 ${artists.size} 位月度第一。`;
    return cue(line, `涵盖 ${monthly[0].month} 月到 ${monthly[monthly.length - 1].month} 月`, []);
  }
  if (signals.libraryAvailable) {
    const pct = Math.round(inLibraryRanks.length / tracks.length * 100);
    const proof = highestOutsideLibraryRank ? `第 ${highestOutsideLibraryRank} 名还没加入资料库` : '全部已加入资料库';
    return cue(`前 ${tracks.length} 首单曲里，有 ${inLibraryRanks.length} 首收进了资料库（${pct}%）。`, proof, inLibraryRanks);
  }
  const first = recentRotation[0];
  if (first) {
    const line = first.inAnnualRank
      ? `最近还在循环的《${first.name}》，排在全年单曲第 ${first.inAnnualRank} 名。`
      : `最近常听的《${first.name}》，还没来得及挤进今年前 ${tracks.length}。`;
    return cue(line, `近期常听 ${recentRotation.length} 首`, first.inAnnualRank ? [first.inAnnualRank] : []);
  }
  if (!pulse.available) {
    const { multiYear, labels, origins, audioQuality } = craft;
    if (multiYear.length >= 2) {
      return cue(`从 ${multiYear[0].year} 到 ${multiYear.at(-1)!.year} 年，留下了 ${multiYear.length} 份年度榜单。`, null, []);
    }
    const origin = origins[0];
    if (origin) return cue(`有 ${origin.count} 首单曲的录音编码以 ${origin.code} 开头。`, `登记地区 ${origin.name}`, []);
    const label = labels[0];
    if (label) return cue(`上榜的专辑和单曲中，有 ${label.count} 项来自 ${label.name}。`, null, []);
    if (audioQuality.trackedCount) {
      return cue(`有音质信息的 ${audioQuality.trackedCount} 首里，${audioQuality.losslessCount} 首支持无损音频。`, null, []);
    }
  }
  return cue('从月度榜单到最近常听，这是你这一年的延伸记录。', `${year} 年单曲榜 ${tracks.length} 首`, []);
}

function relationship({ verdict, tracks }: Portrait, year: number) {
  const a = tracks[0];
  const { archetypeKey, recency, focus } = verdict;
  if (!archetypeKey) return `今年上榜 ${tracks.length} 首单曲，听得最多的是《${a.name}》。`;
  const [format, stance, spread] = archetypeKey.split('-');
  const artistCount = new Set(tracks.map(song => song.artistName.normalize('NFKC').trim().toLowerCase()).filter(Boolean)).size;
  const habit = format === 'album' ? '你习惯整张听专辑' : '你按单曲挑歌';
  const era = stance === 'archival' ? '偏爱经典旧作'
    : stance === 'fresh' ? `${year} 年新歌占了 ${Math.round(recency.ratio * 100)}%` : '新歌旧作都有';
  const reach = spread === 'loyal' ? `前五位艺人占了榜单的 ${Math.round(focus.ratio * 100)}%`
    : stance === 'fresh' ? `一路听过 ${artistCount} 组艺人` : '常听的艺人分布很广';
  return `${habit}，${era}，${reach}。`;
}

function ageFormula({ birthYear, recordingAge, listeningAge, basis, compositionMatchedCount }: Portrait['age'], year: number) {
  if (recordingAge === null || listeningAge === null) return '有效年份不足，不推算年龄';
  const raw = recordingAge + 18;
  const tail = raw === listeningAge ? `加 18 得 ${listeningAge} 岁` : `加 18 得 ${raw} 岁，记为 ${listeningAge} 岁`;
  return basis === 'composition'
    ? `按 ${compositionMatchedCount} 首经典作品创作年代与其余录音年份均值 ${birthYear} 年计算，距 ${year} 年 ${recordingAge} 年，${tail}`
    : `平均发行年 ${birthYear}，距 ${year} 年 ${recordingAge} 年，${tail}`;
}

function factsFor({ tracks, verdict, age, credits, sides, light, pulse, craft }: Portrait, year: number, tierB?: TierBEnrichment) {
  const { format, recency, focus, focusNames } = verdict;
  const { birthYear, meanYear, listeningAge, basis } = age;
  const covered = new Set(credits.flatMap(entry => entry.ranks)).size;
  const percent = (ratio: number) => `${Number((ratio * 100).toFixed(1))}%`;
  const fraction = ({ hits, base, ratio }: typeof format) => base ? `${hits}/${base} ${percent(ratio)}` : '暂无数据';
  const formula = ageFormula(age, year);
  const sections: FactsSheetSection[] = [
    {
      title: '听众称号',
      rows: [
        { label: '专辑命中', value: fraction(format), detail: '前 50 名中，按专辑名和艺人名对照专辑前十。命中至少 45% 归为专辑型。' },
        { label: '当年新歌', value: fraction(recency), detail: `有发行年的歌里，${year} 年发行的不超过 15% 为守旧，达到 35% 为追新，其余为新旧并置。` },
        { label: '前五组艺人', value: fraction(focus), detail: `有艺人署名的歌里，曲数前五组合计达到 35% 为集中。${focusNames.join('、')}` },
      ],
      footnote: '至少 20 首歌，八成有艺人署名，且音乐年龄有效。专辑榜不足 10 张时，前 50 名中至少 10 首可对照，且达到八成。',
    },
    {
      title: '音乐年龄与 B 面',
      rows: [
        { label: '有效年份', value: `${age.dated.length}/${tracks.length}`, detail: `能认出的古典作品用创作年代，标题写明录音年份的用录音年份，其余用 1901 至 ${year} 年的发行年。至少 5 首且达到六成。均值${meanYear === null ? '暂缺' : ` ${meanYear.toFixed(2)}，四舍五入到 ${birthYear} 年`}。` },
        { label: '音乐年龄', value: listeningAge === null ? '暂缺' : `${listeningAge} 岁`, detail: formula },
        { label: 'B 面', value: sides.b === null ? '无' : `第 ${sides.b} 名`, detail: '排除 A 面和相同录音编码，取年份离平均值最近的歌。同距或年份不足时，取排名靠前的歌。' },
      ],
      footnote: basis === 'composition'
        ? '把第一次听到这些作品的年纪设为 18 岁，最低 16 岁，不设上限。'
        : '把第一次听到这些录音的年纪设为 18 岁，结果在 16 到 95 岁之间。',
    },
    {
      title: '封面与署名',
      rows: [
        { label: '原始封面底色', value: `${light.validRanks.length}/${tracks.length}`, detail: `明度低于 42% 记为深色，不低于 58% 记为浅色，饱和度低于 22% 记为低饱和。深色 ${light.darkCount} 浅色 ${light.lightCount} 暖色 ${light.warmCount} 冷色 ${light.coolCount} 低饱和 ${light.mutedCount}。` },
        { label: '作曲署名覆盖', value: `${covered}/${tracks.length} ${percent(covered / tracks.length)}`, detail: '署名至少覆盖三成且有三组才展示。每首歌对同一人只计一次，先看曲数，再看合作艺人组数、最佳名次和姓名。' },
      ],
    },
  ];
  const { labels, origins, audioQuality } = craft;
  const catalog: FactsSheetSection['rows'] = [];
  const label = labels[0];
  if (label) catalog.push({
    label: '上榜最多的厂牌', value: `${label.name} ${label.count} 项`, detail: '上榜专辑和能与之匹配的上榜单曲各计一次。',
  });
  const origin = origins[0];
  if (origin) catalog.push({
    label: '最常见的录音登记地', value: `${origin.name} ${origin.count} 首 ${percent(origin.share)}`,
    detail: '按录音编码前两位统计，仅计前缀有效的单曲。',
  });
  const { trackedCount, hiResCount, atmosCount } = audioQuality;
  if (trackedCount) {
    const share = (count: number) => `${count}/${trackedCount} ${percent(count / trackedCount)}`;
    catalog.push({ label: '高解析度无损', value: share(hiResCount) }, { label: '空间音频', value: share(atmosCount) });
  }
  if (catalog.length) sections.push({
    title: '唱片与录音', rows: catalog,
    footnote: trackedCount ? '音质比例只统计有格式标记的单曲，反映曲库提供的版本。' : undefined,
  });
  if (pulse.available) {
    const { monthly, previousYear, signals, recentRotation } = pulse;
    const rows: FactsSheetSection['rows'] = [];
    if (monthly.length) rows.push({ label: '月度汇总', value: `${monthly.length} 个月` });
    if (previousYear) rows.push({
      label: '上年榜单对比',
      value: `${previousYear.returningArtists.length} 位艺人、${previousYear.returningSongRanks.length} 首单曲连续两年上榜`,
    });
    if (signals.ratingsAvailable) rows.push({
      label: '单曲喜欢标记', value: `喜欢 ${signals.lovedRanks.length} 首 不喜欢 ${signals.dislikedRanks.length} 首`,
    });
    if (signals.libraryAvailable) rows.push({
      label: '资料库收录状态', value: `前 ${tracks.length} 首中已收录 ${signals.inLibraryRanks.length} 首`,
    });
    if (recentRotation.length) rows.push({ label: '近期常听', value: `${recentRotation.length} 首` });
    sections.push({ title: '延伸官方接口', rows });
  }
  if (tierB) sections.push({
    title: '本机播放记录',
    rows: [
      { label: '导入记录', value: `${tierB.rowCount} 行`, detail: tierB.sourceFileName },
      { label: '播放', value: `${tierB.totalPlays} 次 ${tierB.totalMinutes} 分钟` },
      { label: '跳过', value: percent(tierB.skipRate) },
      { label: '最长连续收听', value: `${tierB.longestStreakDays} 天` },
      { label: '听得最多的一天', value: tierB.busiestDay.date, detail: `${tierB.busiestDay.minutes} 分钟 ${tierB.busiestDay.plays} 次` },
    ],
    footnote: '仅来自本机导入的记录，不参与称号和音乐年龄判断。',
  });
  for (const section of sections) {
    for (const row of section.rows) {
      row.value = sanitizeDisplayText(row.value);
      if (row.detail) row.detail = sanitizeDisplayText(row.detail);
    }
  }
  return sections;
}

export function buildPortraitCopy(portrait: Portrait, year: number, slides: SlideId[], tierB?: TierBEnrichment) {
  const { tracks, sides, verdict } = portrait;
  const index = new Map(tracks.map(track => [track.rank, track]));
  const song: SongAt = rank => index.get(rank)!;
  const a = song(sides.a);
  const b = sides.b === null ? undefined : song(sides.b);
  const ranks = b ? [a.rank, b.rank] : [a.rank];
  const title = verdict.archetypeKey ? ARCHETYPE_TITLES[verdict.archetypeKey] : sanitizeDisplayText(`《${a.name}》的选曲人`);
  const aside = sanitizeDisplayText(relationship(portrait, year));
  const posterLine = !b ? `年度单曲第一名《${a.name}》，独占这张海报。`
    : a.name.length + b.name.length > 32 ? `年度单曲第一名和第 ${b.rank} 名，印在同一张海报上。`
    : `年度单曲第一名《${a.name}》，背面是第 ${b.rank} 名《${b.name}》。`;
  const chapters: Record<SlideId, () => PortraitCue> = {
    'color-ribbon': () => colorCue(portrait),
    'top-song': () => leadCue(portrait, year),
    'top-songs': () => mixCue(portrait, song),
    'artists-albums': () => overlapCue(portrait, song),
    'release-era': () => ageCue(portrait, b),
    'new-vs-old': () => splitCue(portrait, song, year),
    composers: () => creditCue(portrait),
    'genre-map': () => genreCue(portrait),
    'year-pulse': () => pulseCue(portrait, year),
    identity: () => cue(title, aside, ranks),
    'share-poster': () => cue(posterLine, title, ranks),
  };
  const cues: Portrait['cues'] = {};
  for (const slide of slides) cues[slide] = chapters[slide]();
  return { title, aside, cues, facts: factsFor(portrait, year, tierB) };
}
