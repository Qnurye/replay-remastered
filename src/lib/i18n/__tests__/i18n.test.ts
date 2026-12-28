import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { buildReplayReport, buildReportState } from '../../analytics';
import { sanitizeDisplayText } from '../../copy/zh';
import { loadDemoScenario } from '../../demo/datasets';
import { computePosterLayout } from '../../poster/render-poster';
import { LOCALE_LIST, detectLocale, formatCountryName, getLocale, setLocale, t } from '../index';
import type { MessageKey } from '../messages';
import { MESSAGES } from './catalog';
import { listenerNotes } from '../listener-notes';
import { listenerTitles } from '../listener-titles';
import { privacyPolicy } from '../privacy-policy';
import { methods } from '../methods';
import { reportEntry } from '../report-entry';
import { factsSummaryCopy } from '../facts-summary';
import { eraExplain } from '../era-explain';
import { formatRecordRank } from '../record-rank';
import { catalogLang } from '../catalog-language';
import { APP_TITLE } from '../../season';

afterEach(() => {
  vi.unstubAllGlobals();
  setLocale('zh');
});

function datasetFor(id: Parameters<typeof loadDemoScenario>[0]) {
  const demo = loadDemoScenario(id);
  if (demo.kind !== 'dataset') throw new Error(id);
  return demo.dataset;
}

it('names the poster choices and GitHub actions in Chinese', () => {
  expect(t('slide10.coverOne')).toBe('最多播放');
  expect(t('slide10.coverTwo')).toBe('年龄代表');
  expect(t('slide10.alternateCover')).toBe('另一首');
  expect(t('github.open')).toBe('在 GitHub 上查看项目');
  expect(t('github.invite')).toBe('喜欢这份年报吗？');
  expect(t('github.star')).toBe('去 GitHub 点个 Star');
});

it.each(LOCALE_LIST)('distinguishes the fallback cover, listening stats and GitHub actions in $value', ({ value: locale }) => {
  const copy = MESSAGES[locale];
  const covers = [copy['slide10.coverOne'], copy['slide10.coverTwo'], copy['slide10.alternateCover']];
  expect(new Set(covers).size).toBe(3);
  expect(covers.join('')).not.toMatch(/[0-9{}]/);
  expect(new Set([copy['poster.peakMonth'], copy['poster.peakHour'], copy['poster.ageLabel']]).size).toBe(3);
  expect(copy['github.open']).toContain('GitHub');
  expect(copy['github.star']).toContain('GitHub');
  expect(copy['github.star']).not.toBe(copy['github.open']);
  expect(copy['github.invite']).toMatch(/[?？]$/);
});

it.each(LOCALE_LIST)('shares posters under the plain site name in $value', ({ value: locale }) => {
  expect(t('app.title', undefined, locale)).toBe(APP_TITLE);
});

it('describes the site before its name in every page title and serves the Chinese title in the first document', () => {
  const titles = LOCALE_LIST.map(({ value }) => MESSAGES[value]['page.title']);
  expect(new Set(titles).size).toBe(LOCALE_LIST.length);
  for (const title of titles) {
    expect(title).toContain('Apple Music');
    expect(title.endsWith(` | ${APP_TITLE}`), title).toBe(true);
  }
  expect(readFileSync('index.html', 'utf8')).toContain(`<title>${MESSAGES.zh['page.title']}</title>`);
});

it.each([
  ['zh', '网站文件', '刷新', '关闭当前报告'],
  ['zh-TW', '網站檔案', '重新載入', '關閉目前的報告'],
  ['en', 'site files', 'Reload', 'close the current report'],
  ['ja', 'ファイル', '再読み込み', 'レポートは閉じます'],
  ['ko', '사이트 파일', '새로고침', '리포트가 닫혀요'],
  ['fr', 'fichiers du site', 'Actualisez', 'fermera ce bilan'],
  ['es', 'archivos del sitio', 'Recarga', 'cerrará este informe'],
] as const)('explains page reloads and warns only about an open report in %s', (locale, files, reload, warning) => {
  const copy = MESSAGES[locale];
  for (const message of [copy['common.loadFailed'], copy['common.reportLoadFailed']]) {
    expect(message).toContain(files);
    expect(message).toContain(reload);
    expect(message).not.toContain('Apple Music');
  }
  expect(copy['common.loadFailed']).not.toContain(warning);
  expect(copy['common.reportLoadFailed']).toContain(warning);
});

