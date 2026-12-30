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
    const tabs: Window[] = [];
    let loginTab: Window | null;
    let rejectOnClose: ((error: Error) => void) | undefined;
    window.addEventListener('return-from-apple', () => {
      if (!loginTab?.closed) return;
      rejectOnClose?.(new Error('Unauthorized'));
      rejectOnClose = undefined;
    });
    const instance = Object.assign(new EventTarget(), { authorizationStatus: 0 });
    window.addEventListener('previous-result', () => {
      for (const data of ['unavailable', 'decline', 'old-token']) {
        const message = new MessageEvent('message', { origin, data });
        Object.defineProperty(message, 'source', { value: tabs[0] });
        window.dispatchEvent(message);
      }
    });
    const authorize = async () => {
      if (window.name === target) return undefined;
      return new Promise((resolve, reject) => {
        const popup = window.open(origin + '/woa?a=fixture', target, 'width=650,height=650');
        if (!popup) return;
        loginTab = popup;
        tabs.push(popup);
        rejectOnClose ??= reject;
        window.addEventListener('message', event => {
          if (event.origin !== origin) return;
          const count = Number(sessionStorage.getItem('apple-replies') ?? 0);
          sessionStorage.setItem('apple-replies', String(count + 1));
          if (event.data === 'unavailable' || event.data === 'decline') {
            const authorizationStatus = event.data === 'unavailable' ? -1 : 1;
            instance.dispatchEvent(Object.assign(new Event('authorizationStatusDidChange'), { authorizationStatus }));
            return reject(new Error('Unauthorized'));
          }
          if (event.data?.method === 'authorize') {
            Object.assign(instance, { isAuthorized: true, authorizationStatus: 3, musicUserToken: 'synthetic', storefrontId: 'us' });
            window.addEventListener('storefront-verified', () => {
              Object.assign(instance, { storefrontId: 'tr' });
              resolve('synthetic');
            }, { once: true });
            return;
          }
          resolve(event.data);
        });
      });
    };
    Object.assign(window, { MusicKit: { configure: async () => Object.assign(instance, { authorize }) } });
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

test('a finished sign-in dismisses the Apple tab even when it never closes itself', async ({ page }) => {
  await openHome(page);
  const popup = await openApple(page);
  await Promise.all([popup.waitForEvent('close', { timeout: 5_000 }), finishApple(page, popup)]);
  expect(page.context().pages()).toHaveLength(1);
});

test('the named tab Apple opened can sign in after it navigates back to Replay', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Macintosh AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15' });
  });
  await openHome(page);
  const tab = await openApple(page);
  await tab.evaluate(home => {
    window.name = 'apple-music-service-view';
    location.href = home;
  }, baseURL! + '/');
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
  await expect(action(page, 'retry')).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('.edge [role="status"]')).toContainText('登录窗口已关闭');
  await expect(action(page, 'connect-continue')).toHaveCount(0);
}

test('returning from a stuck sign-in reloads only the original Apple tab on request', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 320, height: 568 });
  await openSafari(page);
  const original = await page.evaluateHandle(() => document);
  const popup = await openApple(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.clock.fastForward(4_100);
  const reload = action(page, 'connect-continue');
  await expect(reload).toHaveAccessibleName('重新加载登录页');
  await expect(reload).toBeInViewport({ ratio: 1 });
  await expect(action(page, 'connect-cancel')).toBeInViewport({ ratio: 1 });
  await Promise.all([popup.waitForEvent('domcontentloaded'), reload.click()]);
  expect(page.context().pages()).toHaveLength(2);
  await expect(reload).toHaveCount(0);
  await finishApple(page, popup);
  expect(await page.evaluate(handle => document === handle, original)).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem('apple-replies'))).toBe('1');
});

test('retrying during account verification waits for the correct storefront before fetching charts', async ({ page }) => {
  await page.clock.install();
  await openSafari(page);
  const charts: string[] = [];
  page.on('request', request => {
    if (request.url().includes('music-summaries')) charts.push(request.url());
  });
  const popup = await openApple(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await popup.evaluate(origin => window.opener.postMessage({ method: 'authorize' }, origin), new URL(page.url()).origin);
  await page.waitForFunction(() => sessionStorage.getItem('apple-replies') === '1');
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.clock.fastForward(4_100);
  const status = page.locator('.waiting [role="status"]');
  await expect(status).toContainText('正在核对');
  await expect(action(page, 'connect-continue')).toHaveCount(0);
  await Promise.all([popup.waitForEvent('close'), action(page, 'connect-cancel').click()]);
  await action(page, 'retry').click();
  await expect(status).toContainText('正在核对');
  expect(page.context().pages()).toHaveLength(1);
  expect(await page.evaluate(key => localStorage.getItem(key), sessionKey)).toBeNull();
  expect(charts).toHaveLength(0);
  await Promise.all([
    page.waitForRequest(request => request.url().includes('music-summaries')),
    page.evaluate(() => window.dispatchEvent(new Event('storefront-verified'))),
  ]);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).storefront, sessionKey)).toBe('tr');
});

test('Safari waits for a click after Back and still works after a reload', async ({ page }) => {
  await openSafari(page);
  await backFromApple(page, await openApple(page));
  expect(page.context().pages()).toHaveLength(1);
  await backFromApple(page, await openApple(page, 'retry'));
  expect(page.context().pages()).toHaveLength(1);
  await page.reload();
  await finishApple(page, await openApple(page));
});

test('cancelling retires the earlier Apple window and its messages', async ({ page }) => {
  await openSafari(page);
  const previous = await openApple(page);
  const closed = previous.waitForEvent('close');
  await action(page, 'connect-cancel').click();
  await closed;
  await expect(page.locator('.edge [role="status"]')).toContainText('已取消连接');
  const current = await openApple(page, 'retry');
  await page.evaluate(() => window.dispatchEvent(new Event('previous-result')));
  await finishApple(page, current);
  expect(await page.evaluate(() => sessionStorage.getItem('apple-replies'))).toBe('1');
});

test('the current Apple window can still report unavailable after cancellation', async ({ page }) => {
  await openSafari(page);
  await openApple(page);
  await action(page, 'connect-cancel').click();
  const current = await openApple(page, 'retry');
  await current.evaluate(origin => window.opener.postMessage('unavailable', origin), new URL(page.url()).origin);
  await expect(page.locator('.edge h1')).toHaveText('Apple Music 连接失败');
  await expect(page.locator('.edge .help')).toHaveText('如提示订阅，请核对 Apple 账户。');
  await expect(action(page, 'retry')).toBeVisible();
  await current.close();
});

test('iPhone Safari reports a blocked manual reopen without leaving the listener waiting', async ({ page }) => {
  await openSafari(page);
  await page.evaluate(() => { window.open = () => null; });
  await action(page, 'connect').first().click();
  await action(page, 'connect-continue').click();
  await expect(page.locator('.edge [role="status"]')).toContainText('允许弹窗');
  await expect(action(page, 'retry')).toBeVisible();
  await expect(action(page, 'copy-link')).toBeVisible();
  await expect(page.locator('.launch')).toHaveCount(0);
});
