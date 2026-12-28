import type { Page } from '@playwright/test';
import { sessionKey } from '../../src/lib/api/saved-apple-session';
import { importOfflineHistory, openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, expect, test } from './report';

test.use({ reducedMotion: 'reduce' });

async function returnHome(page: Page) {
  await continueFromNotice(page);
  await action(page, 'menu-open').click();
  await page.locator('.sheet[data-state="open"] [data-action="home"]').click();
  await expect(page.locator('.landing .question')).toBeVisible();
}

async function expectArtwork(page: Page, pattern: RegExp, perform: () => Promise<unknown>) {
  const supported = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  if (!supported) return perform();
  const artwork = page.context().waitForEvent('request', request => pattern.test(request.url()));
  await Promise.all([artwork, perform()]);
}

test('the Christmas preview keeps the narrow landing layout and waits for opt-in', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(new Date('2027-01-02T12:00:00Z'));
  const tree = action(page, 'christmas-toggle');
  const hat = /\/SantaHat(?:-[\w-]+\.js|\.svelte)(?:\?.*)?$/;
  const requests: string[] = [];
  page.on('request', request => {
    if (hat.test(request.url())) requests.push(request.url());
  });

  async function layout(url: string) {
    await page.goto(url);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    return [await heading.innerText(), await heading.boundingBox(), await action(page, 'connect').boundingBox()];
  }

  const standard = await layout('/');
  await expect(tree).toHaveCount(0);
  expect(await layout('/?theme=christmas')).toEqual(standard);
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(tree).toBeInViewport({ ratio: 1 });
  const header = await page.locator('.masthead > *').evaluateAll(items => items.map(item => {
    const { left, right, width } = item.getBoundingClientRect();
    return { action: item.getAttribute('data-action'), left, right, width };
  }));
  const controls = header.slice(1);
  expect(controls.map(item => item.action)).toEqual(['christmas-toggle', 'github-open', 'menu-open']);
  expect(controls.every((rect, i) => rect.width >= 44 && rect.left >= header[i].right)).toBe(true);
  expect(requests).toEqual([]);
  const [script] = await Promise.all([page.waitForResponse(hat), tree.tap()]);
  expect(script.ok()).toBe(true);
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(action(page, 'hat-return')).toBeVisible();
  expect(await page.getByRole('heading', { level: 1 }).boundingBox()).toEqual(standard[1]);
  await tree.press('Space');
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(action(page, 'hat-return')).toBeHidden();
  await action(page, 'history-open').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the seasonal tree respects reduced motion and toggles without replacing the ribbon', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-25T12:00:00Z'));
  await page.goto('/');
  const tree = action(page, 'christmas-toggle');
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  const snow = () => tree.locator('.globe').evaluate(node => getComputedStyle(node, '::after').animationName);
  const pageSnow = page.locator('.landing-snow');
  expect(await snow()).toBe('none');
  const supported = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  if (supported) await expect(page.locator('.landing')).toHaveAttribute('data-optics', 'scene');
  const canvas = supported && await page.locator('.cover-ribbon canvas').elementHandle();
  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(action(page, 'hat-return')).toBeVisible();
  await expect(pageSnow).toHaveCount(0);
  expect(await snow()).toBe('none');
  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  if (canvas) expect(await canvas.evaluate(node => node.isConnected)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await snow()).toContain('snow');
  await expect(pageSnow).toHaveCount(0);
  await tree.click();
  await expect(pageSnow).toBeVisible();
  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  expect(await snow()).toContain('snow');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(pageSnow).toHaveCount(0);
});

test('returns to the listener’s covers and restores them without another chart request', async ({ page }) => {
  await openLogin(page);
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await returnHome(page);
  const session = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), sessionKey);
  expect(session.ribbon).toEqual(Array.from({ length: 12 }, (_, i) => ({
    art: 'https://is1-ssl.mzstatic.com/art/' + i + '/{w}x{h}bb.jpg', tone: '#223344',
  })));

  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://api.music.apple.com/')) requests.push(request.url());
  });
  await expectArtwork(page, /\/art\/0\/(256|320)x\1bb\.jpg$/, () => page.reload());
  await expect(action(page, 'reconnect')).toBeVisible();
  await action(page, 'sign-out-arm').click();
  await expectArtwork(page, /mzstatic\.com\/image\/thumb\//, () => action(page, 'sign-out').click());
  await expect(action(page, 'connect')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), sessionKey)).toBeNull();
  expect(requests).toEqual([]);
});

test('other tabs follow the saved covers and forget the session on sign out', async ({ page }) => {
  await prepareLogin(page);
  const other = await page.context().newPage();
  await other.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: '<title>Other tab</title>' }));
  await other.goto(new URL('/blank', page.url()).href);
  await page.bringToFront();
  await expectArtwork(page, /\/art\/42\//, () => other.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({
      musicUserToken: 'synthetic', storefront: 'us', savedAt: Date.now(),
      ribbon: [{ art: 'https://is1-ssl.mzstatic.com/art/42/{w}x{h}bb.jpg', tone: '#223344' }],
    }));
  }, sessionKey));
  await expect(action(page, 'reconnect')).toBeVisible();
  await expectArtwork(page, /mzstatic\.com\/image\/thumb\//, () => other.evaluate(key => localStorage.removeItem(key), sessionKey));
  await expect(action(page, 'connect')).toBeVisible();
  await other.close();
});

test('keeps the offline ribbon on device and restores the original after clearing history', async ({ page }) => {
  await page.addInitScript(() => {
    window.createImageBitmap = new Proxy(window.createImageBitmap, {
      async apply(target, receiver, args) {
        const result = await Reflect.apply(target, receiver, args);
        if (args[0] instanceof HTMLImageElement && args[0].src.startsWith('data:image/svg+xml')) {
          document.documentElement.dataset.localSleeve = String(result.width);
        }
        return result;
      },
    });
  });
  await prepareLogin(page);
  await importOfflineHistory(page);
  await returnHome(page);
  const hasWebGL = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  if (hasWebGL) {
    await expect(page.locator('.landing')).toHaveAttribute('data-optics', 'scene');
    await expect(page.locator('html')).toHaveAttribute('data-local-sleeve', /^(256|320)$/);
  }
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/Song 0|Artist 0|data:image/);
  await action(page, 'history-open').click();
  await action(page, 'import-clear-arm').click();
  await expectArtwork(page, /mzstatic\.com\/image\/thumb\//, () => action(page, 'import-clear').click());
  await expect(action(page, 'connect')).toBeVisible();
});
