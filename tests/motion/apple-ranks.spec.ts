import { REPORT_YEAR } from '../../src/lib/season';
import { openLogin } from './apple';
import { action, continueFromNotice, expect, test, turn } from './report';

for (const recover of [false, true]) {
  test(`Apple top ten keeps original ranks when missing songs ${recover ? 'are recovered' : 'stay unavailable'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLogin(page);
    const gaps = [1, 2, 3, 5, 7, 8, 9];
    const songs = Array.from({ length: 17 }, (_, index) => {
      const rank = index + 1;
      return {
        type: 'songs', id: String(100 + rank),
        attributes: {
          name: 'Song ' + rank, artistName: 'Artist ' + rank, albumName: 'Album ' + rank,
          genreNames: ['Pop'], durationInMillis: 180000, url: 'https://music.apple.com/us/song/' + (100 + rank),
          artwork: { width: 1200, height: 1200, bgColor: '223344', url: 'https://is1-ssl.mzstatic.com/art/' + rank + '/{w}x{h}bb.{f}' },
        },
      };
    });
    const annual = {
      id: String(REPORT_YEAR), type: 'music-summaries', attributes: { year: REPORT_YEAR, period: 'year' },
      views: {
        'top-songs': { data: songs.map(({ id, type }) => ({ id, type })) },
        'top-artists': { data: [{ id: '204', type: 'artists', attributes: { name: 'Artist 4' } }] },
        'top-albums': { data: [{ id: '304', type: 'albums', attributes: { name: 'Album 4', artistName: 'Artist 4' } }] },
      },
    };
    await page.route('https://api.music.apple.com/**', route => {
      const params = new URL(route.request().url()).searchParams;
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (params.get('filter[year]') === 'latest') {
        const included = songs.filter((_, index) => !gaps.includes(index + 1));
        return route.fulfill({ headers, json: { data: [annual], included } });
      }
      if (recover && params.has('filter[equivalents]')) {
        const data = gaps.map(rank => ({ ...songs[rank - 1], id: String(500 + rank) }));
        const equivalents = Object.fromEntries(gaps.map((rank, i) => [100 + rank, [{ type: 'songs', id: data[i].id }]]));
        return route.fulfill({ headers, json: { data, meta: { filters: { equivalents } } } });
      }
      return route.fulfill({ headers, json: { data: [] } });
    });
    await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
    await continueFromNotice(page);
    await turn(page, 'top-song');
    await expect(page.locator('.title-block .title')).toHaveText(recover ? 'Song 1' : 'Song 4');
    await expect(page.locator('.rank-kicker')).toHaveText(recover ? '最常听的单曲' : '年度单曲榜第 4 名');
    if (!recover) {
      await expect(page.locator('.title-block')).toContainText('第 1–3 名的歌曲信息暂缺');
      await expect(page.locator('main.canvas')).toHaveAttribute('aria-label', '年度 #4');
    }
    await turn(page, 'top-songs');
    const ranks = recover ? Array.from({ length: 10 }, (_, i) => i + 1) : [4, 6, 10];
    const rows = action(page, 'song-select');
    await expect(rows.locator('.lead')).toHaveText(ranks.map(rank => String(rank).padStart(2, '0')));
    await expect(rows.locator('.name')).toHaveText(ranks.map(rank => 'Song ' + rank));
    await expect(page.locator('.total .duration')).toHaveText(recover ? '30:00' : '3 / 10');
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
    if (recover) {
      await expect(page.locator('.lineup .missing')).toHaveCount(0);
      await expect(page.locator('.strip')).toHaveAttribute('aria-valuetext', '#2 Song 2, 3:00');
    } else {
      const notice = '第 1–3、5、7–9 名的歌曲信息暂缺。';
      await expect(page.locator('.lineup')).toContainText(notice);
      await expect(page.locator('.strip')).toHaveCount(0);
      await action(page, 'menu-open').click();
      await action(page, 'facts-open').click();
      await expect(page.locator('.facts .summary')).toContainText(notice);
    }
  });
}
