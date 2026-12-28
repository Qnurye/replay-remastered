import { devices, type Locator } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { APP_TITLE, REPORT_YEAR } from '../../src/lib/season';
import { action, enter, expect, reportScreens, test, turn } from './report';

test.use({ reducedMotion: 'reduce', userAgent: devices['Desktop Chrome'].userAgent, hasTouch: false, isMobile: false });

async function downloadPng(save: Locator, screen: typeof reportScreens[number]) {
  const page = save.page();
  const preview = await save.getAttribute('aria-haspopup') === 'dialog';
  if (preview) await save.click();
  const button = preview ? action(page, 'save-photo') : save;
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), button.click()]);
  if (preview) {
    await page.keyboard.press('Escape');
    await expect(action(page, 'save-photo')).toHaveCount(0);
  }
  expect(download.suggestedFilename()).toBe(`replay-remastered-${REPORT_YEAR}-${screen}.png`);
  const png = await readFile(await download.path());
  expect(png.toString('hex', 0, 8), 'image/png signature').toBe('89504e470d0a1a0a');
  return png;
}

async function downloadPoster(save: Locator, screen: typeof reportScreens[number]) {
  const page = save.page();
  const png = await downloadPng(save, screen);
  const poster = await page.evaluate(async src => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 108;
    canvas.height = 192;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const colors = (x: number, y: number, width: number, height: number) => {
      const pixels = ctx.getImageData(x, y, width, height).data;
      return new Set(new Uint32Array(pixels.buffer)).size;
    };
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      colors: colors(0, 0, canvas.width, canvas.height),
      masthead: colors(7, 7, 46, 7),
      address: colors(7, 180, 40, 5),
      thumbnail: canvas.toDataURL(),
    };
  }, 'data:image/png;base64,' + png.toString('base64'));
  expect([poster.width, poster.height]).toEqual([1080, 1920]);
  expect(poster.colors, 'blank poster').toBeGreaterThan(16);
  expect(poster.masthead, 'missing brand').toBeGreaterThan(1);
  expect(poster.address, 'missing URL').toBeGreaterThan(1);
  return poster.thumbnail;
}

test('the primary share button sends the selected poster and respects cancellation', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }: ShareData) => !document.documentElement.dataset.download && files?.length === 1 && files[0].type === 'image/png' },
      share: { value: async ({ files, title }: ShareData) => {
        const { dataset } = document.documentElement;
        if (dataset.shared) {
          dataset.cancelled = 'true';
          throw new DOMException('Cancelled', 'AbortError');
        }
        const hash = await crypto.subtle.digest('SHA-256', await files![0].arrayBuffer());
        dataset.shareTitle = title;
        dataset.shared = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      } },
    });
  });
  await enter(page, 'classical');
  await turn(page, 'share-poster');
  await expect(page.locator('.poster button[value="a-front"]')).toHaveAccessibleName('最多播放');
  await expect(page.locator('.poster button[value="b-front"]')).toHaveAccessibleName('年龄代表');
  const star = page.getByRole('link', { name: /GitHub/ });
  await expect(star).toHaveCount(0);
  await expect(action(page, 'poster-save')).toHaveCount(0);
  const share = action(page, 'poster-share');
  await expect(share).toHaveAccessibleName('分享');
  await expect(share).toHaveText('分享');
  await expect(share.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(share).toBeInViewport({ ratio: 1 });
  expect((await share.boundingBox())!.width).toBeGreaterThan(88);
  await expect(share).toHaveCSS('height', '50px');
  await expect(share).toBeEnabled();
  const paint = await share.evaluate(node => ({
    surface: node.closest<HTMLElement>('[data-surface]')!.dataset.surface,
    ink: getComputedStyle(node).color,
    fill: getComputedStyle(node, '::after').backgroundColor,
  }));
  const [black, white] = ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'];
  expect(paint).toEqual(paint.surface === 'light'
    ? { surface: 'light', ink: white, fill: black }
    : { surface: 'dark', ink: black, fill: white });
  await page.locator('.poster button[value="b-front"]').click();
  await page.evaluate(() => document.documentElement.dataset.download = 'true');
  const png = await downloadPng(share, 'share-poster');
  await expect(star).toHaveAttribute('href', 'https://github.com/Qnurye/replay-remastered');
  await expect(star).toHaveAttribute('target', '_blank');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(star).toHaveCount(0);
  await page.evaluate(() => delete document.documentElement.dataset.download);
  const downloads: string[] = [];
  page.on('download', download => downloads.push(download.suggestedFilename()));
  await share.click();
  await expect(page.locator('html')).toHaveAttribute('data-shared', createHash('sha256').update(png).digest('hex'));
  await expect(page.locator('html')).toHaveAttribute('data-share-title', APP_TITLE);
  await share.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-cancelled', 'true');
  await expect(share).toBeEnabled();
  await expect(page.locator('.poster [role="status"]')).toHaveText('');
  expect(downloads).toEqual([]);
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(share).toBeInViewport({ ratio: 1 });
  for (const [control, label] of [['rewatch', '重看'], ['home', '回到网站首页']] as const) {
    const button = page.locator('.poster').locator(`[data-action="${control}"]`);
    await expect(button).toHaveAccessibleName(label);
    await expect(button).toHaveText('');
    await expect(button.locator('svg[aria-hidden="true"]')).toBeVisible();
    await expect(button).toBeInViewport({ ratio: 1 });
    expect(await button.boundingBox()).toMatchObject({ width: 44, height: 44 });
  }
});

