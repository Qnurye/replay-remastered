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
    const rows = page.locator('.glass-row');
    const select = action(page, 'song-select');
    const link = action(page, 'song-link');
    await expect(rows.locator('.rank')).toHaveText(ranks.map(rank => String(rank).padStart(2, '0')));
    await expect(rows.locator('.name')).toHaveText(ranks.map(rank => 'Song ' + rank));
    await expect(page.locator('.report-lead')).toHaveText(ranks.length === 10 ? '播放最多的十首单曲' : '单曲榜');
    await expect(link).toHaveText('Song ' + first);
    if (titleOnly) {
      await expect(link).toHaveAttribute('aria-disabled', 'true');
      await expect(link).not.toHaveAttribute('href');
      await expect(rows.first().locator('.meta, .time')).toHaveCount(0);
    } else {
      await expect(link).toHaveAttribute('href', songs[first - 1].attributes.url);
    }
    if (recover) {
      await expect(page.locator('.total .duration')).toHaveText('30:00');
    } else {
      await expect(page.locator('main.canvas')).toHaveAttribute('aria-label', '单曲榜');
      await expect(page.locator('.total, .strip')).toHaveCount(0);
      await expect(page.locator('main.canvas')).not.toContainText(/暂缺|缺少|已知时长|\d+ \/ 10/);
    }
    await select.nth(1).click();
    await expect(select.nth(1)).toHaveAttribute('aria-current', 'true');
    await expect(link).toHaveText('Song ' + ranks[1]);
    await expect(link).toHaveAttribute('href', songs[ranks[1] - 1].attributes.url);
    if (recover) {
      await expect(page.locator('.strip')).toHaveAttribute('aria-valuetext', '#2 Song 2, 3:00');
    } else {
      await expect(page.locator('.glass-row.is-active .meta')).toHaveText('Artist ' + ranks[1]);
      await select.first().click();
      await expect(link).toHaveText('Song ' + first);
      await action(page, 'menu-open').click();
      await action(page, 'facts-open').click();
      await expect(page.locator('.facts .summary')).toContainText('Apple Music Replay');
      await expect(page.locator('.facts .summary')).not.toContainText(/暂缺|缺少|前十首|最长曲/);
    }
  });
}

test('imported comparisons and their animation stay inside the top ten', async ({ page }) => {
  await page.goto('/');
  await importOfflineHistory(page, [
    'Date Played,Track Identifier,Track Description,Play Count,Track Duration Milliseconds',
    ...Array.from({ length: 37 }, (_, index) => {
      const rank = index + 1;
      const duration = rank === 37 ? 1200000 : rank === 28 ? 9000 : rank === 9 ? 601000 : rank === 6 ? 12000 : 180000;
      return [`${REPORT_YEAR}0101`, 1000 + rank, `Artist - Song ${rank}`, 38 - rank, duration].join(',');
    }),
  ].join('\n'));
  await continueFromNotice(page);
  await turn(page, 'top-songs');
  const rows = action(page, 'song-select');
  await expect(page.locator('.glass-row .rank')).toHaveText(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
  await expect(page.locator('.story-line')).toContainText('可以循环《Song 6》50 次');
  await action(page, 'mix-replay').click();
  await expect(page.locator('.s03-flight .slot-name', { hasText: 'Song 9' })).toBeVisible();
  await expect(page.locator('.s03-flight .slot-name', { hasText: 'Song 6' })).toBeVisible();
  await expect(page.locator('.block.is-last')).toBeVisible();
  await expect(page.locator('.block')).toHaveCount(50);
  const menu = (await action(page, 'menu-open').boundingBox())!;
  for (const [control, name, index] of [['longest-select', 'Song 9', 8], ['shortest-select', 'Song 6', 5]] as const) {
    await action(page, control).click();
    await expect(action(page, 'song-link')).toHaveText(name);
    await expect(rows.nth(index)).toHaveAttribute('aria-current', 'true');
    await expect(rows.nth(index)).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => {
      const row = (await rows.nth(index).boundingBox())!;
      return row.y + row.height;
    }).toBeLessThan(menu.y);
  }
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
  await expect(page.locator('.glass-row .rank')).toHaveText(['02', '03']);
  await expect(page.locator('.glass-row .name')).toHaveText(['夜班电车', 'Song']);
  await expect(page.locator('main.canvas')).not.toContainText(/Unknown Artist|未命名曲目|暂缺|已知时长/);
  await expect(action(page, 'song-link')).not.toHaveAttribute('href');
  await rows.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(rows.last()).toBeFocused();
  await expect(action(page, 'song-link')).toHaveText('Song');
  await expect(action(page, 'song-link')).toHaveAttribute('href', /\/search\?term=Song%20Artist$/);
});
