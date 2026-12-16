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

function colorCue({ light, tracks }: Portrait, song: SongAt) {
  const { cut, signedDelta } = light;
  if (!cut || !signedDelta) return cue(`${tracks.length} 张封面，排成一条色带。`, null, light.validRanks);
  const [left, right] = cut.map(song);
  const name = sanitizeDisplayText(right.name);
  const short = name.length > 0 && name.length <= 10 && !/^\d+$/.test(name);
  const subject = short ? `《${right.name}》` : `第 ${right.rank} 名`;
  const line = signedDelta > 0 ? `${subject}把灯打开了。` : short ? `${subject}把灯关了。` : `${subject}，突然关灯。`;
  const proof = left.name.length + right.name.length <= 22
    ? `${left.rank} ${left.name} · ${right.rank} ${right.name}` : cut.join(' · ');
  return cue(line, proof, cut);
}

function leadCue({ tracks, lead }: Portrait) {
  const a = tracks[0];
  if (lead.shortest) return cue(`${tracks.length} 首里，最短的排第一。`, clock(Math.round(a.durationInMillis / 1000)), [a.rank]);
  if (lead.tripleFirst) return cue(`三张榜，头名都写着 ${a.artistName}。`, null, [a.rank]);
  if (lead.nextArtistRank !== null) {
    return cue(`第 ${lead.nextArtistRank} 名，还会遇见 ${a.artistName}。`, null, [a.rank, lead.nextArtistRank]);
  }
  return cue(`A 面，交给《${a.name}》。`, null, [a.rank]);
}

function mixCue({ mix, tracks }: Portrait, song: SongAt) {
  const { totalSeconds, ranks, hourCrossIndex, hourCrossRank, longest } = mix;
  const a = tracks[0];
  const count = ranks.length === 10 ? '十' : ranks.length;
  if (totalSeconds === null || longest === null) return cue(`从《${a.name}》开始，连放 ${count} 首。`, null, ranks);
  const proof = `连播 ${clock(totalSeconds)}`;
  if (hourCrossIndex !== null) {
    return cue(`放到第 ${hourCrossIndex} 首，跨过一小时。`, `原榜第 ${hourCrossRank} 名 · ${clock(totalSeconds)}`, ranks);
  }
  const duration = song(longest).durationInMillis;
  const copies = Math.floor(duration / a.durationInMillis);
  if (copies >= 3) return cue(`最长那首，装得下 ${copies} 首《${a.name}》。`, proof, ranks);
  if (duration < 300000) return cue(`${count}首歌，没一首到五分钟。`, proof, ranks);
  const spare = 3600 - totalSeconds;
  return cue(spare ? `一小时，还给你剩下 ${Math.floor(spare / 60)} 分 ${spare % 60} 秒。` : '一小时，刚好放完。', proof, ranks);
}

function overlapCue({ overlap }: Portrait, song: SongAt) {
  const { eligible, hits, misses, byAlbum } = overlap;
  const [first, second] = byAlbum;
  if (!eligible.length) return cue('两张榜，暂时对不上名字。', null, []);
  if (misses.length === 1 && hits.length) {
    const outlier = song(misses[0]);
    return cue('就它一首，溜出了专辑榜。', `#${outlier.rank} ${outlier.name}`, misses);
  }
  if (hits.length === 1) {
    const match = song(hits[0]);
    return cue('两张榜，只碰了一次头。', `#${match.rank} ${match.name} · ${match.albumName}`, hits);
  }
  if (!first) return cue('两张榜，这回各唱各的。', null, []);
  if (second && first.songRanks.length === second.songRanks.length) {
    const pair = [first.songRanks[0], second.songRanks[0]].sort((a, b) => a - b);
    return cue(`这两张，打了个 ${first.songRanks.length} 比 ${second.songRanks.length}。`,
      pair.map(rank => song(rank).albumName).join(' · '), pair);
  }
  return cue(`《${song(first.songRanks[0]).albumName}》一张就来了 ${first.songRanks.length} 首。`, null, first.songRanks);
}

function ageCue({ age, sides, isClassical, tracks }: Portrait, b?: Track) {
  const { birthYear, listeningAge, peers, bMinusBirth } = age;
  const ranks = b ? [sides.a, b.rank] : [sides.a];
  const reveal = b ? `B · #${b.rank} ${b.name} · ${b.artistName}${age.dated.includes(b.rank) ? ` · ${b.releaseYear}` : ''}` : null;
  if (listeningAge === null) {
    return cue(b ? `翻到背面，是第 ${b.rank} 名。` : '这次只刻了 A 面。', null, ranks, reveal);
  }
  const ageLabel = `${listeningAge} 岁`;
  if (isClassical) {
    const gap = bMinusBirth === null ? 0 : Math.abs(bMinusBirth);
    const proof = bMinusBirth && gap <= 3
      ? `${bMinusBirth > 0 ? '小' : '大'}${gap === 2 ? '两' : gap}岁，也能坐同桌。`
      : b ? `B 面藏在第 ${b.rank} 名。` : null;
    return cue(`按发行年算 ${ageLabel}，谱子另算。`, proof, ranks, reveal);
  }
  if (peers.length > 1 && tracks[0].releaseYear !== birthYear) return cue(`${peers.length} 首 ${birthYear} 的歌里，它排最前。`, ageLabel, ranks, reveal);
  const line = `耳朵长在 ${birthYear}。`;
  if (!b) return cue(line, ageLabel, ranks);
  if (sides.match === 'same') return cue(`${line}那年的 B 面，藏在第 ${b.rank} 名。`, ageLabel, ranks, reveal);
  return cue(line, `${ageLabel} · B 面在第 ${b.rank} 名`, ranks, reveal);
}

