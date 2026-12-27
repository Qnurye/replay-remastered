import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory, openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, expect, test, turn } from './report';

for (const chart of ['id only', 'title only', 'recovered'] as const) {
  test(`Apple top ten keeps original ranks and available actions for ${chart} tracks`, async ({ page }) => {
    const recover = chart === 'recovered';
    const titleOnly = chart === 'title only';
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
        const included = titleOnly
          ? songs.map((song, index) => index === 0 ? { ...song, attributes: { name: song.attributes.name } } : song)
          : songs.filter((_, index) => !gaps.includes(index + 1));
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
    const first = chart === 'id only' ? 4 : 1;
    const leadLink = action(page, 'song-link');
    await expect(page.locator('.title-block .title')).toHaveText('Song ' + first);
    await expect(page.locator('.rank-kicker')).toHaveText(first === 1 ? '最常听的单曲' : '年度单曲榜第 4 名');
    await expect(page.locator('.title-block')).not.toContainText(/暂缺|缺少/);
    if (first === 4) await expect(page.locator('main.canvas')).toHaveAttribute('aria-label', '年度 #4');
    if (titleOnly) {
      await expect(page.locator('.title-block .artist')).toHaveCount(0);
      await expect(leadLink).toHaveAttribute('aria-disabled', 'true');
      await expect(leadLink).not.toHaveAttribute('href');
      await expect(leadLink).not.toHaveAttribute('target');
      await leadLink.evaluate(link => link.focus());
      await expect(leadLink).not.toBeFocused();
      await leadLink.click({ force: true });
      await expect(page.locator('.title-block .title')).toHaveText('Song 1');
      expect(page.context().pages()).toHaveLength(1);
    } else {
      await expect(leadLink).toHaveAttribute('href', songs[first - 1].attributes.url);
    }
    await turn(page, 'top-songs');
    const ranks = first === 1 ? Array.from({ length: 10 }, (_, i) => i + 1) : [4, 6, 10];
    const rows = action(page, 'song-select');
    const links = action(page, 'song-link');
    await expect(rows.locator('.lead')).toHaveText(ranks.map(rank => String(rank).padStart(2, '0')));
    await expect(rows.locator('.name')).toHaveText(ranks.map(rank => 'Song ' + rank));
    await expect(links.nth(1)).toHaveAttribute('href', songs[ranks[1] - 1].attributes.url);
    if (titleOnly) {
      await expect(links.first()).toHaveAttribute('aria-disabled', 'true');
      await expect(links.first()).not.toHaveAttribute('href');
      await expect(rows.first().locator('.meta')).toHaveCount(0);
      await expect(rows.first().locator('.trail')).toBeEmpty();
      await expect(page.locator('.selected-artist')).toHaveCount(0);
    }
    if (recover) {
      await expect(page.locator('.total .duration')).toHaveText('30:00');
    } else {
      await expect(page.locator('main.canvas')).toHaveAttribute('aria-label', '单曲榜');
      await expect(page.locator('.selected-song')).toHaveText('Song ' + first);
      await expect(page.locator('.total, .strip')).toHaveCount(0);
      await expect(page.locator('main.canvas')).not.toContainText(/暂缺|缺少|已知时长|\d+ \/ 10/);
    }
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
    if (recover) {
      await expect(page.locator('.strip')).toHaveAttribute('aria-valuetext', '#2 Song 2, 3:00');
    } else {
      await expect(page.locator('.selected-song')).toHaveText('Song ' + ranks[1]);
      await expect(page.locator('.selected-artist')).toHaveText('Artist ' + ranks[1]);
      await rows.first().click();
      await expect(page.locator('.selected-song')).toHaveText('Song ' + first);
      await action(page, 'menu-open').click();
      await action(page, 'facts-open').click();
      await expect(page.locator('.facts .summary')).toContainText('Apple Music Replay');
      await expect(page.locator('.facts .summary')).not.toContainText(/暂缺|缺少|前十首|最长曲/);
    }
  });
}

test('imported comparison tracks fly in from their original ranks after the top ten', async ({ page }) => {
  await page.goto('/');
  await importOfflineHistory(page, [
    'Date Played,Track Identifier,Track Description,Play Count,Track Duration Milliseconds',
    ...Array.from({ length: 37 }, (_, index) => {
      const rank = index + 1;
      const duration = rank === 37 ? 601000 : rank === 28 ? 12000 : 180000;
      return [`${REPORT_YEAR}0101`, 1000 + rank, `Artist - Song ${rank}`, 38 - rank, duration].join(',');
    }),
  ].join('\n'));
  await continueFromNotice(page);
  await turn(page, 'top-songs');
  const rows = action(page, 'song-select');
  await expect(rows.locator('.lead')).toHaveText(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '28', '37']);
  await expect(page.locator('.story-line')).toContainText('可以循环《Song 28》50 次');
  await action(page, 'mix-replay').click();
  await expect(page.locator('.s03-flight-name', { hasText: 'Song 37' })).toBeVisible();
  await expect(page.locator('.s03-flight-name', { hasText: 'Song 28' })).toBeVisible();
  await expect(page.locator('.block.is-last')).toBeVisible();
  await action(page, 'longest-select').click();
  await expect(page.locator('.selected-song')).toHaveText('Song 37');
  await expect(rows.last()).toHaveAttribute('aria-current', 'true');
  await action(page, 'shortest-select').click();
  await expect(page.locator('.selected-song')).toHaveText('Song 28');
  await expect(rows.nth(10)).toHaveAttribute('aria-current', 'true');
});

test('offline history shows a title without inventing an artist or link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareLogin(page);
  await importOfflineHistory(page, [
    'Date Played,Track Identifier,Track Description,Play Count,Track Duration Milliseconds',
    `${REPORT_YEAR}0101,111,,5,200000`,
    `${REPORT_YEAR}0202,222,夜班电车,3,`,
    `${REPORT_YEAR}0303,333,Artist - Song,1,160000`,
  ].join('\n'));
  await continueFromNotice(page);
  await turn(page, 'top-song');
  await expect(page.locator('.title-block .title')).toHaveText('夜班电车');
  await expect(page.locator('.title-block .artist')).toHaveCount(0);
  await expect(action(page, 'song-link')).toHaveAttribute('aria-disabled', 'true');
  await turn(page, 'top-songs');
  const rows = action(page, 'song-select');
  await expect(rows.locator('.lead')).toHaveText(['02', '03']);
  await expect(rows.locator('.name')).toHaveText(['夜班电车', 'Song']);
  await expect(page.locator('main.canvas')).not.toContainText(/Unknown Artist|未命名曲目|暂缺|已知时长/);
  await expect(action(page, 'song-link').first()).not.toHaveAttribute('href');
  await expect(action(page, 'song-link').last()).toHaveAttribute('href', /\/search\?term=Song%20Artist$/);
  await rows.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.selected-song')).toHaveText('Song');
});