it('matches all translation keys, values and placeholders across every locale', () => {
  const keys = Object.keys(MESSAGES.zh) as MessageKey[];
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [locale, bundle] of Object.entries(MESSAGES)) {
    expect(Object.keys(bundle).sort(), locale).toEqual(keys.sort());
    for (const key of keys) {
      const zh = MESSAGES.zh[key];
      const localized = bundle[key];
      if (key !== 'slide08.sloganAfter') {
        expect(zh.trim(), key).toBeTruthy();
        expect(localized.trim(), `${locale}.${key}`).toBeTruthy();
      }
      expect(placeholders(localized), `${locale}.${key}`).toEqual(placeholders(zh));
    }
  }
});

it.each(LOCALE_LIST)('keeps the top songs heading and most played labels independent of runtime parameters and ranks in $value', ({ value: locale }) => {
  expect(t('chapter.top-songs', undefined, locale)).not.toMatch(/[{}]/);
  expect(t('slide05.topOne', undefined, locale)).not.toMatch(/[0-9#]/);
  expect(t('slide05.avgYear', { year: 1992 }, locale)).toContain('1992');
});

it.each([
  ['zh',
    '听得最多的 50 首单曲里，来自同一张专辑的有', '听得最多的 50 首单曲里，来自同一位艺人的有',
    '其中听得最多的是来自 2020 年的《Track》。', '其中最能代表你音乐年龄的是来自 2020 年的《Track》。'],
  ['zh-TW',
    '聽得最多的 50 首單曲裡，來自同一張專輯的有', '聽得最多的 50 首單曲裡，來自同一位藝人的有',
    '其中聽得最多的是來自 2020 年的《Track》。', '其中最能代表你音樂年齡的是來自 2020 年的《Track》。'],
] as const)('connects chart counts and listening age in %s', (locale, album, artist, most, age) => {
  const scope = t('slide04.mostHeard', { base: 50 }, locale);
  expect(t('slide04.namedKicker', { scope, name: '《Modal Soul》' }, locale)).toBe(
    locale === 'zh' ? '听得最多的 50 首单曲里，来自专辑《Modal Soul》的有' : '聽得最多的 50 首單曲裡，來自專輯《Modal Soul》的有',
  );
  expect(t('slide04.kicker', { scope }, locale)).toBe(album);
  expect(t('slide04.artistKicker', { scope }, locale)).toBe(artist);
  expect(eraExplain(locale, 'a', 'release', 'Track', 2020)).toBe(most);
  for (const origin of ['release', 'composition'] as const) {
    expect(eraExplain(locale, 'b', origin, 'Track', 2020)).toBe(age);
  }
});

it('spaces Latin composer names and counts credited chart entries', () => {
  expect(listenerNotes.zh.composer('Bach', 17)).toBe('不知道 Bach 自己听会更喜欢谁的版本。');
  expect(listenerNotes['zh-TW'].composer('Bach', 17)).toBe('恭喜 Bach，17 首上榜。請本人上台領獎。');
  expect(listenerNotes['zh-TW'].composer('巴赫', 12)).toBe('恭喜巴赫，12 首上榜。請本人上台領獎。');
});

it('only displays genuine annual ranks and distinguishes recording and release years', () => {
  for (const rank of [1, 2, 3, 17]) expect(formatRecordRank('zh', rank)).toBe(`年度单曲榜第 ${rank} 名`);
  for (const { value } of LOCALE_LIST) {
    expect(formatRecordRank(value)).toBe('');
    expect(formatRecordRank(value, 2)).toBe(t('poster.songRank', { rank: 2 }, value));
    const years = (['slide09.recorded', 'slide09.released'] as const).map(key => t(key, { year: 1981 }, value));
    expect(years.every(label => label.includes('1981') && label !== '1981')).toBe(true);
    expect(new Set(years).size).toBe(2);
  }
});

it.each(LOCALE_LIST)('uses actual counts and names for listening preferences in $value', ({ value: locale }) => {
  const notes = listenerNotes[locale];
  for (const fact of [notes.genre(43, 82, 'R&B'), notes.mix(43, 82), notes.favorites(43, 82)]) {
    expect(fact).toContain('43');
    expect(fact).toContain('82');
    expect(fact).not.toMatch(/[{}·—]|undefined/);
  }
  expect(notes.composer('Example Composer', 17)).toContain('Example Composer');
  expect(notes.catalog('Example Artist')).toContain('Example Artist');
  if (locale === 'zh') {
    expect(notes.newLeader('Example Track', 25)).toBe('刚发出来就这么抓耳朵，明年得什么歌才压得住它？');
    expect(notes.album('Example Album', 5, 50)).toBe('怎么往下翻老是《Example Album》的封面？');
    expect(notes.shuffle(13)).toBe('推荐算法大概已经放弃给我分类了。');
    expect(notes.oldies(76)).toBe('前奏一响，没有一首肯报年纪。');
    return;
  }
  expect(notes.album('Example', 43, 82)).toContain('43');
  expect(notes.album('Example', 43, 82)).toContain('82');
  expect(notes.newLeader('Example Track', 25)).toContain('Example Track');
  expect(notes.newLeader('Example Track', 25)).toContain('25');
  expect(notes.composer('Example Composer', 17)).toContain('17');
  expect(notes.album('Example Album', 5, 50)).toContain('Example Album');
  expect(notes.shuffle(13)).toContain('13');
  expect(notes.oldies(76)).toContain('76');
});

it('states the report benefit before giving import instructions', () => {
  expect(t('slide10.richerReport')).toBe('查看更丰富的报告');
  for (const { value: locale } of LOCALE_LIST) {
    const title = t('tierB.title', undefined, locale);
    const subtitle = t('tierB.guideSubtitle', undefined, locale).trim();
    expect(t('slide10.richerReport', undefined, locale), locale).not.toBe(title);
    expect(subtitle, locale).toBeTruthy();
    expect(subtitle, locale).not.toBe(title);
    expect(subtitle, locale).not.toContain('{details}');
    expect(t('tierB.guideStep1', undefined, locale), locale).toContain('privacy.apple.com');
  }
});

it.each(LOCALE_LIST)('gives distinct import recovery instructions in $value', ({ value: locale }) => {
  const messages = MESSAGES[locale];
  const failures = ['noHistory', 'noPlays', 'nestedZip', 'zipError', 'parseError', 'loadFailed', 'loadTimeout'] as const;
  const copy = failures.map(reason => t(`tierB.${reason}`, { year: 2025 }, locale));
  expect(new Set(copy).size).toBe(failures.length);
  expect(copy.join(' ')).not.toMatch(/tierB\.|[{}]/);
  expect(messages['tierB.csvHint']).toContain('Apple Music Activity');
  expect(messages['tierB.csvHint']).toContain('CSV');
  expect(messages['tierB.noHistory']).toContain('CSV');
  expect(copy.join(' ')).not.toMatch(/Play History|Play Activity/);
  expect(messages['tierB.nestedZip']).toContain('CSV');
  expect(messages['tierB.zipError']).toContain('ZIP');
  expect(t('tierB.noPlays', { year: 2025 }, locale)).toContain('2025');
  expect(messages['tierB.loadTimeout'] + messages['tierB.loadFailed']).not.toMatch(/ZIP|CSV/);
});

it.each(LOCALE_LIST)('keeps titles, chart notices and poster text in $value', ({ value: locale }) => {
  const titles = Object.values(listenerTitles[locale]);
  expect(titles.every(label => label.trim().length > 0)).toBe(true);
  expect(Object.keys(listenerTitles[locale]).sort()).toEqual(Object.keys(listenerTitles.zh).sort());
  expect(new Set(titles).size).toBe(titles.length);
  const report = buildReplayReport(datasetFor('curator-2026'), undefined, locale);
  const title = listenerTitles[locale].mixed;
  expect(report.identity.label).toBe(title);
  expect(report.portrait.verdict.title).toBe(title);
  report.source = 'local';
  report.portrait.verdict.title = report.identity.label = 'Private track';
  const blocks = computePosterLayout(report, 'b-front', locale).blocks;
  const copy = blocks.flatMap(block => block.kind === 'text' ? [block.text] : []);
  expect(copy).not.toContain(title);
  expect(copy).not.toContain('Private track');
  const sparse = buildReportState(datasetFor('edge-sparse'), undefined, locale);
  if (sparse.kind !== 'sparse') throw new Error(sparse.kind);
  expect(sparse.message).toBe(t('report.shortChart', { year: sparse.report.year, count: sparse.songCount }, locale));
  const old = buildReportState(datasetFor('edge-outdated-year'), undefined, locale);
  if (old.kind !== 'ready') throw new Error(old.kind);
  expect(old.warning?.message).toBe(t('report.previousYear', { expected: 2026, year: old.report.year }, locale));
});

it.each([
  ['zh-Hant', 'zh-TW'], ['zh_TW', 'zh-TW'], ['zh-HK', 'zh-TW'], ['zh-MO', 'zh-TW'],
  ['zh-Hant-CN', 'zh-TW'], ['yue-HK', 'zh-TW'], ['zh-Hans-HK', 'zh'], ['zh-SG', 'zh'], ['zh-CN', 'zh'],
])('chooses the Chinese script for %s unless the listener chose a language', (language, locale) => {
  const localStorage = { getItem: vi.fn<() => string | null>(() => null) };
  vi.stubGlobal('window', { navigator: { language }, localStorage });
  expect(detectLocale()).toBe(locale);
  localStorage.getItem.mockReturnValue('en');
  expect(detectLocale()).toBe('en');
});

it('recognizes Traditional catalog text without treating shared characters, kana or hangul as hints', () => {
  expect(catalogLang('zh', '繁體中文')).toBe('zh-Hant');
  expect(catalogLang('en', '愛的代價')).toBe('zh-Hant');
  expect(catalogLang('zh', '我哋')).toBe('zh-Hant');
  expect(catalogLang('en', '你喺度嗎')).toBe('zh-Hant');
  expect(catalogLang('en', '𠵱家')).toBe('zh-Hant');
  expect(catalogLang('zh', '㖿')).toBe('zh-Hant');
  expect(catalogLang('zh', '𪜶的歌')).toBe('zh-Hant');
  expect(catalogLang('en', '𠮶日')).toBe('zh-Hant');
  expect(catalogLang('zh', 'ㄅㄆㄇ')).toBe('zh-Hant');
  expect(catalogLang('zh', '月光', '佢哋')).toBe('zh-Hant');
  expect(catalogLang('en', '月光')).toBeUndefined();
  expect(catalogLang('en', 'ライブ', '佢哋')).toBeUndefined();
  expect(catalogLang('zh', '風箏')).toBe('zh-Hant');
  expect(catalogLang('zh-TW', '月光')).toBe('zh-Hant');
  expect(catalogLang('zh-TW', 'Feather', 'Nujabes')).toBeUndefined();
  expect(catalogLang('en', '月亮代表我的心', '鄧麗君')).toBe('zh-Hant');
  expect(catalogLang('zh', '月亮代表我的心', '邓丽君')).toBeUndefined();
  expect(catalogLang('ja', '坂本龍一')).toBeUndefined();
  expect(catalogLang('zh', '降 E♭ 夜曲', '髙橋𠮷野')).toBeUndefined();
  expect(catalogLang('zh', '華のワルツ')).toBeUndefined();
  expect(catalogLang('zh', '음악', '樂')).toBeUndefined();
});

it('defaults to Chinese on the server and synchronizes the language, title and font families', () => {
  expect(detectLocale()).toBe('zh');
  const localStorage = { getItem: vi.fn(() => null), setItem: vi.fn() };
  vi.stubGlobal('window', { navigator: { language: 'en-US' }, localStorage });
  const setProperty = vi.fn();
  vi.stubGlobal('document', { documentElement: { lang: '', style: { setProperty } }, title: '' });
  expect(detectLocale()).toBe('en');
  for (const { value: locale, htmlLang } of LOCALE_LIST) {
    setProperty.mockClear();
    document.title = '';
    setLocale(locale);
    expect(document.documentElement.lang).toBe(htmlLang);
    expect(document.title).toBe(t('page.title'));
    const region = locale === 'zh-TW' ? 'TC' : locale === 'ja' ? 'JP' : locale === 'ko' ? 'KR' : 'SC';
    expect(setProperty).toHaveBeenCalledWith('--font-display', expect.stringContaining('Replay Display ' + region));
    expect(setProperty).toHaveBeenCalledWith('--font-body', expect.stringContaining('Replay Text ' + region));
    expect(localStorage.setItem).toHaveBeenCalledWith(expect.any(String), locale);
  }
  expect(formatCountryName('US', 'en')).toBe('United States');
});

const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}。、「」《》：，（）]/u;