function splitCue({ split, sides, age }: Portrait, song: SongAt, year: number) {
  const { boundary, current, earlier } = split;
  if (!boundary) {
    const line = !age.dated.length ? '这几首，没写发行年。' : !current.length ? `${year} 的新歌，这回没来。`
      : !earlier.length ? `清一色，都是 ${year} 的新歌。` : `${year} 的新歌来了 ${current.length} 首。`;
    return cue(line, null, age.dated);
  }
  const [left, right] = boundary.map(song);
  const gap = Math.abs(left.releaseYear - right.releaseYear);
  if (left.rank === 1) {
    return cue(`只差一名，差了 ${gap} 年。`, `${left.releaseYear} ${left.name} · ${right.releaseYear} ${right.name}`, boundary);
  }
  const line = right.releaseYear === year ? `翻到第 ${right.rank} 名，才碰见 ${year}。` : `翻到第 ${right.rank} 名，才见到往年的歌。`;
  return cue(line, right.rank === sides.b ? `又是《${right.name}》。` : `${year} 新歌 ${current.length}/${age.dated.length}`, boundary);
}

function creditCue({ credits }: Portrait, song: SongAt) {
  const first = credits[0];
  if (!first) return cue('封套背面，没留下署名。', null, []);
  const { artists, ranks, name } = first;
  if (artists.length > 1) {
    const counts = artists.map(artist => artist.ranks.length);
    const proof = counts.length <= 3 && counts.reduce((a, b) => a + b) === ranks.length
      ? `${counts.join(' + ')} = ${ranks.length} 首` : `${artists.length} 组艺人 · ${ranks.length} 首`;
    return cue('演的人不同，落款却一样。', proof, ranks, name);
  }
  const albums = new Map<string, number>();
  for (const rank of ranks) {
    const album = song(rank).albumName;
    if (album) albums.set(album, (albums.get(album) ?? 0) + 1);
  }
  const proof = [...albums].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([album, count]) => `《${album}》${count} 首`).join(' · ');
  const performer = artists[0]?.name === name;
  return cue(performer ? `${name}，正反面都签了名。` : `${ranks.length} 首歌，落款是 ${name}。`, proof || null, ranks, name);
}

function genreCue({ territories, sides }: Portrait, song: SongAt) {
  const { groups, aGenre, bGenre, island } = territories;
  const [first, second] = groups;
  const a = groups.find(group => group.name === aGenre);
  const b = groups.find(group => group.name === bGenre);
  if (a && b && a !== b && a.ranks.length === b.ranks.length) {
    return cue(`两边各 ${a.ranks.length} 首，刚好一边一面。`, `A ${aGenre} · B ${bGenre}`, [sides.a, sides.b!]);
  }
  if (!second) return cue(first ? `整面都是${first.name}。` : '这面没贴流派标签。', null, first?.ranks ?? []);
  const left = first.ranks.length;
  const right = second.ranks.length;
  const proof = `${first.name} ${left} · ${second.name} ${right}`;
  const pair = [first.ranks[0], second.ranks[0]];
  if (left === right) {
    const tie = a && a === b && (a === first || a === second) ? `两面都选了${a.name}` : '并排坐上头把交椅';
    return cue(`${left} 比 ${right}，${tie}。`, proof, pair);
  }
  if (groups.length === 2) {
    const short = (name: string) => name.replace(/音乐$/, '');
    return cue(`${short(first.name)}让出 ${right} 席，${short(second.name)}全坐了。`, proof, pair);
  }
  if (island) return cue(`唯一一首${island.name}，是第 ${island.rank} 名的《${song(island.rank).name}》。`, null, [island.rank]);
  return cue(`${first.name}坐了 ${left} 席。`, proof, pair);
}

function relationship({ light, sides, split, age }: Portrait, b?: Track) {
  if (!b) return '这一面，留给榜首。';
  if (b.rank === light.uniqueDarkest) return `最暗的那格，原来是《${b.name}》。`;
  if (b.rank === light.uniqueLightest) return `最亮的那格，原来是《${b.name}》。`;
  if (split.boundary?.[1] === b.rank && age.birthYear === b.releaseYear) return `第 ${b.rank} 名，接通了 ${b.releaseYear}。`;
  if (sides.sideYearGap === null) return `翻过来，是第 ${b.rank} 名。`;
  if (!sides.sideYearGap) return `两面都出自 ${b.releaseYear}。`;
  return `隔了 ${Math.abs(sides.sideYearGap)} 年，今天碰个面。`;
}