test('the first composer export after a screenshot matches a repeat with warm fonts', async ({ page }) => {
  await enter(page, 'classical');
  const save = action(page, 'poster-save');
  await downloadPng(save, 'color-ribbon');
  await turn(page, 'composers');
  await page.route('**/inter-latin-600-normal-*.woff2', async route => {
    await new Promise(resolve => setTimeout(resolve, 250));
    await route.continue();
  });
  await page.screenshot({ path: test.info().outputPath('composers-before-export.png') });
  const first = await downloadPng(save, 'composers');
  await page.evaluate(async () => { await document.fonts.load('600 32px Inter', 'Replay'); });
  const second = await downloadPng(save, 'composers');
  expect(first.equals(second), 'the first export used different lettering').toBe(true);
});

test('composer and summary exports survive unavailable web fonts and no file sharing', async ({ page }) => {
  const blocked = new Set<string>();
  await page.route('**/*.woff2', route => {
    blocked.add(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: () => false }));
  await enter(page, 'classical');
  await turn(page, 'composers');
  expect(blocked.size).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: '最爱作曲人' })).toBeInViewport();
  const save = action(page, 'poster-save');
  await downloadPoster(save, 'composers');
  await turn(page, 'share-poster');
  await expect(save).toHaveCount(0);
  await downloadPoster(action(page, 'poster-share'), 'share-poster');
});

