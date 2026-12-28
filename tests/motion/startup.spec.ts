import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { APP_TITLE } from '../../src/lib/season';
import { action, expect, test } from './report';

const script = /\/assets\/index-[\w-]+\.js$/;
const styles = /\/assets\/ui-[\w-]+\.css$/;

async function openWithStalledBody(page: Page, upstream: string, failure?: { status: number; type: string; asset?: RegExp }) {
  const requests: string[] = [];
  let finishBody!: () => void;
  const body = new Promise<void>(resolve => { finishBody = resolve; });
  const server = createServer(async (request, response) => {
    const path = request.url!;
    requests.push(path);
    if (request.method !== 'GET' || (path !== '/' && !path.startsWith('/assets/'))) {
      response.writeHead(404).end();
      return;
    }
    const failedAsset = failure?.asset ?? styles;
    if (failure && failedAsset.test(path) && requests.filter(url => failedAsset.test(url)).length === 1) {
      response.writeHead(failure.status, { 'content-type': failure.type }).end('<!doctype html><title>Fallback</title>');
      return;
    }
    const asset = await fetch(new URL(path, upstream));
    response.writeHead(asset.status, { 'content-type': asset.headers.get('content-type') ?? 'application/octet-stream' });
    if (path !== '/') {
      response.end(Buffer.from(await asset.arrayBuffer()));
      return;
    }
    const html = await asset.text();
    const bodyStart = html.indexOf('</head>');
    response.write(html.slice(0, bodyStart));
    await body;
    response.end(html.slice(bodyStart));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  await page.route(origin + '/**', route => route.continue());
  function close() {
    finishBody();
    server.closeAllConnections();
    server.close();
  }
  try {
    await Promise.all([
      page.waitForResponse(script, { timeout: 5000 }),
      page.waitForResponse(styles, { timeout: 5000 }),
      page.goto(origin, { waitUntil: 'commit' }),
    ]);
  } catch (error) {
    close();
    throw error;
  }
  return { requested: (asset: RegExp) => requests.filter(url => asset.test(url)).length, finishBody, close };
}

for (const [name, asset] of [['script', script], ['stylesheet', styles]] as const) {
  test('the wordmark paints while the ' + name + ' is in flight', async ({ page }) => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const requests: string[] = [];
    page.on('request', request => {
      if (styles.test(request.url())) requests.push(request.url());
    });
    await page.route(asset, async route => {
      await pending;
      await route.continue();
    });
    try {
      const requested = page.waitForRequest(asset);
      await page.goto('/', { waitUntil: 'commit' });
      await requested;
      if (asset === styles) await page.waitForLoadState('domcontentloaded');
      const mark = page.locator('#startup [role="status"]');
      await expect(mark).toHaveText(APP_TITLE);
      await expect(mark).toBeInViewport();
      await page.evaluate(async () => {
        if (!PerformanceObserver.supportedEntryTypes.includes('paint')) return;
        await new Promise<void>(resolve => {
          new PerformanceObserver((entries, observer) => {
            if (!entries.getEntriesByName('first-contentful-paint').length) return;
            observer.disconnect();
            resolve();
          }).observe({ type: 'paint', buffered: true });
        });
      });
      await expect(page.locator('#startup button')).toBeHidden();
      await expect(action(page, 'connect')).toHaveCount(0);
    } finally {
      release();
    }
    await expect(action(page, 'connect')).toBeInViewport();
    await expect(page.locator('.landing')).toHaveCSS('position', 'relative');
    await expect(page.locator('#startup')).toHaveCount(0);
    expect(requests).toHaveLength(1);
  });

  test('a failed ' + name + ' offers a manual retry on the original URL', async ({ page }) => {
    const url = '/?utm_source=rednote';
    await page.route(asset, route => route.abort());
    await page.goto(url, { waitUntil: 'commit' });
    const retry = page.getByRole('button', { name: '刷新页面' });
    await expect(retry).toBeVisible();
    await expect(action(page, 'connect')).toHaveCount(0);
    await page.unroute(asset);
    await retry.click();
    await expect(action(page, 'connect')).toBeEnabled();
    await expect(page).toHaveURL(url);
    await expect(page.locator('#startup')).toHaveCount(0);
  });
}

test('a failed entry before the body arrives offers an immediate retry', async ({ page, baseURL }) => {
  const visit = await openWithStalledBody(page, baseURL!, { asset: script, status: 503, type: 'text/plain' });
  try {
    visit.finishBody();
    await expect(page.getByRole('button', { name: '刷新页面' })).toBeVisible({ timeout: 3000 });
    await page.locator('#startup button').click();
    await expect(action(page, 'connect')).toBeEnabled();
    expect(visit.requested(/^\/$/)).toBe(2);
  } finally {
    visit.close();
  }
});

test('styles download once, before the rest of a stalled document arrives', async ({ page, baseURL }) => {
  const visit = await openWithStalledBody(page, baseURL!);
  try {
    expect(visit.requested(styles)).toBe(1);
    expect(visit.requested(script)).toBe(1);
    await expect(page.locator('#startup')).toHaveCount(0);
    visit.finishBody();
    await expect(action(page, 'connect')).toBeEnabled();
    await expect(page.locator('.landing')).toHaveCSS('position', 'relative');
    await expect(page.locator('#startup')).toHaveCount(0);
    expect(visit.requested(styles)).toBe(1);
  } finally {
    visit.close();
  }
});

for (const [name, failure] of [
  ['failed', { status: 503, type: 'text/plain' }],
  ['returned the HTML fallback', { status: 200, type: 'text/html' }],
] as const) {
  test('a stylesheet that ' + name + ' before the document finished is fetched again', async ({ page, baseURL }) => {
    const visit = await openWithStalledBody(page, baseURL!, failure);
    try {
      expect(visit.requested(styles)).toBe(1);
      visit.finishBody();
      await expect(page.locator('.landing')).toHaveCSS('position', 'relative');
      await expect(page.locator('#startup')).toHaveCount(0);
      expect(visit.requested(/^\/$/)).toBe(1);
    } finally {
      visit.close();
    }
  });
}

test('one stylesheet failure recovers without reloading or asking for a retry', async ({ page }) => {
  const url = '/?utm_source=rednote';
  let documents = 0;
  let attempts = 0;
  page.on('request', request => {
    if (request.isNavigationRequest()) documents += 1;
  });
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const retry = document.querySelector('#startup button')!;
      new MutationObserver(() => { document.documentElement.dataset.retryOffered = 'true'; })
        .observe(retry, { attributeFilter: ['hidden'] });
    });
  });
  let fail!: () => void;
  const applied = new Promise<void>(resolve => { fail = resolve; });
  await page.route(styles, async route => {
    attempts += 1;
    if (attempts > 1) return route.continue();
    await applied;
    await route.abort('connectionreset');
  });
  await page.goto(url, { waitUntil: 'commit' });
  await expect(page.locator('link[rel="stylesheet"][href*="/assets/ui-"]')).toHaveCount(1);
  fail();
  await expect(action(page, 'connect')).toBeEnabled();
  await expect(page.locator('.landing')).toHaveCSS('position', 'relative');
  await expect(page.locator('#startup')).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await expect(page.locator('html')).not.toHaveAttribute('data-retry-offered');
  expect(attempts).toBeLessThanOrEqual(3);
  expect(documents).toBe(1);
});

