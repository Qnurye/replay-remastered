import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { action, continueFromNotice, enter, expect, frames, saveFrames, test } from './report';

for (const width of [390, 1100]) {
  test('menu, facts and import hand off focus and release the page at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await enter(page);
    const trigger = action(page, 'menu-open');
    const sheet = page.locator('.sheet[data-screen][data-state="open"]');
    for (const next of ['facts-open', 'history-open'] as const) {
      await trigger.click();
      await expect(sheet).toHaveAttribute('data-screen', 'menu');
      await expect(sheet.locator('.sheet-handle')).toHaveCount(width < 720 ? 1 : 0);
      await sheet.locator('[data-action="' + next + '"]').click();
      await expect(sheet).toHaveAttribute('data-screen', next === 'facts-open' ? 'facts' : 'import-guide');
      await expect(page.locator('.sheet[data-screen]')).toHaveCount(1);
      if (next === 'history-open') {
        await action(page, 'import-upload').click();
        await frames(page, 3);
        await action(page, 'import-guide').click();
        await expect(sheet).toHaveAttribute('data-screen', 'import-guide');
        await expect(sheet.locator('.tier-b-step')).toHaveCount(1);
        await expect(action(page, 'import-upload')).toBeInViewport();
      }
      await page.keyboard.press('Escape');
      await expect(page.locator('.sheet-backdrop')).toHaveCount(0);
      await expect(page.locator('.sheet[data-screen]')).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  });
}

test('a short pull returns the mobile sheet and a long pull dismisses it', async ({ page }) => {
  await page.goto('/');
  await action(page, 'privacy-open').click();
  const handle = page.locator('.sheet-handle');
  await expect(handle).toBeInViewport();
  await handle.evaluate(async node => {
    await Promise.allSettled(node.closest('.sheet')!.getAnimations().map(animation => animation.finished));
  });
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  for (const distance of [30, 640]) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + distance, { steps: 10 });
    const pulled = (await handle.boundingBox())!;
    expect(pulled.y - box.y).toBeGreaterThan(8);
    await frames(page, 6);
    await page.mouse.up();
    if (distance === 30) await expect.poll(async () => Math.abs((await handle.boundingBox())!.y - box.y)).toBeLessThan(1);
  }
  await expect(page.locator('.sheet-backdrop')).toHaveCount(0);
  await expect(action(page, 'privacy-open')).toBeEnabled();
});

async function openLogin(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      MusicKit: {
        configure: async () => ({
          authorize: () => new Promise((resolve, reject) => {
            window.addEventListener('accept-login', () => resolve('synthetic'), { once: true });
            window.addEventListener('cancel-login', () => reject(Error('cancelled')), { once: true });
            document.documentElement.dataset.authorizing = 'true';
          }),
        }),
      },
    });
  });
  await page.route('**/token', route => route.fulfill({ json: { token: 'demo', expiresIn: 120 } }));
  await page.goto('/');
  const heading = page.locator('.landing .question');
  await expect(heading).toBeInViewport();
  await expect(heading).toHaveCSS('opacity', '1');
  await expect(heading).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
  await action(page, 'connect').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-authorizing', 'true');
  await expect(page.locator('.launch')).toBeVisible();
  await frames(page, 4);
}

test('an aborted launch leaves a usable landing or error screen', async ({ page }) => {
  await openLogin(page);
  await page.evaluate(() => window.dispatchEvent(new Event('cancel-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await expect(page.locator('.landing [data-action="connect"]:enabled, [data-action="try-demo"]').first()).toBeVisible();
  await expect(page.locator('.landing[aria-busy=true]')).toHaveCount(0);
});

test('launch holds input until the first report is ready', async ({ page }) => {
  await page.route('https://api.music.apple.com/**', route => {
    const url = new URL(route.request().url());
    const songs = Array.from({ length: 12 }, (_, index) => ({
      type: 'songs', id: String(101 + index),
      attributes: {
        name: 'Song ' + index, artistName: 'Artist ' + index, albumName: 'Album ' + index,
        releaseDate: (REPORT_YEAR - index) + '-02-01', genreNames: ['Jazz'],
      },
    }));
    const data = url.searchParams.get('filter[year]') === 'latest' ? [{
      id: String(REPORT_YEAR), type: 'music-summaries', attributes: { year: REPORT_YEAR, period: 'year' },
      views: { 'top-songs': { data: songs } },
    }] : [];
    return route.fulfill({ json: { data }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await openLogin(page);
  await expect(page.locator('.launch .veil')).toHaveCSS('opacity', '1');
  const samples = await page.evaluate(async () => {
    const stage = document.querySelector('.launch')!;
    const start = performance.now();
    const samples = [];
    window.dispatchEvent(new Event('accept-login'));
    while (stage.isConnected && performance.now() - start < 6000) {
      const opacity = Number(getComputedStyle(stage).opacity);
      const hit = document.elementFromPoint(innerWidth / 2, innerHeight * 0.8);
      samples.push({ ms: performance.now() - start, opacity, held: stage.contains(hit), ready: !!document.querySelector('main.canvas .slide-frame') });
      await new Promise(requestAnimationFrame);
    }
    return samples;
  });
  await saveFrames('launch', samples);
  expect(samples.some(f => f.ready && f.opacity > 0)).toBe(true);
  expect(samples.some(f => f.opacity > 0 && f.opacity < 1)).toBe(true);
  expect(samples.filter(f => f.opacity > 0.7 && !f.held)).toEqual([]);
  await expect(page.locator('.launch')).toHaveCount(0);
  await continueFromNotice(page);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
});

test('the privacy button stays on screen in a short desktop window', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 600 });
  await page.goto('/');
  const privacy = action(page, 'privacy-open');
  await expect(privacy).toHaveAccessibleName('你的隐私已被保护');
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect(privacy).toBeInViewport({ ratio: 0.99 });
  await privacy.click();
  await expect(page.locator('.sheet[data-screen="privacy"]')).toBeVisible();
});
