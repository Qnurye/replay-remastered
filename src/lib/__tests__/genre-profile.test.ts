import { describe, expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { loadDemoScenario } from '../demo/datasets';
import { genreSamples, type GenreSampleId } from '../demo/genre-samples';
import { genreDesign } from '../genre-design';
import { LOCALE_LIST } from '../i18n';
import { summarizeFacts } from '../i18n/facts-summary';
import { featuredTracks, identityTracks } from '../report-tracks';
import { buildSlidePalette } from '../color';
import { computePosterLayout, posterSilhouette } from '../poster/render-poster';
import { linkedSample } from '../season';
import type { DemoScenarioId } from '../types';

function data(id: DemoScenarioId = 'singles-chaser') {
  const scenario = loadDemoScenario(id);
  if (scenario.kind !== 'dataset') throw new Error(id);
  return structuredClone(scenario.dataset);
}

function chart(...tags: [string, number][]) {
  const source = data();
  const labels = tags.flatMap(([genre, n]) => Array<string>(n).fill(genre));
  source.source = 'apple-music';
  source.songs.forEach((song, index) => {
    song.genreNames = labels[index] ? ['Music', labels[index]] : [];
    song.releaseYear = source.year - 1;
    song.artistName = `Artist ${index}`;
    song.albumName = `Album ${index}`;
    song.albumId = String(index);
    song.name = `Song ${index}`;
    song.composerName = undefined;
    song.durationInMillis = 200_000;
  });
  return source;
}

describe('genre and listening habits', () => {
  it.each([
    ['rock', 'ROCK', '再来点，demo 也行', '顺手催一下路边野餐的新专辑', '路边野餐', '30 首'],
    ['jazz', 'JAZZ', '贝斯自己散步去了', 'Ida Reed Trio 和 Len Webb', 'After Five', '#1, #17'],
    ['hiphop', 'HIP HOP', '嘴皮子打结也得跟完', '连着 5 首，Kid Archer、Kit Vale 轮着上', 'Kid Archer, Kit Vale', '5 首'],
    ['electronic', 'TECHNO', '要来了要来了', '《Plateau》一首就有 8 分 13 秒', 'Plateau', '#1'],
    ['kpop', 'K-POP', '曲序我都能背了', '要是店里突然放到《Lemon Soda》，我会假装还没逛完', 'Sugar High', '10 首'],
    ['rnb', 'R&B', '忘词那版最好听', '录音室里哪有这股劲儿', 'Wish Well', '20 首'],
    ['soundtrack', 'OST', '原声一上，路人都像在演戏', '《天台》一响，往窗外看一眼也像刚开场', '回南天', '10 首'],
    ['cantopop', 'CANTOPOP', '差多少岁也能凑一块听', '《花墟》怎么也算老歌了', '#3, #2', '1981, 2008'],
  ] as const)('draws the %s sample from its own chart', (id, mark, title, line, label, value) => {
    expect(linkedSample('?demo=' + id)).toBe(id);
    const source = data(id);
    delete source.personaId;
    delete source.personaLabel;
    source.source = 'apple-music';
    const report = buildReplayReport(source, undefined, 'zh');
    const { verdict } = report.portrait;
    expect(genreDesign(verdict)?.name).toBe(mark);
    expect(verdict.title).toBe(title);
    expect(verdict.aside).toContain(line);
    expect(verdict.example).toMatchObject({ label, value });
    expect(verdict.example?.detail).toBeTruthy();
    expect(summarizeFacts(report, 'identity', 'zh').paragraphs.join('')).toContain(verdict.evidence);
  });

  it.each([
    ['rock', 'superfan', '路边野餐有 30 首歌上榜，来自 '],
    ['kpop', 'albumFan', '前 50 首里，《Sugar High》占了 10 首。'],
    ['rnb', 'liveFan', '有 20 首现场版上榜。'],
    ['cantopop', 'nostalgic', '首在 2017 年之前就发行了。'],
  ] as const)('backs the %s title with the habit it names', (id, trait, fact) => {
    const { verdict } = buildReplayReport(data(id), undefined, 'zh').portrait;
    expect(verdict.trait).toBe(trait);
    expect(verdict.fact).toContain(fact);
  });

  it.each(LOCALE_LIST)('gives every sample a separate fact in $value', ({ value }) => {
    for (const id of Object.keys(genreSamples) as GenreSampleId[]) {
      const { verdict } = buildReplayReport(data(id), undefined, value).portrait;
      expect(verdict.fact, id).toMatch(/\d/);
      expect(verdict.fact, id).not.toBe(verdict.aside);
      expect(verdict.fact, id).not.toMatch(/undefined|NaN|[—{}]/u);
      expect(verdict.fact, id).not.toContain(String.fromCodePoint(183));
    }
  });

  it.each([
    ['韩国流行乐', 'K-Pop'], ['J-Pop', 'J-Pop'], ['國語流行', 'Mandopop'], ['粵語流行', 'Cantopop'],
    ['独立流行', 'Indie Pop'], ['Synthpop', 'Synth Pop'], ['後搖滾', 'Post-Rock'], ['独立摇滚', 'Indie Rock'],
    ['英伦摇滚', 'Britpop'], ['朋克', 'Punk'], ['Grunge', 'Grunge'], ['盯鞋', 'Shoegaze'],
    ['重金属', 'Heavy Metal'], ['Trap', 'Trap'], ['テクノ', 'Techno'], ['Deep House', 'House'],
    ['Trance', 'Trance'], ['Disco', 'Disco'], ['Bebop', 'Bebop'], ['Bossa Nova', 'Bossa Nova'],
    ['Reggaetón', 'Reggaeton'],
  ])('recognizes %s without needing an artist dictionary', (tag, style) => {
    const source = chart([tag, 60], ['Other', 40]);
    for (const locale of ['zh', 'zh-TW', 'en'] as const) {
      const { verdict } = buildReplayReport(source, undefined, locale).portrait;
      expect(verdict.subgenre).toBe(style);
      expect(verdict.evidence).toContain(style);
      expect(genreDesign(verdict)?.name).toBe(style.toUpperCase());
    }
  });

  it('only names clear leads and supports a wider family when its subgenres split', () => {
    function label(...tags: [string, number][]) {
      return buildReplayReport(chart(...tags)).portrait.verdict;
    }
    expect(label(['Pop', 35], ['Rock', 20], ['Dance', 15], ['Blues', 10]).preference).toBe('pop');
    expect(label(['Pop', 35], ['Rock', 21], ['Dance', 15], ['Blues', 10]).preference).not.toBe('pop');
    expect(label(['Pop', 35], ['Rock', 20], ['Dance', 15], ['Blues', 9]).preference).not.toBe('pop');
    expect(label(['Pop', 35], ['Rock', 35], ['Dance', 30]).preference).not.toBe('pop');
    expect(label(['K-Pop', 29], ['J-Pop', 21])).toMatchObject({ preference: 'pop', subgenre: null });
    expect(label(['K-Pop', 30], ['J-Pop', 20])).toMatchObject({ preference: 'pop', subgenre: 'K-Pop' });
    expect(label(['K-Pop', 25], ['Pop', 10], ['Rock', 16], ['Jazz', 16], ['Country', 16])).toMatchObject({
      preference: 'pop', subgenre: null,
    });
  });

  it('uses a more precise secondary tag only inside the primary genre', () => {
    const source = chart(['Rock', 65], ['Pop', 35]);
    const rock = source.songs.slice(0, 65);
    const verdict = () => buildReplayReport(source).portrait.verdict;
    rock.forEach(song => song.genreNames.push('K-Pop'));
    expect(verdict()).toMatchObject({ preference: 'rock', subgenre: null });
    rock.forEach(song => song.genreNames.push('Post-Rock'));
    expect(verdict()).toMatchObject({ preference: 'rock', subgenre: 'Post-Rock' });
    expect(verdict().evidence).toContain('65');
  });

  it('keeps an artist’s hit outside the selected genre out of the reading', () => {
    const source = chart(['Dance', 1], ['Hip-Hop/Rap', 65]);
    source.songs.slice(0, 4).forEach(song => { song.artistName = 'One Voice'; });
    const verdict = buildReplayReport(source, undefined, 'zh').portrait.verdict;
    expect(verdict.preference).toBe('hipHop');
    expect(verdict.aside).toBe('只够听一首的话，就《Song 1》吧。');
    expect(verdict.example).toMatchObject({ label: 'Song 1', value: '#2' });
    expect(verdict.recordRanks).toEqual([2]);
  });

  it('can recognize an album listener in hip hop, too', () => {
    const source = chart(['Rap', 60]);
    source.songs.slice(10, 21).forEach(song => {
      song.albumName = 'Reunion';
      song.albumId = '100';
      song.artistName = 'The Guests';
    });
    const report = buildReplayReport(source);
    const { verdict } = report.portrait;
    expect(verdict.trait).toBe('albumFan');
    expect(verdict.aside).toBe('要是店里突然放到《Song 10》，我会假装还没逛完。');
    expect(verdict.example).toMatchObject({ label: 'Reunion', value: '11 首' });
    expect(identityTracks(report).a).toMatchObject({ rank: 11, name: 'Song 10' });
  });

  it('ignores popular tracks from other styles and avoids unsupported fandom', () => {
    const source = chart(['Pop', 25], ['Techno', 55], ['Electronic', 20]);
    source.songs.slice(0, 25).forEach(song => {
      song.artistName = 'Other favorite';
      song.name += ' (Remix)';
    });
    const verdict = () => buildReplayReport(source, undefined, 'zh').portrait.verdict;
    expect(verdict()).toMatchObject({ subgenre: 'Techno', trait: null, example: { label: 'Song 25' } });
    source.songs[25].name = '{bad}';
    expect(verdict().aside).toBe('提起 Techno，朋友大概会直接转头看我。');
    expect(verdict().recordRanks).toBeUndefined();
    expect(verdict().aside).not.toContain('Other favorite');
  });

  it('puts the album pick on the identity cover without changing the official chart or final poster', () => {
    const report = buildReplayReport(data('kpop'), undefined, 'zh');
    const { a } = identityTracks(report);
    expect(a).toMatchObject({ rank: 2, name: 'Lemon Soda', albumName: 'Sugar High' });
    expect(report.identity.subtitle).toBe('要是店里突然放到《Lemon Soda》，我会假装还没逛完。');
    expect(report.portrait.verdict.summary).toBe('提起 K-Pop，朋友大概会直接转头看我。');
    expect(report.identity.palette).toEqual(buildSlidePalette(a.artwork));
    expect(featuredTracks(report).a.name).toBe('Away');
    expect(report.topSong.name).toBe('Away');
  });

  it('shows the two recordings mentioned by a jazz listener and falls back for missing ranks', () => {
    const report = buildReplayReport(data('jazz'), undefined, 'zh');
    const { a, b } = identityTracks(report);
    expect([a.name, b?.name]).toEqual(['After Five', 'After Five']);
    expect([a.artistName, b?.artistName]).toEqual(['Ida Reed Trio', 'Len Webb']);
    report.portrait.verdict.recordRanks = [5000];
    expect(identityTracks(report)).toEqual(featuredTracks(report));
  });

  it('keeps both credited takes when the same compilation cover is used', () => {
    const report = buildReplayReport(data('jazz'), undefined, 'zh');
    const { a, b } = identityTracks(report);
    b!.artwork = a.artwork;
    expect(identityTracks(report).b?.artistName).toBe('Len Webb');
  });

  it('only finds alternating rappers at uninterrupted ranks at the very top', () => {
    const source = data('hiphop');
    const verdict = () => buildReplayReport(source, undefined, 'zh').portrait.verdict;
    expect(verdict().example?.detail).toBe('#1, #2, #3, #4, #5');
    source.songs.find(song => song.rank === 4)!.rank = 106;
    expect(verdict().aside).not.toContain('打擂台');
    source.songs.find(song => song.rank === 106)!.rank = 4;
    source.songs.find(song => song.rank === 5)!.artistName = 'New artist';
    expect(verdict().aside).not.toContain('打擂台');
  });

  it('requires shared work credits and two distinct artists for alternate recordings', () => {
    const source = chart(['Jazz', 60]);
    const [first, second] = source.songs;
    first.name = second.name = 'The Standard';
    const aside = () => buildReplayReport(source, undefined, 'zh').identity.subtitle;
    expect(aside()).not.toContain('版本');
    first.composerName = 'M. Smith';
    second.composerName = 'G. Smith';
    expect(aside()).not.toContain('版本');
    second.composerName = 'M. Smith';
    expect(aside()).toContain('Artist 0 和 Artist 1');
    second.artistName = first.artistName;
    expect(aside()).not.toContain('版本');
  });

  it('distinguishes a favorite artist across albums from one hit record', () => {
    const source = chart(['Indie Rock', 60]);
    const verdict = () => buildReplayReport(source).portrait.verdict;
    const favorites = source.songs.slice(0, 12);
    favorites.forEach(song => {
      song.artistName = 'The Band';
      song.albumName = 'One Record';
      song.albumId = '100';
    });
    expect(verdict().trait).toBe('albumFan');
    favorites[0].albumName = 'Two';
    favorites[0].albumId = '101';
    expect(verdict().trait).not.toBe('superfan');
    favorites[1].albumName = 'Three';
    favorites[1].albumId = '102';
    expect(verdict().trait).toBe('superfan');
  });

  it('uses the actual long track and only calls a chart leader number one', () => {
    const source = chart(['Electronic', 70]);
    const song = source.songs[3];
    song.name = 'Night Drive';
    song.durationInMillis = 485000;
    const report = buildReplayReport(source, undefined, 'zh');
    expect(report.identity.subtitle).toBe('听到《Night Drive》时要确认一下蓝牙耳机电量还够不够。');
    expect(identityTracks(report).a.rank).toBe(4);
    source.songs[0].durationInMillis = 483000;
    expect(buildReplayReport(source, undefined, 'zh').identity.subtitle)
      .toBe('《Song 0》一首就有 8 分 3 秒，照样被我听到了今年单曲榜第一。');
  });

  it('names the two records spanning decades even when they are not chart leaders', () => {
    const source = chart(['Rock', 65]);
    source.songs[6].releaseYear = source.year - 20;
    source.songs[6].name = '海风';
    source.songs[8].releaseYear = source.year;
    source.songs[8].name = '晴天';
    const report = buildReplayReport(source, undefined, 'zh');
    expect(report.identity.subtitle).toBe('从《海风》到《晴天》，耳机线都没了。');
    expect(report.portrait.verdict.recordRanks).toEqual([7, 9]);
  });

  it('checks the entire chart for soundtrack totals including tracks below the top fifty', () => {
    const source = data('soundtrack');
    const tracks = source.songs.filter(song => song.albumName === '回南天');
    expect(tracks.filter(song => song.rank <= 50)).toHaveLength(7);
    expect(tracks).toHaveLength(10);
    const report = buildReplayReport(source, undefined, 'zh');
    const { verdict } = report.portrait;
    expect(verdict.example?.value).toBe('10 首');
    expect(verdict.example?.detail).toContain('#72');
    expect(identityTracks(report).a.name).toBe('天台');
  });

  it('counts chart-wide live takes only after the selected genre qualifies', () => {
    const source = chart(['R&B/Soul', 60], ['Pop', 40]);
    source.songs.slice(0, 19).forEach(song => { song.name += ' (Live)'; });
    source.songs[80].name += ' (Live)';
    const verdict = () => buildReplayReport(source, undefined, 'zh').portrait.verdict;
    expect(verdict().trait).not.toBe('liveFan');
    source.songs[19].name += ' (Live)';
    expect(verdict().aside).toBe('录音室里哪有这股劲儿。');
    expect(verdict().example?.value).toBe('21 首');
    expect(verdict().example?.detail).toContain('#81');
  });

  it('includes albums outside the leading genre when counting the same artist', () => {
    const source = chart(['Indie Rock', 60], ['Pop', 40]);
    source.songs.slice(0, 12).forEach((song, i) => {
      song.artistName = 'The Band';
      song.albumId = String(100 + i % 3);
      song.albumName = 'Record ' + i % 3;
    });
    source.songs[80].artistName = 'The Band';
    const { verdict } = buildReplayReport(source, undefined, 'zh').portrait;
    expect(verdict.aside).toBe('顺手催一下 The Band 的新专辑。');
    expect(verdict.example).toMatchObject({ label: 'The Band', value: '13 首' });
    expect(new Set(source.songs.filter(song => song.artistName === 'The Band').map(song => song.albumId)).size).toBe(4);
    expect(verdict.example?.detail).toContain('#81');
  });

  it('requires version markers and a significant share before naming a remix fan', () => {
    const source = chart(['Dance', 60]);
    source.songs.forEach(song => song.name = 'Live and Remix');
    const verdict = () => buildReplayReport(source).portrait.verdict;
    expect(verdict().trait).toBeNull();
    source.songs.slice(0, 19).forEach(song => song.name = `${song.rank} (Club Remix)`);
    expect(verdict().trait).toBeNull();
    source.songs[19].name = 'Track (Remix)';
    expect(verdict().trait).toBe('remixFan');
    expect(verdict().aside).toBe('我以为《1》已经听够了，直到有人把它重新混了一遍。');
    expect(verdict().fact).toBe('有 20 首混音版上榜。');
  });
});

it.each(Object.keys(genreSamples) as GenreSampleId[])('keeps %s artwork legible and private across locales and sides', id => {
  const source = data(id);
  source.source = 'apple-music';
  for (const { value } of LOCALE_LIST) {
    const report = buildReplayReport(source, undefined, value);
    const { verdict } = report.portrait;
    const design = genreDesign(verdict)!;
    expect(report.identity.subtitle).not.toMatch(/undefined|NaN|[·—{}]/u);
    for (const side of ['a-front', 'b-front'] as const) {
      const page = computePosterLayout(report, side, value);
      const mark = page.blocks.filter(block => block.kind === 'lettering');
      expect(mark).toHaveLength(1);
      expect(mark[0].design).toEqual(design);
      const { description, palette } = posterSilhouette(report, side, value, null);
      expect(description).toContain(design.name);
      expect(description).not.toContain(verdict.title);
      expect(description).not.toContain(report.topSong.name);
      expect(description).not.toContain(report.topSong.artistName);
      expect(description).not.toMatch(/Remastered|https|qnury/);
      expect(palette).toEqual(page.palette);
      for (const block of page.blocks) {
        expect(block.x + block.width).toBeLessThanOrEqual(1008);
        expect(block.y + block.height).toBeLessThanOrEqual(1848);
        if (block.kind === 'cover') continue;
        const collisions = page.blocks.filter(other => block !== other &&
          block.x < other.x + other.width && block.x + block.width > other.x &&
          block.y < other.y + other.height && block.y + block.height > other.y);
        expect(collisions).toEqual([]);
      }
    }
  }
});