test('a stale stylesheet URL serving the HTML fallback keeps the page recoverable', async ({ page }) => {
  await page.route(styles, route => route.fulfill({ path: 'dist/index.html', contentType: 'text/html' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: '刷新页面' })).toBeVisible();
  await expect(page.locator('.landing')).toHaveCount(0);
  await page.unroute(styles);
  await page.locator('#startup button').click();
  await expect(page.locator('.landing')).toHaveCSS('position', 'relative');
});

test('a slow first visit can finish after the retry option appears', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.clock.install();
  await page.route(script, async route => { await pending; await route.continue(); });
  await page.route(styles, async route => { await pending; await route.continue(); });
  try {
    const requests = Promise.all([page.waitForRequest(script), page.waitForRequest(styles)]);
    await page.goto('/', { waitUntil: 'commit' });
    await requests;
    await expect(page.locator('#startup [role="status"]')).toBeInViewport();
    await expect(page.locator('#startup button')).toBeHidden();
    await page.clock.fastForward(8100);
    await expect(page.locator('#startup button')).toBeVisible();
  } finally {
    release();
  }
  await expect(action(page, 'connect')).toBeEnabled();
  await expect(page.locator('#startup')).toHaveCount(0);
});

for (const leave of [false, true]) {
  const outcome = leave ? 'can be left without a delayed redirect' : 'opens when its files arrive';
  test('a slow demo ' + outcome, async ({ page }) => {
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const dataset = /\/assets\/datasets-[\w-]+\.js$/;
    let release!: () => void;
    const paused = new Promise<void>(resolve => { release = resolve; });
    await page.route(dataset, async route => {
      await paused;
      await route.continue();
    });
    const requested = page.waitForRequest(dataset);
    try {
      await page.goto('/?demo=crate&utm_source=rednote', { waitUntil: 'domcontentloaded' });
      await requested;
      await expect(page.locator('.sample-loading')).toBeVisible();
      await expect(action(page, 'home')).toHaveCount(0);
      await page.clock.fastForward(17_000);
      await expect(page.locator('dialog.reload')).not.toBeVisible();
      await expect(action(page, 'home')).toHaveText('回到首页');
      if (leave) {
        await action(page, 'home').click();
        await expect(action(page, 'connect')).toBeEnabled();
        await expect(page).toHaveURL('/?utm_source=rednote');
      }
    } finally {
      release();
    }
    if (leave) {
      await page.waitForLoadState('networkidle');
      await expect(action(page, 'connect')).toBeEnabled();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    } else {
      await expect(action(page, 'entry-continue')).toBeEnabled();
      await expect(page).toHaveURL('/?demo=crate&utm_source=rednote');
    }
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the first document identifies the site and explains what is needed', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#startup [role="status"]')).toHaveText(APP_TITLE);
    await expect(page.locator('noscript')).toBeVisible();
    await expect(page.locator('#startup button')).toBeHidden();
  });
});

