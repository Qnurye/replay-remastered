import type { Page } from '@playwright/test';
import { sessionKey } from '../../src/lib/api/saved-apple-session';
import { openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, expect, frames, test, turn } from './report';

const marker = 'replay-remastered:report-mount:v1';

function interruptWithSavedSession(page: Page) {
  return page.evaluate(key => {
    sessionStorage.setItem(key, String(Date.now()));
    localStorage.setItem('replay-rewritten:apple-music-session:v1', JSON.stringify({
      musicUserToken: 'synthetic', storefront: 'us', savedAt: Date.now(),
    }));
  }, marker);
}

test('a saved Apple session opens the report without regular expression lookbehind', async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'synthetic', storefront: 'us', savedAt: Date.now() }));
    window.RegExp = new Proxy(RegExp, {
      construct(target, args, newTarget) {
        const [pattern] = args;
        if (typeof pattern === 'string' && (pattern.includes('(?<!') || pattern.includes('(?<='))) {
          throw new SyntaxError('Invalid regular expression: invalid group specifier name');
        }
        return Reflect.construct(target, args, newTarget);
      },
    });
  }, sessionKey);
  await prepareLogin(page);
  await action(page, 'reconnect').click();
  await expect(action(page, 'entry-continue')).toBeVisible();
  await continueFromNotice(page);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
  await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
});

for (const asset of ['analytics-*.js', 'apple-music-*.js', 'facts-summary-*.js', 'report-*.css']) {
  test('a brief interruption downloading ' + asset + ' preserves the Apple connection', async ({ page }) => {
    await page.addInitScript(key => {
      localStorage.setItem(key, JSON.stringify({ musicUserToken: 'synthetic', storefront: 'us', savedAt: Date.now() }));
    }, sessionKey);
    let interruption: number | undefined;
    let recovered = false;
    await page.route('**/assets/' + asset, route => {
      interruption ??= Date.now();
      if (Date.now() - interruption < 280) return route.abort('connectionreset');
      recovered = true;
      return route.continue();
    });
    await prepareLogin(page);
    if (asset === 'facts-summary-*.js') {
      await page.evaluate(() => new Promise<void>((resolve, reject) => {
        const files = document.querySelector<HTMLMetaElement>('meta[name="report-assets"]')!.content;
        const link = document.createElement('link');
        link.rel = 'modulepreload';
        link.crossOrigin = '';
        link.href = files.split(' ').find(path => path.includes('/facts-summary-'))!;
        link.onerror = () => resolve();
        link.onload = () => reject(new Error('Expected the speculative download to fail'));
        document.head.append(link);
      }));
    }
    const initialDocument = await page.evaluateHandle(() => document);
    await action(page, 'reconnect').click();
    await expect(action(page, 'entry-continue')).toBeVisible();
    await continueFromNotice(page);
    expect(recovered).toBe(true);
    expect(await page.evaluate(original => original === document, initialDocument)).toBe(true);
    await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
    await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
    await expect(page.locator('dialog.reload')).not.toBeVisible();
  });
}

async function holdLoginDependency(page: Page, verify: (release: () => void) => Promise<void>) {
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userActivation', { value: { isActive: false } });
  });
  const dependency = '**/assets/transport-glyphs-*.js';
  let release!: () => void;
  const download = new Promise<void>(resolve => { release = resolve; });
  await page.route(dependency, async route => {
    await download;
    await route.continue();
  });
  try {
    const started = page.waitForRequest(dependency);
    await prepareLogin(page);
    await started;
    await verify(release);
  } finally {
    release();
  }
}

