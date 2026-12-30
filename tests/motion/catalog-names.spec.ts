import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory, openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, expect, test, turn } from './report';

test.use({ reducedMotion: 'reduce' });

const tracks = [
  { id: '1721464906', english: 'Sunny Day', chinese: '晴天', albumId: '1721464893', album: 'Yeh, Hwei-Mei' },
  { id: '1721455873', english: 'Blue and White Porcelain', chinese: '青花瓷', albumId: '1721455530', album: 'Jay Chou On The Run' },
];
const csv = [
  'Date Played,Track Identifier,Track Description,Play Count,Country',
  ...tracks.map(({ id, english }, i) => [REPORT_YEAR + '0' + (i + 1) + '01', id, 'Jay Chou - ' + english, 3 - i, 'United States'].join(',')),
].join('\n');

async function chooseLanguage(page: Page, language: string) {
  await action(page, 'language-open').click();
  await page.locator(`[data-action="language-select"][lang="${language}"]`).click();
  await expect(page.locator('html')).toHaveAttribute('lang', language);
}

async function importWithCatalog(page: Page) {
  await action(page, 'history-open').click();
  await action(page, 'import-upload').click();
  await page.locator('input[type=file]').setInputFiles({ name: 'plays.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await continueFromNotice(page);
}

test('Apple songs, artist and album charts follow the language without changing the selections', async ({ page }) => {
  await openLogin(page);
  const languages: string[] = [];
  let connections = 0;
  const songs = tracks.map(({ id, english, album }) => ({
    id, type: 'songs', attributes: {
      name: english, artistName: 'Jay Chou', albumName: album,
      url: 'https://music.apple.com/us/song/' + id, durationInMillis: 210000, genreNames: ['Mandopop'],
    },
  }));
  const albums = tracks.map(({ albumId, album }) => ({
    id: albumId, type: 'albums', attributes: { name: album, artistName: 'Jay Chou', url: 'https://music.apple.com/us/album/' + albumId },
  }));
  const artist = { id: '300117743', type: 'artists', attributes: { name: 'Jay Chou', url: 'https://music.apple.com/us/artist/300117743' } };
  await page.route('https://api.music.apple.com/**', route => {
    const url = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.searchParams.get('filter[year]') === 'latest') {
      connections++;
      const annual = {
        id: String(REPORT_YEAR), type: 'music-summaries', attributes: { year: REPORT_YEAR, period: 'year' },
        views: { 'top-songs': { data: songs }, 'top-albums': { data: albums }, 'top-artists': { data: [artist] } },
      };
      return route.fulfill({ headers, json: { data: [annual] } });
    }
    const language = url.searchParams.get('l');
    const traditional = language === 'zh-Hant-TW';
    const artistName = traditional ? '周杰倫' : '周杰伦';
    const records = [traditional ? '葉惠美' : '叶惠美', '我很忙'];
    if (language && url.pathname === '/v1/catalog/us/artists') {
      return route.fulfill({ headers, json: { data: [{ ...artist, attributes: { name: artistName } }] } });
    }
    if (language && url.pathname === '/v1/catalog/us/albums') {
      const data = albums.map(({ id, type }, i) => ({ id, type, attributes: { name: records[i], artistName } }));
      return route.fulfill({ headers, json: { data: data.reverse() } });
    }
    if (language && url.pathname === '/v1/catalog/us/songs') {
      languages.push(language);
      const data = tracks.map(({ id, chinese }, i) => ({
        type: 'songs', id, attributes: { name: chinese, artistName, albumName: records[i] },
      }));
      return route.fulfill({ headers, json: { data: data.reverse() } });
    }
    return route.fulfill({ headers, json: { data: [] } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  await expect(page.locator('[data-slide="color-ribbon"] .now-playing')).toContainText('晴天');
  await turn(page, 'top-song');
  await expect(page.locator('.title-block .title')).toHaveText('周杰伦');
  await expect(action(page, 'song-link')).toHaveText('晴天');
  await expect(action(page, 'album-link')).toHaveText('叶惠美');
  await turn(page, 'top-songs');
  const rows = page.locator('.glass-row .name');
  const subtitles = page.locator('.glass-row .meta');
  await expect(rows).toHaveText(['晴天', '青花瓷']);
  await expect(subtitles).toHaveText(['周杰伦', '周杰伦']);
  await action(page, 'song-select').nth(1).click();
  await action(page, 'menu-open').click();
  await chooseLanguage(page, 'en');
  await expect(rows).toHaveText(['Sunny Day', 'Blue and White Porcelain']);
  await expect(subtitles).toHaveText(['Jay Chou', 'Jay Chou']);
  await chooseLanguage(page, 'zh-TW');
  await expect(rows).toHaveText(['晴天', '青花瓷']);
  await expect(subtitles).toHaveText(['周杰倫', '周杰倫']);
  await chooseLanguage(page, 'zh-CN');
  await action(page, 'sheet-close').click();
  await expect(action(page, 'song-select').nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(action(page, 'song-link')).toHaveAttribute('href', songs[1].attributes.url);
  await expect(action(page, 'song-link')).toHaveText('青花瓷');
  await turn(page, 'artists-albums');
  const albumLink = action(page, 'album-link');
  await expect(albumLink).toHaveText('叶惠美');
  await expect(page.locator('.caption-artist').first()).toHaveText('周杰伦');
  await action(page, 'albums-toggle').click();
  await action(page, 'album-select').nth(1).click();
  await expect(albumLink).toHaveText('我很忙');
  await action(page, 'menu-open').click();
  await chooseLanguage(page, 'en');
  await expect(albumLink).toHaveText('Jay Chou On The Run');
  await expect(albumLink).toHaveAttribute('href', albums[1].attributes.url);
  await chooseLanguage(page, 'zh-TW');
  await action(page, 'sheet-close').click();
  await expect(albumLink).toHaveText('我很忙');
  await expect(page.locator('.caption-artist').first()).toHaveText('周杰倫');
  await action(page, 'artists-toggle').click();
  await action(page, 'artist-select').first().click();
  await expect(action(page, 'artist-link')).toHaveText('周杰倫');
  await expect(action(page, 'artist-link')).toHaveAttribute('href', artist.attributes.url);
  await action(page, 'menu-open').click();
  await chooseLanguage(page, 'zh-CN');
  await action(page, 'sheet-close').click();
  await expect(action(page, 'artist-link')).toHaveText('周杰伦');
  await expect(action(page, 'artist-link')).toHaveAttribute('href', artist.attributes.url);
  expect(connections).toBe(1);
  expect(languages).toEqual(['zh-Hans-CN', 'zh-Hant-TW']);
});

test('changing the language of an offline import never sends its catalog IDs to Apple', async ({ page }) => {
  await prepareLogin(page);
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://api.music.apple.com/')) requests.push(request.url());
  });
  await importOfflineHistory(page, csv);
  await continueFromNotice(page);
  await turn(page, 'top-songs');
  await action(page, 'menu-open').click();
  await chooseLanguage(page, 'en');
  await chooseLanguage(page, 'zh-CN');
  await action(page, 'sheet-close').click();
  await expect(page.locator('.glass-row .name')).toHaveText(['Sunny Day', 'Blue and White Porcelain']);
  await expect(page.locator('.glass-row .meta')).toHaveText(['Jay Chou', 'Jay Chou']);
  expect(requests).toEqual([]);
});

test('an online import updates the open report and ignores results for a language the listener left', async ({ page }) => {
  await prepareLogin(page);
  let release!: () => void;
  const stalled = new Promise<void>(resolve => { release = resolve; });
  const languages: string[] = [];
  await page.route('https://api.music.apple.com/v1/catalog/**', async route => {
    const params = new URL(route.request().url()).searchParams;
    const language = params.get('l');
    if (language) languages.push(language);
    if (language === 'ja') await stalled;
    const data = tracks.map(({ id, english, chinese }) => ({
      id, type: 'songs', attributes: {
        name: language === 'ja' ? 'Stale title' : language ? chinese : english,
        artistName: language === 'ja' ? 'Stale artist' : language ? '周杰伦' : 'Jay Chou',
        albumName: 'Album', durationInMillis: 210000,
        genreNames: ['Mandopop'], url: 'https://music.apple.com/us/song/' + id,
      },
    }));
    await route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { data } });
  });
  await importWithCatalog(page);
  await turn(page, 'top-songs');
  const rows = page.locator('.glass-row .name');
  await expect(rows).toHaveText(['晴天', '青花瓷']);
  await action(page, 'menu-open').click();
  try {
    const started = page.waitForRequest(request => {
      const url = new URL(request.url());
      return url.hostname === 'api.music.apple.com' && url.searchParams.get('l') === 'ja';
    });
    await chooseLanguage(page, 'ja');
    await started;
    await chooseLanguage(page, 'en');
    await expect(rows).toHaveText(['Sunny Day', 'Blue and White Porcelain']);
  } finally {
    release();
  }
  await chooseLanguage(page, 'zh-CN');
  await expect(rows).toHaveText(['晴天', '青花瓷']);
  await expect(page.locator('.glass-row .meta')).toHaveText(['周杰伦', '周杰伦']);
  await action(page, 'sheet-close').click();
  await expect(action(page, 'song-link')).toHaveText('晴天');
  expect(languages).toEqual(['zh-Hans-CN', 'ja']);
});

test('composer and genre selections survive language changes even when labels coincide', async ({ page }) => {
  await prepareLogin(page);
  await page.route('https://api.music.apple.com/v1/catalog/**', route => {
    const localized = new URL(route.request().url()).searchParams.has('l');
    const data = tracks.map(({ id, english, chinese, album }, i) => ({
      id, type: 'songs', attributes: {
        name: localized ? chinese : english, artistName: 'Jay Chou', albumName: album,
        composerName: localized ? '同名' : 'Composer ' + (i + 1), durationInMillis: 210000,
        genreNames: [localized ? '流行' : ['Pop', 'Mandopop'][i]], url: 'https://music.apple.com/us/song/' + id,
      },
    }));
    return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { data } });
  });
  await importWithCatalog(page);
  const slide = page.locator('.slide-frame');
  let next = 2;
  while (await slide.getAttribute('data-slide') !== 'composers') await turn(page, next++);
  const credits = action(page, 'credit-select');
  await expect(credits.locator('.name')).toHaveText(['同名', '同名']);
  await credits.nth(1).click();
  await action(page, 'menu-open').click();
  await chooseLanguage(page, 'en');
  await expect(page.locator('.credit-label')).toHaveText('Composer 2');
  await chooseLanguage(page, 'zh-CN');
  await action(page, 'sheet-close').click();
  await expect(page.locator('.credit-label')).toHaveText('同名');
  await expect(credits.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await turn(page, next);
  const genres = action(page, 'genre-select');
  await expect(genres.locator('.name')).toHaveText(['流行', '流行']);
  await genres.nth(1).click();
  await action(page, 'menu-open').click();
  await chooseLanguage(page, 'en');
  await action(page, 'sheet-close').click();
  await expect(genres.locator('.name')).toHaveText(['Pop', 'Mandopop']);
  await expect(genres.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(action(page, 'genre-key').nth(1)).toHaveAttribute('aria-pressed', 'true');
});
