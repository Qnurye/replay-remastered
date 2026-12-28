import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory } from './apple';
import { action, continueFromNotice, enter, expect, frames, test, turn } from './report';

const phone = { width: 390, height: 844 };
const desktop = { width: 1080, height: 720 };

test('the focused song link and selected row follow keyboard changes in an open crate', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'artists-albums');
  await action(page, 'crate-open').click();
  const song = action(page, 'song-link');
  const rows = action(page, 'crate-track');
  await song.focus();
  await page.keyboard.press('End');
  await expect(rows.last()).toHaveAttribute('aria-current', 'true');
  await expect(song).toBeFocused();
  await expect(song).toHaveText((await rows.last().locator('.name').textContent())!);
  await rows.last().focus();
  await page.keyboard.press('Home');
  await expect(rows.first()).toHaveAttribute('aria-current', 'true');
  await expect(rows.first()).toBeFocused();
});

function historyCsv() {
  const rows = Array.from({ length: 12 }, (_, month) => {
    const day = REPORT_YEAR * 10000 + (month + 1) * 100 + 15;
    const late = month >= 8;
    return [
      [day, late ? 240000 : 960000, 'Jazz Artist', `Jazz Song ${month}`, 'Jazz Album', 'Jazz', late ? 1 : 4],
      [day, late ? 720000 : 240000, 'Rock Artist', `Rock Song ${month}`, 'Rock Album', 'Rock', late ? 3 : 1],
    ].map(row => row.join(','));
  });
  return ['Date Played,Play Duration Milliseconds,Artist Name,Song Name,Album Name,Genre,Play Count', ...rows.flat()].join('\n');
}

async function openHistory(page: Page) {
  await page.goto('/');
  await importOfflineHistory(page, historyCsv());
  await continueFromNotice(page);
}

async function reach(page: Page, slide: string) {
  const current = page.locator('.slide-frame');
  const meter = page.locator('.stage [role="progressbar"][aria-valuemax]');
  const count = Number(await meter.getAttribute('aria-valuemax'));
  for (let index = Number(await meter.getAttribute('aria-valuenow')); index <= count; index++) {
    await turn(page, index);
    if (await current.getAttribute('data-slide') === slide) return;
  }
  throw new Error('Missing ' + slide);
}

async function readCut(page: Page) {
  return page.locator('.chart').evaluate(chart => {
    const center = (selector: string) => {
      const rect = chart.querySelector(selector)!.getBoundingClientRect();
      return rect.left + rect.width / 2;
    };
    const duel = chart.querySelector('.duel')!.getBoundingClientRect();
    const plot = chart.querySelector('.plot')!.getBoundingClientRect();
    const line = chart.querySelector('.cut')!.getBoundingClientRect();
    const cut = center('.cut');
    const colorAt = (x: number, y: number) => {
      const svg = chart.querySelector<SVGSVGElement>('.duel svg')!;
      const at = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!.inverse());
      const hit = [...svg.querySelectorAll<SVGPathElement>('path[data-side]')].find(path => path.isPointInFill(at));
      return hit?.dataset.side;
    };
    const topColor = (x: number) => {
      for (let y = duel.top; y < duel.bottom; y++) {
        const side = colorAt(x, y);
        if (side) return side;
      }
    };
    const step = plot.width / 11;
    return {
      cut, tick: center('.tick.is-marked'), label: chart.querySelector('.tick.is-marked')!.textContent!.trim(),
      month: Math.round((cut - plot.left) / step) + 1,
      spans: line.top <= plot.top && line.bottom >= duel.bottom,
      before: topColor(cut - step * 1.5), after: topColor(cut + step),
      overlaps: [...chart.querySelectorAll('.band-label, .sticker')].filter(node => {
        const rect = node.getBoundingClientRect();
        return getComputedStyle(node).visibility === 'visible' && rect.left < cut && rect.right > cut;
      }).length,
    };
  });
}

