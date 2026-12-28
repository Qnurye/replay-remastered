import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { openLogin } from './apple';
import { action, continueFromNotice, enter, expect, frames, test, turn } from './report';

const rail = (page: Page) => page.locator('[data-gesture="era-rail"]');

const shape = (page: Page) => page.locator('.bay').evaluate(bay => {
  const box = bay.getBoundingClientRect();
  const path = bay.querySelector<SVGPathElement>('.coast path')!;
  const filled = (x: number, y: number) => path.isPointInFill(new DOMPoint(x, y));
  const center = (node: Element) => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    return { x: (left + right) / 2 - box.left, y: (top + bottom) / 2 - box.top };
  };
  const label = center(bay.querySelector('.handle-year')!);
  const mark = center(bay.querySelector('.year-cell.is-active')!);
  const card = bay.querySelector('.year-readout')!.getBoundingClientRect();
  const shore = card.top - box.top;
  return {
    year: bay.querySelector('.handle-year')!.textContent!.trim(),
    mark: mark.x,
    width: box.width,
    joined: [label.y, shore - 1, shore, shore + 1, card.bottom - box.top - 4].every(y => filled(label.x, y)),
    underMark: filled(mark.x, label.y),
    leftFlush: filled(1, shore),
    rightFlush: filled(box.width - 1, shore),
  };
});

for (const width of [320, 1100]) {
  test(`the selected year and its card stay one shape along a true time scale at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    await turn(page, 'release-era');
    const slider = rail(page);
    const last = Number(await slider.getAttribute('aria-valuemax'));
    await slider.press('Home');
    const stops: Array<Awaited<ReturnType<typeof shape>>> = [];
    for (;;) {
      const year = await slider.getAttribute('aria-valuenow');
      await expect(page.locator('.handle-year')).toHaveText(year!);
      await frames(page);
      stops.push(await shape(page));
      if (Number(year) === last) break;
      await slider.press('ArrowRight');
    }
    expect(stops.length).toBeGreaterThan(10);
    for (const stop of stops) {
      expect(stop.joined, stop.year).toBe(true);
      expect(stop.underMark, stop.year).toBe(true);
    }
    const [first] = stops;
    const end = stops.at(-1)!;
    expect([first.leftFlush, first.rightFlush]).toEqual([true, false]);
    expect([end.leftFlush, end.rightFlush]).toEqual([false, true]);
    const perYear = (end.mark - first.mark) / (Number(end.year) - Number(first.year));
    for (const { mark, year } of stops) {
      expect(Math.abs(mark - first.mark - (Number(year) - Number(first.year)) * perYear), year).toBeLessThan(1);
    }
    await slider.press('Escape');
    await expect(slider).toHaveAttribute('aria-valuenow', '2005');
  });
}

test('picking up the year off centre keeps it selected until it is dragged', async ({ page }) => {
  await enter(page);
  await turn(page, 'release-era');
  const slider = rail(page);
  await slider.press('End');
  const last = (await slider.getAttribute('aria-valuemax'))!;
  await slider.scrollIntoViewIfNeeded();
  await page.waitForFunction(track => {
    const tab = track.querySelector('.handle')!;
    return Math.abs(track.getBoundingClientRect().right - tab.getBoundingClientRect().right) < 0.1;
  }, await slider.elementHandle());
  const handle = (await slider.locator('.handle').boundingBox())!;
  const x = handle.x + 8;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await frames(page);
  await expect(slider).toHaveAttribute('aria-valuenow', last);
  await page.mouse.move(x - 120, y, { steps: 6 });
  await expect(slider).not.toHaveAttribute('aria-valuenow', last);
  const dragged = (await slider.getAttribute('aria-valuenow'))!;
  await page.mouse.up();
  await expect(slider).toHaveAttribute('aria-valuenow', dragged);
});

test('dragging from either outer corner of the year tab reaches the far end at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'release-era');
  const slider = rail(page);
  await slider.press('Home');
  await slider.scrollIntoViewIfNeeded();
  for (const right of [true, false]) {
    const handle = (await slider.locator('.handle').boundingBox())!;
    const track = (await slider.boundingBox())!;
    const x = handle.x + (right ? handle.width - 3 : 3);
    const y = handle.y + handle.height / 2;
    const before = await slider.getAttribute('aria-valuenow');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(slider).toHaveAttribute('aria-valuenow', before!);
    await page.mouse.move(track.x + (right ? track.width - 1 : 1), y, { steps: 8 });
    await page.mouse.up();
    const target = await slider.getAttribute(right ? 'aria-valuemax' : 'aria-valuemin');
    await expect(slider).toHaveAttribute('aria-valuenow', target!);
  }
});

test('era titles link out while tapping either comparison title only selects its card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'release-era');
  const lead = page.locator('.track-front').locator(action(page, 'song-link'));
  await expect(lead).toHaveText('Feather');
  await expect(lead).toHaveAttribute('href', /^https:\/\/music\.apple\.com\//);
  await expect(page.locator('.year-track a[href]')).toHaveCount(await page.locator('.year-track').count());
  await expect(page.locator('.track-front')).not.toContainText('2005');
  await turn(page, 'new-vs-old');
  const cards = page.locator('.cards');
  await expect(cards.locator('a')).toHaveCount(0);
  for (const [side, index] of [['compare-right', 1], ['compare-left', 0]] as const) {
    const title = cards.locator('.card-title').nth(index);
    const box = (await title.boundingBox())!;
    await page.mouse.click(box.x + 6, box.y + box.height / 2);
    await expect(action(page, side)).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.click(box.x + 6, box.y + box.height / 2);
    await expect(cards.locator('a')).toHaveCount(0);
    await expect(action(page, side)).toHaveAttribute('aria-pressed', 'true');
  }
  expect(page.context().pages()).toHaveLength(1);
});

test('a leading song without an artist, date or link shows only what is known', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLogin(page);
  await page.route('https://api.music.apple.com/**', route => {
    const latest = new URL(route.request().url()).searchParams.get('filter[year]') === 'latest';
    const songs = Array.from({ length: 12 }, (_, index) => ({
      type: 'songs', id: String(101 + index),
      attributes: {
        name: 'Song ' + index, genreNames: ['Jazz'], durationInMillis: 180000,
        artwork: { width: 1200, height: 1200, bgColor: '223344', url: `https://is1-ssl.mzstatic.com/art/${index}/{w}x{h}bb.{f}` },
        ...(index > 0 && {
          artistName: 'Artist ' + index, albumName: 'Album ' + index,
          releaseDate: `${REPORT_YEAR - index}-02-01`, url: 'https://music.apple.com/us/song/' + (101 + index),
        }),
      },
    }));
    const annual = {
      id: String(REPORT_YEAR), type: 'music-summaries', attributes: { year: REPORT_YEAR, period: 'year' },
      views: { 'top-songs': { data: songs } },
    };
    return route.fulfill({ json: { data: latest ? [annual] : [] }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  await turn(page, 4);
  await expect(page.locator('.slide-frame')).toHaveAttribute('data-slide', 'release-era');
  const track = page.locator('.track-front');
  await expect(page.locator('.explain-host .sr-only')).toHaveText('听得最多的一首');
  await expect(track.locator('.readout-name')).toHaveText('Song 0');
  await expect(track.locator('.readout-name')).not.toHaveAttribute('href');
  await expect(track.locator('.readout-artist, .readout-year')).toHaveCount(0);
  await expect(page.locator('main.canvas')).not.toContainText(/Unknown|undefined|NaN/);
});