test('each chapter has one export, preserves selections and keeps facts in the menu', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => false });
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (value, x, y, ...width) {
      if (this.canvas.width === 1080 && this.canvas.height === 1920) {
        const { dataset } = document.documentElement;
        if (value.includes(String.fromCodePoint(183)) || value === dataset.portraitTitle) dataset.invalidCaption = value;
      }
      return paint.call(this, value, x, y, ...width);
    };
  });
  await enter(page);
  const facts = action(page, 'facts-open').filter({ visible: true });
  const seen = new Set<string>();
  for (const screen of reportScreens) {
    await test.step(screen, async () => {
      await turn(page, screen);
      const summary = screen === 'share-poster';
      const save = action(page, summary ? 'poster-share' : 'poster-save');
      await expect(action(page, summary ? 'poster-save' : 'poster-share')).toHaveCount(0);
      await expect(save).toHaveCount(1);
      await expect(save.and(page.locator(summary ? '.navigation button' : 'header button'))).toBeInViewport();
      await expect(save).toBeEnabled();
      await expect(facts).toHaveCount(0);
      await expect(page.locator('.slide-frame')).not.toContainText(String.fromCodePoint(183));
      await expect(page.locator('[data-action="age-facts"]:visible')).toHaveCount(0);

      if (screen === 'identity') {
        await page.locator('.persona .title').evaluate(node => {
          document.documentElement.dataset.portraitTitle = node.textContent!.trim();
        });
      }
      const initial = await downloadPoster(save, screen);
      expect(seen.has(initial), 'each chapter should have distinct artwork').toBe(false);
      seen.add(initial);
      if (screen === 'color-ribbon') {
        await action(page, 'menu-open').click();
        await expect(facts).toHaveCount(1);
        await page.locator('[data-screen="menu"] [data-action="facts-open"]').click();
        await expect(page.locator('.sheet[data-screen="facts"][data-state="open"]')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.sheet[data-screen]')).toHaveCount(0);
      }
      if (screen === 'year-pulse') {
        const months = action(page, 'month-select');
        const next = await months.first().isChecked() ? months.last() : months.first();
        await next.click();
        await expect(next).toBeChecked();
        const selected = await downloadPoster(save, screen);
        expect(selected !== initial, 'changing month should change the poster').toBe(true);
        await expect(next).toBeChecked();
        await page.locator('.lens-opt[value=songs]').click();
        const songs = await downloadPoster(save, screen);
        expect(songs !== selected, 'changing view should change the poster').toBe(true);
        await expect(next).toBeChecked();
      }
      if (screen === 'listening-clock') {
        await page.getByRole('slider', { name: '开始时间' }).press('End');
        const end = page.getByRole('slider', { name: '结束时间' });
        await end.press('Home');
        await end.press('ArrowRight');
        const range = page.locator('.dial .readout strong');
        await expect(range).toHaveText('晚上11点至凌晨1点');
        const overnight = await downloadPoster(save, screen);
        expect(overnight !== initial, 'an overnight selection should replace the peak hour').toBe(true);
        await expect(range).toHaveText('晚上11点至凌晨1点');
      }
      if (screen === 'share-poster') {
        const flip = page.locator('.poster button[value="b-front"]');
        await flip.click();
        await expect(flip).toHaveAttribute('aria-pressed', 'true');
        const reverse = await downloadPoster(save, screen);
        expect(reverse !== initial, 'flipping covers should change the poster').toBe(true);
        await expect(flip).toHaveAttribute('aria-pressed', 'true');
      }
      expect(await page.locator('html').getAttribute('data-invalid-caption')).toBeNull();
    });
  }
});

test('a slow PNG keeps the original chapter and a second click cannot start another download', async ({ page }) => {
  await enter(page);
  await turn(page, 'top-song');
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (this.width !== 1080 || this.height !== 1920) return encode.call(this, callback, type, quality);
      HTMLCanvasElement.prototype.toBlob = encode;
      document.documentElement.dataset.encoding = 'true';
      window.addEventListener('resume-export', () => encode.call(this, callback, type, quality), { once: true });
    };
  });
  const files: string[] = [];
  page.on('download', download => files.push(download.suggestedFilename()));
  const save = action(page, 'poster-save');
  await save.click();
  await expect(page.locator('html')).toHaveAttribute('data-encoding', 'true');
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await save.evaluate(node => (node as HTMLButtonElement).click());
  await turn(page, 'top-songs');
  const ready = page.waitForEvent('download');
  await page.evaluate(() => window.dispatchEvent(new Event('resume-export')));
  await ready;
  await expect(save).toHaveAttribute('aria-busy', 'false');
  await downloadPoster(save, 'top-songs');
  expect(files).toEqual([
    `replay-remastered-${REPORT_YEAR}-top-song.png`,
    `replay-remastered-${REPORT_YEAR}-top-songs.png`,
  ]);
});

test('an open report can still save after a new release removes its scripts', async ({ page }) => {
  await enter(page);
  await page.waitForLoadState('networkidle');
  await page.route('**/assets/**', route => route.fulfill({ status: 404 }));
  await downloadPoster(action(page, 'poster-save'), 'color-ribbon');
});

test('an offline save asks for another try without offering a reload', async ({ page }) => {
  const renderer = '**/assets/render-page-*.js';
  await page.route(renderer, route => route.abort());
  await enter(page);
  await page.waitForLoadState('networkidle');
  const save = action(page, 'poster-save');
  await page.context().setOffline(true);
  await save.click();
  await expect(action(page, 'save-photo')).toHaveAccessibleName('再试一次');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.context().setOffline(false);
  await page.unroute(renderer);
  const [retry] = await Promise.all([page.waitForEvent('download'), action(page, 'save-photo').click()]);
  expect(retry.suggestedFilename()).toBe(`replay-remastered-${REPORT_YEAR}-color-ribbon.png`);
});
