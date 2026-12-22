import type { Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { REPORT_YEAR } from '../../src/lib/season';
import { action, enter, expect, reportScreens, test, turn } from './report';

test.use({ reducedMotion: 'reduce' });

async function downloadPoster(save: Locator, screen: typeof reportScreens[number]) {
  const page = save.page();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), save.click()]);
  expect(download.suggestedFilename()).toBe(`replay-remastered-${REPORT_YEAR}-${screen}.png`);
  const png = await readFile(await download.path());
  expect(png.toString('hex', 0, 8), 'image/png signature').toBe('89504e470d0a1a0a');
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

test('each chapter has one download, preserves selections and keeps facts in the menu', async ({ page }) => {
  await page.addInitScript(() => {
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (value, x, y, ...width) {
      if (this.canvas.width === 1080 && this.canvas.height === 1920 && value.includes('\u00b7')) {
        document.documentElement.dataset.invalidCaption = value;
      }
      return paint.call(this, value, x, y, ...width);
    };
  });
  await enter(page);
  const save = action(page, 'poster-save').filter({ visible: true });
  const facts = action(page, 'facts-open').filter({ visible: true });
  const seen = new Set<string>();
  for (const screen of reportScreens) {
    await test.step(screen, async () => {
      await turn(page, screen);
      await expect(save).toHaveCount(1);
      await expect(save.and(page.locator('header button'))).toBeInViewport();
      await expect(save).toBeEnabled();
      await expect(facts).toHaveCount(0);
      await expect(page.locator('.slide-frame')).not.toContainText('\u00b7');
      await expect(page.locator('[data-action="age-facts"]:visible')).toHaveCount(0);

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
      }
      if (screen === 'listening-clock') {
        const dial = page.locator('[data-gesture="clock-dial"]');
        await dial.press('Home');
        await dial.press('Shift+ArrowLeft');
        await expect(dial).toHaveAttribute('aria-valuenow', '23');
        const range = await dial.getAttribute('aria-valuetext');
        const overnight = await downloadPoster(save, screen);
        expect(overnight !== initial, 'an overnight selection should replace the peak hour').toBe(true);
        await expect(dial).toHaveAttribute('aria-valuetext', range!);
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
  await turn(page, 'top-song');
  const ready = page.waitForEvent('download');
  await page.evaluate(() => window.dispatchEvent(new Event('resume-export')));
  await ready;
  await expect(save).toHaveAttribute('aria-busy', 'false');
  await downloadPoster(save, 'top-song');
  expect(files).toEqual([
    `replay-remastered-${REPORT_YEAR}-color-ribbon.png`,
    `replay-remastered-${REPORT_YEAR}-top-song.png`,
  ]);
});
