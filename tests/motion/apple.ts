import type { Page } from '@playwright/test';
import JSZip from 'jszip';
import { REPORT_YEAR } from '../../src/lib/season';
import { action, expect, frames } from './report';

export async function importOfflineHistory(page: Page, csv?: string) {
  await action(page, 'history-open').click();
  await action(page, 'import-upload').click();
  await page.locator('.catalog input').first().uncheck();
  const history = csv ?? [
    'Date Played,Play Duration Milliseconds,Track Description,Play Count',
    ...Array.from({ length: 12 }, (_, i) => [REPORT_YEAR * 10000 + (i + 1) * 100 + 15, 240000, `Artist ${i} - Song ${i}`, 2].join(',')),
  ].join('\n');
  const zip = new JSZip().file('Apple Music - Play History Daily Tracks.csv', history);
  await page.locator('input[type=file]').setInputFiles({
    name: 'history.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }),
  });
}

type LoginChart = 'annual' | 'monthly' | 'previews' | {
  coverColors: readonly string[];
  albums?: readonly number[];
  topAlbums?: readonly number[];
  previews?: boolean;
};

export async function prepareLogin(page: Page, chart: LoginChart = 'annual', entry = '/') {
  const hasPreviews = typeof chart === 'string' ? chart === 'previews' : chart.previews;
  const coverColors = typeof chart === 'string' ? [] : chart.coverColors;
  const albums = (typeof chart === 'object' && chart.albums) || Array.from({ length: 12 }, (_, index) => index);
  const topAlbums = typeof chart === 'object' && chart.topAlbums;
  const coverColor = (index: number) => coverColors[index] ?? '223344';
  await page.route('https://api.music.apple.com/**', route => {
    const url = new URL(route.request().url());
    const songs = albums.map((album, index) => ({
      type: 'songs', id: String(101 + index),
      attributes: {
        artwork: { width: 1200, height: 1200, bgColor: coverColor(album), url: 'https://is1-ssl.mzstatic.com/art/' + album + '/{w}x{h}bb.{f}' },
        name: 'Song ' + index, artistName: 'Artist ' + album, albumName: 'Album ' + album,
        releaseDate: (REPORT_YEAR - album) + '-02-01', genreNames: ['Jazz'],
        ...(chart === 'monthly' && { durationInMillis: 180000 }),
        ...(hasPreviews && { previews: [{ url: 'https://preview.invalid/' + index }] }),
      },
    }));
    const annual = {
      id: String(REPORT_YEAR), type: 'music-summaries', attributes: { year: REPORT_YEAR, period: 'year' },
      views: {
        'top-songs': { data: songs },
        ...(topAlbums && { 'top-albums': { data: topAlbums.map(album => ({
          type: 'albums', id: String(701 + album),
          attributes: { name: 'Album ' + album, artistName: 'Artist ' + album, artwork: songs[albums.indexOf(album)].attributes.artwork },
        })) } }),
      },
    };
    const months = chart === 'monthly' ? songs.map((song, index) => ({
      id: REPORT_YEAR + '-' + (index + 1), type: 'music-summaries',
      attributes: { year: REPORT_YEAR, period: 'month', month: index + 1 },
      views: {
        'top-songs': { data: [song] },
        'top-artists': { data: [{
          type: 'artists', id: String(501 + index),
          attributes: {
            name: `Monthly Artist ${index + 1}`, artwork: song.attributes.artwork,
            url: `https://music.apple.com/us/artist/${501 + index}`,
          },
        }] },
        ...(index % 2 === 0 && { 'top-albums': { data: [{
          type: 'albums', id: String(701 + index),
          attributes: {
            name: `Monthly Album ${index + 1}`, artistName: `Monthly Artist ${index + 1}`, artwork: song.attributes.artwork,
            url: `https://music.apple.com/us/album/${701 + index}`,
          },
        }] } }),
      },
    })) : [];
    const data = url.searchParams.get('filter[year]') === 'latest' ? [annual, ...months] : [];
    return route.fulfill({ json: { data }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.addInitScript(() => {
    Object.assign(window, {
      MusicKit: {
        configure: async () => ({
          authorize: () => new Promise((resolve, reject) => {
            const root = document.documentElement;
            root.dataset.loginCount = String(Number(root.dataset.loginCount ?? 0) + 1);
            window.addEventListener('accept-login', () => resolve('synthetic'), { once: true });
            window.addEventListener('cancel-login', event => {
              delete document.documentElement.dataset.authorizing;
              reject(event instanceof CustomEvent ? event.detail : Error('cancelled'));
            }, { once: true });
            document.documentElement.dataset.authorizing = 'true';
          }),
        }),
      },
    });
  });
  await page.route('https://is1-ssl.mzstatic.com/art/**', route => {
    const index = Number(new URL(route.request().url()).pathname.split('/')[2]);
    return route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#${coverColor(index)}"/></svg>`,
    });
  });
  await page.route('**/token', route => route.fulfill({ json: { token: 'demo', expiresIn: 120 } }));
  await page.goto(entry);
  await page.locator('#startup').waitFor({ state: 'detached', timeout: 15_000 });
  const heading = page.locator('.landing .question');
  await expect(heading).toBeInViewport();
  await expect(heading).toHaveCSS('opacity', '1');
  await expect(heading).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
}

export async function openLogin(page: Page, chart: LoginChart = 'annual', entry = '/') {
  await prepareLogin(page, chart, entry);
  await action(page, 'connect').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-authorizing', 'true');
  await expect(page.locator('.launch')).toBeVisible();
  await frames(page, 4);
}