test('a connection can finish a slow login preload without refreshing or losing its activation check', async ({ page }) => {
  await holdLoginDependency(page, async release => {
    const initialDocument = await page.evaluateHandle(() => document);
    await page.clock.fastForward(10_600);
    await action(page, 'connect').click();
    await page.clock.fastForward(11_400);
    await expect(page.locator('dialog.reload')).not.toBeVisible();
    release();
    await expect(action(page, 'connect-continue')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
    await action(page, 'connect-continue').click();
    await expect(page.locator('html')).toHaveAttribute('data-login-count', '1');
    await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
    await continueFromNotice(page);
    await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
    expect(await page.evaluate(original => original === document, initialDocument)).toBe(true);
  });
});

test('a slow login preload can be cancelled before the Apple controls arrive', async ({ page }) => {
  await holdLoginDependency(page, async release => {
    await action(page, 'connect').click();
    await page.clock.fastForward(4_100);
    const cancel = action(page, 'connect-cancel');
    await expect(cancel).toHaveAccessibleName('取消本次连接');
    await cancel.click();
    await expect(action(page, 'connect')).toBeEnabled();
    const response = page.waitForResponse('**/assets/transport-glyphs-*.js');
    release();
    await (await response).finished();
    await page.clock.fastForward(31_000);
    await frames(page, 4);
    await expect(action(page, 'connect')).toBeEnabled();
    await expect(action(page, 'connect-continue')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
    await expect(page.locator('dialog.reload')).not.toBeVisible();
  });
});

test('reconnecting after an unavailable login dependency retries it on the same page', async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'synthetic', storefront: 'us', savedAt: Date.now() }));
  }, sessionKey);
  const dependency = '**/assets/transport-glyphs-*.js';
  await page.route(dependency, route => route.abort('connectionreset'));
  await prepareLogin(page);
  const initialDocument = await page.evaluateHandle(() => document);
  await action(page, 'reconnect').click();
  await expect(page.locator('dialog.reload')).toBeVisible();
  await action(page, 'reload-cancel').click();
  await page.unroute(dependency);
  const retry = page.waitForResponse(dependency, { timeout: 5000 });
  await action(page, 'reconnect').click();
  expect((await retry).ok()).toBe(true);
  await continueFromNotice(page);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
  expect(await page.evaluate(original => original === document, initialDocument)).toBe(true);
  await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
});

test('an interrupted report renders once with fewer covers and no new Apple login', async ({ page }) => {
  const covers: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://is1-ssl.mzstatic.com/art/')) covers.push(request.url());
  });
  await openLogin(page);
  await expect(page.locator('.launch .veil')).toHaveCSS('opacity', '1');
  await expect(page.locator('.landing')).toHaveCount(0);
  const stamp = await page.evaluate(key => new Promise<string | null>(resolve => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector('main.canvas')) return;
      watch.disconnect();
      resolve(sessionStorage.getItem(key));
    });
    watch.observe(document.body, { childList: true, subtree: true });
    window.dispatchEvent(new Event('accept-login'));
  }), marker);
  expect(stamp).toMatch(/^\d+$/);
  await expect(page.locator('.launch')).toHaveCount(0);
  const sleeves = page.locator('.record .sleeve img');
  await expect(sleeves.first()).toHaveAttribute('src', /640x640bb\.jpg$/);
  const regularCount = await sleeves.count();
  expect(regularCount).toBeGreaterThan(5);
  await frames(page, 3);
  expect(await page.evaluate(key => sessionStorage.getItem(key), marker)).toBeNull();
  expect(covers.some(url => url.endsWith('/640x640bb.jpg'))).toBe(true);
  expect(covers.some(url => url.endsWith('/1200x1200bb.jpg'))).toBe(false);

  await page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [marker, stamp!]);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-report-recovery', 'true');
  await expect(sleeves.first()).toHaveAttribute('src', /384x384bb\.jpg$/);
  expect(await sleeves.count()).toBeLessThanOrEqual(5);
  await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
  await expect(page.locator('.stage [data-optics]')).toHaveCount(0);
  expect(await page.evaluate(key => sessionStorage.getItem(key), marker)).toBeNull();
  await continueFromNotice(page);
  expect(covers.some(url => url.endsWith('/384x384bb.jpg'))).toBe(true);
  await turn(page, 2);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'top-song');

  await page.reload();
  await expect(action(page, 'reconnect')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-report-recovery');
  await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
});

test('a mount marker cannot bypass a missing session or a requested demo', async ({ page }) => {
  await prepareLogin(page);
  await page.evaluate(key => sessionStorage.setItem(key, String(Date.now())), marker);
  await page.reload();
  await expect(action(page, 'connect')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
  expect(await page.evaluate(key => sessionStorage.getItem(key), marker)).toBeNull();
  await interruptWithSavedSession(page);
  await page.goto('/?demo=crate');
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
  await expect(page.locator('html')).not.toHaveAttribute('data-report-recovery');
  await expect(page).toHaveURL('/?demo=crate');
  expect(await page.evaluate(key => sessionStorage.getItem(key), marker)).toBeNull();
});

test('a rejected saved session stops at a manual retry without an Apple popup', async ({ page }) => {
  await prepareLogin(page);
  await interruptWithSavedSession(page);
  let calls = 0;
  await page.route('https://api.music.apple.com/**', route => {
    calls++;
    return route.fulfill({ status: 401, json: {}, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.reload();
  await expect(action(page, 'retry')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-login-count');
  await expect(page.locator('html')).not.toHaveAttribute('data-report-recovery');
  expect(calls).toBe(1);
  expect(await page.evaluate(key => sessionStorage.getItem(key), marker)).toBeNull();
  await page.reload();
  await expect(action(page, 'connect')).toBeVisible();
  expect(calls).toBe(1);
});
