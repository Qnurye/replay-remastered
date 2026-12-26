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
    ['rock', 'ROCK', '铁杆歌迷', '路边野餐', '30', '3 张专辑'],
    ['jazz', 'JAZZ', '爵士迷', 'After Five', 'Ida Reed Trio', 'Len Webb'],
    ['hiphop', 'HIP HOP', '说唱迷', 'Kid Archer', 'Kit Vale', '5 首'],
    ['electronic', 'TECHNO', '电音迷', 'Plateau', '8 分 13 秒', '最多'],
    ['kpop', 'K-POP', '专辑党', 'Sugar High', 'Lemon Soda', '我选《Lemon Soda》'],
    ['rnb', 'R&B', '偏爱现场版', 'Wish Well', '20 首', '现场版'],
    ['soundtrack', 'OST', '原声带迷', '回南天', '10 首', '天台'],
    ['cantopop', 'CANTOPOP', '怀旧派', '1981', '2008', '《花墟》'],
  ] as const)('draws the %s sample from its own chart', (id, mark, title, ...proof) => {
    expect(linkedSample('?demo=' + id)).toBe(id);
    const source = data(id);
    delete source.personaId;
    delete source.personaLabel;
    source.source = 'apple-music';
    const report = buildReplayReport(source, undefined, 'zh');
    const { verdict } = report.portrait;
    expect(genreDesign(verdict)?.name).toBe(mark);
    expect(verdict.title).toBe(title);
    for (const part of proof) expect(verdict.aside).toContain(part);
    expect(verdict.example?.detail).toBeTruthy();
    expect(summarizeFacts(report, 'identity', 'zh').paragraphs.join('')).toContain(verdict.evidence);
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
    expect(verdict.aside).toContain('Song 1');
    expect(verdict.aside).not.toContain('Song 0');
    expect(verdict.example?.value).toBe('#2');
  });

  it('can recognize an album listener in hip hop, too', () => {
    const source = chart(['Rap', 60]);
    source.songs.slice(10, 21).forEach(song => {
      song.albumName = 'Reunion';
      song.albumId = '100';
      song.artistName = 'The Guests';
    });
    const verdict = buildReplayReport(source).portrait.verdict;
    expect(verdict.trait).toBe('albumFan');
    expect(verdict.aside).toContain('Reunion');
    expect(verdict.aside).toContain('Song 10');
    expect(verdict.example?.value).toBe('11 首');
  });

  it('ignores popular tracks from other styles and avoids unsupported fandom', () => {
    const source = chart(['Pop', 25], ['Techno', 55], ['Electronic', 20]);
    source.songs.slice(0, 25).forEach(song => {
      song.artistName = 'Other favorite';
      song.name += ' (Remix)';
    });
    const verdict = () => buildReplayReport(source, undefined, 'zh').portrait.verdict;
    expect(verdict()).toMatchObject({ subgenre: 'Techno', trait: null, aside: expect.stringContaining('Song 25') });
    source.songs[25].name = '{bad}';
    expect(verdict().aside).toBe(verdict().evidence);
    expect(verdict().aside).not.toContain('Other favorite');
  });

  it('puts the album pick on the identity cover without changing the official chart or final poster', () => {
    const report = buildReplayReport(data('kpop'), undefined, 'zh');
    const { a } = identityTracks(report);
    expect(a).toMatchObject({ rank: 2, name: 'Lemon Soda', albumName: 'Sugar High' });
    expect(report.identity.subtitle).toContain(a.name);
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
    const duet = verdict();
    expect(duet.example?.detail).toBe('#1, #2, #3, #4, #5');
    expect(duet.aside).toBe('Kid Archer 和 Kit Vale 你一首我一首，包了年榜前 5 首。');
    source.songs.find(song => song.rank === 4)!.rank = 106;
    expect(verdict().aside).not.toMatch(/你一首我一首/);
    source.songs.find(song => song.rank === 106)!.rank = 4;
    source.songs.find(song => song.rank === 5)!.artistName = 'New artist';
    expect(verdict().aside).not.toMatch(/你一首我一首/);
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
    expect(verdict().aside).toContain('21 首现场版');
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
    expect(verdict.aside).toBe('光是 The Band 的 4 张专辑，就有 13 首歌上榜。');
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
      expect(description).toContain(verdict.title);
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