it.each(['curator-2026', 'classical-archivist', 'singles-chaser'] as const)('localizes %s without translating catalog names', id => {
  setLocale('en');
  const dataset = datasetFor(id);
  const state = buildReportState(dataset);
  if (state.kind !== 'ready') throw new Error(state.kind);
  const { report } = state;
  const { portrait, genreMap, releaseEra, newVsOld, artistsAndAlbums, composers } = report;
  const names = dataset.songs.flatMap(song => [song.name, song.artistName, song.albumName])
    .map(sanitizeDisplayText).filter(name => cjk.test(name)).sort((a, b) => b.length - a.length);
  function english(value: unknown) {
    const text = names.reduce((result, name) => result.replaceAll(name, ''), JSON.stringify(value));
    expect(text).not.toMatch(cjk);
  }
  english([portrait.verdict.title, portrait.verdict.aside, report.identity, report.personaLabel, report.ribbonVerdict]);
  for (const chapter of Object.values(portrait.cues)) english(chapter);
  for (const section of portrait.facts) english(section);
  english([portrait.craft.origins, genreMap.genres.map(genre => genre.name), newVsOld.stanceLabel]);
  for (const chapter of [releaseEra, newVsOld, genreMap, artistsAndAlbums, composers]) english([chapter.headline, chapter.judgment]);
  for (const variant of ['a-front', 'b-front'] as const) {
    const labels = computePosterLayout(report, variant).blocks.filter(block => block.kind === 'text').map(block => block.text);
    english(labels);
    expect(labels).toContain('Demo');
    expect(labels.at(-1)).toBe('replay.qnury.es/26');
    expect(labels).not.toContain('Not affiliated with Apple');
    expect(labels).toEqual(expect.arrayContaining(['Listening Age', `${portrait.age.listeningAge} yrs`]));
  }
});

