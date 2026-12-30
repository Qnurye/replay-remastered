import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory, openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, expect, test, turn } from './report';

test.use({ reducedMotion: 'reduce' });

const tracks = [
  { id: '1721464906', english: 'Sunny Day', chinese: '晴天' },
  { id: '1721455873', english: 'Blue and White Porcelain', chinese: '青花瓷' },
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

test('the same Apple chart follows the selected language without leaving the selected track', async ({ page }) => {
  await openLogin(page);
  const languages: string[] = [];
  let connections = 0;
  const songs = tracks.map(({ id, english }, i) => ({
    id, type: 'songs', attributes: {
      name: english, artistName: 'Jay Chou', albumName: 'Album ' + i,
      url: 'https://music.apple.com/us/song/' + id, durationInMillis: 210000, genreNames: ['Mandopop'],
    },
  }));
  await page.route('https://api.music.apple.com/**', route => {
    const url = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.searchParams.get('filter[year]') === 'latest') {
      connections++;
      const annual = {
        id: String(REPORT_YEAR), type: 'music-summaries', attributes: { year: REPORT_YEAR, period: 'year' },
        views: { 'top-songs': { data: songs } },
      };
      return route.fulfill({ headers, json: { data: [annual] } });
    }
    const language = url.searchParams.get('l');
    if (language && url.pathname === '/v1/catalog/us/songs') {
      languages.push(language);
      const data = tracks.map(({ id, chinese }) => ({ type: 'songs', id, attributes: { name: chinese } }));
      return route.fulfill({ headers, json: { data: data.reverse() } });
    }
    return route.fulfill({ headers, json: { data: [] } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  await expect(page.locator('[data-slide="color-ribbon"] .now-playing')).toContainText('晴天');
  await turn(page, 'top-song');
  await expect(page.locator('.title-block .title')).toHaveText('晴天');
  await turn(page, 'top-songs');
  const rows = page.locator('.glass-row .name');
  await expect(rows).toHaveText(['晴天', '青花瓷']);
  await action(page, 'song-select').nth(1).click();
  await action(page, 'menu-open').click();
  await chooseLanguage(page, 'en');
  await expect(rows).toHaveText(['Sunny Day', 'Blue and White Porcelain']);
  await chooseLanguage(page, 'zh-TW');
  await expect(rows).toHaveText(['晴天', '青花瓷']);
  await chooseLanguage(page, 'zh-CN');
  await action(page, 'sheet-close').click();
  await expect(action(page, 'song-select').nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(action(page, 'song-link')).toHaveAttribute('href', songs[1].attributes.url);
  await expect(action(page, 'song-link')).toHaveText('青花瓷');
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
        artistName: 'Jay Chou', albumName: 'Album', durationInMillis: 210000,
        genreNames: ['Mandopop'], url: 'https://music.apple.com/us/song/' + id,
      },
    }));
    await route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { data } });
  });
  await action(page, 'history-open').click();
  await action(page, 'import-upload').click();
  await page.locator('input[type=file]').setInputFiles({ name: 'plays.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await continueFromNotice(page);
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
  await action(page, 'sheet-close').click();
  await expect(action(page, 'song-link')).toHaveText('晴天');
  expect(languages).toEqual(['zh-Hans-CN', 'ja']);
});