test('data saver keeps report and parser downloads out of landing interactions', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  const deferred: string[] = [];
  page.on('request', request => {
    if (/\/assets\/(StoryShell|analytics|tier-b|reading-measure)-/.test(request.url())) {
      deferred.push(request.url());
    }
  });
  await page.goto('/');
  await expect(action(page, 'connect')).toBeEnabled();
  expect(deferred).toEqual([]);
  await action(page, 'history-open').focus();
  await action(page, 'history-open').click();
  await expect(page.locator('.sheet[data-screen="import-guide"]')).toBeVisible();
  expect(deferred.filter(url => !url.includes('reading-measure-'))).toEqual([]);
});

test.describe('desktop after a slow first visit', () => {
  test.use({ viewport: { width: 1366, height: 820 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test('the landing controls still work if every subsequent script stalls', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { effectiveType: '3g' } });
    });
    await page.goto('/');
    await expect(action(page, 'connect')).toBeEnabled();
    let release!: () => void;
    const paused = new Promise<void>(resolve => { release = resolve; });
    await page.route(/\/assets\/.*\.js$/, async route => {
      await paused;
      await route.abort();
    });
    try {
      await action(page, 'menu-open').click();
      const menu = page.locator('.sheet[data-screen="menu"]');
      await expect(menu).toBeVisible();
      await action(page, 'language-open').click();
      await expect(action(page, 'language-open')).toHaveAttribute('aria-expanded', 'true');
      await menu.locator('[data-action="history-open"]').click();
      const guide = page.locator('.sheet[data-screen="import-guide"]');
      await expect(guide).toBeVisible();
      await expect(menu).toHaveCount(0);
      await action(page, 'sheet-close').click();
      await expect(guide).toHaveCount(0);
      await action(page, 'privacy-open').click();
      await expect(page.locator('.sheet[data-screen="privacy"]')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.sheet')).toHaveCount(0);
      await action(page, 'history-open').click();
      await expect(guide).toBeVisible();
      await action(page, 'import-upload').click();
      await expect(page.locator('.sheet[data-screen="import-upload"] input[type=file]')).toBeAttached();
      await action(page, 'sheet-close').click();
      await expect(page.locator('.sheet')).toHaveCount(0);
      await expect(page.locator('dialog.reload')).not.toBeVisible();
    } finally {
      release();
    }
  });

  test('a stalled import download releases the file picker without losing the current step', async ({ page }) => {
    const parser = /\/assets\/tier-b-[\w-]+\.js$/;
    let release!: () => void;
    const paused = new Promise<void>(resolve => { release = resolve; });
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(parser, async route => {
      await paused;
      await route.continue();
    });
    try {
      await page.goto('/');
      await action(page, 'history-open').click();
      await action(page, 'import-upload').click();
      const file = page.locator('.sheet input[type=file]');
      const request = page.waitForRequest(parser, { timeout: 5000 });
      await file.setInputFiles({ name: 'plays.csv', mimeType: 'text/csv', buffer: Buffer.from('example') });
      await request;
      await expect(file).toBeDisabled();
      await page.clock.fastForward(15_100);
      await expect(page.locator('dialog.reload')).toBeVisible();
      await expect(page.locator('#reload-message')).toContainText('导入工具加载超时');
      await action(page, 'reload-cancel').click();
      await expect(page.locator('dialog.reload')).toBeHidden();
      await expect(page.locator('.sheet [role=alert]')).toContainText('导入工具加载超时');
      await expect(page.locator('.sheet [role=alert]')).not.toContainText('CSV');
      await expect(file).toBeEnabled();
      const picker = page.waitForEvent('filechooser');
      await action(page, 'import-pick').click();
      await picker;
    } finally {
      release();
    }
  });
});
