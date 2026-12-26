import type { Page } from '@playwright/test';
import { sessionKey } from '../../src/lib/api/saved-apple-session';
import { action, expect, test } from './report';

const apple = 'https://authorize.music.apple.com';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function openHome(page: Page) {
  const context = page.context();
  const headers = { 'Access-Control-Allow-Origin': '*' };
  await context.route('https://**', route => route.abort());
  for (const target of [context, page]) {
    await target.route(apple + '/**', route => route.fulfill({ contentType: 'text/html', body: '<title>Apple Music</title>' }));
    await target.route('https://api.music.apple.com/**', route => route.fulfill({ json: { data: [] }, headers }));
    await target.route('**/token', route => route.fulfill({ json: { token: 'demo', expiresIn: 120 } }));
  }
  await context.addInitScript(origin => {
    const target = 'apple-music-service-view';
    let loginTab: Window | null;
    let rejectOnClose: ((error: Error) => void) | undefined;
    window.addEventListener('return-from-apple', () => {
      if (!loginTab?.closed) return;
      rejectOnClose?.(new Error('Unauthorized'));
      rejectOnClose = undefined;
    });
    const authorize = async () => {
      if (window.name === target) return undefined;
      return new Promise((resolve, reject) => {
        const popup = window.open(origin + '/woa?a=fixture', target, 'width=650,height=650');
        if (!popup) return;
        loginTab = popup;
        rejectOnClose ??= reject;
        window.addEventListener('message', event => {
          if (event.origin === origin && event.source === popup) resolve(event.data);
        });
      });
    };
    Object.assign(window, { MusicKit: { configure: async () => ({ authorize, authorizationStatus: 0 }) } });
  }, apple);
  await page.goto('/');
}

async function openApple(page: Page, button: 'connect' | 'connect-continue' | 'retry' = 'connect') {
  const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 10_000 }), action(page, button).first().click()]);
  await popup.waitForURL(apple + '/**');
  return popup;
}

async function finishApple(page: Page, popup: Page) {
  await popup.evaluate(origin => window.opener.postMessage('synthetic', origin), new URL(page.url()).origin);
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) ?? '{}').musicUserToken === 'synthetic', sessionKey);
}

test('the named tab Apple opened can sign in after it navigates back to Replay', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Macintosh AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15' });
  });
  await openHome(page);
  const tab = await openApple(page);
  await tab.evaluate(home => { location.href = home; }, baseURL! + '/');
  await expect(tab.locator('.landing .question')).toBeVisible();
  expect(await tab.evaluate(() => window.name)).toBe('apple-music-service-view');
  await finishApple(tab, await openApple(tab));
});

async function openSafari(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1' });
    const open = window.open.bind(window);
    let tapped = false;
    document.addEventListener('click', event => { tapped = event.isTrusted; }, true);
    window.open = (url, target, features) => {
      if (!tapped) return null;
      tapped = false;
      if (target === 'apple-music-service-view' && sessionStorage.getItem('apple-closed')) return null;
      return open(url, target, features);
    };
  });
  await openHome(page);
}

async function backFromApple(page: Page, popup: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await popup.close();
  await page.evaluate(() => {
    sessionStorage.setItem('apple-closed', '1');
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('return-from-apple'));
  });
  await expect(action(page, 'connect-continue')).toBeVisible({ timeout: 8_000 });
}

test('iPhone Safari reopens Apple after Back, cancellation and reload with a stale window name', async ({ page }) => {
  await openSafari(page);
  await backFromApple(page, await openApple(page));
  await backFromApple(page, await openApple(page, 'connect-continue'));
  await action(page, 'connect-cancel').click();
  const retry = await openApple(page, 'retry');
  await retry.close();
  await page.reload();
  await finishApple(page, await openApple(page));
});

test('iPhone Safari recovers when MusicKit reports Back to a cancelled sign-in', async ({ page }) => {
  await openSafari(page);
  const previous = await openApple(page);
  await action(page, 'connect-cancel').click();
  const current = await openApple(page, 'retry');
  await backFromApple(page, current);
  const resumed = await openApple(page, 'connect-continue');
  await previous.close();
  await finishApple(page, resumed);
});

test('iPhone Safari reports a blocked manual reopen without leaving the listener waiting', async ({ page }) => {
  await openSafari(page);
  await backFromApple(page, await openApple(page));
  await page.evaluate(() => { window.open = () => null; });
  await action(page, 'connect-continue').click();
  await expect(page.locator('.edge [role="status"]')).toContainText('允许弹窗');
  await expect(action(page, 'retry')).toBeVisible();
  await expect(action(page, 'copy-link')).toBeVisible();
  await expect(page.locator('.launch')).toHaveCount(0);
});