function factsFor({ tracks, verdict, age, credits, sides, light }: Portrait, year: number, tierB?: TierBEnrichment) {
  const { format, recency, focus, focusNames } = verdict;
  const { birthYear, meanYear, recordingAge, listeningAge } = age;
  const covered = new Set(credits.flatMap(entry => entry.ranks)).size;
  const percent = (ratio: number) => `${Number((ratio * 100).toFixed(1))}%`;
  const fraction = ({ hits, base, ratio }: typeof format) => base ? `${hits}/${base} · ${percent(ratio)}` : '暂无数据';
  const formula = recordingAge === null ? '有效年份不足，不推算年龄'
    : `平均发行年 ${birthYear} → 距 ${year} 年 ${recordingAge} 年 + 18 = ${recordingAge + 18} 岁${recordingAge + 18 > 88 ? ' → 取上限 88 岁' : ''}`;
  const sections: FactsSheetSection[] = [
    {
      title: '听众称号',
      rows: [
        { label: '专辑命中', value: fraction(format), detail: '前 50 名中，按专辑名和艺人名对照专辑前十。命中至少 45% 归为专辑型。' },
        { label: '当年新歌', value: fraction(recency), detail: `有发行年的歌里，${year} 年发行的不超过 15% 为守旧，达到 35% 为追新，其余为新旧并置。` },
        { label: '前五组艺人', value: fraction(focus), detail: `有艺人署名的歌里，曲数前五组合计达到 35% 为集中。${focusNames.join(' · ')}` },
      ],
      footnote: '至少 20 首歌，八成有艺人署名，且音乐年龄有效。专辑榜不足 10 张时，前 50 名中至少 10 首可对照，且达到八成。',
    },
    {
      title: '音乐年龄与 B 面',
      rows: [
        { label: '有效发行年', value: `${age.dated.length}/${tracks.length}`, detail: `只看 1901 至 ${year} 年发行的录音，至少 5 首且达到六成。发行年均值${meanYear === null ? '暂缺' : ` ${meanYear.toFixed(2)}，四舍五入到 ${birthYear} 年`}。` },
        { label: '音乐年龄', value: listeningAge === null ? '暂缺' : `${listeningAge} 岁`, detail: formula },
        { label: 'B 面', value: sides.b === null ? '无' : `第 ${sides.b} 名`, detail: '排除 A 面和相同录音编码，取离平均发行年最近的歌。同距或年份不足时，取排名靠前的歌。' },
      ],
      footnote: '把听到这些录音的起点设为 18 岁，结果限定在 16 到 88 岁之间。发行年不代表作品写成的年份。',
    },
    {
      title: '封面与署名',
      rows: [
        { label: '原始封面底色', value: `${light.validRanks.length}/${tracks.length}`, detail: '只在相邻名次都有原始底色时，比较 HSL 明度差。' },
        { label: '作曲署名覆盖', value: `${covered}/${tracks.length} · ${percent(covered / tracks.length)}`, detail: '署名至少覆盖三成且有三组才展示。每首歌对同一人只计一次，先看曲数，再看合作艺人组数、最佳名次和姓名。' },
      ],
    },
  ];
  if (tierB) sections.push({
    title: '本机播放记录',
    rows: [
      { label: '导入记录', value: `${tierB.rowCount} 行`, detail: tierB.sourceFileName },
      { label: '播放', value: `${tierB.totalPlays} 次 · ${tierB.totalMinutes} 分钟` },
      { label: '跳过', value: percent(tierB.skipRate) },
      { label: '最长连续收听', value: `${tierB.longestStreakDays} 天` },
      { label: '听得最多的一天', value: tierB.busiestDay.date, detail: `${tierB.busiestDay.minutes} 分钟 · ${tierB.busiestDay.plays} 次` },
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
  const aside = sanitizeDisplayText(relationship(portrait, b));
  const posterLine = !b ? `《${a.name}》，独占一面。`
    : a.name.length + b.name.length > 32 ? `把第 ${b.rank} 名，刻在榜首背面。`
    : `《${a.name}》的背面，是《${b.name}》。`;
  const chapters: Record<SlideId, () => PortraitCue> = {
    'color-ribbon': () => colorCue(portrait, song),
    'top-song': () => leadCue(portrait),
    'top-songs': () => mixCue(portrait, song),
    'artists-albums': () => overlapCue(portrait, song),
    'release-era': () => ageCue(portrait, b),
    'new-vs-old': () => splitCue(portrait, song, year),
    composers: () => creditCue(portrait, song),
    'genre-map': () => genreCue(portrait, song),
    identity: () => cue(title, aside, ranks),
    'share-poster': () => cue(posterLine, title, ranks),
  };
  const cues: Portrait['cues'] = {};
  for (const slide of slides) cues[slide] = chapters[slide]();
  return { title, aside, cues, facts: factsFor(portrait, year, tierB) };
}