it('uses an explicit locale without changing the active locale', () => {
  const dataset = datasetFor('edge-sparse');
  const state = buildReportState(dataset, undefined, 'en');
  if (state.kind !== 'sparse') throw new Error(state.kind);
  expect(state.message).not.toMatch(cjk);
  const report = buildReplayReport(dataset, undefined, 'en');
  expect(report.identity).toEqual(state.report.identity);
  expect(computePosterLayout(report, 'a-front', 'zh').blocks).toContainEqual(expect.objectContaining({ text: '听歌高峰' }));
  report.source = 'apple-music';
  expect(computePosterLayout(report, 'a-front', 'en').blocks).toContainEqual(expect.objectContaining({ text: 'Listening peaks' }));
  expect(getLocale()).toBe('zh');
  setLocale('en');
  const old = buildReportState(datasetFor('edge-outdated-year'));
  if (old.kind !== 'ready') throw new Error(old.kind);
  expect(old.warning?.message).toContain(String(old.report.year));
  expect(old.warning?.message).not.toMatch(cjk);
  expect(JSON.stringify(buildReportState(datasetFor('edge-empty')))).not.toMatch(cjk);
});

it('keeps middle dots and em dashes out of every locale bundle', () => {
  const bundles = [MESSAGES, listenerTitles, privacyPolicy, methods, reportEntry, factsSummaryCopy];
  for (const bundle of bundles) {
    expect(JSON.stringify(bundle)).not.toMatch(/[·—]/);
  }
  for (const { value: locale } of LOCALE_LIST) {
    expect(eraExplain(locale, 'a', 'release', 'Track', 2020)).not.toMatch(/[·—]/);
    expect(eraExplain(locale, 'b', 'composition', 'Work', 1741)).not.toMatch(/[·—]/);
    expect(formatRecordRank(locale, 2)).not.toContain('—');
    expect(formatRecordRank(locale, 2)).not.toContain(String.fromCodePoint(183));
  }
});
