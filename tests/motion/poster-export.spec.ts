import type { Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { REPORT_YEAR } from '../../src/lib/season';
import { action, enter, expect, reportScreens, test, turn } from './report';

test.use({ reducedMotion: 'reduce' });

async function downloadPoster(save: Locator, screen: typeof reportScreens[number]) {
  const page = save.page();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), save.click()]);
  if (screen !== 'share-poster') {
    expect(download.suggestedFilename()).toBe(`replay-remastered-${REPORT_YEAR}-${screen}.png`);
  }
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
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      colors: new Set(new Uint32Array(pixels.buffer)).size,
      thumbnail: canvas.toDataURL(),
    };
  }, 'data:image/png;base64,' + png.toString('base64'));
  expect([poster.width, poster.height]).toEqual([1080, 1920]);
  expect(poster.colors, 'blank poster').toBeGreaterThan(16);
  return poster.thumbnail;
}

test('each chapter has one download, honors the selected month and cover, and keeps facts in the menu', async ({ page }) => {
  await enter(page);
  const save = action(page, 'poster-save').filter({ visible: true });
  const facts = action(page, 'facts-open').filter({ visible: true });
  for (const screen of reportScreens) {
    await test.step(screen, async () => {
      await turn(page, screen);
      await expect(save).toHaveCount(1);
      await expect(save.and(page.locator('header button'))).toBeInViewport();
      await expect(save).toBeEnabled();
      await expect(facts).toHaveCount(0);
      await expect(page.locator('[data-action="age-facts"]:visible')).toHaveCount(0);

      if (screen === 'color-ribbon') {
        await downloadPoster(save, screen);
        await action(page, 'menu-open').click();
        await expect(facts).toHaveCount(1);
        await page.locator('[data-screen="menu"] [data-action="facts-open"]').click();
        await expect(page.locator('.sheet[data-screen="facts"][data-state="open"]')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.sheet[data-screen]')).toHaveCount(0);
      }
      if (screen === 'year-pulse') {
        const initial = await downloadPoster(save, screen);
        const months = action(page, 'month-select');
        const next = await months.first().isChecked() ? months.last() : months.first();
        await next.click();
        await expect(next).toBeChecked();
        const selected = await downloadPoster(save, screen);
        expect(selected !== initial, 'changing month should change the poster').toBe(true);
        await expect(next).toBeChecked();
      }
      if (screen === 'share-poster') {
        const front = await downloadPoster(save, screen);
        const flip = page.locator('.poster button[value="b-front"]');
        await flip.click();
        await expect(flip).toHaveAttribute('aria-pressed', 'true');
        const reverse = await downloadPoster(save, screen);
        expect(reverse !== front, 'flipping covers should change the poster').toBe(true);
        await expect(flip).toHaveAttribute('aria-pressed', 'true');
      }
    });
  }
});