for (const viewport of [phone, desktop, { width: 320, height: 568 }]) {
  test(`chart: the caption month cuts through both genres at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    await turn(page, 'genre-seasons');
    const result = await readCut(page);
    expect(await page.locator('.slide h1').textContent()).toMatch(/^7 月起/);
    expect(result).toMatchObject({ label: '7 月', month: 7, spans: true, before: 'from', after: 'to', overlaps: 0 });
    expect(Math.abs(result.cut - result.tick)).toBeLessThan(1);
  });
}

test('chart: a year led by one genre keeps the plain river', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page, 'classical');
  await turn(page, 'genre-seasons');
  await expect(page.locator('.band').first()).toBeVisible();
  await expect(page.locator('.cut, .duel, .is-marked')).toHaveCount(0);
});

for (const viewport of [phone, desktop]) {
  test(`history: play counts and the month come from the file at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHistory(page);
    await reach(page, 'artists-albums');
    await expect(page.locator('.slide h1')).toHaveText('收听次数最多的 24 首单曲里，来自专辑《Jazz Album》的有');
    await expect(page.locator('.stat')).toHaveText(/12\s*首/);
    await expect(page.locator('.leader-label')).toHaveText(['收听最多的艺人', '收听最多的专辑']);
    await reach(page, 'genre-seasons');
    expect(await page.locator('.slide h1').textContent()).toMatch(/^9 月起/);
    const result = await readCut(page);
    expect(result).toMatchObject({ label: '9 月', month: 9, spans: true, before: 'from', after: 'to', overlaps: 0 });
    expect(Math.abs(result.cut - result.tick)).toBeLessThan(1);
  });
}

for (const viewport of [phone, desktop]) {
  test(`chart: titles open Apple Music while rows only select at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    await turn(page, 'artists-albums');
    const slide = page.locator('.slide');
    const heading = slide.locator('h1');
    await expect(heading).toHaveText('听得最多的 50 首单曲里，来自专辑《冀西南林路行》的有');
    await expect(slide.locator('.external, .crate-rank')).toHaveCount(0);
    const album = action(page, 'album-link');
    await expect(album).toHaveText('冀西南林路行');
    await expect(album).toHaveAttribute('href', /^https:\/\/music\.apple\.com\//);
    await expect(album).toHaveAttribute('rel', 'noopener noreferrer');
    const target = await album.evaluate(link => {
      const { left, width, top, height } = link.getBoundingClientRect();
      const hit = (y: number) => document.elementFromPoint(left + width / 2, y) === link;
      return height + Number(hit(top - 7)) * 8 + Number(hit(top + height + 7)) * 8;
    });
    expect(target).toBeGreaterThanOrEqual(42);

    await action(page, 'albums-toggle').click();
    await action(page, 'album-select').nth(2).click();
    await expect(heading).toHaveText('听得最多的 50 首单曲里，来自专辑《低潮期的光》的有');
    await expect(album).toHaveText('低潮期的光');
    await action(page, 'albums-toggle').click();
    await expect(slide.locator('.leader-label').last()).toHaveText('收听最多的专辑，第 3 名');

    await action(page, 'crate-open').click();
    await action(page, 'crate-track').nth(1).click();
    const name = await action(page, 'crate-track').nth(1).locator('.name').textContent();
    const song = action(page, 'song-link');
    await expect(song).toHaveText(name!);
    await expect(song).toHaveAttribute('href', /^https:\/\/music\.apple\.com\//);
    expect(await album.evaluate(link => link.closest('[inert]') !== null)).toBe(true);
    expect(await slide.locator('button a, a button, a a').count()).toBe(0);
    expect(page.context().pages()).toHaveLength(1);

    await action(page, 'crate-close').click();
    await action(page, 'artists-toggle').click();
    await action(page, 'artist-select').nth(2).click();
    await expect(heading).toHaveText('听得最多的 50 首单曲里，来自 Lumen Atlas 的有');
    await expect(action(page, 'artist-link')).toHaveText('Lumen Atlas');
    await frames(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}
