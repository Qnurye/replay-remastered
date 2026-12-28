import type { Locator, Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory } from './apple';
import { action, continueFromNotice, expect, test, turn } from './report';

test.use({ locale: 'zh-CN', reducedMotion: 'reduce' });

async function openReport(page: Page, artist: string) {
  const rows = Array.from({ length: 12 }, (_, i) => [
    REPORT_YEAR * 10000 + (i + 1) * 100 + 15, 240000, i ? 'Artist ' + i : artist,
    i ? 'Song ' + i : '你未讲过的', 13 - i, i < 9 ? '国语流行' : 'Jazz',
  ].join(','));
  await importOfflineHistory(page, [
    'Date Played,Play Duration Milliseconds,Artist Name,Song Name,Play Count,Genre', ...rows,
  ].join('\n'));
  await continueFromNotice(page);
}

async function expectSerif(title: Locator, value: string, expected = 'Replay Display SC') {
  await expect(title).toHaveText(value);
  const region = expected.endsWith('TC') ? 'TC' : 'SC';
  await expect(title).toHaveCSS('font-family', new RegExp('Replay Display ' + region));
  await title.evaluate((node: HTMLElement) => {
    node.style.fontFamily = getComputedStyle(node).fontFamily.split(',').filter(name => name.includes('Replay ')).join(',');
  });
  await title.page().waitForFunction(name => Array.from(document.fonts).some(face =>
    face.family.includes(name) && face.status === 'loaded'), expected, { timeout: 10_000 });
  const missing = await title.evaluate(async (node, region) => {
    node.getBoundingClientRect();
    await document.fonts.ready;
    const family = getComputedStyle(node).fontFamily;
    const serif = '"Replay Display ' + region + '", "Replay Extended Serif ' + region + '"';
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const glyph = (char: string, family: string) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = '72px ' + family;
      ctx.fillText(char, 10, 90);
      return canvas.toDataURL();
    };
    return [...node.textContent!].filter(char => glyph(char, family) !== glyph(char, serif));
  }, region);
  expect(missing).toEqual([]);
}

test('song and genre headings use serif glyphs throughout without native fonts', async ({ page }) => {
  await page.addInitScript(() => {
    const measure = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function (text) {
      if (!this.font.includes('Replay Display SC')) return measure.call(this, text);
      this.save();
      this.font = '64px ' + this.font.split(',').filter(name => name.includes('Replay ')).join(',');
      const metrics = measure.call(this, text);
      this.restore();
      return metrics;
    };
  });
  const files: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('.woff2')) files.push(path);
  });
  await page.goto('/');
  await expect(action(page, 'connect').first()).toBeVisible();
  expect(files.some(file => file.includes('serif-sc'))).toBe(false);
  await openReport(page, 'Artist 0');
  expect(files.some(file => file.includes('serif-sc-copy'))).toBe(true);
  expect(files.some(file => /\/serif-sc-[\w-]{8}\.woff2$/.test(file))).toBe(true);
  await turn(page, 'top-song');
  await expectSerif(page.locator('.title-block .title-copy'), '你未讲过的');
  const count = Number(await page.locator('.stage [role="progressbar"][aria-valuemax]').getAttribute('aria-valuemax'));
  for (let index = 3; index <= count && await page.locator('.slide-frame').getAttribute('data-slide') !== 'genre-map'; index++) {
    await turn(page, index);
  }
  await expectSerif(page.locator('.genre-mark-slot .ink'), '国语流行');
  expect(files.some(file => file.includes('catalog-serif-sc'))).toBe(false);
});

test('a Simplified song title stays in serif alongside a Traditional artist name', async ({ page }) => {
  await page.goto('/');
  await openReport(page, '林家謙');
  await turn(page, 'top-song');
  await expectSerif(page.locator('.title-block .title-copy'), '你未讲过的', 'Replay Extended Serif TC');
  const faces = await page.evaluate(() => Array.from(document.fonts)
    .filter(face => face.family.includes('Replay Extended Serif TC') && face.status === 'loaded')
    .map(face => face.unicodeRange));
  for (const char of '讲过') {
    expect(faces.some(range => range.includes('U+' + char.codePointAt(0)!.toString(16).toUpperCase())), char).toBe(true);
  }
});

test('new catalog titles pull only the needed Simplified serif shards', async ({ page }) => {
  await page.goto('/');
  await expect(action(page, 'connect').first()).toBeVisible();
  const family = 'Replay Extended Serif SC';
  const statuses = (name: string) => page.evaluate(name => Array.from(document.fonts)
    .filter(face => face.family.includes(name)).map(face => face.status), name);
  expect(await statuses(family)).toEqual([]);
  await page.evaluate(() => {
    const sample = document.createElement('h1');
    sample.id = 'catalog-title';
    sample.className = 'report-result';
    sample.style.fontFamily = getComputedStyle(document.documentElement).getPropertyValue('--font-display')
      .split(',').filter(name => name.includes('Replay ')).join(',');
    sample.textContent = '周齉';
    document.body.append(sample);
  });
  await page.waitForFunction(name => Array.from(document.fonts).filter(face =>
    face.family.includes(name) && face.status === 'loaded').length >= 2, family, { timeout: 10_000 });
  const title = page.locator('#catalog-title');
  await expectSerif(title, '周齉', family);
  expect((await statuses(family)).filter(status => status !== 'unloaded')).toEqual(['loaded', 'loaded']);
  expect(await statuses('Noto Sans CJK SC')).toEqual([]);
  await title.evaluate(node => node.textContent = '봄');
  await page.waitForFunction(() => Array.from(document.fonts).some(face => face.family.includes('Noto Sans CJK SC')));
  expect((await statuses(family)).filter(status => status !== 'unloaded')).toHaveLength(2);
});
